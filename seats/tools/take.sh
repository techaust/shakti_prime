#!/usr/bin/env bash
# take.sh <run id> <project> <part>: fetches that part's report, puts each picture that differs over its baseline in docs-push, and lists what failed for another reason
set -eu; R=techaust/shakti_prime; id=$1; p=$2; n=$3; T="C:/Users/r4rup/AppData/Local/Temp/claude/s/421370094262/scratchpad/run-$id/$p-$n"
[ -d "$T/test-results" ] || { mkdir -p "$T"; gh run download "$id" --repo $R -n "e2e-report-$p-$n" -D "$T"; }
cd D:/shakti-wt/docs-push; S=apps/web/e2e/__screenshots__/$p
find "$T" -name '*-actual.png' -not -path '*retry*' | while read -r f; do b=$(basename "$f" -actual.png); m=$(find "$S" -name "$b.png"); c=$(printf '%s' "$m" | grep -c . || true)
  if [ "$c" = 1 ]; then cp "$f" "$m"; echo "put $m"; else echo "NO SINGLE BASELINE ($c): $b  $(dirname "$f" | xargs -0 basename)"; fi; done
J=$(gh run view "$id" --repo $R --json jobs --jq ".jobs[]|select(.name==\"End-to-end ($p, part $n)\")|.databaseId")
gh api --allow-escape-sequences "repos/$R/actions/jobs/$J/logs" 2>/dev/null | tr -d '\r' | sed 's/\x1b\[[0-9;]*m//g; s/^[0-9TZ:.-]* //' > "/tmp/push/e2e-$p-$n.log"
grep -aE "^ +[0-9]+ (failed|flaky|passed|skipped|did not run)" "/tmp/push/e2e-$p-$n.log" | sort -u
grep -aE "^ +[0-9]+\) \[" "/tmp/push/e2e-$p-$n.log" | sort -u | cut -c1-230
grep -aE "^ +(Error|TimeoutError): " "/tmp/push/e2e-$p-$n.log" | grep -v toHaveScreenshot | sort | uniq -c | cut -c1-220
