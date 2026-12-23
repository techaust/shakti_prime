seat: 11
max_agents: 2
updated: 23-12-2026 07:13 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 563
role: fix
branch: fix/fu-projects-truth
run_file: docs/runs/phase7/fu-projects-truth.md
wait_for: none
done_when: report: fu-projects-truth fixes
note: Fix every finding of the review, critical, high and medium first, each with its test; a low one that is more than a few lines is reported instead. A finding that asks for a decision of the owner's is left, named in the report.

lane: 564
role: prep
branch: fix/fu-projects-truth
run_file: docs/runs/phase7/fu-projects-truth.md
wait_for: report: fu-projects-truth fixes
done_when: report: fu-projects-truth prepped
note: Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
