seat: 16
max_agents: 2
updated: 23-12-2026 11:19 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 635
role: build
branch: fix/fu-visits-end
run_file: docs/runs/phase7/fu-visits-end.md
wait_for: none
done_when: report: fu-visits-end early check
note: Tier A. fu-projects-truth is about to merge (pull requests 451 and 452): start from origin/fix/fu-files-guides, taken in by a merge commit, which holds it and main, and take main itself in once they are there. Your migrations are numbered after 0421 for now. No prompt and no agent's settings change. Points 1, 3 and 4 with their tests, then stop at the early check.
