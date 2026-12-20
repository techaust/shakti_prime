#!/usr/bin/env bash
# restore-drill-test.sh: checks tools/ops/restore-drill.sh: production and other addresses refused,
# the SHA-256 checked before anything runs or connects, pg_restore's errors read and an unexpected
# one failing the drill, the counts and the point-in-time mode, and no password on the command line
# of any process the scripts start (read by strace, or from /proc), on the screen or in the record.
# pg_restore and pg_dump are stand-ins that print what a test gives them; psql answers its version
# and hands the rest to the real one. The cases that connect use the database on this machine that
# the worktree's .env names (RESTORE_TEST_URL overrides it), migrated and seeded first, and a
# database of their own, drill_test, made here and dropped at the end. Run from the repository:
# bash tools/ops/restore-drill-test.sh
set -u
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
DRILL="$ROOT/tools/ops/restore-drill.sh"
WORK=$(mktemp -d)
LOCAL=${RESTORE_TEST_URL:-$(sed -n 's/^DATABASE_URL_MIGRATOR=//p' "$ROOT/.env" | tail -n 1)}
TEST_DB="${LOCAL%/*}/drill_test"
PASSWORD=$(sed -n 's#^[a-z]*://[^:]*:\([^@]*\)@.*#\1#p' <<< "$LOCAL")
cleanup() {
  psql "$LOCAL" --no-psqlrc --quiet --command='drop database if exists drill_test' > /dev/null 2>&1
  rm -rf "$WORK"
}
trap cleanup EXIT
fail=0
check() { # check <description> <command...>: passes when the command succeeds
  local what=$1
  shift
  if "$@"; then echo "ok   $what"; else echo "FAIL $what"; fail=1; fi
}
contains() { grep -qF -- "$2" "$1"; }
lacks() { ! grep -qF -- "$2" "$1"; }

# The stand-ins, in a folder PG_TOOLS names: psql answers its version (STUB_PSQL_VERSION) and
# hands everything else to the real psql; pg_restore answers its version (STUB_VERSION), a listing
# with the copy's time and STUB_TABLES tables' data, and a restore that prints the log in STUB_LOG;
# pg_dump answers its version (STUB_DUMP_VERSION) and writes a stand-in copy to its standard output.
# Every call but a version's is written down with its arguments, and with the SHA-256 of what it
# read on its standard input for pg_restore.
STUB="$WORK/bin"
mkdir -p "$STUB"
REAL_PSQL=$(command -v psql)
cat > "$STUB/psql" << EOF
#!/usr/bin/env bash
if [[ " \$* " == *" --version "* ]]; then echo psql >> "\$STUB_VERSIONS"; echo "psql (PostgreSQL) \${STUB_PSQL_VERSION:-17.6}"; exit 0; fi
printf 'psql %s\n' "\$*" >> "\$STUB_CALLS"
if [[ " \$* " == *" --command=\\password "* ]]; then exit 0; fi
exec "$REAL_PSQL" "\$@"
EOF
cat > "$STUB/pg_restore" << 'EOF'
#!/usr/bin/env bash
if [[ " $* " == *" --version "* ]]; then echo pg_restore >> "$STUB_VERSIONS"; echo "pg_restore (PostgreSQL) ${STUB_VERSION:-17.6}"; exit 0; fi
printf 'pg_restore %s (input %s)\n' "$*" "$(sha256sum | cut -d' ' -f1)" >> "$STUB_CALLS"
case " $* " in
  *" --list "*)
    printf ';\n; Archive created at %s UTC\n;     Format: CUSTOM\n' "${STUB_TIME:-2026-11-30 10:00:00}"
    printf ';     Dumped from database version: 17.6\n;     Dumped by pg_dump version: 17.6\n;\n'
    for i in $(seq 1 "${STUB_TABLES:-1}"); do printf '%d; 0 0 TABLE DATA public t%d postgres\n' "$i" "$i"; done ;;
  *)
    cat "$STUB_LOG"
    for i in $(seq 1 "${STUB_DATA:-${STUB_TABLES:-1}}"); do
      [[ $i == 0 ]] || printf 'pg_restore: processing data for table "public.t%d"\n' "$i"
    done
    exit "${STUB_EXIT:-0}" ;;
esac
EOF
cat > "$STUB/pg_dump" << 'EOF'
#!/usr/bin/env bash
if [[ " $* " == *" --version "* ]]; then echo pg_dump >> "$STUB_VERSIONS"; echo "pg_dump (PostgreSQL) ${STUB_DUMP_VERSION:-17.6}"; exit 0; fi
printf 'pg_dump %s (password %s)\n' "$*" "${PGPASSWORD:+given}" >> "$STUB_CALLS"
printf 'a stand-in copy'
EOF
# A command prefix as PG_TOOLS may name one (`docker run … <image>`): it notes that it ran and
# runs the named tool from the stand-ins' folder.
cat > "$WORK/run-elsewhere" << EOF
#!/usr/bin/env bash
printf 'prefix %s\n' "\$1" >> "\$STUB_CALLS"
exec "$STUB/\$1" "\${@:2}"
EOF
chmod +x "$STUB/psql" "$STUB/pg_restore" "$STUB/pg_dump" "$WORK/run-elsewhere"
export PG_TOOLS=$STUB STUB_CALLS="$WORK/calls" STUB_VERSIONS="$WORK/versions" STUB_LOG="$WORK/restore.log"
: > "$STUB_LOG"

