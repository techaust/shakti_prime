seat: 8
max_agents: 2
updated: 23-12-2026 13:01 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 650
role: build
branch: fix/fu-calling-lead
run_file: docs/runs/phase7/fu-calling-lead.md
wait_for: none
done_when: report: fu-calling-lead done
note: Tier B, small: go to done. What it waits for is reviewed, corrected and in its last preparation: start from origin/fix/fu-sales-assistants with origin/fix/fu-messaging-controls taken in, each by a merge commit, and the queue (origin/fix/fu-ci-journeys); main once they are there. Points 1 and 2 alone, each journey seen to fail on the old screen.

lane: 664
role: prep
branch: fix/fu-stock-truth
run_file: docs/runs/phase7/fu-stock-truth.md
wait_for: report: fu-stock-truth fixes
done_when: report: fu-stock-truth prepped
note: Take the main of the moment you start, renumber after its last migration, and run every part of integrate.sh. The journeys and pictures: one run a project with --update-snapshots=changed on a fresh database; the second, comparing run is CI's on the pull request, which starts on a database of its own, so do not make it here. Look at every changed picture and name it. If the review's fixes left something open, stop and say so.

lane: 667
role: review
branch: feat/vs-kit-more
run_file: docs/runs/phase7/vs-kit-more.md
wait_for: none
done_when: review: vs-kit-more done
note: Tier B, one review, as you did vs-kit: each part by keyboard, a screen reader's tree and touch, at 320 px and with text at twice its size, long Indian names and amounts in crores. Hardest at the search box (a late answer, a failure, inside a question, on a phone with its keyboard open) and the notice with the clock. Your build lane comes first.
