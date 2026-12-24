# last.sh <branch> <slug> [width] [lines]: the last report under Report
git fetch -q origin $1 2>/dev/null; git show origin/$1:docs/runs/phase7/$2.md | awk '/^## Report/{p=1} /^## Review/{p=0} p' > /tmp/push/l.md
n=$(grep -nE '^### ' /tmp/push/l.md | grep -viE "the lead|the owner" | tail -1 | cut -d: -f1); sed -n "${n:-1},\$p" /tmp/push/l.md | grep -vE '^$' | cut -c1-${3:-380} | head -${4:-90}
python "$(cygpath -w /tmp/push/guard.py)" origin/feat/vs-shell origin/$1