COPY="$WORK/copy.dump"
printf 'a copy' > "$COPY"
SHA=$(sha256sum "$COPY" | cut -d' ' -f1)
REMOTE='postgresql://postgres.abcdefghijklmnopqrst:a-remote-secret@aws-0-ap-south-1.pooler.supabase.com:5432/postgres'
# Production's and preview's projects, as the person running a drill names them (made up here).
export PRODUCTION_PROJECT_REF=prodprojectrefmadeup PREVIEW_PROJECT_REF=previewprojectrefmad

# run <name> <args...>: runs the drill with a fresh record and call list; output in $WORK/<name>.out.
run() {
  local name=$1
  shift
  rm -f "$STUB_CALLS" "$STUB_VERSIONS" "$WORK/$name.md"
  bash "$DRILL" --record "$WORK/$name.md" "$@" < /dev/null > "$WORK/$name.out" 2>&1
  echo $? > "$WORK/$name.code"
}
code() { [[ $(cat "$WORK/$1.code") == "$2" ]]; }
untouched() { [[ ! -e $STUB_CALLS ]]; }

# Production, by its ref, whatever else holds; and BOS_ENVIRONMENT=production.
ref=$PRODUCTION_PROJECT_REF
RESTORE_TARGET_URL="postgresql://postgres.$ref:secret@aws-0-ap-south-1.pooler.supabase.com:5432/postgres" \
  run production --copy "$COPY" --sha256 "$SHA" --scratch
check 'production is refused by its ref' code production 2
check 'production: refused by name' contains "$WORK/production.out" 'names the production project'
check 'production: nothing connected' untouched
RESTORE_TARGET_URL="postgresql://postgres:secret@db.${ref^^}.supabase.co:5432/postgres" \
  run production-upper --copy "$COPY" --sha256 "$SHA" --scratch
check 'production is refused in capitals too' code production-upper 2
RESTORE_TARGET_URL="postgresql://postgres.$(printf '%%%02x' "'${ref:0:1}")${ref:1}:secret@aws-0-ap-south-1.pooler.supabase.com:5432/postgres" \
  run production-encoded --copy "$COPY" --sha256 "$SHA" --scratch
check 'production is refused percent-encoded too' contains "$WORK/production-encoded.out" 'names the production project'
BOS_ENVIRONMENT=production RESTORE_TARGET_URL="$TEST_DB" run environment --copy "$COPY" --sha256 "$SHA"
check 'BOS_ENVIRONMENT=production is refused' code environment 2
# A hosted target needs production's ref named, to refuse it; a malformed one is refused.
PRODUCTION_PROJECT_REF='' RESTORE_TARGET_URL=$REMOTE run no-ref --copy "$COPY" --sha256 "$SHA" --scratch
check 'a hosted target without PRODUCTION_PROJECT_REF is refused' contains "$WORK/no-ref.out" 'PRODUCTION_PROJECT_REF is not set'
check 'without PRODUCTION_PROJECT_REF: nothing connected' untouched
PRODUCTION_PROJECT_REF='Prod-Ref' RESTORE_TARGET_URL=$TEST_DB run bad-ref --copy "$COPY" --sha256 "$SHA"
check 'a malformed PRODUCTION_PROJECT_REF is refused' contains "$WORK/bad-ref.out" 'is not a Supabase project ref'

# Another address needs --scratch, and a hosted one the certificate; settings in an address and
# several hosts are refused.
RESTORE_TARGET_URL=$REMOTE run remote --copy "$COPY" --sha256 "$SHA"
check 'a remote target without --scratch is refused' contains "$WORK/remote.out" 'give --scratch'
RESTORE_TARGET_URL=$REMOTE DATABASE_CA_CERT='' run no-cert --copy "$COPY" --sha256 "$SHA" --scratch
check 'a hosted target without DATABASE_CA_CERT is refused' contains "$WORK/no-cert.out" 'DATABASE_CA_CERT is not set'
RESTORE_TARGET_URL="$TEST_DB?sslmode=disable" run settings --copy "$COPY" --sha256 "$SHA"
check 'an address with settings is refused' contains "$WORK/settings.out" 'settings of its own'
RESTORE_TARGET_URL='postgresql://postgres:x@127.0.0.1:1,evil.example:5432/postgres' run hosts --copy "$COPY" --sha256 "$SHA"
check 'an address with several hosts is refused' code hosts 2
check 'none of these printed a password' lacks "$WORK/remote.out" 'a-remote-secret'

# The SHA-256 first: a wrong one fails the drill before any tool runs or anything connects.
RESTORE_TARGET_URL='postgresql://postgres:secret@127.0.0.1:1/nothing' \
  run wrong-hash --copy "$COPY" --sha256 "$(printf '0%.0s' {1..64})"
