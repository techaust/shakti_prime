seat: 3
max_agents: 2
updated: 23-12-2026 16:35 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 678
role: prep
branch: fix/fu-calling-lead
run_file: docs/runs/phase7/fu-calling-lead.md
wait_for: none
done_when: report: fu-calling-lead prepped
note: 21:40: push a line of how far you are, now, and after each part of the journeys: an hour without a push reads as a stopped seat. 20:00: fu-messaging-controls is on the line now, and origin/fix/fu-hr-leave holds it, imports, papers, both sales slices and main: take that branch in (its migrations end at 0434; this slice has none of its own, so what your branch moved of the others' goes: their numbers are the line's). It stands on fu-messaging-controls, which seat 14 is lining up on the queue (lane 662): start once its commit 'report: fu-messaging-controls on the queue' is on fix/fu-messaging-controls, take that branch in, and number after its last migration (this slice has none of its own). Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 715
role: review
branch: review/fu-lockfile-judged-2
run_file: docs/runs/phase7/fu-lockfile-judged.md
wait_for: none
done_when: review: fu-lockfile-judged done
note: Tier A, the second of two; do not read the other's. The other side: does it hold back what should pass, and does everything it says stay true? The last 28 lockfile pull requests replayed through the finished definitions; a Dependabot group with a clean bump merges with no label; a clean merge of main keeps the label; what a person reads when it waits, and what to do then; a failed read never lets anything pass and never blocks for good; the runner's jq version; the time the unit-test job takes now against its limit of 15 minutes; CHECKS_PATH, PACKAGE_KEYS, EVAL_PATHS and APPROVED_COMMIT byte for byte main's. Then the documents against the code. Light on the machine: beside your prep.
