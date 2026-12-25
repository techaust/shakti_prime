seat: 8
max_agents: 2
updated: 25-12-2026 03:29 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 994
role: fix
branch: fix/fu-lead-asker
run_file: docs/runs/phase7/fu-lead-asker.md
wait_for: none
done_when: report: fu-lead-asker fixes
note: Start now with 2 to 5, beside your erasure round; point 1 comes last, when your own fu-erase-own fixes are reported, since both write the same two functions. The lead's word stands at the end of the reports.

lane: 1105
role: build
branch: fix/fu-erase-assistants
run_file: docs/runs/phase7/fu-erase-assistants.md
wait_for: none
done_when: report: fu-erase-assistants done
note: Continue: the lead's answers of 25-12-2026 stand at the end of the report. Start now, beside who asked on a lead. You know the erasure best: what the assistants wrote and what we sent goes with the person. The brief has its answers and the lead's word at the end; early check on the way, do not wait for an answer to it.
