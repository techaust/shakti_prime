# branch.sh <slug>...: makes fix/<slug> from origin/main with its run file, and pushes it
set -euo pipefail
R="D:/shakti-wt/docs-push"; main=$(git -C "$R" rev-parse origin/main); refs=()
for s in "$@"; do
  export GIT_INDEX_FILE="$(cygpath -w /tmp/push/idx-$s)"; rm -f "/tmp/push/idx-$s"
  git -C "$R" read-tree "$main"
  b=$(git -C "$R" hash-object -w "$(cygpath -w /tmp/push/out2/$s.md)")
  git -C "$R" update-index --add --cacheinfo "100644,$b,docs/runs/phase7/$s.md"
  t=$(git -C "$R" write-tree); unset GIT_INDEX_FILE
  c=$(printf 'brief: %s\n\nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>\n' "$s" | git -C "$R" commit-tree "$t" -p "$main")
  refs+=("$c:refs/heads/feat/$s"); rm -f "/tmp/push/idx-$s"
done
git -C "$R" push -q origin "${refs[@]}" 2>&1 | grep -v '^remote' || true
for s in "$@"; do echo "$s $(git -C "$R" ls-remote --heads origin feat/$s | cut -c1-9)"; done
