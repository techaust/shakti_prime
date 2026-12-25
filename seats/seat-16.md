seat: 16
max_agents: 2
updated: 25-12-2026 14:19 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1187
role: fix
branch: feat/vs-shell-panels
run_file: docs/runs/phase7/vs-shell-panels.md
wait_for: none
done_when: report: vs-shell-panels joined
note: The last take of join/two: the lead's word at the end of the report. Before lane 1172, since every form after it follows the frame.

lane: 1172
role: build
branch: fix/fu-seller-sees
run_file: docs/runs/phase7/fu-seller-sees.md
wait_for: none
done_when: report: fu-seller-sees done
note: Moved from seat 5, not begun there. After lane 1141 or beside it, two agents at most. The table first ('report: fu-seller-sees early check'), then go on without waiting; the rights and reads before the page.

lane: 1201
role: review
branch: fix/fu-systems-last
run_file: docs/runs/phase7/fu-systems-last.md
wait_for: report: fu-systems-last done
done_when: review: fu-systems-last done
note: Your L, M, N and O by the ways you found them, and the table of reasons. Only that.
