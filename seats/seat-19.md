seat: 19
max_agents: 2
updated: 24-12-2026 17:21 UTC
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
