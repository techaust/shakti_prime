seat: 2
max_agents: 3
updated: 01-12-2026 14:07 UTC
note: protocol v2.1 (seats/readme.md: the brief and ahead roles are new); the push of 01-12 to 07-12-2026. Start lanes in the order listed. Usage reading 01-12-2026 14:07 UTC. This account must last until Mon 07-12 15:00 UTC: lighter lanes.

lane: 273
role: prep
branch: feat/sr1-hardening
run_file: docs/runs/phase7/sr1-security-review.md
wait_for: none
done_when: report: sr1-security-review prepped
note: SR1 part two, its first prep (built, reviewed, fixes accepted). It changes no checks file: keep it that way (it merges without checks-ok). main is 825793f6 (H3 merged).

lane: 274
role: brief
branch: feat/h4-inventory-home
run_file: docs/runs/phase3/h4-inventory-home.md
wait_for: none
done_when: brief: h4-inventory-home drafted
note: Phase 3 design §3 and H4's section (Inventory home and stock reports; H2, U2, H3 and R3 have merged). Tier A (the valuation report reads costs).

lane: 275
role: brief
branch: feat/hr2-attendance-review
run_file: docs/runs/phase5/hr2-attendance-review.md
wait_for: none
done_when: brief: hr2-attendance-review drafted
note: Phase 5 design, HR2 (Attendance review and regularisation; needs HR1, merged, and F4, queued on feat/f4-attendance-expenses: read its run file docs/runs/phase4/f4-attendance-expenses.md there). Tier B.

lane: 285
role: prep
branch: feat/d2-dispatch
run_file: docs/runs/phase3/d2-dispatch.md
wait_for: none
done_when: report: d2-dispatch prepped
note: D2's prep against main (FN4 and H3 merged since its prep after #339). Start it after lane 273 (one prep at a time). Twelve migrations: watch app.whatsapp_milestone_subject() and app.whatsapp_queue_milestone() (J9 redefines them too), notifications_type_check, app.next_document_no() and document_sequences_doc_type_check, app.platform_only_permissions(): carry every line of main's latest. Drop its js-budget.json raises wherever the page passes without them.
