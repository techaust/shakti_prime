# queue.sh <pr>...: one line whenever a pull request merges, or its checks end with a failure
R=techaust/shakti_prime; declare -A said
while :; do left=0; for x in "$@"; do s=$(gh pr view $x --repo $R --json statusCheckRollup,state,headRefOid --jq '.state+"|"+.headRefOid[0:9]+"|"+([.statusCheckRollup[]|select(.status!="COMPLETED")]|length|tostring)+"|"+([.statusCheckRollup[]|select(.conclusion=="FAILURE")|.name]|unique|join(", "))' 2>/dev/null) || { left=1; continue; }
  IFS='|' read -r st h l f <<<"$s"; [ "$st" = OPEN ] && left=1
  k="$x $st $h"; [ "$st" = OPEN ] && { [ "$l" = 0 ] && [ -n "$f" ] || continue; k="$k $f"; }
  [ -n "${said[$k]:-}" ] || { said[$k]=1; echo "PR $x $st $h ${f:+FAILED $f}"; }; done; [ $left = 0 ] && break; sleep 60; done
