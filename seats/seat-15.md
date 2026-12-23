seat: 15
max_agents: 2
updated: 23-12-2026 15:37 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 695
role: build
branch: fix/fu-calls-lists
run_file: docs/runs/phase7/fu-calls-lists.md
wait_for: none
done_when: report: fu-calls-lists early check
note: start from the line, origin/fix/fu-money-confirm (main, imports, messaging, leave, money; migrations to 0436), with origin/fix/fu-calling-lead taken in by a merge commit (its preparation runs: take it in again when it reports), since both change the call bar and the workspaces. To the early check: every point below the screens with its test seen to fail first, then stop. Migrations after 0438 for now.
