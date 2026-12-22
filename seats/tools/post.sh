# post.sh <next free lane> <commit subject>: writes the changed seat files, commits and pushes
cd D:/shakti-wt/ops-seats; J="$(cygpath -w /tmp/push/seats.json)"
python "$(cygpath -w /tmp/push/seats.py)" "$J"
for n in $(seq 20); do git diff --quiet -I'^updated:' -- seats/seat-$n.md && git checkout -q -- seats/seat-$n.md; done
sed -i -E "s/the next free lane is [0-9]+/the next free lane is $1/" seats/lead-handover.md
grep -h '^lane:' seats/seat-*.md | sort | uniq -d; git add seats; git commit -qm "$2

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>"; git push -q origin ops/seats 2>&1 | grep -iE 'reject|error'; git show --stat --format=%s HEAD | cat
