seat: 10
max_agents: 2
updated: 23-12-2026 17:46 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 711
role: prep
branch: fix/fu-group-writes
run_file: docs/runs/phase7/fu-group-writes.md
wait_for: none
done_when: report: fu-group-writes prepped
note: fu-test-suites is in the queue: origin/fix/fu-test-suites holds main and its migration 0441. Take it in and move yours after it (0442, 0443); then its closedBy lines go, as your run file says. Taken over from seat 1, which pushed nothing for a hundred minutes. main is the base now: it holds imports, messaging, leave, money, the team lead's guard, the stock review and voice (migrations to 0440), so take main in and number after 0440. Push after each part. The earlier note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (0422, 0423), then origin/fix/fu-papers on it (0424 to 0428): take fu-papers in, it holds them all. 19:45: the line goes on: fu-imports-truth (0429), fu-messaging-controls (0430 to 0432), fu-hr-leave (0433, 0434), each on the one before: then fu-money-confirm (0435, 0436): origin/fix/fu-money-confirm holds them all, take it in and number after 0436. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 731
role: fix
branch: fix/fu-lockfile-judged
run_file: docs/runs/phase7/fu-lockfile-judged.md
wait_for: review: fu-lockfile-judged done
done_when: report: fu-lockfile-judged fixes
note: Two Tier A reviews: seat 14's in the Review section, seat 3's on origin/review/fu-lockfile-judged-2 (copy it in word for word). Every finding of both, each with its look seen to fail; the owner reads and labels this once, so leave nothing for a second round. The lead's answers to seat 3's: 1 and 2 as the review proposes, 2 only so far as an unreadable lockfile that a clean merge of main left byte for byte as main has it keeps the label; 3, a limit of their own in the file, as handover.test.ts does; 4 to 8 as proposed; 9 is a follow-up, unless the look has just read the file and it is one line. CHECKS_PATH, PACKAGE_KEYS and EVAL_PATHS stay main's. Light: beside your prep of fu-group-writes, which comes first.
