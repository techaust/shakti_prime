seat: 11
max_agents: 2
updated: 23-12-2026 14:45 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 658
role: fix
branch: fix/fu-settings-safety
run_file: docs/runs/phase7/fu-settings-safety.md
wait_for: none
done_when: report: fu-settings-safety fixes
note: Every finding of your review, 1 to 6 first, each with its test seen to fail; this guard is the one the whole app keeps, so 1, 2 and 6 matter most. 3: a way for a screen to say 'unsaved' that the shell can ask (a small module both can import), used here by the guard; vs-shell then asks it before the company switch, the palette, voice and Sign out. 5: the command takes the key the person was shown, and refuses another. The prep takes in origin/fix/fu-money-confirm's and fu-stock-truth's guards when they are on main: this one stays, theirs go.

lane: 659
role: prep
branch: fix/fu-settings-safety
run_file: docs/runs/phase7/fu-settings-safety.md
wait_for: report: fu-settings-safety fixes
done_when: report: fu-settings-safety prepped
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (0422, 0423), then origin/fix/fu-papers on it (0424 to 0428): take fu-papers in, it holds them all. 19:45: the line goes on: fu-imports-truth (0429), fu-messaging-controls (0430 to 0432), fu-hr-leave (0433, 0434), each on the one before: then fu-money-confirm (0435, 0436): origin/fix/fu-money-confirm holds them all, take it in and number after 0436. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 663
role: fix
branch: fix/fu-stock-truth
run_file: docs/runs/phase7/fu-stock-truth.md
wait_for: none
done_when: report: fu-stock-truth fixes
note: Every finding of the review, high and medium first, each with its test seen to fail; a low one that is more than a few lines is reported instead. The one leave guard is fu-settings-safety's (use-leave-guard.ts, leaving.ts), which you are mending: this slice's own goes when that one is on main; say in the report what the prep has to change.
