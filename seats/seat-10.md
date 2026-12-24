seat: 10
max_agents: 2
updated: 24-12-2026 19:37 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1046
role: review
branch: fix/fu-joined-retention
run_file: docs/runs/phase7/fu-joined-retention.md
wait_for: none
done_when: review: fu-joined-retention check
note: Start now; the reviews you follow stand in the run file with their ways. R1 to R6 by the ways you found them, the search of every column again, then what the fixes brought with them. The finest kind of review: it found what nobody had asked.

lane: 903
role: fix
branch: feat/vs-returns
run_file: docs/runs/phase7/vs-returns.md
wait_for: none
done_when: report: vs-returns fixes
note: Beside the stock area's fixes, whose files it stands on. The review stands in the run file, the lead's rulings at the end of the report. Finding 1 first: a product we no longer have ends a claim. With the owner's 15 days.
