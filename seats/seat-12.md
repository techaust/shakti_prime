seat: 12
max_agents: 2
updated: 23-12-2026 09:27 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 597
role: build
branch: fix/fu-close-out-ci
run_file: docs/runs/phase7/fu-close-out-ci.md
wait_for: none
done_when: report: fu-close-out-ci done
note: Tier A but small: no early check, go to done. You reviewed the guard. Its pull request needs the owner's label, which counts only 15 minutes after the last push: finish, push once and stop.
