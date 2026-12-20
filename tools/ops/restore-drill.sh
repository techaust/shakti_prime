#!/usr/bin/env bash
# restore-drill.sh: the restore drill of docs/05-database.md §10 and docs/runbooks/incidents.md §6,
# as one script that ends in a Markdown record of the run, pass or fail
# (docs/04-architecture-appendix/restore-drill.md holds the runs and how to start one).
#
#   A copy (steps 1 to 7):
#     RESTORE_TARGET_URL=<address> [RESTORE_SOURCE_URL=<address>] [DATABASE_CA_CERT=<PEM text>] \
#       tools/ops/restore-drill.sh --copy <file> --sha256 <SHA-256 from the build's log> \
#         [--scratch] [--source] [--set-passwords] [--started <UTC time>] [--record <file>] \
#         [--rpo-minutes <n>]
#   Point-in-time recovery (steps 4 to 7, on the project Supabase restored to a time):
#     RESTORE_TARGET_URL=<address> [RESTORE_SOURCE_URL=<address>] [DATABASE_CA_CERT=<PEM text>] \
#       tools/ops/restore-drill.sh --pitr --restore-point <UTC time> [--started <UTC time>] \
#         [--scratch] [--source] [--set-passwords] [--record <file>] [--rpo-minutes <n>]
#
# Addresses come from the environment only, never from the command line, and are printed with the
# password masked; no password reaches the screen, a log, the record or any process's command line.
# An address is a postgresql:// URL with no settings of its own (no `?`) and its password's @ and /
# written as %40 and %2F: a hosted one is reached over TLS with the certificate in DATABASE_CA_CERT
# checked (verify-full), as the backup job reaches production. libpq's PGHOST, PGHOSTADDR,
# PGSERVICE and the like are cleared for every tool, so the address alone says where it goes.
#
# The target is a database on this machine, or, with --scratch, a scratch project the owner made.
# PRODUCTION_PROJECT_REF names production's Supabase project, which is refused by name whatever
# else is given, and a target not on this machine needs it set (--set-passwords also refuses
# PREVIEW_PROJECT_REF's project). No file of the repository names either project.
# BOS_ENVIRONMENT=production is refused too. A copy goes only into a target
# that holds none of the BOS's tables; --pitr needs a target that holds them.
#
# --source compares the restored row counts with RESTORE_SOURCE_URL's, read in read-only
# transactions only, for the rows made before the copy's time. A source not on this machine must be
# the login app_backup (production's backup login: select only, past the policies), never the
# project's postgres.
#
# --set-passwords (a scratch project only, at a terminal) has the person at the terminal give the
# login roles a site connects as their passwords, through psql's \password: typed twice, not shown,
# and sent to the server hashed, so step 6's site can sign in. --started is when the recovery
# began (the project made, the copy downloaded, or Supabase's restore started); the whole time
# counts from it.
#
# PG_TOOLS says where the PostgreSQL 17 client tools are: a folder that holds them, or a command the
# tool's name and arguments follow (for example `docker run --rm -i --network host ... <image>`, for
# a database on this machine only); the tools on PATH when it is empty. Their version is checked at
# the start, and anything below 17 is refused. The copy reaches pg_restore on its standard input,
# so it is read the same way wherever the tools run.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)

# The recovery time objective (BLUEPRINT §12, DATABASE §10): from the start to a working sign-in.
readonly RTO_SECONDS=$((4 * 60 * 60))
# The recovery point objective: a copy is made every 6 hours (DATABASE §10), so up to 7 hours with
# the hour the copy takes; with point-in-time recovery, NFR-03's 5 minutes.
readonly RPO_MINUTES_COPY=420
readonly RPO_MINUTES_PITR=5
# Rows made in the last minutes before the copy's time may belong to a transaction the copy did not
# see yet, so the comparison with the source counts only rows made before this margin.
readonly COMPARE_MARGIN_SECONDS=300

# The roles and extensions a copy refers to and leaves out (DATABASE §10 step 2), each made only
# when it is missing.
readonly ROLE_NAMES=(app_user auth_service outbox_publisher app_reader webhook_receiver app_backup readonly_reporter)
declare -A ROLE_SQL=(
  [app_user]='create role app_user login'
  [auth_service]='create role auth_service login'
  [outbox_publisher]='create role outbox_publisher login'
  [app_reader]='create role app_reader login'
  [webhook_receiver]='create role webhook_receiver login'
  [app_backup]='create role app_backup login bypassrls connection limit 2'
  [readonly_reporter]='create role readonly_reporter nologin'
)
readonly EXTENSIONS=(pg_trgm btree_gist vector)
# The login roles a site connects as (DATABASE_URL, _AUTH, _OUTBOX and _READER), which
# --set-passwords gives passwords on a scratch project.
readonly SITE_ROLES=(app_user auth_service outbox_publisher app_reader)

# Step 5's tables, each with the column that holds when its row was made; the audit log is counted
# for the month of the copy's time, its partition.
readonly COUNT_TABLES=(entities accounts opportunities stock_movements payments audit_logs)
declare -A COUNT_COLUMN=(
  [entities]=created_at [accounts]=created_at [opportunities]=created_at
  [stock_movements]=moved_at [payments]=created_at [audit_logs]=created_at
)

