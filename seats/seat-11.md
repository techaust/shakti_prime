seat: 11
max_agents: 2
updated: 24-12-2026 17:34 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 924
role: fix
branch: feat/vs-leads
run_file: docs/runs/phase7/vs-leads.md
wait_for: none
done_when: report: vs-leads fixes
note: Beside the settings, and first when both need the machine. The area's builder has two other pieces under way, so this round is yours: read the brief, the report and the review whole before the first change. Finding 1 first: a result saved on customers nobody called.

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
