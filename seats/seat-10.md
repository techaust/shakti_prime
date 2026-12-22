seat: 10
max_agents: 2
updated: 22-12-2026 20:25 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 453
role: build
branch: fix/fu-finance-speed
run_file: docs/runs/phase7/fu-finance-speed.md
wait_for: none
done_when: report: fu-finance-speed early check
note: Stop at the early check; the lead answers with a new lane.

lane: 461
role: build
branch: fix/fu-dev-scripts
run_file: docs/runs/phase7/fu-dev-scripts.md
wait_for: none
done_when: report: fu-dev-scripts done
note: Tier C, no early check: go to done. The push plan its point 7 links to is docs/runs/phase7/push-plan.md on main once the documents pull request merges, and on docs/push-23-12 until then.
