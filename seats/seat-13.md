seat: 13
max_agents: 2
updated: 23-12-2026 13:16 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 652
role: review
branch: review/fu-scope-null-2
run_file: docs/runs/phase7/fu-scope-null.md
wait_for: none
done_when: review: fu-scope-null done
note: Taken over from seat 12, silent for an hour: its first notes are on the branch; check and keep what holds. Tier A, the second of two; do not read the other's. After your lane 613. Yours is the catalogue's test and the table of point 3: does the test see a new function of the kind, each way it could be written (plpgsql, a set, text, an operator)? Break five of the functions it lists, one fault each, and see it fail. Check ten rows of the table by data, not by reading. Then the plans at volume, and the seven refusals' sentences a person reads.

lane: 670
role: prep
branch: fix/fu-phone-signout
run_file: docs/runs/phase7/fu-phone-signout.md
wait_for: report: fu-phone-signout fixes
done_when: report: fu-phone-signout prepped
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (sales assistants 0422 and 0423, sales), then origin/fix/fu-imports-truth (0424). Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
