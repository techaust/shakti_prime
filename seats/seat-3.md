seat: 3
max_agents: 2
updated: 23-12-2026 09:16 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 555
role: prep
branch: fix/fu-field-jobs
run_file: docs/runs/phase7/fu-field-jobs.md
wait_for: none
done_when: report: fu-field-jobs prepped
note: SR1 (feat/sr1-sessions-lockout, pull request 444) merges just before this slice and changes the same app. If main does not hold it yet when you start, take origin/feat/sr1-sessions-lockout in as well, after main, and renumber after its 0414. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so. The slice touches one website line only, so expect at most the attendance pictures to change. Run the field app's suites, auth, mobile-auth and attendance first after the merge.

lane: 596
role: brief
branch: docs/visual-close
run_file: docs/runs/phase7/vs-close.md
wait_for: none
done_when: brief: vs-close drafted
note: Border 3 of docs/runs/phase7/visual-borders.md on main, confirmed: the visual build's last slice. Read that page, visual-build.md and the fourteen visual briefs on their feat/ branches, and gather all they leave for when the others have merged: Home's tab Figures into Reports, the list of old type sizes, the old question and guard parts, Leads without an owner off the settings, the six role guides, dead message keys, and what else you find, each with the brief and line that leaves it. Draft the brief as the others are, with a script a builder can run to find what is unused; early check, files owned, review checklist, and the last look over the whole (pictures and journeys once); your own choices marked (lead to confirm). Lane 555 comes first. Change no other file.
