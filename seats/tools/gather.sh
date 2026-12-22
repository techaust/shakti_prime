# gather.sh <lane name> <seat> <lane no>: merges a drawing into the proposal, frees the lane, prints its report
cd D:/shakti-wt/docs-push && git switch -q docs/design-proposal && git fetch -q origin 2>/dev/null
git diff --name-only docs/design-proposal...origin/design/$1 | grep -vE "pages/$1\.(js|css)$|runs/phase7/design-proposal.md$" && echo "^^ OUTSIDE ITS FILES"
git merge -q --no-edit origin/design/$1 2>&1 | grep -v Auto-merging; grep -cE '^(<<<<<<<|>>>>>>>)' docs/runs/phase7/design-proposal.md; node --check docs/13-client-packs/design-proposal/pages/$1.js
git push -q origin HEAD:refs/heads/docs/design-proposal 2>&1 | grep -iE 'reject|error'
git diff HEAD^1 HEAD -- docs/runs/phase7/design-proposal.md | grep '^+' | cut -c2-
python - "$(cygpath -w /tmp/push/seats.json)" $2 $3 <<'P'
import json,sys
p,k,d=sys.argv[1:];s=json.load(open(p,encoding='utf-8'));s[k]=[l for l in s[k] if l['lane']!=int(d)];json.dump(s,open(p,'w',encoding='utf-8'),indent=1)
P
