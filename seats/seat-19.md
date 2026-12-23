seat: 19
max_agents: 2
updated: 23-12-2026 14:08 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 631
role: review
branch: fix/fu-joined-customers
run_file: docs/runs/phase7/fu-joined-customers.md
wait_for: report: fu-joined-customers fixes
done_when: review: fu-joined-customers check
note: The check of the fixes of both reviews, by data: your own cases (a) and (b) of finding 1 and the pair of finding 2 first, then chains, a family's shared phone, a customer kept for tax, and what the person's own copy holds. Short. Verdict: may it be prepared for the merge.

lane: 680
role: build
branch: fix/fu-leave-cancel
run_file: docs/runs/phase7/fu-leave-cancel.md
wait_for: none
done_when: report: fu-leave-cancel early check
note: Tier A. The owner has answered every question (23-12-2026), and point 6a holds two decisions more. fu-hr-leave, which you know, is in the queue: start from origin/fix/fu-hr-leave, which holds main and the whole queue; take main in once it holds it. Your migrations are numbered after 0434 for now. Points 1 to 6a below the screens with their tests, then stop at the early check. Your check of the joined customers comes first when it opens.
