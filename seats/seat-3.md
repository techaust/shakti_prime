seat: 3
max_agents: 0
updated: 01-12-2026 11:10 UTC
note: END OF DAY 01-12-2026: start no new lane; the owner closes this session. protocol v2 (seats/readme.md); the seven-day push, 27-11 to 03-12-2026. Start lanes in the order listed.

lane: 6
role: build
branch: feat/h3-stock-counts
run_file: docs/runs/phase3/h3-stock-counts.md
wait_for: none
done_when: report: h3-stock-counts early check
note: Tier A; stop at the early check.

lane: 26
role: build
branch: feat/r3-warranty
run_file: docs/runs/phase3/r3-warranty.md
wait_for: none
done_when: report: r3-warranty early check
note: replaces lane 7: the lead answered your blocked report (option (a)) at the end of the Report section; build what is not affected now, the ledger steps after X4 merges.

lane: 20
role: build
branch: feat/j3-documents
run_file: docs/runs/phase4/j3-documents.md
wait_for: none
done_when: report: j3-documents early check
note: Tier A; stop at the early check.

lane: 29
role: build
branch: feat/tc2-tally-ingest
run_file: docs/runs/phase5/tc2-tally-ingest.md
wait_for: none
done_when: report: tc2-tally-ingest early check
note: Tier A; stop at the early check.

lane: 31
role: review
branch: feat/fn1-proformas
run_file: docs/runs/phase5/fn1-proformas.md
wait_for: report: fn1-proformas done
done_when: review: fn1-proformas done
note: Tier A

lane: 36
role: review
branch: fix/demo-data-ist-day
run_file: docs/runs/phase3/demo-data-ist-day.md
wait_for: report: demo-data-ist-day done
done_when: review: demo-data-ist-day done
note: Tier C

lane: 40
role: build
branch: feat/hr1-people
run_file: docs/runs/phase5/hr1-people.md
wait_for: none
done_when: report: hr1-people early check
note: Tier B; stop at the early check. Moved from seat 4 (weekly pacing).

lane: 42
role: build
branch: fix/calling-hours-clock
run_file: docs/runs/phase3/calling-hours-clock.md
wait_for: none
done_when: report: calling-hours-clock done
note: moved from seat 2 (lane 5 made no commit in an hour). A fix: no early check. Commit every 20 minutes even while reproducing; now (after 20:30 IST) is inside the failing window, so reproduce first.

