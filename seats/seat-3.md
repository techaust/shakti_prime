seat: 3
max_agents: 1
updated: 03-12-2026 19:50 UTC
note: protocol v2.1 (seats/readme.md: the brief and ahead roles are new); the push of 01-12 to 07-12-2026. Start lanes in the order listed. Usage reading 03-12-2026 09:00 UTC: 32 of its weekly bar, above its line of 29 (reset Tue 08-12 16:00): 1 agent until it is back under; an agent running now finishes its lane. Overnight 03-12 (the 09:00 reading is over 5 hours old, D6): at most 2 agents (seat 3: 1, above its line); a running agent finishes its lane.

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

lane: 351
role: fix
branch: feat/fn6-job-costing
run_file: docs/runs/phase5/fn6-job-costing.md
wait_for: none
done_when: report: fn6-job-costing fixes
note: the review of 02-12 (060b219ee) found no high. Fix findings 1 to 4 of its table: 1, the backfill test runs the write path (each of the four kinds and a budget made with the FN6 trigger off, then app.job_costs_backfill() compared with sourcesOf()); 2, snap() for the job list (period line and dates masked), the totals by engineer and the Costs tab's summary (no baselines: the lead's prep makes them); 3, the engineer sentence as the review words it, in en.json, the journey and the Built note; 4, the sheet's roll-up from the same costsLateral sums as the list, the row limit kept only for the rows shown with a line saying when they are cut. Findings 5 (the round-off ledger, FIN-1 at the Tally visit) and 6 (replacement serials, a follow-up) stay as they are; mark them "follow-up" in the Status column. Do not merge main (the lead does at the prep). Then report: fn6-job-costing fixes. The lead reads the fix diff; no re-check.

lane: 358
role: build
branch: feat/f3-field-jobs
run_file: docs/runs/phase4/f3-field-jobs.md
wait_for: none
done_when: report: f3-field-jobs done
note: continue. The lead read the early check (02-12): accepted, decisions 1 to 13 included; on 10 the brief's visit window stands; on 13 keep 0343 as its own migration for now (the lead folds or renumbers at the prep). Go on to the screens lane the report lists (the web's Survey tab, the signature line, the place-and-time lines, the arrival recorder; the app's store version 3, screens, PNG encoder, copy-to-documents with expo-file-system (already in the lockfile, 52a1504a7), the photo id substitution, describe.ts and conflicts.refused.*), the jest tests and FLD-01's offline day, the journeys, js-budget and the documents. Then report: f3-field-jobs done.

lane: 359
role: prep
branch: feat/fn6-job-costing
run_file: docs/runs/phase5/fn6-job-costing.md
wait_for: none
done_when: report: fn6-job-costing prepped
note: FN6's first prep against main (the lead accepted its fix round 62b500a18; no re-check). Take origin/main by a merge commit (slice-integration §5): FN6's migrations move after main's last (0344 once J7 #359 merges, else 0340) with renumber-migrations.mjs and journal times after main's; check every function, check and key FN6 redefines against main's latest (none expected: the review found no D2, R3, J6, TC3, FN5 definer, app.stock_move() or platform_only_permissions() redefined; confirm on the merged tree, and that FN5's checks keep every value); then every integrate.sh part, the journeys (job-costs.spec.ts and qc-costs.spec.ts included) and the Linux baselines, each project on a fresh database, update then verify. js-budget.json raises only with the measure in the reason. Report: fn6-job-costing prepped.

