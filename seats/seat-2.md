seat: 2
max_agents: 0
updated: 01-12-2026 08:27 UTC
note: END OF DAY 01-12-2026: start no new lane; the owner closes this session. protocol v2 (seats/readme.md); the seven-day push, 27-11 to 03-12-2026. Start lanes in the order listed.

lane: 91
role: build
branch: feat/h3-stock-counts
run_file: docs/runs/phase3/h3-stock-counts.md
wait_for: none
done_when: report: h3-stock-counts done
note: continue. The lead read the early check (27-11 17:05 UTC): accepted, decisions 1 to 7 included. Go on to the screens (list, the one-hand counting screen, the review), the count sheet and the journeys; a plain input for serials until U2's scan field merges. (moved from seat 3: no commit for two hours)

lane: 92
role: build
branch: feat/j3-documents
run_file: docs/runs/phase4/j3-documents.md
wait_for: none
done_when: report: j3-documents done
note: continue. The lead read the early check (27-11 20:35 UTC): accepted, assumptions included. Build the not-done list (actions, the Documents tab, Account 360's section, Settings, the journey, SECURITY and phase4 Built). J1 merges first: when it has, take main in and add the foreign key to projects and app.project_missing_documents() over your definer (your integration note). (moved from seat 3: no commit for two hours)

lane: 94
role: fix
branch: fix/calling-hours-clock
run_file: docs/runs/phase3/calling-hours-clock.md
wait_for: none
done_when: report: calling-hours-clock fixes
note: the one fix round: M1, L1, L2, L3 as the lead's triage at the end of the Review section says; record M2 as the lead named it. (moved from seat 3: no commit for two hours)

lane: 95
role: fix
branch: feat/r3-warranty
run_file: docs/runs/phase3/r3-warranty.md
wait_for: none
done_when: report: r3-warranty fixes
note: the one fix round: findings 1 to 9 and 12 as the lead's triage at the end of the Review section says. Finding 1 (high) first. (moved from seat 3: no commit for two hours)

lane: 96
role: fix
branch: feat/tc2-tally-ingest
run_file: docs/runs/phase5/tc2-tally-ingest.md
wait_for: none
done_when: report: tc2-tally-ingest fixes
note: the one fix round: M1, M2, M3, M5, L1 to L5, L7, L8 as the lead's triage at the end of the Review section says. (moved from seat 3: no commit for two hours)

lane: 4
role: build
branch: feat/u2-purchase-orders
run_file: docs/runs/phase3/u2-purchase-orders.md
wait_for: none
done_when: report: u2-purchase-orders early check
note: Tier A; stop at the early check.

lane: 11
role: review
branch: feat/h2-reservations
run_file: docs/runs/phase3/h2-reservations.md
wait_for: report: h2-reservations done
done_when: review: h2-reservations done
note: Tier A. Attack the definers' lock order, oversell under concurrent confirmation, a count leaking to a Lead Converter (DTO, route, event, notification), and the stock_move redefinition against main's latest.

lane: 19
role: build
branch: feat/j2-loans
run_file: docs/runs/phase4/j2-loans.md
wait_for: none
done_when: report: j2-loans early check
note: Tier A; stop at the early check.

lane: 22
role: review
branch: feat/f1-field-foundation
run_file: docs/runs/phase4/f1-field-foundation.md
wait_for: report: f1-field-foundation done
done_when: review: f1-field-foundation done
note: Tier A. Attack token rotation and reuse under concurrency, tokens in logs or Sentry, the version gate, and the mobile bearer's request context.

lane: 28
role: build
branch: feat/tc1-tally-connector
run_file: docs/runs/phase5/tc1-tally-connector.md
wait_for: none
done_when: report: tc1-tally-connector early check
note: Tier A; stop at the early check. The owner approved postject and WinSW: see the brief addendum; install nothing yourself.

lane: 35
role: review
branch: feat/x4-stock-reasons
run_file: docs/runs/phase3/x4-stock-reasons.md
wait_for: report: x4-stock-reasons done
done_when: review: x4-stock-reasons done
note: Tier A. Confirm the redefinition of app.stock_move() differs from migration 0231 only in the brief's points (the grant mapping, the serial moves, the line's customer fields, and addendum 2's reversible flag; mark addendum 2 a finding if missing); run H1's ledger suite.

lane: 38
role: review
branch: feat/r3-warranty
run_file: docs/runs/phase3/r3-warranty.md
wait_for: report: r3-warranty done
done_when: review: r3-warranty done
note: Tier A. Attack cost columns per role, serial state and bin in step, IST warranty dates.

lane: 45
role: build
branch: feat/j2-loans
run_file: docs/runs/phase4/j2-loans.md
wait_for: none
done_when: report: j2-loans done
note: continue. The lead read the early check (27-11 15:45 UTC): accepted, decisions 1 to 7 included. The journey uses a General Manager (Accounts holds no crm.account.write; who records loans is a question for the client, the lead records it). Build notify_owner on rejection in this lane (notice type, worker, sentence). Then the screens, the module documents and EXPLAIN on seeded volume.

lane: 46
role: build
branch: feat/u2-purchase-orders
run_file: docs/runs/phase3/u2-purchase-orders.md
wait_for: none
done_when: report: u2-purchase-orders done
note: continue. The lead read the early check (27-11 15:50 UTC): accepted, the seven-table design and the decisions included. Receipt reversal: X4 gains a reversible flag per reason (its addendum 2); your opening migration also sets receipt's reversible true. Build the screens, the PDF and the scan field now; take main in and add the opening once X4 has merged; if X4 has not merged when only that remains, report done with it named, and the lead adds it at integration.

lane: 47
role: build
branch: feat/tc1-tally-connector
run_file: docs/runs/phase5/tc1-tally-connector.md
wait_for: none
done_when: report: tc1-tally-connector done
note: continue. The lead read the early check (27-11 16:10 UTC): accepted, assumptions 1 to 13 and 16 included; the spike script may import the reader by path. Now (a) add an optional ledgerBalances list (party ledger GUID, name, closing balance, as of) to the snapshot contract in packages/contracts/src/api/connector.ts and send the Sundry Debtors closing balances with each daily snapshot (dealer outstanding, your point 3); (b) the lead added esbuild as a dev dependency: drop the eslint-disable and import it normally (point 14); (c) add the fence block for apps/tally-connector to eslint.config.mjs like apps/voice-agent's (point 15, a checks change the owner labels). Then the final checks and report done.

lane: 54
role: review
branch: feat/f1-field-foundation
run_file: docs/runs/phase4/f1-field-foundation.md
wait_for: report: f1-field-foundation fixes
done_when: review: f1-field-foundation re-check done
note: re-check of the fix diff only (the review found a critical): confirm findings 1, 2, 3, 5 to 8 fixed with tests, and the packages wired with no token, phone or identity number reaching Sentry. Commit the result as review: f1-field-foundation re-check done.

lane: 59
role: review
branch: feat/h2-reservations
run_file: docs/runs/phase3/h2-reservations.md
wait_for: report: h2-reservations fixes
done_when: review: h2-reservations re-check done
note: re-check of the fix diff only (the review found a high): confirm the nine fixes with their tests, especially the lock order (1) and the lapse (2); commit review: h2-reservations re-check done.

lane: 62
role: fix
branch: feat/j2-loans
run_file: docs/runs/phase4/j2-loans.md
wait_for: none
done_when: report: j2-loans fixes
note: the one fix round: M1, L1, L2, L3, L5, L6, L7 as the lead's triage at the end of the Review section says.

lane: 63
role: fix
branch: feat/u2-purchase-orders
run_file: docs/runs/phase3/u2-purchase-orders.md
wait_for: none
done_when: report: u2-purchase-orders fixes
note: the one fix round, as the lead's triage at the end of the Review section says. X4 merged (#298, main bdf82df4): take main in first (a merge commit; your migrations move after 0240 with journal times after main's; node tools/integration/renumber-migrations.mjs origin/main <your pre-merge sha> after pnpm install), then the receipt opening per addendum 2 and X4's final comment block.

