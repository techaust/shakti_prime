seat: 14
max_agents: 2
updated: 23-12-2026 09:45 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 604
role: fix
branch: fix/fu-messaging-controls
run_file: docs/runs/phase7/fu-messaging-controls.md
wait_for: none
done_when: report: fu-messaging-controls listening
note: Short: the lead's answer on M6 at the end of the Report section, with its tests and the documents' lines (SECURITY, the privacy register, the help). A migration not yet on main is edited in place and the slot's database made fresh by the seat session.

lane: 605
role: prep
branch: fix/fu-messaging-controls
run_file: docs/runs/phase7/fu-messaging-controls.md
wait_for: report: fu-messaging-controls listening
done_when: report: fu-messaging-controls prepped
note: Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
