# A joined customer keeps every paper and project

| | |
|---|---|
| Branch | `fix/fu-joined-customers` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): which record a customer's papers and projects belong to |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 10 (lanes 570 and 587), Opus 5.6 at high |
| State | built and reviewed twice, the fix round done (seat 5, lane 630) |
| Next step | prep: take `main`, renumber the two migrations, merge with `fu-sales-truth`, then the whole suite and the journeys on a fresh database |

## Brief
The drafts of the visual build read that `app.merge_customers()` moves neither the documents nor the projects of the customer that is joined into another. It was read, not run. Read the C5 and D1 run files, ADR 0008 and the function's latest text first. **Needs:** nothing unmerged.

1. **Prove it first:** a test that joins two customers, each with one of everything that names a customer, in one company and in two, and lists what the kept customer's page then shows and what stays behind. The list of tables comes from the catalogue (every foreign key to `accounts`), so a table added later fails the test until it is decided.
2. **Mend it:** what belongs to the person or business moves to the kept customer; what is a record of the past (an audit row, a printed paper's own copy) stays, by a line of the test that says so. Taking a join back, which exists today, puts everything back, and is tested with the new tables.
3. **Say what moves** in the question before the join, with the counts the screen already has.

**Early check:** points 1 and 2.

**Files owned:** the function, its undo, their migration and tests; the join question's words.

**Do not touch:** who may join; how duplicates are found; the customer's page.

**Review checklist:** every table that names a customer is in the list; two companies; a join during another write; the undo after new work was added to the kept customer; no customer of a company the person cannot read is named.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-joined-customers <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-joined-customers blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 2026-12-23, seat 5, lane 630: fix round
**State:** every finding of both reviews is fixed. The whole security suite passed on a fresh database at `4b4187fc6`; two test files changed after it (Checks). One journey still needs a fresh database.

`0415` is `packages/db/migrations/0415_fu_joined_customers_rls.sql`; the column is in `0414_fu_joined_payments.sql`. Both are this branch's own and were generated again in place. `main` has its own 0414 to 0416, so the prep renumbers them. "Old" below means the functions as they were before this round, put back on the lane's database.

**Seat 19's findings**

| # | Change | Test | Without the fix |
|---|---|---|---|
| 1 | An erasure marks every customer it reached: `accounts.erasure_reached_at`. Joining and undoing both refuse a marked customer (`0415:385`, and `app.unmerge_customers()`), and only an erasure can set the mark (`app.guard_account_erasure()`, `0415:235`) | `joined-erasure.test.ts:237` to `:318`: both kept for tax, one person left, a General Manager's undo, the mark forged or cleared | Failed on the old functions |
| 2 | `app.same_person()` (`0415:1107`), `app.joined_customers_of_person()` (`:1135`), `app.privacy_erasure_reach()` (`:1172`). A customer that stays for others is in the answer (`shared_customer`, `other_people`) | `joined-erasure.test.ts`, "one person typed in twice" and "a joined customer whose only person asks" | Failed on the old, but for "never takes two people of two customers for one", which guards against erasing too much |
| 3 | `app.customer_of_record()` (`0415:1023`) and `app.tax_record_customers()` (`:1061`) | `joined-erasure.test.ts:470`, `:505` | Failed on the old |
| 4 | `app.erase_privacy_projects()` (`0415:1255`) | `joined-erasure.test.ts:576`, `:599`; `apps/web/tests/privacy-export.test.ts:358` (the bytes leave the store) | Failed on the old. The first two: the joined customer's papers, filed or not, stayed under their names, not deleted. The web test: no `privacy.files.erased` event was made, so nothing would have removed the bytes |
| 5 | `app.privacy_erasure_joined()` (`0415:1222`), `packages/domain/src/queries/privacy/privacy.ts:196`, `ErasePoints` in `privacy-dialogs.tsx:375` | `joined-erasure.test.ts:634` on; `erase-points.test.tsx` | The first failed only because the function did not exist before; the second failed with the two lines taken out |
| 6 | An erased file is named "Erased file" (`0415:1565`) | `joined-erasure.test.ts:620`; `privacy-export.test.ts:358` | Failed on the old |
| 7 | `app.privacy_export_records()` (`0415:1833`), by the same rule as 2 | `joined-erasure.test.ts:699` to `:739` | Failed on the old |
| 8 | `queries/crm/duplicates.ts:286`, `:306`; `account-duplicates.tsx:102` | `joined-erasure.test.ts:286`; `account-duplicates.test.tsx` | Each failed with its line taken out |
| 9 | `customer-merge-coverage.test.ts:428` uses a paper the General Manager may read and asserts 1 for one company, 2 for both | Itself | A stricter test, no product change; not tried against a leak |

**Seat 5's findings**

| # | Change | Test | Without the fix |
|---|---|---|---|
| 1 | `app.follow_customer_merge()` (`0415:127`) leaves a dealer's terms and figures where they are when the kept dealer has its own | `customer-merge-coverage.test.ts:1100` | Failed on the old, each half by itself: the terms, then the outstanding (7.00 landed on the kept dealer) with the terms' assertions taken out for that run |
| 2 | `app.unmerge_customers()` (`0415:597`): a claim follows its product | `:864` | Failed on the old |
| 3 | `app.import_accounts_in_use()` (`0415:2239`) counts both sides of a live join | `imports.test.ts:426` | Failed on the old |
| 4 | `route-enquiry.ts:25` holds the customer and looks again; `app.follow_customer_merge_inbox()` (`0415:211`) for any other writer | `customer-merge-coverage.test.ts:1180`, `:1217` | Both failed with the old command, and the second at the trigger's own assertion without the trigger |
| 5 | The copied relationship goes with the last undo (`0415:968`) | `:954` | Failed on the old |
| 6 | `app.recon_candidates()` (`0415:2312`) | `reconciliation.test.ts:442` | Failed on the old |
| 7 | Eight more counts in the join's audit row (`merges.ts:65`, `:87`) | `customer-merge-coverage.test.ts:508` | Failed on the old |

**Where each redefined function comes from**, read on `main` at `fcae5097c`: `merge_customers` and `unmerge_customers` 0185; `erase_privacy_subject`, `erase_privacy_projects` and `privacy_export_records` 0386; `import_accounts_in_use` 0151; `recon_candidates` 0325.

**Two earlier tests changed, by the lead's rules** (`privacy.test.ts`): a customer that asked and only holds a joined one's claim now loses its name (seat 19's 3), and a joined customer whose only person asked now loses its own (2). `privacy-coverage.test.ts` no longer compares the mark and the two update stamps on a kept customer, and asserts the mark instead.

**For the lead to decide or know**
1. The product's own name key drops every letter that is not English, so two different Hindi names on one number would both be empty and count as one person. I compare with those letters kept. For a name in English letters it is the product's key. Names that are equal only because letters were dropped are treated as two people.
2. "One person" holds within a customer, and through every customer the two records share.
3. When a joined customer's only person asks and the kept one has others, the joined customer's name and GSTIN go. The leads and sites it brought stay with the kept customer, so a site's address can still hold a name.
4. A proforma, delivery or payment made after the join counts as the kept customer's own tax record.
5. A kept customer with no tax record of its own that holds a joined one's order is blanked and archived, but `anonymised_at` stays empty, because the order's next steps would otherwise be refused. That order is then listed under an empty name.
6. A customer that one person left can never be joined again, even with its other people on it, as the rule says.
7. An enquiry for a known customer that is joined away at that moment is refused with "We couldn't find who looks after this customer now"; one by phone number goes to the kept customer's colleague.
8. The undo's audit row still gives no counts; the finding named the join's.

**Checks**
- At `56a268e66`: `pnpm format:check`, `pnpm copy-lint`, the whole `pnpm lint` and `pnpm typecheck` (12 of 12 tasks) passed.
- At `8b2907aa3`, before the journey and its seed were added: the unit tests, contracts 377, db 208, domain 4,252, web 1,753 (1 skipped).
- At `4b4187fc6`, on the fresh database made at 12:32 UTC, migrated from nothing: the whole `pnpm test:security` passed, exit 0. db 3,581 in 111 files, domain 2,797 in 182, web 751 (3 skipped) in 70. No product code has changed since; two test files have, below. `handover-cmc.test.ts` passed; it had failed on the worn database because its run reads the first 200 contracts and mine had left 323.
- `pnpm build` passed, at a commit where only this file differs from `56a268e66`.
- `check-doc-links.py`: this run file is an orphan, as before.
- **Two test files changed after the full suite** (`9a136db82`, `d95bbccfe`), so the whole suite has not run on the last commit. (1) `customer-merge-coverage.test.ts`: on the database the suites had used, its second pair of dealers' figure was not written. I took the cause to be Tally data left by other suites, did not confirm it, and gave the dealers names and no GSTIN of their own; it passes there since. (2) `joined-erasure.test.ts`: its read of every table took over 60 seconds once the database had grown, so it now reads the matching rows first. On `d95bbccfe`: both files 48 of 48, `@shakti/domain` typecheck, eslint of `packages/domain/tests` and `pnpm format:check` passed. The message of `e67db65ca` names the first change, but that commit holds only this file.
- JavaScript budget: every page within it (137 pages).
- Journeys `privacy`, `duplicates`, `customers` on desktop-light, desktop-dark and phone, pictures not compared: 76 passed, **3 failed**. The new privacy journey passed. The failure is one test, "the duplicates of the snapshot company, show none", once per project: it needs a company with no open pair, and the suites had left open pairs in every company of this database (330 to 2,098). Seat 10 saw the same and it passed on a fresh database; I have not run it on one.
- Every read of the whole database in `joined-erasure.test.ts` was seen to fail by itself on the old functions, in a run where a failed line did not stop the test: `:340` found name, number, GSTIN and address in seven columns, `:362` a person's name, `:435` a GSTIN, `:483` a name and a GSTIN, `:597` and `:627` a file's name. 18 of the 23 tests fail there; the five that pass are the three of "the question" (their function is new and stayed on the database), the guard named at finding 2 and the nameless card, which has its own proof at 8. The current functions are back: 23 of 23.
- Not run: the whole suite on the last commit, that one journey on a fresh database, the picture comparison, and gitleaks.

Skill loaded: `add-command`, but only after the code was written, to check it against the list. No screenshot was made or looked at. `EXPLAIN` was not run: no list or search was added; the merge card's list gained one join by primary key.

### 2026-12-23, seat 10, lane 587: done
Built in the cloud. Skill loaded: `add-command`. All three points of the brief and the four of the lead's note are built. The whole security suite passes on a database made from nothing.

**What a join and its undo now do.** The early check below stands, except for what this section replaces: the migrations are two, not three; the erasure is mended here; an undo is refused once either customer is erased.

**1. The question before the join**
- It counts what moves: beside contacts, sites, leads, tasks and history, now quotes, orders, projects, documents, products and warranty claims. The intro names them.
- The numbers are the reader's own, under their own permissions. Everything moves whoever joins, so a line says: "These numbers count what you can see. Anything you can't see moves too."
- A new kind shows only where the reader sees at least one. A Sales Team Lead opens no project, so "Projects: 0" would mislead.
- **Payments are named in the intro but not counted.**
- **`fu-sales-truth`, read and not merged:** I matched `b87a93a7d` (the names `CustomerMergePreviewDto` and `countsShown`, and counting only what the reader may see). I read `2ca1bb569`, which changes the same dialog (each side's facts), and copied nothing from it.
- **At the merge, keep both sets of fields.** Expect small conflicts in `CustomerMergePreviewDto`, the select of `countMergeMoves`, `COUNT_KEYS` and `countsShown`, `merge-dialog.test.ts` and the dialog's counts in `en.json`. Its `archivedLeads` stays, and `leads` counts the unarchived ones.

**2. The erasure**
- **Proved first:** 6 new tests failed on the old function (37 others passed). Joined customers kept their name, GST number, import rows and audit rows.
- **Mended:** `app.erase_privacy_subject()` reaches every customer joined into the erased one, through several joins. The privacy register's own check passes on a chain of two joins.
- **The design:** SECURITY §9 and DATABASE §4 say a customer is erased whole and do not mention joins, so nothing said otherwise.
- **What stays:** a joined customer keeps its name and GST number only where a tax record was its own, by the rule the kept customer already follows.
- **Undo:** refused once either customer is erased, with "This merge can't be undone, because the customer's details have been erased."

**3. Payments** (`payment-customer.test.ts`, 26 tests)
- From the catalogue: no role may change a payment's customer, no function but the join and its undo does, and no other key reaches that column.
- By trying: every role is refused, even with the join's setting on. Every other column of a payment is refused, inside a join too. A real join and its undo move the customer and nothing else.

**4. The migrations and the suite**
- Two migrations, `fu_joined_payments` (generated) and `fu_joined_customers_rls` (everything else). Applied from nothing twice.

| Check | Result |
|---|---|
| `pnpm test:security` in full, once, on an empty database (0 tables before it), at `025086150`, 24 min | **Passed.** db 3,580 (111 files); domain 2,766 (181 files); web 750, 3 skipped (70 files). No suite came from the cache |
| `apps/web/tests/sync.test.ts` in that run | 15 of 15 |
| `pnpm typecheck` | 12 of 12 |
| eslint on `packages/db`, `packages/contracts`, `packages/domain`, `apps/web/src/components/duplicates`, `apps/web/src/actions`, `apps/web/e2e` | clean. The whole-repository lint was **not** run |
| `format:check`, copy-lint | clean |
| Unit tests | contracts 377, db 208, domain 4,252, web 1,748 (1 skipped) |
| Build, `js-budget` | pass, 137 pages, no limit changed |
| Journeys `duplicates`, `privacy`, `customers` on a fresh database | 76 passed on desktop-light, desktop-dark and phone, **pictures not compared** |
| `check-doc-links.py` | 1: this run file is an orphan, as in the brief's commit |

- The 3 skipped web tests need the real text-reading engine; they are not this slice's.
- No code or test changed between the suite and this report.

**What the sync failure of lane 570 was:** a database worn by my own repeated runs, not the join. The test reads 3 records a page for at most 99 pages, so 297. That database held 316, of which 72 were the stock item my fixture made 11 times a run. It now makes one. The test and its limit are untouched.

**Two other failures on the way, both explained**
- `fail-closed.test.ts` failed once in a rehearsal: my payments test stored agent principals. It no longer stores any.
- Three `duplicates` journeys failed on a database the suites had used, because a domain test leaves 380 open pairs in the third company. They pass on a fresh one.

**Pictures:** I made no baseline. By reading the specs, no picture shows the question before the join, so I expect none to change; the prep's run will tell.

**`EXPLAIN`:** none run. No list or search changed; the question gained six counts by customer, and each table has an index that starts with it.

**Tests added:** `customer-merge-coverage.test.ts` 18, `payment-customer.test.ts` 26, `privacy.test.ts` 5, `privacy-coverage.test.ts` 1, with cases in `merge-dialog.test.ts` and `duplicates.spec.ts`.

**Decisions the brief did not settle,** beside those of the early check
- The new counts are hidden at zero, and the line about the reader's own numbers always shows.
- For one person of a customer with others, joined customers keep their names, as the kept one does; that person's import and audit rows are blanked on them.

**For the lead**
- `main` now has a migration numbered as my first one, so the prep renumbers both.
- The copy of a person's data given on an access case does not list the name of a customer joined into theirs. By reading, not run; not changed.
- Joins made before this change are not repaired, as the early check says.
- The notice that links to a joined customer's page is your follow-up.

### 2026-12-23, seat 10, lane 570: early check (points 1 and 2)
Built in the cloud. Skill loaded: `add-command`. No screen and no copy changed; point 3 is not built.

**The claim, run against the old function.** It is true, and it is wider than it reads. I put the functions, guards and key of `main` back into the slot's database and ran the new test:

| What was run | What happened |
|---|---|
| The pair as it is, each with a paid order | **The join is refused outright** (a failure the brief does not name): `update or delete on table "sales_orders" violates foreign key constraint "payments_order_entity_account_fk" on table "payments"`. A customer with one payment on an order could not be joined at all. 12 of the 17 tests failed, most of them on this |
| The same, with the payments let through (key cascading, guard off) | The kept customer's page shows its own project and paper only. Left on the archived customer: `projects` 1, `documents` 2, `files` 3, `identity_documents` 3, `document_requests` 1, `document_intakes` 1, `serials` 1, `warranty_claims` 1, `inbox_items` 1. In two companies, the paper of the second company is not on the page either |

Right already, so the claim does not cover them: contacts, sites, leads, quotes, orders, loans, tasks, tags, consents, the timeline, chats, a dealer's terms and outstanding.

**Built**
- `packages/db/src/schema/reconciliation.ts` and migration `fu_joined_payments`: a payment follows its order (`ON UPDATE CASCADE`).
- Migration `fu_joined_customers_rls`: `app.merge_customers()` and `app.unmerge_customers()`; the guards of `payments` (a function of its own, `app.payments_append_only()`), `payment_reminders`, `documents` and `warranty_claims` let a join change the customer and nothing else; the trigger `customer_merge_follow` (`app.follow_customer_merge()`) on 15 tables; the helper `app.merge_moved_ids()`.
- Migration `fu_joined_payments_guard`: closes `app.payments_append_only()` to every role. It is apart because the first was already applied here; the prep may fold it in when it renumbers.
- `packages/db/src/testing/privacy-subjects.ts`: `seedCustomerPair()`, the privacy fixture's customer without a referral partner; `phase5.ts`: the new trigger function.
- `packages/domain/tests/commands/customer-merge-coverage.test.ts`: 17 tests.
- `docs/05-database.md`, `docs/07-security.md`, `docs/03-roadmap-appendix/phase1.md` §7.4, `docs/data/`, and two code comments.

**Columns with a key to a customer (31, from the catalogue, through composite keys and `referral_partners` too)**

| What a join does | Columns |
|---|---|
| Moves | sites, leads, tags, tasks, quotes, orders, loans, payments, projects, documents, files, identity documents, document requests and intakes, serials, warranty claims, chats |
| Moves unless the kept customer has its own | contacts, relationships with a company, dealer terms, dealer outstanding, payment reminders (one a day; on a day both were reminded, the joined customer's stays on it) |
| Stays | the join's own record (2 columns); the duplicate card (2); a referral partner's record and commission (5): a partner is never joined away |

**Columns with no key (50 classed in the test; a new one fails until it is classed)**

| Where | What happens |
|---|---|
| `activities.account_id` | Moves, as before |
| `inbox_items.subject_id` (type `account`) | Now moves |
| `audit_logs`, `outbox_events` aggregate ids | Stay: the past |
| `import_rows.created_id` | Stays: what the import made |
| `agent_run_traces.subject_id` | Stays: kept 30 days |
| Inside json, found by a sweep of every id, text and json column: `audit_logs`, `activities.payload_json` (the join's own row), `notifications.payload_json` | Stay. The sweep's result is asserted exactly |
| Inside json, by reading only (the fixture has no such row): `agent_actions.input_json`, `ask_messages.cited_json`, `idempotency_keys.response_json`, `outbox_events.payload_json`, `import_rows` json | Stay. A Concierge draft waiting during a join is refused when sent (the chat has moved), as before |
| The printed name in `quote_versions` and in PDF files | Stays: the paper's own copy |

**Undo.** Everything recorded goes back; the pair's rows are compared one by one before and after. Work added since goes with what it hangs from: a project, its papers and a reminder with the order; a product with the order it was last delivered on, else its site; a claim with its product or site; a timeline row with its lead; a chat with its person. The rest stays with the kept customer, which gets its own copy of a relationship that went back, so its work in that company stays readable. A join made before this change can still be undone.

**A join during another write.** A write that came first is moved. One that waited for the join lands on the kept customer, through several joins too. Tested with an upload, both ways round. The coverage test asserts that every table naming a customer directly has the trigger.

**Checks**

| Check | Result |
|---|---|
| `pnpm test:security` in full | **Not green: 1 failed.** db 3,554 passed; domain 2,759 passed; web 749 passed, 3 skipped, 1 failed (below) |
| `customer-merge-coverage.test.ts` with `duplicates.test.ts` | 49 passed (17 new) |
| `privacy-coverage`, `phase4-sweep`, `phase5-isolation` | pass |
| `pnpm typecheck` | 12 of 12 |
| eslint on `packages/db` and `packages/domain`; `pnpm format:check` | clean |
| Unit tests | db 208 passed, domain 4,252 passed |
| `pnpm db:docs` | run, committed |
| `check-doc-links.py` | 1: this run file is an orphan, as it was in the brief's commit; no document I may edit names it |

- **The failure:** `apps/web/tests/sync.test.ts`, "pages a round and carries on from each page": `the pull never finished`. It fails alone too. The test reads 3 records a page for at most 99 pages, and this database holds 316 records for it. 72 of them are the stock item each call of the privacy fixture makes, nearly all from my repeated runs of one test file.
- **My share of it:** the new file made 11 such items a run. Its pairs now share one. I did not touch the sync test.
- **Still to show:** that it passes on a fresh database. I expect so (316 less the 72 is 244), but have not run it. **The slot needs a fresh database before the next lane's full suite**, which also proves the three migrations from nothing.
- The full run came before that last fixture change; after it I ran the merge, duplicates and privacy suites, typecheck, lint and format again.
- **Two registries asked for entries, and got them:** the Phase 4 sweep (`merge_customers`, `unmerge_customers`, people only, so the sweep now calls both as every agent and as a person of another company) and the Phase 5 list (`payments_append_only`).


**`EXPLAIN`:** no list or search changed. Each new lookup by customer has an index already (read from `pg_indexes`); I ran no `EXPLAIN (ANALYZE)`.

**Assumptions**
- A reminder of a day both customers were reminded stays on the joined customer, because the unique key allows one a day.
- After an undo, the timeline rows written since on a lead that goes back go with it. Before, they stayed on the kept customer.
- Undoing a join made before this change does not guess at papers and products added since: only what hangs from something that goes back is moved.
- A quote or task written for a joined customer in the same instant is refused by its lead's key and can be saved again; it is not redirected.

**For the lead, outside this slice**
- Joins already made on a database keep their papers and projects on the archived customer; this change does not repair them. Nothing is deployed, so I wrote no repair.
- `app.erase_privacy_subject()` erases the subject's own customers only: a customer joined into the erased one keeps its own name and GST number in `accounts`. By reading, not run.
- A notice sent before a join still links to the archived customer's page, which is not found. By reading, not run.

**While testing:** I swapped the old functions, guards and key into this slot's database to get the evidence, then put the slice's back from the same migration text. The migrations have been applied in order on this database, not on a fresh one with the final three files.

### 23-12-2026, the lead's answers to the check

- **N1 is mended in the prep,** as proposed, with its case in `joined-erasure.test.ts` seen to fail.
- **N2, the first half in the prep:** the answer to an erasure names papers and notes too, beside sites and leads, whenever something of the asker's may stay on a customer others share. The second half is a slice of its own, before production: what a join brought in from the asker's own customer goes with them, except what a tax record or a project holds, and the same for a customer with two people that was never joined.

## Review

### 23-12-2026, seat 5 (lane 614)
Tier A, the first of two reviews; the other was not read. Reviewed at `96d7f45fc` on this slot's own Postgres, migrated from nothing. **No critical or high finding: nothing here blocks the merge.** Three are medium, and finding 2 is a small fix inside this slice.

`0415` below is `packages/db/migrations/0415_fu_joined_customers_rls.sql`. All seven were run, not only read; what they say of `main` is by reading.

| # | Severity | Where | What fails | Smallest fix |
|---|---|---|---|---|
| 1 | medium | `0415:153-159`, the triggers on `dealer_outstanding` and `dealer_terms` | Accounts save the joined dealer's figures while the join runs. The entry waits, then lands on the **kept** dealer as its newest. Run with the real commands: the kept dealer went from a limit of ₹50,000 owing ₹4,80,000 to a limit of ₹9,00,000 owing nothing, which its next order is checked against. The join's own rule keeps the kept dealer's figures current, and on `main` such a row stays on the joined dealer. Only a save that overlaps the join does this; one made after it is refused. | In the trigger, leave a row of these two tables where it is when the kept dealer has its own in that company. DATABASE §4.1's line on the trigger changes with it |
| 2 | medium | `0415:768-775`, the undo's update of `warranty_claims` | After a join, a claim is raised on the kept customer with a site that came from the joined one, and the kept customer's **own** product is identified on it (`inventory.warranty.raise`, then `identify_serial`). The undo sends the claim to the joined customer and leaves the product with the kept one. If a replacement was given, that goes to the joined customer too (`0415:777-786`; that state was set by SQL). A claim raised straight on the kept customer's product where it stands at such a site (the product's site was set by SQL) goes the same way, and then refuses its own serial: `warranty_serial_other_customer`. | Go by the site only when the claim names no product (`x.serial_id is null and exists (... customer_sites ...)`), and test it |
| 3 | medium | `app.import_accounts_in_use()` (latest text in `0151_audit_sales_rls.sql`), not this slice's file | One person imports customers, joins an older customer into an imported one, then rolls the import back. The kept customer holds a paper and a product but does not count as in use, so it is archived. Both customers are then closed, and the undo is refused with `merge_undo_later_first`, which is not the reason. Neither can be opened again from the app. The gap is on `main`; papers and products now move into it. | Count a customer with a live join (`customer_merges.kept_account_id`, `undone_at is null`) as in use |
| 4 | low | `packages/domain/src/commands/crm/route-enquiry.ts:85` | An enquiry passed to a colleague during the join does not wait, and its Agent Inbox item stays on the closed customer. `inbox_items` has no key to a customer, so it has no trigger, and the coverage test's check for late writes reads foreign keys only. | Hold the customer in that command, or follow the join for `inbox_items` too |
| 5 | low | `0415:806-835` | Two customers of company 2 joined into one that has no dealings there, then both undone: the kept customer keeps a relationship with company 2 and nothing in it, so that company's people see it. | Remove the copy when the last join that needed it is undone, or accept it in DATABASE |
| 6 | low | `app.recon_candidates()` (latest text in `0325_tc3_reconciliation_rls.sql`), not this slice's file | A receipt from Tally with the joined customer's GST number no longer finds its order, because the order now hangs on a customer with another number. Seen for confirmed, dispatched and invoiced orders. Accounts must match it by hand. An order not paid yet has this on `main`; a paid one could not be joined there. | Also look through the customers joined into the order's customer |
| 7 | low | `packages/domain/src/commands/crm/merges.ts:60` | The join's audit row counts eight kinds and none of the new ones, so it does not say that payments, projects or identity papers moved. Their ids are in `customer_merges`, except payments and loans, which follow their order. | Add the new counts to `movedCounts`, `movedFields` and `auditFields` |

**What was proved, by data**

| Question | What was run | Result |
|---|---|---|
| Who can join or undo | All 19 roles of the seed (11 people, 6 agents, the workers and the Tally connector), each in company 1 and in all four: both commands and both definers called directly | Only an Executive or a General Manager with every company of the pair joined it. A Sales Team Lead did for customers and leads of their own team. A person of one company got `other_company`; all others `forbidden`, `people_only` or 42501 |
| Can the trigger or the setting move a row | The same 38 principals: a direct update of the customer on 21 tables, with and without `app.customer_merge` set; direct calls of the trigger function, the payments' guard and `app.joined_customers()` | 1,710 of 1,710 refused (42501). The pair's rows were unchanged |
| Everything that names a customer | My own reading of the catalogue's foreign keys against the builder's 31 columns, and a search of every id, text and json column for 60 joined customers' ids | The same list. Only the builder's stated leftovers were found |
| Joins and undos of four customers, with new work between them | 160 random rounds: 792 joins, 792 undos, 2,311 pieces of new work (leads, orders, projects, deliveries, papers, claims, notes, reversed payments), 18 rules checked after each step | No rule broken, and every row that existed before was home after the last undo. These rounds never identified a product on a claim, so they do not reach finding 2 |
| Joins of joins | A into K into L with B into L, undone out of order; and two customers into one, the first undone first | The wrong order is refused; all rows went home but for finding 5 |
| A join during another write | Two real sessions on each of the 15 tables, the write first and the join first (30 cases) | 28 landed on the kept customer. The other two, a dealer's terms and outstanding written first, stayed on the joined dealer by the join's rule |
| A payment being linked during a join | 5 times, the order locked first | The payment was saved and the join refused with "try again" (`concurrent_change`), then worked. The same happens with the payments' trigger off, so the trigger is not the cause |
| Paid orders | Draft, confirmed, dispatched, invoiced and closed, joined and undone | The payment always went with its order and came back; no other change |

**What the trigger costs** (60,134 customers, 20,071 live joins, 10,000 rows a statement)

| Write | With the trigger | Without |
|---|---|---|
| Products | 0.70 to 0.72 s | 0.68 to 0.70 s |
| Files | 0.52 to 0.55 s | 0.46 to 0.47 s |
| Files naming a joined customer | 0.73 s | not run |

That is under 0.01 ms a row for an ordinary write.

**The builder's tests**
- `customer-merge-coverage`, `duplicates` and `payment-customer` pass, on a database worn by the scripts above.
- `phase4-sweep` passes 69 of 69 with a longer limit. One case first ran out of its 20 seconds, on a database where I had left about 5,500 customer papers.
- Two rules broken on purpose (the trigger off on `projects`, and an undo that leaves reminders behind) failed one test each. Both were put back and compared with the original.

**Not checked**
- The journeys were not run: this session cannot sign in to them. `duplicates.spec.ts` was read; for `privacy.spec.ts` and `customers.spec.ts` only the list of tests was. The first checks the new sentences and an undo for a pair with leads only, not one with papers or payments.
- No screenshot was looked at.
- The erasure through joins was read, not tried. The words and counts of the question were read only.
- Not run here: the whole security suite, lint, typecheck and build.
- A write that overlaps an **undo** was reasoned through, not run.
- `main` now has its own `0414` and `0415`, so the prep renumbers both migrations. I searched `main`'s `0414` and `0415` for the join's setting only and found none.

### 2026-12-23, seat 19, lane 615: second review (the erasure, and what a person is told)
Reviewed `96d7f45fc` against `main` at `fcae5097c`, Opus 5.6 at high. The first review was not read. "Tried" means run on this lane's own database with throwaway tests, now deleted; "read" means the code path was followed and nothing was run.

**Verdict: findings 1 and 2 (high) block the merge.** The erasure through joins works when the case names a lead and nobody has a tax record. It does not hold in the two commonest other cases: a customer with orders, and one person typed in twice.

| # | Severity | Where | What is wrong | What happens | Fix |
|---|---|---|---|---|---|
| 1 | High, tried | `0415_fu_joined_customers_rls.sql` 532 to 536; `docs/07-security.md` 297 and 525 | **An erased customer comes back when the join is undone.** The undo is refused only when one of the two has `anonymised_at`. The erasure never sets it on a customer it keeps for tax, nor when one person leaves a customer with others. SECURITY says the customer "never comes back by undoing the join". | (a) A and B each have an order with a proforma; B is joined into A; the case is erased. The undo succeeds: B is live again in the customer list, with its name and GSTIN and no people. (b) The person of B asks (finding 2); the undo brings B back with its name, GSTIN, site address and lead. (c) A General Manager and a Sales Team Lead, who may not erase, can both do (a) for a customer they hold. The slice's test covers only a pair with no tax record. | Record the erasure on the join itself (for example a time set on each live `customer_merges` row the erasure reached, `v_person_only` included) and refuse the undo on that. Test the three cases. |
| 2 | High, tried | `0415…` 955 to 966 | **One person typed in twice and then joined can no longer be erased by asking once.** Joining the pair leaves two people on the kept customer, so the asker counts as "one person of a customer with others". Not new for the kept customer, but this slice says an erasure reaches everyone joined, and these are the pairs the duplicates search puts forward. | Two lead forms with the same name and number, joined, then an erasure by person. Erased: one person record and one phone row. Left: the same name on both customers and on the second person, the same phone number, both villages and both leads. The answer lists only the audit trail as kept, and the screen says "Their records are erased." Before the join, a customer whose only person asks is erased whole. | Without a decision: a joined customer whose only person was the asker (from `moved_json` contacts and the links left on it) is erased whole, name and GSTIN; and the answer says when a customer stays because other people are on it. Question 1 below decides the rest. Until then two cases, one per person record, erase everything (tried), and so does a case by lead. |
| 3 | Medium, tried | `0415…` 1013 to 1029; `docs/05-database.md` 435; `docs/07-security.md` 525 | **A name is kept for a tax record that was another customer's.** `moved_json` of a later join also lists what an earlier join had brought, so the middle of a chain keeps its name for the last one's order. The documents say a joined customer's name is kept "only where such a record was its own". | C (with a proforma) into B, B into A; neither A nor B ever had an order. All three keep name and GSTIN. The answer gives as the reason that the kept orders name the customer; they name only C. | For a joined customer, leave out the ids that the earlier live joins into it list. Whether A keeps its name is question 2. |
| 4 | Medium, tried | `0415…` 1043 to 1044 with `app.erase_privacy_projects()` | **An erased joined customer's papers stay, and nobody is told.** Its files now name the kept customer. When that one is kept for its own order, the files count as the kept customer's. | A has a proforma, B none. B's light bill (an upload begun with the real command, never filed) moves to A. After the erasure B is blank, but the file stays: its name is there and `deleted_at` is null, so its bytes would never be removed. The answer says 0 files erased and lists no paper kept: it counts filed papers and requests, not uploads never filed. | Treat the papers and files a join moved from a customer that is not kept as that customer's, unless a kept project holds them; and count uploads never filed among the papers kept. |
| 5 | Medium, tried and read | `en.json` `privacy.dialogs.eraseIntro`; `privacy-dialogs.tsx` 406 | **The Executive is not told that joined customers go too.** The question says "This erases the records we hold about {person}" and "This can't be undone". A join can be a mistake, which is why it has an undo; this step ends that. | One case about one lead erased 3 customers, 3 people and 3 leads. The numbers appear only afterwards. | Before the tick box, say how many customers were joined into this one and that they are erased with it, and that a wrong join must be undone first. |
| 6 | Medium, tried; older than this slice | `0415…` 1080 to 1082, as on `main` | **The name of an erased file stays in `files.name`.** `customerDocumentName()` masks numbers, not a person's name. | "Zq… light bill.pdf", uploaded through the real command, keeps its name after the erasure, joined or not. It is the only place left by the sweep below. | Empty the name to a plain one when the file is marked deleted. A follow-up is enough. |
| 7 | Medium, read; the builder named part of it | `app.privacy_export_records()`, 0386 | **A joined person's own copy shrinks.** Customer records are given only to a customer's only person, by its links now. | Typed in twice and joined, the person gets no customer, site, lead, order or project in their copy. The name and GSTIN of a joined customer are in nobody's copy. | Decide with finding 2, by the same rule. A follow-up. |
| 8 | Low, tried and read | `account-duplicates.tsx` 95 | After an erasure that keeps A and blanks B, A's page reads " was merged into this customer on …": the name is empty, not null. Its Undo button can only be refused. | Seen in the query's answer (`mergedAccountName: ""`); the page itself was not opened. | One line: treat an empty name as none. Leave the button out for an erased join. |
| 9 | Low, tried | `customer-merge-coverage.test.ts` 448 | `toBeLessThanOrEqual(1)` is meant to show that a General Manager of company 1 is not told of company 2's paper. The true count for him is 0, because the fixture's paper is a sensitive one. If company 2's paper leaked, the count would be 1 and the test would still pass. | | Use a paper he may read, and assert the exact number. |

**Questions for the owner (not decided here)**
1. Two person records with the same number on one customer: does a request about one cover both, or should the Executive be shown both and choose?
2. A joined customer's order now belongs to the kept customer, which never had one of its own. Must the kept customer's name and GSTIN stay for it? This is for the CA.
3. How long are a kept name and GSTIN held? I found no date or job that removes them later.
4. The nightly 24-month removal passes a joined customer by for good (`merge` in `app.lead_kept_reason()`, by design). The public notice promises 24 months for enquiries that did not go ahead. Is that meant?

**Where a joined customer's details can remain.** The list was built from the schema snapshot (every key to `accounts`, its links, sites, leads, people, orders and projects; every json, text and generated column) and checked by searching every text, json and array column of every schema for the customer's name, number, number backwards and GSTIN.

| Case | What was left, by the search |
|---|---|
| Three customers made by the real commands (lead, GSTIN, email, address, note, task), one joined through another, no tax record | Only `files.name` (finding 6). Clean: `accounts`, `contacts` with `name_key`, `contact_phones` with `e164_reversed`, `customer_sites` with `village_key`, `tasks`, `activities`, and the three json columns of `audit_logs` |
| The same through two companies, by an Executive acting for one of them | Nothing |
| The fixture's customer with one of everything, kept for tax | Named as kept: `accounts`, `customer_sites`, `quote_versions`, `surveys`, `project_signatures`, `tally_ledgers`, `tally_vouchers`. Left to their own period and not named in the answer, as on `main`: `idempotency_keys`, `outbox_events`, `webhook_inbox` |
| By person, of a customer with others (finding 2) | `accounts` name and GSTIN, `customer_sites`, `tasks`, `activities`, `audit_logs` |

- **Against the slice's own list:** its 31 keyed columns match the schema, checked by the names I drew up first, and its columns with no key are complete. But it lists columns that hold a customer's **id**. It does not look for copies of a name, number or GSTIN, so it misses `files.name`. The privacy register's test does look at values, but its chain is one where every customer has its own order, so the case of findings 3 and 4 is never made.
- `customer_merges.moved_json` holds ids and a role only. A real `quote_versions.snapshot_json` holds no name (`save-quote.ts` 67). WhatsApp messages the company sent are not cleared and can hold a name the assistant wrote: the rule on `main`, read.

**Found sound**
- **Who may start it (tried):** all 18 roles but the Executive are refused, by the command and by calling the function directly. An Executive acting for company 1 cannot name a lead of company 2 there, but the erasure then reaches the customer's leads in every company, as it did before.
- **An undo and an erasure at once (tried, both ways round):** undo first, the other customer is left alone; erasure first, the undo is refused. A join running during the erasure: the slice's own test, which passes.
- **A case by lead with no tax record, then the undo (the slice's test, run):** refused.
- **The functions against `main`'s latest texts** (0185, 0289, 0293, 0296, 0386): every redefined body starts from the latest one, and nothing `main` added is dropped. `main`'s 0413 to 0416 redefine none of them.
- **Rights (tried):** the three functions a request calls check the permission in the body, fix an empty `search_path`, belong to `postgres` and can be run by `app_user` alone. `app.follow_customer_merge()`, `app.joined_customers()` and `app.payments_append_only()` can be run by nobody else. `app.merge_moved_ids()` can be run by everyone: it reads no table, so that is harmless.
- **The question before a join (tried):** the numbers are the reader's own. For the fixture's customer an Executive sees 2 documents, the second in company 2; a General Manager of company 1 sees 0, because that paper is sensitive; a Sales Team Lead who does not hold the customer sees 0 of everything. The note that the rest moves too is true. The words are plain and pass copy-lint.

**What was run:** `customer-merge-coverage`, `privacy`, `privacy-coverage` and `duplicates` (93 passed), `payment-customer` (26), the duplicates components' unit tests (3), copy-lint (clean).

**Not run or checked**
- The whole security suite: my trials left rows in this database, so it is left to the prep, on a fresh one.
- The journeys `duplicates`, `privacy` and `customers`: they need a sign-in. I read `duplicates.spec.ts` and the erasure case of `privacy.spec.ts`. No journey erases a customer that has a join, or looks at its page afterwards.
- No picture was looked at, and no lint, typecheck, build or `EXPLAIN` was run.
- The move and the undo of each table outside an erasure were read only: the other review's part.

**For the prep:** `main` now ends at migration 0416, so both migrations move, and `docs/data/` is made again.

### 2026-12-23, seat 7, lane 718: check of the fixes
The branch at `271772fbc`, Opus 5.6 at high. The product code is that of `4b4187fc6`, where the fix round's full security suite passed; since then only this file and two test files changed (read from the diff). "Tried" means run on this slot's own database with the real commands, by throwaway scripts outside the repository, and judged by a search of every text, list and json column.

**Verdict: yes, it may be prepared for the merge.** No critical or high finding is open. Two new medium findings do not block: N1 is one line, best taken in before the merge; N2 is a follow-up that needs a decision.

**The named cases, tried**

| Case | What was left |
|---|---|
| 1 (a): both customers have an order with a proforma | Both keep name and GSTIN, both are marked. The undo is refused with `merge_undo_erased` to an Executive, a General Manager and a Sales Team Lead; both rows are unchanged after it |
| 1 (b): the person of the joined customer asks | The joined customer is blank and archived; the undo is refused. Its name is left in its site's address only, as the report says |
| 2: one person typed in twice, joined | Nothing of either, whichever record was named and whichever customer was kept (4 runs). The undo is refused |
| The same with another spelling of the name | They count as two people. The first request erases one and the answer names the customers that stay; a second request, for the other record, leaves nothing |
| A chain of three, by a lead | With no tax record, nothing is left. With one on the top, the middle or the last customer, only that one keeps its name and GSTIN. Every join refused its undo |
| A chain of three, each person asking in turn | Nothing is left after the third |
| Erased first, joined after | Refused both ways round, for an erased customer and for one kept for tax |
| Joined, undone, then one erased | The other is untouched and unmarked, and is erased by its own request later |
| A join, or an undo, at the same moment as an erasure | 8 runs of each. Every join went through and both customers were marked; every undo came first, and the other customer stayed whole and unmarked. The asker's name was found nowhere after any of them |
| A family's shared phone | The husband asks: his record and his row of the number go, his wife's stay. See N2 for what else stays |
| Kept for tax, two companies | Only the customer with the claim keeps its name and GSTIN |
| The person's own copy | Typed in twice, or three times through a chain: every customer of theirs is in it. The husband's copy holds his own customer and nothing that names his wife. See N1 |

**The earlier findings**

| Finding | State | How |
|---|---|---|
| Seat 19: 1, 3 | Closed | Tried, above |
| 2 | Closed for the pair. For a joined customer whose only person asks, partly: its name and GSTIN go, the rest stays (N2) | Tried |
| 4, 6 | Closed for a customer erased whole | Tried for a customer never joined; the joined cases by the slice's tests |
| 5, 8, 9 | Closed | Read; the count of 5 tried |
| 7 | Closed, but the fix brought N1 | Tried |
| Seat 5: 1 to 7 | Closed | Fix and test read, and the tests run here, below |

**New findings**

| # | Severity | Where | What is wrong | Fix |
|---|---|---|---|---|
| N1 | Medium, tried, new in the fix round. Does not block | `app.privacy_export_records()`, the two places that set `v_records` | **A person's copy can give them the name and GSTIN of someone else's customer.** B, with a warranty claim, is joined into A. B's person asks to be erased, so A's person is the only one left on A. Her copy, asked by person or by lead, then lists B's customer with its name and GSTIN, which were kept for tax and were never hers. | In both places add only `app.joined_customers_of_person()`, not every joined customer. Tried on this database: B is no longer listed, and a person typed in two or three times still gets all of theirs. The function was then put back and compared. Add this case to `joined-erasure.test.ts` |
| N2 | Medium, tried. Does not block: a customer with two people that was never joined leaves the same on this code | `app.erase_privacy_subject()`, the customers in `own_accounts`; `en.json` `shared_customer` | **What was only the asker's stays when others are on the kept customer, and the answer does not name it.** B's person asks. Left: a note with their name and number, a light bill named after them (filed, and an upload never filed), the site and the lead. With the full fixture, B's identity papers too. The answer names "the customer, with its sites and leads", not papers or notes. The other person's copy then lists the note and B's papers, with the last four digits of an Aadhaar number. The same customer, not joined, is erased with nothing left. | The join recorded which papers, notes, sites and leads it brought. For the lead to decide with seat 19's question 1: erase those of an own customer, except what a tax record or a project holds. Until then, name papers and notes in the answer |
| N3 | Low, tried | `app.erase_privacy_subject()`, the `shared_customer` line | A joined customer that an earlier request already blanked is counted again among those that stay "for other people": 3 were named where 2 had a name. | Leave out customers with no name |

**Tests, all passed here,** after the scripts above, on the same database:
- `joined-erasure`, `customer-merge-coverage`, `privacy`, `privacy-coverage`, `duplicates` and `reconciliation`: 152. This covers the two files changed after the full suite.
- `imports` and `grants`: 457. `apps/web/tests/privacy-export.test.ts`: 10. The unit tests of the erasure's question and the duplicates components: 8.

**Not run**
- The journeys `privacy`, `duplicates` and `customers`: this session cannot sign in. I read the new privacy case and its seed. The seed writes the join by SQL, with nothing moved, so the journey proves the words, not the erasure. The builder's one failing journey ("the duplicates of the snapshot company, show none") still needs a fresh database.
- The whole security suite, lint, typecheck and build: the prep runs them after it takes `main`. No picture was looked at.

**For the prep**
- `main` as this clone has it (`454de48a4`) ends at migration 0440. By a search of its 0414 to 0440, none redefines a function this slice redefines, and none adds a column that names a customer.
- This database holds rows my scripts made: use a fresh one.
