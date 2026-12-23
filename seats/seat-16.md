seat: 16
max_agents: 2
updated: 23-12-2026 11:57 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 635
role: build
branch: fix/fu-visits-end
run_file: docs/runs/phase7/fu-visits-end.md
wait_for: none
done_when: report: fu-visits-end early check
note: Tier A. fu-projects-truth is about to merge (pull requests 451 and 452): start from origin/fix/fu-files-guides, taken in by a merge commit, which holds it and main, and take main itself in once they are there. Your migrations are numbered after 0421 for now. No prompt and no agent's settings change. Points 1, 3 and 4 with their tests, then stop at the early check.

lane: 649
role: review
branch: fix/fu-stock-truth
run_file: docs/runs/phase7/fu-stock-truth.md
wait_for: none
done_when: review: fu-stock-truth done
note: Tier B, one review. Stock and money first: a dispatch, a count posted and cancelled, goods received short and over, a transfer, each pressed twice and refused half-way, with the ledger added up by hand; what the lists hid before and show now, by role and company; the questions name the right thing at the moment they are pressed. Then the store's day on a phone. The purchase order's approval with its three holds. Your build lane comes first when both want the machine.
