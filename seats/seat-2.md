seat: 2
max_agents: 2
updated: 23-12-2026 14:45 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 645
role: prep
branch: fix/fu-shell-search
run_file: docs/runs/phase7/fu-shell-search.md
wait_for: none
done_when: report: fu-shell-search prepped
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (0422, 0423), then origin/fix/fu-papers on it (0424 to 0428): take fu-papers in, it holds them all. 19:45: the line goes on: fu-imports-truth (0429), fu-messaging-controls (0430 to 0432), fu-hr-leave (0433, 0434), each on the one before: then fu-money-confirm (0435, 0436): origin/fix/fu-money-confirm holds them all, take it in and number after 0436. The queue before this slice is one pull request now, 454 (origin/fix/fu-ci-journeys, which holds fu-projects-truth, fu-files-guides, fu-page-weight and itself): take it in, or main once it is there. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project and part (E2E_PART=1, then 2, if the branch has fu-ci-journeys) with --update-snapshots=changed, each on a fresh database; the comparing run is CI's. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
