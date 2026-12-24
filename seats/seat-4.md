seat: 4
max_agents: 2
updated: 24-12-2026 19:50 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1052
role: review
branch: feat/vs-settings
run_file: docs/runs/phase7/vs-settings.md
wait_for: none
done_when: review: vs-settings check
note: Start now; the reviews you follow stand in the run file with their scenarios, take each one again as it was found. The findings by the ways you found them, H1 through the engine on the day itself, then what the fixes brought with them, and your scores. An excellent review.

lane: 975
role: review
branch: feat/vs-buying
run_file: docs/runs/phase7/vs-buying.md
wait_for: report: vs-buying fixes
done_when: review: vs-buying screens check
note: Your findings by the ways you found them, then what the fixes brought with them, and your scores.

lane: 1003
role: review
branch: fix/fu-lead-asker
run_file: docs/runs/phase7/fu-lead-asker.md
wait_for: report: fu-lead-asker fixes
done_when: review: fu-lead-asker people check
note: Your own points by the ways you found them, then 'Who asked?' as a caller in the middle of a call would use it.

lane: 1008
role: fix
branch: fix/fu-early-press
run_file: docs/runs/phase7/fu-early-press.md
wait_for: none
done_when: report: fu-early-press fixes
note: Start now. A small script holds early presses; two ways are left in which it does what the person no longer wants or saves what they did not type. The review and the lead's word stand at the end of the run file.
