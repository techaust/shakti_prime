# label.sh: one line whenever an open pull request of ours gains or loses checks-ok (the lead then starts automerge.yml for it)
R=techaust/shakti_prime; prev="$(gh pr list --repo $R --label checks-ok --json number,headRefOid --jq '.[]|"\(.number) \(.headRefOid[0:9])"' | sort)"; [ -n "$prev" ] && echo "LABELLED now: $(echo $prev)"
while :; do sleep 60; cur="$(gh pr list --repo $R --label checks-ok --json number,headRefOid --jq '.[]|"\(.number) \(.headRefOid[0:9])"' 2>/dev/null)" || continue; cur="$(sort <<<"$cur")"
  [ "$cur" = "$prev" ] || { echo "LABELS now: $(echo $cur)"; prev="$cur"; }; done
