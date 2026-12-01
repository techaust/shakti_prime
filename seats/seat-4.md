seat: 4
max_agents: 0
updated: 01-12-2026 09:50 UTC
note: END OF DAY 01-12-2026: start no new lane; the owner closes this session. protocol v2 (seats/readme.md); the seven-day push, 27-11 to 03-12-2026. Start lanes in the order listed.

lane: 8
role: build
branch: feat/q1-labels
run_file: docs/runs/phase3/q1-labels.md
wait_for: none
done_when: report: q1-labels early check
note: Tier B; stop at the early check.

lane: 17
role: build
branch: feat/j1-projects
run_file: docs/runs/phase4/j1-projects.md
wait_for: none
done_when: report: j1-projects early check
note: Tier A; stop at the early check.

lane: 18
role: build
branch: feat/f1-field-foundation
run_file: docs/runs/phase4/f1-field-foundation.md
wait_for: none
done_when: report: f1-field-foundation early check
note: Tier A; stop at the early check. The packages are installed by the lead; install nothing.

lane: 44
role: build
branch: feat/q1-labels
run_file: docs/runs/phase3/q1-labels.md
wait_for: none
done_when: report: q1-labels done
note: continue. The lead read the early check (27-11 15:30 UTC): accepted as built, assumptions 1 to 6 included. Go on to the Print labels actions, the reprint dialog and the journey; wire the receipt only if U2 has merged. Keep app.file_purpose_grant() as one redefinition carrying main's latest lines.

lane: 48
role: build
branch: feat/f1-field-foundation
run_file: docs/runs/phase4/f1-field-foundation.md
wait_for: none
done_when: report: f1-field-foundation done
note: continue. The lead read the early check (27-11 16:20 UTC): accepted, every decision except one. A lost answer to a refresh must not sign the phone out (an offline field app on weak networks): keep the previous hash and its rotation time on the row; the same previous token presented within 120 seconds of its rotation answers the pair that rotation issued (store it encrypted or re-issue an equivalent pair tied to the same new hash, your call, stated in the report); after 120 seconds it is reuse as now. Test it (a lost answer, then the retry; the retry after 121 s ends the family). Then apps/field, the native build CI job, the phones screen and its journey. Name the Sentry React Native package and its version in your report; do not add it.

lane: 49
role: build
branch: feat/j1-projects
run_file: docs/runs/phase4/j1-projects.md
wait_for: none
done_when: report: j1-projects done
note: continue. The lead read the early check (27-11 16:25 UTC): accepted, decisions 1 to 8 included. Go on to status_summary, the screens, the template editor and the journeys. Take EXPLAIN of the projects list as a Field Engineer at volume (app.project_is_mine per row) and record it.

lane: 53
role: fix
branch: feat/f1-field-foundation
run_file: docs/runs/phase4/f1-field-foundation.md
wait_for: none
done_when: report: f1-field-foundation fixes
note: the one fix round, as the lead's triage under the Review table says (findings 1, 2, 3, 5, 6, 7, 8 and the six packages the lead installed). Finding 1 is critical: first.

lane: 60
role: fix
branch: feat/f1-field-foundation
run_file: docs/runs/phase4/f1-field-foundation.md
wait_for: none
done_when: report: f1-field-foundation fixes 2
note: a short second round for the re-check's findings 9 and 11, as the lead's triage at the end of the Review section says; report as report: f1-field-foundation fixes 2.

lane: 61
role: fix
branch: feat/q1-labels
run_file: docs/runs/phase3/q1-labels.md
wait_for: none
done_when: report: q1-labels fixes
note: the one fix round: M1, M2, L1 to L4 as the lead's triage at the end of the Review section says.

lane: 67
role: fix
branch: feat/j1-projects
run_file: docs/runs/phase4/j1-projects.md
wait_for: none
done_when: report: j1-projects fixes
note: the one fix round: all nine findings as the lead's triage at the end of the Review section says.

lane: 74
role: prep
branch: feat/f1-field-foundation
run_file: docs/runs/phase4/f1-field-foundation.md
wait_for: none
done_when: report: f1-field-foundation prepped
note: prep for the lead's integration (owner, 27-11-2026): readme's prep prompt. main has X4 (0240) and may have Q1 (0241, 0242) by the time you start: take the latest. Watch the shared definers and checks the lead lists: app.platform_only_permissions(), notifications_type_check, app.file_purpose_grant(); diff each against main's latest.

