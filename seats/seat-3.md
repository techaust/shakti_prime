seat: 3
max_agents: 2
updated: 23-12-2026 08:00 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 555
role: prep
branch: fix/fu-field-jobs
run_file: docs/runs/phase7/fu-field-jobs.md
wait_for: none
done_when: report: fu-field-jobs prepped
note: SR1 (feat/sr1-sessions-lockout, pull request 444) merges just before this slice and changes the same app. If main does not hold it yet when you start, take origin/feat/sr1-sessions-lockout in as well, after main, and renumber after its 0414. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so. The slice touches one website line only, so expect at most the attendance pictures to change. Run the field app's suites, auth, mobile-auth and attendance first after the merge.

lane: 578
role: brief
branch: feat/vs-shared
run_file: docs/runs/phase7/vs-shared.md
wait_for: none
done_when: brief: vs-shared drafted
note: The visual build's small shared slice (Tier A), border 1 of docs/runs/phase7/visual-borders.md on docs/visual-borders, which the lead has confirmed. Read it with docs/runs/phase7/visual-build.md on main and the briefs of vs-leads, vs-sales, vs-projects, vs-money and vs-insight on their feat/ branches. The slice holds: (a) img-src in csp.ts with its test and SECURITY's line, and one picture viewer in components/files; (b) packages/domain/src/sales/ready-to-quote.ts, the rule whole; (c) the hold of an action, components/screens/use-held.ts; (d) open leads by stage and by person, one function each, in a file of their own. It starts once fu-sales-truth is on main: read that branch for (b) and (d). Give the files it owns, what each later slice takes from it by name and type, its early check, its tests and its review checklist. Change no other file. Lane 555 comes first; this one runs beside it.
