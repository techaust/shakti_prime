seat: 14
max_agents: 2
updated: 23-12-2026 11:56 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 605
role: prep
branch: fix/fu-messaging-controls
run_file: docs/runs/phase7/fu-messaging-controls.md
wait_for: none
done_when: report: fu-messaging-controls prepped
note: NEWS 17:30: the queue is one pull request, 454: origin/fix/fu-ci-journeys holds it all (projects, files, lighter pages and the journeys in two parts). Take that branch in before your journeys, also if you had taken fix/fu-page-weight; pictures of a dialog are made with its snap.ts, one project and one part at a time. The queue before this slice: take origin/fix/fu-page-weight in rather than main alone (it holds main, fu-projects-truth, fu-files-guides and the lighter pages; pull request 453, about to merge) and renumber after 0421. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 642
role: prep
branch: fix/fu-inbox-knowledge
run_file: docs/runs/phase7/fu-inbox-knowledge.md
wait_for: report: fu-inbox-knowledge fixes
done_when: report: fu-inbox-knowledge prepped
note: NEWS 17:30: the queue is one pull request, 454: origin/fix/fu-ci-journeys holds it all (projects, files, lighter pages and the journeys in two parts). Take that branch in before your journeys, also if you had taken fix/fu-page-weight; pictures of a dialog are made with its snap.ts, one project and one part at a time. The queue before this slice: take origin/fix/fu-page-weight in rather than main alone (pull request 453, unless main holds it by then) and renumber after main's last. The limits are lower there: none is raised. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
