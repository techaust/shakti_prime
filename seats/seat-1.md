seat: 1
max_agents: 2
updated: 23-12-2026 14:08 UTC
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
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (0422, 0423), then origin/fix/fu-papers on it (0424 to 0428): take fu-papers in, it holds them all. 19:45: the line goes on: fu-imports-truth (0429), fu-messaging-controls (0430 to 0432), fu-hr-leave (0433, 0434), each on the one before: origin/fix/fu-hr-leave holds them all, take it in and number after 0434. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