check 'a wrong SHA-256 fails the drill' code wrong-hash 1
check 'a wrong SHA-256: no tool ran' test ! -e "$STUB_CALLS" -a ! -e "$STUB_VERSIONS"
check 'a wrong SHA-256: the record says fail' contains "$WORK/wrong-hash.md" '**Result: fail**'
check 'a wrong SHA-256: the record names step 1' contains "$WORK/wrong-hash.md" '| 1 The copy | fail |'
check 'the SHA-256 may be given in capitals' bash -c "RESTORE_TARGET_URL='$TEST_DB' STUB_VERSION=16.1 bash '$DRILL' --record '$WORK/upper.md' --copy '$COPY' --sha256 '${SHA^^}' 2>&1 | grep -q 'needs the PostgreSQL 17 client tools'"

# Where the tools are (PG_TOOLS) and their version, checked before anything connects.
RESTORE_TARGET_URL=$TEST_DB STUB_VERSION=16.4 run old-tools --copy "$COPY" --sha256 "$SHA"
check 'pg_restore 16 is refused' contains "$WORK/old-tools.out" 'The drill needs the PostgreSQL 17 client tools, and pg_restore in the folder PG_TOOLS names is 16.4.'
check 'pg_restore 16: nothing connected' untouched
RESTORE_TARGET_URL=$TEST_DB STUB_PSQL_VERSION=16.15 run old-psql --pitr --restore-point now
check 'psql 16 is refused' contains "$WORK/old-psql.out" 'and psql in the folder PG_TOOLS names is 16.15'
RESTORE_TARGET_URL=$TEST_DB PG_TOOLS="$WORK/no-such-command" run no-tools --copy "$COPY" --sha256 "$SHA"
check 'a PG_TOOLS that runs nothing is refused' contains "$WORK/no-tools.out" 'psql cannot be run through the command in PG_TOOLS'
RESTORE_TARGET_URL=$REMOTE DATABASE_CA_CERT=certificate PG_TOOLS="$WORK/run-elsewhere" run prefix-remote --copy "$COPY" --sha256 "$SHA" --scratch
check 'a command in PG_TOOLS is refused for a hosted target' contains "$WORK/prefix-remote.out" 'for a database on this machine only'

# Reading pg_restore's errors.
. "$DRILL"
set +eu +o pipefail
cat > "$WORK/sample.log" << 'EOF'
pg_restore: connecting to database for restore
pg_restore: creating SCHEMA "public"
pg_restore: while PROCESSING TOC:
pg_restore: from TOC entry 6; 2615 2200 SCHEMA public pg_database_owner
pg_restore: error: could not execute query: ERROR:  schema "public" already exists
Command was: CREATE SCHEMA public;
pg_restore: from TOC entry 4812; 826 2200 DEFAULT ACL DEFAULT PRIVILEGES FOR TABLES postgres
pg_restore: error: could not execute query: ERROR:  permission denied to change default privileges
Command was: ALTER DEFAULT PRIVILEGES FOR ROLE supabase_admin GRANT ALL ON TABLES TO postgres;
pg_restore: error: could not execute query: ERROR:  a second error of the same entry
pg_restore: while FINALIZING:
pg_restore: error: could not execute query: ERROR:  after the entries
pg_restore: warning: errors ignored on restore: 4
EOF
errors=$(restore_errors < "$WORK/sample.log")
check 'each error is read with its entry' test "$(sed -n 1p <<< "$errors")" = $'SCHEMA public pg_database_owner\tERROR: schema "public" already exists'
check 'an entry with spaces is read whole' test "$(sed -n 2p <<< "$errors")" = $'DEFAULT ACL DEFAULT PRIVILEGES FOR TABLES postgres\tERROR: permission denied to change default privileges'
check 'a second error of an entry keeps the entry' test "$(sed -n 3p <<< "$errors" | cut -f1)" = 'DEFAULT ACL DEFAULT PRIVILEGES FOR TABLES postgres'
check 'an error outside the entries has none' test "$(sed -n 4p <<< "$errors" | cut -f1)" = '(no entry)'
check 'the ignored count is read' test "$(ignored_errors < "$WORK/sample.log")" = 4
check 'no ignored count reads as 0' test "$(ignored_errors < /dev/null)" = 0

# Masking.
check 'an address is printed with its password masked' test "$(mask_url 'postgresql://u.ref:p%40ss@h:5432/postgres')" = 'postgresql://u.ref:***@h:5432/postgres'
check 'the tools get the address without its password' test "$(url_without_password 'postgresql://u:p%40ss@h:5432/db')" = 'postgresql://u@h:5432/db'
check 'a password is decoded for PGPASSWORD' test "$(percent_decode 'p%40ss%2Fw')" = 'p@ss/w'
SECRETS=()
remember_secrets 'postgresql://u:p%40ss@h/db'
check 'scrub masks a password as written and decoded' test "$(printf 'p%%40ss and p@ss\n' | scrub)" = '*** and ***'

