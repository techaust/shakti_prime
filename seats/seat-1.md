seat: 1
max_agents: 2
updated: 23-12-2026 15:47 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 656
role: prep
branch: fix/fu-group-writes
run_file: docs/runs/phase7/fu-group-writes.md
wait_for: none
done_when: report: fu-group-writes prepped
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (0422, 0423), then origin/fix/fu-papers on it (0424 to 0428): take fu-papers in, it holds them all. 19:45: the line goes on: fu-imports-truth (0429), fu-messaging-controls (0430 to 0432), fu-hr-leave (0433, 0434), each on the one before: then fu-money-confirm (0435, 0436): origin/fix/fu-money-confirm holds them all, take it in and number after 0436. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 698
role: prep
branch: fix/fu-joined-customers
run_file: docs/runs/phase7/fu-joined-customers.md
wait_for: review: fu-joined-customers check
done_when: report: fu-joined-customers prepped
note: Tier A. After your prep of fu-group-writes, and only once seat 19's check says it may be prepared; when the check left a finding of medium or worse, stop and report it. The line of the queue is origin/fix/fu-scope-null (pull request 466: main with imports, messaging, leave, money, the stock review and the team lead's guard; migrations to 0438); take main once it holds it, and fix/fu-group-writes too, since both change customers of several companies. Compare each function you redefine with the line's latest text, merges and erasure first. Then the whole integrate.sh and every journey, one project and part at a time, each on a fresh database.
