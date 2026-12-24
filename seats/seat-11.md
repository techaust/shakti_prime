seat: 11
max_agents: 2
updated: 24-12-2026 17:41 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1028
role: review
branch: feat/vs-stock
run_file: docs/runs/phase7/vs-stock.md
wait_for: none
done_when: review: vs-stock check
note: Moved here: start now. The reviews you follow stand in the run file with their scenarios; take each one again as it was found. A review that sets the measure: thank you. Opens when seat 10 has reported the fixes. The check of them by the ways you found them, picking first, and your scores again.

lane: 995
role: review
branch: fix/fu-lead-asker
run_file: docs/runs/phase7/fu-lead-asker.md
wait_for: report: fu-lead-asker fixes
done_when: review: fu-lead-asker data check
note: Your findings by the ways you found them, the two bodies against the erasure's latest text, and what the fixes brought.

lane: 1023
role: review
branch: feat/vs-shell-panels
run_file: docs/runs/phase7/vs-shell-panels.md
wait_for: report: vs-shell-panels fixes
done_when: review: vs-shell-panels data check
note: Your own findings of the first look, by the ways you found them, and the weight before and after.
