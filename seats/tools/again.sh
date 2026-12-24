# again.sh <run>: waits for the run's end and starts its failed parts again, when every one of them failed in the build step
R=techaust/shakti_prime; until [ "$(gh run view $1 --repo $R --json status --jq .status)" = completed ]; do sleep 30; done
b=$(gh run view $1 --repo $R --json jobs --jq '[.jobs[]|select(.conclusion=="failure")|select([.steps[]|select(.conclusion=="failure")|.name]|index("Build")|not)|.name]|join(", ")'); [ -z "$b" ] || { echo "failed elsewhere: $b"; exit; }
[ "$(gh run view $1 --repo $R --json conclusion --jq .conclusion)" = success ] && { echo passed; exit; }; gh run rerun $1 --failed --repo $R && echo "started again $(date +%H:%M)"
