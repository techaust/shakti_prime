seat: 2
max_agents: 2
updated: 23-12-2026 21:01 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 770
role: review
branch: feat/vs-field
run_file: docs/runs/phase7/vs-field.md
wait_for: report: vs-field fixes
done_when: review: vs-field check
note: The check of the fixes, short: 1 in every way in (alerts, Back, a second alert, a lock and unlock) for each question, sheet and camera; 2, 3, 4 seen; then your scores again. Verdict: may it be prepared for the merge.
