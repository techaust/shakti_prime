seat: 20
max_agents: 2
updated: 23-12-2026 07:01 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 516
role: fix
branch: fix/fu-files-guides
run_file: docs/runs/phase7/fu-files-guides.md
wait_for: none
done_when: report: fu-files-guides fixes
note: Fix R1 to R7 of the review, each with its test. On R4 use the bucket and the key together so the unique index serves, and measure again.