lane: 90
role: prep
branch: feat/j1-projects
run_file: docs/runs/phase4/j1-projects.md
wait_for: none
done_when: report: j1-projects prepped
note: prep for the lead's integration: readme's prep prompt (moved from seat 2: no commit for three hours after the lead's Prettier fix at 21:43). Diff against main's latest: app.platform_only_permissions(), app.next_document_no(), notifications_type_check and notification_preferences_type_check, app.status_summary(), document_sequences_doc_type_check.

lane: 101
role: prep
branch: feat/f1-field-foundation
run_file: docs/runs/phase4/f1-field-foundation.md
wait_for: none
done_when: report: f1-field-foundation prepped after j2
note: a second prep: main moved (J2 #300 merged with migrations 0243 to 0246, then possibly TC1 #303 and the calling-hours fix). Take main in again as the prep prompt says; F1's migrations move after main's last one with journal times after main's. Diff app.platform_only_permissions(), the notification checks and anything else F1 redefines against main's latest. Add a second "Integration prep" entry, and commit with the subject "report: f1-field-foundation prepped after j2" (not "prepped").

lane: 108
role: prep
branch: feat/h2-reservations
run_file: docs/runs/phase3/h2-reservations.md
wait_for: none
done_when: report: h2-reservations prepped after j2
note: a second prep: main moved (J2 #300 with migrations 0243 to 0246 and notifications_type_check / notification_preferences_type_check widened with loan_rejected; TC1; the axe title wait; the calling-hours fix). Take main in again as the prep prompt says; H2's migrations move after 0246 (F1, J1, TC2 and HR1 also wait with 0247 onward; whoever merges later renumbers again). H2 redefines app.stock_move() (X4's 0240 body plus H2's one rule), app.platform_only_permissions() and the notification checks: each carries every line of main's latest plus H2's own. Add a second "Integration prep" entry and commit with the subject "report: h2-reservations prepped after j2".

lane: 110
role: prep
branch: feat/r3-warranty
run_file: docs/runs/phase3/r3-warranty.md
wait_for: none
done_when: report: r3-warranty prepped
note: the re-check passed. main holds X4's reason registry (0240, with R3's addenda as data), Q1, J2 (0243 to 0246), TC1, the axe title wait and the calling-hours fix. R3's migrations move after 0246 (F1, J1, TC2, HR1 and H2 also wait with 0247 onward). Check every row R3 adds to X4's registry against main's 0240, and app.next_document_no(), document_sequences_doc_type_check, the notification checks and app.platform_only_permissions() against main's latest.

lane: 111
role: prep
branch: feat/u2-purchase-orders
run_file: docs/runs/phase3/u2-purchase-orders.md
wait_for: none
done_when: report: u2-purchase-orders prepped after j2
note: a second prep: main moved (J2 #300 with 0243 to 0246 and the notification checks widened with loan_rejected; TC1; the axe title wait; the calling-hours fix). Take main in again as the prep prompt says; U2's migrations move after 0246 (F1, J1, HR1, H2, FN1, R3 and TC2 also wait with 0247 onward; whoever merges later renumbers again). U2 redefines app.next_document_no(), document_sequences_doc_type_check, app.platform_only_permissions(), app.file_purpose_grant() and files_purpose_check: each carries every line of main's latest (Q1's label_sheet in 0241 and 0242) plus U2's own. Add a second "Integration prep" entry and commit with the subject "report: u2-purchase-orders prepped after j2".

lane: 117
role: prep
branch: feat/h2-reservations
run_file: docs/runs/phase3/h2-reservations.md
wait_for: none
done_when: report: h2-reservations prepped after j1
note: a full prep after J1 (#307, migrations 0253 to 0259) and F1 (#306, 0247 to 0252): take main in again as the prep prompt says, migrations after 0259 (others wait with 0247 onward: whoever merges later renumbers again), every integrate.sh part, then the journeys and the Linux baselines per project (the readme's prep prompt, owner 28-11-2026). H2 redefines app.stock_move(), app.platform_only_permissions() and the notification checks: each carries every line of main latest (J1 added projects.draft and project_order_cancelled; J2 loan_rejected) plus H2 own. Commit with the subject "report: h2-reservations prepped after j1".

lane: 118
role: build
branch: feat/f2-sync
run_file: docs/runs/phase4/f2-sync.md
wait_for: docs(runs): f2-sync brief
done_when: report: f2-sync early check
note: none

lane: 122
role: build
branch: feat/f2-sync
run_file: docs/runs/phase4/f2-sync.md
wait_for: report: f2-sync early check
done_when: report: f2-sync done
note: continue. The lead accepts assumptions 1 to 5 and 7 to 12, with two changes. (a) Assumption 6: the merge check may not run in a transaction apart from the write, or an office edit landing between them is overwritten unseen (the checklist's "nothing discarded without the person's choice"). Move it into crm.site.upsert's own transaction: an optional per-field base time in its input (set by the push from the engineer's clientTime; harmless for other callers), the row read FOR UPDATE, field_newer_on_server decided per field, the other fields applied and the conflict returned, all in one transaction. Add a concurrency test where an office edit commits between the push's read and its write and is kept, and keep the two-phone merge test. (b) Assumption 11: since the field app words the conflict reasons, add a jest test in apps/field that every reason in packages/domain/src/sync/conflicts.ts has a sentence in apps/field/messages/en.json. Then build the app half (brief item 4: WatermelonDB schema and models, the sync loop, the outbox with UUIDv7 ids, the Conflicts screen, the copy) and its jest protocol tests with LokiJS (item 5); everything you need is in the lockfile (@nozbe/watermelondb 0.28.0 brings LokiJS): install nothing. You cannot run Gradle; CI's android job builds the app. phase4 §7.4's Built record. pnpm format:check before the report.

lane: 125
role: prep
branch: feat/tc2-tally-ingest
run_file: docs/runs/phase5/tc2-tally-ingest.md
wait_for: none
done_when: report: tc2-tally-ingest prepped after j1
note: a full prep after J1 (#307, 0253 to 0259) and F1 (#306, 0247 to 0252): take main in again as the prep prompt says, migrations after 0259 (H2 #308, FN1 and HR1 also wait with 0260 onward: whoever merges later renumbers again), every integrate.sh part, then the journeys and the Linux baselines per project. TC2 redefines app.platform_only_permissions() (main: J1 projects.draft) and roles_key_check: each carries every line of main's latest plus TC2's own; TC1 (#303) is on main, so check TC2's connector tables and routes against TC1's. connector_refused stays a typed review reason. Commit with the subject "report: tc2-tally-ingest prepped after j1".

lane: 133
role: fix
branch: feat/f2-sync
run_file: docs/runs/phase4/f2-sync.md
wait_for: docs(runs): f2-sync, the lead's triage of the review
done_when: report: f2-sync fixes
note: the one fix round: findings 1 to 8 as the lead's triage at the end of the Review section says (1 and 2 are high; the reviewer re-checks your diff). Do not take main in (the prep does); for finding 7 add H2's reason name as a string. pnpm format:check before the report.

lane: 136
role: prep
branch: feat/f2-sync
run_file: docs/runs/phase4/f2-sync.md
wait_for: review: f2-sync fixes checked
done_when: report: f2-sync prepped
note: a full prep: take main in as the prep prompt says (main has H2 #308, 0260 to 0262, and FN1 #309, 0263 to 0268; HR1 may merge next, in which case take it too), F2's migrations after main's last. Besides the prep prompt, the re-check's finding 9 is allowed (the lead, 17:50): refuse a pushed change to an existing site (siteId set) that names no field with validation_failed and a new reason (its sentence in apps/field/messages/en.json, and its catalogue line if the web shows it), and make edited required for a merge command in NewCommand; one web-suite test and one jest test. H2's reservation_stock_short is now on main: STOCK_SHORT_REASONS should read it from main's name if one is exported. The slice has no web screen, so the journeys are the whole set run for the shared pictures (check none changed, or say why); CI's android job builds the app. Commit with the subject "report: f2-sync prepped".

lane: 157
role: prep
branch: feat/h3-stock-counts
run_file: docs/runs/phase3/h3-stock-counts.md
wait_for: none
done_when: report: h3-stock-counts prepped after u2
note: a re-take: the branch was prepped after fixes 3 on HR1's main (0272 to 0274, C1 and the reservations blind policy in). Take main in as the prep prompt says: main is at ea57a87f (U2 #311, migrations 0272 to 0280, after HR1 0269 to 0271); F2 may merge before you finish, so take main as it is when you start. The slice's migrations go after main's last, with journal times after main's. Carry every line of main's latest in each shared definer and check you redefine: app.platform_only_permissions() now has U2's procurement.reorder.draft and procurement.po.print (24 keys, U2's 0273); the notification checks have U2's types; app.file_purpose_grant() and files_purpose_check have FN1's proforma_pdf and U2's purchase order PDF purpose. After the union check for lost closing braces and doubled lines (every prep today found some), and the matrix fixture's offsets against HR1's (0xb0 to 0xbb, id(0x0701)) and U2's (0x90 to 0x94, 0xa0). js-budget.json: keep main's entries and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern. Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. H3 also redefines app.next_document_no() and document_sequences_doc_type_check: U2 added goods_receipt; carry it. And app.stock_move(): check U2's receipt opening against H3's rows in X4's registry. Commit with the subject "report: h3-stock-counts prepped after u2".

lane: 160
role: build
branch: feat/f4-attendance-expenses
run_file: docs/runs/phase4/f4-attendance-expenses.md
wait_for: none
done_when: report: f4-attendance-expenses early check
note: Tier B; stop at the early check. A new slice (Phase 4 wave 3), branched from main 898f389c (F2 #312 merged, migrations to 0282); it runs beside lane 157 (H3's prep) when cloud-capacity.sh says yes. F2's collections registry is on main: add yours there.

lane: 163
role: build
branch: feat/f4-attendance-expenses
run_file: docs/runs/phase4/f4-attendance-expenses.md
wait_for: none
done_when: report: f4-attendance-expenses done
note: continue. The lead read the early check (29-11 14:20 UTC): accepted, decisions 1 to 11 included; for 7, the older selfie and receipt purposes stay as they are (a follow-up retires them). The reviewer will attack bearer-or-session.ts: keep the session path's same-origin check as strict as the existing session routes', with a test for a cross-origin call with a cookie. Main has moved to 4a0309a3 (TC2 0283, 0284, the same numbers as yours): take it in first by a merge commit, your migrations after 0284; app.file_purpose_grant() and files_purpose_check against main's latest. Then the not-done list of your report (sync collections and the app's models and outbox, the app's two screens with jest tests and FLD-01's offline run, the web's My expenses with its menu entry and budgets as measured and its journey's spec, the selfie's 90 days with a moved-clock test, EXPLAIN evidence, phase4 §8.5's Built note); give the journeys' office person an employees row in the e2e seed. Then build, js-budget, copy-lint and pnpm format:check before the report.

lane: 179
role: build
branch: feat/tc4-connector-updates
run_file: docs/runs/phase5/tc4-connector-updates.md
wait_for: none
done_when: report: tc4-connector-updates early check
note: Tier A; stop at the early check. A new slice (Phase 5 wave 4), branched from main e09d6aa8 (TC1 and TC2 merged); the brief is the run file on the branch. Migrations after 0287; they will move at integration, so do not renumber later.

lane: 180
role: prep
branch: feat/fn3-collections
run_file: docs/runs/phase5/fn3-collections.md
wait_for: none
done_when: report: fn3-collections prepped after j5
note: A re-take: take main in as the prep prompt says. main is at e09d6aa8: F2 #312 (0281, 0282), TC2 #314 (0283, 0284), J5 #315 (0285 to 0287) and the four-part lint #316 (pnpm lint is now tools/lint/run.mjs; integrate.sh calls it). R3 (0288 to 0291) is integrated and waits for the owner's checks-ok; do not wait for it. The slice's migrations go after 0287, with journal times after main's. Carry every line of main's latest in each shared definer and check you redefine: app.platform_only_permissions() is now TC2's 0284 (U2's 24 keys plus tally.connector.sync); check app.file_purpose_grant(), files_purpose_check, the notification and activity checks and app.next_document_no() against main's latest before keeping yours. After the union check for lost closing braces, cut switch cases and doubled lines (every merge today lost one), and the matrix fixture's offsets against TC2's and J5's. js-budget.json: keep main's entries and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern. Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. Commit with the subject "report: fn3-collections prepped after j5".

lane: 181
role: fix
branch: feat/f4-attendance-expenses
run_file: docs/runs/phase4/f4-attendance-expenses.md
wait_for: review: f4-attendance-expenses done
done_when: report: f4-attendance-expenses fixes
note: Fix every finding of medium or worse as the review states it, each with its test; a low finding when it takes under 30 minutes; for any finding you do not fix, say why in the report. The lead reads the fix diff at integration (overnight: no lead triage first). Do not take main in. Commit with the subject "report: f4-attendance-expenses fixes".

lane: 183
role: build
branch: feat/tc4-connector-updates
run_file: docs/runs/phase5/tc4-connector-updates.md
wait_for: report: tc4-connector-updates early check
done_when: report: tc4-connector-updates done
note: continue to done. The lead read the early check: decisions 1 to 10 stand. One security point to fix first: %ProgramData% subfolders inherit write rights for BUILTIN\Users (create files and folders), so a local user could plant or replace the executable the service runs, or race the swap. The install (the README's install steps and any script you ship) must break inheritance on %ProgramData%\ShaktiTallyConnector (and bin) and grant full control only to SYSTEM, Administrators and the service's own account, read and execute to Users (icacls, stated exactly); the updater refuses to swap, and says so in its report, when the folder or the running executable is writable by any other account (check the ACL on Windows; a unit test with the check's decision pure and the ACL reading behind an interface). Name in SECURITY that the trial's temporary file lives in the same locked folder. Then the next lane as your report says: Integration health (version against the latest release, last sync per company, lag, queue depth, the update report), Admin › Integrations › Tally's publish form, action and list, the outage script with its numbers in docs/04-architecture-appendix/, the journeys' specs (the lead runs them at integration if a seat cannot sign in), phase5 §9.2's Built record and SECURITY's lines; then build, js-budget, copy-lint, format:check and the whole-repository lint. For the owner in the done report: the signing key (openssl genpkey -algorithm ed25519), the secret TALLY_CONNECTOR_SIGNING_KEY, the public half's pull request, and checks-ok for the workflow. Commit with the subject "report: tc4-connector-updates done".

lane: 188
role: fix
branch: feat/f4-attendance-expenses
run_file: docs/runs/phase4/f4-attendance-expenses.md
wait_for: review: f4-attendance-expenses re-checked
done_when: report: f4-attendance-expenses fixes 2
note: the re-check's one condition before the merge: reword apps/field's checkIn.selfieIntro (and the matching notes in SECURITY §8 and DATABASE §7) so the 90-day promise covers the office's copy only, saying plainly that the phone may keep its own copy until the app clears it (final plain words, no technical terms; Hinglish only where the field app's copy already uses it). Name the cached copy's deletion as a follow-up waiting on the owner's go-ahead for expo-file-system. Then field jest, copy-lint (if it covers the field catalogue), format:check and the folder's lint. Run it beside lane 183 (two agents at most). Commit with the subject "report: f4-attendance-expenses fixes 2".

lane: 190
role: fix
branch: feat/tc4-connector-updates
run_file: docs/runs/phase5/tc4-connector-updates.md
wait_for: review: tc4-connector-updates done
done_when: report: tc4-connector-updates fixes
note: the lead's triage: fix all ten findings in one round, each with its test where code changes. 1 (High): the signing job runs only for a tag whose commit is on main (fetch main and check it is an ancestor; refuse otherwise with a plain sentence), and only in a GitHub environment, `tally-connector-release`, which holds the secret as an environment secret (not a repository secret); name for the owner, under "For the owner", the environment with the owner as required reviewer and a tag ruleset limiting who may create `tally-connector-v*` tags (the lead never changes environments, secrets or rulesets). 2 (Medium): split the workflow: a build job with no secret (install, tests, build, the version check) uploads the executable as an artifact; a separate signing job in the environment downloads it, installs nothing, runs only Node's built-in crypto on the file's hash (no workspace dependencies: a standalone script that imports node: modules only), and a third job with contents: write attaches the files; permissions least per job; every action pinned by SHA. 3 (Medium): after a swap, the new version must confirm a heartbeat answered by the BOS within the trial's time; otherwise the guard rolls back as it does for a failed start; test a swapped version that runs but never reaches the BOS. 4 to 10 (Low) as the review proposes: count only the release's own failures against it with the right advice; record the swap before renaming (or make the record and the rename recoverable after a power cut); hash .next again and check the folder before the trial; redirects only to objects.githubusercontent.com and release-assets.githubusercontent.com (whichever GitHub uses for release assets, both if unsure); report and count every error in prepare(); plain words on the Executive's screen ("Check code", "the version's release page"); the form's Publish as the form's own action. Then the checks of your done stage. Commit with the subject "report: tc4-connector-updates fixes".

lane: 193
role: fix
branch: feat/tc4-connector-updates
run_file: docs/runs/phase5/tc4-connector-updates.md
wait_for: review: tc4-connector-updates re-checked
done_when: report: tc4-connector-updates fixes 2
note: the re-check's new low point 11: in service.ts set confirmBy to undefined beside confirmBy?.cancel() in the heartbeat callback, and stop options.stopped from accumulating the same way, with a unit test that many hourly waits leave one pending listener; then the connector's tests, typecheck of the connector, its folder's lint and format:check. Commit with the subject "report: tc4-connector-updates fixes 2".

lane: 208
role: prep
branch: feat/fn4-stock-valuation
run_file: docs/runs/phase5/fn4-stock-valuation.md
wait_for: none
done_when: report: fn4-stock-valuation prepped after r3
note: A re-take: take main in as the prep prompt says. main now holds R3 #317 (migrations 0288 to 0291: 0288_r3_warranty_claims, 0289_r3_warranty_claims_rls, 0290_r3_installed_base_rls, 0291_r3_warranty_ledger), #323, #324 (merge-union.py rewritten: run it before `git add`; it repeats a shared block ending, leaves an unsure hunk as a conflict with the reason, warns where both sides changed the same base lines, parses every resolved file and exits 1 on a failure; read every hunk it prints), #326 (audit and outbox writers insert in batches), and possibly #325 and #327 (tests and a workflow). The slice's migrations go after 0291, with journal times after main's. Carry every line of main's latest in each shared definer and check you redefine: R3 added to app.next_document_no() and document_sequences_doc_type_check; check app.platform_only_permissions(), app.file_purpose_grant(), files_purpose_check, the notification and activity checks against main's latest before keeping yours, and the matrix fixture's offsets against R3's. js-budget.json: keep main's entries (R3 raised /price-master to 252, /catalogue to 250, /inventory/serials/[id] to 243) and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern. Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. J3 is being prepped after R3 in the lead's VM and merges first; this prep saves the work of the R3 merge, and a light re-take after J3 follows. Commit with the subject "report: fn4-stock-valuation prepped after r3".

lane: 209
role: build
branch: feat/sr1-hardening
run_file: docs/runs/phase7/sr1-hardening.md
wait_for: none
done_when: report: sr1-hardening done
note: briefed by the lead 30-11-2026 from main ffd1f872 (#325 and #327 merged). SR1 part two: the engineering findings M2, L8, L9, L12, L1 and L3 of part one (#328, open; the findings are on origin/feat/sr1-security-review until it merges).

lane: 211
role: prep
branch: feat/d2-dispatch
run_file: docs/runs/phase3/d2-dispatch.md
wait_for: none
done_when: report: d2-dispatch prepped after r3
note: A re-take: take main in as the prep prompt says. main now holds R3 #317 (migrations 0288 to 0291: 0288_r3_warranty_claims, 0289_r3_warranty_claims_rls, 0290_r3_installed_base_rls, 0291_r3_warranty_ledger), #323, #324 (merge-union.py rewritten: run it before `git add`; it repeats a shared block ending, leaves an unsure hunk as a conflict with the reason, warns where both sides changed the same base lines, parses every resolved file and exits 1 on a failure; read every hunk it prints), #326 (audit and outbox writers insert in batches), and possibly #325 and #327 (tests and a workflow). The slice's migrations go after 0291, with journal times after main's. Carry every line of main's latest in each shared definer and check you redefine: R3 added to app.next_document_no() and document_sequences_doc_type_check; check app.platform_only_permissions(), app.file_purpose_grant(), files_purpose_check, the notification and activity checks against main's latest before keeping yours, and the matrix fixture's offsets against R3's. js-budget.json: keep main's entries (R3 raised /price-master to 252, /catalogue to 250, /inventory/serials/[id] to 243) and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern. Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. J3 (#329, 0292 to 0294) merges first and F4 is prepped in the lead's VM; this prep saves the work of the R3 merge, and a light re-take after J3 follows. Commit with the subject "report: d2-dispatch prepped after r3". D2 is 51 commits behind (from before F2, TC2, J5 and R3); D2 and J9 both redefine app.whatsapp_milestone_subject() and app.whatsapp_queue_milestone() (J9 is not on main; keep main's latest and D2's `dispatched` milestone). Its migrations are 0285 to 0296 on its branch (twelve): renumber after 0291.

lane: 219
role: review
branch: feat/hp1-help
run_file: docs/runs/phase7/hp1-help.md
wait_for: report: hp1-help done
done_when: review: hp1-help done
note: Tier C review (seat 3 built it). Weigh above all: that nothing in a help file can reach the page as markup (the renderer builds React elements only; try a `<script>`, an `<img onerror>`, a `javascript:` and a `data:` link, an unclosed `**`, a very long line); that the registry reads files only by a registry name (no path from the request reaches the file system); that `help.feedback.submit` is people-only, audited without the words, length-checked, and its notice reaches only the company's Executives (RLS on `help_feedback`, the definer `app.notice_feedback_people()`); that the guide route prints only the caller's own role's guide and renders light; that the help text is final plain English with no technical word (§11) and says nothing the screens do not do; the six 1 kB budget raises and the `next.config.ts` tracing change. Write the findings into the run file's Review section, then commit "review: hp1-help done" and push.

lane: 225
role: review
branch: feat/hp1-help
run_file: docs/runs/phase7/hp1-help.md
wait_for: report: hp1-help fixes
done_when: review: hp1-help re-checked
note: Tier C re-check of the fix round (finding 1 was high): confirm each of the seven is fixed as the lead's triage in lane 223 settled it, with evidence on your slot database: for 1, after a feedback is sent, the audit row and the event's payload hold no word of it; for 2, `?` on Converting opens the workspace's own key list and on Leads the help panel; for 4, no request route ships or launches Chromium (next.config.ts, the guide's path through the render worker), and ADR 0009 and DEPLOY §1 stay true; for 5, the guide-links test; for 6, the cap refuses the eleventh in a day. Write the verdict under the Review section and commit "review: hp1-help re-checked" and push.

lane: 228
role: review
branch: feat/dp1-privacy-rights
run_file: docs/runs/phase7/dp1-privacy-rights.md
wait_for: report: dp1-privacy-rights done
done_when: review: dp1-privacy-rights done
note: Tier A review (seat 2 built it). Weigh above all: the export (every part's columns against what the screens mask; no cost, margin, supplier rate or bank detail; Aadhaar never; the file readable only with privacy.read for its company, only while the case names it and before it expires; the sweep removes the bytes); erasure (what it erases across the companies and what it keeps with the reason; irreversible only after the confirmation; nothing an append-only ledger or the law needs is lost; the audit rows' personal values handled as the retention job does); RLS fails closed on the three tables, Executive-only writes, GM read, agent-forbidden, `privacy.export.build` platform-only with the definers checking it; the redefinitions of app.platform_only_permissions() and app.role_may_hold() keep every line of main's latest; the public notice and the grievance contact (no placeholder, no contact block until set, nothing invented as law); the four periods named as defaults pending legal advice. Run the security suite and the privacy journeys on your slot database. Write the findings into the run file's Review section, then commit "review: dp1-privacy-rights done" and push.

lane: 232
role: review
branch: feat/dp1-privacy-rights
run_file: docs/runs/phase7/dp1-privacy-rights.md
wait_for: report: dp1-privacy-rights fixes
done_when: review: dp1-privacy-rights re-checked
note: Tier A re-check of the fix round (finding 1 was high): confirm each of 1 to 11 is fixed as the lead's triage in lane 229 settled it, with evidence on your slot database. Above all for 1: build two people of one customer, a lead of that customer and another company's lead, export each, and show each copy holds nothing of the others (messages, calls, tasks, timeline, quotes and orders only where the rule allows); for 2, the audit rows of every privacy command hold no free text; for 3 and 9, the person-only and lead erasures on a person who belongs to two customers; for 4, a customer with only an expired quote is erased; for 7, the public pages make no request-principal transaction and cache. Run the security suite and the privacy journeys. Write the verdict under the Review section and commit "review: dp1-privacy-rights re-checked" and push.

lane: 255
role: build
branch: feat/sr1-hardening
run_file: docs/runs/phase7/sr1-hardening.md
wait_for: report: sr1-hardening early check
done_when: report: sr1-hardening done
note: continue (the lead read your early check on 01-12-2026; it waited overnight unread, the lead's miss). Accepted as built, with your assumptions: the first password of an invitation not mailed; no new mail for an authenticator removed (the Executive's reset already mails); the mails awaited inside the hook (keep each send bounded by the mailer's own timeout so a slow mail cannot hold the answer past it; say what that bound is); L8 raising 42501; L12's readiness check `realtime_policies` (dev's migration is the proof the hosted role can create the policies: say so in the report for the lead); `signed_out_by_user` and the phone's `revoked` with the person in `revoked_by`; no event. A reused authenticator code (ASVS 2.8.5) is a follow-up, listed in the report, not built. Go on with the next lane as your report lists it: L9 (the JSON helper answering 415 beside readTextWithin, every JSON route the reviewer lists, a test per route, Content-Disposition: attachment in the API answer helper for JSON), L1's server actions behind the current password (Better Auth's verifyPassword, capped as you said) and the "Where you are signed in" panel on Settings › Profile with its journey and axe (sign-in works on the seats now: run it), and L3 (the show-password toggle on each password field in packages/ui and the plain strength line under new-password fields; copy in en.json, copy-lint). Do not take main in: main is at 0299 now and the lead renumbers yours at the merge. Then every check of your run file, the whole-repository lint through the lock, build, js-budget, and report: sr1-hardening done.

lane: 259
role: prep
branch: feat/d2-dispatch
run_file: docs/runs/phase3/d2-dispatch.md
wait_for: none
done_when: report: d2-dispatch prepped after 339
note: A re-take: take main in as the prep prompt says. main is `06d9c373` and holds, since your prep after R3: J3 #329 (0292 to 0294; the customer documents: it added to files_purpose_check, app.file_purpose_grant() and the documents objects), LT1 #333 (tools/load, a workflow), FN3 #335 (0295 and 0296; it added finance.reminders.process to app.platform_only_permissions()), #334 (testTag() and inLetters() in @shakti/db/testing: any test of the slice that builds text from random hex or UUIDs uses them, since twelve digits are masked as Aadhaar), #331 (0297: app_backup grants on messaging_partitions), #336 (testPhoneEnding() and testGstin(): any test phone or GSTIN of the slice uses them), DR1 #338 (tools/ops), and #339 (0298_lead_search_indexes, 0299_lead_search_scored: app.lead_search_ids() and three search indexes). The slice's migrations go after 0299, with journal times after main's (FN4 #337, 0300 and 0301, may merge first in the morning: then a light re-take moves them by two). Carry every line of main's latest in each shared definer and check you redefine (app.platform_only_permissions(), app.role_may_hold(), app.file_purpose_grant(), files_purpose_check, app.next_document_no(), document_sequences_doc_type_check, the notification and activity checks, the matrix fixture's offsets), and grep BOS_PREFIXES and CLIENT_SCOPES for a key used twice. js-budget.json: keep main's entries and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern; raise by 1 kB any page within 0.1 kB of its budget (CI measures slightly more). Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. Lessons from F4's and TC3's preps (lanes 253 and 256): taking main's js-budget.json whole drops the slice's own page entries (put them back); a definer the slice redefines may have gained a line on main with no conflict marker (F4's app.file_purpose_grant() lost J3's customer_document line, TC3's app.platform_only_permissions() lost FN3's finance.reminders.process); a test example on main may name a table the slice builds (TC3's data-docs test). `pnpm audit` fails on every branch on the new glob advisory GHSA-qxr8-q827-836c, which #340 answers: treat the audit step as answered and change no package or checks file. D2's migrations are 0292 to 0303 on its branch (twelve): renumber after 0299. D2 and J9 both redefine app.whatsapp_milestone_subject() and app.whatsapp_queue_milestone() (J9 is not on main; keep main's latest and D2's `dispatched` milestone). D2 follows TC3 in the queue. Commit with the subject "report: d2-dispatch prepped after 339".

lane: 262
role: fix
branch: feat/sr1-hardening
run_file: docs/runs/phase7/sr1-hardening.md
wait_for: review: sr1-hardening done
done_when: report: sr1-hardening fixes
note: The lead's triage of the review (no high, so no re-check; the lead reads the diff). Fix here, each with its test: (1, medium) the sign-out dialog uncontrolled: read the password from FormData in onSubmit, clear the box through a ref after a refusal, and a unit or journey check that the typed password never appears in the serialized DOM (outerHTML); (2) the strength line resets with the form (the form's reset event), with a case after a refused submit; (3) the toggle 44 px on phones (max-md:size-11, max-md:right-0); (4) a wrong current password before a sign-out is audited (an auth.* event through SESSION_EVENTS or the action's own audit of the refusal, outcome failure, never the password), with a test; (5) a send past its 5-second bound handed to after() through a deps.background(promise) hook wired in defaultAuthDeps(), with a log line when a late send completes or fails; (7) realtime.md's step 7 corrected, the readiness check and its remedy (drop policy bos_spike_self_send on realtime.messages;) in INCIDENTS §1 and DEPLOY §1 step 8, and DATABASE lines for the bos_realtime schema, its two functions and the two policies (single targeted lines, by hand); (8) spikePolicyCount(schema) run inside the rolled-back stand-in transaction so the down path runs, and a web test that endOwnSession on the caller's own session answers session_is_current with the row still live. Follow-ups, not built, listed in the report: 9 (refuseNonJson on the other JSON routes) and the reused-code mail. 6 and 10 are the lead's (a read-only check on dev before migrating; the ASVS rows at the merge). Do not take main in. Checks: typecheck, the folders' lint, the unit tests, the security suite on a fresh slot database (fresh-db.sh shakti-pg-sr1-hardening 54331 first; run the three suites one at a time), the sign-ins journey on desktop-light and phone, format:check, copy-lint, build and js-budget. Commit "report: sr1-hardening fixes" and push.

lane: 266
role: prep
branch: feat/au1-autonomy
run_file: docs/runs/phase6/au1-autonomy.md
wait_for: none
done_when: report: au1-autonomy prepped after 339
note: A re-take: take main in as the prep prompt says. main is `06d9c373` and holds, since the branch was made from R3's main: J3 #329 (0292 to 0294; the customer documents: it added to files_purpose_check, app.file_purpose_grant() and the documents objects), LT1 #333 (tools/load, a workflow), FN3 #335 (0295 and 0296; it added finance.reminders.process to app.platform_only_permissions()), #334 (testTag() and inLetters() in @shakti/db/testing: any test of the slice that builds text from random hex or UUIDs uses them, since twelve digits are masked as Aadhaar), #331 (0297: app_backup grants on messaging_partitions), #336 (testPhoneEnding() and testGstin(): any test phone or GSTIN of the slice uses them), DR1 #338 (tools/ops), and #339 (0298_lead_search_indexes, 0299_lead_search_scored: app.lead_search_ids() and three search indexes). The slice's migrations go after 0299, with journal times after main's (FN4 #337, 0300 and 0301, may merge first in the morning: then a light re-take moves them by two). Carry every line of main's latest in each shared definer and check you redefine (app.platform_only_permissions(), app.role_may_hold(), app.file_purpose_grant(), files_purpose_check, app.next_document_no(), document_sequences_doc_type_check, the notification and activity checks, the matrix fixture's offsets), and grep BOS_PREFIXES and CLIENT_SCOPES for a key used twice. js-budget.json: keep main's entries and re-raise a page only if it still fails, by 1 kB per share, in the file's pattern; raise by 1 kB any page within 0.1 kB of its budget (CI measures slightly more). Then every integrate.sh part and the journeys and Linux baselines on all three projects; open every changed picture. This is AU1's first prep (built from 4534c16e, reviewed and re-checked; nothing blocks). Lessons from the preps after #339 (F4, TC3, J6, H3, D2): taking main's js-budget.json whole drops the slice's own page entries (put them back); a definer the slice redefines may have gained a line on main with no conflict marker (app.file_purpose_grant() lost J3's customer_document line in F4 and J6, app.platform_only_permissions() lost FN3's finance.reminders.process in TC3); the audit labels may hold a field twice (J6's stepKey); journey seed numbers may collide (TC3 moved its orders off FN3's 9111 to 9113). `pnpm audit` fails on every branch on two advisories (glob GHSA-qxr8-q827-836c, answered by #340; cross-spawn GHSA-ghv9-86vm-4v8m, waiting for the owner): treat the audit step as answered and change no package or checks file. Renumber AU1's migrations (0292 to 0295 on its branch) after 0299. AU1 redefines files_purpose_check, app.platform_only_permissions() and app.role_may_hold() (keep every line of main's latest, J3's purposes and FN3's finance.reminders.process included, and add AU1's); HP1 (lane 265, seat 1) merges before AU1 and redefines the same objects, so a light re-take after HP1 carries HP1's lines. AU1 adds prompt and model paths that its review asked to be checks paths: keep them as reviewed. AU1's slot runs on your second slot database if the SR1 fix lane holds 54331 (the prep prompt's 54340), never both on one. Commit with the subject "report: au1-autonomy prepped after 339".
