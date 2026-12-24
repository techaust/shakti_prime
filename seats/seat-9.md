seat: 9
max_agents: 2
updated: 24-12-2026 11:38 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 894
role: review
branch: feat/vs-stock
run_file: docs/runs/phase7/vs-stock.md
wait_for: report: vs-stock fixes
done_when: review: vs-stock check
note: A review that sets the measure: thank you. Opens when seat 10 has reported the fixes. The check of them by the ways you found them, picking first, and your scores again.

lane: 940
role: build
branch: fix/fu-read-then-done
run_file: docs/runs/phase7/fu-read-then-done.md
wait_for: none
done_when: report: fu-read-then-done helper
note: A superb list. The lead's answers stand at the end of the report: the helper first, short and soon, since six areas wait for it.
