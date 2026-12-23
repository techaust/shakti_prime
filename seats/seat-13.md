seat: 13
max_agents: 2
updated: 23-12-2026 15:51 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 670
role: prep
branch: fix/fu-phone-signout
run_file: docs/runs/phase7/fu-phone-signout.md
wait_for: report: fu-phone-signout fixes
done_when: report: fu-phone-signout prepped
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (0422, 0423), then origin/fix/fu-papers on it (0424 to 0428): take fu-papers in, it holds them all. 19:45: the line goes on: fu-imports-truth (0429), fu-messaging-controls (0430 to 0432), fu-hr-leave (0433, 0434), each on the one before: then fu-money-confirm (0435, 0436): origin/fix/fu-money-confirm holds them all, take it in and number after 0436. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 688
role: build
branch: fix/fu-rehearsal-flake
run_file: docs/runs/phase7/fu-rehearsal-flake.md
wait_for: none
done_when: report: fu-rehearsal-flake done
note: continue. An excellent find. Mend the review's reading as you say, in one migration from the function's latest text on main, with its test seen to fail (the ids set by hand, both orders), the other hub's live count too; look for any other reading in the stock's definers and queries that takes the order of two movements of one transaction from their ids. The line of the queue is origin/fix/fu-money-confirm (migrations to 0436): number after it for now.

lane: 701
role: fix
branch: fix/fu-phone-signout
run_file: docs/runs/phase7/fu-phone-signout.md
wait_for: none
done_when: report: fu-phone-signout fixes
note: taken over from seat 6, which pushed nothing on it. Two reviews: seat 13's in the Review section, seat 9's on review/fu-phone-signout-2: copy it in word for word. Every finding of both, high and medium first, each with its test seen to fail and the random run again with the new steps. Seat 13's 1 first: a sign-out with a token replaced long ago ends the family, as a refresh with it does, and SECURITY says so. The brief's 'changes nothing' for another phone's token stands. Beside your build of vs-shared; this one comes first when both want the machine.
