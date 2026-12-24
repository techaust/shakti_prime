seat: 4
max_agents: 2
updated: 24-12-2026 11:04 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 925
role: review
branch: feat/vs-leads
run_file: docs/runs/phase7/vs-leads.md
wait_for: report: vs-leads fixes
done_when: review: vs-leads check
note: Your fourteen findings by the ways you found them, fifty calls in a row again by keyboard and by thumb, then what the fixes brought with them, and your scores. An excellent review.

lane: 931
role: build
branch: fix/fu-joined-retention
run_file: docs/runs/phase7/fu-joined-retention.md
wait_for: none
done_when: report: fu-joined-retention done
note: The early check is approved; the lead's word stands at the end of the report. Go on to done.
