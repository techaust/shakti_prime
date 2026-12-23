seat: 1
max_agents: 2
updated: 23-12-2026 13:12 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 655
role: fix
branch: fix/fu-group-writes
run_file: docs/runs/phase7/fu-group-writes.md
wait_for: none
done_when: report: fu-group-writes fixes
note: Two reviews: seat 8's in the Review section, seat 3's on review/fu-group-writes-2: copy it in word for word. Every finding of both, high and medium first, each with its test seen to fail; the list takes in trigger functions and the keys' own actions, or says by a test why one is left out. fix/fu-test-suites merges first: take it in and remove the closedBy lines, if it is prepared by then. fu-teams stands on this branch: keep the names it uses.

lane: 656
role: prep
branch: fix/fu-group-writes
run_file: docs/runs/phase7/fu-group-writes.md
wait_for: report: fu-group-writes fixes
done_when: report: fu-group-writes prepped
note: Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
