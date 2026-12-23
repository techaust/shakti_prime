seat: 1
max_agents: 2
updated: 23-12-2026 08:55 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 580
role: prep
branch: fix/fu-sales-truth
run_file: docs/runs/phase7/fu-sales-truth.md
wait_for: report: fu-sales-truth fixes
done_when: report: fu-sales-truth prepped
note: Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 591
role: build
branch: fix/fu-group-writes
run_file: docs/runs/phase7/fu-group-writes.md
wait_for: none
done_when: report: fu-group-writes done
note: continue. The lead read your early check: good, and the principals as you built them are confirmed (an agent, a job or a connector for every active company; a person by their users row). The four changed expectations are right. Go on: point 4, the three screens you name, with their journeys; then the whole security suite green in one run on a fresh database that the seat session makes, which also settles the two files that ran out of time: if either still does on a fresh database, find its cause. Keep the closedBy lines until fu-test-suites is on main; the prep takes them out.
