#!/usr/bin/env bash
# stack.sh <branch> <base ref, e.g. origin/fix/x or origin/main>: in docs-push, takes the base into the branch and moves its migrations after the base's
set -eu; cd D:/shakti-wt/docs-push; export NODE_OPTIONS=--max-old-space-size=2048
[ -z "$(git status --short)" ] || { echo "not clean"; exit 1; }
git fetch -q origin; git switch -q -C "$1" --no-track "origin/$1"
git merge --no-commit --no-ff "$2" >/tmp/push/merge.log 2>&1 || true
gen='^(docs/data/|packages/db/migrations/)'
C=$(git diff --name-only --diff-filter=U); rest=$(echo "$C" | grep -vE "$gen" || true)
[ -z "$rest" ] || { echo "CONFLICTS BY HAND:"; echo "$rest"; git merge --abort; exit 2; }
echo "$C" | grep -E "$gen" | xargs -r git checkout --theirs -- 
node tools/integration/renumber-migrations.mjs "$2" "origin/$1" 2>&1 | grep -E "\->|base last|rror|stop" 
pnpm db:docs >/tmp/push/dbdocs.log 2>&1 || { tail -5 /tmp/push/dbdocs.log; exit 3; }
pnpm db:generate 2>&1 | tail -1
git add -A docs/data packages/db/migrations; git diff --name-only --diff-filter=U
