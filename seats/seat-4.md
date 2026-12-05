seat: 4
max_agents: 2
updated: 05-12-2026 01:21 UTC
note: protocol v2.1 (seats/readme.md: the brief and ahead roles are new); the push of 01-12 to 07-12-2026. Start lanes in the order listed. Usage reading 02-12-2026 06:24 UTC.

lane: 279
role: build
branch: fix/shell-menu-budget
run_file: docs/runs/phase3/shell-menu-budget.md
wait_for: none
done_when: report: shell-menu-budget done
note: Tier B, no early check. The brief is final. It must change no checks file (no js-budget.json edit).

lane: 283
role: prep
branch: feat/f4-attendance-expenses
run_file: docs/runs/phase4/f4-attendance-expenses.md
wait_for: none
done_when: report: f4-attendance-expenses prepped
note: F4's prep against main 825793f6 (FN4 #337 and H3 #343 merged since its prep after #339: 39 conflicts, mostly pictures, the journal, snapshots and the registries; read every code hunk). Its migrations move after 0304. Drop its js-budget.json raises wherever the page passes without them. Next in the merge queue.

lane: 280
role: brief
branch: feat/r2-returns-surplus
run_file: docs/runs/phase3/r2-returns-surplus.md
wait_for: none
done_when: brief: r2-returns-surplus drafted
note: Phase 3 design, R2 (Returns and the surplus pool; needs D2, queued on feat/d2-dispatch: read its run file docs/runs/phase3/d2-dispatch.md there). Tier A.

lane: 281
role: brief
branch: feat/j10-discom-packs
run_file: docs/runs/phase4/j10-discom-packs.md
wait_for: none
done_when: brief: j10-discom-packs drafted
note: Phase 4 design, J10 (DISCOM packs; needs J4, queued on feat/j4-subsidy: read its run file docs/runs/phase4/j4-subsidy.md there). Tier B. Generic packs until each DISCOM's format (phase4 §2).

lane: 289
role: brief
branch: feat/j8-dcr-loan-gates
run_file: docs/runs/phase4/j8-dcr-loan-gates.md
wait_for: none
done_when: brief: j8-dcr-loan-gates drafted
note: Phase 4 design, J8 (DCR/ALMM and loan gates on dispatch; needs J2, merged, and J4 and D2, queued on feat/j4-subsidy and feat/d2-dispatch: read their run files there). Tier A. DCR certificate per serial with the item's ALMM reference (phase4 §2).

lane: 290
role: brief
branch: feat/j11-handover-cmc
run_file: docs/runs/phase4/j11-handover-cmc.md
wait_for: none
done_when: brief: j11-handover-cmc drafted
note: Phase 4 design, J11 (Handover, warranty and the CMC register; needs J1, merged, and J4 and D2, queued). Tier B. CMC for 5 years (phase4 §2). R3 (merged) owns warranty claims.

