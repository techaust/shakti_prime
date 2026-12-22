seat: 4
max_agents: 2
updated: 22-12-2026 21:12 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 473
role: build
branch: fix/fu-page-weight
run_file: docs/runs/phase7/fu-page-weight.md
wait_for: none
done_when: report: fu-page-weight early check
note: Stop at the early check; the lead answers with a new lane. The audits are on the docs/audit-* branches, read with git show as the brief says; do not merge them.

lane: 485
role: build
branch: design/system
run_file: docs/runs/phase7/design-proposal.md
wait_for: none
done_when: report: design-system done
note: Tier C, a drawing: no early check, no database, no app code. Draw the lane system of the brief, on this branch only; the slug in the commit subjects is design-system. Run it beside your other lane.
