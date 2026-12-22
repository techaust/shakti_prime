#!/usr/bin/env bash
# The lead's watcher: one line for every new `report:` commit on a lane's branch, every merge on
# `main`, and every started lane with no push for an hour. Run it under a monitor from the ops/seats
# worktree and arm it again at each expiry: what it has already said is kept in the git folder, so
# nothing is lost or repeated between two runs. `--once` looks once and ends.
set -u
cd "$(dirname "$0")/.." || exit 1
seen="$(git rev-parse --absolute-git-dir)/seats-watch-seen"
touch "$seen"
say() { # key, line
  grep -qxF -- "$1" "$seen" || { echo "$1" >>"$seen"; echo "$2"; }
}
failed=0
while :; do
  if git fetch -q origin 2>/dev/null; then failed=0; else
    failed=$((failed + 1)); [ $((failed % 10)) -eq 0 ] && echo "FETCH FAILED $failed times in a row"
  fi
  while read -r sha subject; do say "$sha" "MAIN $subject"; done \
    < <(git log --first-parent --since='1 day ago' --format='%h %s' origin/main)
  while read -r seat lane branch; do
    ref="origin/$branch"
    git rev-parse -q --verify "$ref" >/dev/null || continue
    while read -r sha subject; do
      case "$subject" in report:*) say "$branch $sha" "REPORT $branch $sha $subject" ;; esac
    done < <(git log --format='%h %s' "origin/main..$ref")
    read -r at sha last < <(git log -1 --format='%ct %h %s' "$ref")
    [ $(($(date +%s) - at)) -gt 3600 ] && [[ "$last" != report:* ]] &&
      git log --format=%s "origin/main..$ref" | grep -q "^start: lane $lane " &&
      say "silent $lane $sha" "SILENT seat $seat lane $lane $branch: no push for an hour, last \"$last\""
  done < <(awk '/^lane:/{l=$2} /^branch:/{f=FILENAME; gsub(/[^0-9]/,"",f); print f, l, $2}' seats/seat-*.md | tr -d '\r')
  [ "${1:-}" = --once ] && break
  sleep 60
done
