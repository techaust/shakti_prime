seat: 16
max_agents: 2
updated: 25-12-2026 00:43 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 1086
role: review
branch: feat/vs-people-hr
run_file: docs/runs/phase7/vs-people-hr.md
wait_for: none
done_when: review: vs-people-hr check
note: First in line once a place is free: My people is what the people's settings and the merge line wait for. Your findings by the ways you found them, your scores, and the sheet once more against your own count.

lane: 1076
role: fix
branch: feat/vs-settings-work
run_file: docs/runs/phase7/vs-settings-work.md
wait_for: none
done_when: report: vs-settings-work ready
note: First in line once a place is free. Moved here from seat 14, whose account waits for its limit. The lead's list of 25-12-2026 at the end of the report is all that is left.

lane: 998
role: review
branch: feat/vs-settings-systems
run_file: docs/runs/phase7/vs-settings-systems.md
wait_for: report: vs-settings-systems fixes
done_when: review: vs-settings-systems check
note: Your findings by the ways you found them, then five broken states of your own choosing that nobody named, and your scores.

lane: 1022
role: review
branch: feat/vs-shell-panels
run_file: docs/runs/phase7/vs-shell-panels.md
wait_for: report: vs-shell-panels fixes
done_when: review: vs-shell-panels people check
note: Your points by the ways you found them, thirty new words typed by five roles, and the scores.

lane: 1082
role: fix
branch: feat/vs-settings
run_file: docs/runs/phase7/vs-settings.md
wait_for: none
done_when: report: vs-settings ready
note: The check of seat 7 is in. The lead's list of 25-12-2026 at the end of the report is all that is left.

lane: 1060
role: fix
branch: fix/fu-joined-retention
run_file: docs/runs/phase7/fu-joined-retention.md
wait_for: none
done_when: report: fu-joined-retention ready
note: Start now, beside your settings: five last mends, then made ready for main once the erasure it stands on is. The check of seat 10 and the lead's word stand at the end of the run file.
