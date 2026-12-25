seat: 6
max_agents: 2
updated: 25-12-2026 10:39 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1169
role: fix
branch: fix/fu-hr-mends
run_file: docs/runs/phase7/fu-hr-mends.md
wait_for: none
done_when: report: fu-hr-mends done
note: Three journeys, two of them of your own pages. Before lane 1157's next piece.

lane: 1157
role: build
branch: fix/fu-booked-and-away
run_file: docs/runs/phase7/fu-booked-and-away.md
wait_for: none
done_when: report: fu-booked-and-away done
note: You know both sides of it now. The table first ('report: fu-booked-and-away early check'), then go on without waiting.
