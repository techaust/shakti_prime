seat: 11
max_agents: 2
updated: 25-12-2026 07:14 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1092
role: fix
branch: fix/fu-two-tabs
run_file: docs/runs/phase7/fu-two-tabs.md
wait_for: none
done_when: report: fu-two-tabs fixes
note: Start now. Seat 14's review and the lead's ruling of 25-12-2026 stand in the run file.

lane: 995
role: review
branch: fix/fu-lead-asker
run_file: docs/runs/phase7/fu-lead-asker.md
wait_for: report: fu-lead-asker fixes
done_when: review: fu-lead-asker data check
note: Your findings by the ways you found them, the two bodies against the erasure's latest text, and what the fixes brought.
