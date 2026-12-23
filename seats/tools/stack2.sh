#!/usr/bin/env bash
# stack2.sh <branch> <base ref> <old tag> <tag in the base>...: as stack.sh, for a branch that holds a queued slice's migrations under older numbers
set -eu; cd D:/shakti-wt/docs-push; export NODE_OPTIONS=--max-old-space-size=2048; b=$1; base=$2; shift 2
[ -z "$(git status --short)" ] || { echo "not clean"; exit 1; }
git fetch -q origin; D=packages/db/migrations; T=$(mktemp -d); export GIT_INDEX_FILE="$(cygpath -w "$T/idx")"; git read-tree "origin/$b"; J=$(git show "origin/$b:$D/meta/_journal.json"); OLD=()
while [ $# -gt 1 ]; do B=$(git rev-parse "origin/$b:$D/$1.sql"); git update-index --force-remove $D/$1.sql; git update-index --add --cacheinfo "100644,$B,$D/$2.sql"; J=$(sed "s/\"$1\"/\"$2\"/" <<<"$J"); OLD+=("$1"); shift 2; done
H=$(git hash-object -w --stdin <<<"$J"); git update-index --add --cacheinfo "100644,$H,$D/meta/_journal.json"; TREE=$(git write-tree); unset GIT_INDEX_FILE
C=$(echo tmp | git commit-tree $TREE -p "origin/$b"); git update-ref refs/tmp/view $C
git switch -q -C "$b" --no-track "origin/$b"; git merge --no-commit --no-ff "$base" >/tmp/push/merge.log 2>&1 || true
gen='^(docs/data/|packages/db/migrations/)'
{ git diff --name-only --diff-filter=U | grep -E "$gen" || true; } | while read -r f; do git checkout -q --theirs -- "$f" 2>/dev/null || git rm -q --cached "$f" 2>/dev/null || true; done
for t in "${OLD[@]}"; do rm -f $D/$t.sql; done
for f in $(git diff --name-only --diff-filter=U | grep -vE "$gen" || true); do { if [ "$f" = tools/copy-lint/copy-lint.config.json ]; then sed -i "s#^>>>>>>> .*#>>>>>>> origin/main#" "$f"; python tools/integration/merge-copylint.py; else python "$(cygpath -w /tmp/push/lines.py)" "$f" 2>/dev/null; fi; } && git add "$f" || echo "BY HAND: $f"; done
[ -z "$(git diff --name-only --diff-filter=U | grep -vE "$gen" || true)" ] || exit 2
node tools/integration/renumber-migrations.mjs "$base" refs/tmp/view 2>&1 | grep -E "\->|base last|rror|stop|remov"
pnpm db:docs >/tmp/push/dbdocs.log 2>&1 || { tail -5 /tmp/push/dbdocs.log; exit 3; }; pnpm db:generate 2>&1 | tail -1
git add -A docs/data $D; git diff --name-only --diff-filter=U; ls $D | tail -6
