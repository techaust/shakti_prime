seat: 9
max_agents: 2
updated: 23-12-2026 09:37 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 601
role: fix
branch: fix/fu-money-confirm
run_file: docs/runs/phase7/fu-money-confirm.md
wait_for: none
done_when: report: fu-money-confirm fixes
note: Every finding of your review, high and medium first, each with its test; a low one that is more than a few lines is reported instead. A finding that asks for a decision of the owner's is left, named in the report.

lane: 602
role: prep
branch: fix/fu-money-confirm
run_file: docs/runs/phase7/fu-money-confirm.md
wait_for: report: fu-money-confirm fixes
done_when: report: fu-money-confirm prepped
note: Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
