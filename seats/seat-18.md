seat: 18
max_agents: 2
updated: 25-12-2026 11:35 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1176
role: fix
branch: feat/vs-sales
run_file: docs/runs/phase7/vs-sales.md
wait_for: none
done_when: report: vs-sales joined
note: Your own work comes onto Stock: the lead's word at the end of the report is the list, the payment gate first.

lane: 1139
role: review
branch: feat/production-only
run_file: docs/runs/phase7/production-only.md
wait_for: report: production-only, the second round of mends
done_when: review: production-only, last look of seat 18
note: Your own findings by the ways you found them, the runbook walked word by word with nine new slips, and your verdict: may the owner press it.
