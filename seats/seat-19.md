seat: 19
max_agents: 2
updated: 23-12-2026 07:14 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 527
role: review
branch: fix/fu-visits-race
run_file: docs/runs/phase7/fu-visits-race.md
wait_for: none
done_when: review: fu-visits-race done
note: Tier B, small. Is the cause the real one, and can a customer still meet it by another order of events? One pick wins, the other is told so, and no visit is lost or doubled.

lane: 566
role: fix
branch: fix/fu-hr-leave
run_file: docs/runs/phase7/fu-hr-leave.md
wait_for: none
done_when: report: fu-hr-leave fixes
note: Fix every finding of the review, critical, high and medium first, each with its test; a low one that is more than a few lines is reported instead. A finding that asks for a decision of the owner's is left, named in the report.

lane: 567
role: prep
branch: fix/fu-hr-leave
run_file: docs/runs/phase7/fu-hr-leave.md
wait_for: report: fu-hr-leave fixes
done_when: report: fu-hr-leave prepped
note: Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
