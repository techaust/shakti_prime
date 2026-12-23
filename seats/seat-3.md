seat: 3
max_agents: 2
updated: 23-12-2026 15:05 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 678
role: prep
branch: fix/fu-calling-lead
run_file: docs/runs/phase7/fu-calling-lead.md
wait_for: none
done_when: report: fu-calling-lead prepped
note: 20:00: fu-messaging-controls is on the line now, and origin/fix/fu-hr-leave holds it, imports, papers, both sales slices and main: take that branch in (its migrations end at 0434; this slice has none of its own, so what your branch moved of the others' goes: their numbers are the line's). It stands on fu-messaging-controls, which seat 14 is lining up on the queue (lane 662): start once its commit 'report: fu-messaging-controls on the queue' is on fix/fu-messaging-controls, take that branch in, and number after its last migration (this slice has none of its own). Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 690
role: review
branch: review/fu-visits-end-2
run_file: docs/runs/phase7/fu-visits-end.md
wait_for: none
done_when: review: fu-visits-end done
note: Tier A, the second of two; do not read the other's. The assistants' half and what people read: a refused pick in every way, twice delivered, never leaves a promise in a draft; the Orchestrator's suggestion approved after a pick, before it, under Automatic; a person's own second visit still goes through; then the questions before a project ends: is the number of visits right at the press, is each sentence true for a standard project, a subsidy project and a cancelled order. Your prep lane comes first when both want the machine.