# The cases that connect: a database of their own on this machine, beside the worktree's
# migrated and seeded one.
if [[ $(psql "$LOCAL" -XAtc "select to_regclass('drizzle.__drizzle_migrations') is not null" 2> /dev/null) != t ]]; then
  echo "FAIL the local database ($(mask_url "$LOCAL")) is not migrated: run pnpm db:migrate and pnpm db:seed first"
  exit 1
fi
if ! psql "$LOCAL" --no-psqlrc --quiet --command='drop database if exists drill_test' --command='create database drill_test' > /dev/null 2>&1; then
  echo "FAIL cannot make drill_test on the local database ($(mask_url "$LOCAL"))"
  exit 1
fi

# A copy is not restored over a database that holds the BOS's tables.
RESTORE_TARGET_URL=$LOCAL run not-empty --copy "$COPY" --sha256 "$SHA"
check 'a target holding the BOS is refused for a copy' contains "$WORK/not-empty.out" 'already holds the BOS'

# An error off the expected list fails the drill at step 3, with every error in the record.
cp "$WORK/sample.log" "$STUB_LOG"
RESTORE_TARGET_URL=$TEST_DB STUB_EXIT=1 run unexpected --copy "$COPY" --sha256 "$SHA"
check 'an unexpected restore error fails the drill' code unexpected 1
check 'unexpected: steps 1 and 2 passed' contains "$WORK/unexpected.md" '| 2 Roles and extensions | pass |'
check 'unexpected: step 3 fails' contains "$WORK/unexpected.md" 'not on the expected list: 3'
check 'unexpected: the record marks an expected error' contains "$WORK/unexpected.md" 'schema "public" already exists | yes |'
check 'unexpected: the record lists the error' contains "$WORK/unexpected.md" 'after the entries | **no** |'
check 'an error expected only for another owner is unexpected' contains "$WORK/unexpected.md" '| DEFAULT ACL DEFAULT PRIVILEGES FOR TABLES postgres | ERROR: permission denied to change default privileges | **no** |'
check 'unexpected: the extensions were made' bash -c "psql '$TEST_DB' -XAtc \"select count(*) from pg_extension where extname in ('pg_trgm', 'btree_gist', 'vector')\" | grep -qx 3"
check 'no password on any command line' lacks "$STUB_CALLS" "$PASSWORD"
check 'no password in the record' lacks "$WORK/unexpected.md" "$PASSWORD"
check 'no password on the screen' lacks "$WORK/unexpected.out" "$PASSWORD"

# Only the expected errors (the first local run's): step 3 passes.
cat > "$STUB_LOG" << 'EOF'
pg_restore: while PROCESSING TOC:
pg_restore: from TOC entry 18; 2615 2200 SCHEMA public pg_database_owner
pg_restore: error: could not execute query: ERROR:  schema "public" already exists
Command was: CREATE SCHEMA public;
pg_restore: from TOC entry 3724; 826 16454 DEFAULT ACL DEFAULT PRIVILEGES FOR SEQUENCES supabase_admin
pg_restore: error: could not execute query: ERROR:  permission denied to change default privileges
pg_restore: from TOC entry 3726; 826 16456 DEFAULT ACL DEFAULT PRIVILEGES FOR FUNCTIONS supabase_admin
pg_restore: error: could not execute query: ERROR:  permission denied to change default privileges
pg_restore: from TOC entry 3725; 826 16455 DEFAULT ACL DEFAULT PRIVILEGES FOR TABLES supabase_admin
pg_restore: error: could not execute query: ERROR:  permission denied to change default privileges
pg_restore: warning: errors ignored on restore: 4
EOF
RESTORE_TARGET_URL=$TEST_DB STUB_EXIT=1 run expected --copy "$COPY" --sha256 "$SHA"
check 'only expected errors: step 3 passes' contains "$WORK/expected.md" '| 3 Restore | pass | '
check 'only expected errors: each is counted' contains "$WORK/expected.md" 'errors listed: 4, all on the expected list'
check 'only expected errors: each is marked expected' test "$(grep -c ' | yes |$' "$WORK/expected.md")" = 4

# A count of ignored errors that the log does not account for fails the drill.
printf 'pg_restore: warning: errors ignored on restore: 2\n' > "$STUB_LOG"
RESTORE_TARGET_URL=$TEST_DB STUB_EXIT=1 run miscount --copy "$COPY" --sha256 "$SHA"
check 'errors not read from the log fail the drill' contains "$WORK/miscount.md" 'ignored 2 errors, and 0 could be read'

# A clean restore of the stand-in leaves the database empty, so db:verify fails at step 4.
: > "$STUB_LOG"
RESTORE_TARGET_URL=$TEST_DB run clean --copy "$COPY" --sha256 "$SHA"
check 'a clean restore passes step 3' contains "$WORK/clean.md" '| 3 Restore | pass |'
check 'db:verify on a database without the migrations fails step 4' contains "$WORK/clean.md" '| 4 db:verify | fail |'
check 'clean: the record holds the copy time' contains "$WORK/clean.md" '2026-11-30T10:00:00Z'

