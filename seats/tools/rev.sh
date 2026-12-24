# rev.sh <branch> <slug> [width] [lines] [heading pattern]: the Review section, or the part from the last heading that matches
git fetch -q origin $1 2>/dev/null; git show origin/$1:docs/runs/phase7/$2.md | awk '/^## Review$/{p=1} p' > /tmp/push/r.md
n=1; [ -n "${5:-}" ] && n=$(grep -nE "^#+ .*($5)" /tmp/push/r.md | tail -1 | cut -d: -f1); sed -n "${n:-1},\$p" /tmp/push/r.md | grep -vE '^$' | cut -c1-${3:-560} | head -${4:-60}