lane: 65
role: fix
branch: feat/tc1-tally-connector
run_file: docs/runs/phase5/tc1-tally-connector.md
wait_for: none
done_when: report: tc1-tally-connector fixes
note: the one fix round: all ten findings as the lead's triage at the end of the Review section says. Finding 1 (high) first.

lane: 73
role: fix
branch: feat/tc1-tally-connector
run_file: docs/runs/phase5/tc1-tally-connector.md
wait_for: none
done_when: report: tc1-tally-connector fixes 2
note: a short second round for the re-check's findings 11 and 12, as the lead's triage at the end of the Review section says; report as report: tc1-tally-connector fixes 2.

lane: 75
role: prep
branch: feat/tc1-tally-connector
run_file: docs/runs/phase5/tc1-tally-connector.md
wait_for: none
done_when: report: tc1-tally-connector prepped
note: prep for the lead's integration (owner, 27-11-2026): readme's prep prompt. TC1 has no migration; take main in, run every integrate.sh part but e2e, and the connector workspace's own tests.

lane: 83
role: fix
branch: feat/u2-purchase-orders
run_file: docs/runs/phase3/u2-purchase-orders.md
wait_for: none
done_when: report: u2-purchase-orders fixes 2
note: a second round for the re-check's R1, R2, R3, R4, R5, R7, R8 as the lead's triage at the end of the Review section says (R2: the PDF through the render worker). Report as report: u2-purchase-orders fixes 2.

lane: 87
role: review
branch: feat/fn1-proformas
run_file: docs/runs/phase5/fn1-proformas.md
wait_for: report: fn1-proformas fixes
done_when: review: fn1-proformas re-check done
note: re-check of the fix diff only (the review found two highs): the redefinitions against main's latest (label_sheet kept; the loan gate answering the platform), and 3 to 11 with tests.

lane: 103
role: fix
branch: feat/j3-documents
run_file: docs/runs/phase4/j3-documents.md
wait_for: docs(runs): j3-documents, the lead's triage of the review
done_when: report: j3-documents fixes
note: the one fix round: H1 (all four parts), M1, L1, L2, L3 and L4 as the lead's triage at the end of the Review section says. H1 first. H2 is the merge's, not yours; do not take main in.

lane: 104
role: prep
branch: feat/tc2-tally-ingest
run_file: docs/runs/phase5/tc2-tally-ingest.md
wait_for: report: tc2-tally-ingest fixes
done_when: report: tc2-tally-ingest prepped
note: the lead read the fix round's diff and accepted it. main now holds TC1 (#303, apps/tally-connector, the moved Tally XML parsing) and J2 (#300, migrations 0243 to 0246). packages/contracts/src/api/connector.ts changed on both sides: keep TC1's and add TC2's held rows (TallyHeldRow, TALLY_HELD_REASONS, held on the batch answer), and run apps/tally-connector's tests (its ConnectorAnswers must still read an answer with held). TC2 widens roles_key_check and app.platform_only_permissions(): each carries every line of main's latest. finance.read merges with FN1's when FN1 lands.

lane: 106
role: fix
branch: feat/h3-stock-counts
run_file: docs/runs/phase3/h3-stock-counts.md
wait_for: docs(runs): h3-stock-counts, the lead's triage of the review
done_when: report: h3-stock-counts fixes
note: the one fix round: H1 parts (1) and (3), M1, L1 and L2 as the lead's triage at the end of the Review section says. No role gets a new permission in this round (the owner's questions A and B are open). Do not take main in.

lane: 112
role: fix
branch: feat/h3-stock-counts
run_file: docs/runs/phase3/h3-stock-counts.md
wait_for: docs(runs): h3-stock-counts, the owner's answers to questions A and B
done_when: report: h3-stock-counts owner answers
note: build the addendum "the owner's answers to questions A and B" at the end of the Review section (the counting permission inventory.count.record, and blind counting by restrictive policies for counters without adjust). Commit with the subject "report: h3-stock-counts owner answers". Do not take main in.

lane: 114
role: fix
branch: feat/h3-stock-counts
run_file: docs/runs/phase3/h3-stock-counts.md
wait_for: docs(runs): h3-stock-counts, the lead's triage of the addendum's re-check
done_when: report: h3-stock-counts addendum fixes
note: L1 to L4 of the addendum's re-check, as the lead's triage at the end of the Review section says. C1 is the integration's, not yours. Do not take main in.

