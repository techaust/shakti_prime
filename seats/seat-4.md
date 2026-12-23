seat: 4
max_agents: 2
updated: 23-12-2026 07:35 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 571
role: fix
branch: fix/fu-page-weight
run_file: docs/runs/phase7/fu-page-weight.md
wait_for: none
done_when: report: fu-page-weight fixes
note: The review is on review/fu-page-weight: copy it into the Review section first. Fix 1 to 7, each with its test; 1, 2 and 4 are the ones a person feels. On 2, a menu that arrives late opens only if the person is still where they pressed. On 7, a count given as text and an empty value read as they did before. js-budget.json is a checks file: name every limit's old and new value in the report for the owner.

lane: 572
role: prep
branch: fix/fu-page-weight
run_file: docs/runs/phase7/fu-page-weight.md
wait_for: report: fu-page-weight fixes
done_when: report: fu-page-weight prepped
note: Two journeys' fixed facts: say whether the three journeys that stayed red are green on a fresh database; if one is not, stop with its cause. Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
