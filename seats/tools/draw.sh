# draw.sh <branch> [spec name ...]: the branch as it stands in docs-push goes to ops/pictures (never merged: snap.ts draws and compares nothing) and GitHub draws every picture of it in one run. With names, take only the pictures you went for: others show what the journeys left out make
R=techaust/shakti_prime; cd D:/shakti-wt/docs-push; [ "$(git branch --show-current)" = "$1" ] && [ -z "$(git status --porcelain)" ] || { echo "take $1 in and commit first"; exit 1; }
git fetch -q; T=$(mktemp -d); export GIT_INDEX_FILE="$(cygpath -w $T/index)"; git read-tree HEAD
for f in apps/web/e2e/support/snap.ts .github/workflows/ci.yml; do git show HEAD:$f > $T/$(basename $f); done; python "$(cygpath -w /tmp/push/throwaway.py)" "$(cygpath -w $T/snap.ts)" "$(cygpath -w $T/ci.yml)" "${@:2}" || exit 1
for f in apps/web/e2e/support/snap.ts .github/workflows/ci.yml; do git update-index --cacheinfo 100644,$(git hash-object -w "$(cygpath -w $T/$(basename $f))"),$f; done
o=$(git rev-parse -q --verify origin/ops/pictures); C=$(git commit-tree $(git write-tree) ${o:+-p $o} -p HEAD -m "pictures of $1, never merged

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"); unset GIT_INDEX_FILE; git diff --stat HEAD $C | cat; git push -q origin $C:refs/heads/ops/pictures 2>&1 | grep -v remote; gh workflow run ci.yml --repo $R --ref ops/pictures
