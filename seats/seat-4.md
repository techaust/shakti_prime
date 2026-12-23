seat: 4
max_agents: 2
updated: 23-12-2026 10:06 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 609
role: brief
branch: docs/fu-late-finds
run_file: docs/runs/phase7/fu-late-finds.md
wait_for: none
done_when: brief: fu-late-finds drafted
note: Read seats/tools/proposal-questions.txt on ops/seats (git show origin/ops/seats:seats/tools/proposal-questions.txt) and the 'For the lead', 'Left open' and follow-up lines of every fu-* run file on its branch. Gather every small fault found today that no slice or visual brief holds yet, checked against the code of the branch it stands on (file and line; one already mended is left out with its evidence). Sort them into at most three fix slices that can run side by side with no file in common, by harm to a person first, and into 'goes to a visual slice', with its name. For each slice a brief as the others are, all in this one file; owner's questions apart, each with your advice. Your own choices marked (lead to confirm). Lane 572 comes first. Change no other file.

lane: 610
role: prep
branch: fix/fu-page-weight
run_file: docs/runs/phase7/fu-page-weight.md
wait_for: none
done_when: report: fu-page-weight on the queue
note: Short, and before your brief lane. Very good prep. The queue before this slice is fu-finance-speed (0416, #450) and fu-projects-truth (0417 and 0418), stacked on each other and on main's fu-field-jobs: take origin/fix/fu-projects-truth in by a merge commit, which holds all three. Resolve contract-values.ts as your entry says ('no_place'), and whatever fu-projects-truth added to it the same way; look for any other new static import of audit.ts or of a deferred menu. Then the web unit tests, typecheck, build, js-budget, db:docs and machines:docs, and the journeys of the pages that changed (projects, attendance, schedule, subsidy) in one project. No limit is raised without my word: if a page passes its new limit, first load the late part late, and if that does not do, stop with the figure. Link the run file from docs/08-design-system.md's lines on late menus, so that check-doc-links is clean. Push once at the end and stop: the owner's label counts only 15 minutes after the last push.
