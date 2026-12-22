seat: 18
max_agents: 2
updated: 22-12-2026 21:12 UTC
note: The push from 23-12-2026 (seats protocol v2.2, seats/readme.md). Never stop while you wait: run wait.sh again on WAIT. Nothing hosted in any lane.

lane: 463
role: build
branch: fix/fu-field-jobs
run_file: docs/runs/phase7/fu-field-jobs.md
wait_for: none
done_when: report: fu-field-jobs early check
note: Stop at the early check; the lead answers with a new lane. The audits are on the docs/audit-* branches, read with git show as the brief says; do not merge them.

lane: 483
role: build
branch: design/field
run_file: docs/runs/phase7/design-proposal.md
wait_for: none
done_when: report: design-field done
note: Tier C, a drawing: no early check, no database, no app code. Draw the lane field of the brief, on this branch only; the slug in the commit subjects is design-field. Run it beside your other lane.
