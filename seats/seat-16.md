seat: 16
max_agents: 2
updated: 25-12-2026 10:49 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1144
role: fix
branch: feat/vs-shell-panels
run_file: docs/runs/phase7/vs-shell-panels.md
wait_for: none
done_when: report: vs-shell-panels ready
note: You found them, now you mend them: N1 to N6, seat 11's C1 and C2, the few new words, then take in origin/join/two. The lead's word of 25-12-2026 at the end of the report is the list.

lane: 1129
role: review
branch: feat/vs-settings-systems
run_file: docs/runs/phase7/vs-settings-systems.md
wait_for: report: vs-settings-systems ready
done_when: review: vs-settings-systems last look
note: A to H once more by the ways you found them, on the joined branch, and three broken states of your own that nobody named. Short: one table and the verdict.

lane: 1172
role: build
branch: fix/fu-seller-sees
run_file: docs/runs/phase7/fu-seller-sees.md
wait_for: none
done_when: report: fu-seller-sees done
note: Moved from seat 5, not begun there. After lane 1141 or beside it, two agents at most. The table first ('report: fu-seller-sees early check'), then go on without waiting; the rights and reads before the page.
