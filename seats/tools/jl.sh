# jl.sh <pr or run id> <job name part>: the log of a finished failed job, plain; writes /tmp/push/jl.log and shows the failures
R=techaust/shakti_prime; x=$1; [ ${#x} -lt 7 ] && x=$(gh run list --repo $R --branch "$(gh pr view $x --repo $R --json headRefName --jq .headRefName)" --workflow CI --limit 1 --json databaseId --jq '.[0].databaseId')
j=$(gh run view $x --repo $R --json jobs --jq '.jobs[]|select(.conclusion=="failure" and (.name|contains("'"$2"'")))|.databaseId' | head -1); echo "run $x job $j"
gh api --allow-escape-sequences repos/$R/actions/jobs/$j/logs | sed -E 's/\x1b\[[0-9;]*m//g' | cut -c30- > /tmp/push/jl.log
grep -nE "FAIL |AssertionError|Error: |^ *[-+] |❯ .*:[0-9]+:|error TS" /tmp/push/jl.log | cut -c1-260 | awk '!s[$0]++' | head -${3:-40}