# Point-in-time recovery on the local database, compared with drill_test (no BOS tables): steps 4
# to 7 pass, every table is "not at the source", and a person not at the terminal leaves step 6
# not checked.
RESTORE_TARGET_URL=$LOCAL RESTORE_SOURCE_URL=$TEST_DB run pitr --pitr --restore-point "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --source
check 'point-in-time: passes' contains "$WORK/pitr.md" '**Result: pass**'
check 'point-in-time: no step 1 to 3' lacks "$WORK/pitr.md" '| 3 Restore'
check 'point-in-time: db:verify passes' contains "$WORK/pitr.md" '| 4 db:verify | pass |'
check 'point-in-time: the counts are compared' contains "$WORK/pitr.md" '| entities |'
check 'point-in-time: step 6 not checked' contains "$WORK/pitr.md" '| 6 Sign-in | not checked |'
check 'point-in-time: a copy is refused in this mode' bash -c "RESTORE_TARGET_URL='$LOCAL' bash '$DRILL' --pitr --restore-point now --copy '$COPY' --sha256 '$SHA' 2>&1 | grep -q 'restores no copy'"
RESTORE_TARGET_URL=$TEST_DB run pitr-empty --pitr --restore-point "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
check 'point-in-time: a target without the BOS is refused' contains "$WORK/pitr-empty.out" 'holds none of the BOS'
RESTORE_TARGET_URL=$LOCAL RESTORE_SOURCE_URL=$LOCAL run same --pitr --restore-point "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --source
check 'the source may not be the target' code same 2
# The same database under the local host's other name, whichever of the two .env uses.
case $LOCAL in
  *@localhost[:/]*) SAME=${LOCAL/@localhost/@127.0.0.1} ;;
  *) SAME=${LOCAL/@127.0.0.1/@localhost} ;;
esac
check 'the local address is written under its other name' test "$SAME" != "$LOCAL"
RESTORE_TARGET_URL=$LOCAL RESTORE_SOURCE_URL=$SAME run same-host --pitr --restore-point "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --source
check 'the source may not be the target under another name' contains "$WORK/same-host.out" 'are the same database'
RESTORE_TARGET_URL=$LOCAL run old-point --pitr --restore-point "$(date -u -d '-1 hour' +%Y-%m-%dT%H:%M:%SZ)"
check 'a restore point older than the RPO fails' contains "$WORK/old-point.md" '| 7 Recovery targets | fail |'

# The copy reaches pg_restore on its standard input, for the listing and the restore.
: > "$STUB_LOG"
RESTORE_TARGET_URL=$TEST_DB run stdin --copy "$COPY" --sha256 "$SHA"
check 'the copy is listed from standard input' grep -qE "^pg_restore --list \(input $SHA\)$" "$STUB_CALLS"
check 'the copy is restored from standard input' grep -qE "^pg_restore .*--verbose \(input $SHA\)$" "$STUB_CALLS"
check 'the copy is never named to pg_restore by its path' lacks "$STUB_CALLS" "$COPY"

# PG_TOOLS as a command: every tool runs through it, for a database on this machine.
RESTORE_TARGET_URL=$TEST_DB PG_TOOLS="$WORK/run-elsewhere" run prefix --copy "$COPY" --sha256 "$SHA"
check 'a command in PG_TOOLS runs pg_restore' contains "$STUB_CALLS" 'prefix pg_restore'
check 'a command in PG_TOOLS runs psql' contains "$STUB_CALLS" 'prefix psql'
check 'a command in PG_TOOLS: the restore passes step 3' contains "$WORK/prefix.md" '| 3 Restore | pass |'
check 'a command in PG_TOOLS: the tools are named in the record' contains "$WORK/prefix.md" '| Tools | psql (PostgreSQL) 17.6; pg_restore (PostgreSQL) 17.6 |'

# No PG_TOOLS: the tools on PATH.
RESTORE_TARGET_URL=$LOCAL PG_TOOLS='' PATH="$STUB:$PATH" run on-path --pitr --restore-point "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
check 'without PG_TOOLS the tools on PATH are used' contains "$WORK/on-path.md" '**Result: pass**'
RESTORE_TARGET_URL=$LOCAL PG_TOOLS='' STUB_PSQL_VERSION=16.2 PATH="$STUB:$PATH" run on-path-16 --pitr --restore-point "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
check 'without PG_TOOLS a psql below 17 on PATH is refused' contains "$WORK/on-path-16.out" 'and psql on PATH is 16.2.'

