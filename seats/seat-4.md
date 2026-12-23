seat: 4
max_agents: 2
updated: 23-12-2026 09:58 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 572
role: prep
branch: fix/fu-page-weight
run_file: docs/runs/phase7/fu-page-weight.md
wait_for: report: fu-page-weight fixes
done_when: report: fu-page-weight prepped
note: Two journeys' fixed facts: say whether the three journeys that stayed red are green on a fresh database; if one is not, stop with its cause. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 609
role: brief
branch: docs/fu-late-finds
run_file: docs/runs/phase7/fu-late-finds.md
wait_for: none
done_when: brief: fu-late-finds drafted
note: Read seats/tools/proposal-questions.txt on ops/seats (git show origin/ops/seats:seats/tools/proposal-questions.txt) and the 'For the lead', 'Left open' and follow-up lines of every fu-* run file on its branch. Gather every small fault found today that no slice or visual brief holds yet, checked against the code of the branch it stands on (file and line; one already mended is left out with its evidence). Sort them into at most three fix slices that can run side by side with no file in common, by harm to a person first, and into 'goes to a visual slice', with its name. For each slice a brief as the others are, all in this one file; owner's questions apart, each with your advice. Your own choices marked (lead to confirm). Lane 572 comes first. Change no other file.
