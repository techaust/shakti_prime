seat: 19
max_agents: 2
updated: 25-12-2026 14:34 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1202
role: fix
branch: fix/fu-web-types
run_file: docs/runs/phase7/fu-web-types.md
wait_for: none
done_when: report: fu-web-types done
note: First of all: every join waits for it. Measure, then mend; push each mend at once.

lane: 1203
role: fix
branch: fix/fu-sign-in-closes
run_file: docs/runs/phase7/fu-sign-in-closes.md
wait_for: none
done_when: report: fu-sign-in-closes mends
note: Your own SC1 to SC7, ruled at the end of the review. After lane 1202.
