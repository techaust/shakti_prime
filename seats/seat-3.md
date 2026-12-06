seat: 3
max_agents: 0
updated: 06-12-2026 07:35 UTC
note: END OF DAY (lead, 06-12-2026 07:35 UTC): the push of 01-12 to 07-12-2026 is closed. Every item in flight has merged (G6 #397, G5 #398 last). No lane is open and none will be added: start no agent, stop any running one after its push, and close this session. The next lead session starts with "start the day" and briefs the seats afresh. Protocol v2.1 (seats/readme.md).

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

lane: 287
role: brief
branch: feat/f3-field-jobs
run_file: docs/runs/phase4/f3-field-jobs.md
wait_for: none
done_when: brief: f3-field-jobs drafted
note: Phase 4 design, F3 (Field jobs in the app; needs F2 and J5, merged, and J6 and D2, queued on feat/j6-qc-costs and feat/d2-dispatch: read their run files there). Tier B. It owns the app's job screens and inventory.dispatch.arrive (Phase 3 question 7, arrival). Device builds cannot run in the cloud: the brief says what CI's native build job and the unit and sync tests cover, and what goes to the owner's phone check.

lane: 288
role: brief
branch: feat/fn6-job-costing
run_file: docs/runs/phase5/fn6-job-costing.md
wait_for: none
done_when: brief: fn6-job-costing drafted
note: Phase 5 design §8.2, FN6 (Job costing and project profit; needs J6, TC3 and FN5: J6 and TC3 queued on their branches, FN5 briefed on feat/fn5-expense-approval, which creates job_cost_entries; read those run files there). Tier A. Revenue from linked sales vouchers without GST (phase5 §2). On the critical path (FN6 → RP1b).

lane: 292
role: brief
branch: feat/hr4-ca-export
run_file: docs/runs/phase5/hr4-ca-export.md
wait_for: none
done_when: brief: hr4-ca-export drafted
note: Phase 5 design, HR4 (The monthly export for the CA; needs HR2, HR3 and FN5, each briefed on feat/hr2-attendance-review, feat/hr3-incentives and feat/fn5-expense-approval: read those run files there). Tier A. The salary export inputs only (phase5 §2); the .xlsx sheet is HR4's (FN5's point 7).

