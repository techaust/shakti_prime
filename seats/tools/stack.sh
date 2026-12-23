#!/usr/bin/env bash
# stack.sh <branch> <base ref>: in docs-push, takes the base into the branch and moves its migrations after the base's. Stops at a conflict it cannot join:
# mend it by hand, `git add` it, then stack.sh --go <branch> <base ref>
set -eu; cd D:/shakti-wt/docs-push; export NODE_OPTIONS=--max-old-space-size=2048
go=0; [ "$1" = --go ] && { go=1; shift; }
if [ $go = 0 ]; then
  [ -z "$(git status --short)" ] || { echo "not clean"; exit 1; }
  git fetch -q origin; git switch -q -C "$1" --no-track "origin/$1"
  git merge --no-commit --no-ff "$2" >/tmp/push/merge.log 2>&1 || true
  gen='^(docs/data/|packages/db/migrations/)'
  { git diff --name-only --diff-filter=U | grep -E "$gen" || true; } | xargs -r git checkout -q --theirs --
  for f in $(git diff --name-only --diff-filter=U | grep -vE "$gen" || true); do
    { if [ "$f" = tools/copy-lint/copy-lint.config.json ]; then sed -i "s#^>>>>>>> .*#>>>>>>> origin/main#" "$f"; python tools/integration/merge-copylint.py; else python "$(cygpath -w /tmp/push/lines.py)" "$f" 2>/dev/null; fi; } && git add "$f" || echo "BY HAND: $f"
  done
  rest=$(git diff --name-only --diff-filter=U | grep -vE "$gen" || true); [ -z "$rest" ] || exit 2
fi
node tools/integration/renumber-migrations.mjs "$2" "origin/$1" 2>&1 | { grep -E "\->|base last|rror|stop" || true; }
pnpm db:docs >/tmp/push/dbdocs.log 2>&1 || { tail -5 /tmp/push/dbdocs.log; exit 3; }
pnpm db:generate 2>&1 | tail -1
git add -A docs/data packages/db/migrations; git diff --name-only --diff-filter=U
git grep -nlE '^(<<<<<<<|>>>>>>>) ' -- docs apps packages tools .github || true
