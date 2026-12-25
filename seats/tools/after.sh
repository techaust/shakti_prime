# after.sh <base ref>: every light check after a join, once its documents are renumbered; run on the committed merge, commits nothing
b=$1; cd D:/shakti-wt/docs-push
pnpm db:docs >/dev/null 2>&1; [ -z "$(git status --short)" ] && echo "docs/data in step" || { echo "DOCS/DATA CHANGED, commit it:"; git status --short; }
python "$(cygpath -w /tmp/push/words.py)" 2>&1 | tail -3; python "$(cygpath -w /tmp/push/keys.py)" $b . | cut -c1-500; python "$(cygpath -w /tmp/push/jcheck.py)" | tail -1; python "$(cygpath -w /tmp/push/guard.py)" $b HEAD
git diff --name-only --diff-filter=ACMR $b | grep -E '\.(ts|tsx|json|mjs)$' | grep -v 'migrations/meta' | xargs -r -n 80 pnpm exec prettier --check 2>&1 | grep -vE '^(Checking|All matched)' | head -5; python tools/integration/check-doc-links.py | tail -2
(cd packages/db && timeout 60 pnpm exec vitest run src/docs 2>&1 | grep -E "FAIL|Tests ")
grep -rnE "\be\.active\b|employees\.active" packages/domain/src apps/web/src --include=*.ts --include=*.tsx | grep -v "test\." | sed 's/^/STAFF BY THE OLD FLAG (use on_staff): /'
