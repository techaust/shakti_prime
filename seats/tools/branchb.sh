# branchb.sh <kind/slug> <base ref>: a branch with its run file (out2/<slug>.md), from another slice's branch
set -euo pipefail
R="D:/shakti-wt/docs-push"; b=$1; s=${b#*/}; base=$(git -C "$R" rev-parse "$2")
export GIT_INDEX_FILE="$(cygpath -w /tmp/push/idx-$s)"; rm -f "/tmp/push/idx-$s"; git -C "$R" read-tree "$base"
o=$(git -C "$R" hash-object -w "$(cygpath -w /tmp/push/out2/$s.md)"); git -C "$R" update-index --add --cacheinfo "100644,$o,docs/runs/phase7/$s.md"
t=$(git -C "$R" write-tree); unset GIT_INDEX_FILE; rm -f "/tmp/push/idx-$s"
c=$(printf 'brief: %s\n\nCo-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>\n' "$s" | git -C "$R" commit-tree "$t" -p "$base")
git -C "$R" push -q origin "$c:refs/heads/$b" 2>&1 | grep -v '^remote' || true; echo "$b $(git -C "$R" ls-remote --heads origin "$b" | cut -c1-9)"
