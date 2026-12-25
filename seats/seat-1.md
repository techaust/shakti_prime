seat: 1
max_agents: 2
updated: 25-12-2026 00:00 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 952
role: build
branch: feat/vs-home-work
run_file: docs/runs/phase7/vs-home-work.md
wait_for: none
done_when: report: vs-home-work done
note: The early check is approved; the screens of the six homes are open. The lead's answers stand at the end of the report.

lane: 1019
role: review
branch: feat/vs-sales
run_file: docs/runs/phase7/vs-sales.md
wait_for: report: vs-sales fixes
done_when: review: vs-sales screens check
note: S1 to S9 by the ways you found them, a lost answer at every act of the area, then your scores.