lane: 296
role: brief
branch: feat/g3-phase3-exit
run_file: docs/runs/phase3/g3-phase3-exit.md
wait_for: none
done_when: brief: g3-phase3-exit drafted
note: Phase 3 design §9.2, G3 (the Phase 3 exit pack: the isolation sweep, the audit rehearsal on staging's seeded copy, runbooks, Sentry alerts as steps for the owner, measures in stock.md, the final-phase checklist, currentPhase). Tier A. Built last, once D2, H4 and R2 have merged (each briefed or queued on its branch). Also fold in Phase 3's open follow-ups that STATUS marks "3 / now" or "3 / any slice" where small (R3's app.installed_base_remove() and stock count lines; the hub pairing limit; H1's stock card cursor microseconds).

lane: 297
role: brief
branch: feat/g4-phase4-exit
run_file: docs/runs/phase4/g4-phase4-exit.md
wait_for: none
done_when: brief: g4-phase4-exit drafted
note: Phase 4 design §9.3, G4 (the Phase 4 exit pack's engineering items; the pilot with engineers and the EAS rollout are people's and the final phase's). Tier A. Built last, once every Phase 4 slice has merged. Name what goes to the owner (Sentry alerts, EAS, Google Play) as numbered steps.

lane: 311
role: ahead
branch: prep/f4-attendance-expenses
run_file: docs/runs/phase4/f4-attendance-expenses.md
wait_for: none
done_when: report: f4-attendance-expenses ahead-prepped
note: F4 merges right after D2 (#347, head 60a5c8fc5; use exactly that commit). Take main, then origin/feat/d2-dispatch at 60a5c8fc5, then renumber F4's migrations after D2's 0316. D2 redefines app.platform_only_permissions() (0310), app.file_purpose_grant() and files_purpose_check (0306, 0314) and the notice checks (0309): carry every line of D2's versions in each of F4's redefinitions. Drop F4's js-budget.json raises wherever the page passes without them. Run before lane 304.

lane: 304
role: prep
branch: feat/j4-subsidy
run_file: docs/runs/phase4/j4-subsidy.md
wait_for: none
done_when: report: j4-subsidy prepped
note: Its prep against main as it is when the lane starts (FN4 and H3, and whatever has merged since, came in after its prep after #339). Start it after lane 283 (one prep at a time). Drop its js-budget.json raises wherever the page passes without them. Carry every line of main's latest in each redefinition (the watch list in seats/lead-handover.md).

lane: 307
role: fix
branch: fix/shell-menu-budget
run_file: docs/runs/phase3/shell-menu-budget.md
wait_for: none
done_when: report: shell-menu-budget fixes
note: The one fix round, all four findings. Finding 1 (high), the lead's fix: the icons leave the HTML too. Serve one SVG sprite of the menu's icons from a route handler of the web app (for example apps/web/src/app/menu-icons.svg/route.ts, server only: it builds a <symbol id="<entry id>"> per NAV_ITEMS entry from the entry's lucide icon's own node data, answers image/svg+xml with a long immutable Cache-Control, and is addressed with a version, the build id or a hash of the table, so a new entry gives a new address). shellNav() then hands the shell only { id, href, group, label } and the shell draws each icon as <svg aria-hidden="true" class=…><use href="/menu-icons.svg?v=…#<id>"/></svg> with the same size, stroke and current colour as today. The route is public-safe (icons only, no grants), and the proxy must let it through for a signed-in page (check apps/web/src/proxy.ts). Measure and report: JavaScript per page as before (the saving must hold), each staff page's first-visit HTML gzip for an Executive and a tele-caller before and after (it must not grow beyond the labels), and run leads.spec.ts's document-weight journey up to what this VM can run. Findings 3 and 4 as the review says (the source check also refuses a client module importing menu-access or nav-entries). No checks file, no package.json, no js-budget.json edit. Commit "report: shell-menu-budget fixes".

lane: 317
role: ahead
branch: prep/tc3-reconciliation
run_file: docs/runs/phase5/tc3-reconciliation.md
wait_for: none
done_when: report: tc3-reconciliation ahead-prepped
note: TC3 merges right after AU1 (#351, head 9aa4a57d2; use exactly that commit). TC3 was prepped on 31e56c06, so D2, #350, F4 and AU1 are all new to it. Take origin/main (7e0c3bd8: D2, #350 and F4 merged), then origin/feat/au1-autonomy at 9aa4a57d2, then renumber TC3's migrations after AU1's 0323. Carry every line of the latest version in each of TC3's redefinitions: app.platform_only_permissions() (AU1's 0321), the notice checks (AU1's 0322), app.file_purpose_grant() (F4's 0318), and anything else TC3 redefines. Finding 8 (the owner's decision) stays as fixed. Drop TC3's js-budget.json raises wherever the page passes without them.

lane: 320
role: review
branch: feat/fn5-expense-approval
run_file: docs/runs/phase5/fn5-expense-approval.md
wait_for: none
done_when: review: fn5-expense-approval done
note: Tier A; built on seat 3 (early check read and accepted by the lead). The brief's review checklist first: nobody approves or rejects their own claim on any path, the Accounts step never by the manager approver, a team approver only for the people they manage, drafts reach no approver (the Executive's read through F4's policy is the brief's choice), each approved claim in exactly one month's run under a race, job cost entries once per project line and no cost without finance.cost.read anywhere, receipts only for the claim's readers, app.expense_claims_guard() keeps F4's submit rule word for word, no agent takes any step. Also the shared runner and policies it touched.

lane: 322
role: review
branch: feat/fn5-expense-approval
run_file: docs/runs/phase5/fn5-expense-approval.md
wait_for: report: fn5-expense-approval fixes
done_when: review: fn5-expense-approval re-checked
note: The re-check of FN5's fix round (your finding 1 was high): read only the fix diff and its report; confirm the run pays a month holding the payer's own approved claim, the decision steps still refuse one's own claim on every path, the stamps are bounded, and findings 3 to 5 are fixed. Write a "Re-check" entry and commit "review: fn5-expense-approval re-checked".

lane: 326
role: prep
branch: feat/hp1-help
run_file: docs/runs/phase7/hp1-help.md
wait_for: none
done_when: report: hp1-help prepped after f4
note: Its prep against main as it is (7e0c3bd8: D2, #350 and F4 merged since its prep after #339), to settle the conflicts now; the chain ahead of it (AU1, TC3, J9, FN5) means one more light re-take before its pull request. Carry every line of main's latest in each redefinition (D2's 0306, 0309, 0310, 0314; F4's 0318). Drop its js-budget.json raises wherever the page passes without them.  Commit "report: hp1-help prepped after f4".

lane: 329
role: build
branch: feat/hr3-incentives
run_file: docs/runs/phase5/hr3-incentives.md
wait_for: none
done_when: report: hr3-incentives early check
note: Tier A; stop at the early check. The brief is final (the lead read it). Take origin/main into the branch by a merge commit first (never a rebase): TC3 (#353) is on main. On the critical path (HR3 → HR4, RP1b).

lane: 330
role: build
branch: feat/ag1-sizing-agent
run_file: docs/runs/phase6/ag1-sizing-agent.md
wait_for: none
done_when: report: ag1-sizing-agent early check
note: Tier A; stop at the early check. The brief is final (the lead read it). Take origin/main into the branch by a merge commit first (never a rebase): AU1 (#351) is on main. Its prompt and agent-defaults files are checks files now (AU1): the pull request waits for the owner's checks-ok; the live eval script lines stay with G6.

lane: 336
role: build
branch: feat/hr3-incentives
run_file: docs/runs/phase5/hr3-incentives.md
wait_for: none
done_when: report: hr3-incentives done
note: continue. The lead read the early check (02-12): accepted, decisions 1 to 13 included (finance.order.unpaid from TC3's two commands through the helper is right). Go on to the screens (the statements, the rules, HR's month confirmation), the journeys, the measures and the documents of the brief; then report: hr3-incentives done. If J9's visits.test.ts race case fails again in your full security run, name it in the report (it passed alone; a follow-up for the lead).

lane: 337
role: build
branch: feat/ag1-sizing-agent
run_file: docs/runs/phase6/ag1-sizing-agent.md
wait_for: none
done_when: report: ag1-sizing-agent done
note: continue. The lead read the early check (02-12): accepted, assumptions 1 to 11 included. Go on to the Inbox card's quote panel, the builder's suggestion mode, sizing-agent.spec.ts and its seed, and the design's "Built (AG1)" record; then report: ag1-sizing-agent done.

lane: 339
role: build
branch: feat/j8-dcr-loan-gates
run_file: docs/runs/phase4/j8-dcr-loan-gates.md
wait_for: none
done_when: report: j8-dcr-loan-gates early check
note: Tier A; stop at the early check. The brief is final (the lead read it). Take origin/main into the branch by a merge commit first (never a rebase): J4 (#357), D2 and J2 are on main.

lane: 347
role: review
branch: feat/fn6-job-costing
run_file: docs/runs/phase5/fn6-job-costing.md
wait_for: none
done_when: review: fn6-job-costing done
note: Tier A; built on seat 3 (early check read and accepted by the lead). Check above all: every job cost is written once by its source's trigger in its own transaction and no request role writes one, nothing of cost reaches anyone without finance.cost.read on either pool or through a DTO, export, event, audit value or agent, revenue is the linked sales vouchers' taxable value without GST (cancelled and optional vouchers left out, credit notes lowering it), the budget is fixed at confirmation, the engineer rows' sentence, the backfill's correctness.

lane: 348
role: fix
branch: feat/hr3-incentives
run_file: docs/runs/phase5/hr3-incentives.md
wait_for: none
done_when: report: hr3-incentives fixes
note: The one fix round: H1, M1 to M4 and L1 to L3, every one. H1: app.incentive_payees() answers only a payee of the request's company (a referral partner with a ledger row and an account_entities link, or a person with an accrual there), never a phone or any field the statement does not show. M1: "paid" is TC3's rule, a receipt link leaving the order owing nothing (finance.order.paid's own test), never a waiver or a cancelled milestone; a credit note's settlement stays as decided. M2: the close and the workers take the order's lock in the same order as app.recon_link() and app.recon_undo() before reading paid, with a race test. M3: months close from the earliest of a staff rule or a partner commission copy. M4: the close reads each target as it stood at the month's end (set_at before the month's end), with a test. L1 to L3 as the review says. Rerun the security suite, the unit tests, typecheck, eslint, format:check and the journeys you can run; write the fix-round entry; commit "report: hr3-incentives fixes".

lane: 351
role: ahead
branch: prep/j11-handover-cmc
run_file: docs/runs/phase4/j11-handover-cmc.md
wait_for: none
done_when: report: j11-handover-cmc prep blocked
note: Ahead-prep of J11 on HP1's head. The branch to take after main is feat/hp1-help (HP1, PR #376, head 014069794, itself ahead-prepped on DP1 #375, which is merging now; HP1's migrations end at 0376). Renumber J11's migrations after feat/hp1-help's last. Check every function and check J11 redefines against feat/hp1-help's latest body (files_purpose_check: HP1's 0375 with 29 values; app.file_purpose_grant(): HP1's 0376 with 50 lines; the notification checks: HP1's lists; platform_only_permissions: HR3's 0357). J11's five tabs wrap on phone (flex-wrap) as fixed. js-budget: measure; any raise is a checks change for the owner. Usage reading is stale (last 03-12 09:00): at most 2 agents on this seat.


lane: 353
role: ahead
branch: prep/j11-handover-cmc
run_file: docs/runs/phase4/j11-handover-cmc.md
wait_for: none
done_when: report: j11-handover-cmc ahead-prepped
note: Continue lane 351's ahead-prep from where it blocked; do not merge again. The lead raised the two budgets on the branch (the project page to 238 kB, the stock item page to 258 kB, each with its measure in its reason). Pull the branch, run part 4 (audit build jsbudget gitleaks) again, then the journeys and the Linux baselines for all three projects on fresh databases (update then verify), and write the Integration entry naming both merge commits (a7d116bf0, 08379b998) and the final tree. HP1 #376 is unchanged at 014069794 (waits for the owner's checks-ok). Usage reading is stale: at most 2 agents on this seat.

lane: 356
role: ahead
branch: prep/ag2-orchestrator
run_file: docs/runs/phase6/ag2-orchestrator.md
wait_for: none
done_when: report: ag2-orchestrator prep blocked
note: Ahead-prep of AG2 on J11's head plus the procurement fix. After main, take feat/j11-handover-cmc (J11, PR #379, head 564cac306, itself ahead-prepped on HP1 #376; its migrations end at 0381), then fix/quote-link-names (PR #378, ec92b7463, two files, no migration) by a third merge commit; the chain is HP1 → J11 → #378 → AG2. Renumber AG2's migrations after 0381 (renumber-migrations.mjs origin/feat/j11-handover-cmc <premerge sha>). Redefinitions to diff against the latest body on that head: app.agent_note_reversal (AU1's 0321 plus AG1's case: keep both), app.notice_sla_people, app.project_sla_alert_record, app.project_sla_alerts_guard, and any notification check AG2 touches (HP1's and J11's lists). AG2 changes packages/domain/src/ai/agent-defaults.ts (a checks file: the owner's checks-ok); js-budget: measure, and if a page is over, stop and report the measures (the lead raises it). Name all three merge commits and the final tree in the entry. Usage reading is stale: at most 2 agents on this seat.

lane: 362
role: ahead
branch: prep/ag2-orchestrator
run_file: docs/runs/phase6/ag2-orchestrator.md
wait_for: none
done_when: report: ag2-orchestrator ahead-prepped
note: Continue lane 356's ahead-prep from where it blocked; do not merge again. The lead raised the two budgets on the branch (b9036e0bb: /inbox to 207 kB, /catalogue to 257 kB, each with its measure). Pull the branch, run part 4 again, then the journeys and the Linux baselines for all three projects on fresh databases (update then verify), and write the Integration entry naming the three merge commits and the final tree. The one known flake, procurement.spec.ts:33, is fixed by #378 which this branch holds: if it still fails, report it. Usage reading is stale: at most 2 agents on this seat.

lane: 367
role: ahead
branch: early/h4-inventory-home
run_file: docs/runs/phase3/h4-inventory-home.md
wait_for: none
done_when: report: h4-inventory-home clash-checked
note: Clash check on the chain tip (not the final prep). Take main in, then origin/prep/rp1b-margins (HP1, J11, #378, AG2 and RP1b: the furthest head prepped in the chain) by a second merge commit, with the merge helpers; renumber the migrations after that branch's last one (0383_ag2_orchestrator_rls). Check every redefinition against the tip's latest bodies: the notice type checks (AG2 0382, 27 kinds), files_purpose_check (HP1 0375 plus J11's handover_kit_pdf in 0377), app.file_purpose_grant() (HP1 0376 plus J11 0378), app.platform_only_permissions() (DP1 0367), agent_note_reversal (AU1 0321 plus AG1's case); keep every line of each. Run integrate.sh parts 1 to 4. Skip the journeys and the Linux baselines: the final re-take after F5 and DP1b remakes them. Fix only what the merge broke. A page over its js-budget: stop and report the measures (the lead raises budgets; never edit js-budget.json). Write the Integration prep entry naming both merge commits, the new migration numbers, each redefinition checked and its result, each part's verdict and suite counts, and the final tree. Commit "report: h4-inventory-home clash-checked" and push to early/h4-inventory-home only; never push to feat/h4-inventory-home. Usage reading is stale: at most 2 agents on this seat, one prep at a time.

lane: 371
role: ahead
branch: prep/dp1b-privacy-coverage
run_file: docs/runs/phase7/dp1b-privacy-coverage.md
wait_for: none
done_when: report: dp1b-privacy-coverage ahead-prepped
note: Ahead-prep of DP1b on F5's prepped head (the chain is HP1 #376 and J11 #379 merged → AG2 #380 → RP1b #381 → F5 #382 → DP1b). The branch prep/dp1b-privacy-coverage is feat/dp1b-privacy-coverage (180dbcc31); never push to feat/. Take main in, then origin/prep/f5-uploads-push (bf0319b22, which holds AG2, RP1b and F5; its last migration is 0385_f5_uploads_push_rls) by a second merge commit, with the merge helpers. Renumber DP1b's 0373 after 0385 (renumber-migrations.mjs origin/prep/f5-uploads-push <the first merge's sha>), journal time after the tip's. Redefinitions: diff every function DP1b's migration redefines (app.erase_privacy_projects, _logistics, _finance, _people, _subject, app.privacy_export_records and any other) against the tip's latest body and keep every line later slices added. DP1b's coverage of personal data must now take in what landed since it was built: HP1's role_guide and J11's handover_kit_pdf file purposes, J11's CMC tables, AG2's and RP1b's additions, and F5's mobile_devices push token (cleared on sign-out); classify each as its coverage test demands and say how in the entry. Every integrate.sh part, then the journeys and the Linux baselines for all three projects, each on a fresh database (update, then verify on another fresh database). The home-executive picture's "AI spending today" changes across IST midnight (18:30 UTC): if it fails only there, run that project's verify again after 18:30 UTC passes, and report it. A page over its js-budget: stop and report the measures (the lead raises budgets; never edit js-budget.json). Write the Integration entry naming both merge commits, the migration numbers, each redefinition checked, each part's verdict and counts, the pictures changed and the final tree. Commit "report: dp1b-privacy-coverage ahead-prepped" and push to prep/dp1b-privacy-coverage only. Usage reading is stale: at most 2 agents on this seat, one prep at a time.

lane: 373
role: ahead
branch: prep/dp1b-privacy-coverage
run_file: docs/runs/phase7/dp1b-privacy-coverage.md
wait_for: chore(budget): dp1b-privacy-coverage's three pages on F5's head
done_when: report: dp1b-privacy-coverage ahead-prepped
note: Continue lane 371's ahead-prep from where it blocked; do not merge again. The lead raised the three budgets on the branch (3664470b4: /admin/integrations 253, /admin/users 247, /projects/cmc 220, each with its measure). Pull the branch, run part 4 again, then the journeys and the Linux baselines for all three projects on fresh databases (update, then verify on another fresh database), and write the Integration entry naming both merge commits, the migration number, each redefinition checked, the pictures changed and the final tree. The home-executive picture's "AI spending today" changes across IST midnight (18:30 UTC); it is past that now, so a failure there is real: report it. Usage reading is stale: at most 2 agents on this seat, one prep at a time.

lane: 380
role: build
branch: feat/g4-phase4-exit
run_file: docs/runs/phase4/g4-phase4-exit.md
wait_for: none
done_when: report: g4-phase4-exit done
note: Tier A (sweeps, alerts, migrations). Every Phase 4 slice has merged (J8, J10, J11, F3, F5 included), so the build lane is open. First take origin/main into the branch by a merge commit (never a rebase), then fetch origin/fix/glob-advisory and merge it too if #385 has not merged yet (CI's audit fails without it). Read each Phase 4 run file on main and build on the merged names (say in the report wherever a name differs from the brief). The lead's answers, final: (1) no leftovers follow-on or other pushable stock command is queued in this push, so point 2 takes its stated fallback (stock_insufficient through answerFailure() in the domain suite; the end-to-end case is a row in exit-gate-actions; nothing added to SYNC_REGISTRY). (2) G3 merges after G4 (it waits for H4 and R2), so G4 writes the sweep helpers in the shape G3 and G5 reuse and takes the next INCIDENTS and exit-gate-actions section numbers on main; G3 numbers after it. (3) Every other "lead to confirm" stands as the lead confirmed on 01-12. Number migrations after main's last (0386 is DP1b's in the queue; use 0392+ so the lead's renumbering is simple). A page over its js-budget: report the measures, the lead raises them. Journeys: seats can sign in now (DECISIONS 28-11); run the journeys you write and touch on a fresh database, but no Linux baselines (the lead's ahead-prep does those). Early check after the sweeps' first suite. Usage reading is stale: at most 2 agents on this seat. The review will be on seat 2.
