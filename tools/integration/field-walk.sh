#!/usr/bin/env bash
# field-walk.sh: the long walks of the field app against the real office (docs/09-testing.md §7).
# The app's own engine on its own store, the office's routes on this worktree's local Postgres.
#   steps  [works] [troubles]   each step of each piece of work, each trouble at it; both lists are
#                               comma-separated, and all of them when left out
#   random <seed> <count>       days in random order, two people on one phone
# Examples, through the lock, since a walk is an hour's work for the machine:
#   bash tools/integration/heavy.sh bash tools/integration/field-walk.sh random 1 60
#   bash tools/integration/heavy.sh bash tools/integration/field-walk.sh steps signature full,lost
# A walk left running past the 90 minutes of the lock loses it: play it in parts.
set -euo pipefail
cd "$(dirname "$0")/../.."
. tools/integration/lib.sh

walk="${1:-}"
case "$walk" in
  steps)
    export WALK_WORKS="${2:-}" WALK_TROUBLES="${3:-}" WALK_EVERY="${WALK_EVERY:-1}"
    ;;
  random)
    export WALK_SEED="${2:-1}" WALK_COUNT="${3:-20}"
    ;;
  *)
    sed -n '2,11p' "$0" >&2
    exit 2
    ;;
esac
export WALK_FILE="$walk"
# The office logs each slow read; the walk's own lines are the ones to read.
pnpm --filter web exec vitest run --config vitest.security.config.ts tests/field-walk.test.ts 2>&1 |
  grep -vE '"event":"(query|command)\.completed"|^stderr \||^$'