lane: 362
role: prep
branch: feat/fn6-job-costing
run_file: docs/runs/phase5/fn6-job-costing.md
wait_for: none
done_when: report: fn6-job-costing prepped
note: continue FN6's prep (lane 359 reported blocked, a05fa01aa). The lead's decision: targets.spec.ts stays as it is (it guards the home against any margin text); FN6's menu description nav.financeJobCosts becomes "What each job cost against its budget, and what it earned." (no "margin" or "profit"), with any test or journey that quotes it. Then take origin/main 30060024c (J7 #359) in by a merge commit: FN6's migrations move to 0345 and 0346 with journal times after J7's 0344; recheck the redefinitions against J7's 0341–0344 (J7 redefines app.platform_only_permissions() and whatsapp_templates_purpose_check, neither FN6's), rerun every integrate.sh part, then the journeys and the Linux baselines, each project on a fresh database, update then verify. Report: fn6-job-costing prepped.

lane: 369
role: prep
branch: feat/fn6-job-costing
run_file: docs/runs/phase5/fn6-job-costing.md
wait_for: none
done_when: report: fn6-job-costing prepped
note: continue FN6's prep (lane 362 blocked on phone: the sheet's last two cards swap). The lead's decision: the order is the product's, not only the seed's: getJobCostSheet (and any list of entries FN6 shows: the sheet, the Costs tab's lines, the export if any) orders by e.incurred_on, e.created_at, the entry's type, e.amount, then e.id, so rows that could still swap look the same; a domain test with three entries in one transaction asserting the order. Leave the seed as it is (it is the case to cover). If main has moved past 30060024c (RP1a #361 merged at e8073244f; the menu slice #352 may merge), take it in first. Rerun the parts the change touches (typecheck, unit, the domain job-costs tests), then remake the sheet's pictures and verify all three projects, each on a fresh database (desktop-light and dark again too, since the same rows sit in their tables). Report: fn6-job-costing prepped.

lane: 371
role: fix
branch: feat/f3-field-jobs
run_file: docs/runs/phase4/f3-field-jobs.md
wait_for: none
done_when: report: f3-field-jobs fixes
note: F3's fix round from seat 2's review (6f6cb034e). Fix all six. Finding 1 (high), the lead's decision: take F4's rule (a file whose upload completed and was not refused: status not in ('pending', 'rejected'), as 0318's assertOwnUpload()) in survey-photos.ts, handover-sign.ts, the two insert policies (survey_photos_insert, project_signatures_insert) and app.dispatch_arrive(); J6's projects.qc.submit (qc-inspections.ts:61) takes the same one-line change, so the rule is one everywhere; app.documents_missing()'s site_photos clause skips a photo whose file was later refused (redefine it from main's latest body, every line kept, plus the clause); the fake office refuses exactly what the real office refuses (no scanning shortcut beyond the rule) and the offline day still passes; a web-suite case sends each command for a file left scanning after presignUpload() and complete. Findings 2 (a survey's submit waits for its photos' adds: the engine holds a record's dependants, keyed so the submit waits), 3 (J6's conflict refusals of projects.qc.submit answered as the collection's rule expects, so the phone shows them, not a silent drop), 4 (the phone's own project_signatures rows removed once sent), 5 (the audit row writes the whole set of people before and after), 6 (a journey seeds an arrival with a capture so the line has its axe check and picture). Do not merge main. Run the touched suites, the field app's jest suites and the security suite through heavy.sh, then report: f3-field-jobs fixes. A re-check on another seat follows (high finding).

lane: 376
role: prep
branch: feat/f3-field-jobs
run_file: docs/runs/phase4/f3-field-jobs.md
wait_for: none
done_when: report: f3-field-jobs prepped
note: F3's first prep against main (re-checked on seat 2, f838b363c: nothing blocks). The lead's decision: fold 0343 and 0344 into 0342 as the re-check recommends (none has reached a hosted database): 0342 takes the guards, the two policies, the arrival definer, the J3 clause and app.slot_assign_people() in their final form, without the drop; the journal and snapshots regenerated, db:generate reports no changes. Take origin/main (1ae04fd5a or later) by a merge commit (slice-integration §5); F3's migrations move after main's last (0344) with renumber-migrations.mjs, journal times after main's. Check every function, check, policy and key F3 redefines against main's latest: app.documents_missing() (J3's, or J7's or J4's if later: every line kept plus the refused-photo clause), J6's projects.qc.submit rule, D2's dispatch definers, app.platform_only_permissions() if touched (J7's 0342 is the latest). Then every integrate.sh part, the field app's jest suites, the journeys (dispatch.spec.ts and the stock journeys with the three new deliveries in company 1) and the Linux baselines, each project on a fresh database, update then verify. js-budget.json raises only with the measure in the reason. Report: f3-field-jobs prepped.

