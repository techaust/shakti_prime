# takemain.sh <branch>: main into the branch in docs-push; a picture both changed is main's (draw it again), any other clash is left and named
cd D:/shakti-wt/docs-push; git fetch -q; git switch -q -C $1 --no-track origin/$1 || exit 1; git merge -q origin/main -m "Merge main into $1" >/dev/null 2>&1
for f in $(git diff --name-only --diff-filter=U | grep __screenshots__); do git checkout -q --theirs -- "$f" 2>/dev/null && git add "$f" && echo "picture $f"; done | sed 's/.*__screenshots__.[a-z-]*.//' | sort -u
u=$(git diff --name-only --diff-filter=U); [ -n "$u" ] && { echo "TO JOIN BY HAND:"; echo "$u"; exit; }; git diff --cached --quiet || git commit -q -m "Merge main into $1" -m "Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; git log -1 --format='%h %s'
