seat: 9
max_agents: 2
updated: 23-12-2026 11:56 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 602
role: prep
branch: fix/fu-money-confirm
run_file: docs/runs/phase7/fu-money-confirm.md
wait_for: none
done_when: report: fu-money-confirm prepped
note: NEWS 17:30: the queue is one pull request, 454: origin/fix/fu-ci-journeys holds it all (projects, files, lighter pages and the journeys in two parts). Take that branch in before your journeys, also if you had taken fix/fu-page-weight; pictures of a dialog are made with its snap.ts, one project and one part at a time. The queue before this slice: take origin/fix/fu-page-weight in rather than main alone (it holds main, fu-projects-truth, fu-files-guides and the lighter pages; pull request 453) and renumber after 0421. The limits are lower there: none is raised. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 647
role: review
branch: review/fu-phone-signout-2
run_file: docs/runs/phase7/fu-phone-signout.md
wait_for: none
done_when: review: fu-phone-signout done
note: Tier A, the second of two; do not read the other's. The phone's side: what stays in the store, the secure store, the files and the alerts after each of the three sign-outs, with no signal, the app closed at each write, a sync or an upload under way, and another person signing in; that unsent work is never lost and never shown to another; the random run with seeds of your own and faults of your own planted. Lane 602 comes first when both want the machine.
