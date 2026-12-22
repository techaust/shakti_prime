seat: 19
max_agents: 2
updated: 22-12-2026 21:12 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 456
role: build
branch: fix/fu-hr-leave
run_file: docs/runs/phase7/fu-hr-leave.md
wait_for: none
done_when: report: fu-hr-leave early check
note: Stop at the early check; the lead answers with a new lane.

lane: 478
role: build
branch: design/stock
run_file: docs/runs/phase7/design-proposal.md
wait_for: none
done_when: report: design-stock done
note: Tier C, a drawing: no early check, no database, no app code. Draw the lane stock of the brief, on this branch only; the slug in the commit subjects is design-stock. Run it beside your other lane.
