seat: 3
max_agents: 2
updated: 23-12-2026 17:46 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 678
role: prep
branch: fix/fu-calling-lead
run_file: docs/runs/phase7/fu-calling-lead.md
wait_for: none
done_when: report: fu-calling-lead prepped
note: 21:40: push a line of how far you are, now, and after each part of the journeys: an hour without a push reads as a stopped seat. 20:00: fu-messaging-controls is on the line now, and origin/fix/fu-hr-leave holds it, imports, papers, both sales slices and main: take that branch in (its migrations end at 0434; this slice has none of its own, so what your branch moved of the others' goes: their numbers are the line's). It stands on fu-messaging-controls, which seat 14 is lining up on the queue (lane 662): start once its commit 'report: fu-messaging-controls on the queue' is on fix/fu-messaging-controls, take that branch in, and number after its last migration (this slice has none of its own). Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
