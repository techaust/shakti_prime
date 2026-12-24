seat: 12
max_agents: 2
updated: 24-12-2026 17:41 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1029
role: review
branch: feat/vs-leads
run_file: docs/runs/phase7/vs-leads.md
wait_for: none
done_when: review: vs-leads check
note: Moved here: start now. The reviews you follow stand in the run file with their scenarios; take each one again as it was found. Your fourteen findings by the ways you found them, fifty calls in a row again by keyboard and by thumb, then what the fixes brought with them, and your scores. An excellent review.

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
