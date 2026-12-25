seat: 4
max_agents: 2
updated: 25-12-2026 06:29 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1124
role: fix
branch: fix/fu-early-press
run_file: docs/runs/phase7/fu-early-press.md
wait_for: none
done_when: report: fu-early-press fixes
note: Back with you, who began it: seat 6 has three slices on one machine and nothing was pushed for two hours. Before you start its agent, the seat session itself makes this slot's database fresh (seats/readme.md, 'A fresh database'), then the lead's last word in the run file: the two ways that are left.

lane: 1003
role: review
branch: fix/fu-lead-asker
run_file: docs/runs/phase7/fu-lead-asker.md
wait_for: report: fu-lead-asker fixes
done_when: review: fu-lead-asker people check
note: Your own points by the ways you found them, then 'Who asked?' as a caller in the middle of a call would use it.
