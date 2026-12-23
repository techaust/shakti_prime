seat: 1
max_agents: 2
updated: 23-12-2026 17:08 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 723
role: build
branch: fix/fu-erase-own
run_file: docs/runs/phase7/fu-erase-own.md
wait_for: none
done_when: report: fu-erase-own early check
note: Tier A, and production waits for it. Start from origin/fix/fu-joined-customers (its preparation runs on seat 7: take it in again when it reports) with main taken in. The early check as the brief has it: the list first, then the definers and commands with their tests, no screen. Migrations after 0450 for now. When you start, push at once, so that the lead sees you are there.