lane: 293
role: brief
branch: feat/ag3-chief-of-staff
run_file: docs/runs/phase6/ag3-chief-of-staff.md
wait_for: none
done_when: brief: ag3-chief-of-staff drafted
note: Phase 6 design, AG3 (Chief of Staff; needs AU1, queued on feat/au1-autonomy, and RP1a, building on feat/rp1a-reports: read both run files there; RP1 was split, DECISIONS 01-12-2026). Tier A. The 08:00 IST briefing with no cost in its narrative (phase6 §2 question 4); agent:chief gets reports.read (RP1a's point 2). The live eval script and workflow lines stay with G6.

lane: 298
role: brief
branch: feat/g5-phase5-exit
run_file: docs/runs/phase5/g5-phase5-exit.md
wait_for: none
done_when: brief: g5-phase5-exit drafted
note: Phase 5 design §9.3, G5 (the Phase 5 exit pack's engineering items: the isolation sweep, runbooks, Sentry alerts as steps for the owner, measures in finance.md; the month reconciled with Tally and the outage test on real Tally are people's and the final phase's). Tier A. Built last, once every Phase 5 slice has merged. Fold in Phase 5's small open follow-ups from STATUS (TC2's cap counted before the signature check; TC4's snapshot parts if TC4 left it).

lane: 299
role: brief
branch: feat/g6-phase6-exit
run_file: docs/runs/phase6/g6-phase6-exit.md
wait_for: none
done_when: brief: g6-phase6-exit drafted
note: Phase 6 design, G6 (the Phase 6 exit pack's engineering items; at least 200 eval cases and the Executive's sign-off are people's). Tier A. Built last, once AU1, RP1a, RP1b, AG1, AG2, AG3 and VC1 have merged. It takes the live eval script lines and the agent-evals.yml entries that AG1, AG2 and AG3 left out (checks changes: the owner's checks-ok).

lane: 300
role: brief
branch: feat/rp1b-margins
run_file: docs/runs/phase6/rp1b-margins.md
wait_for: none
done_when: brief: rp1b-margins drafted
note: RP1b (DECISIONS 01-12-2026, D7): the margins, job-cost variance and incentive statements on the Executive home and in RP1a's library, after FN6 and HR3 (briefed on feat/fn6-job-costing and feat/hr3-incentives) and RP1a (building on feat/rp1a-reports): read those run files there. Tier A. Margins only with finance.cost.read; no agent reads them; FN6's readJobCostSummary is the query to call.

lane: 301
role: brief
branch: feat/g7-go-live
run_file: docs/runs/phase7/g7-go-live.md
wait_for: none
done_when: brief: g7-go-live drafted
note: Phase 7 design, G7 (the go-live pack, ROADMAP §9's exit gate; tier B): the engineering items only, everything the client's people, the CA, vendor accounts and the owner's production steps must do listed as numbered steps against exit-gate-actions and client-actions. Built last.

lane: 306
role: prep
branch: feat/j6-qc-costs
run_file: docs/runs/phase4/j6-qc-costs.md
wait_for: none
done_when: report: j6-qc-costs prepped
note: Its prep against main as it is when the lane starts (FN4 and H3, and whatever has merged since, came in after its prep after #339). Start it after lane 286 (one prep at a time). Drop its js-budget.json raises wherever the page passes without them. Carry every line of main's latest in each redefinition (the watch list in seats/lead-handover.md).

lane: 310
role: review
branch: feat/rp1a-reports
run_file: docs/runs/phase6/rp1a-reports.md
wait_for: none
done_when: review: rp1a-reports done
note: Tier A; built in the lead's session (early check read and accepted by the lead). Check above all: no cost, margin or rate field in any RP1a DTO, export or audit row; every figure equals its list for every role; reports.read granted exactly as reports.export, never to an agent; the export people-only and audited without amounts; the Download on /inventory/valuation still behind finance.cost.read; the home blocks under the viewer's own grants.

lane: 316
role: build
branch: feat/fn5-expense-approval
run_file: docs/runs/phase5/fn5-expense-approval.md
wait_for: none
done_when: report: fn5-expense-approval early check
note: Tier A; stop at the early check. F4 has merged (#349): take origin/main into the branch by a merge commit first (never a rebase), then build on F4's code as merged. The brief is final (the lead read it). On the critical path (FN5 → FN6 → RP1b).

lane: 318
role: build
branch: feat/fn5-expense-approval
run_file: docs/runs/phase5/fn5-expense-approval.md
wait_for: none
done_when: report: fn5-expense-approval done
note: continue. The lead read the early check (01-12 22:00 UTC): accepted, decisions 1 to 12 included. Go on to the screens (Finance › Expense claims, the claim page, Reimbursements, F4's My expenses addition), the journeys, the measures and the documents of the brief; then report: fn5-expense-approval done.

lane: 321
role: fix
branch: feat/fn5-expense-approval
run_file: docs/runs/phase5/fn5-expense-approval.md
wait_for: none
done_when: report: fn5-expense-approval fixes
note: The one fix round, all five findings. Finding 1 (high), the lead's fix: the own-claim rule applies to the decision steps (manager, Accounts, reject) and never to reimburse: a claim reaches a run only after two other people approved it, and a run pays the whole month. Take the own-claim check off the guard's reimburse branch (keep its other rules: reimbursed only with a run's id, only from approved, the run's month ended after the approval), keep the machine as it is, and add the regression test from the review (a run that holds the payer's own approved claim pays it, on both the command and the definer as app_user). Finding 2: bound each decision stamp (not before submitted_at, not after the database clock plus a small allowance, and the run's month rule as now), with tests. Findings 3, 4, 5 as the review says. Rerun the security suite, the domain and web unit tests, typecheck, eslint, format:check, the journeys you can run; write the fix-round entry; commit "report: fn5-expense-approval fixes".

lane: 323
role: ahead
branch: prep/fn5-expense-approval
run_file: docs/runs/phase5/fn5-expense-approval.md
wait_for: none
done_when: report: fn5-expense-approval ahead-prepped
note: FN5 merges after AU1 (#351), TC3 and J9. Take origin/main (7e0c3bd8), then origin/prep/j9-visit-booking at 411ceee36 (use exactly that commit: it holds AU1's head, TC3's prepped head and J9's), then renumber FN5's migrations (its 0320, 0321, 0322 and the fix round's 0323) after J9's 0331; renumber-migrations.mjs may leave the first renumbering's files behind, so delete any stale 03xx_fn5_* file by hand and check the journal. Carry every line of the latest version in each of FN5's redefinitions: app.expense_claims_guard() is FN5's own (F4's 0318 then FN5's), and check app.platform_only_permissions(), the notice checks and app.file_purpose_grant() if FN5 touches them (AU1's 0321 and 0322, F4's 0318). Drop FN5's js-budget.json raises wherever the page passes without them. Then every integrate.sh part, the journeys and baselines, the entry with the final tree, and "report: fn5-expense-approval ahead-prepped".

lane: 327
role: ahead
branch: prep/j6-qc-costs
run_file: docs/runs/phase4/j6-qc-costs.md
wait_for: none
done_when: report: j6-qc-costs ahead-prepped
note: J6 merges after AU1 (#351), TC3, J9 and FN5. Continue from prep/j6-qc-costs (= feat/j6-qc-costs, prepped on c17dedb5 with D2): take origin/main (7e0c3bd8), then origin/prep/fn5-expense-approval at b7d51e411 (use exactly that commit: it holds AU1, TC3, J9 and FN5), then renumber J6's migrations after FN5's 0335; delete any stale 03xx_j6_* file the renumbering leaves and check the journal. Carry every line of the latest version in each of J6's redefinitions: app.file_purpose_grant() and files_purpose_check (F4's 0318 and D2's 0314), app.platform_only_permissions() (AU1's 0321, and TC3's or J9's if they redefine it later), the notice checks (AU1's 0322), and FN5's job_cost_entries if J6 writes project_cost_lines that FN5's or FN6's rules name. Drop J6's js-budget.json raises wherever the page passes without them. Then every integrate.sh part, the journeys and baselines, the entry with the final tree, and "report: j6-qc-costs ahead-prepped".

lane: 328
role: ahead
branch: prep/j4-subsidy
run_file: docs/runs/phase4/j4-subsidy.md
wait_for: none
done_when: report: j4-subsidy ahead-prepped
note: J4 merges after TC3, J9, FN5 and J6. Continue from prep/j4-subsidy (= feat/j4-subsidy, prepped on c17dedb5 with D2): take origin/main as it is, then origin/prep/j6-qc-costs at 318062c43 (use exactly that commit: it holds AU1, TC3, J9, FN5 and J6), then renumber J4's migrations after J6's 0338; delete any stale 03xx_j4_* file the renumbering leaves and check the journal. Carry every line of the latest version in each of J4's redefinitions (app.platform_only_permissions(), app.file_purpose_grant() and files_purpose_check, the notice checks, app.next_document_no() and document_sequences_doc_type_check, the WhatsApp milestone functions if J4 touches them: J9's 0331 is their latest). Drop J4's js-budget.json raises wherever the page passes without them. Then every integrate.sh part, the journeys and baselines, the entry with the final tree, and "report: j4-subsidy ahead-prepped".

lane: 333
role: build
branch: feat/fn6-job-costing
run_file: docs/runs/phase5/fn6-job-costing.md
wait_for: none
done_when: report: fn6-job-costing early check
note: Tier A; stop at the early check. The brief is final (the lead read it; point 14 settled). Take origin/main into the branch by a merge commit first: J6 (#356), TC3 (#353), FN5 (#355, job_cost_entries) and D2 are all on main. R2 is not: its returns row is added by whichever of R2 and FN6 merges second, as the brief says. On the critical path (FN6 → RP1b).

lane: 334
role: ahead
branch: prep/j7-whatsapp-documents
run_file: docs/runs/phase4/j7-whatsapp-documents.md
wait_for: none
done_when: report: j7-whatsapp-documents ahead-prepped
note: J7 merges right after J4 (#357, head ee4ac67c5; use exactly that commit, which holds main ffba9af06). J7 was prepped on c17dedb5 (D2): take origin/feat/j4-subsidy at ee4ac67c5, then renumber J7's migrations after J4's 0340; delete any stale 03xx_j7_* file and check the journal. Carry every line of the latest version in each of J7's redefinitions: app.platform_only_permissions() (J9's 0328 is the latest: TC3's list plus projects.reminders.process; J7 adds documents.classify), app.file_purpose_grant() and files_purpose_check (J6's 0337), the notice checks (AU1's 0322), the WhatsApp milestone functions if J7 touches them (J9's 0331). Drop J7's js-budget.json raises wherever the page passes without them. Then every integrate.sh part, the journeys and baselines, the entry with the final tree, and "report: j7-whatsapp-documents ahead-prepped".

lane: 340
role: build
branch: feat/f3-field-jobs
run_file: docs/runs/phase4/f3-field-jobs.md
wait_for: chore(field): expo-file-system 58.0.15 (the owner's yes, 01-12-2026)
done_when: report: f3-field-jobs early check
note: Tier B; stop at the early check. The brief is final (the lead read it). Take origin/main into the branch by a merge commit first (never a rebase): F4, J6 and D2 are on main. The lead adds expo-file-system to apps/field on this branch as its own commit (chore(field): expo-file-system); do not install anything: wait_for is that commit. Device builds cannot run in a seat: the brief's point 13 says what CI and the owner's phone check cover.

lane: 342
role: build
branch: feat/fn6-job-costing
run_file: docs/runs/phase5/fn6-job-costing.md
wait_for: none
done_when: report: fn6-job-costing done
note: continue. The lead read the early check (02-12): accepted, decisions 1 to 9 included. Go on to /finance/job-costs, the job sheet, the Costs tab's summary, their actions through executeQuery(), en.json, the menu entry, the journeys and their seed, js-budget, and the documents of the brief; then report: fn6-job-costing done.

lane: 358
role: review
branch: feat/f5-uploads-push
run_file: docs/runs/phase4/f5-uploads-push.md
wait_for: none
done_when: review: f5-uploads-push done
note: Tier B; built in the lead's VM in one lane (no early check), report at 7dbe89fba. Check above all: a push token is never readable by app_user or app_reader, is cleared on every sign-out and revoke (the trigger), and a gone token is forgotten without audit noise; the five definers check the notify sender first and are executable by app_user only; only the four field kinds reach a phone, under the same switches and quiet hours; the FCM adapter logs nothing secret and is off without all three FCM_*; the PUT carries only the presign's signed headers (never the bearer); the uploader's resume (kill, expired URL, 403, lost complete) and the 12-hour rule with began_at (deviation 2) cannot loop or lose a photo; the store's version 4 migration keeps waiting work; production refuses to start without both MOBILE_JWT_* (point 10); both notice checks keep main's latest kinds. turbo.json untouched by design (deviation 1). Seat 3's reading is old: one agent only.

lane: 366
role: ahead
branch: early/tc4-connector-updates
run_file: docs/runs/phase5/tc4-connector-updates.md
wait_for: none
done_when: report: tc4-connector-updates clash-checked
note: Clash check on the chain tip (not the final prep). Take main in, then origin/prep/rp1b-margins (HP1, J11, #378, AG2 and RP1b: the furthest head prepped in the chain) by a second merge commit, with the merge helpers; renumber the migrations after that branch's last one (0383_ag2_orchestrator_rls). Check every redefinition against the tip's latest bodies: the notice type checks (AG2 0382, 27 kinds), files_purpose_check (HP1 0375 plus J11's handover_kit_pdf in 0377), app.file_purpose_grant() (HP1 0376 plus J11 0378), app.platform_only_permissions() (DP1 0367), agent_note_reversal (AU1 0321 plus AG1's case); keep every line of each. Run integrate.sh parts 1 to 4. Skip the journeys and the Linux baselines: the final re-take after F5 and DP1b remakes them. Fix only what the merge broke. A page over its js-budget: stop and report the measures (the lead raises budgets; never edit js-budget.json). Write the Integration prep entry naming both merge commits, the new migration numbers, each redefinition checked and its result, each part's verdict and suite counts, and the final tree. Commit "report: tc4-connector-updates clash-checked" and push to early/tc4-connector-updates only; never push to feat/tc4-connector-updates. Usage reading is stale: at most 2 agents on this seat, one prep at a time.

lane: 369
role: ahead
branch: early/hr4-ca-export
run_file: docs/runs/phase5/hr4-ca-export.md
wait_for: none
done_when: report: hr4-ca-export clash-checked
note: Clash check on the chain tip (not the final prep). Take main in, then origin/prep/rp1b-margins (HP1, J11, #378, AG2 and RP1b: the furthest head prepped in the chain) by a second merge commit, with the merge helpers; renumber the migrations after that branch's last one (0383_ag2_orchestrator_rls). Check every redefinition against the tip's latest bodies: the notice type checks (AG2 0382, 27 kinds), files_purpose_check (HP1 0375 plus J11's handover_kit_pdf in 0377), app.file_purpose_grant() (HP1 0376 plus J11 0378), app.platform_only_permissions() (DP1 0367), agent_note_reversal (AU1 0321 plus AG1's case); keep every line of each. Run integrate.sh parts 1 to 4. Skip the journeys and the Linux baselines: the final re-take after F5 and DP1b remakes them. Fix only what the merge broke. A page over its js-budget: stop and report the measures (the lead raises budgets; never edit js-budget.json). Write the Integration prep entry naming both merge commits, the new migration numbers, each redefinition checked and its result, each part's verdict and suite counts, and the final tree. Commit "report: hr4-ca-export clash-checked" and push to early/hr4-ca-export only; never push to feat/hr4-ca-export. Usage reading is stale: at most 2 agents on this seat, one prep at a time.

lane: 375
role: ahead
branch: prep/h4-inventory-home
run_file: docs/runs/phase3/h4-inventory-home.md
wait_for: none
done_when: report: h4-inventory-home ahead-prepped
note: Ahead-prep of H4 on AG3's prep head (the chain: everything through F5 and #383 merged → DP1b #384 (waiting for the owner's checks-ok) → AG3 (prep/ag3-chief-of-staff, seat 1, its pictures being made) → H4). prep/h4-inventory-home starts at your seat's clash check (early/h4-inventory-home 02829c874), so its fixes stand; never push to feat/. Take main in, then origin/prep/ag3-chief-of-staff (which holds DP1b and AG3; AG3's migrations end at 0388) by a second merge commit, with the merge helpers. Renumber H4's migrations after 0388, journal times after the tip's. Check every redefinition against the latest body on that head (the notice type checks, files_purpose_check, app.file_purpose_grant(), app.platform_only_permissions(), app.role_may_hold(), and any function DP1b's 0386 or AG3's 0387/0388 redefine that H4 touches); DP1b's privacy coverage register must classify every table H4 adds (say how). Run integrate.sh parts 1 to 4. A page over its js-budget: stop and report the measures (the lead raises it; never edit js-budget.json). Before the journeys, fetch prep/ag3-chief-of-staff again: if seat 1 has pushed more (its pictures and its report), take it in by a third merge commit, then run the journeys and the Linux baselines for all three projects on fresh databases (update, then verify on another fresh database). Write the Integration entry naming every merge commit, the migration numbers, each redefinition checked, the pictures changed and the final tree. Commit "report: h4-inventory-home ahead-prepped" and push to prep/h4-inventory-home only. Usage reading is stale: at most 1 agent on this seat.

lane: 376
role: ahead
branch: prep/h4-inventory-home
run_file: docs/runs/phase3/h4-inventory-home.md
wait_for: chore(budget): h4-inventory-home's five pages on AG3's head
done_when: report: h4-inventory-home ahead-prepped
note: Continue lane 375's ahead-prep from where it blocked. The lead raised the five budgets on the branch (/catalogue/kits 243, /procurement/orders/[id]/receive 221, /calling 214, /inbox 208, /home 198, each with its measure). The audit failure is main's, not H4's: the lead's fix is PR #385 (branch fix/glob-advisory, 231ca4cb6, one entry in pnpm-workspace.yaml's ignore list). Take origin/fix/glob-advisory in by a merge commit (if #385 has merged by then, take main in instead), then fetch prep/ag3-chief-of-staff: if seat 1 has pushed more (its pictures and its report), take it in too. Run part 4 again, then the journeys and the Linux baselines for all three projects on fresh databases (update, then verify on another fresh database). Write the Integration entry naming every merge commit, the pictures changed and the final tree. Commit "report: h4-inventory-home ahead-prepped" and push to prep/h4-inventory-home only. Usage reading is stale: at most 1 agent on this seat.

lane: 379
role: ahead
branch: prep/hr4-ca-export
run_file: docs/runs/phase5/hr4-ca-export.md
wait_for: none
done_when: report: hr4-ca-export ahead-prepped
note: Ahead-prep of HR4 on R2's prep head (the chain: #385 glob → DP1b #384 → AG3 #386 → H4 #387 → R2 (prep/r2-returns-surplus, seat 1, still running: its dispatch pages' budget is being looked into, and a lazy-import fix may change its code) → HR4). prep/hr4-ca-export starts at your clash check (early/hr4-ca-export), so its fixes stand (files_purpose_check and app.file_purpose_grant() with every later purpose, the help file); never push to feat/. Take main in, then origin/fix/glob-advisory (take main alone if #385 has merged), then origin/prep/r2-returns-surplus (which holds DP1b, AG3, H4 and R2; R2's migrations end at 0391) by merge commits, with the merge helpers. Renumber HR4's migrations after R2's last, journal times after the tip's. Check every redefinition against the latest body on that head: files_purpose_check (J11's 0377) and app.file_purpose_grant() (J11's 0378), with HR4's salary_sheet added and every other purpose kept, the notice type checks (AG3's 0387: 32 kinds) if HR4 touches them, app.role_may_hold() (AG3's 0388), app.platform_only_permissions() (DP1 0367), and any function DP1b's 0386 redefines that HR4 touches; DP1b's privacy register must classify every table and file purpose HR4 adds (say how: a salary sheet holds staff pay). Run integrate.sh parts 1 to 4. A page over its js-budget: stop and report the measures (the lead raises it). Before the journeys, fetch prep/r2-returns-surplus again: if seat 1 has pushed more, take it in by another merge commit, and if that changed any code (not only pictures and its run file), run parts 1 to 4 again; then the journeys and the Linux baselines for all three projects on fresh databases (update, then verify on another fresh database). Write the Integration entry naming every merge commit, the migration numbers, each redefinition checked, the pictures changed and the final tree. Commit "report: hr4-ca-export ahead-prepped" and push to prep/hr4-ca-export only. Usage reading is stale: at most 1 agent on this seat.

lane: 381
role: ahead
branch: prep/hr4-ca-export
run_file: docs/runs/phase5/hr4-ca-export.md
wait_for: chore(budget): hr4-ca-export's 15 shell pages and R2's delivered sheet on R2's head
done_when: report: hr4-ca-export ahead-prepped
note: Continue lane 379. The lead raised your 16 pages to their measures on prep/hr4-ca-export (0dad29648): the 15 shell pages by 1 kB each, and /inventory/dispatch/[id] to 225 (R2's page, 224.7 on R2's head). Pull it, run part 4 again, then fetch prep/r2-returns-surplus and take seat 1's later pushes in by a merge commit (seat 1 is on its baselines; if it raised /inventory/dispatch/[id] too, keep its entry, or the higher of the two figures, in a clean merge). If that merge changed any code or budget (not only pictures and the run file), run parts 1 to 4 again. Then the journeys and the Linux baselines for all three projects on fresh databases (update, then verify on another fresh database), the Integration entry (merge commits, migration numbers, each redefinition checked, pictures changed, final tree), "report: hr4-ca-export ahead-prepped", pushed to prep/hr4-ca-export only. Another page over its budget: stop and report the measures. At most 1 agent on this seat.

lane: 382
role: ahead
branch: prep/hr4-ca-export
run_file: docs/runs/phase5/hr4-ca-export.md
wait_for: chore(budget): the leads list's document on HR4's prep head
done_when: report: hr4-ca-export ahead-prepped
note: Continue lane 381. The lead raised documents./leads to 54 kB (3c126cef0; measured 53.9 on your desktop-light run). Pull it (a budget-only change: parts 1 to 4 need not run again), then the journeys and the Linux baselines for all three projects on fresh databases, as lane 381 says. If the phone or desktop-dark run measures /leads above 54, stop and report the measure. Then the Integration entry and "report: hr4-ca-export ahead-prepped". At most 1 agent on this seat.

lane: 383
role: ahead
branch: prep/hr4-ca-export
run_file: docs/runs/phase5/hr4-ca-export.md
wait_for: report: hr4-ca-export ahead-prepped
done_when: report: hr4-ca-export ahead-prepped on R2's final head
note: After lane 382 reports, and once prep/r2-returns-surplus has "report: r2-returns-surplus ahead-prepped" (seat 1, lane 383), take R2's final head in by a merge commit. R2's later commits are a budget change (1a0cd4b3f: /inventory/dispatch/[id] 225, documents./leads 54, the picking page back to main's 215) and its run file only. js-budget.json will conflict on /inventory/dispatch/[id] and documents./leads, where you and R2 raised the same entries. Resolve each to R2's reason with your raise's sentence after it, at the higher figure: dispatch 225 (your 224.7 is under it: say "with HR4's menu entry, 224.7 kB on R2's head, under the same 225"), /leads 54 (your 53.9 under the same 54). Check the JSON parses and Prettier passes. Then run part 4 again, plus leads.spec.ts on each project on a fresh database (no pictures change: the merge is budget and documents only; if any picture or code changed, run the full journeys again). Add to the Integration entry, the final tree, then "report: hr4-ca-export ahead-prepped on R2's final head", pushed to prep/hr4-ca-export only. At most 1 agent on this seat.

lane: 387
role: review
branch: fix/inbox-identity-mask
run_file: docs/runs/phase3/inbox-identity-mask.md
wait_for: report: inbox-identity-mask done
done_when: review: inbox-identity-mask done
note: Tier A review of seat 2's build (another seat's work). Read the brief and the report, then the diff from origin/main (the pnpm-workspace.yaml lines are #385's glob entry, merged in). Check hardest: (1) nothing a worker reads is masked: wa_id, from, message ids, phone and email answers, timestamps and amounts, and a 12-digit Indian mobile (91 followed by ten digits) that passes the Verhoeff check is never touched outside a typed-text path; (2) every free-text path the workers read is covered (read the WhatsApp worker and the two lead importers yourself, not only the report's list), including message types the worker ignores; (3) the signature check, the sha256 and the event id still read the raw delivery; (4) Process again and the importers work on the masked payload; (5) no log line, Sentry event or audit row carries payload text; (6) Exotel and LiveKit really carry no typed text. Run pnpm test:security and the web unit tests on your own Postgres, through heavy.sh. Write the findings table into the Review section and commit "review: inbox-identity-mask done". At most 1 agent on this seat.

lane: 389
role: review
branch: fix/inbox-identity-mask
run_file: docs/runs/phase3/inbox-identity-mask.md
wait_for: report: inbox-identity-mask fixes
done_when: review: inbox-identity-mask re-checked
note: Re-check of seat 2's fix round on your four findings (the diff since your review commit). Check hardest finding 1: the stored checksum and WhatsApp's fallback event id are sha256 of the stored (masked) payload text, one serialisation for both; a repeat delivery with a typed number finds its row; your oracle script, run against the new rows, finds no candidate; nothing else stored or logged is derived from the raw bytes. Then 2 to 4 as the lead decided (echo and history paths; nested Flow answers; a "+" number in a lead-form answer kept, a bare 12-digit run masked). Run pnpm test:security and the web unit tests through heavy.sh on a fresh database. Add a "Re-check" heading under Review with each finding's state and evidence, and commit "review: inbox-identity-mask re-checked". At most 1 agent on this seat.

lane: 392
role: build
branch: feat/g3-phase3-exit
run_file: docs/runs/phase3/g3-phase3-exit.md
wait_for: none
done_when: report: g3-phase3-exit done
note: Tier A. Every Phase 3 slice has merged (D2, H4 #387, R2 #388 at 648b965f9), so the build lane is open. First take origin/main into the branch by a merge commit (never a rebase). Read the Phase 3 run files on main (D2, H4, R2) and build on the merged names; say in the report wherever a name differs from the brief. Every "lead to confirm" stands as confirmed on 01-12 (the run file's header), each with its first option. G4 merges before G3 (it is building on seat 2, lane 391): shape G3's sweep helpers like G4's where both touch them, take the INCIDENTS and exit-gate-actions section numbers after G4's, and say in the report which files both slices may touch. procurement.spec.ts:33's axe flake is fixed on main (#378): not G3's. Number migrations after main's last (HR4 and TC4 are landing: use 0410+, the lead renumbers). No live vendor or hosted call in a test. A page over its js-budget: report the measures. Journeys you write or touch: run them on a fresh database; no Linux baselines (the lead's prep). Early check after the stock audit sweep. Push after every commit. At most 1 agent on this seat; the review will be on another seat.

lane: 395
role: review
branch: feat/g4-phase4-exit
run_file: docs/runs/phase4/g4-phase4-exit.md
wait_for: report: g4-phase4-exit done
done_when: review: g4-phase4-exit done
note: Tier A review of G4 (built by seat 4 then seat 2). Follow the run file's Review checklist and .claude/agents/slice-reviewer.md: the isolation sweep's completeness (every Phase 4 table, definer, route, event and file purpose; the guard fails on a new one), the field app's sync and push paths, the measures' evidence (each figure from a run on the branch), the runbooks naming only what exists on main, the exit-gate items claiming no test that is not on main, and lane 380's answers (point 2's fallback; G4 merges before G3, so its sweep helpers are shaped for G3 and G5). Run pnpm test:security and the unit tests of the touched packages through heavy.sh on a fresh database of your slot. Write ranked findings under Review, commit "review: g4-phase4-exit done". Change no code. Your second agent beside G3's build.

lane: 398
role: build
branch: feat/g3-phase3-exit
run_file: docs/runs/phase3/g3-phase3-exit.md
wait_for: none
done_when: report: g3-phase3-exit done
note: continue. The lead read the early check: the registry, both sweeps, the alerts and the follow-ups stand, and every decision you took is accepted (queries read on app_user with reader-parity as the proof; the sentinel rule; the platform commands counted as covered; the ledger check inside the jobs check's share unless point 5's measure at 2 million movements misses 4.5 s, in which case report it and keep the code as is; the day kept only after a finished check). The voice-session shape in the shared sweepPrincipals is fixed in G4's fix round (voice sessions built as voiceSessionPrincipal builds them, without the cost grants): keep your local mapping until G4 merges, then take G4's fixed sweep.ts at the lead's integration, identical, and drop the mapping if it becomes redundant. jobs-check.ts: G4 merges first; at integration the lead keeps the order Phase 2, Phase 3 (G3), Phase 4 (G4), with G4's fault test still last. Drop the hub pairing follow-up (closed by #326). The orchestrator-scan hand-on failure on an aged database is noted; the lead's prep runs on a fresh one. Go on to the routes and exports test, the rehearsal script and stock-audit.md, INCIDENTS, the measures in stock.md with the spike, exit-gate-actions §8 and §9, DEPLOY §1 step 8 and the documents, then the final checks and report done. Number INCIDENTS and exit-gate sections after main's last (G4's come first; the lead renumbers). Push after every commit. At most 2 agents on this seat (lane 395, G4's review, is the other).

lane: 400
role: review
branch: feat/g4-phase4-exit
run_file: docs/runs/phase4/g4-phase4-exit.md
wait_for: report: g4-phase4-exit fixes
done_when: review: g4-phase4-exit re-checked
note: Re-check of seat 2's fix round on your review (the diff since your review commit). Hardest on finding 1 (the alert counts only visits the run should have messaged and did not; each set-aside case tested), then 2, 3 and 10 (voice sessions without cost grants in sweepPrincipals) and 6. Run pnpm test:security through heavy.sh on a fresh database of your slot. Add a "Re-check" heading under Review with each finding's state and evidence; commit "review: g4-phase4-exit re-checked". Change no code.

lane: 403
role: fix
branch: feat/g3-phase3-exit
run_file: docs/runs/phase3/g3-phase3-exit.md
wait_for: none
done_when: report: g3-phase3-exit fixes
note: Fix round on seat 1's review (review: g3-phase3-exit done; no high finding). Your second agent beside lane 400 (G4's re-check). Fix: (1) runPhase3Alerts raises the count alerts first and reads the ledger check on its own: raise what the counts call for, then report the ledger failure as job.problem without keeping the day, so it repeats; a test where the ledger read rejects and the three count alerts still fire; one line in INCIDENTS §24. (2) the lead's decision: stock-audit.md steps 5 and 6 and exit-gate-actions §9's last row describe steps that exist on main: the Inventory Manager runs and posts the count; an Executive checks each difference's value on H3's review and approves; Accounts reads the posted count movements' values afterwards only where a screen on main lets Accounts do so (check the valuation report and name its label; if none does, leave Accounts out). The form's sign-off rows follow the same roles. Record under the report's follow-ups "H3: open the review's values to Accounts" for the owner. (4) the notice scan: run the notify step for the flows' events (or the scan and watch on synthetic rows) and assert some Phase 3 notices were scanned. (5) the query sweep counts answers per query and fails on a query no principal answered or that answered only empty (give the three random-input queries real inputs). (6) SECURITY line 504 as the review words it. (7) phase3-alerts.ts:19 points to DEPLOY §1 step 8. Leave finding 3 (G4's sweep.ts) and the renumbering to the lead's integration; do not take main in. Run the touched packages' unit tests, the web and domain security suites on a fresh database of your slot, typecheck and eslint on the folders touched, all through heavy.sh. Push after every commit. Report "report: g3-phase3-exit fixes".

lane: 405
role: fix
branch: feat/g5-phase5-exit
run_file: docs/runs/phase5/g5-phase5-exit.md
wait_for: none
done_when: report: g5-phase5-exit fixes
note: Fix round on seat 2's review (review: g5-phase5-exit done, ebc6fa072; no high finding, no re-check: the lead checks M1 at prep). Fix: M1 (app.tally_company_synced() in G5's redefinition in 0400 counts a company read again as synced: `c.last_alter_id > 0 or c.generation > 0`; add the case to tally-read-again.test.ts: after read_again and before any batch, synced is true and the dealer's outstanding is still Tally's); L1 (DATABASE §4.1 and SECURITY's platform.jobs.check row, one line each, as the review words it); L2 (PRD HR-02/HR-03 row: HR1, HR3 with their suites, then the sweep); L3 (finance.reminders.failing through raiseOnce() with period runDate and the company code as subject, and a test that two hand-overs raise it once); L5 (snap() of a linked company's row and of the dialog in every project, not desktop-light only, and assert the reason's field error; the baselines are the lead's at prep, so do not make any); L6 (take origin/main's apps/web/messages/en.json as of the merge base 54c60af15 and add G5's 12 added keys and the 1 rewording back in one block, so the diff against main is only G5's keys; check with a flattened compare). Leave L4 as a follow-up (record it under the report's follow-ups; it is the same shared-prober point as G4's finding 6). Do not take main in and do not renumber (the lead's integration: G5 merges last, after G4, G3 and G6). Run the touched packages' unit tests, the db and domain security suites on a FRESH database of your slot (fresh-db.sh is yours on a seat), typecheck and eslint on the folders touched, copy-lint, all through heavy.sh. Push after every commit. Report "report: g5-phase5-exit fixes".
