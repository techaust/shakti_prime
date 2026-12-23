#!/usr/bin/env bash
# The lead's watcher: one line for every new `report:` commit and finished lane (its `done_when`) on a lane's branch, every merge on
# `main`, and every started lane of a seat silent for an hour. Run it under a monitor from the ops/seats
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
  while IFS=$'\t' read -r seat lane branch done_when; do
    ref="origin/$branch"
    git rev-parse -q --verify "$ref" >/dev/null || continue
    while read -r sha subject; do
      if [ "$subject" = "$done_when" ] && [ "$(git log --format=%s "$sha..$ref" | grep -cxF -- "$subject")" = 0 ]; then
        say "done $lane" "DONE seat $seat lane $lane $branch $sha $subject"
        say "report $sha" "" >/dev/null # a lane that goes on keeps its old report quiet
      else
        case "$subject" in report:*) say "report $sha" "REPORT $branch $sha $subject" ;; esac
      fi
    done < <(git log --format='%h %s' "origin/main..$ref")
    read -r at sha last < <(git log -1 --format='%ct %h %s' "$ref")
    # A seat is silent when none of its lanes was pushed for an hour; one lane alone, a long suite, after three.
    newest=0
    for other in $(awk '{gsub(/\r/,"")} /^branch:/{print $2}' "seats/seat-$seat.md"); do
      t=$(git log -1 --format=%ct "origin/$other" 2>/dev/null || echo 0); [ "${t:-0}" -gt "$newest" ] && newest=$t
    done
    # What the seat pushed on a lane it has since finished counts too.
    kept="$seen-seat-$seat"; before=$(cat "$kept" 2>/dev/null || echo 0)
    [ "$before" -gt "$newest" ] && newest=$before || echo "$newest" >"$kept"
    now=$(date +%s)
    { [ $((now - newest)) -gt 3600 ] || [ $((now - at)) -gt 10800 ]; } && ! git log --format=%s "origin/main..$ref" | grep -qxF -- "$done_when" &&
      [[ "$last" != report:* ]] &&
      git log --format=%s "origin/main..$ref" | grep -q "^start: lane $lane " &&
      say "silent $lane $sha" "SILENT seat $seat lane $lane $branch: no push for $(((now - at) / 60)) minutes, the seat's last $(((now - newest) / 60)) minutes ago, last \"$last\""
  done < <(awk '{gsub(/\r/,"")} /^lane:/{l=$2} /^branch:/{b=$2} /^done_when:/{f=FILENAME; gsub(/[^0-9]/,"",f); sub(/^done_when: */,""); print f, l, b, $0}' OFS='\t' seats/seat-*.md)
  [ "${1:-}" = --once ] && break
  sleep 60
done