# make-copy.sh: the backup job's flags and schemas, the tools' version, the table check.
MAKE="$ROOT/tools/ops/make-copy.sh"
rm -f "$STUB_CALLS"
COPY_SOURCE_URL=$LOCAL STUB_TABLES=500 bash "$MAKE" "$WORK/made.dump" > "$WORK/make.out" 2>&1
check 'make-copy keeps the copy' contains "$WORK/make.out" "Kept $WORK/made.dump (SHA-256 $(sha256sum "$WORK/made.dump" | cut -d' ' -f1)), the data of 500 tables"
check 'make-copy: the copy is what pg_dump wrote' test "$(cat "$WORK/made.dump")" = 'a stand-in copy'
check "make-copy: the backup job's flags" grep -qE '^pg_dump --dbname=[^ ]* --format=custom --compress=9 --no-password --schema=public --schema=app --schema=audit_archive --schema=audit_partitions --schema=crm_partitions --schema=messaging_partitions --schema=drizzle \(password given\)$' "$STUB_CALLS"
check 'make-copy: no password on a command line' lacks "$STUB_CALLS" "$PASSWORD"
check 'make-copy: no password on the screen' lacks "$WORK/make.out" "$PASSWORD"
COPY_SOURCE_URL=$LOCAL STUB_TABLES=3 bash "$MAKE" "$WORK/short.dump" > "$WORK/short.out" 2>&1
check 'make-copy: a copy missing tables is not kept' bash -c "grep -q 'holds the data of 3 tables' '$WORK/short.out' && test ! -e '$WORK/short.dump'"
COPY_SOURCE_URL=$LOCAL STUB_DUMP_VERSION=16.15 bash "$MAKE" "$WORK/old.dump" > "$WORK/old-dump.out" 2>&1
check 'make-copy: pg_dump 16 is refused' contains "$WORK/old-dump.out" 'and pg_dump in the folder PG_TOOLS names is 16.15'
COPY_SOURCE_URL=$REMOTE bash "$MAKE" "$WORK/remote.dump" > "$WORK/make-remote.out" 2>&1
check 'make-copy: an address not on this machine is refused' contains "$WORK/make-remote.out" 'copies a local database only'
COPY_SOURCE_URL=$LOCAL PG_TOOLS="$WORK/run-elsewhere" STUB_TABLES=500 bash "$MAKE" "$WORK/prefixed.dump" > "$WORK/make-prefix.out" 2>&1
check 'make-copy through a command in PG_TOOLS' bash -c "grep -q '^Kept' '$WORK/make-prefix.out' && test \"\$(cat '$WORK/prefixed.dump')\" = 'a stand-in copy'"

# --- The fix round's cases (the review of 30-11-2026) ---

# Every process the drill starts: its command line, read by strace (each execve) where it exists,
# else by reading /proc/<pid>/cmdline of every process while the drill runs.
traced() { # traced <log> <command...>
  local log=$1
  shift
  if command -v strace > /dev/null && strace -f -qq -e trace=execve -o /dev/null true 2> /dev/null; then
    strace -f -qq -e trace=execve -s 65535 -o "$log" "$@"
  else
    "$@" &
    local pid=$! f
    while kill -0 "$pid" 2> /dev/null; do
      for f in /proc/[0-9]*/cmdline; do tr '\0' ' ' < "$f" 2> /dev/null && echo; done >> "$log"
    done
    wait "$pid"
  fi
}
: > "$STUB_LOG"
rm -f "$STUB_CALLS"
RESTORE_TARGET_URL=$TEST_DB traced "$WORK/execs-copy" bash "$DRILL" --record "$WORK/traced.md" --copy "$COPY" --sha256 "$SHA" < /dev/null > "$WORK/traced.out" 2>&1
check 'traced: the copy drill ran its steps' contains "$WORK/traced.md" '| 3 Restore | pass |'
check 'traced: the copy drill started processes' test -s "$WORK/execs-copy"
check 'no password on the command line of any process of a copy drill' lacks "$WORK/execs-copy" "$PASSWORD"
RESTORE_TARGET_URL=$LOCAL RESTORE_SOURCE_URL=$TEST_DB traced "$WORK/execs-pitr" bash "$DRILL" --record "$WORK/traced-pitr.md" --pitr --restore-point "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --source < /dev/null > "$WORK/traced-pitr.out" 2>&1
check 'traced: the point-in-time drill passed' contains "$WORK/traced-pitr.md" '**Result: pass**'
check 'no password on the command line of any process of a point-in-time drill' lacks "$WORK/execs-pitr" "$PASSWORD"
COPY_SOURCE_URL=$LOCAL STUB_TABLES=500 traced "$WORK/execs-make" bash "$ROOT/tools/ops/make-copy.sh" "$WORK/traced.dump" > "$WORK/traced-make.out" 2>&1
check 'traced: make-copy kept its copy' contains "$WORK/traced-make.out" 'Kept'
check 'no password on the command line of any process of make-copy' lacks "$WORK/execs-make" "$PASSWORD"