# The errors pg_restore may list on a new project, each as "<its TOC entry>	<the error>" (the
# entry's type, name and owner as `pg_restore` names it, a tab, the error without the words
# "could not execute query:"). Any other error fails the drill. The first run on each kind of
# target writes its own here (docs/04-architecture-appendix/restore-drill.md).
readonly EXPECTED_RESTORE_ERRORS=(
  # A local Postgres of the Supabase image (the first local run, 30-11-2026). Every database has
  # the schema public already.
  $'SCHEMA public pg_database_owner\tERROR: schema "public" already exists'
  # Supabase's own default privileges in public, which only supabase_admin may set; the BOS makes
  # nothing as supabase_admin, so a restore without them lacks nothing of the BOS's.
  $'DEFAULT ACL DEFAULT PRIVILEGES FOR SEQUENCES supabase_admin\tERROR: permission denied to change default privileges'
  $'DEFAULT ACL DEFAULT PRIVILEGES FOR FUNCTIONS supabase_admin\tERROR: permission denied to change default privileges'
  $'DEFAULT ACL DEFAULT PRIVILEGES FOR TABLES supabase_admin\tERROR: permission denied to change default privileges'
)

usage() {
  sed -n '4,14p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//' >&2
  exit 2
}

refuse() {
  echo "${PROG:-restore-drill}: refused: $*" >&2
  exit 2
}

# ---------------------------------------------------------------------------------------------
# Addresses and secrets

