seat: 12
max_agents: 2
updated: 23-12-2026 14:45 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 654
role: prep
branch: fix/fu-scope-null
run_file: docs/runs/phase7/fu-scope-null.md
wait_for: none
done_when: report: fu-scope-null prepped
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (0422, 0423), then origin/fix/fu-papers on it (0424 to 0428): take fu-papers in, it holds them all. 19:45: the line goes on: fu-imports-truth (0429), fu-messaging-controls (0430 to 0432), fu-hr-leave (0433, 0434), each on the one before: then fu-money-confirm (0435, 0436): origin/fix/fu-money-confirm holds them all, take it in and number after 0436. The first review (seat 3) says ready; take its findings 1 and 2 (words of SECURITY and one test case) and 4 (the 24 functions that write) into this lane first, each with its test. The second review runs on review/fu-scope-null-2 (seat 13): when its commit 'review: fu-scope-null done' is there, copy it in and mend what it finds, before the journeys if you can. Take origin/fix/fu-ci-journeys in (pull request 454, the queue), or main once it holds it, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project and part (E2E_PART=1, then 2) with --update-snapshots=changed, each on a fresh database; the comparing run is CI's. Link the run file from a document the slice already changes.
