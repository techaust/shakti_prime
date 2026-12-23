# A joined customer keeps every paper and project

| | |
|---|---|
| Branch | `fix/fu-joined-customers` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): which record a customer's papers and projects belong to |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; early check built by seat 10 (lane 570), Opus 5.6 at high |
| State | early check pushed |
| Next step | the lead reads the early check, then a lane with the note continue for point 3 |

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