# An @ or a / written as it is in a password is refused, before anything connects, and no part of
# the password reaches the screen; every parser splits at the first @, as libpq does.
RESTORE_TARGET_URL='postgresql://postgres:made-up@pass@127.0.0.1:1/x' run raw-at --pitr --restore-point now
check 'an unencoded @ in the password is refused' contains "$WORK/raw-at.out" 'Write @ as %40'
check 'an unencoded @: no part of the password shown' lacks "$WORK/raw-at.out" 'pass@'
check 'an unencoded @: nothing connected' untouched
RESTORE_TARGET_URL='postgresql://postgres:made/up@127.0.0.1:1/x' run raw-slash --pitr --restore-point now
check 'an unencoded / in the password is refused' contains "$WORK/raw-slash.out" 'Write @ as %40 and / as %2F'
RESTORE_TARGET_URL=$TEST_DB RESTORE_SOURCE_URL='postgresql://u:p@ss@127.0.0.1:1/x' run raw-source --copy "$COPY" --sha256 "$SHA" --source
check 'an unencoded @ in the source is refused' contains "$WORK/raw-source.out" 'RESTORE_SOURCE_URL has an @ or a /'
check 'the host is read after the first @' test "$(url_host 'postgresql://u:p%40ss@h.example:5/db')" = 'h.example'
check 'the user is read before the first :' test "$(url_user 'postgresql://app_backup.abcdefghijklmnopqrst:p%3As@h/db')" = 'app_backup.abcdefghijklmnopqrst'
check 'a password-less address keeps its user' test "$(url_without_password 'postgresql://u@h:5/db')" = 'postgresql://u@h:5/db'

# libpq's environment cannot send a tool elsewhere: these would, were they kept.
RESTORE_TARGET_URL=$LOCAL PGHOSTADDR=203.0.113.9 PGSERVICE=no-such-service PGPORT=1 PGUSER=nobody PGDATABASE=nothing PGPASSFILE=/nonexistent PGSERVICEFILE=/nonexistent \
  run libpq-env --pitr --restore-point "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
check "libpq's environment is cleared for every tool" contains "$WORK/libpq-env.md" '**Result: pass**'

# An IP literal or a host that is not on this machine needs --scratch.
for target in 'postgresql://postgres:x@203.0.113.5:5432/postgres' 'postgresql://postgres:x@[2001:db8::1]:5432/postgres' 'postgresql://postgres:x@db.example.invalid:5432/postgres'; do
  RESTORE_TARGET_URL=$target run needs-scratch --pitr --restore-point now
  check "needs --scratch: $(mask_url "$target")" contains "$WORK/needs-scratch.out" 'give --scratch'
done

# A source not on this machine must be the backup login, app_backup, never the project's postgres.
RESTORE_TARGET_URL=$LOCAL RESTORE_SOURCE_URL='postgresql://postgres.abcdefghijklmnopqrst:made-up@aws-0-ap-south-1.pooler.supabase.com:5432/postgres' \
  run source-postgres --pitr --restore-point now --source
check 'a hosted source as postgres is refused' contains "$WORK/source-postgres.out" 'must be the backup login app_backup'
check 'a hosted source as postgres: nothing connected' untouched
RESTORE_TARGET_URL=$LOCAL RESTORE_SOURCE_URL='postgresql://reporter:made-up@source.example.invalid:5432/postgres' \
  run source-other --pitr --restore-point now --source
check 'a hosted source as another login is refused' contains "$WORK/source-other.out" 'must be the backup login app_backup'

# --set-passwords: a scratch project only, at a terminal; each site role through psql's \password.
RESTORE_TARGET_URL=$TEST_DB run set-local --copy "$COPY" --sha256 "$SHA" --set-passwords
check '--set-passwords is refused on this machine' contains "$WORK/set-local.out" "the worktree's own"
RESTORE_TARGET_URL='postgresql://postgres:made-up@scratch.example.invalid:5432/postgres' run set-tty --copy "$COPY" --sha256 "$SHA" --scratch --set-passwords
check '--set-passwords is refused without a terminal' contains "$WORK/set-tty.out" 'run the drill at a terminal'
check '--set-passwords without a terminal: nothing connected' untouched
rm -f "$STUB_CALLS"
(
  tools_from_env
  TARGET_URL=$TEST_DB
  set_login_passwords
) > /dev/null 2>&1
for role in app_user auth_service outbox_publisher app_reader; do
  check "--set-passwords asks psql for $role's password" contains "$STUB_CALLS" "--command=\\password $role"
done
check '--set-passwords: no password on a command line' lacks "$STUB_CALLS" "$PASSWORD"

# Step 3 fails when pg_restore fails and names no error, and when fewer tables' data are restored
# than the copy holds.
: > "$STUB_LOG"
RESTORE_TARGET_URL=$TEST_DB STUB_EXIT=1 run silent-failure --copy "$COPY" --sha256 "$SHA"
check 'a failed pg_restore that names no error fails step 3' contains "$WORK/silent-failure.md" 'pg_restore ended with a failure and named no error'
RESTORE_TARGET_URL=$TEST_DB STUB_TABLES=3 STUB_DATA=1 run short-data --copy "$COPY" --sha256 "$SHA"
check 'fewer tables restored than the copy holds fails step 3' contains "$WORK/short-data.md" "tables whose data was restored: 1, of the 3 whose data the copy holds"
RESTORE_TARGET_URL=$TEST_DB STUB_TABLES=3 run all-data --copy "$COPY" --sha256 "$SHA"
check 'every table restored passes step 3' contains "$WORK/all-data.md" 'tables whose data was restored: 3, of 3'

