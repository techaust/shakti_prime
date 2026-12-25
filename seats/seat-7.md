seat: 7
max_agents: 2
updated: 25-12-2026 09:55 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1147
role: fix
branch: fix/fu-erase-assistants
run_file: docs/runs/phase7/fu-erase-assistants.md
wait_for: none
done_when: report: fu-erase-assistants ready
note: You reviewed it and wrote its brief; its builder is at who reads a chat. The lead's ruling of 25-12-2026 at the end of the report is the list. Begin with R1-1, R2-1, R2-2, R2-3; the join with fix/fu-lead-asker comes when that one is reviewed.

lane: 1164
role: build
branch: fix/fu-hold-stops
run_file: docs/runs/phase7/fu-hold-stops.md
wait_for: none
done_when: report: fu-hold-stops early check
note: You know the clean-ups. The list alone, then wait for the lead's answer; no building yet. Lane 1147 goes first.
