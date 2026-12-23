seat: 3
max_agents: 2
updated: 23-12-2026 10:19 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 603
role: prep
branch: fix/fu-sales-assistants
run_file: docs/runs/phase7/fu-sales-assistants.md
wait_for: none
done_when: report: fu-sales-assistants prepped
note: Taken over from seat 16, which pushed the merge with main and was then silent for an hour: go on from the branch as pushed; what its report says it ran counts only if it is there. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 616
role: review
branch: fix/fu-scope-null
run_file: docs/runs/phase7/fu-scope-null.md
wait_for: none
done_when: review: fu-scope-null done
note: Tier A, the first of two; do not read the other's. The form '(...) is true' against main's latest text, every role by permission by owner and team, in one company and in several, and each of the seven definers by data. Then what the slice says is only refused more: does anybody lose something they may do today for their own rows? Look for a right decided in a definer without this function that can still be null.