lane: 380
role: ahead
branch: prep/ag1-sizing-agent
run_file: docs/runs/phase6/ag1-sizing-agent.md
wait_for: none
done_when: report: ag1-sizing-agent ahead-prepped on VC1
note: ahead-prep on VC1's head (D4): VC1 changes no checks file and merges tonight; this slice changes no checks file either, so it can merge without the owner's label right after. Make the scratch branch prep/ag1-sizing-agent from feat/ag1-sizing-agent, push it, and take in by merge commits origin/main (19776343d or later: HR2 #364, #363) and then VC1's head origin/feat/vc1-voice-command (0f99737d0 or later; VC1's migrations are 0349–0352). Renumber this slice's migrations after VC1's 0352 with renumber-migrations.mjs against VC1's head, journal times after VC1's last; db:generate no changes; DATABASE's numbers corrected. Redefinitions: AG1's 0337-style redefinition of AU1's app.agent_note_reversal(): diff against main's latest body (AU1's 0321) and keep every line; AGENT_MATRIX and the refusal sweep keep main's and VC1's entries (VC1 adds voice.command.propose to the voice session's list). Also app.platform_only_permissions() if touched (J7's 0342 is the latest). js-budget must hold with no change (this slice changes no checks file: if a page fails, stop and report, do not raise). Every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify. Push every 10 minutes. Report: ag1-sizing-agent ahead-prepped on VC1. The lead opens the pull request after VC1 merges.

lane: 383
role: ahead
branch: prep/fn6-job-costing
run_file: docs/runs/phase5/fn6-job-costing.md
wait_for: none
done_when: report: fn6-job-costing ahead-prepped on VC1
note: ahead-prep on VC1's head (D4). Make the scratch branch prep/fn6-job-costing from feat/fn6-job-costing, push it, and take in by merge commits origin/main (the docs #367 merged, or later) and then VC1's head origin/feat/vc1-voice-command (fba3bb18b or later; migrations 0349–0352). Renumber this slice's migrations after VC1's 0352 with renumber-migrations.mjs against VC1's head, journal times after; db:generate no changes; DATABASE's numbers corrected. Redefinitions: none of main's objects expected (FN6 redefines no D2, R3, J6, TC3 or FN5 definer); confirm FN5's job_cost_entries checks keep every value, and the sheet's total order (lane 369) is kept. js-budget.json: the menu slice has merged, so drop any raise this slice added to a shared page if it passes without it; its own pages at measure plus 5 % with the measure. Every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify. Push every 10 minutes. Report: fn6-job-costing ahead-prepped on VC1. AG1, J10 and J8 (also ahead-prepped on VC1 from 0353) merge first; the lead renumbers and re-checks after each.

lane: 388
role: build
branch: feat/j11-handover-cmc
run_file: docs/runs/phase4/j11-handover-cmc.md
wait_for: none
done_when: report: j11-handover-cmc early check
note: build J11 from its brief (the lead confirmed it; the owner's word of 03-12: full pace, the built-and-unmerged cap does not hold back builds whose dependencies have merged). Take origin/main in by a merge commit first; migrations after main's last (0352 or later), journal times after main's; any function, check or key you redefine starts from main's latest body (J4's subsidy guard, D2's dispatch definers, app.platform_only_permissions(): J7's 0342). Stop at the run file's early check: push report: j11-handover-cmc early check, then the lead answers in a lane of its own.

lane: 390
role: build
branch: feat/j11-handover-cmc
run_file: docs/runs/phase4/j11-handover-cmc.md
wait_for: none
done_when: report: j11-handover-cmc done
note: continue. The lead read the early check (03-12): accepted, decisions included (the third definer app.request_handover_kit(), the events on project_handover, the 15 MB kit limit pending the print budget run, the renewal dates, the kit's CMC sentence as written). Also flip J1's `complete` effects handover_kit and register_warranty from proposed to built in project-standard.ts (J11 builds them), then machines:docs. Manuals stay out of the kit; the client's question (each product's manual as a PDF) goes in the run file's open points for the client pack. Never run docker on a seat, even read-only. Go on to the done stage the report lists (the milestones and app.whatsapp_queue_milestone() from main's latest body, the reminder notices, the reads with EXPLAIN, the screens and menu, the journeys, the print budget run, js-budget for new pages, the documents; the whole-repository lint and build last). Report: j11-handover-cmc done.

lane: 394
role: fix
branch: feat/j11-handover-cmc
run_file: docs/runs/phase4/j11-handover-cmc.md
wait_for: none
done_when: report: j11-handover-cmc fixes
note: J11's fix round from seat 1's review (no high). The lead's decisions: M1, the kit file and the handover's certificates are read only by a person (app.request_is_person()) who also holds crm.account.read beside the project read, as J10's packs are (denied tests for an engineer without the customer read, an agent and a voice session); L1, drop app.is_person_request() and use app.request_is_person() (0190) everywhere J11 used the new helper; M3, the three defaults named under their questions in the workshop pack (as J9 did for visitMinutes); M4, phase4 §9.1's Built (J11) record naming what J11 settled differently (no manuals, the handover at the net meter's approval, the third definer); L2, Open the kit shows while an earlier kit is attached, beside the new one being prepared; L3, DATABASE §7's retention bullet and §4.1's migration numbers. M2 (the new tab changes the project pictures) is the lead's prep's baselines, not a fix; L4 (earlier kit PDFs kept forever) is a follow-up, marked so; L5 (three newly subscribed events need their QStash URL groups) goes to the lead's owner list: name the three in the run file. Do not merge main. Run the touched suites and the security suite through heavy.sh, then report: j11-handover-cmc fixes. A re-check follows only if the lead asks (no high).

lane: 407
role: prep
branch: feat/j11-handover-cmc
run_file: docs/runs/phase4/j11-handover-cmc.md
wait_for: none
done_when: report: j11-handover-cmc prepped after HR3
note: first prep against today's main (0e0856ac1: HR3 #365, #370, J10, VC1 merged; or later). Take origin/main by a merge commit (slice-integration §5); renumber this slice's migrations after main's last (0357) with renumber-migrations.mjs, journal times after main's; db:generate no changes; DATABASE's numbers corrected. Redefinitions against main's latest, every line kept: the milestones and app.whatsapp_queue_milestone() (J9's 0331 or later), J4's subsidy guard and J10's objects (0353–0355), D2's dispatch definers, app.platform_only_permissions() (HR3's 0357); the new Handover tab changes the project pictures (review M2): remake them. js-budget.json: the menu slice has merged; drop any raise of a shared page that passes without it; new pages at measure plus 5 % with the measure. Every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify (J9's visits race test and fail-closed's pin_codes case are known: rerun once, clearing db's vitest results cache for the latter). Report: j11-handover-cmc prepped after HR3. J8 (0358–0359) and AG1 merge before it: the lead renumbers at its pull request.

lane: 412
role: prep
branch: feat/j11-handover-cmc
run_file: docs/runs/phase4/j11-handover-cmc.md
wait_for: none
done_when: report: j11-handover-cmc prepped after HR3
note: continue J11's prep (blocked at the phone baselines, 91becd9ac: five project tabs run past a 400 px screen). The lead's decision: the project page's tab bar wraps (`flex-wrap`, as schedule-screen.tsx's tab bar does), keeping the tabs whole and the border under the last row; no other layout change. Check the dialog cut on its left and the two element pictures taken off target return to normal with it. Rerun the web unit tests and lint on the folder; then phone's update and verify, each on a fresh database; desktop-light and desktop-dark again only if a desktop picture changes (it should not: five tabs fit). Report: j11-handover-cmc prepped after HR3.

lane: 414
role: prep
branch: feat/h4-inventory-home
run_file: docs/runs/phase3/h4-inventory-home.md
wait_for: none
done_when: report: h4-inventory-home prepped after J8
note: H4's first prep against today's main (42c7617c0: J8 #371, HR3, #370, J10, VC1; or later). H4 was built in the lead's VM, reviewed on seat 4 and its fixes accepted (0351f884e; no re-check). Take origin/main by a merge commit (slice-integration §5); renumber H4's one migration (the stock_movements (entity_id, moved_at) index) after main's last, journal time after main's. Watch above all the procurement order queries (packages/domain/src/queries/procurement/order-queries.ts): #363 changed their cursors to the microsecond and H4's fix round changed them too: keep both (#363's cursor-time helper and H4's figure fragments). Check the palette's widened canSearch() against main's menu-access.ts. js-budget.json: H4's three pages at measure plus 5 % with the measure; no shared page raised. Every integrate.sh part, the journeys and the Linux baselines, each project on a fresh database, update then verify in full (known flakes: fail-closed's pin_codes, J9's visits race: rerun once). Report: h4-inventory-home prepped after J8.
