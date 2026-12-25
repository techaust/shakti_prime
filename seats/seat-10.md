seat: 10
max_agents: 2
updated: 25-12-2026 04:52 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1090
role: fix
branch: feat/vs-returns
run_file: docs/runs/phase7/vs-returns.md
wait_for: none
done_when: report: vs-returns ready
note: Your own slice, first in line once a place is free: four small points after seat 9's check; the lead's word of 25-12-2026 at the end of the report is the list.

lane: 1075
role: review
branch: feat/vs-visits
run_file: docs/runs/phase7/vs-visits.md
wait_for: report: vs-visits fixes
done_when: review: vs-visits check
note: The check of your own review's findings and of the lead's rulings: run each high and medium case again, two people at once in both orders, then your scores again.

lane: 1112
role: review
branch: feat/vs-sales
run_file: docs/runs/phase7/vs-sales.md
wait_for: none
done_when: review: vs-sales screens check
note: Start now: the fixes are reported (5b0880c03). S1 to S9 by the ways you found them, a lost answer at every act of the area, then your scores.