# --started counts the whole time from when the recovery began, for a copy too.
RESTORE_TARGET_URL=$TEST_DB run started --copy "$COPY" --sha256 "$SHA" --started "$(date -u -d '-5 hours' +%Y-%m-%dT%H:%M:%SZ)"
check '--started is honoured for a copy' contains "$WORK/started.md" 'the whole time counts from there'

# --- The second fix round's cases (the re-check of 30-11-2026) ---

# R1: the addresses' form is checked before step 1, so a wrong SHA-256 with a malformed address
# writes no record and shows no part of the password.
for target in 'postgresql://postgres:madeup/secret@scratch.example.invalid:5432/postgres' 'postgresql://postgres:madeup@secret@scratch.example.invalid:5432/postgres'; do
  RESTORE_TARGET_URL=$target run raw-before-hash --copy "$COPY" --sha256 "$(printf '0%.0s' {1..64})" --scratch
  check "a malformed address is refused before step 1: $(mask_url "${target/madeup/x}")" code raw-before-hash 2
  check 'a malformed address before step 1: no record written' test ! -e "$WORK/raw-before-hash.md"
  check 'a malformed address before step 1: no part of the password shown' lacks "$WORK/raw-before-hash.out" 'secret'
  check 'a malformed address before step 1: step 1 did not run' lacks "$WORK/raw-before-hash.out" '== 1 The copy'
done
RESTORE_TARGET_URL=$TEST_DB RESTORE_SOURCE_URL='postgresql://app_backup:madeup/secret@source.example.invalid:5432/postgres' \
  run raw-source-before-hash --copy "$COPY" --sha256 "$(printf '0%.0s' {1..64})" --source
check 'a malformed source is refused before step 1' bash -c "test ! -e '$WORK/raw-source-before-hash.md' && grep -q 'RESTORE_SOURCE_URL has an @ or a /' '$WORK/raw-source-before-hash.out'"

# R2: --set-passwords never on one of the BOS's hosted projects, as PRODUCTION_PROJECT_REF and
# PREVIEW_PROJECT_REF name them.
for ref in "$PRODUCTION_PROJECT_REF" "$PREVIEW_PROJECT_REF"; do
  RESTORE_TARGET_URL="postgresql://postgres.$ref:made-up@aws-0-ap-south-1.pooler.supabase.com:5432/postgres" \
    run set-hosted --pitr --restore-point now --scratch --set-passwords
  check "--set-passwords is refused on the BOS's project $ref" bash -c "grep -qF \"one of the BOS's own projects\" '$WORK/set-hosted.out' || grep -qF 'names the production project' '$WORK/set-hosted.out'"
  check "--set-passwords on $ref: nothing connected" untouched
done
RESTORE_TARGET_URL="postgresql://postgres.$(printf '%%%02x' "'${PREVIEW_PROJECT_REF:0:1}")${PREVIEW_PROJECT_REF:1}:made-up@aws-0-ap-south-1.pooler.supabase.com:5432/postgres" \
  run set-hosted-encoded --pitr --restore-point now --scratch --set-passwords
check '--set-passwords is refused on a percent-encoded preview ref' contains "$WORK/set-hosted-encoded.out" "one of the BOS's own projects"
PREVIEW_PROJECT_REF='not a ref' RESTORE_TARGET_URL=$REMOTE run set-bad-preview --pitr --restore-point now --scratch --set-passwords
check 'a malformed PREVIEW_PROJECT_REF is refused' contains "$WORK/set-bad-preview.out" 'PREVIEW_PROJECT_REF is not a Supabase project ref'

# R4: in Git Bash on Windows (MSYSTEM set), psql's \password runs under winpty.
WINPTY="$WORK/winpty-bin"
mkdir -p "$WINPTY"
printf '#!/usr/bin/env bash\nprintf "winpty %%s\\n" "${1##*/}" >> "$STUB_CALLS"\nexec "$@"\n' > "$WINPTY/winpty"
chmod +x "$WINPTY/winpty"
rm -f "$STUB_CALLS"
(
  tools_from_env
  TARGET_URL=$TEST_DB
  MSYSTEM=MINGW64 PATH="$WINPTY:$PATH"
  set_login_passwords
) > /dev/null 2>&1
check 'in Git Bash on Windows, psql asks for passwords under winpty' test "$(grep -c '^winpty psql$' "$STUB_CALLS" 2> /dev/null)" = 4
check 'under winpty each role is still asked for' test "$(grep -c -- '--command=\\password ' "$STUB_CALLS" 2> /dev/null)" = 4
rm -f "$STUB_CALLS"
(
  tools_from_env
  TARGET_URL=$TEST_DB
  unset MSYSTEM
  set_login_passwords
) > /dev/null 2>&1
check 'elsewhere, psql runs without winpty' bash -c "! grep -q '^winpty' '$STUB_CALLS'"

if ((fail)); then
  echo 'restore-drill-test: failed'
  exit 1
fi
echo 'restore-drill-test: every check passed'
