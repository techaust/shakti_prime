#!/usr/bin/env bash
# restore.sh: after a restart of the PC, puts the lead's tools back into /tmp/push when they are gone
set -eu; here="$(cd "$(dirname "$0")" && pwd)"; mkdir -p /tmp/push/out2
[ -f /tmp/push/seats.json ] && [ /tmp/push/seats.json -nt "$here/seats.json" ] || cp "$here"/seats.json /tmp/push/
for f in "$here"/*; do b=$(basename "$f"); [ -f "$f" ] && [ ! -f "/tmp/push/$b" ] && cp "$f" /tmp/push/ || true; done
cp -n "$here"/out2/* /tmp/push/out2/ 2>/dev/null || true; ls /tmp/push | wc -l
