seat: 10
max_agents: 2
updated: 23-12-2026 14:53 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 640
role: prep
branch: fix/fu-voice-fallbacks
run_file: docs/runs/phase7/fu-voice-fallbacks.md
wait_for: none
done_when: report: fu-voice-fallbacks prepped
note: NEWS 18:50: pull request 454 is merged: main holds projects, files, lighter pages (lower page limits) and the journeys in two parts, migrations to 0421. Next in the queue: origin/fix/fu-sales-truth (0422, 0423), then origin/fix/fu-papers on it (0424 to 0428): take fu-papers in, it holds them all. 19:45: the line goes on: fu-imports-truth (0429), fu-messaging-controls (0430 to 0432), fu-hr-leave (0433, 0434), each on the one before: then fu-money-confirm (0435, 0436): origin/fix/fu-money-confirm holds them all, take it in and number after 0436. The queue before this slice: take origin/fix/fu-page-weight in rather than main alone (pull request 453) and renumber after 0421. /voice has a lower limit there: none is raised. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 685
role: build
branch: fix/fu-lockfile-judged
run_file: docs/runs/phase7/fu-lockfile-judged.md
wait_for: none
done_when: report: fu-lockfile-judged done
note: Tier A but small: no early check. The brief is whole and confirmed, with its prototype. fu-close-out-ci (pull request 458) is labelled and in its last run: start from origin/fix/fu-close-out-ci, which holds main, and take main in once it is there. The voice slice's prep comes first when both want the machine. Its pull request needs the owner's label: finish, push once and stop.
