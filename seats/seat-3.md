seat: 3
max_agents: 2
updated: 23-12-2026 11:56 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 603
role: prep
branch: fix/fu-sales-assistants
run_file: docs/runs/phase7/fu-sales-assistants.md
wait_for: none
done_when: report: fu-sales-assistants prepped
note: NEWS 17:30: the queue is one pull request, 454: origin/fix/fu-ci-journeys holds it all (projects, files, lighter pages and the journeys in two parts). Take that branch in before your journeys, also if you had taken fix/fu-page-weight; pictures of a dialog are made with its snap.ts, one project and one part at a time. Taken over from seat 16, which pushed the merge with main and was then silent for an hour: go on from the branch as pushed; what its report says it ran counts only if it is there. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 637
role: review
branch: review/fu-group-writes-2
run_file: docs/runs/phase7/fu-group-writes.md
wait_for: none
done_when: review: fu-group-writes done
note: Tier A, the second of two; do not read the other's. Yours is the lists' own strength: add a table, a policy, a definer and a command that break the rule in each way you can write them, and see the tests fail; break ten of the 54 rules one at a time. Then the screens: is a button there only where the press works, does each refusal say what to do, the two functions of the integrations page against main's latest text. Lane 603 comes first when both want the machine.