lane: 68
role: build
branch: feat/r3-warranty
run_file: docs/runs/phase3/r3-warranty.md
wait_for: none
done_when: report: r3-warranty done
note: continue. The lead read the early check (27-11 20:05 UTC): accepted, its assumptions included. Take main in now (X4 merged, #298; Q1 may merge soon: take main again if it has), renumber after main's last, and open your three reasons with grant and move rows per X4's comment block (and reversal rows keyed by your reasons where a reversal applies). Settlement by a supplier replacement waits for U2's receipt: if U2 has not merged, leave it and name it. Keep app.next_document_no() carrying every kind main has.

lane: 69
role: build
branch: feat/tc2-tally-ingest
run_file: docs/runs/phase5/tc2-tally-ingest.md
wait_for: none
done_when: report: tc2-tally-ingest done
note: continue. The lead read the early check (27-11 20:10 UTC): accepted with two changes. (1) The signing key: store the connector key itself sealed with the app's field encryption (apps/web/src/crypto; KMS on hosted, as bank_json is), never a hash used as the HMAC key; the connector signs with the key as shown (TC1 unchanged); rotation keeps two sealed keys. (2) Snapshots in parts: accept snapshotId plus part n of m (each under the 4.5 MB function limit), keep parts until the last, diff then; an incomplete snapshot older than a day is dropped. The connector side is TC4's (the lead notes it). Then addendum 2 (refused rows, tallyLastAlterId, heldRows), the admin screens, Integration health, the silence alert. finance.read merges with FN1's at integration.

lane: 100
role: build
branch: feat/hr1-people
run_file: docs/runs/phase5/hr1-people.md
wait_for: none
done_when: report: hr1-people done
note: continue. The lead read the early check (27-11 20:55 UTC): accepted, assumptions 1 to 12 included. Go on to the screens (/hr/people, the person's page, /hr/leave, the HR settings), the menu and the journeys. (moved from seat 2 at 04:45 UTC on 28-11: no commit for two hours; go on from the branch as pushed, the wip commits included)

lane: 102
role: prep
branch: feat/j1-projects
run_file: docs/runs/phase4/j1-projects.md
wait_for: none
done_when: report: j1-projects prepped after j2
note: a second prep: main moved (J2 #300 merged with migrations 0243 to 0246 and widened notifications_type_check, notification_preferences_type_check and app.order_loan_gate()). Take main in again as the prep prompt says; J1's migrations move after 0246 with journal times after main's. J1 redefines app.status_summary(), app.next_document_no(), app.platform_only_permissions(), notifications_subject_type_check and the notification checks: each must carry every line of main's latest plus J1's own. Add a second "Integration prep" entry, and commit with the subject "report: j1-projects prepped after j2" (not "prepped").

lane: 105
role: fix
branch: feat/hr1-people
run_file: docs/runs/phase5/hr1-people.md
wait_for: docs(runs): hr1-people, the lead's triage of the review
done_when: report: hr1-people fixes
note: the one fix round: findings 1 to 6 as the lead's triage at the end of the Review section says. Do not take main in (the prep does).

lane: 107
role: prep
branch: feat/hr1-people
run_file: docs/runs/phase5/hr1-people.md
wait_for: report: hr1-people fixes
done_when: report: hr1-people prepped
note: the lead read the fix round's diff and accepted it. main now holds J2 (0243 to 0246), TC1, the axe title wait and the calling-hours fix. HR1's migrations move after main's last (0246; F1, J1 and TC2 also wait with 0247 onward, and whoever merges later renumbers again). HR1 redefines none of the shared definers: confirm it against main's latest, and grep the shared lists for a key used twice.

lane: 109
role: prep
branch: feat/fn1-proformas
run_file: docs/runs/phase5/fn1-proformas.md
wait_for: none
done_when: report: fn1-proformas prepped
note: the re-check passed. main holds J2 (0243 to 0246: app.order_loan_gate(), customer_loans, the loan events), TC1, the axe title wait and the calling-hours fix. Besides the prep prompt, do the three integration items of the lead's notes in the run file: (1) redefine app.order_loan_gate() from J2's latest on main, with finance.milestones.process:all answering as well, every other line of J2's kept; (2) add review finding 4's three worker-registry lines for J2's loan events; (3) add a test that a milestone is held while J2's real loan gate holds the order. FN1's migrations move after 0246 (F1, J1, TC2, HR1 and H2 also wait with 0247 onward). Check app.platform_only_permissions(), app.next_document_no() and document_sequences_doc_type_check against main's latest.

lane: 115
role: prep
branch: feat/hr1-people
run_file: docs/runs/phase5/hr1-people.md
wait_for: none
done_when: report: hr1-people prepped after j1
note: a full prep after J1 (#307, migrations 0253 to 0259) and F1 (#306, 0247 to 0252): take main in again as the prep prompt says, migrations after 0259 (others wait with 0247 onward: whoever merges later renumbers again), every integrate.sh part, then the journeys and the Linux baselines per project (the readme's prep prompt, owner 28-11-2026). HR1 redefines no shared definer; confirm it against main. Commit with the subject "report: hr1-people prepped after j1".

lane: 116
role: build
branch: feat/j6-qc-costs
run_file: docs/runs/phase4/j6-qc-costs.md
wait_for: docs(runs): j6-qc-costs brief
done_when: report: j6-qc-costs early check
note: none

lane: 126
role: prep
branch: feat/j3-documents
run_file: docs/runs/phase4/j3-documents.md
wait_for: none
done_when: report: j3-documents prepped after j1
note: a full prep after J1 (#307, 0253 to 0259) and F1 (#306, 0247 to 0252), after lane 115 (one prep at a time): take main in as the prep prompt says, migrations after 0259 (others wait with 0260 onward). Besides the prep prompt, three integration items that J1's merge makes due (they are allowed beyond "fix only what the merge broke"): (1) the foreign key from J3's project column to projects (id, entity_id) now that J1's table is on main; (2) redefine J1's stub app.project_missing_documents() over J3's definer, keeping J1's signature, grants and search_path, with a test that a project lacking a required document answers it and one with it does not; (3) write app.file_purpose_grant() and files_purpose_check from main's latest (0242, Q1's label_sheet) plus J3's customer_document. Diff each against main's latest in the entry. Commit with the subject "report: j3-documents prepped after j1". Update (the lead, 22:45): the prep blocked only on main's catalogue date, which HR1 (#310) fixed; after lane 130, take main again (HR1, migrations after 0271) and finish the prep as the lead's answer at the end of the run file says.

lane: 130
role: prep
branch: feat/h3-stock-counts
run_file: docs/runs/phase3/h3-stock-counts.md
wait_for: none
done_when: report: h3-stock-counts prepped after h2
note: a full prep after H2 (#308, migrations 0260 to 0262, merged at 2cd02a14), J1 (#307, 0253 to 0259) and F1 (#306, 0247 to 0252), after lane 126 (one prep at a time): take main in as the prep prompt says, migrations after main's last. Besides the prep prompt, C1 from the addendum's re-check is due now that H2 is on main: redefine H2's app.line_availability() (and app.free_availability() if that is where the counts are read) from main's latest so that a holder of inventory.count.record without inventory.stock.adjust gets no quantity for an item while a live count covers it, every other reader unchanged, with one test. H3 also checks its restrictive policies on stock_balances, stock_movements and serials against H2's definers (app.stock_reserve(), app.stock_unreserve(), app.fill_backorders(): definers, so unaffected, but say so) and its redefinitions (app.platform_only_permissions() now with H2's inventory.reservations.process, app.next_document_no(), document_sequences_doc_type_check, app.stock_move() with H2's reserved rule) against main's latest. Commit with the subject "report: h3-stock-counts prepped after h2".

lane: 131
role: build
branch: feat/j6-qc-costs
run_file: docs/runs/phase4/j6-qc-costs.md
wait_for: report: j6-qc-costs early check
done_when: report: j6-qc-costs done
note: continue. The lead accepts the decisions the brief left open and the runner's Requirement.peopleOnly (the review will look at it). Question 1: keep the rule as decided (question 10 (a): cost lines written by holders of projects.write with finance.cost.read, today the Executive); the cost journey runs as the Executive, and the Field Engineer's no-Costs-tab and not-found case stays. The lead has asked the owner whether Accounts should get a cost-only permission; if so, it comes as a separate lane. Never patch a slot database's migration hashes by hand again: if a changed migration needs a fresh database, commit, push and stop with a report saying so. Go on to the screens (the QC tab with photos, the Costs tab only with finance.cost.read, Settings › Checklists), their js-budget entries as measured, the journeys' specs (not run on a seat; the prep runs them), phase4 §7.3's Built record, then the build, js-budget and pnpm format:check before the report.

lane: 134
role: fix
branch: feat/j6-qc-costs
run_file: docs/runs/phase4/j6-qc-costs.md
wait_for: docs(runs): j6-qc-costs, the lead's triage of the review
done_when: report: j6-qc-costs fixes
note: the one fix round: M1 and L1 to L5 as the lead's triage at the end of the Review section says. Do not take main in (the prep does). pnpm format:check before the report.

lane: 140
role: fix
branch: feat/j6-qc-costs
run_file: docs/runs/phase4/j6-qc-costs.md
wait_for: docs(runs): j6-qc-costs, the lead's triage of the blocked prep
done_when: report: j6-qc-costs fixes 2
note: a short second fix round: items 1 to 5 of the lead's triage of the blocked prep at the end of the run file. The branch already has main (FN1) merged and the migrations at 0269 and 0270: keep them; do not take main in again. Component tests for the phone layout of the charges (Reverse reachable) and for the cleared errors. pnpm format:check before the report. Commit the report with the subject "report: j6-qc-costs fixes 2".
lane: 148
role: build
branch: feat/fn3-collections
run_file: docs/runs/phase5/fn3-collections.md
wait_for: docs(runs): fn3-collections, main's last migration is 0271
done_when: report: fn3-collections early check
note: none

lane: 149
role: build
branch: feat/fn3-collections
run_file: docs/runs/phase5/fn3-collections.md
wait_for: report: fn3-collections early check
done_when: report: fn3-collections done
note: continue. The lead accepts assumptions 1 to 7. Assumption 8: the migration is unmerged, so edit it: app.payment_reminder_facts() is executable by app_user only (it is the platform's), with grants.test.ts to match; if your slot database then refuses the changed migration's hash, commit, push and stop with a report saying you need a fresh database (never patch the hash). The partial index payment_milestones (entity_id, due_on) where state in ('due', 'part_paid') goes into FN3's own migration (FN1 is merged; the index is yours), with the EXPLAIN again. Then the ageing view /finance/ageing with its audited export (reports.export), the UPI id field in Settings › Companies, the order page's reminder history, the journeys' specs (not run on a seat), js-budget entries as measured, phase5 §7.2's Built record, then build, js-budget, copy-lint and pnpm format:check before the report.

lane: 151
role: fix
branch: feat/fn3-collections
run_file: docs/runs/phase5/fn3-collections.md
wait_for: docs(runs): fn3-collections, the lead's triage of the review
done_when: report: fn3-collections fixes
note: the one fix round: H1, M1, L1, L2 and L3 as the lead's triage at the end of the run file says (H1 is high; the reviewer re-checks your diff). H2 and L4 are the prep's. Do not take main in. pnpm format:check before the report.

lane: 153
role: fix
branch: feat/fn3-collections
run_file: docs/runs/phase5/fn3-collections.md
wait_for: docs(runs): fn3-collections, the lead's triage of the re-check
done_when: report: fn3-collections fixes 2
note: a short second round: N1 and N2 as the lead's triage of the re-check at the end of the run file says. Do not take main in. pnpm format:check before the report. Commit the report with the subject "report: fn3-collections fixes 2".

lane: 154
role: prep
branch: feat/fn3-collections
run_file: docs/runs/phase5/fn3-collections.md
wait_for: report: fn3-collections fixes 2
done_when: report: fn3-collections prepped
note: the first prep, after the second fix round (the lead read its diff and accepts it). Take main in as the prep prompt says: main is at ea57a87f (U2 #311, migrations 0272 to 0280, after HR1 0269 to 0271); F2 may merge before you finish, so take main as it is when you start. The slice's migrations go after main's last, with journal times after main's. Carry every line of main's latest in each shared definer and check you redefine: app.platform_only_permissions() now has U2's procurement.reorder.draft and procurement.po.print (24 keys, U2's 0273); the notification checks have U2's types; app.file_purpose_grant() and files_purpose_check have FN1's proforma_pdf and U2's purchase order PDF purpose. After the union check for lost closing braces and doubled lines (every prep today found some), and the matrix fixture's offsets against HR1's (0xb0 to 0xbb, id(0x0701)) and U2's (0x90 to 0x94, 0xa0). js-budget.json: keep main's entries and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern. Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. Also the review's H2 (U2's keys in app.platform_only_permissions(), PLATFORM_ONLY_PERMISSIONS and SECURITY §3.1) and L4 (the seed's reminder run must not move another journey's chat pictures; if one moves, deactivate the seed's map after its run). Commit with the subject "report: fn3-collections prepped".

lane: 159
role: build
branch: feat/d2-dispatch
run_file: docs/runs/phase3/d2-dispatch.md
wait_for: none
done_when: report: d2-dispatch early check
note: Tier A; stop at the early check. A new slice (Phase 3 wave 3), branched from main 7986a133; it runs beside lane 154 (FN3's prep) when cloud-capacity.sh says yes. Number its migrations after main's last when you start (0280, or 0282 if F2 #312 has merged: take main in first then, by a merge commit).

lane: 162
role: build
branch: feat/d2-dispatch
run_file: docs/runs/phase3/d2-dispatch.md
wait_for: none
done_when: report: d2-dispatch done
note: continue. The lead read the early check (29-11 14:20 UTC): accepted, decisions 1 to 7 included, with three points. (a) Keep 0283 and 0284 as their own migrations (no folding; the renumbering keeps SQL as written). (b) The stock_movements trigger app.dispatch_movement_check() is D2's: list it in DATABASE with D2's other definers and say in SECURITY §3.3 that a pick or issue moves only through a dispatch definer. (c) Decision 5: the challan prints a kit as the order's one kit line with its value, its components listed under it without values; the gate's consignment value stays the order lines' total as you built it. Main has moved to 4a0309a3 (F2 0281, 0282; TC2 0283, 0284): take it in first by a merge commit, your migrations after 0284. Then the not-done list of your report: screens, the order's Dispatch tab, the picking screen, queries with EXPLAIN (ANALYZE), the challan template and render worker, the e-way watch (inventory.eway.watch with app.platform_only_permissions() carrying main's 25 keys: U2's 24 and TC2's tally.connector.sync), the dispatched milestone, the journeys' specs (not run on a seat), the menu entry and budgets as measured, the documents; then build, js-budget, copy-lint and pnpm format:check before the report.

lane: 171
role: review
branch: feat/fn4-stock-valuation
run_file: docs/runs/phase5/fn4-stock-valuation.md
wait_for: report: fn4-stock-valuation done
done_when: review: fn4-stock-valuation done
note: Tier A. The brief's review checklist, and attack: any value (the BOS value, Tally's figure, the difference) reaching a person, page, DTO, export, event or audit value without finance.cost.read, on both pools; the BOS value fixed at the month's close and never recomputed by a revise (the definer app.stock_valuation_check_follows() and its own permission check); a revise against a stale version; an open month refused by the command and the policy; append-only for every role, the owner included; no agent or reporting role reaching the table.

lane: 177
role: prep
branch: feat/j3-documents
run_file: docs/runs/phase4/j3-documents.md
wait_for: none
done_when: report: j3-documents prepped after j5
note: A re-take: take main in as the prep prompt says. main is at e09d6aa8: F2 #312 (0281, 0282), TC2 #314 (0283, 0284), J5 #315 (0285 to 0287) and the four-part lint #316 (pnpm lint is now tools/lint/run.mjs; integrate.sh calls it). R3 (0288 to 0291) is integrated and waits for the owner's checks-ok; do not wait for it. The slice's migrations go after 0287, with journal times after main's. Carry every line of main's latest in each shared definer and check you redefine: app.platform_only_permissions() is now TC2's 0284 (U2's 24 keys plus tally.connector.sync); check app.file_purpose_grant(), files_purpose_check, the notification and activity checks and app.next_document_no() against main's latest before keeping yours. After the union check for lost closing braces, cut switch cases and doubled lines (every merge today lost one), and the matrix fixture's offsets against TC2's and J5's. js-budget.json: keep main's entries and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern. Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. J3 redefines app.file_purpose_grant() and files_purpose_check: carry main's latest values plus customer_document. Commit with the subject "report: j3-documents prepped after j5".

lane: 178
role: fix
branch: feat/d2-dispatch
run_file: docs/runs/phase3/d2-dispatch.md
wait_for: review: d2-dispatch done
done_when: report: d2-dispatch fixes
note: Fix every finding of medium or worse as the review states it, each with its test; a low finding when it takes under 30 minutes; for any finding you do not fix, say why in the report. The lead reads the fix diff at integration (overnight: no lead triage first). Do not take main in. Commit with the subject "report: d2-dispatch fixes".

lane: 184
role: fix
branch: feat/d2-dispatch
run_file: docs/runs/phase3/d2-dispatch.md
wait_for: report: d2-dispatch fixes
done_when: report: d2-dispatch fixes 2
note: the lead read the fix round and accepts findings 1 to 6, 8 and 11 to 13 as fixed, and 5, 9 and 10 as named follow-ups. Finding 7 is not left for G3: CLAUDE.md's cost rule says cost figures are enforced by row security on the table, not only by the DTO, and an agent principal holding inventory.stock.read (agent:sizing) can read dispatches.consignment_value today. Fix it now: a transfer's value (moving average × quantity, a cost) moves to a restricted side table (for example dispatch_costs, keyed by the dispatch, entity_id, append-only or written only by the ready definer) readable only with finance.cost.read:entity on both pools and in the matrix, NARROWER and grants; dispatches.consignment_value keeps only a sale's invoice value (a price, not a cost) and is null for a transfer, by a check. The gate's definer reads the side table; no DTO, event, audit value, notice or agent input carries a transfer's value. Tests: a stock reader, a dispatcher and agent:sizing read no transfer value on either pool; a holder of finance.cost.read reads it; the gate still refuses an uncosted transfer and one above the threshold without a bill. A new migration after your last, carrying each redefined function's latest body. Then every check your round runs (security suite, unit, typecheck, the folders' lint, format, copy-lint, db:docs). Commit with the subject "report: d2-dispatch fixes 2".

lane: 189
role: review
branch: feat/tc4-connector-updates
run_file: docs/runs/phase5/tc4-connector-updates.md
wait_for: report: tc4-connector-updates done
done_when: review: tc4-connector-updates done
note: Tier A (seat 4 built it). The brief's review checklist, and attack: an install without a verified signature or with an older or equal version (a relabelled release, a signature over another version, a key the build does not hold); the download (only the version's address, redirects only to GitHub's asset host, no credentials or port, the size and time caps, a cut body, the temporary file removed on every failure, the temporary file inside the locked folder); the folder guard (the ACL decisions in folder-guard.ts against BUILTIN\Users, Everyone, Authenticated Users, CREATOR OWNER and inherited rules; the README's icacls lines exactly; a folder that becomes writable between the check and the swap); the trial and rollback (a crash, a hang, a version naming another, three starts); the release command (people only, minScope all, the https GitHub release address only, audit values, no agent or platform principal) and the route (only the connector by its HMAC); the workflow (the secret only in the signing step, every action pinned by SHA, no run without the secret, permissions least); Integration health's figures from the heartbeat; the outage rehearsal's numbers in docs/04-architecture-appendix/tally.md §6. Write findings and a verdict under the Review section, commit with the subject "review: tc4-connector-updates done".

lane: 191
role: review
branch: feat/tc4-connector-updates
run_file: docs/runs/phase5/tc4-connector-updates.md
wait_for: report: tc4-connector-updates fixes
done_when: review: tc4-connector-updates re-checked
note: Tier A re-check of the fix round (finding 1 was high): the signing job's ancestor check against main and its environment; no workspace code or dependency running in the job that holds the key; per-job permissions and pinned actions; the rollback of a swapped version that never reaches the BOS; findings 4 to 10. Write the verdict under the Review section and commit with the subject "review: tc4-connector-updates re-checked".

lane: 196
role: build
branch: fix/outbox-route-flake
run_file: none
wait_for: none
done_when: report: outbox-route-flake
note: tooling and tests, from main af6992d6 (no run file; slug outbox-route-flake; the report is the done_when commit's body). apps/web/tests/outbox-event-route.test.ts:282 "the publisher delivers a subscribed event to its worker through the same path" fails now and then in the whole web security suite and passes alone (25 of 25 on 30-11; seen in the whole suite on TC3's and J9's branches on 29-11 and 30-11; STATUS's follow-up "outbox route timing"). Find the root cause as lane 192 did for the Tally card (#323): run the web suite whole on your slot database until it fails (`pnpm --filter web test:security`, through heavy.sh; never turbo with more than one package at once on one database), read what the publisher and the route saw (claimed, published, skipped, failed, deadLettered in its log lines; another test's rows in outbox_events, a shared subscription, a clock or ordering race), prove it with a test that fails before the fix, then fix the cause, not a timeout or a retry. Do not change a vitest config unless that is the root cause, and say so if it is (it is a checks file). Run the whole web suite at least 5 times after the fix and give the count. Checks: typecheck, lint of the folders edited, the web security suite. Commit with the subject "report: outbox-route-flake" and push; the lead opens the pull request.

lane: 201
role: prep
branch: feat/fn3-collections
run_file: docs/runs/phase5/fn3-collections.md
wait_for: none
done_when: report: fn3-collections prepped after r3
note: A re-take: take main in as the prep prompt says. main now holds R3 #317 (migrations 0288 to 0291: 0288_r3_warranty_claims, 0289_r3_warranty_claims_rls, 0290_r3_installed_base_rls, 0291_r3_warranty_ledger), #323, #324 (merge-union.py rewritten: run it before `git add`; it repeats a shared block ending, leaves an unsure hunk as a conflict with the reason, warns where both sides changed the same base lines, parses every resolved file and exits 1 on a failure; read every hunk it prints), #326 (audit and outbox writers insert in batches), and possibly #325 and #327 (tests and a workflow). The slice's migrations go after 0291, with journal times after main's. Carry every line of main's latest in each shared definer and check you redefine: R3 added to app.next_document_no() and document_sequences_doc_type_check; check app.platform_only_permissions(), app.file_purpose_grant(), files_purpose_check, the notification and activity checks against main's latest before keeping yours, and the matrix fixture's offsets against R3's. js-budget.json: keep main's entries (R3 raised /price-master to 252, /catalogue to 250, /inventory/serials/[id] to 243) and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern. Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. J3 is being prepped after R3 in the lead's VM and merges first; this prep saves the work of the R3 merge, and a light re-take after J3 follows. Commit with the subject "report: fn3-collections prepped after r3".

lane: 206
role: build
branch: feat/hp1-help
run_file: docs/runs/phase7/hp1-help.md
wait_for: none
done_when: report: hp1-help done
note: briefed by the lead 30-11-2026 from main 4534c16e (R3 merged).

lane: 207
role: build
branch: feat/sr1-security-review
run_file: docs/runs/phase7/sr1-security-review.md
wait_for: none
done_when: report: sr1-security-review early check
note: briefed by the lead 30-11-2026 from main 4534c16e (R3 merged). Part one only: the review, the findings with .fails tests, the scope pack; no fixes.

lane: 212
role: prep
branch: feat/tc3-reconciliation
run_file: docs/runs/phase5/tc3-reconciliation.md
wait_for: none
done_when: report: tc3-reconciliation prepped after r3
note: A re-take: take main in as the prep prompt says. main now holds R3 #317 (migrations 0288 to 0291: 0288_r3_warranty_claims, 0289_r3_warranty_claims_rls, 0290_r3_installed_base_rls, 0291_r3_warranty_ledger), #323, #324 (merge-union.py rewritten: run it before `git add`; it repeats a shared block ending, leaves an unsure hunk as a conflict with the reason, warns where both sides changed the same base lines, parses every resolved file and exits 1 on a failure; read every hunk it prints), #326 (audit and outbox writers insert in batches), and possibly #325 and #327 (tests and a workflow). The slice's migrations go after 0291, with journal times after main's. Carry every line of main's latest in each shared definer and check you redefine: R3 added to app.next_document_no() and document_sequences_doc_type_check; check app.platform_only_permissions(), app.file_purpose_grant(), files_purpose_check, the notification and activity checks against main's latest before keeping yours, and the matrix fixture's offsets against R3's. js-budget.json: keep main's entries (R3 raised /price-master to 252, /catalogue to 250, /inventory/serials/[id] to 243) and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern. Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. J3 (#329, 0292 to 0294) merges first and F4 is prepped in the lead's VM; this prep saves the work of the R3 merge, and a light re-take after J3 follows. Commit with the subject "report: tc3-reconciliation prepped after r3". TC3 is 51 commits behind (from before TC2 merged as #314, F2, J5 and R3): it builds on TC2, so take TC2's merged tables and routes as main has them and keep TC3's reconciliation on top; its migrations are 0285 to 0287 on its branch (two were edited in place in its fix round): renumber after 0291. TC3 redefines the platform-only keys: main's latest is TC2's 0284 (U2's 24 plus tally.connector.sync); keep every key and add TC3's. Finding 8 still waits for the owner; do not change its behaviour.

lane: 220
role: build
branch: feat/dr1-restore-drill
run_file: docs/runs/phase7/dr1-restore-drill.md
wait_for: none
done_when: report: dr1-restore-drill early check
note: briefed by the lead 30-11-2026 from main 747b63db. The script and its local proof; the scratch Supabase run and point-in-time recovery are the owner's.

lane: 221
role: build
branch: fix/outbox-tests-offline
run_file: none
wait_for: none
done_when: report: outbox-tests-offline
note: tests, from main 747b63db (no run file; slug outbox-tests-offline; the report is the done_when commit's body). Two follow-ups of #327 (lane 196's report) and one flake: (1) apps/web/tests/outbox-route.test.ts sends its publisher runs to the real QStash address with a test token; mock @upstash/qstash there as outbox-replay.test.ts does, so the web suite makes no outbound call, keeping what the test proves (the route's answer and what it left alone); (2) apps/web/tests/actions.test.ts drains with up to 100 publisher runs (review L7): call settleOutbox() instead where it only clears earlier events, keep a publisher run where the test proves delivery; (3) outbox-replay.test.ts:103 "sends a replayed event under a new deduplication id each time" failed twice then passed in J6's prep on a branch without #327: run the whole web security suite at least 5 times on your slot database and say whether it recurs on main; if it does, find the cause as lane 196 did (a test that fails before the fix), fix the cause, not a timeout. Checks: typecheck, lint of the folders edited, the web security suite. No vitest config change. Commit with the subject "report: outbox-tests-offline" and push; the lead opens the pull request.

lane: 223
role: fix
branch: feat/hp1-help
run_file: docs/runs/phase7/hp1-help.md
wait_for: review: hp1-help done
done_when: report: hp1-help fixes
note: The lead's triage of the review: fix all seven, with these settled: (1, high) `help.feedback.submit` declares its audit input so the words never reach `audit_logs` (the screen and the character count only), with a security-suite test that reads the audit row and finds no word of the feedback, and the same check on the event's payload; (2) the `?` key: the Converting workspace keeps its own key list; the Help button's listener yields to a screen that handles `?` itself (for example by the screen marking the event handled, or a registry of screens that own `?`), with a unit test, and the journey case kept; (3) the Executive's guide says what the system does: who sees costs and supplier rates is set per role in Admin › Roles, and the seed's roles (name them as the seed does); (4) the guide prints through the same path a quotation's PDF reaches a person today (the render worker and its file), so Chromium stays with the render route alone, ADR 0009 and DEPLOY §1 stay true, and `next.config.ts` ships Chromium to no new route; if that path is asynchronous, the panel says the guide is being prepared and offers the download when it is ready, with the copy in en.json; (5) each shared guide links only to screens every role it serves can open, or names the role beside a link; a unit test checks each guide's links against STAFF_MATRIX and nav.ts's requires; (6) a per-person daily cap on feedback in the command (a named default, 10 a day), refused with a catalogue sentence; (7) "Greet the customer politely by name" (no Hinglish in the guides). Then the checks as before and report: hp1-help fixes.

lane: 227
role: build
branch: fix/warranty-journey-order
run_file: none
wait_for: none
done_when: report: warranty-journey-order
note: tests, from main 9f08c388 (no run file; slug warranty-journey-order; the report is the done_when commit's body). R3's apps/web/e2e/warranty.spec.ts (on main since #317) fails by run order: `lists the claims by state` (`warranty-list`, one more row) and `shows the closed claim with no cost` (`warranty-claim-closed-gm`, the replacement `JWS-DL-V-C2` "With the supplier" in place of "With the customer") failed in J9's verify runs (desktop-light and desktop-dark) and passed in update runs. The spec is fullyParallel; the suspected cause is line 101 (`serial.locator('option', { hasText: `${j.validSerial}-` }).first()`), which can pick the seeded closed claim's replacement. Find the cause (run the spec's project on a fresh slot database repeatedly with --repeat-each and in several orders; seats run the journeys through the Linux image as preps do: fresh-db.sh on your own slot, then heavy.sh pnpm --filter web e2e:snap -- --project=<p> e2e/warranty.spec.ts), prove it fails before the fix, fix the cause (exact selection, each test's own rows, or serial mode with the reason), and keep R3's pictures unless the fix changes what they rightly show (then remake them in all three projects on fresh databases and verify). Checks: the spec in all three projects, typecheck, lint of apps/web/e2e. Commit with the subject "report: warranty-journey-order" and push; the lead opens the pull request.

lane: 230
role: review
branch: feat/au1-autonomy
run_file: docs/runs/phase6/au1-autonomy.md
wait_for: report: au1-autonomy done
done_when: review: au1-autonomy done
note: Tier A review (seat 1 built it). Weigh above all: Automatic runs only through a command as the agent principal, under RLS and its own permissions, with its spend cap and the kill switches honoured, never as a person or the workers principal; the sign-off re-checks the rule inside the command and only an Executive holds it; demotion by the nightly job (platform-only permission, ADR 0020) and on a person's reversal, audited, every Executive told; agent_run_traces masked before the model and before storage, readable only with audit.read, on the retention list, no app_reader beyond its policy; no cost, margin or rate reaches an agent, a trace or a report it reads; the eval workflow holds the key only as a secret, pinned by SHA, least permissions, a spend cap, and runs no code from a fork; the redefinitions (app.platform_only_permissions(), app.role_may_hold(), app.agent_configs_guard(), app.agent_actions_append_only(), the agent_actions insert policy) keep every line of main's latest; customer WhatsApp text stays untrusted input. Run the security suite and the agents journeys on your slot database. Write the findings into the run file's Review section, then commit "review: au1-autonomy done" and push.

lane: 233
role: review
branch: feat/au1-autonomy
run_file: docs/runs/phase6/au1-autonomy.md
wait_for: report: au1-autonomy fixes
done_when: review: au1-autonomy re-checked
note: Tier A re-check of the fix round (finding 1 was high): confirm 1 to 5 and 7 to 10 are fixed as the lead's triage in lane 231 settled them (6 stays, the owner's). Above all for 1: the new checks paths are equal in automerge.yml and checks-ok-lapse.yml (the test holds them equal), a pull request that changes only a prompt or an eval set is skipped without checks-ok (the workflow's MERGE_RULE run in the test), and nothing else a slice normally changes became a checks path by accident; for 2, the key reaches only the eval step and the install runs without build scripts or says why. Run the security suite and the agents journeys. Write the verdict under the Review section and commit "review: au1-autonomy re-checked" and push.

lane: 235
role: build
branch: fix/test-tags-no-aadhaar
run_file: none
wait_for: none
done_when: report: test-tags-no-aadhaar
note: tests, from main 1f35b227 (no run file; slug test-tags-no-aadhaar; the report is the done_when commit's body). main's CI failed once on packages/domain/tests/queries/search.test.ts:106 "finds a lead by the customer name": its random tag `t904767865242be0a10b4dc5d` held twelve digits in a row, which the runner's maskInputIdentity masks as an Aadhaar number (docs/07-security.md §5), so the name came back as `tXXXXXXXX5242…`. The same cause made #323's Tally card flake (fixed with apps/web/e2e/support/run-letters.ts). Fix the cause everywhere, not one file: find every test helper and test (packages/*/tests, packages/*/src/**/*.test.ts, apps/web/tests, apps/web/e2e) that builds names, villages, notes or other text a command takes from random hex, UUIDs, timestamps or run numbers, and make them unable to hold an Aadhaar-shaped run (twelve digits in any grouping, first 2 to 9; read the masker's rule): one shared helper per package where several files need it (for example a tag of letters only, or hex with digits mapped to letters as runLetters does), used by each. Prove it with a test of the helper (no output across many draws holds twelve digits; the masker leaves it unchanged) and by grepping that no test still builds such text from raw hex or UUIDs. Keep each test's meaning (unique per run, long enough to never resemble another). Checks: typecheck, lint of the folders edited, the db, domain and web security suites and the unit tests of each package touched, on your slot database. No config change. Commit with the subject "report: test-tags-no-aadhaar" and push; the lead opens the pull request.

lane: 238
role: build
branch: fix/test-phones-unique
run_file: none
wait_for: none
done_when: report: test-phones-unique
note: tests, from main d6a9e302 (no run file; slug test-phones-unique; the report is the done_when commit's body). main's CI failed on packages/domain/tests/commands/audit-trail.test.ts:98 "masks the phone of a new lead": it builds `${testPhone().slice(0, 6)} 3210` (five random digits and a fixed tail), which matched a customer another test made, so crm.lead.create answered customer_held_by_colleague. Fix the cause everywhere: find every test (packages/*/tests, packages/*/src/**/*.test.ts, apps/web/tests, apps/web/e2e) that builds a phone, GSTIN, consumer number or other matching key from a slice of a random value plus fixed digits, or from too few random digits to stay unique across a suite run, and give each a full-entropy value from the shared testPhone() (or a sibling helper in @shakti/db/testing beside testTag, if one is needed: for example a phone with a chosen last four digits and the rest random), keeping what each test asserts (here: the mask ends in 3210). Prove the helper's uniqueness over many draws in a unit test. If #334 (testTag) has merged, take main first; if not, do not depend on it. Checks: typecheck, lint of the folders edited, the db, domain and web security suites and the unit tests of each package touched, on your slot database. Commit with the subject "report: test-phones-unique" and push; the lead opens the pull request.

lane: 241
role: review
branch: feat/j7-whatsapp-documents
run_file: docs/runs/phase4/j7-whatsapp-documents.md
wait_for: report: j7-whatsapp-documents done
done_when: review: j7-whatsapp-documents done
note: Tier A review (seat 2 built it). Weigh above all: the model sees only the masked copy (never the original WhatsApp file, never another customer's); its output is a closed enum and a number, validated, and nothing it writes is acted on as text; the prompt labels the picture untrusted and the injection set covers a document carrying instructions; never filed against another customer or from a number not the customer's; below 0.85 or in the trial it waits; one ask per step per day; the classifier's spend capped and its cap flagged for the owner; documents.classify platform-only on system:workers through a definer that checks it (ADR 0020), and app.platform_only_permissions() keeps every key of main's latest; RLS fails closed on the three new tables; Reject removes the copy through the files path; the masked copy is a customer_document under J3's read rules. Run the security suite and the document-collection journey on your slot database. Write the findings into the run file's Review section, then commit "review: j7-whatsapp-documents done" and push.

lane: 244
role: review
branch: feat/j4-subsidy
run_file: docs/runs/phase4/j4-subsidy.md
wait_for: report: j4-subsidy done
done_when: review: j4-subsidy done
note: Tier A review (seat 1 built it). Weigh above all: every move of the two machines only through its command and its guard, each with its permission, as a person, never an agent or the platform; four eyes on a gate's approval; a rejection's reason kept in the append-only history; the sanctioned load locked at feasibility and refused to every role after, the lock column unwritable; a gate submitted only with the step's mandatory documents filed (J3's app.project_missing_documents()); RLS through the project fails closed, `own` through app.project_is_mine(); J1's hook opens the flow once and only for a PM Surya Ghar project; the subsidy queue under the viewer's permissions with EXPLAIN; no portal scraping, nothing invented as a scheme value; the wordsOf move breaks no other screen. Run the security suite and the subsidy journey on your slot database. Write the findings into the run file's Review section, then commit "review: j4-subsidy done" and push.

lane: 245
role: fix
branch: feat/dr1-restore-drill
run_file: docs/runs/phase7/dr1-restore-drill.md
wait_for: review: dr1-restore-drill done
done_when: report: dr1-restore-drill fixes
note: The lead's triage of the review: fix all seven, each with its test. Settled: (1) no password on any process's command line: export the scrub values into the environment of the one process that reads them (a subshell with `export`, or pass them on stdin), never as arguments to env or any other program, and the test reads /proc's cmdline of every child it starts; (2) point-in-time recovery restores into a NEW project only: the page names Supabase's "Restore to new project" path and says in bold never to use the restore that rewinds production; the script's --pitr refuses production's ref as before; (3) --source reads with production's app_backup login (read-only, bypasses RLS for the counts; its password is in the backup secret the owner holds), never the postgres/migrator address, and the page says so; (4) the owner's run is complete and keeps every production secret in hidden prompts typed by the owner (the login roles' passwords on the scratch project set by the script from hidden prompts, the sign-in site's secrets entered by the owner in Vercel's preview project or a local `next start` against the scratch project, as DEPLOY §1 step 4 d and §4 say), the lead never sees one; (5) every parser splits an address at the same `@` libpq does, and an address with an unencoded `@` in the password is refused with a plain sentence; (6) pg_run clears PGHOSTADDR, PGSERVICE, PGSERVICEFILE, PGPORT, PGDATABASE, PGUSER and PGPASSFILE for every tool it runs, and an IP literal or a non-Supabase host needs --scratch; (7) step 3 fails when pg_restore exits 1 with no error read, and when the tables restored with data are fewer than the listing's TABLE DATA entries. Do not change the Review section's statuses. Checks as before (restore-drill-test.sh on a migrated slot database, format:check) and report: dr1-restore-drill fixes.

lane: 248
role: review
branch: feat/j7-whatsapp-documents
run_file: docs/runs/phase4/j7-whatsapp-documents.md
wait_for: report: j7-whatsapp-documents fixes
done_when: review: j7-whatsapp-documents re-checked
note: Tier A re-check of the fix round (H1 was high): confirm H1, M1, M2 and L1 to L5 and L7 are fixed as the lead's triage in lane 243 settled them (H2 and L6 are the lead's at the merge). Above all: open a waiting identity paper as a Project Manager and find its audit row (who, intake, kind, company; no picture, no number); a Field Engineer on the project who is not the customer's owner cannot file; every unclassified failure path ends as "not sure" and waits (no redelivery loop); the threshold decided on the unrounded value and held again in the definer. Run the security suite and the document-collection journey. Write the verdict under the Review section and commit "review: j7-whatsapp-documents re-checked" and push.

lane: 249
role: fix
branch: feat/dr1-restore-drill
run_file: docs/runs/phase7/dr1-restore-drill.md
wait_for: review: dr1-restore-drill re-checked
done_when: report: dr1-restore-drill fixes 2
note: The re-check's R1 to R4, each with its test where code changes: (R1) the address checks (check_address for the target and the source) run before step 1 and before any record is written, so a malformed address is refused with nothing written and nothing printed; (R2) --set-passwords refuses a target that is any known hosted project of the BOS (dev's, staging's and production's refs, read from where the repository names them) and needs --scratch; (R3) the owner's step 7 keeps only the local `next start` path (BOS_ENVIRONMENT=local is refused on Vercel), and says why; (R4) the owner's steps say to run psql's \password under `winpty` in Git Bash on Windows (or from PowerShell), and that the steps are to be tried once with the lead on a call before the real drill. Do not change the Review section's statuses. Checks as before (restore-drill-test.sh on a migrated slot database, format:check, check-doc-links.py) and report: dr1-restore-drill fixes 2.

lane: 254
role: prep
branch: feat/j6-qc-costs
run_file: docs/runs/phase4/j6-qc-costs.md
wait_for: none
done_when: report: j6-qc-costs prepped after 339
note: A re-take: take main in as the prep prompt says. main is `06d9c373` and holds, since your prep after R3: J3 #329 (0292 to 0294; the customer documents: it added to files_purpose_check, app.file_purpose_grant() and the documents objects), LT1 #333 (tools/load, a workflow), FN3 #335 (0295 and 0296; it added finance.reminders.process to app.platform_only_permissions()), #334 (testTag() and inLetters() in @shakti/db/testing: any test of the slice that builds text from random hex or UUIDs uses them, since twelve digits are masked as Aadhaar), #331 (0297: app_backup grants on messaging_partitions), #336 (testPhoneEnding() and testGstin(): any test phone or GSTIN of the slice uses them), DR1 #338 (tools/ops), and #339 (0298_lead_search_indexes, 0299_lead_search_scored: app.lead_search_ids() and three search indexes). The slice's migrations go after 0299, with journal times after main's (FN4 #337, 0300 and 0301, may merge first in the morning: then a light re-take moves them by two). Carry every line of main's latest in each shared definer and check you redefine (app.platform_only_permissions(), app.role_may_hold(), app.file_purpose_grant(), files_purpose_check, app.next_document_no(), document_sequences_doc_type_check, the notification and activity checks, the matrix fixture's offsets), and grep BOS_PREFIXES and CLIENT_SCOPES for a key used twice. js-budget.json: keep main's entries and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern; raise by 1 kB any page within 0.1 kB of its budget (CI measures slightly more). Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. J6's prep after R3 saw outbox-replay.test.ts:103 fail twice then pass (a branch without #327's per-file settle); main has #327 and #330 now, so say whether it holds. J6 follows F4 in the queue. Commit with the subject "report: j6-qc-costs prepped after 339".

lane: 261
role: prep
branch: feat/tc4-connector-updates
run_file: docs/runs/phase5/tc4-connector-updates.md
wait_for: none
done_when: report: tc4-connector-updates prepped after 339
note: (The lead read J6's blocked prep, lane 254: accepted as prepped; the audit failure is the new glob advisory, answered by #340.) A re-take: take main in as the prep prompt says. main is `06d9c373` and holds, since your prep after R3: J3 #329 (0292 to 0294; the customer documents: it added to files_purpose_check, app.file_purpose_grant() and the documents objects), LT1 #333 (tools/load, a workflow), FN3 #335 (0295 and 0296; it added finance.reminders.process to app.platform_only_permissions()), #334 (testTag() and inLetters() in @shakti/db/testing: any test of the slice that builds text from random hex or UUIDs uses them, since twelve digits are masked as Aadhaar), #331 (0297: app_backup grants on messaging_partitions), #336 (testPhoneEnding() and testGstin(): any test phone or GSTIN of the slice uses them), DR1 #338 (tools/ops), and #339 (0298_lead_search_indexes, 0299_lead_search_scored: app.lead_search_ids() and three search indexes). The slice's migrations go after 0299, with journal times after main's (FN4 #337, 0300 and 0301, may merge first in the morning: then a light re-take moves them by two). Carry every line of main's latest in each shared definer and check you redefine (app.platform_only_permissions(), app.role_may_hold(), app.file_purpose_grant(), files_purpose_check, app.next_document_no(), document_sequences_doc_type_check, the notification and activity checks, the matrix fixture's offsets), and grep BOS_PREFIXES and CLIENT_SCOPES for a key used twice. js-budget.json: keep main's entries and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern; raise by 1 kB any page within 0.1 kB of its budget (CI measures slightly more). Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. Lessons from F4's, TC3's and J6's preps: taking main's js-budget.json whole drops the slice's own page entries (put them back); a definer the slice redefines may have gained a line on main with no conflict marker (app.file_purpose_grant() lost J3's customer_document line in F4 and J6, app.platform_only_permissions() lost FN3's finance.reminders.process in TC3); the audit labels may hold a field twice (J6's stepKey); a test example on main may name a table the slice builds. `pnpm audit` fails on every branch on GHSA-qxr8-q827-836c, which #340 answers: treat the audit step as answered and change no package or checks file. TC4's migrations are 0292 to 0294 on its branch: renumber after 0299. It adds .github/workflows/tally-connector-release.yml (a checks file; keep it as reviewed). apps/tally-connector has its own unit tests: run them. TC4 follows D2 in the queue. Commit with the subject "report: tc4-connector-updates prepped after 339".

lane: 264
role: prep
branch: feat/tc4-connector-updates
run_file: docs/runs/phase5/tc4-connector-updates.md
wait_for: report: tc4-connector-updates prep blocked
done_when: report: tc4-connector-updates prepped after 339
note: continue the prep from where it stopped. The lead read the blocked report: both audit advisories are main's and every branch's, not the merge's. The glob one is answered by #340; the critical cross-spawn one (GHSA-ghv9-86vm-4v8m, 7.0.6 reached only through the field app's Expo, Metro and jest tooling) waits for the owner's go-ahead on a cross-spawn ^7.1.2 override, which the lead adds to #340 once given. Change no package or checks file: treat the audit step as answered. Your merge is accepted (0300 to 0302; testTag() in the release test and the outage rehearsal; /admin/integrations under 246). Go on with the journeys and the Linux baselines on all three projects as the prep prompt says (fresh-db.sh shakti-pg-tc4-connector-updates 54331 before each run, update with --update-snapshots=changed, then verify on a second fresh database); watch tally-releases.spec.ts:77, which was flaky at the prep after R3, and say whether it holds; open every changed picture and say which changed and why. Then the entry's remaining lines and commit "report: tc4-connector-updates prepped after 339".

lane: 267
role: prep
branch: feat/dp1-privacy-rights
run_file: docs/runs/phase7/dp1-privacy-rights.md
wait_for: none
done_when: report: dp1-privacy-rights prepped after 339
note: A re-take: take main in as the prep prompt says. main is `06d9c373` and holds, since the branch was made from R3's main: J3 #329 (0292 to 0294; the customer documents: it added to files_purpose_check, app.file_purpose_grant() and the documents objects), LT1 #333 (tools/load, a workflow), FN3 #335 (0295 and 0296; it added finance.reminders.process to app.platform_only_permissions()), #334 (testTag() and inLetters() in @shakti/db/testing: any test of the slice that builds text from random hex or UUIDs uses them, since twelve digits are masked as Aadhaar), #331 (0297: app_backup grants on messaging_partitions), #336 (testPhoneEnding() and testGstin(): any test phone or GSTIN of the slice uses them), DR1 #338 (tools/ops), and #339 (0298_lead_search_indexes, 0299_lead_search_scored: app.lead_search_ids() and three search indexes). The slice's migrations go after 0299, with journal times after main's (FN4 #337, 0300 and 0301, may merge first in the morning: then a light re-take moves them by two). Carry every line of main's latest in each shared definer and check you redefine (app.platform_only_permissions(), app.role_may_hold(), app.file_purpose_grant(), files_purpose_check, app.next_document_no(), document_sequences_doc_type_check, the notification and activity checks, the matrix fixture's offsets), and grep BOS_PREFIXES and CLIENT_SCOPES for a key used twice. js-budget.json: keep main's entries and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern; raise by 1 kB any page within 0.1 kB of its budget (CI measures slightly more). Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. This is DP1's first prep (built from 4534c16e, reviewed, re-checked, R1 fixed in its fixes 2; nothing blocks). Lessons from the preps after #339 (F4, TC3, J6, H3, D2, TC4): taking main's js-budget.json whole drops the slice's own page entries (put them back); a definer the slice redefines may have gained a line on main with no conflict marker (app.file_purpose_grant() lost J3's customer_document line in F4 and J6, app.platform_only_permissions() lost FN3's finance.reminders.process in TC3); the audit labels may hold a field twice (J6's stepKey); journey seed numbers may collide (TC3 moved its orders off FN3's 9111 to 9113). `pnpm audit` fails on every branch on two advisories (glob GHSA-qxr8-q827-836c, answered by #340; cross-spawn GHSA-ghv9-86vm-4v8m, waiting for the owner): treat the audit step as answered and change no package or checks file. Renumber DP1's migrations (0292 to 0298 on its branch) after 0299. DP1 redefines files_purpose_check, app.platform_only_permissions() and app.role_may_hold() (keep every line of main's latest, J3's purposes and FN3's finance.reminders.process included, and add DP1's); HP1 and AU1 merge before DP1 and redefine the same objects, so a light re-take after them carries their lines. DP1 must not touch SR1 part two's files (sessions, mobile_devices sign-out). Run the privacy journeys (37 at the build) with the others. Commit with the subject "report: dp1-privacy-rights prepped after 339".

lane: 270
role: fix
branch: feat/tc3-reconciliation
run_file: docs/runs/phase5/tc3-reconciliation.md
wait_for: none
done_when: report: tc3-reconciliation finding 8
note: The owner's decision on review finding 8 (01-12-2026): a referral partner's commission is released, and finance.order.paid emitted, only when Tally receipts pay what the order owes after credit notes; a credit note alone never releases it. Change app.recon_commission() and settleOrder() accordingly (TC3's own migration that defines them, edited as written since TC3 has not merged: say which), with tests: the review's case (₹1,00,000 order, ₹90,000 received, ₹10,000 credit note: nothing released, no event), receipts that pay the rest after a credit note (released once, the event once), and receipts alone (as before). Update the design's follow-up and "For the owner" lines and finding 8's status in the run file. Your worktree for this lane is separate from lane 267's (DP1's prep): use your second slot database, never both on one. Do not take main in (the lead's re-take does). Checks: typecheck, the folders' lint, the unit tests, the db and domain security suites on a fresh slot database, format:check. Commit "report: tc3-reconciliation finding 8" and push.