# An address's parts as libpq reads them: the authority runs to the first / after the scheme, the
# user and password to its first @, the user to the first : of those. Every function below splits
# there; check_address refuses an address that holds an @ anywhere else.
url_authority() {
  local rest=${1#*://}
  printf '%s' "${rest%%/*}"
}

# The user and password part, or nothing.
url_userinfo() {
  local auth
  auth=$(url_authority "$1")
  [[ $auth == *@* ]] || return 0
  printf '%s' "${auth%%@*}"
}

# The user of an address as written, or nothing.
url_user() {
  local userinfo
  userinfo=$(url_userinfo "$1")
  printf '%s' "${userinfo%%:*}"
}

# The password of a postgresql:// address as written in it (percent-encoded), or nothing.
url_password() {
  local userinfo
  userinfo=$(url_userinfo "$1")
  [[ $userinfo == *:* ]] || return 0
  printf '%s' "${userinfo#*:}"
}

# The address with its password replaced ($2 is "***", or nothing to leave it out).
url_with_password() {
  local url=$1 auth userinfo
  auth=$(url_authority "$url")
  userinfo=$(url_userinfo "$url")
  if [[ $userinfo != *:* ]]; then
    printf '%s\n' "$url"
    return 0
  fi
  local scheme=${url%%://*} rest=${url#*://}
  printf '%s://%s%s@%s%s\n' "$scheme" "${userinfo%%:*}" "${2:+:$2}" "${auth#*@}" "${rest:${#auth}}"
}

# Percent-decodes a string (a backslash in it stays a backslash).
percent_decode() {
  local s=${1//\\/\\\\}
  printf '%b' "${s//%/\\x}"
}

# The address without its password, which the PostgreSQL tools then read from PGPASSWORD, so it
# never appears in their command lines.
url_without_password() { url_with_password "$1" ''; }

# An address for the screen and the record: the password replaced by ***.
mask_url() { url_with_password "$1" '***'; }

SECRETS=()
remember_secrets() {
  local p
  p=$(url_password "$1")
  [[ -n $p ]] || return 0
  SECRETS+=("$p" "$(percent_decode "$p")")
}

# Copies stdin to stdout with every remembered password replaced by ***. The passwords are exported
# by the shell itself, in a subshell that then becomes awk, so they reach awk through its
# environment and no process ever has them among its arguments.
scrub() {
  (
    for i in "${!SECRETS[@]}"; do export "SCRUB_$i=${SECRETS[$i]}"; done
    exec awk '
    BEGIN { n = 0; for (k in ENVIRON) if (k ~ /^SCRUB_/ && ENVIRON[k] != "") s[++n] = ENVIRON[k] }
    {
      line = $0
      for (i = 1; i <= n; i++) {
        out = ""
        while ((j = index(line, s[i])) > 0) {
          out = out substr(line, 1, j - 1) "***"
          line = substr(line, j + length(s[i]))
        }
        line = out line
      }
      print line
    }'
  )
}

# The host of a postgresql:// address.
url_host() {
  local auth hostport
  auth=$(url_authority "$1")
  hostport=${auth#*@}
  if [[ $hostport == \[* ]]; then
    printf '%s\n' "${hostport%%]*}]"
  else
    printf '%s\n' "${hostport%%:*}"
  fi
}

is_local_host() {
  case $1 in localhost | 127.0.0.1 | ::1 | '[::1]') return 0 ;; *) return 1 ;; esac
}

# Production's project ref, from PRODUCTION_PROJECT_REF (empty when it is not set).
production_ref() {
  local ref=${PRODUCTION_PROJECT_REF:-}
  [[ -z $ref || $ref =~ ^[a-z]{20}$ ]] ||
    refuse 'PRODUCTION_PROJECT_REF is not a Supabase project ref (twenty lower-case letters).'
  printf '%s\n' "$ref"
}

# The refs of the BOS's hosted projects: production's (needed) and, when PREVIEW_PROJECT_REF names
# it, preview's.
hosted_refs() {
  local production preview=${PREVIEW_PROJECT_REF:-}
  production=$(production_ref) || exit 2
  [[ -n $production ]] ||
    refuse 'PRODUCTION_PROJECT_REF is not set: name production'"'"'s Supabase project, so the drill can refuse it.'
  [[ -z $preview || $preview =~ ^[a-z]{20}$ ]] ||
    refuse 'PREVIEW_PROJECT_REF is not a Supabase project ref (twenty lower-case letters).'
  printf '%s\n' "$production" $preview
}

# Refuses an address the drill must not use; $1 names it for the message, $2 is the address.
check_address() {
  local name=$1 url=$2
  [[ $url =~ ^postgres(ql)?:// ]] || refuse "$name is not a postgresql:// address."
  [[ $url != *\?* ]] || refuse "$name carries settings of its own (after ?): give the address alone, and the certificate in DATABASE_CA_CERT."
  local auth rest=${url#*://} at=${url//[^@]/}
  auth=$(url_authority "$url")
  # libpq takes the user and password to the first @ before the first /: any other @ means a
  # password with an @ or a / written as it is, which libpq would read as part of the host.
  if ((${#at} > 1)) || [[ ${rest:${#auth}} == *@* ]]; then
    refuse "$name has an @ or a / in its password written as it is. Write @ as %40 and / as %2F (and : ? # as %3A %3F %23)."
  fi
  [[ -n $(url_host "$url") && ${auth#*@} != *,* ]] || refuse "$name must name one host."
}

# Refuses a target that is production or, without --scratch, not on this machine.
check_target() {
  local url=$1 ref
  ref=$(production_ref)
  [[ ${BOS_ENVIRONMENT:-} != production ]] || refuse 'BOS_ENVIRONMENT is production: a drill never restores there.'
  # As written and as the tools read it (they decode %xx in the user and the host).
  local decoded
  decoded=$(percent_decode "$url")
  if [[ -n $ref ]]; then
    [[ ${url,,} != *"$ref"* && ${decoded,,} != *"$ref"* ]] ||
      refuse 'RESTORE_TARGET_URL names the production project: a drill never restores there.'
  fi
  check_address RESTORE_TARGET_URL "$url"
  if ! is_local_host "$(url_host "$url")"; then
    [[ $SCRATCH == yes ]] ||
      refuse 'RESTORE_TARGET_URL is not on this machine: give --scratch when it is a scratch project made for the drill.'
    [[ -n $ref ]] ||
      refuse 'PRODUCTION_PROJECT_REF is not set: name production'"'"'s Supabase project, so the drill can refuse it.'
  fi
}

# ---------------------------------------------------------------------------------------------
# The PostgreSQL tools

# PG_TOOLS read once: a folder (TOOL_DIR), a command prefix (TOOL_PREFIX), or neither (PATH).
TOOL_DIR=''
TOOL_PREFIX=()
tools_from_env() {
  local where=${PG_TOOLS:-}
  TOOL_DIR='' TOOL_PREFIX=()
  if [[ -z $where ]]; then return 0; fi
  if [[ -d $where ]]; then
    TOOL_DIR=$where
  else
    read -ra TOOL_PREFIX <<< "$where"
  fi
}

# Where the tools are, for a sentence.
tools_place() {
  if ((${#TOOL_PREFIX[@]} > 0)); then
    echo 'through the command in PG_TOOLS'
  elif [[ -n $TOOL_DIR ]]; then
    echo 'in the folder PG_TOOLS names'
  else
    echo 'on PATH'
  fi
}

# Runs one tool ($1) with its arguments, from where PG_TOOLS says, under TTY_WRAP when it is set.
TTY_WRAP=()
pg_tool() {
  local name=$1
  shift
  if ((${#TOOL_PREFIX[@]} > 0)); then
    "${TTY_WRAP[@]}" "${TOOL_PREFIX[@]}" "$name" "$@"
  elif [[ -n $TOOL_DIR ]]; then
    "${TTY_WRAP[@]}" "$TOOL_DIR/$name" "$@"
  else
    "${TTY_WRAP[@]}" "$name" "$@"
  fi
}

# Refuses a tool that cannot run or is older than PostgreSQL 17; prints its version line.
require_tool() {
  local name=$1 version major=''
  version=$(pg_tool "$name" --version 2> /dev/null | head -n 1) || version=''
  [[ -n $version ]] ||
    refuse "$name cannot be run $(tools_place). Install the PostgreSQL 17 client tools, or name where they are in PG_TOOLS."
  if [[ $version =~ \(PostgreSQL\)\ ([0-9]+) ]]; then major=${BASH_REMATCH[1]}; fi
  [[ -n $major ]] && ((major >= 17)) ||
    refuse "The drill needs the PostgreSQL 17 client tools, and $name $(tools_place) is ${version##* }. Name the version 17 tools in PG_TOOLS."
  printf '%s\n' "$version"
}

# Runs a PostgreSQL tool ($2...) against an address ($1): the tool is given the address without its
# password (`{dsn}` in its arguments), the password through PGPASSWORD, and verified TLS when the
# address is not on this machine.
pg_run() {
  local url=$1 dsn arg args=()
  shift
  dsn=$(url_without_password "$url")
  for arg in "$@"; do args+=("${arg//\{dsn\}/$dsn}"); done
  (
    # Only the address says where a tool goes and as whom.
    unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGSERVICE PGSERVICEFILE PGPASSFILE PGOPTIONS
    if is_local_host "$(url_host "$url")"; then
      unset PGSSLMODE PGSSLROOTCERT
    else
      export PGSSLMODE=verify-full PGSSLROOTCERT=$CA_FILE
    fi
    PGPASSWORD=$(percent_decode "$(url_password "$url")")
    export PGPASSWORD
    pg_tool "${args[@]}"
  )
}

# One query, in a read-only transaction, printing its rows unaligned. Extra arguments are psql
# variables (name=value).
query() {
  local url=$1 sql=$2 vars=() v
  shift 2
  for v in "$@"; do vars+=("--set=$v"); done
  pg_run "$url" psql '--dbname={dsn}' --no-psqlrc --no-password --quiet --tuples-only \
    --no-align --set=ON_ERROR_STOP=1 "${vars[@]}" <<SQL
begin transaction read only;
$sql
commit;
SQL
}

# One statement that writes (step 2 only).
execute() {
  pg_run "$1" psql '--dbname={dsn}' --no-psqlrc --no-password --quiet --tuples-only \
    --no-align --set=ON_ERROR_STOP=1 --command="$2"
}

# Counts one of step 5's tables ($1, with its time column $2) at an address ($3): "absent", or
# "<all rows>|<rows made before the cutoff>" (nothing after the bar for a table with no time
# column). The audit log counts the copy's month only.
count_rows() {
  local table=$1 column=$2 url=$3 where=''
  if [[ $(query "$url" "select to_regclass('public.$table') is not null;") != t ]]; then
    echo absent
    return 0
  fi
  if [[ $(query "$url" "select count(*) from pg_attribute where attrelid = 'public.$table'::regclass and attname = '$column' and not attisdropped;") != 1 ]]; then
    query "$url" "select count(*) || '|' from public.$table;"
    return 0
  fi
  if [[ $table == audit_logs ]]; then where="where $column >= :'month'::timestamptz"; fi
  query "$url" "select count(*) || '|' || count(*) filter (where $column < :'cutoff'::timestamptz) from public.$table $where;" \
    "cutoff=$CUTOFF" "month=$MONTH"
}

# Has the person at the terminal give each site role its password on the target, through psql's
# \password: psql asks on the terminal twice, shows nothing, and sends the server only the hash.
#
# In Git Bash on Windows (MSYSTEM set) the terminal gives a Windows program such as psql.exe no
# console to ask on, so psql runs under winpty there, as Git Bash's own psql alias does.
set_login_passwords() {
  local role
  if [[ -n ${MSYSTEM:-} ]]; then
    command -v winpty > /dev/null ||
      fail_step '6 Sign-in' "Git Bash on Windows needs winpty to let psql ask for a password, and it is not on PATH: set the passwords from PowerShell instead (the restore drill's page, the owner's step 6)"
    TTY_WRAP=(winpty)
  fi
  for role in "${SITE_ROLES[@]}"; do
    echo "   The password of $role on this project, for the site of step 6 (typed twice, not shown):" >&2
    pg_run "$TARGET_URL" psql '--dbname={dsn}' --no-psqlrc --no-password --quiet \
      --set=ON_ERROR_STOP=1 "--command=\\password $role" ||
      fail_step '6 Sign-in' "the password of $role could not be set"
  done
  TTY_WRAP=()
}

# ---------------------------------------------------------------------------------------------
# pg_restore's errors

# Reads a pg_restore log and prints one line per error: its TOC entry (type, name and owner, or
# "(no entry)"), a tab, and the error.
restore_errors() {
  awk '
    /^pg_restore: while / { entry = ""; next }
    /^pg_restore: from TOC entry [0-9]+; [0-9]+ [0-9]+ / {
      entry = $0
      sub(/^pg_restore: from TOC entry [0-9]+; [0-9]+ [0-9]+ /, "", entry)
      next
    }
    /^pg_restore: error: / {
      msg = $0
      sub(/^pg_restore: error: /, "", msg)
      sub(/^could not execute query: /, "", msg)
      gsub(/[ \t]+/, " ", msg)
      print (entry == "" ? "(no entry)" : entry) "\t" msg
    }'
}

# How many errors pg_restore says it ignored (0 when it names none).
ignored_errors() {
  sed -n 's/^pg_restore: warning: errors ignored on restore: \([0-9][0-9]*\)$/\1/p' | tail -n 1 |
    grep . || echo 0
}

is_expected() {
  local e
  for e in "${EXPECTED_RESTORE_ERRORS[@]}"; do [[ $e == "$1" ]] && return 0; done
  return 1
}

# ---------------------------------------------------------------------------------------------
# Times and the record

utc() { date -u -d "@$1" +%Y-%m-%dT%H:%M:%SZ; }
duration() {
  local s=$1
  if ((s >= 3600)); then
    printf '%d h %d min %d s' $((s / 3600)) $((s % 3600 / 60)) $((s % 60))
  else
    printf '%d min %d s' $((s / 60)) $((s % 60))
  fi
}
md() { printf '%s' "$1" | sed 's/|/\\|/g'; }

STEP_NAMES=()
STEP_RESULTS=()
STEP_TIMES=()
STEP_FIGURES=()
STEP_STARTED=0
COUNT_ROWS=()
ERROR_ROWS=()
NOTES=()

begin_step() {
  STEP_STARTED=$(date -u +%s)
  echo "== $1" >&2
}

# end_step <name> <pass|fail|not checked> <figure>
end_step() {
  local seconds=$(($(date -u +%s) - STEP_STARTED))
  STEP_NAMES+=("$1")
  STEP_RESULTS+=("$2")
  STEP_TIMES+=("$(duration "$seconds")")
  STEP_FIGURES+=("$3")
  echo "   $2: $3 ($(duration "$seconds"))" >&2
}

write_record() {
  local result=$1 i
  {
    echo "### $(date -u +%d-%m-%Y) $([[ $MODE == pitr ]] && echo 'point-in-time recovery' || echo 'copy') drill, $([[ $TARGET_KIND == local ]] && echo 'local Postgres' || echo 'scratch project')"
    echo
    echo '| | |'
    echo '|---|---|'
    echo "| Started | $(utc "$STARTED") |"
    if [[ $MODE == copy ]]; then
      echo "| Copy | \`$(md "$(basename "$COPY")")\`, SHA-256 \`$EXPECTED_SHA\` |"
    fi
    echo "| Copy's time | $([[ -n $COPY_TIME ]] && utc "$COPY_TIME" || echo 'not read') ($([[ $MODE == pitr ]] && echo 'the restore point' || echo "the archive's own time")) |"
    echo "| Target | \`$(md "$(mask_url "$TARGET_URL")")\` |"
    echo "| Source | $([[ $SOURCE == yes ]] && echo "\`$(md "$(mask_url "$SOURCE_URL")")\`" || echo 'none: counts printed, not compared') |"
    echo "| Tools | $(md "$TOOLS") |"
    echo
    echo '| Step | Result | Time | Figure |'
    echo '|---|---|---|---|'
    for i in "${!STEP_NAMES[@]}"; do
      echo "| $(md "${STEP_NAMES[$i]}") | ${STEP_RESULTS[$i]} | ${STEP_TIMES[$i]} | $(md "${STEP_FIGURES[$i]}") |"
    done
    if ((${#COUNT_ROWS[@]} > 0)); then
      echo
      echo "Row counts (\"before\" is made before $(utc $((COPY_TIME - COMPARE_MARGIN_SECONDS))), the copy's time less $((COMPARE_MARGIN_SECONDS / 60)) minutes):"
      echo
      echo '| Table | Restored | Restored, before | Source, before | Compared |'
      echo '|---|---|---|---|---|'
      printf '%s\n' "${COUNT_ROWS[@]}"
    fi
    if ((${#ERROR_ROWS[@]} > 0)); then
      echo
      echo "pg_restore's errors:"
      echo
      echo '| TOC entry | Error | Expected |'
      echo '|---|---|---|'
      printf '%s\n' "${ERROR_ROWS[@]}"
    fi
    if ((${#NOTES[@]} > 0)); then
      echo
      for i in "${NOTES[@]}"; do echo "- $(md "$i")"; done
    fi
    echo
    echo "**Result: $result**"
  } | scrub > "$RECORD"
  echo "restore-drill: $result; the record is in $RECORD" >&2
}

# Ends the drill with a failed step: records it and stops.
fail_step() {
  end_step "$1" fail "$2"
  write_record fail
  exit 1
}

# ---------------------------------------------------------------------------------------------
# The drill

main() {
  MODE=copy SCRATCH=no SOURCE=no SET_PASSWORDS=no COPY='' EXPECTED_SHA='' RECORD='' RPO_MINUTES=''
  local restore_point='' started=''
  while (($# > 0)); do
    case $1 in
      --copy) COPY=${2:-}; shift 2 ;;
      --sha256) EXPECTED_SHA=${2:-}; shift 2 ;;
      --pitr) MODE=pitr; shift ;;
      --restore-point) restore_point=${2:-}; shift 2 ;;
      --started) started=${2:-}; shift 2 ;;
      --scratch) SCRATCH=yes; shift ;;
      --source) SOURCE=yes; shift ;;
      --set-passwords) SET_PASSWORDS=yes; shift ;;
      --record) RECORD=${2:-}; shift 2 ;;
      --rpo-minutes) RPO_MINUTES=${2:-}; shift 2 ;;
      -h | --help) usage ;;
      *) echo "restore-drill: unknown argument: $1" >&2; usage ;;
    esac
  done
  if [[ $MODE == copy ]]; then
    [[ -n $COPY && -n $EXPECTED_SHA ]] || usage
    [[ -f $COPY ]] || refuse "the copy $COPY is not a file."
    [[ $EXPECTED_SHA =~ ^[0-9A-Fa-f]{64}$ ]] || refuse '--sha256 is not a SHA-256 (64 hexadecimal letters).'
    EXPECTED_SHA=${EXPECTED_SHA,,}
  else
    [[ -z $COPY && -z $EXPECTED_SHA ]] || refuse '--pitr restores no copy: leave out --copy and --sha256.'
    [[ -n $restore_point ]] || refuse '--pitr needs --restore-point, the time Supabase restored to (UTC).'
  fi
  [[ -z $RPO_MINUTES || $RPO_MINUTES =~ ^[0-9]+$ ]] || refuse '--rpo-minutes is not a number of minutes.'
  RPO_MINUTES=${RPO_MINUTES:-$([[ $MODE == pitr ]] && echo $RPO_MINUTES_PITR || echo $RPO_MINUTES_COPY)}
  STARTED=$(date -u +%s)
  if [[ -n $started ]]; then
    STARTED=$(date -u -d "$started" +%s 2> /dev/null) || refuse "--started $started is not a time."
    NOTES+=("The recovery began at $(utc "$STARTED") (--started); the whole time counts from there.")
  fi
  RECORD=${RECORD:-restore-drill-$(date -u +%Y%m%dT%H%M%SZ).md}
  TARGET_URL=${RESTORE_TARGET_URL:-}
  SOURCE_URL=${RESTORE_SOURCE_URL:-}
  TARGET_KIND=local COPY_TIME='' TOOLS='not read yet'
  remember_secrets "$TARGET_URL"
  remember_secrets "$SOURCE_URL"

  # The addresses' form, read from their text alone, before step 1 can write a record that shows
  # them: an address the masking could misread is refused with nothing written.
  [[ -n $TARGET_URL ]] || refuse 'RESTORE_TARGET_URL is not set.'
  check_address RESTORE_TARGET_URL "$TARGET_URL"
  if [[ $SOURCE == yes ]]; then
    [[ -n $SOURCE_URL ]] || refuse '--source needs RESTORE_SOURCE_URL.'
    check_address RESTORE_SOURCE_URL "$SOURCE_URL"
  fi

  # Step 1, before anything else: the copy is the one the build's log names.
  if [[ $MODE == copy ]]; then
    begin_step '1 The copy'
    local actual
    actual=$(sha256sum "$COPY" | cut -d' ' -f1)
    if [[ $actual != "$EXPECTED_SHA" ]]; then
      fail_step '1 The copy' "SHA-256 $actual is not the build's $EXPECTED_SHA: this file is not restored"
    fi
    end_step '1 The copy' pass 'SHA-256 matches the build'
  fi

  # The tools, then the target and the source, before anything connects.
  tools_from_env
  TOOLS=$(require_tool psql)
  if [[ $MODE == copy ]]; then TOOLS="$TOOLS; $(require_tool pg_restore)"; fi
  check_target "$TARGET_URL"
  is_local_host "$(url_host "$TARGET_URL")" || TARGET_KIND=scratch
  if [[ $SOURCE == yes ]]; then
    [[ $SOURCE_URL != "$TARGET_URL" ]] || refuse 'RESTORE_SOURCE_URL is the target.'
    if ! is_local_host "$(url_host "$SOURCE_URL")"; then
      local source_user
      source_user=$(percent_decode "$(url_user "$SOURCE_URL")")
      [[ ${source_user%%.*} == app_backup ]] ||
        refuse "RESTORE_SOURCE_URL must be the backup login app_backup, which only reads, never the project's postgres. Its address is in the backup's secret, which the owner holds."
    fi
  fi
  if [[ $SET_PASSWORDS == yes ]]; then
    [[ $TARGET_KIND == scratch && $SCRATCH == yes ]] ||
      refuse "--set-passwords is for a scratch project, with --scratch: the login roles of a database on this machine are the worktree's own."
    local ref refs decoded
    refs=$(hosted_refs) || exit 2
    decoded=$(percent_decode "$TARGET_URL")
    for ref in $refs; do
      [[ ${TARGET_URL,,} != *"$ref"* && ${decoded,,} != *"$ref"* ]] ||
        refuse "--set-passwords sets passwords only on a scratch project made for the drill, and the target is one of the BOS's own projects (production or preview)."
    done
    [[ -t 0 && -t 2 ]] || refuse '--set-passwords asks for each password at the terminal: run the drill at a terminal.'
  fi
  umask 077
  WORK=$(mktemp -d)
  trap 'rm -rf "$WORK"' EXIT
  CA_FILE="$WORK/ca.pem"
  local hosted=no
  [[ $TARGET_KIND == local ]] || hosted=yes
  if [[ $SOURCE == yes ]] && ! is_local_host "$(url_host "$SOURCE_URL")"; then hosted=yes; fi
  if [[ $hosted == yes ]]; then
    ((${#TOOL_PREFIX[@]} == 0)) ||
      refuse 'PG_TOOLS names a command that runs the tools elsewhere, which is for a database on this machine only. For a hosted one, name a folder in PG_TOOLS or put the tools on PATH.'
    [[ -n ${DATABASE_CA_CERT:-} ]] || refuse 'DATABASE_CA_CERT is not set: a hosted address is reached only over verified TLS.'
    printf '%s\n' "$DATABASE_CA_CERT" > "$CA_FILE"
    if command -v cygpath > /dev/null; then CA_FILE=$(cygpath -w "$CA_FILE"); fi
  fi
  export PGCONNECT_TIMEOUT=30 PGAPPNAME=shakti-restore-drill

  # The target is reachable, reads past the policies, and is empty (a copy) or restored (--pitr).
  local reads holds
  reads=$(query "$TARGET_URL" 'select rolsuper or rolbypassrls from pg_roles where rolname = current_user;' 2>&1 | scrub) ||
    refuse "RESTORE_TARGET_URL cannot be reached: $reads"
  [[ $reads == t ]] || refuse "RESTORE_TARGET_URL's login neither is a superuser nor bypasses row-level security, so its counts would be wrong: use the project's postgres."
  holds=$(query "$TARGET_URL" "select to_regclass('drizzle.__drizzle_migrations') is not null or to_regclass('public.entities') is not null;" 2>&1 | scrub)
  if [[ $MODE == copy && $holds != f ]]; then
    refuse "the target already holds the BOS's tables: restore a copy only into a new, empty project."
  fi
  if [[ $MODE == pitr && $holds != t ]]; then
    refuse "the target holds none of the BOS's tables: name the project Supabase restored."
  fi
  if [[ $SOURCE == yes ]]; then
    local source_reads same
    source_reads=$(query "$SOURCE_URL" 'select rolsuper or rolbypassrls from pg_roles where rolname = current_user;' 2>&1 | scrub) ||
      refuse "RESTORE_SOURCE_URL cannot be reached: $source_reads"
    [[ $source_reads == t ]] || refuse "RESTORE_SOURCE_URL's login neither is a superuser nor bypasses row-level security, so its counts would be wrong."
    if ! is_local_host "$(url_host "$SOURCE_URL")"; then
      [[ $(query "$SOURCE_URL" 'select current_user;' 2>&1 | scrub) == app_backup ]] ||
        refuse "RESTORE_SOURCE_URL does not sign in as app_backup: use the backup login, which only reads."
    fi
    same="select coalesce(host(inet_server_addr()), 'socket') || ':' || current_setting('port') || '/' || current_database() || '@' || pg_postmaster_start_time();"
    [[ $(query "$SOURCE_URL" "$same") != "$(query "$TARGET_URL" "$same")" ]] ||
      refuse 'RESTORE_SOURCE_URL and RESTORE_TARGET_URL are the same database.'
  fi

  if [[ $MODE == copy ]]; then
    # The copy's own time, as pg_dump wrote it: read in UTC, the time zone the backup job runs in.
    local list
    list=$(TZ=UTC0 pg_tool pg_restore --list < "$COPY" 2>&1) || refuse "pg_restore cannot list the copy: $list"
    local created
    created=$(sed -n 's/^;[[:space:]]*Archive created at \([0-9-]* [0-9:]*\).*$/\1/p' <<< "$list")
    COPY_TIME=$(date -u -d "$created" +%s 2> /dev/null) || refuse 'the copy names no time it was made.'
    grep -q '^;[[:space:]]*Format: CUSTOM' <<< "$list" || refuse "the copy is not in pg_dump's custom format."
    local tables
    tables=$(grep -c ' TABLE DATA ' <<< "$list" || true)
    NOTES+=("The copy: $(sed -n 's/^;[[:space:]]*Dumped by pg_dump version: \(.*\)$/pg_dump \1/p' <<< "$list") from PostgreSQL $(sed -n 's/^;[[:space:]]*Dumped from database version: \(.*\)$/\1/p' <<< "$list"), tables with data: $tables, size $(du -h "$COPY" | cut -f1).")

    # Step 2: the roles and extensions the copy refers to, each made only when missing.
    begin_step '2 Roles and extensions'
    local made=() present=() role ext out
    for role in "${ROLE_NAMES[@]}"; do
      if [[ $(query "$TARGET_URL" "select count(*) from pg_roles where rolname = '$role';") == 1 ]]; then
        present+=("$role")
      else
        out=$(execute "$TARGET_URL" "${ROLE_SQL[$role]};" 2>&1 | scrub) || fail_step '2 Roles and extensions' "$role could not be made: $out"
        made+=("$role")
      fi
    done
    for ext in "${EXTENSIONS[@]}"; do
      if [[ $(query "$TARGET_URL" "select count(*) from pg_extension where extname = '$ext';") == 1 ]]; then
        present+=("$ext")
      else
        out=$(execute "$TARGET_URL" "create extension if not exists $ext schema public;" 2>&1 | scrub) ||
          fail_step '2 Roles and extensions' "the extension $ext could not be made: $out"
        made+=("$ext")
      fi
    done
    end_step '2 Roles and extensions' pass "made: ${made[*]:-none}; there already: ${present[*]:-none}"

    # Step 3: the restore, its errors compared with the expected list.
    begin_step '3 Restore'
    local log="$WORK/restore.log" code=0
    pg_run "$TARGET_URL" pg_restore '--dbname={dsn}' --no-owner --role=postgres \
      --no-password --verbose < "$COPY" 2>&1 | scrub > "$log" || code=$?
    local errors ignored unexpected=0 seen=0 line entry message
    errors=$(restore_errors < "$log")
    ignored=$(ignored_errors < "$log")
    while IFS= read -r line; do
      [[ -n $line ]] || continue
      seen=$((seen + 1))
      entry=${line%%$'\t'*}
      message=${line#*$'\t'}
      if is_expected "$line"; then
        ERROR_ROWS+=("| $(md "$entry") | $(md "$message") | yes |")
      else
        unexpected=$((unexpected + 1))
        ERROR_ROWS+=("| $(md "$entry") | $(md "$message") | **no** |")
        printf '   unexpected: %s\n' "$line" >&2
      fi
    done <<< "$errors"
    if ((code > 1)); then
      fail_step '3 Restore' "pg_restore stopped (exit $code): $(tail -n 3 "$log" | tr '\n' ' ')"
    fi
    if ((seen != ignored)); then
      fail_step '3 Restore' "pg_restore ignored $ignored errors, and $seen could be read from its log"
    fi
    if ((code == 1 && seen == 0)); then
      fail_step '3 Restore' "pg_restore ended with a failure and named no error: $(tail -n 3 "$log" | tr '\n' ' ')"
    fi
    if ((unexpected > 0)); then
      fail_step '3 Restore' "errors listed: $seen, not on the expected list: $unexpected"
    fi
    local data
    data=$(grep -c '^pg_restore: processing data for table ' "$log" || true)
    if ((data < tables)); then
      fail_step '3 Restore' "tables whose data was restored: $data, of the $tables whose data the copy holds"
    fi
    end_step '3 Restore' pass "errors listed: $seen, all on the expected list; tables whose data was restored: $data, of $tables"
  else
    COPY_TIME=$(date -u -d "$restore_point" +%s 2> /dev/null) || refuse "--restore-point $restore_point is not a time."
  fi

  # Step 4: every migration is present exactly as written.
  begin_step '4 db:verify'
  local verified
  if verified=$(cd "$ROOT" && unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGSERVICE PGSERVICEFILE PGPASSFILE &&
    DATABASE_URL_MIGRATOR="$TARGET_URL" DATABASE_CA_CERT="${DATABASE_CA_CERT:-}" \
    pnpm --silent db:verify 2>&1 | scrub); then
    end_step '4 db:verify' pass "$(tail -n 1 <<< "$verified")"
  else
    fail_step '4 db:verify' "$(grep -v '^\s*$' <<< "$verified" | tail -n 4 | tr '\n' ' ')"
  fi

  # Step 5: the row counts, compared with the source's for the rows made before the copy's time.
  begin_step '5 Row counts'
  local table restored counted before source_before compared failed=0 name
  CUTOFF=$(utc $((COPY_TIME - COMPARE_MARGIN_SECONDS)))
  MONTH=$(date -u -d "@$COPY_TIME" +%Y-%m-01T00:00:00Z)
  for table in "${COUNT_TABLES[@]}"; do
    name=$table
    if [[ $table == audit_logs ]]; then name="audit_logs ($(date -u -d "@$COPY_TIME" +%Y-%m))"; fi
    restored=$(count_rows "$table" "${COUNT_COLUMN[$table]}" "$TARGET_URL" 2>&1 | scrub) ||
      fail_step '5 Row counts' "$table could not be counted: $restored"
    if [[ $SOURCE != yes ]]; then
      if [[ $restored == absent ]]; then
        COUNT_ROWS+=("| $name | not in this database | | | not compared |")
      else
        COUNT_ROWS+=("| $name | ${restored%%|*} | ${restored#*|} | | not compared |")
      fi
      continue
    fi
    counted=$(count_rows "$table" "${COUNT_COLUMN[$table]}" "$SOURCE_URL" 2>&1 | scrub) ||
      fail_step '5 Row counts' "$table could not be counted at the source: $counted"
    if [[ $restored == absent || $counted == absent ]]; then
      if [[ $restored == "$counted" ]]; then
        compared='in neither database'
      elif [[ $restored == absent ]]; then
        compared='**missing from the restore**'
        failed=1
      else
        compared='not at the source'
      fi
      COUNT_ROWS+=("| $name | ${restored%%|*} | | | $compared |")
      continue
    fi
    before=${restored#*|} source_before=${counted#*|}
    if [[ -z $before || -z $source_before ]]; then
      compared='no time column: not compared'
    elif ((before == source_before)); then
      compared=same
    elif ((before > source_before)); then
      compared="$((before - source_before)) more in the restore: removed at the source since"
    else
      compared="**$((source_before - before)) missing from the restore**"
      failed=1
    fi
    COUNT_ROWS+=("| $name | ${restored%%|*} | $before | $source_before | $compared |")
  done
  if ((failed)); then
    fail_step '5 Row counts' "rows the source had at the copy's time are missing from the restore"
  fi
  if [[ $SOURCE == yes ]]; then
    end_step '5 Row counts' pass 'no row the source had at the copy'"'"'s time is missing'
  else
    end_step '5 Row counts' pass 'counted; no source to compare with'
  fi

  # Step 6: a person signs in, when there is one at the terminal.
  begin_step '6 Sign-in'
  local answer=''
  if [[ $SET_PASSWORDS == yes ]]; then set_login_passwords; fi
  if [[ -t 0 && -t 2 ]]; then
    echo '   Sign in as an Executive on a site that uses this database, and open a lead, a quote and the activity log (DATABASE §10 step 6).' >&2
    while [[ $answer != yes && $answer != no ]]; do
      read -r -p '   Did it work? (yes or no) ' answer < /dev/tty
    done
  fi
  case $answer in
    yes) end_step '6 Sign-in' pass 'an Executive signed in and opened a lead, a quote and the activity log' ;;
    no) fail_step '6 Sign-in' 'the sign-in, a lead, a quote or the activity log did not work' ;;
    *) end_step '6 Sign-in' 'not checked' 'no person at the terminal: the whole time below stops before it' ;;
  esac

  # Step 7: the whole time against the RTO, the copy's age against the RPO.
  begin_step '7 Recovery targets'
  local whole=$(($(date -u +%s) - STARTED)) age=$((STARTED - COPY_TIME)) targets=pass
  ((whole <= RTO_SECONDS)) || targets=fail
  ((age <= RPO_MINUTES * 60)) || targets=fail
  local figure
  figure="whole drill $(duration "$whole") against the RTO of $(duration "$RTO_SECONDS"); the $([[ $MODE == pitr ]] && echo 'restore point' || echo "copy")'s age at the start $(duration $((age < 0 ? 0 : age))) against the RPO of $(duration $((RPO_MINUTES * 60)))"
  if [[ $targets == fail ]]; then fail_step '7 Recovery targets' "$figure"; fi
  end_step '7 Recovery targets' pass "$figure"
  write_record pass
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then main "$@"; fi
