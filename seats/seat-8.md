seat: 8
max_agents: 2
updated: 25-12-2026 14:18 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1193
role: fix
branch: feat/vs-customers
run_file: docs/runs/phase7/vs-customers.md
wait_for: none
done_when: report: vs-customers joined
note: Moved from seat 13, not begun there. You joined the leads: the lead's last two words at the end of the report are the list. Before the commas' review.

lane: 1199
role: fix
branch: fix/fu-commas
run_file: docs/runs/phase7/fu-commas.md
wait_for: none
done_when: report: fu-commas mends
note: Your own findings: the lead's ruling at the end of the review. The customers' join goes first; beside it if a place is free.
