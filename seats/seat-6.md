seat: 6
max_agents: 2
updated: 23-12-2026 07:01 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 523
role: review
branch: review/fu-page-weight
run_file: docs/runs/phase7/fu-page-weight.md
wait_for: none
done_when: review: fu-page-weight done
note: Tier B, one review, on a review branch while seat 4 preps the slice. Your time on what a person could notice: a menu whose code cannot be fetched, keyboard and screen reader on the parts that load late, a first frame that jumps, the compiled messages against the parsed ones with odd values, a class the short table does not know, the theme before paint; and that no limit rose.

lane: 556
role: fix
branch: fix/fu-ci-journeys
run_file: docs/runs/phase7/fu-ci-journeys.md
wait_for: none
done_when: report: fu-ci-journeys fixes
note: Both reviews are in: seat 3's in this file, seat 12's in the same file on review/fu-ci-journeys-2 (copy it into the Review section first). Take main in first, since main now holds fu-dev-scripts. Fix every finding of medium or higher of both, and the low ones that are a few lines. On seat 12's 2, the limits must hold in time: the job's limit leaves room for its measured set-up. On its 3, a list of files that LOAD_PATHS must name includes ci.yml's own job, the lockfile and the test clock. On its 4, by the lead's word: every action must answer as expected at least once and no more than one answer in a hundred may be unexpected, so one dropped connection never holds up a merge.

lane: 557
role: prep
branch: fix/fu-ci-journeys
run_file: docs/runs/phase7/fu-ci-journeys.md
wait_for: report: fu-ci-journeys fixes
done_when: report: fu-ci-journeys prepped
note: Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
