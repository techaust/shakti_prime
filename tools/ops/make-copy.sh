#!/usr/bin/env bash
# make-copy.sh <file>: for this machine only. Copies the local database exactly as the backup job of
# infra/aws/backups.yaml copies production (docs/05-database.md §10): the same schemas,
# `pg_dump --format=custom --compress=9`, the same check that the copy holds the data of every table
# the login may read, in UTC, and the same last line with its SHA-256. The restore drill's local
# runs restore what it writes (tools/ops/restore-drill.sh).
#
# The address is COPY_SOURCE_URL, or else DATABASE_URL_MIGRATOR, from the environment or the
# repository's .env: the local migrator, which reads past the policies as app_backup does on
# production. app_backup itself has no password here, and the migrator may not take its role (the
# migrator's grant of it carries neither SET nor INHERIT). Any address not on this machine is
# refused.
# PG_TOOLS says where the PostgreSQL 17 client tools are, as for restore-drill.sh (a folder, or a
# command the tool's name follows); the tools on PATH when it is empty. pg_dump writes the copy to
# its standard output, so it lands here wherever the tools run; such a copy carries no offsets of
# its tables' data, which matters only to a restore that skips around in it, and the drill reads a
# copy from start to end.
set -euo pipefail

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
. "$ROOT/tools/ops/restore-drill.sh"
PROG=make-copy

out=${1:-}
[[ -n $out && $# -eq 1 ]] || {
  echo 'usage: make-copy.sh <file>' >&2
  exit 2
}
[[ ! -e $out ]] || refuse "$out exists already."

url=${COPY_SOURCE_URL:-${DATABASE_URL_MIGRATOR:-}}
if [[ -z $url && -f $ROOT/.env ]]; then
  url=$(sed -n 's/^DATABASE_URL_MIGRATOR=//p' "$ROOT/.env" | tail -n 1)
fi
[[ -n $url ]] || refuse 'neither COPY_SOURCE_URL nor DATABASE_URL_MIGRATOR is set.'
check_address COPY_SOURCE_URL "$url"
is_local_host "$(url_host "$url")" || refuse 'the address is not on this machine: this helper copies a local database only.'
remember_secrets "$url"

# The backup job's schemas, read from its template so the two cannot differ.
schemas=$(grep -A 2 '"Name": "SCHEMAS"' "$ROOT/infra/aws/backups.yaml" |
  sed -n 's/^ *"Value": "\([a-z_ ]*\)"$/\1/p')
[[ -n $schemas ]] || refuse 'the schemas cannot be read from infra/aws/backups.yaml.'

tools_from_env
for tool in psql pg_dump pg_restore; do require_tool "$tool" > /dev/null; done

export TZ=UTC0 PGCONNECT_TIMEOUT=30 PGAPPNAME=shakti-make-copy
# How many tables of the BOS's schemas the login may read: the backup job's own query.
expected=$(pg_run "$url" psql '--dbname={dsn}' --no-psqlrc --no-password --tuples-only \
  --no-align --quiet --set=ON_ERROR_STOP=1 --set=schemas="$schemas" <<'SQL' 2>&1 | scrub
select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = any (string_to_array(:'schemas', ' '))
   and c.relkind = 'r'
   and has_table_privilege(c.oid, 'SELECT')
   and not exists (select 1 from pg_depend d
                    where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e');
SQL
)
if ! [[ $expected =~ ^[0-9]+$ ]] || [ "$expected" -lt 50 ]; then
  refuse "the login may read ${expected:-no} tables, fewer than the BOS has. Nothing was copied."
fi

args=()
for schema in $schemas; do args+=("--schema=$schema"); done
umask 077
errors=$(mktemp)
trap 'rm -f "$errors"' EXIT
if ! pg_run "$url" pg_dump '--dbname={dsn}' --format=custom --compress=9 \
  --no-password "${args[@]}" > "$out" 2> "$errors"; then
  scrub < "$errors" >&2
  rm -f "$out"
  refuse 'pg_dump could not copy the database. Nothing was kept.'
fi
tables=$(pg_tool pg_restore --list < "$out" | grep -c ' TABLE DATA ' || true)
if [ "$tables" -lt "$expected" ]; then
  rm -f "$out"
  refuse "the copy holds the data of ${tables} tables; the login may read ${expected}. Nothing was kept."
fi
sha=$(sha256sum "$out" | cut -d' ' -f1)
echo "Kept $out (SHA-256 $sha), the data of $tables tables, $(du -h "$out" | cut -f1)."
