# round.sh <run id>: waits for a run, then fetches the journeys' reports of the parts that failed, three at a time
R=techaust/shakti_prime; id=$1; T="C:/Users/r4rup/AppData/Local/Temp/claude/s/421370094262/scratchpad/run-$id"; mkdir -p "$T"
gh run watch $id --repo $R --interval 60 >/dev/null 2>&1
gh run view $id --repo $R --json conclusion,jobs --jq '.conclusion+" FAILED "+([.jobs[]|select(.conclusion=="failure")|.name]|join(" ; "))'
gh run view $id --repo $R --json jobs --jq '.jobs[]|select(.conclusion=="failure" and (.name|startswith("End-to-end")))|.name' | sed -E 's/End-to-end \(([a-z-]+), part ([12])\)/\1-\2/' | xargs -P3 -I{} bash -c 'mkdir -p "'"$T"'/{}"; for k in 1 2 3; do gh run download '$id' --repo '$R' -n "e2e-report-{}" -D "'"$T"'/{}/try$k" </dev/null && break; echo "{} broke off, again"; rm -rf "'"$T"'/{}/try$k"; done; echo "{} $(find "'"$T"'/{}" -name "*-actual.png" | grep -vc retry)"'; echo done
