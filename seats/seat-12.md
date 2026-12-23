seat: 12
max_agents: 2
updated: 23-12-2026 23:36 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 790
role: review
branch: feat/vs-field
run_file: docs/runs/phase7/vs-field.md
wait_for: report: vs-field fixes
done_when: review: vs-field check
note: The check of the fixes, short: 1 in every way in (alerts, Back, a second alert, a lock and unlock) for each question, sheet and camera; 2, 3, 4 seen; then your scores again. Verdict: may it be prepared for the merge.

lane: 810
role: build
branch: fix/fu-two-tabs
run_file: docs/runs/phase7/fu-two-tabs.md
wait_for: none
done_when: report: fu-two-tabs early check
note: Both your reviews were first rate, and this comes out of them. The early check: the table of point 1, each write tried on real Postgres, and points 4 and 5 done. Then go straight on as far as it needs nothing of the frame; the lead says when feat/vs-shell may be taken in.
