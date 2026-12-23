# A joined customer keeps every paper and project

| | |
|---|---|
| Branch | `fix/fu-joined-customers` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): which record a customer's papers and projects belong to |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 10 (lanes 570 and 587), Opus 5.6 at high |
| State | built, the whole security suite green on a fresh database |
| Next step | the review (Tier A), then prep: renumber the two migrations, merge with `fu-sales-truth` |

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
