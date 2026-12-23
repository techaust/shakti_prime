seat: 6
max_agents: 2
updated: 23-12-2026 08:33 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 557
role: prep
branch: fix/fu-ci-journeys
run_file: docs/runs/phase7/fu-ci-journeys.md
wait_for: report: fu-ci-journeys fixes
done_when: report: fu-ci-journeys prepped
note: Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 573
role: build
branch: fix/fu-phone-signout
run_file: docs/runs/phase7/fu-phone-signout.md
wait_for: none
done_when: report: fu-phone-signout early check
note: Tier A. You wrote SR1's random run and its last fixes. Your CI lane comes first whenever both want the machine. Stop at the early check.