lane: 119
role: prep
branch: feat/fn1-proformas
run_file: docs/runs/phase5/fn1-proformas.md
wait_for: none
done_when: report: fn1-proformas prepped after j1
note: a full prep after J1 (#307, migrations 0253 to 0259) and F1 (#306, 0247 to 0252): take main in again as the prep prompt says, migrations after 0259 (others wait with 0247 onward: whoever merges later renumbers again), every integrate.sh part, then the journeys and the Linux baselines per project (the readme's prep prompt, owner 28-11-2026). FN1 redefines app.order_loan_gate() (J2 body plus finance.milestones.process:all), app.platform_only_permissions() (now with J1 projects.draft), app.next_document_no() and document_sequences_doc_type_check (now with J1 project series): each carries every line of main latest plus FN1 own. Commit with the subject "report: fn1-proformas prepped after j1".

lane: 120
role: build
branch: feat/j5-scheduling
run_file: docs/runs/phase4/j5-scheduling.md
wait_for: docs(runs): j5-scheduling brief
done_when: report: j5-scheduling early check
note: none

lane: 121
role: build
branch: feat/j5-scheduling
run_file: docs/runs/phase4/j5-scheduling.md
wait_for: report: j5-scheduling early check
done_when: report: j5-scheduling done
note: continue. The lead accepts assumptions 1 to 11. @dnd-kit/core 6.3.1 and maplibre-gl 6.18.0 are now in apps/web/package.json and the lockfile (the lead's commit c0ff052c, the owner's question 12 list): pull, run pnpm install --frozen-lockfile in your worktree first, and use only those two. Build the rest of the brief: the board's queries with EXPLAIN (ANALYZE) at 30 engineers x 7 days x 6 visits, the server actions, /projects/schedule (day and week by engineer or crew, drag and drop plus a keyboard path for every move, the unassigned queue, Unavailability, the map behind schedule_map, lazy-loaded with the drag layer), the tile URL's variable in turbo.json and .env.example with no key (turbo.json is a checks file: say so in the report), the new page's js-budget entry as measured, the journey's spec (you cannot run it on a seat; say so: the prep runs it), and phase4 §7.2's Built record. pnpm format:check before the report.

lane: 124
role: prep
branch: feat/u2-purchase-orders
run_file: docs/runs/phase3/u2-purchase-orders.md
wait_for: none
done_when: report: u2-purchase-orders prepped after j1
note: a full prep after J1 (#307, 0253 to 0259) and F1 (#306, 0247 to 0252), after lane 123 (one prep at a time): take main in again as the prep prompt says, migrations after 0259 (others wait with 0260 onward). U2 redefines app.next_document_no() and document_sequences_doc_type_check (main: J1's project series), app.platform_only_permissions() (main: J1 projects.draft), app.file_purpose_grant() and files_purpose_check (main: Q1's label_sheet in 0241 and 0242) and the notification checks (main: J2 loan_rejected, J1 project_order_cancelled): each carries every line of main's latest plus U2's own. Commit with the subject "report: u2-purchase-orders prepped after j1".

lane: 132
role: fix
branch: feat/j5-scheduling
run_file: docs/runs/phase4/j5-scheduling.md
wait_for: docs(runs): j5-scheduling, the lead's triage of the review
done_when: report: j5-scheduling fixes
note: the one fix round: M1 to M6 and L1 to L7 as the lead's triage at the end of the Review section says. Do not take main in (the prep does). pnpm format:check before the report.

lane: 142
role: fix
branch: feat/j5-scheduling
run_file: docs/runs/phase4/j5-scheduling.md
wait_for: docs(runs): j5-scheduling, the lead's triage of the blocked prep
done_when: report: j5-scheduling fixes 2
note: a short second fix round: items 1 and 2 of the lead's triage of the blocked prep at the end of the run file. The branch already has main (H2, FN1) merged and the migrations at 0269 to 0271: keep them; do not take main in again. pnpm format:check before the report. Commit the report with the subject "report: j5-scheduling fixes 2".

lane: 143
role: prep
branch: feat/j5-scheduling
run_file: docs/runs/phase4/j5-scheduling.md
wait_for: report: j5-scheduling fixes 2
done_when: report: j5-scheduling prepped after fixes 2
note: the prep again after the second fix round. Take main in again if it moved (HR1 #310 may have merged: migrations after its 0271, the catalogue pictures from main), renumber, rerun every integrate.sh part, then the journeys on all three projects. Commit with the subject "report: j5-scheduling prepped after fixes 2".

lane: 146
role: fix
branch: feat/h3-stock-counts
run_file: docs/runs/phase3/h3-stock-counts.md
wait_for: docs(runs): h3-stock-counts, the lead's triage of the blocked prep
done_when: report: h3-stock-counts fixes 3
note: a fix round: items 1 to 6 of the lead's triage of the blocked prep at the end of the run file. The branch already has main (HR1) merged and the migrations at 0272 to 0274: keep them; do not take main in again. pnpm format:check before the report. Commit the report with the subject "report: h3-stock-counts fixes 3".

lane: 147
role: prep
branch: feat/h3-stock-counts
run_file: docs/runs/phase3/h3-stock-counts.md
wait_for: report: h3-stock-counts fixes 3
done_when: report: h3-stock-counts prepped after fixes 3
note: the prep again after the fix round. Take main in again if it moved (U2 #311 may have merged: migrations after its 0280), renumber, rerun every integrate.sh part, then the journeys on all three projects (the catalogue pictures from main, then remade with H3's count items). Commit with the subject "report: h3-stock-counts prepped after fixes 3".

lane: 155
role: prep
branch: feat/j5-scheduling
run_file: docs/runs/phase4/j5-scheduling.md
wait_for: none
done_when: report: j5-scheduling prepped after u2
note: a re-take: the branch was prepped after fixes 2 on HR1's main (0272 to 0274). Take main in as the prep prompt says: main is at ea57a87f (U2 #311, migrations 0272 to 0280, after HR1 0269 to 0271); F2 may merge before you finish, so take main as it is when you start. The slice's migrations go after main's last, with journal times after main's. Carry every line of main's latest in each shared definer and check you redefine: app.platform_only_permissions() now has U2's procurement.reorder.draft and procurement.po.print (24 keys, U2's 0273); the notification checks have U2's types; app.file_purpose_grant() and files_purpose_check have FN1's proforma_pdf and U2's purchase order PDF purpose. After the union check for lost closing braces and doubled lines (every prep today found some), and the matrix fixture's offsets against HR1's (0xb0 to 0xbb, id(0x0701)) and U2's (0x90 to 0x94, 0xa0). js-budget.json: keep main's entries and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern. Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. HR1 is on main: its hr.leave.approved hook into unavailability stays a named follow-up. Commit with the subject "report: j5-scheduling prepped after u2".

lane: 158
role: prep
branch: feat/j3-documents
run_file: docs/runs/phase4/j3-documents.md
wait_for: none
done_when: report: j3-documents prepped after u2
note: after lane 155 (one prep at a time). A re-take: the branch was prepped on HR1's main (0272 to 0274). Take main in as the prep prompt says: main is at ea57a87f (U2 #311, migrations 0272 to 0280, after HR1 0269 to 0271); F2 may merge before you finish, so take main as it is when you start. The slice's migrations go after main's last, with journal times after main's. Carry every line of main's latest in each shared definer and check you redefine: app.platform_only_permissions() now has U2's procurement.reorder.draft and procurement.po.print (24 keys, U2's 0273); the notification checks have U2's types; app.file_purpose_grant() and files_purpose_check have FN1's proforma_pdf and U2's purchase order PDF purpose. After the union check for lost closing braces and doubled lines (every prep today found some), and the matrix fixture's offsets against HR1's (0xb0 to 0xbb, id(0x0701)) and U2's (0x90 to 0x94, 0xa0). js-budget.json: keep main's entries and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern. Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. J3 redefines app.file_purpose_grant() and files_purpose_check: main's latest is U2's, with FN1's proforma_pdf and U2's purchase order PDF; carry them plus customer_document. Commit with the subject "report: j3-documents prepped after u2".

lane: 165
role: build
branch: feat/fn4-stock-valuation
run_file: docs/runs/phase5/fn4-stock-valuation.md
wait_for: none
done_when: report: fn4-stock-valuation early check
note: Tier A; stop at the early check. A new slice (Phase 5 wave 2), branched from main 4a0309a3 (TC2 merged; migrations to 0284).

lane: 166
role: build
branch: feat/fn4-stock-valuation
run_file: docs/runs/phase5/fn4-stock-valuation.md
wait_for: report: fn4-stock-valuation early check
done_when: report: fn4-stock-valuation done
note: continue to done. The lead read the early check: the eight assumptions stand (finance.recon.write with finance.cost.read and inventory.stock.read; YYYY-MM in, month_end stored; the definer for the version rule; the connector source left for TC4). Two points: (1) the action and screen read values only through the two queries, and the page's screenAccess() asks finance.cost.read as well as the screen's own grant, so no DTO with a value reaches a person without it; add a journey case where a person without finance.cost.read is refused the page. (2) J5 (#315, migrations 0285 to 0287) is likely to merge before you finish: your migrations will move at integration, so do not renumber now. Commit the done report with the subject "report: fn4-stock-valuation done".

lane: 170
role: review
branch: feat/tc3-reconciliation
run_file: docs/runs/phase5/tc3-reconciliation.md
wait_for: report: tc3-reconciliation done
done_when: review: tc3-reconciliation done
note: Tier A. The brief's review checklist, and attack: a payment applied twice (a replayed batch, the event delivered twice, two matchers at once with skip locked); a link or payment past what a milestone owes, or on another company's or another order's milestone; the undo of a tombstoned or altered voucher taking back exactly what it applied (milestones, the order's moves, the commission); a purchase voucher or supplier rate reaching any DTO, view, event or audit value without procurement.rate.read; the definers' caller checks (platform vs person) and search_path; main's platform-only keys all kept in the redefinition; the two emits added to TC2's ingest; paid and closed no longer terminal in FN1's and S2's machines.

lane: 172
role: review
branch: feat/f4-attendance-expenses
run_file: docs/runs/phase4/f4-attendance-expenses.md
wait_for: report: f4-attendance-expenses done
done_when: review: f4-attendance-expenses done
note: moved from seat 4 (lane 168), which built F4: a seat never reviews a slice it built. Run it beside lane 170 (two agents at most). Tier B. The brief's review checklist, and attack: the mobile bearer on presign and complete (device revoked, person disabled, another company's purpose, a staff session's file reached with a bearer); strict same-origin on the session path; the selfie's 90 days (the sweep and who reads the file, both pools); a retried push creating a second event or claim; the claim machine's submit by another person; the geofence never refusing.

lane: 175
role: prep
branch: feat/h3-stock-counts
run_file: docs/runs/phase3/h3-stock-counts.md
wait_for: none
done_when: report: h3-stock-counts prepped after j5
note: A re-take: take main in as the prep prompt says. main is at e09d6aa8: F2 #312 (0281, 0282), TC2 #314 (0283, 0284), J5 #315 (0285 to 0287) and the four-part lint #316 (pnpm lint is now tools/lint/run.mjs; integrate.sh calls it). R3 (0288 to 0291) is integrated and waits for the owner's checks-ok; do not wait for it. The slice's migrations go after 0287, with journal times after main's. Carry every line of main's latest in each shared definer and check you redefine: app.platform_only_permissions() is now TC2's 0284 (U2's 24 keys plus tally.connector.sync); check app.file_purpose_grant(), files_purpose_check, the notification and activity checks and app.next_document_no() against main's latest before keeping yours. After the union check for lost closing braces, cut switch cases and doubled lines (every merge today lost one), and the matrix fixture's offsets against TC2's and J5's. js-budget.json: keep main's entries and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern. Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. Commit with the subject "report: h3-stock-counts prepped after j5".

lane: 176
role: fix
branch: feat/fn4-stock-valuation
run_file: docs/runs/phase5/fn4-stock-valuation.md
wait_for: review: fn4-stock-valuation done
done_when: report: fn4-stock-valuation fixes
note: Fix every finding of medium or worse as the review states it, each with its test; a low finding when it takes under 30 minutes; for any finding you do not fix, say why in the report. The lead reads the fix diff at integration (overnight: no lead triage first). Do not take main in. Commit with the subject "report: fn4-stock-valuation fixes".

lane: 186
role: review
branch: feat/f4-attendance-expenses
run_file: docs/runs/phase4/f4-attendance-expenses.md
wait_for: report: f4-attendance-expenses fixes
done_when: review: f4-attendance-expenses re-checked
note: Tier B re-check of the fix round (findings 1 and 2 were high): confirm 1 and 3 to 8 are fixed as the report says, with the tests run on your slot database; for 2, say exactly what is fixed and what remains (the photo left in the camera's cache until expo-file-system is added, which waits for the owner's go-ahead) and whether what remains still blocks the merge or can be a named follow-up with the 90-day promise worded truthfully meanwhile. Write the verdict under the Review section and commit with the subject "review: f4-attendance-expenses re-checked".

lane: 187
role: review
branch: feat/tc3-reconciliation
run_file: docs/runs/phase5/tc3-reconciliation.md
wait_for: report: tc3-reconciliation fixes
done_when: review: tc3-reconciliation re-checked
note: Tier A re-check of the fix round (finding 1 was high): confirm findings 1 to 7 and 9 to 11 are fixed as the report says, with evidence on your slot database (app_user calling each helper directly is refused; the credit check with a synced company whose Tally books lack the dealer's ledger; a milestone paid early and undone; a days-after-invoice payment whose days have passed when the sale links; two matchers of one company at once). 0286 and 0287 were edited in place on the branch: migrate a fresh slot database before you start. Finding 8 waits for the owner. Write the verdict under the Review section and commit with the subject "review: tc3-reconciliation re-checked".

lane: 194
role: build
branch: fix/merge-union-guard
run_file: none
wait_for: none
done_when: report: merge-union-guard
note: tooling, from main b414907b (no run file: the report is the done_when commit's body). tools/integration/merge-union.py (keep ours, then theirs, per conflict hunk) broke code on every merge of 29-11 (a closing `};` lost before the next block in role-entity-matrix.test.ts, a switch case's `: wordsOf(value);` cut in activity-details.tsx, a blank line between two exported blocks lost in contract-values.ts, an unclosed catalogue entry), because each side's hunk ends where the shared closing lines begin. Make it safer without changing what it resolves correctly: (1) when the two sides' hunks each end a block whose closing lines are shared after the hunk (the trailing context), repeat that closing for "ours" before "theirs" — or detect the case and leave the hunk as a conflict with a printed reason, your choice by what is reliable; (2) after resolving, for .ts/.tsx files run a parse check (TypeScript's own parser through `node -e` with the repository's typescript, no new dependency) and exit non-zero naming the file and line when the result does not parse; (3) print each resolved hunk's file and line so the lead reads them. Tests: a small pytest-free test script (python3 -m unittest, stdlib only) in tools/integration with the four shapes above taken from the 29-11 merges (reproduce them from git history: R3's merge 53c47f78 and J5's 60031ea2 show the before and after) and a plain list hunk that must still union. Update docs/runbooks/slice-integration.md §5's line on merge-union.py in one targeted line (docs are edited by hand, no Prettier). Checks: the unittest run, format:check for anything Prettier covers, the copy of a 29-11 merge replayed in a scratch clone. Commit with the subject "report: merge-union-guard" and push; the lead opens the pull request.

lane: 195
role: build
branch: fix/checks-ok-own-changes
run_file: none
wait_for: none
done_when: report: checks-ok-own-changes
note: tooling, from main af6992d6 (no run file; slug checks-ok-own-changes; the report is the done_when commit's body). Today every slice changes apps/web/js-budget.json, so each needs the owner's checks-ok; and the lead's re-take of a slice (a merge commit taking main in, after the previous slice merged) brings main's own js-budget.json change into the push, so .github/workflows/checks-ok-lapse.yml takes the label off although the slice's own change to the checks is what the owner read. With ten slices queued, the owner must label each one again after its re-take, one by one. Change the lapse workflow so a push takes checks-ok off only when the pull request's OWN changes to the checks differ from before the push: for each checks file (the same `checks_path`) and each package.json's `scripts`, compare the pull request's diff against its merge base with the base branch at BEFORE with the same at AFTER (GitHub's three-dot compare `compare/<base_ref>...<sha>` diffs from the merge base; read `merge_base_commit.sha` and each file's patch). Count as equal only when the set of added and removed lines per file (patch lines starting with + or -, without the @@ headers and context) is the same and no checks file joined or left the list; anything that cannot be compared, a file list at GitHub's 300 limit, or a missing patch lapses the label, as today. Keep: pull_request_target, nothing checked out or run from the pull request, every value through env, the summary lines. Keep `checks_path` equal to automerge.yml's (apps/web/src/merge-workflows.test.ts checks this). Put the line comparison in a jq definition and test it in merge-workflows.test.ts the way that file already extracts `def checks_path:` (equal patches with moved context stay; an added or removed line lapses; a new checks file lapses; changed scripts lapse; a re-take that only brings main's js-budget lines stays). Update AGENTS.md §8's sentence on the lapse in one targeted line (docs are edited by hand, no Prettier); leave CLAUDE.md and docs/11-decisions.md to the lead. Checks: the web unit test file, typecheck, lint of apps/web, actionlint if it is installed (do not install it), format:check. This changes .github, so it needs the owner's checks-ok; the lead opens the pull request. Commit with the subject "report: checks-ok-own-changes" and push.

lane: 198
role: fix
branch: fix/checks-ok-own-changes
run_file: none
wait_for: report: checks-ok-own-changes
done_when: report: checks-ok-own-changes fixes
note: the lead's review of lane 195 (one finding, high for the owner's gate). Comparing only the +/- lines of each checks file, without where they sit, keeps the label after a push that moves the PR's own lines elsewhere in the file: js-budget.json's `"maxKb": 250,` names no route, so the same line moved from /catalogue's block to another route's, or a workflow step's lines moved to another job, leave the ordered line list equal and the label stays. Replace the line comparison with an exact rule: the label stays only when, for every checks file the pull request changes before or after the push (its own diff from the merge base, as now) and every package.json whose `scripts` it changes, the content at AFTER equals the clean three-way merge of BEFORE's content (ours), the BEFORE merge base's content (base) and the AFTER merge base's content (theirs, main's side), i.e. the push only took main into the branch for that file. Use `git merge-file -p` on files fetched through the contents API into the runner's temp folder (git is on ubuntu-latest; still check out and run nothing from the pull request); treat an absent file as absent, not empty (absent on all sides that matter, or a file the merge would add or delete, compared as such); any conflict in the merge, a file over the contents API's size limit, a fetch that fails, a missing merge base or a list at 300 files lapses. For scripts, the same rule per key on the parsed `scripts` objects (a key equal on two sides takes the third; changed differently on both sides lapses). Keep everything else of lane 195 (pull_request_target, env only, permissions, summary lines, checks_path equal to automerge.yml's). Tests in merge-workflows.test.ts, replacing the line-rule cases: a re-take bringing main's js-budget entry for another route stays; a re-take where main and the pull request changed the same route (a conflict the lead resolved) lapses; lines moved to another route's block lapse; a step moved to another job lapses; a push editing a checks file lapses; a push reverting the pull request's own change lapses; a checks file main added and the branch took unchanged stays; scripts changed by main alone stay, by both differently lapse. Update the workflow's comments and AGENTS.md §8's line to say "only took main into the branch, without a conflict, for every checks file" in one targeted line. Checks as before. Commit with the subject "report: checks-ok-own-changes fixes" and push.

lane: 199
role: fix
branch: fix/checks-ok-own-changes
run_file: none
wait_for: none
done_when: report: checks-ok-own-changes trap
note: #325 is open (the lead added CLAUDE.md's line, 7ec56ff7; pull it first). One low finding from the lead's read: with `set -E` the ERR trap is inherited into command substitutions, so a command failing inside an unguarded `$(…)` (for example `judged=$(… | jq -rs …)`) runs `lapse` inside the subshell: the label comes off, but the subshell then exits 0, its say line becomes the captured value, and the outer step carries on and can print the "checks-ok stays" summary too. Make the trap act only in the main shell (in a subshell, `exit 1`, so the failure reaches the outer shell and its trap there), or another way that keeps one summary line and the label off; add a step case in merge-workflows.test.ts where jq fails inside that substitution (a stand-in that makes it fail) and assert one `gh pr edit` and no stays line. Nothing else changes. Checks as before. Commit with the subject "report: checks-ok-own-changes trap" and push.

lane: 200
role: prep
branch: feat/h3-stock-counts
run_file: docs/runs/phase3/h3-stock-counts.md
wait_for: none
done_when: report: h3-stock-counts prepped after r3
note: A re-take: take main in as the prep prompt says. main now holds R3 #317 (migrations 0288 to 0291: 0288_r3_warranty_claims, 0289_r3_warranty_claims_rls, 0290_r3_installed_base_rls, 0291_r3_warranty_ledger), #323, #324 (merge-union.py rewritten: run it before `git add`; it repeats a shared block ending, leaves an unsure hunk as a conflict with the reason, warns where both sides changed the same base lines, parses every resolved file and exits 1 on a failure; read every hunk it prints), #326 (audit and outbox writers insert in batches), and possibly #325 and #327 (tests and a workflow). The slice's migrations go after 0291, with journal times after main's. Carry every line of main's latest in each shared definer and check you redefine: R3 added to app.next_document_no() and document_sequences_doc_type_check; check app.platform_only_permissions(), app.file_purpose_grant(), files_purpose_check, the notification and activity checks against main's latest before keeping yours, and the matrix fixture's offsets against R3's. js-budget.json: keep main's entries (R3 raised /price-master to 252, /catalogue to 250, /inventory/serials/[id] to 243) and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern. Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. J3 is being prepped after R3 in the lead's VM and merges first; this prep saves the work of the R3 merge, and a light re-take after J3 follows. Commit with the subject "report: h3-stock-counts prepped after r3".

lane: 204
role: build
branch: feat/dp1-privacy-rights
run_file: docs/runs/phase7/dp1-privacy-rights.md
wait_for: none
done_when: report: dp1-privacy-rights early check
note: briefed by the lead 30-11-2026 from main 4534c16e (R3 merged).

lane: 205
role: build
branch: feat/lt1-load-test
run_file: docs/runs/phase7/lt1-load-test.md
wait_for: none
done_when: report: lt1-load-test early check
note: briefed by the lead 30-11-2026 from main 4534c16e (R3 merged).

lane: 210
role: build
branch: feat/lt1-load-test
run_file: docs/runs/phase7/lt1-load-test.md
wait_for: report: lt1-load-test early check
done_when: report: lt1-load-test done
note: continue. The lead read your early check: the harness, the address check and the seed are right. Question 1 answered (b): the ingestion scenario is measured locally only (a loopback `next start` with the test keys), the other four on staging; no change to the start check. Make the workflow refuse `ingestion` on staging with a plain message, and say so in the appendix page. Finish the workflow and the appendix page from their drafts, and add the appendix's index row in docs/04-architecture-appendix/readme.md (one line, by hand). Leave NFR-02's PRD row to the lead. Run one short local k6 scenario is not possible on a seat (no Docker, no k6): say again that the lead runs it at integration. Then report: lt1-load-test done.

lane: 214
role: prep
branch: feat/j9-visit-booking
run_file: docs/runs/phase4/j9-visit-booking.md
wait_for: none
done_when: report: j9-visit-booking prepped after r3
note: A re-take: take main in as the prep prompt says. main now holds R3 #317 (migrations 0288 to 0291: 0288_r3_warranty_claims, 0289_r3_warranty_claims_rls, 0290_r3_installed_base_rls, 0291_r3_warranty_ledger), #323, #324 (merge-union.py rewritten: run it before `git add`; it repeats a shared block ending, leaves an unsure hunk as a conflict with the reason, warns where both sides changed the same base lines, parses every resolved file and exits 1 on a failure; read every hunk it prints), #326 (audit and outbox writers insert in batches), and possibly #325 and #327 (tests and a workflow). The slice's migrations go after 0291, with journal times after main's. Carry every line of main's latest in each shared definer and check you redefine: R3 added to app.next_document_no() and document_sequences_doc_type_check; check app.platform_only_permissions(), app.file_purpose_grant(), files_purpose_check, the notification and activity checks against main's latest before keeping yours, and the matrix fixture's offsets against R3's. js-budget.json: keep main's entries (R3 raised /price-master to 252, /catalogue to 250, /inventory/serials/[id] to 243) and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern. Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. J3 (#329, 0292 to 0294) merges first and F4 is prepped in the lead's VM; this prep saves the work of the R3 merge, and a light re-take after J3 follows. Commit with the subject "report: j9-visit-booking prepped after r3". J9's migrations are 0288 to 0292 on its branch: renumber after 0291. J9 redefines app.platform_only_permissions() (main's latest is TC2's 0284: keep every key and add J9's), app.role_may_hold() (0223's, add projects.visit.propose), app.whatsapp_milestone_subject() and app.whatsapp_queue_milestone() (keep main's latest; D2, not yet on main, adds its `dispatched` milestone and will be taken in at the re-take after it). Its journeys visits.spec.ts and schedule.spec.ts run here for the first time on a seat: fix what they show only if the merge broke it, else report it; pictures schedule-visit-clash and whatsapp-templates change.

lane: 216
role: fix
branch: feat/lt1-load-test
run_file: docs/runs/phase7/lt1-load-test.md
wait_for: review: lt1-load-test done
done_when: report: lt1-load-test fixes
note: The lead's triage of the review: fix all eleven findings as each row's Fix column says, with these settled: (1) keep the client times, and add in setup() a measured baseline (the median of 20 health-route round trips from the runner) recorded in the run's record; hold NFR-01's interaction thresholds to the client time minus that baseline in metrics of their own, keep the raw client times beside them, and say plainly in the record and the appendix where the runner is and what each figure measures; (2) the seed never runs a publisher: give the import commit in the seed a no-op nudge (or the equivalent the code allows) so no outbox is claimed from the seeder's process, with a test that the seed path passes no nudge; (3) staging's default volume stays at the target, but the seed turns the Triage agent off for the load companies through the existing kill switch command before it ingests and back to its prior state after, recorded; and say in the appendix how many events a full run makes; (4) a failed or timed-out import records a failed check and a sample (so its threshold fails), with a test; (5) the workflow takes its secret from a GitHub environment `load-test-staging` (`environment:` on the job), which the owner creates with the owner as the required reviewer and the one secret inside it, and the appendix says to clear the secret after each run; list this under For the owner; (6) to (11) as their Fix column says; for 11, the TESTING §6 line by hand and the node tests added to an existing CI step only if that step's file is not a checks file, else a follow-up line in the report. Then the checks as before and report: lt1-load-test fixes.

lane: 217
role: build
branch: feat/dp1-privacy-rights
run_file: docs/runs/phase7/dp1-privacy-rights.md
wait_for: report: dp1-privacy-rights early check
done_when: report: dp1-privacy-rights done
note: continue. The lead read your early check: accepted, with your nine assumptions (the four periods as named defaults pending legal advice go to the owner's list; "privacy case" in copy; erasure across the companies as the retention job does). Go on with the next lane as your report lists it: Admin › Privacy (the register, a case's page and buttons, the export link, the erasure's confirmation, the incidents, the grievance contact form), the queries with EXPLAIN (ANALYZE) under RLS, the server actions, the public privacy notice (plain final English from what the system does; the text goes to the owner for the client's legal review) and the links from the landing and sign-in pages (no contact block until the contact is set), the sweep that removes an expired export's bytes (as the uploads sweep does, platform-only), and journeys with axe (write them; a seat cannot sign in: say which did not run). Then the whole-repository lint through the lock, build, js-budget, and report: dp1-privacy-rights done.

lane: 224
role: fix
branch: feat/lt1-load-test
run_file: docs/runs/phase7/lt1-load-test.md
wait_for: review: lt1-load-test re-checked
done_when: report: lt1-load-test fixes 2
note: The last round, from the re-check's table: A (medium) Triage is switched back on whatever ends the volume (an exception, Ctrl-C/SIGINT and SIGTERM handled, a finally around the writes), and on staging only once the queue has delivered the lead events the seed wrote (wait on the count, with a time limit after which it is switched on anyway and the page says so), with a test of the failure path; B the next number saved after each batch and on SIGINT; C the import scenario's maxDuration longer than both waits together (or the waits shortened under it), so k6 never stops an import iteration before its catch runs; D the appendix tells the owner never to make a repository-level LOAD_TEST_ACCOUNTS secret, and why. Do not change the Review section's Status column (the re-check's statuses hold). Checks as before and report: lt1-load-test fixes 2.

lane: 226
role: fix
branch: feat/j9-visit-booking
run_file: docs/runs/phase4/j9-visit-booking.md
wait_for: report: j9-visit-booking prep blocked
done_when: report: j9-visit-booking prepped after r3
note: The lead's answer to the blocked prep: fix 1 to 3 here, each in its own commit, then finish the prep. (1) the offer's time in `visit-chat-offer-and-confirmation`: render it as a `<time>` so `snap()` masks it (slice-integration §10), or mask that line in visits.spec.ts; never a fixed clock. (2) the offers line's link is underlined at rest, as the design system's inline links are (docs/08-design-system.md), so axe's link-in-text-block passes in dark. (3) the suggested times wrap inside the dialog on desktop and phone (each row's text wraps or truncates with the full text available to a screen reader), with no horizontal overflow. Do not change R3's warranty.spec.ts: the lead gives that to another lane; if its two pictures fail again, leave main's pictures and say so. Then the three projects' update and verify runs on fresh databases as the prep says, and report: j9-visit-booking prepped after r3.

lane: 229
role: fix
branch: feat/dp1-privacy-rights
run_file: docs/runs/phase7/dp1-privacy-rights.md
wait_for: review: dp1-privacy-rights done
done_when: report: dp1-privacy-rights fixes
note: The lead's triage of the review: fix 1 to 11 (12 is the lead's at integration), each with its test, settled thus: (1, high) a copy holds only what is about the subject: for a person, only their own chats and messages, calls on their numbers, tasks and timeline entries naming them, and the customer-level records (quotes, orders, projects, claims) only when they are the customer's only person or are named on the record; for a lead, the lead's own records and the person it names, not every person of the customer; a security test with two people of one customer, each copy holding nothing of the other; (2) every privacy command declares its audit input: kinds, subject ids, states and lengths, never the details, the answer or a reason's words; (3) the person-only erasure blanks the audit rows and import rows that hold that person's name, phone or email, as the retention job does for a customer; (4) a customer is kept for the law only for records that are tax or accounting records (an order that was invoiced or dispatched, a payment, a proforma, a project, a warranty claim, a loan, a serial); a quote that never became an order is not, and is erased with the rest; the copy's sentences say exactly which record keeps what; (5) lead_qualifications (the consumer number and the bill), sizings' inputs and the person's inbound WhatsApp media are in the copy and erased (the media file removed from the store through the files path), each with its test; (6) public.spec.ts's landing picture masks the grievance contact block (or privacy.spec sets the contact on a company the landing picture does not show; pick the one that keeps the picture meaningful), and the order no longer matters; (7) the public pages read the grievance contacts with no principal: a narrow definer that answers only the published contact columns, callable by the reader pool without a request principal, and the pages cache the answer for 5 minutes so the landing page is not a database transaction per visit; (8) the sweep keeps the keys the store refused and retries them on the next run, with a test that drives sweepPrivacyExports() with a failing store; (9) a lead's erasure erases only people whose every customer is erased, and unlinks the others; (10) the tests the review lists; (11) the notice says the periods without naming a law BLUEPRINT does not name ("8 years" only), lists the transcripts, the KYC documents' period and the audit trail's 8 years, and the whole text stays on the owner's list for the client's legal review. Then the checks as before (the security suite and the privacy journeys on your slot) and report: dp1-privacy-rights fixes.

lane: 234
role: fix
branch: feat/dp1-privacy-rights
run_file: docs/runs/phase7/dp1-privacy-rights.md
wait_for: review: dp1-privacy-rights re-checked
done_when: report: dp1-privacy-rights fixes 2
note: The re-check's R1 (medium) before the merge: an erasure removes the bytes of every file it marks deleted, in every company, not only the request's company: the worker that handles the erased files' event acts per file under the files path's own rules (as system:workers, with files.process, per file's company), with a test that erases a person holding files in two companies and finds both keys gone from the store stand-in; a failed delete is kept for the next sweep as finding 8's fix does. R2 to R4 stay follow-ups (list them in the report). Do not change the Review section's statuses. Checks as before (the security suite and the privacy journeys) and report: dp1-privacy-rights fixes 2.


lane: 237
role: build
branch: feat/j7-whatsapp-documents
run_file: docs/runs/phase4/j7-whatsapp-documents.md
wait_for: none
done_when: report: j7-whatsapp-documents early check
note: briefed by the lead 30-11-2026 from main 1f35b227 (J1 and J3 merged). Stop at the early check.

lane: 239
role: build
branch: feat/j7-whatsapp-documents
run_file: docs/runs/phase4/j7-whatsapp-documents.md
wait_for: report: j7-whatsapp-documents early check
done_when: report: j7-whatsapp-documents done
note: continue. The lead read your early check: accepted as built, with your assumptions (the command names, the purpose-template path, the masked copy as a customer_document, the trial on with no row). On the model: the classifier takes the model AGENT_DEFAULTS names for the Triage tier, by reference, and introduces no model id of its own; its daily spend cap is a named default, flagged for the owner with the per-call estimate. Go on with the next lane as your report lists it: the classifier (the prompt labelling the masked picture untrusted, the zod parser, AGENT_DEFAULTS.documents, the recorded eval and injection sets in CI with no live call), the two workers switched on, the queue's commands and query with EXPLAIN (ANALYZE), the queue screen, the Documents tab's Ask on WhatsApp, the trial switch in Settings › Document requirements, and journeys with axe (sign-in works on the seats now: run them). Then the whole-repository lint through the lock, build, js-budget, and report: j7-whatsapp-documents done.

lane: 243
role: fix
branch: feat/j7-whatsapp-documents
run_file: docs/runs/phase4/j7-whatsapp-documents.md
wait_for: review: j7-whatsapp-documents done
done_when: report: j7-whatsapp-documents fixes
note: The lead's triage of the review: fix H1, M1, M2 and L1 to L5 and L7 here, each with its test; H2 and L6 are the lead's at the merge (they depend on main's latest). Settled: (H1) opening a waiting paper's masked copy is audited as J3's opening of a document is (who, which intake, its kind and company; never the picture or a number), through a command or the same audited path J3 uses, and SECURITY §5's item says so; (M1) the person's filing definer applies J3's rule exactly: documents.write at `own` only for the customer's owner in account_entities (or the project's assignee as J3's policy allows), else the company scope; a test with a Field Engineer on the project who is not the owner; (M2) every failure that leaves a paper unclassified (the provider's integration_unavailable, an unreadable store, a render error) ends as "not sure" with its reason and the paper waits for a person, so no paper is left out of the queue or redelivered for ever; a test for each; (L1) the filing definer checks the threshold and the trial again, and the machine's guard sees the real confidence; (L2) decide on the unrounded value; (L3) stop drawing pages at pagesRead; (L4) AGENT_DEFAULTS.documents names the Triage tier's model by reference (the same constant Triage uses), and callEstimatePaise is used by the spend reservation or removed; (L5) assert the error code and sentence; (L7) WA-02's PRD row names J7's tests (one line by hand). Do not take main in. Do not change the Review section's statuses. Checks as before and report: j7-whatsapp-documents fixes.

lane: 246
role: review
branch: feat/dr1-restore-drill
run_file: docs/runs/phase7/dr1-restore-drill.md
wait_for: report: dr1-restore-drill fixes
done_when: review: dr1-restore-drill re-checked
note: Tier A re-check of the fix round (findings 1 and 2 were high): confirm each of 1 to 7 is fixed as the lead's triage in lane 245 settled it. Above all: run restore-drill-test.sh (on a migrated slot database) and read its strace or /proc check; try to put a password on a command line through any path (scrub, --source, --set-passwords, make-copy, db:verify); read the point-in-time steps against Supabase's own wording as the reviewer knows it and say plainly what the owner must confirm; confirm a hosted source can only be app_backup; confirm --set-passwords cannot run against a local or production database. Write the verdict under the Review section and commit "review: dr1-restore-drill re-checked" and push.

lane: 251
role: review
branch: fix/search-at-volume
run_file: none
wait_for: report: search-at-volume
done_when: review: search-at-volume
note: Tier B review of seat 1's performance fix (no run file; the build's report is the body of the commit "report: search-at-volume"; write your findings, ranked, in the body of a commit "review: search-at-volume" on the branch and push; change no code). It replaces the SECURITY DEFINER app.lead_search_ids() (0299) and rewrites searchLeads to read the lookup's ids WITH ORDINALITY instead of re-testing the match. Above all: (1) the definer's scope rules, checks, search_path and grants are exactly main's latest (0064's agent/system test verbatim, every company and scope check), so no caller sees a lead id outside its scope, and searchLeads still reads every row under the policies with archived_at, the request's companies and scopeFilter; (2) lower(col) LIKE lower(pattern) matches what ILIKE matched, including escaping of % and _ in the user's text and non-ASCII names; (3) the "re-score only when an unmatched text could lift it" shortcut gives the same order and set as the full scoring (read search-equivalence.test.ts and try a text it does not hold); (4) 0298's ALTER INDEX ... SET (fastupdate = false) and plain CREATE INDEX are safe on the hosted databases (lock taken, time at production's size) and the PR's note for production is right; (5) the two migrations will be renumbered at the merge (FN4 #337 holds 0298 and 0299): nothing cites the numbers. Run the db and domain security suites on your own slot database (fresh, migrated, seeded) and the search tests; EXPLAIN one search under RLS if you doubt a plan. Ranks: high (wrong rows, scope leak, wrong results), medium, low.

lane: 253
role: prep
branch: feat/f4-attendance-expenses
run_file: docs/runs/phase4/f4-attendance-expenses.md
wait_for: none
done_when: report: f4-attendance-expenses prepped after 339
note: A re-take: take main in as the prep prompt says. main is `06d9c373` and holds, since your prep after R3: J3 #329 (0292 to 0294; the customer documents: it added to files_purpose_check, app.file_purpose_grant() and the documents objects), LT1 #333 (tools/load, a workflow), FN3 #335 (0295 and 0296; it added finance.reminders.process to app.platform_only_permissions()), #334 (testTag() and inLetters() in @shakti/db/testing: any test of the slice that builds text from random hex or UUIDs uses them, since twelve digits are masked as Aadhaar), #331 (0297: app_backup grants on messaging_partitions), #336 (testPhoneEnding() and testGstin(): any test phone or GSTIN of the slice uses them), DR1 #338 (tools/ops), and #339 (0298_lead_search_indexes, 0299_lead_search_scored: app.lead_search_ids() and three search indexes). The slice's migrations go after 0299, with journal times after main's (FN4 #337, 0300 and 0301, may merge first in the morning: then a light re-take moves them by two). Carry every line of main's latest in each shared definer and check you redefine (app.platform_only_permissions(), app.role_may_hold(), app.file_purpose_grant(), files_purpose_check, app.next_document_no(), document_sequences_doc_type_check, the notification and activity checks, the matrix fixture's offsets), and grep BOS_PREFIXES and CLIENT_SCOPES for a key used twice. js-budget.json: keep main's entries and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern; raise by 1 kB any page within 0.1 kB of its budget (CI measures slightly more). Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. F4 was prepped after R3 in the lead's VM (`c7658bd2`: 0292 to 0294, which J3 now holds): renumber after 0299. F4 follows H3 in the queue. Commit with the subject "report: f4-attendance-expenses prepped after 339".

lane: 256
role: prep
branch: feat/tc3-reconciliation
run_file: docs/runs/phase5/tc3-reconciliation.md
wait_for: none
done_when: report: tc3-reconciliation prepped after 339
note: A re-take: take main in as the prep prompt says. main is `06d9c373` and holds, since your prep after R3: J3 #329 (0292 to 0294; the customer documents: it added to files_purpose_check, app.file_purpose_grant() and the documents objects), LT1 #333 (tools/load, a workflow), FN3 #335 (0295 and 0296; it added finance.reminders.process to app.platform_only_permissions()), #334 (testTag() and inLetters() in @shakti/db/testing: any test of the slice that builds text from random hex or UUIDs uses them, since twelve digits are masked as Aadhaar), #331 (0297: app_backup grants on messaging_partitions), #336 (testPhoneEnding() and testGstin(): any test phone or GSTIN of the slice uses them), DR1 #338 (tools/ops), and #339 (0298_lead_search_indexes, 0299_lead_search_scored: app.lead_search_ids() and three search indexes). The slice's migrations go after 0299, with journal times after main's (FN4 #337, 0300 and 0301, may merge first in the morning: then a light re-take moves them by two). Carry every line of main's latest in each shared definer and check you redefine (app.platform_only_permissions(), app.role_may_hold(), app.file_purpose_grant(), files_purpose_check, app.next_document_no(), document_sequences_doc_type_check, the notification and activity checks, the matrix fixture's offsets), and grep BOS_PREFIXES and CLIENT_SCOPES for a key used twice. js-budget.json: keep main's entries and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern; raise by 1 kB any page within 0.1 kB of its budget (CI measures slightly more). Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. Lessons from F4's prep (lane 253): taking main's js-budget.json whole drops the slice's own page entries (put them back); a definer the slice redefines may have gained a line on main with no conflict marker (F4's app.file_purpose_grant() lost J3's customer_document line): diff each against main's latest. TC3's migrations are 0292 to 0294 on its branch: renumber after 0299. TC3 follows J6 in the queue. Commit with the subject "report: tc3-reconciliation prepped after 339".

lane: 257
role: prep
branch: feat/tc3-reconciliation
run_file: docs/runs/phase5/tc3-reconciliation.md
wait_for: report: tc3-reconciliation prep blocked
done_when: report: tc3-reconciliation prepped after 339
note: continue the prep from where it stopped. The lead read the blocked report: the audit failure is the new glob advisory GHSA-qxr8-q827-836c, the same on main and every branch, not the merge's; #340 (fix/audit-glob-advisory, the lead's) lists it as reviewed and waits for the owner's checks-ok. Do not take #340 in and change no package or checks file: the audit step is answered, and everything else of the fourth part passed. Your merge fixes are accepted (one /finance in CLIENT_SCOPES and BOS_PREFIXES, FN3's finance.reminders.process restored, the data-docs example, /catalogue 251). Go on with the journeys and the Linux baselines on all three projects as the prep prompt says (fresh-db.sh shakti-pg-tc3-reconciliation 54331 before each run, update with --update-snapshots=changed, then verify on a second fresh database); open every changed picture and say which changed and why. Then the "Integration prep after 339" entry's remaining lines and commit "report: tc3-reconciliation prepped after 339".

lane: 263
role: prep
branch: feat/j9-visit-booking
run_file: docs/runs/phase4/j9-visit-booking.md
wait_for: none
done_when: report: j9-visit-booking prepped after 339
note: A re-take: take main in as the prep prompt says. main is `06d9c373` and holds, since your prep after R3: J3 #329 (0292 to 0294; the customer documents: it added to files_purpose_check, app.file_purpose_grant() and the documents objects), LT1 #333 (tools/load, a workflow), FN3 #335 (0295 and 0296; it added finance.reminders.process to app.platform_only_permissions()), #334 (testTag() and inLetters() in @shakti/db/testing: any test of the slice that builds text from random hex or UUIDs uses them, since twelve digits are masked as Aadhaar), #331 (0297: app_backup grants on messaging_partitions), #336 (testPhoneEnding() and testGstin(): any test phone or GSTIN of the slice uses them), DR1 #338 (tools/ops), and #339 (0298_lead_search_indexes, 0299_lead_search_scored: app.lead_search_ids() and three search indexes). The slice's migrations go after 0299, with journal times after main's (FN4 #337, 0300 and 0301, may merge first in the morning: then a light re-take moves them by two). Carry every line of main's latest in each shared definer and check you redefine (app.platform_only_permissions(), app.role_may_hold(), app.file_purpose_grant(), files_purpose_check, app.next_document_no(), document_sequences_doc_type_check, the notification and activity checks, the matrix fixture's offsets), and grep BOS_PREFIXES and CLIENT_SCOPES for a key used twice. js-budget.json: keep main's entries and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern; raise by 1 kB any page within 0.1 kB of its budget (CI measures slightly more). Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. Lessons from the preps after #339 (F4, TC3, J6): taking main's js-budget.json whole drops the slice's own page entries (put them back); a definer the slice redefines may have gained a line on main with no conflict marker (app.file_purpose_grant() lost J3's customer_document line in F4 and J6, app.platform_only_permissions() lost FN3's finance.reminders.process in TC3); the audit labels may hold a field twice (J6's stepKey); journey seed numbers may collide (TC3 moved its orders off FN3's 9111 to 9113); a test example on main may name a table the slice builds. `pnpm audit` fails on every branch on GHSA-qxr8-q827-836c, which #340 answers: treat the audit step as answered and change no package or checks file. J9's migrations are 0292 to 0296 on its branch: renumber after 0299. J9 redefines app.platform_only_permissions() (main's latest is FN3's 0296: keep every key, finance.reminders.process included, and add J9's), app.role_may_hold() (keep main's latest, add projects.visit.propose), app.whatsapp_milestone_subject() and app.whatsapp_queue_milestone() (keep main's latest; D2, not yet on main, adds its `dispatched` milestone at the re-take after it). J9 follows TC4 in the queue. Commit with the subject "report: j9-visit-booking prepped after 339".

lane: 269
role: prep
branch: feat/j4-subsidy
run_file: docs/runs/phase4/j4-subsidy.md
wait_for: none
done_when: report: j4-subsidy prepped after 341
note: (The lead read J9's blocked prep, lane 263: accepted as prepped; its only failure was the critical cross-spawn advisory, which #341 fixed on main.) J4's first prep, as the prep prompt says. main is `96e9ad1a` and holds, since J4's branch point (LT1 #333): FN3 #335 (0295 and 0296; finance.reminders.process in app.platform_only_permissions(); WhatsApp milestone lists WHATSAPP_SUBJECT_MILESTONES, WHATSAPP_LIVE_MILESTONES and WHATSAPP_MILESTONE_SHAPES), #334 (testTag() and inLetters(): any test text built from random hex or UUIDs uses them), #331 (0297), #336 (testPhoneEnding() and testGstin()), DR1 #338, #339 (0298 and 0299: app.lead_search_ids() and three search indexes), #340 and #341 (the audit's two advisories, answered: `pnpm audit` passes now), and possibly FN4 #337 (0300 and 0301) by the time you take it. J4's migrations are 0295 and 0296 on its branch (FN3's numbers): renumber after main's last, with journal times after main's. Carry every line of main's latest in each shared definer and check you redefine (app.platform_only_permissions(), app.role_may_hold(), app.file_purpose_grant(), files_purpose_check, app.next_document_no(), document_sequences_doc_type_check, the notification and activity checks, the matrix fixture's offsets), and grep BOS_PREFIXES, CLIENT_SCOPES, the audit labels and the journey seed's numbers for a key used twice. Lessons from the night's preps: taking main's js-budget.json whole drops the slice's own page entries (put them back); a definer may have gained a line on main with no conflict marker (J3's customer_document in app.file_purpose_grant(), FN3's finance.reminders.process in app.platform_only_permissions()); raise by 1 kB any page within 0.1 kB of its budget. Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. J4 follows DP1 in the queue. Commit with the subject "report: j4-subsidy prepped after 341".
