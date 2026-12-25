# join.sh <slice branch>: merges a slice into the joining branch checked out in docs-push: pictures and the numbered migrations by rule, the word list key by key; anything else is named
cd D:/shakti-wt/docs-push; git fetch -q; [ -z "$(git status --porcelain)" ] || { echo "not clean"; exit 1; }
git tag -f before-join >/dev/null; git merge -q --no-commit --no-ff origin/$1 >/dev/null 2>&1
for f in $(git diff --name-only --diff-filter=U | grep __screenshots__); do case "$f" in */home.spec*|*/targets.spec*|*/inventory-home.spec*|*/notifications.spec*) git checkout -q --ours -- "$f";; *) git checkout -q --theirs -- "$f";; esac; git add "$f"; echo "$f"; done | sed 's/.*__screenshots__.[a-z-]*.//' | sort | uniq -c
if git diff --name-only --diff-filter=U | grep -q messages/en.json; then python "$(cygpath -w /tmp/push/json3.py)" apps/web/messages/en.json before-join origin/$1 && git add apps/web/messages/en.json; fi
if git diff --name-only before-join...origin/$1 -- packages/db/migrations | grep -q .; then node tools/integration/renumber-migrations.mjs before-join origin/$1 2>&1 | tail -14; fi
echo "TO JOIN BY HAND:"; git diff --name-only --diff-filter=U | grep -v packages/db/migrations; git log --format=%H -1 $(git merge-base before-join origin/$1) >/dev/null
