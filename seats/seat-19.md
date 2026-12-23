seat: 19
max_agents: 2
updated: 23-12-2026 10:19 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 567
role: prep
branch: fix/fu-hr-leave
run_file: docs/runs/phase7/fu-hr-leave.md
wait_for: none
done_when: report: fu-hr-leave prepped
note: The lead answered at the end of the Report section: first the board's one line with its test, then the prep. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 615
role: review
branch: review/fu-joined-customers-2
run_file: docs/runs/phase7/fu-joined-customers.md
wait_for: none
done_when: review: fu-joined-customers done
note: Tier A, the second of two; do not read the other's. Yours is the erasure and what a person is told: a customer erased with joined ones, through several joins, and who may start it; what stays for tax and why; every table and json column where a name, number or GSTIN of a joined customer can remain; the undo after an erasure; the question's words and numbers for each role; the definers' rights, search_path and grants against main's latest texts. Lane 567 comes first when both want the machine.
