seat: 13
max_agents: 2
updated: 23-12-2026 07:39 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 535
role: build
branch: fix/fu-settings-safety
run_file: docs/runs/phase7/fu-settings-safety.md
wait_for: none
done_when: report: fu-settings-safety done
note: continue. The early check is accepted, its assumptions too. Go on to points 3 to 10 with their journeys. One addition to point 5: fu-test-suites now refuses register, rotate, retire key, revoke and publish unless the person acts for all the companies (ADR 0016); the Tally connector screen offers them only then, and otherwise says in a sentence to choose All companies, or who can. The two races you met in handover.spec.ts: find the cause of the lost menu and of the missing notice, and fix them in the screen or the journey if each is a few lines, else report them.

lane: 574
role: prep
branch: fix/fu-finance-speed
run_file: docs/runs/phase7/fu-finance-speed.md
wait_for: none
done_when: report: fu-finance-speed prepped
note: No screen changes, so run the journeys once a project and expect no changed picture; one that changes is a fault to report. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
