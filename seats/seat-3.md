seat: 3
max_agents: 2
updated: 23-12-2026 08:12 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 555
role: prep
branch: fix/fu-field-jobs
run_file: docs/runs/phase7/fu-field-jobs.md
wait_for: none
done_when: report: fu-field-jobs prepped
note: SR1 (feat/sr1-sessions-lockout, pull request 444) merges just before this slice and changes the same app. If main does not hold it yet when you start, take origin/feat/sr1-sessions-lockout in as well, after main, and renumber after its 0414. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so. The slice touches one website line only, so expect at most the attendance pictures to change. Run the field app's suites, auth, mobile-auth and attendance first after the merge.
