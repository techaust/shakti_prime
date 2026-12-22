seat: 14
max_agents: 2
updated: 22-12-2026 21:12 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 454
role: build
branch: fix/fu-messaging-controls
run_file: docs/runs/phase7/fu-messaging-controls.md
wait_for: none
done_when: report: fu-messaging-controls early check
note: Stop at the early check; the lead answers with a new lane.

lane: 476
role: build
branch: design/workspaces
run_file: docs/runs/phase7/design-proposal.md
wait_for: none
done_when: report: design-workspaces done
note: Tier C, a drawing: no early check, no database, no app code. Draw the lane workspaces of the brief, on this branch only; the slug in the commit subjects is design-workspaces. Run it beside your other lane.
