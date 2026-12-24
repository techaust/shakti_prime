seat: 12
max_agents: 2
updated: 24-12-2026 19:24 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 945
role: review
branch: feat/vs-settings
run_file: docs/runs/phase7/vs-settings.md
wait_for: report: vs-settings fixes
done_when: review: vs-settings check
note: Your findings by the ways you found them, H1 through the engine on the day itself, then what the fixes brought with them, and your scores. An excellent review.

lane: 991
role: build
branch: feat/production-only
run_file: docs/runs/phase7/production-only.md
wait_for: none
done_when: report: production-only part one
note: Go on with the next stage; the lead's four answers stand at the end of the reports (a look-only run is new). What empties is written last, after seat 18's findings are in.

lane: 1041
role: fix
branch: fix/fu-field-server
run_file: docs/runs/phase7/fu-field-server.md
wait_for: none
done_when: report: fu-field-server ready
note: Your slice, its fix round: M1 to M4 and L1 to L3, then made ready for main. The review and the lead's word stand at the end of the run file.
