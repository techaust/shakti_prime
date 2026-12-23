seat: 8
max_agents: 2
updated: 23-12-2026 17:37 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 664
role: prep
branch: fix/fu-stock-truth
run_file: docs/runs/phase7/fu-stock-truth.md
wait_for: none
done_when: report: fu-stock-truth prepped
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (0422, 0423), then origin/fix/fu-papers on it (0424 to 0428): take fu-papers in, it holds them all. 19:45: the line goes on: fu-imports-truth (0429), fu-messaging-controls (0430 to 0432), fu-hr-leave (0433, 0434), each on the one before: then fu-money-confirm (0435, 0436): origin/fix/fu-money-confirm holds them all, take it in and number after 0436. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 729
role: prep
branch: fix/fu-visits-end
run_file: docs/runs/phase7/fu-visits-end.md
wait_for: report: fu-visits-end fixes
done_when: report: fu-visits-end prepped
note: After your prep of fu-stock-truth. main of the moment you start, renumber after its last migration, the two functions it redefines against main's latest text; integrate.sh in parts, then every journey, one project and part at a time, each on a fresh database, --update-snapshots=changed. Open every changed picture.
