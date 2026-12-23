seat: 17
max_agents: 2
updated: 23-12-2026 07:07 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 518
role: review
branch: review/fu-test-suites-2
run_file: docs/runs/phase7/fu-test-suites.md
wait_for: none
done_when: review: fu-test-suites done
note: Tier A, the second of two independent reviews, on a review branch. Your part is the tests: break each rule once and see its case fail; no case dropped, the counts before and after; the control of each definer really reaching its answer; India's day on both sides of 18:30 UTC; the stock fixture leaving nothing; points 5 and 6 without a longer wait hiding a fault.

lane: 558
role: fix
branch: fix/fu-papers
run_file: docs/runs/phase7/fu-papers.md
wait_for: none
done_when: report: fu-papers fixes
note: Fix all six findings, the high one first with a journey or a component test on the approval dialog. fu-projects-truth changes subsidy-panel.tsx too: keep yours to the two dialogs' note.

lane: 559
role: prep
branch: fix/fu-papers
run_file: docs/runs/phase7/fu-papers.md
wait_for: report: fu-papers fixes
done_when: report: fu-papers prepped
note: Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
