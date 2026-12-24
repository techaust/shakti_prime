seat: 15
max_agents: 2
updated: 24-12-2026 15:54 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 938
role: fix
branch: feat/vs-projects
run_file: docs/runs/phase7/vs-projects.md
wait_for: none
done_when: report: vs-projects fixes
note: Beside the review of the leads. Your own area, with two reviews in hand and the lead's rulings at the end of the reports. S1 and S2 first.

lane: 974
role: review
branch: feat/vs-buying
run_file: docs/runs/phase7/vs-buying.md
wait_for: report: vs-buying fixes
done_when: review: vs-buying data check
note: D1 to D9 by the ways you found them, the receipts taken back by your own sums, the seven planted faults again; then what the fixes brought with them.

lane: 990
role: review
branch: fix/fu-read-then-done
run_file: docs/runs/phase7/fu-read-then-done.md
wait_for: report: fu-read-then-done helper mends
done_when: review: fu-read-then-done helper mends
note: The mends of your review alone, each by the way you found it, and the 12 faults you did not come to. Urgent: 75 commands wait for it.
