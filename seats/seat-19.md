seat: 19
max_agents: 2
updated: 24-12-2026 16:53 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 902
role: build
branch: fix/fu-two-tabs
run_file: docs/runs/phase7/fu-two-tabs.md
wait_for: none
done_when: report: fu-two-tabs done
note: After the reports, beside the review: the early check is approved and the lead's answers stand at the end of the report. Now the frame's part, with two finds of yours taken in.

lane: 997
role: fix
branch: feat/vs-settings-systems
run_file: docs/runs/phase7/vs-settings-systems.md
wait_for: none
done_when: report: vs-settings-systems fixes
note: Start now. The page that answers 'Is everything working?' says Yes over five broken systems: the rule is turned round. The review and the lead's word stand at the end of the run file.

lane: 1013
role: review
branch: feat/vs-people-hr
run_file: docs/runs/phase7/vs-people-hr.md
wait_for: report: vs-people-hr done
done_when: review: vs-people-hr done
note: HR's own side, after you know My people best: an HR Admin at the month's end, a new HR Admin on the first day, an Executive who reads one figure. Does each number say what it counts and lead to its people; what may HR of one company see of a person who is in two; two HR Admins on one salary sheet; the scores by the ten points.
