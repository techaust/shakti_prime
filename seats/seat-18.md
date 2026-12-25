seat: 18
max_agents: 2
updated: 25-12-2026 14:18 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1198
role: build
branch: fix/fu-goods-and-money
run_file: docs/runs/phase7/fu-goods-and-money.md
wait_for: none
done_when: report: fu-goods-and-money done
note: Taken over from seat 15, which stands still; what it pushed stands. Its plan is approved whole, the lead's words at the end of the report are the order: the three faults, 2, 4, then 1 (the dealer's days; sales is in join/two); 3 once the returns are in. First take in origin/join/two.

lane: 1139
role: review
branch: feat/production-only
run_file: docs/runs/phase7/production-only.md
wait_for: report: production-only, the second round of mends
done_when: review: production-only, last look of seat 18
note: Your own findings by the ways you found them, the runbook walked word by word with nine new slips, and your verdict: may the owner press it.
