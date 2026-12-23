seat: 16
max_agents: 2
updated: 23-12-2026 06:52 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 537
role: build
branch: fix/fu-inbox-knowledge
run_file: docs/runs/phase7/fu-inbox-knowledge.md
wait_for: none
done_when: report: fu-inbox-knowledge done
note: continue. The early check is accepted, its assumptions too. Your questions: (1) yes, a file for the whole group opens in every company: by a narrow definer that answers only a published file whose readers include the caller's role, with its own tests for every role and company, and the files policy left as it is. (2) yes, an archived recording follows the same rule as other archived files. Go on to points 3 to 8 with their journeys.

lane: 553
role: fix
branch: fix/fu-sales-assistants
run_file: docs/runs/phase7/fu-sales-assistants.md
wait_for: none
done_when: report: fu-sales-assistants fixes
note: Fix M1 and L1 to L6 of the review, each with its test. L3: an unsaved call of A is kept beside B's, so going back to A still logs it with its recording; if that turns out more than the call bar's own state, say so and leave it. L4: add the Latin letters the review names, with no word or threshold changed. L5: the sentence says what the count holds.

lane: 554
role: prep
branch: fix/fu-sales-assistants
run_file: docs/runs/phase7/fu-sales-assistants.md
wait_for: report: fu-sales-assistants fixes
done_when: report: fu-sales-assistants prepped
note: Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.
