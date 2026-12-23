seat: 4
max_agents: 2
updated: 23-12-2026 10:09 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 610
role: prep
branch: fix/fu-page-weight
run_file: docs/runs/phase7/fu-page-weight.md
wait_for: none
done_when: report: fu-page-weight on the queue
note: Short, and before your brief lane. Very good prep. The queue before this slice is fu-finance-speed (0416, #450) and fu-projects-truth (0417 and 0418), stacked on each other and on main's fu-field-jobs: take origin/fix/fu-projects-truth in by a merge commit, which holds all three. Resolve contract-values.ts as your entry says ('no_place'), and whatever fu-projects-truth added to it the same way; look for any other new static import of audit.ts or of a deferred menu. Then the web unit tests, typecheck, build, js-budget, db:docs and machines:docs, and the journeys of the pages that changed (projects, attendance, schedule, subsidy) in one project. No limit is raised without my word: if a page passes its new limit, first load the late part late, and if that does not do, stop with the figure. Link the run file from docs/08-design-system.md's lines on late menus, so that check-doc-links is clean. Push once at the end and stop: the owner's label counts only 15 minutes after the last push.
