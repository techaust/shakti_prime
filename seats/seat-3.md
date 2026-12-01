seat: 3
max_agents: 3
updated: 01-12-2026 14:07 UTC
note: protocol v2.1 (seats/readme.md: the brief and ahead roles are new); the push of 01-12 to 07-12-2026. Start lanes in the order listed. Usage reading 01-12-2026 14:07 UTC.

lane: 276
role: prep
branch: feat/j7-whatsapp-documents
run_file: docs/runs/phase4/j7-whatsapp-documents.md
wait_for: none
done_when: report: j7-whatsapp-documents prepped
note: J7's first prep (reviewed and re-checked, nothing blocks). In the redefinition check: every platform-only key of main's latest app.platform_only_permissions() is kept (review H2); measure /inventory/serials/[id] again (L6). main is 825793f6 (H3 merged).

lane: 277
role: brief
branch: feat/fn5-expense-approval
run_file: docs/runs/phase5/fn5-expense-approval.md
wait_for: none
done_when: brief: fn5-expense-approval drafted
note: Phase 5 design, FN5 (Expense approval and reimbursement; needs F4, queued on feat/f4-attendance-expenses: read its run file docs/runs/phase4/f4-attendance-expenses.md there, which owns expense_claims and expense_lines). Tier A. On the critical path (FN5 → FN6 → RP1b).

lane: 278
role: brief
branch: feat/rp1a-reports
run_file: docs/runs/phase6/rp1a-reports.md
wait_for: none
done_when: brief: rp1a-reports drafted
note: RP1a (DECISIONS 01-12-2026, D7: RP1 split): the report library of BLUEPRINT §8.10 as queries under the viewer's permissions, each export a command with reports.export audited with its filters and row count, and the Executive home (sales, pipeline, cash and collections from FN3, agent performance and AI spend, the GM's SLAs) WITHOUT project margins, job-cost variance or incentive statements (those are RP1b, after FN6 and HR3). Phase 6 design §2 question 9 and §3 RP1. Tier A.

lane: 286
role: prep
branch: feat/au1-autonomy
run_file: docs/runs/phase6/au1-autonomy.md
wait_for: none
done_when: report: au1-autonomy prepped
note: AU1's prep against main (FN4 and H3 merged since its prep after #339). Start it after lane 276 (one prep at a time). Its workflow edits (agent-evals.yml, automerge.yml, checks-ok-lapse.yml) stay exactly as reviewed; take main's side of any workflow line main changed and say so. Drop its js-budget.json raises wherever the page passes without them.
