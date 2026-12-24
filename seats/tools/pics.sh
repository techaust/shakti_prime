# pics.sh <branch>: the failed journey parts of the branch's latest CI run, ended or not: what failed, and their pictures, fetched
R=techaust/shakti_prime; id=$(gh run list --repo $R --branch $1 --workflow CI --limit 1 --json databaseId --jq '.[0].databaseId'); T="C:/Users/r4rup/AppData/Local/Temp/claude/s/421370094262/scratchpad/run-$id"; echo "run $id"
gh run view $id --repo $R --json jobs --jq '.jobs[]|select(.name|startswith("End"))|"\(.databaseId) \(.conclusion) \(.name)"' > /tmp/push/pj.txt; grep -v failure /tmp/push/pj.txt | sed 's/^[0-9]* //'
rm -f /tmp/push/pp-*.log
while read -r j c n; do [ "$c" = failure ] || continue; d=$(echo "$n" | sed -E 's/End-to-end \(([a-z-]+), part ([12])\)/\1-\2/')
 ( gh api --allow-escape-sequences repos/$R/actions/jobs/$j/logs </dev/null | sed -E 's/\x1b\[[0-9;]*m//g' | cut -c30- > /tmp/push/pp-$d.log; [ -n "$(ls -A $T/$d 2>/dev/null)" ] || { mkdir -p "$T/$d"; gh run download $id --repo $R -n "e2e-report-$d" -D "$T/$d" </dev/null; } ) & done < /tmp/push/pj.txt; wait
python "$(cygpath -w /tmp/push/notpic.py)" $(for f in /tmp/push/pp-*.log; do cygpath -w $f; done) | cut -c1-600
