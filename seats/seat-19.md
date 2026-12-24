seat: 19
max_agents: 2
updated: 24-12-2026 11:04 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 857
role: build
branch: feat/vs-insight
run_file: docs/runs/phase7/vs-insight.md
wait_for: none
done_when: report: vs-insight done
note: Moved here on 24-12-2026, 11:30 IST: the seat that had it has stopped. Go on from what is on the branch; read the run file and the last commits first, and keep what is good. The note it had: The second area, beside the first where the machine allows, after it where not: reports and Ask. Its early check (seat 12) is approved, the lead's answers stand in the run file. The same frame, the same rules as lane 804.

lane: 902
role: build
branch: fix/fu-two-tabs
run_file: docs/runs/phase7/fu-two-tabs.md
wait_for: none
done_when: report: fu-two-tabs done
note: After the reports, beside the review: the early check is approved and the lead's answers stand at the end of the report. Now the frame's part, with two finds of yours taken in.

lane: 934
role: review
branch: feat/vs-people
run_file: docs/runs/phase7/vs-people.md
wait_for: report: vs-people fixes
done_when: review: vs-people check
note: Your fifteen findings by the ways you found them, the day of somebody with two companies, on leave in one and at work in the other, the numbers of the Overview against the team's day, Home and the staff list; then what the fixes brought with them, and your scores. A very good review.
