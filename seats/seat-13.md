seat: 13
max_agents: 2
updated: 22-12-2026 21:06 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 469
role: build
branch: fix/fu-settings-safety
run_file: docs/runs/phase7/fu-settings-safety.md
wait_for: none
done_when: report: fu-settings-safety early check
note: Stop at the early check; the lead answers with a new lane. The audits are on the docs/audit-* branches, read with git show as the brief says; do not merge them.
