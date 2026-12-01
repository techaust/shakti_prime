# FN4 Stock valuation reconciliation (Phase 5, wave 2)

| | |
|---|---|
| Branch | `feat/fn4-stock-valuation` on GitHub, from `main` `4a0309a3` (TC2 #314 and FN1 #309 merged) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): cost figures behind finance.cost.read |
| Usage | briefed 28-11-2026; started at lead 5h 15 %, 29-11-2026 14:25 UTC; builder on Opus 5.5 at high effort |
| State | prepped after FN3 |
| Next step | the lead's pull request |

## Brief
Build [phase5 §7.3](../../03-roadmap-appendix/phase5.md#73-fn4-stock-valuation-reconciliation) as written. Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands). Points the design leaves to you, settled here:

1. **Table `stock_valuation_checks`:** company, the month end, the BOS value (from `readStockValuation` at the month end, stored when the check is recorded), Tally's closing stock value (entered by Accounts, or from the connector's stock summary when TC2 or TC4 sends it; record which), the difference, a note, who recorded it and when. One per company and month (unique), corrected only by a new version that keeps the old.
2. **Access:** `finance.cost.read` only, by RLS and a whitelisted DTO; values never in events, audit values (ids and the month only), notifications or agent inputs.
3. **Commands:** `finance.stock_valuation.record` (and `.revise` with a reason).
4. **Screen:** `/finance/stock-valuation`, per company and month: the two values, the difference and the note, with the history of revisions. Journey: Accounts records a month's check and revises it; a GM without `finance.cost.read` gets not-found. With axe and snapshots.
5. **Adjustments** stay in Tally (BLUEPRINT §8.8): the BOS keeps the record only.

**Early check (Tier A):** once the table, the policies, the commands and the isolation tests are committed, write a short report and push `report: fn4-stock-valuation early check`, then stop.

Files owned: `stock_valuation_checks` and its migration; its commands and query; `/finance/stock-valuation`.

Do not touch: H1's valuation query (read it); TC2's tables (read them).

Review checklist: no value on any path without `finance.cost.read`; one check per company and month, revised by version; the BOS value fixed when recorded.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 5 design](../../03-roadmap-appendix/phase5.md) (§1, §3, §4, §5, §10, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the seven-day push (seats protocol v2, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier);
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: fn4-stock-valuation <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: fn4-stock-valuation blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0284 on 29-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (29-11-2026):** on `main` already: FN1 (proformas and payment milestones), TC1 (`apps/tally-connector`), TC2 (the connector's routes and the `tally_*` tables), HR1 (employees, shifts, holidays and leave), H2, U2, F2. Being built or integrated beside you: `fn3-collections` (reminders and the ageing view; a platform-only key), `tc3-reconciliation` and `fn4-stock-valuation` (each other's neighbours: TC3 owns matching and the receipts, FN4 the valuation comparison), `d2-dispatch`, `f4-attendance-expenses`, `j5-scheduling`, `j6-qc-costs`, `h3-stock-counts`, `r3-warranty`, `j3-documents`.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 29-11-2026, cloud worktree (early check, Tier A)
Built so far: the table, its row security, the contracts, both commands, the two queries and their tests. No action, screen or journey yet: they come after the lead's read of this diff.

**Files**
- Table: `packages/db/src/schema/stock-valuation.ts` (`stock_valuation_checks`), exported from `schema/index.ts`; migrations `0285_fn4_stock_valuation.sql` (generated) and `0286_fn4_stock_valuation_rls.sql` (custom: an append-only trigger, RLS enabled and forced, read and insert policies, the definer `app.stock_valuation_check_follows()`, grants).
- Contracts: `packages/contracts/src/finance/stock-valuation.ts` (`RecordStockValuationInput`, `ReviseStockValuationInput`, `StockValuationCheckDto`, the list and history inputs and DTOs, `STOCK_CHECK_TALLY_SOURCES`).
- Commands: `packages/domain/src/commands/finance/stock-valuation.ts` (`finance.stock_valuation.record` and `finance.stock_valuation.revise`), registered in `registry.ts`, exported from `commands/finance/index.ts` and the domain index.
- Queries: `packages/domain/src/queries/finance/stock-valuation.ts` (`listStockValuationChecks`, `readStockValuationHistory`, `monthEndOf`).
- Shared registration points, one block each under an FN4 comment: `ENTITY_TABLES`, the matrix fixture (one check per company, offset `0xe4`), the matrix rule, `NARROWER`, `enum-sync`, the agent sweep's `INPUTS` and `PEOPLE_ONLY_INPUTS` (via `FN4_INPUTS`), reader parity, `audit.ts` (two action labels and the field `monthEnd`), `en.json` (`activity.actions.stockValuationRecord`, `.stockValuationRevise`, `activity.fields.monthEnd`, `errors.stock_check_month_open`, `errors.stock_check_exists`, `errors.stock_check_missing`).
- Documents: DATABASE §6.7 (the table's row) and §4.1 (the definer); `pnpm db:docs` regenerated.

**How the review checklist holds**
- *No value on any path without `finance.cost.read`:* the read policy asks `finance.cost.read:entity` in a company of the request; both queries check it before they read; the commands need `finance.recon.write` with `finance.cost.read` and `inventory.stock.read` (all entity scope); no event is written; the audit row records only `{ entityId, month }` of the input (`auditInput`, so a refused call does not store Tally's figure or the note either) and `{ monthEnd, version }` as the change; `readonly_reporter` has no grant; no agent holds the grants (the sweep refuses all seven agents and both system principals).
- *One check per company and month, revised by version:* unique `(entity_id, month_end, version)`; `record` refuses a month that already has a check (`stock_check_exists`, also the constraint's reason under a race); `revise` takes the version the person corrected and refuses one no longer current (`concurrent_change`); every version is kept (append-only trigger for every role, no update or delete grant).
- *The BOS value fixed when recorded:* `record` reads `readStockValuation` at the close of the month's last day (IST) inside its own transaction and stores the total; `revise` copies it from the version before, and the insert policy accepts a later version only when `app.stock_valuation_check_follows()` finds the previous version with the same BOS value. A month not yet over is refused (`stock_check_month_open`), by the command and by the policy, so a partial month is never fixed.

**Tests added (all on the slot's Postgres)**
- `packages/db/tests/security/stock-valuation-checks.test.ts`: 9 cases (reads by grant and company, agents and three roles see nothing, the generated difference, reporter has no grant, inserts refused for a person without the grants, another company, another person's name, the connector's figure and an open month, the month-end, uniqueness and reason checks, a later version only with the BOS value before it, no update or delete for a request or the owner).
- `packages/domain/tests/commands/stock-valuation.test.ts`: 9 cases (the BOS value read from the ledger at the month's close beside an entered figure, with the audit row and no event checked; a second check and an open month refused; denied for the GM and the Inventory Manager; another company refused; revise keeps the BOS value after stock is dated into the month later, with the history newest first; stale version and unchecked month refused; revise denied and wrong company; the list newest first at current versions with its keyset page; both reads refused without `finance.cost.read` or for another company).
- The matrix (`role-entity-matrix`), the generic fail-closed loops, `grants`, `enum-sync`, reader parity and the agent sweep now cover the table and the commands.

**Checks run**
- `pnpm test:security` (through the lock): db 74 files, 2299 passed; domain 125 files, 1766 passed; web 47 files, 550 passed; 4 of 4 tasks successful.
- Unit tests: contracts 26 files, 347 passed; domain 126 files, 3161 passed; db 12 files, 171 passed; web 175 files, 1313 passed, 1 skipped.
- `pnpm --filter <ws> typecheck` for contracts, db, domain and web: clean. `pnpm exec eslint --max-warnings 0 packages/db packages/domain packages/contracts apps/web/src/screens`: clean. `pnpm format:check`: all files use Prettier code style.
- Not yet run: `pnpm copy-lint`, the whole-repository `pnpm lint`, `pnpm build`, `js-budget` (for the done stage, with the screen).

**`EXPLAIN (ANALYZE)` under RLS** (as `app_user` with Accounts' grants in company 1, over 28,800 synthetic checks, 4 companies × 2,400 months × 3 versions, removed afterwards):
- the list's first page: `Index Scan Backward using stock_valuation_checks_version_unique` (Index Cond on `entity_id`), `Unique`, `Limit` 25; 17 shared buffers; execution 0.218 ms;
- a later page: the same scan with `month_end < …` in the index condition; 11 buffers; 0.156 ms;
- one month's history: the same index with `month_end = …`; 0.243 ms.

**Assumptions (the brief left them open)**
1. The commands' permission is `finance.recon.write` ("Reconcile with Tally"), with `finance.cost.read` as well: the brief's "finance.cost.read only" is read as the only grant that opens the values; both are held by the Executive and Accounts only. They also need `inventory.stock.read` for the company, since `readStockValuation` reads the movements under the caller's own row security and a role without it would store a value read short.
2. The month is named `YYYY-MM` in the inputs; the table stores the month's last day (`month_end`), checked by `extract(day from month_end + 1) = 1`.
3. Tally's figure is `MoneySchema` (zero or more), as the BOS value is; a negative closing stock in Tally would be refused.
4. `difference` is the BOS value less Tally's, a generated column.
5. A correction carries the note given with it (none when left empty), not the previous note.
6. `tally_source` allows `connector` for the stock summary TC2 does not yet send; the request policy writes only `entered`, so the connector's figure will need a definer of its own (TC4 or later).
7. A policy may not read its own table (Postgres refused it with infinite recursion), so the "next version carries the BOS value" rule lives in the definer `app.stock_valuation_check_follows()` (`search_path = ''`, `finance.cost.read:entity` checked in its body, executable by `app_user` only).
8. The first version's BOS value is not checked against the ledger by the database (that would duplicate H1's valuation in SQL); only the command writes it.

**Local note:** the slot database was migrated once with an earlier version of the custom migration; I removed my own two journal rows and the table locally and migrated again. The branch's migrations have not been applied anywhere else.

### 29-11-2026, cloud worktree (done)
After the lead's read of the early check (the eight assumptions stand), the screen, its actions and the journeys. The slot database was a new container: migrated and seeded first.

**Files added or changed since the early check**
- Actions: `apps/web/src/actions/stock-valuation.ts` (`listStockValuationChecks`, `readStockValuationHistory` through `executeQuery()`; `recordStockValuation`, `reviseStockValuation` through `executeCommand()` with the form's key). Values reach the browser only through the two queries, which ask `finance.cost.read`.
- Page: `apps/web/src/app/(bos)/finance/stock-valuation/page.tsx` and `loading.tsx`, and `apps/web/src/app/(bos)/finance/layout.tsx` (the `/finance` message scope). The guard is `screenAccess(navRequires('stock-valuation-checks'))`, whose menu item asks `finance.recon.write` and `finance.cost.read` for a company, so a person without the cost grant gets the not-found screen and no DTO. Record and Correct are offered only to holders of `inventory.stock.read` too.
- Screen: `apps/web/src/components/finance/stock-valuation-screen.tsx`: the company choice, the selected month's figures (Shakti Prime's value, Tally's, the difference, where Tally's figure came from, the note) with Correct figures and the history of versions, the Record a month form (month, year, Tally's value, note), and the grid of checked months with Show older months.
- Helpers: `apps/web/src/screens/stock-valuation.ts` (months in India, the offered years, the month's catalogue key) and its unit test.
- Shared registration points, one block each under an FN4 comment: `nav.ts` (the menu item, icon `Scale`), `session-gate.ts` (`/finance`), `i18n/client-namespaces.ts` (`/finance`), `screens/contract-values.ts` and its test (the note and reason limits and the sources), `en.json` (`nav.stockValuationChecks`, `home.hint.stockValuationChecks`, the `stockValuation` group), `js-budget.json`.
- Journeys: `apps/web/e2e/stock-valuation.spec.ts`: Accounts record a month of 2026 (one per project) and correct it, with axe on the page, the dialog and the corrected month, and the picture `stock-valuation-month` of the month's panel; a General Manager and an Inventory Manager (who reads stock but not costs) both get the not-found screen, the latter also for an address naming a month.
- Documents: the design's **Built (FN4)** record in `docs/03-roadmap-appendix/phase5.md` §7.3.

**Tests added since the early check:** `apps/web/src/screens/stock-valuation.test.ts` (5 cases); 3 journey tests × 3 projects; contract-values pairs (3 checks).

**Checks run (all through the lock)**
- `pnpm test:security`: db 74 files, 2299 passed; domain 125 files, 1766 passed; web 47 files, 550 passed; 4 of 4 tasks successful.
- `pnpm lint` (whole repository, the final check) and `pnpm typecheck`: 12 of 12 tasks successful. `pnpm format:check`: all files use Prettier code style. `pnpm copy-lint`: catalogues and templates are clean.
- Web unit tests: 176 files, 1319 passed, 1 skipped. (Contracts, domain and db unit tests as at the early check; no change to them since.)
- `pnpm build` and `pnpm --filter web js-budget`: every page within its budget (85 pages); `/finance/stock-valuation` measured 236.4 kB.
- Journeys: `pnpm --filter web e2e:seed && pnpm --filter web exec playwright test stock-valuation.spec.ts --ignore-snapshots`: 28 passed, none flaky (on the second run; see below). No picture committed: the baselines are the lead's.

**What the first journey run found:** the screen kept its first grid after a save sent it to the recorded month, so the new month showed only on the retry. The page now remounts the screen whenever its rows change (`key` from the rows' ids), and the second run passed first time in every project. Before that run I removed the first run's three checks of company 1 (2026-01 to 2026-03) from the slot database as the owner, so the record path ran again.

**For the lead at integration**
- `js-budget.json` is a checks file: it needs the owner's `checks-ok`. With the new menu entry, `/price-master` (250.4 kB), `/catalogue` (248.4 kB) and `/inventory/hubs` (246.2 kB) each rose by 1 kB, with the reason added; the new page has its own budget (249).
- `/finance` is new in `session-gate.ts`, `client-namespaces.ts` and `app/(bos)/finance/layout.tsx`. TC3 (`/finance/reconciliation`) and FN3 (`/finance/ageing`) will likely add the same: keep one entry and one layout, with every slice's message groups in the one scope.
- The migrations move after J5's at the merge (the lead's note); nothing in code cites their numbers.

**Assumptions taken in this stage**
1. Copy says "Shakti Prime" where the design says the BOS (no screen names "BOS").
2. The record form offers a month and a year (the current year and the four before it) and refuses a month not yet over or already in the list; the default is last month.
3. The selected month is opened from the grid by `?month=`; the grid shows the current version of each month, with "Corrected, version N" under the date.
4. The journey picks January, February and March 2026 for the three projects, and on a database where the month is already recorded it opens it instead of recording (the record path runs on a fresh database).
5. No skill named by the brief beyond the two recipes; I did not load the React or design-guideline skills for the screen.

### 29-11-2026, cloud worktree, slot 1 (fixes)
The review found no critical, high or medium finding; I fixed all four lows. The slot database (54331) was a new container: migrated and seeded first.

| # | Fix | Test |
|---|---|---|
| L1 | `stock_valuation_checks` added to DATABASE §5 (the append-only list, marked as refusing `TRUNCATE` too) and to SECURITY §4's cost side tables | documents only |
| L2 | The owner's update and delete now expect the trigger's own message, `/stock_valuation_checks is append-only/` | `stock-valuation-checks.test.ts` |
| L3 | A picture of the Record a month form, `stock-valuation-record`, taken before the record on a fresh database, with the month and year masked (they start at last month). The grid is left out because the other projects record their months beside it, so a page-level picture would differ from run to run | `stock-valuation.spec.ts` |
| L4 | A `before truncate … for each statement` trigger (`stock_valuation_checks_no_truncate`, `app.raise_append_only()`) in the slice's own RLS migration, not yet on `main`, so even the owner cannot empty the table. The same follow-up for every other append-only table stays the lead's, as the review says | new case "is never emptied, even by the owner": the truncate runs in a transaction that is rolled back whatever happens, and expects the trigger's message |

**Checks run (through the lock)**
- `pnpm test:security`: db 74 files, 2300 passed; domain 125 files, 1766 passed; web 47 files, 550 passed; 4 of 4 tasks.
- `pnpm --filter @shakti/db typecheck`, `pnpm --filter web typecheck`, `pnpm exec eslint --max-warnings 0 packages/db apps/web/e2e`: clean. `pnpm db:docs` regenerated (the data dictionary). `pnpm format:check`: all files use Prettier code style.
- `pnpm build`, then `pnpm --filter web e2e:seed && pnpm --filter web exec playwright test stock-valuation.spec.ts --ignore-snapshots`: 28 passed, none flaky, on the fresh database, so the record path ran. No picture committed.
- Not re-run: `copy-lint` and `js-budget` (no copy or page code changed in this round).

**For the lead:** the RLS migration changed (one trigger more), so it moves with the other at integration as before.

## Review

### 29-11-2026, slice reviewer (Tier A), on `5f6b65a78`
**Verdict:** no critical, high or medium finding; the slice may merge. The four low findings are follow-ups (L1 and L2 are one-line fixes the lead may take at integration).

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| L1 | low | `docs/05-database.md` §5 (the append-only list); `docs/07-security.md` line 414 (the cost side tables) | Neither list names `stock_valuation_checks`, though it is append-only (trigger and grants) and holds stock values at cost behind `finance.cost.read`. | A later reader of §5 or of SECURITY's cost-table list misses the table when auditing append-only tables or cost isolation (for example G5's isolation sweep built from those lists). | Add `stock_valuation_checks` to the §5 list and to SECURITY's side-table list. | confirmed |
| L2 | low | `packages/db/tests/security/stock-valuation-checks.test.ts:210-217` | The owner's update and delete are asserted with `.rejects.toThrow()`, which passes on any error. | A typo in the statement, or a missing column, would keep the test green with the trigger removed. | Assert the trigger's message: `.rejects.toThrow(/append-only/)`. | confirmed |
| L3 | low | `apps/web/e2e/stock-valuation.spec.ts:46-55, 81` | The only picture is the month panel (`element: panel`); the record form, the company choice and the grid of months have no snapshot in any project. The record path runs only when the month is not yet in the grid, so a re-run silently skips it. | A layout fault in the form or the grid (a button out of line, a cut-off column header at phone width) reaches `main` unseen. | Add a page-level `snap` before the record (on the fresh database it shows the form and the empty grid), or one of the form section. | confirmed |
| L4 | low | `packages/db/migrations/0286_fn4_stock_valuation_rls.sql:11-13` (codebase-wide) | The append-only trigger is `before update or delete` per row; `TRUNCATE` bypasses it, so the owner (the migrator) can still empty the table. Probed on the slot database: `truncate stock_valuation_checks` as the migrator succeeds (rolled back). No append-only table in the repository has a `before truncate` trigger, so this is the house pattern, not a defect of this slice. | A mistaken maintenance script run as the owner removes every month's record. | Follow-up for all append-only tables: a `before truncate ... for each statement execute function app.raise_append_only()` trigger. | confirmed |

**What I checked and found sound (evidence)**
- *No value without `finance.cost.read`, on both pools:* the read policy names `app_user` and `app_reader` with `finance.cost.read:entity` in a company of the request; probed as `app_user` (rolled back): a holder of only `finance.recon.write`, empty `app.entity_ids`, empty `app.permissions` and another company all read 0 rows. Both queries call `checkPermission('finance.cost.read')` and the entity check before reading; the page guard is `screenAccess(navRequires('stock-valuation-checks'))` with both grants; the server actions reach values only through `executeQuery()`; the command outputs go only to callers holding `finance.cost.read` (`alsoRequires`). No event (`outbox_events` asserted empty), no notification, no export, no agent input. The audit row is `{ entityId, month }` plus `{ monthEnd, version }` (asserted), and a refused call records only `auditInput`'s summary (`recordRefusal` → `refusedInput`). `readonly_reporter` holds no grant; `app_reader` cannot execute the definer (probed: permission denied) and cannot insert.
- *BOS value fixed:* `record` reads `readStockValuation` (cut at the next day's 00:00 IST) inside its own transaction; `revise` copies the current version's value; the insert policy accepts version > 1 only when `app.stock_valuation_check_follows()` finds version − 1 with the same value. Probed: version 2 with another BOS value is refused by row security, with the same value accepted, a second version 2 refused by the unique key. The definer sets `search_path = ''`, checks `finance.cost.read:entity` and the company in its body (probed: false without the grant and for another company), is revoked from `public` and `readonly_reporter` and granted to `app_user` only; DATABASE §4.1 lists it. Movements are always dated `now()` by the ledger, so the value read at recording is the value at the close.
- *Stale revise and races:* the command refuses a version no longer current (`concurrent_change`, tested); two concurrent revises or records meet the unique key, mapped by `constraintReasons` to `concurrent_change` and `stock_check_exists`.
- *Open month:* refused by the command (`stock_check_month_open`, tested) and by the policy (`month_end < today in IST`, tested with the current month's end).
- *Append-only:* no update or delete grant for any request role (`grants.test.ts` `NARROWER`, probed: permission denied), trigger for the owner (tested), see L4 for `TRUNCATE`.
- *Agents and reporting:* both commands `peopleOnly`, in `INPUTS` and `PEOPLE_ONLY_INPUTS` of the refusal sweep; matrix rule `grant('finance.cost.read','entity')` with a fixture row per company; no permission or cost grant changed.
- *Commands:* denied, wrong-company and happy-path tests for both; `auditFields` `monthEnd` (new label, `date`) and `version` (existing) labelled; idempotency key per form through `useCommand`; money as `numeric(14,2)` strings, the total summed in paise; the generated `difference`; values zero or more.
- *Web:* browser code imports only types from `@shakti/contracts` (limits mirrored in `contract-values.ts`, paired by its test); nothing opens a connection at import; every string in `en.json`; axe on the page, the dialog and the corrected month in three projects; JavaScript 236.4 kB against a budget of 249 (the builder's measure).
- *Performance:* the builder's `EXPLAIN (ANALYZE)` under RLS over 28,800 rows: backward index scan on `stock_valuation_checks_version_unique`, 0.16 to 0.24 ms.
- *Design and PRD:* §7.3, §13 ("valuation against an entered figure; access by grant") and FIN-06 are met; nothing outside the brief. The Built record and DATABASE §6.7 and §4.1 match the code; `docs/data/` is current (`src/docs` tests pass).

**Runs on the slot database (port 54331)**
- `bash tools/integration/heavy.sh pnpm test:security`: db 74 files, 2299 passed; domain 125 files, 1766 passed; web 47 files, 550 passed; 4 of 4 tasks successful.
- `vitest run src/screens src/nav src/i18n` (web): 38 files, 307 passed. `vitest run src/docs` (db): 2 files, 23 passed.
- Policy and definer probes as `app_user` and `app_reader`, each in a transaction rolled back.

**Not checked**
- The journeys (`stock-valuation.spec.ts`, 3 tests × 3 projects): not run, since a seat cannot sign in; the lead runs them at integration.
- The screenshots: none committed (the Linux baselines are the lead's), so the layout check (item 7) waits for them.
- `pnpm lint`, `pnpm typecheck`, `pnpm build`, `js-budget` and `format:check`: not re-run; the builder's done report records them clean.
- `js-budget.json` is a checks file and needs the owner's `checks-ok`.

## Integration

### Integration prep after R3 (30-11-2026, cloud VM, worktree `fn4-stock-valuation`, Postgres 54333, app 3033; `integrate.sh` on 54340): prepped
Took `main` `4534c16e2` (J5 #315, the Dependabot group #318, #316, #323, #324, #326 and R3 #317) into the branch from `d701680bd` (saved in `../fn4-stock-valuation-premerge.sha`) with a merge commit, following slice-integration §5: merge commit `eea78ae78`, pushed.
- **Conflicts:** the list files (`contract-values.ts` and its test, `schema/index.ts`, `testing/index.ts`, `enum-sync`, `grants`, the registry, the domain index) went through `main`'s new `merge-union.py` before `git add`: ten hunks, each "union", exit 0, none unsure and no both-sides warning; I read every hunk (FN4's block beside J5's in each). `en.json` through `merge-json.py` ("conflicting values (main kept): []"); its keys were then put back in `main`'s order with FN4's keys where the branch had them, so the diff against `main` is FN4's 89 lines, not the whole file in a new order (the content checked key by key: nothing of `main`'s or the branch's lost or changed). `js-budget.json`: `main`'s entries kept in all three hunks (`/catalogue` 250, `/price-master` 252, `/inventory/hubs` 247; `/inventory/serials/[id]` 243 merged cleanly). DATABASE §4.1 and SECURITY §4: both sides kept by hand (J5's definers, then FN4's; R3's `warranty_claim_costs`, then `stock_valuation_checks`). The data docs and the migration meta files: `main`'s, then regenerated or rewritten by the scripts.
- **`.env`:** lacked `.env.example`'s four mobile keys (`MOBILE_JWT_PRIVATE_KEY`, `MOBILE_JWT_PUBLIC_KEY`, `FIELD_MIN_APP_VERSION`, `FIELD_LATEST_APP_VERSION`); added empty, as `.env.example` has them. Every database URL stays on 54333.
- **Install:** `pnpm install --offline --frozen-lockfile` could not find `@expo/modules-macros-linux-arm64` in the offline store, so `pnpm install --frozen-lockfile` ran against the registry; the lockfile is `main`'s, unchanged. No package added or upgraded.
- **Migrations:** `renumber-migrations.mjs origin/main d701680bd` moved `0285_fn4_stock_valuation` to `0292` and `0286_fn4_stock_valuation_rls` to `0293`, after R3's 0291. Both files are byte-identical to the branch's (`cmp`). Journal times 1795962038563 and 1795962051147, after `main`'s last (1795883566639). `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` regenerated the data docs. `docs/05-database.md` now cites 0292 and 0293 (the table's row, "Built (0292, 0293)", and the definer's row, "0293 (FN4)").
- **Redefinitions checked against `main`'s latest:** FN4's two migrations redefine nothing shared. They create one table with its own checks (`stock_valuation_checks_*`), two foreign keys (`entity_id` to `entities`, `created_by` to `principals`, no update action, as every `created_by` in the repository; no customer or lead key, so a customer merge is untouched), two triggers on its own table and one new definer, `app.stock_valuation_check_follows()`, which no migration on `main` names. `app.raise_append_only()` is only called (defined in 0006, unchanged). Not touched by FN4, so `main`'s latest stands: `app.next_document_no()` and `document_sequences_doc_type_check` (R3's `warranty_claim`), `app.platform_only_permissions()`, `app.file_purpose_grant()`, `files_purpose_check`, the `notifications` and `activities` checks. The permissions FN4 asks (`finance.recon.write`, `finance.cost.read`, `inventory.stock.read`) are on `main`'s catalogue; FN4 adds none.
- **Shared lists, a key used twice:** none. The matrix fixture's FN4 offset `0xe4` is used once (R3 uses `0x83`, J5 `0xa0` to `0xa3`, TC2 `0xc0` to `0xc6`); `nav.ts` ids and hrefs unique; the audit field `monthEnd` once (`date`); FN4's two audit actions once (the one repeated key in `audit.ts`, `catalogue.pump_curve.set`, is `main`'s own, in two different maps); `/finance` once in `session-gate.ts` and `client-namespaces.ts`, one `finance/layout.tsx`. The whole-repository typecheck right after the merge: 12 of 12 tasks successful.
- **Part 1** (`install lint format copylint generated typecheck`): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0; Prettier "All matched files use Prettier code style!", copy lint clean, typecheck 12 of 12.
- **Part 2** (`unit`): `=== INTEGRATION PARTIAL (unit)`, rc=0, 12 of 12 tasks: web 180 files, 1348 passed, 1 skipped; domain 129 files, 3253 passed; contracts 26 files, 347; db 12 files, 171; tally-connector 11 files, 68 passed, 1 skipped; tokens 146; ui 107; copy-lint 17; voice 49; voice-agent 23.
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`, both rc=0: db 76 files, 2362 passed; domain 129 files, 1818 passed; web 47 files, 550 passed; 4 of 4 tasks. `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`): the first run ended `=== INTEGRATION FAILED` at `jsbudget` alone: `/inventory/hubs` 247.0 kB against 247 and `/admin/integrations` 245.0 kB against 245, both over by FN4's menu entry beside J5's and R3's (audit "3 ignored: 3 moderate", build 2 of 2, gitleaks "no leaks found" over 14 commits, all rc=0). I raised each by 1 kB in the file's pattern (`/inventory/hubs` 248, `/admin/integrations` 246, each with its reason), commit `b85b516ff`. The re-run: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, every step rc=0, "Every page is within its budget (88 pages)"; `/finance/stock-valuation` 236.9 kB against 249. `main`'s raised entries (`/price-master` 251.3 against 252, `/catalogue` 249.7 against 250, `/inventory/serials/[id]` 242.9 against 243) pass as they are.
- **For the lead, checks files:** `apps/web/js-budget.json` (a new `/finance/stock-valuation` at 249, and the two raises above) needs the owner's `checks-ok`.
- **Journeys and Linux baselines** (`e2e:snap` in the Linux image, through `heavy.sh`, each project on a fresh slot database by `fresh-db.sh shakti-pg-fn4-stock-valuation 54333`, before its update run and again before its verifying run):

  | Project | Update (`--update-snapshots=changed`) | Verify | Pictures |
  |---|---|---|---|
  | desktop-light | 276 passed | 276 passed, nothing changed | 7 changed, 2 new |
  | desktop-dark | 261 passed, 15 skipped | 261 passed, 15 skipped, nothing changed | 7 changed, 2 new |
  | phone | 261 passed, 15 skipped | 261 passed, 15 skipped, nothing changed | 2 changed, 2 new |

  No journey failed or was flaky. Commits `ced98cf0c` (desktop-light), `d6e94b6e2` (desktop-dark), `b0caadccd` (phone), each pushed.
- **Every picture, opened and measured against its old one:**
  - FN4's menu entry (Month-end stock check, for Accounts and the Executive), desktop-light and desktop-dark: `admin.spec.ts/design`, `agents.spec.ts/admin-agents`, `integrations.spec.ts/integration-health`, `pipelines.spec.ts/settings-pipelines` and `finance.spec.ts/finance-order-payments-accounts`. Each differs only in the menu's mask (x 8 to 231), which grows by one entry's 34 px (7,582 pixels, 0.05 % to 0.43 % of the picture); nothing else moves.
  - FN4's home card (Month-end stock check), all three projects: `targets.spec.ts/home-accounts` (desktop 1214 to 1322 px tall, phone 2856 to 2986) and `targets.spec.ts/home-executive` (desktop 2618 to 2638, phone 6210 to 6340): the new card after Tally checks for Accounts and after Tally connector's row for the Executive, which moves the cards after it one place on.
  - FN4's own screens, new in each project: `stock-valuation-record` (the Record a month form, the month and year masked) and `stock-valuation-month` (January, February and March 2026 by project: the two values, the difference, the source, the note, Correct figures and both versions of the history, the recorded times masked). Both read right in light and dark; on the phone, the history's "difference -₹12,50,000.00" breaks after the minus sign, a wrap within the slice's own screen, left as it is (not the merge's) for the lead to judge.
- **`main` moved during this prep:** `747b63db4` (#325, #327, #328) came after the merge. They bring no migration, budget, menu entry or picture (`testing/index.ts` changed, for SR1); they are not in this branch, and the re-take after J3 takes them.

### Integration prep after FN3 (30-11-2026, cloud VM, worktree `fn4-stock-valuation`, Postgres 54350, app 3050; `integrate.sh` on 54340): prepped
Took `main` `53a833924` (#325, #327, #328, #330, #332, J3 #329, LT1 #333, FN3 #335, #334 and #331) into the branch from `678f1d15c` (saved in `../fn4-stock-valuation-premerge.sha`) with a merge commit, following slice-integration §5: merge commit `33a8340fa`, pushed.
- **Conflicts:** the list files (`audit.ts`, `contract-values.test.ts`, the contracts' and the commands' finance indexes, `schema/index.ts`, the matrix fixture (two hunks), `role-entity-matrix.test.ts`, the registry, `reader-parity.test.ts`) through `merge-union.py` before `git add`: ten hunks, each "union", exit 0, none unsure and no both-sides warning; I read every hunk (FN4's block beside FN3's or J3's in each) and put J3's unlabelled document imports in `contract-values.test.ts` before FN4's commented block, so the comment names only FN4's. `en.json` through `merge-json.py` ("conflicting values (main kept): []"), then put back in `main`'s order with FN4's keys where the branch had them: the diff against `main` is FN4's 87 added lines and nothing removed or changed (checked key by key). `finance/layout.tsx` (added by both FN3 and FN4): `main`'s, the same component. `js-budget.json`: `main`'s entries kept (`/admin/integrations` 246 and `/inventory/hubs` 248, raised by J3 to the same numbers FN4 had), and FN4's own `/finance/stock-valuation` at 249 put back after `/finance/ageing`. The data docs, the migration meta files and the pictures: `main`'s, then regenerated, rewritten by the scripts or remade.
- **Merge clashes the conflicts did not show**, fixed in the merge commit: `/finance` was in `BOS_PREFIXES` twice (`session-gate.ts`) and twice in `CLIENT_SCOPES` (`client-namespaces.ts`, where the second key would have dropped FN3's `collections` words). One entry each now: `'/finance': ['collections', 'common', 'stockValuation']`, commented for FN3 and FN4.
- **`.env`:** lacked `.env.example`'s four mobile keys; added empty. Every database URL stays on 54350.
- **Install:** `pnpm install --offline --frozen-lockfile`, done; the lockfile is `main`'s, unchanged.
- **Migrations:** `renumber-migrations.mjs origin/main 678f1d15c` moved `0292_fn4_stock_valuation` to `0298` and `0293_fn4_stock_valuation_rls` to `0299`, after #331's 0297. Both files are byte-identical to the branch's (`cmp`). Journal times 1796041928734 and 1796041929734, after `main`'s last (1796041927734). `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` and `machines:docs` regenerated. `docs/05-database.md` now cites 0298 and 0299 (the table's row and the definer's row); the data dictionary, which reads that row, was regenerated again after the edit (`48e2899d9`, the one failure of the unit part, below).
- **Migrations, light re-take after #339 (search at volume, 0298 and 0299):** `renumber-migrations.mjs` moved them to `0300_fn4_stock_valuation` and `0301_fn4_stock_valuation_rls` (journal times after 0299's); `docs/05-database.md`'s two rows cite 0300 and 0301; `pnpm db:docs` regenerated; `db:generate` reports no changes. #339 redefines only `app.lead_search_ids()` and three search indexes, none of FN4's objects.
- **Redefinitions checked against `main`'s latest:** FN4's two migrations still redefine nothing shared: one table with its own checks, two foreign keys (`entities`, `principals`), two triggers on its own table calling `app.raise_append_only()` (0006, unchanged), and its own definer `app.stock_valuation_check_follows()`, named by no migration on `main`. `main`'s new migrations (0292 to 0297) redefine `app.platform_only_permissions()`, `app.file_purpose_grant()`, `app.payment_milestone_loan_held()`, `app.whatsapp_send_extras()` and J3's and FN3's own functions; FN4 touches none of them, so `main`'s latest stands. FN4 creates no schema, so #331's guard (`backup-schemas.test.ts`) has nothing to add; its revoke names the request roles only, so `app_backup` keeps its default select (0158, 0297). FN4 adds no permission.
- **Shared lists, a key used twice:** the matrix fixture's FN4 offset `0xe4` is used once; J3's `0xa5` and `0xa6` and FN3's `0xc0` (in `payment_reminders`) are theirs alone among FN4's (TC2's cursor's `0xc0` is another table, as on `main`). `nav.ts` ids and hrefs unique; `audit.ts` repeats only `main`'s own `catalogue.pump_curve.set` (two maps); the registry's commands once; `/finance` once in each list after the fix above. **Test tags (#334):** no FN4 test builds text from a UUID slice, a hex string or a clock's digits (its ids are fixed matrix ids and its notes fixed words), so nothing moves to `testTag()` or `inLetters()`. The whole-repository typecheck right after the merge: 12 of 12 tasks successful.
- **The review note** (the phone's history wrapped "-₹12,50,000.00" after the minus): each amount of a version's line is now its own `whitespace-nowrap` span (`month.versionFigures` with `<tally></tally>` and `<difference></difference>` tags, `t.rich`), commit `cac0d1197`; web `src/i18n src/screens` 40 files, 318 passed; copy lint clean. The journey's check of the corrected figure then matched it twice in the panel (the figures and the history), so it now reads it in the figures and, separately, in the history (`ce6f61ac3`).
- **Part 1** (`install lint format copylint generated typecheck`): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0; Prettier "All matched files use Prettier code style!", copy lint clean, typecheck 12 of 12.
- **Part 2** (`unit`): the first run ended `=== INTEGRATION FAILED` at `unit`: `src/docs/data-docs.test.ts` (the data dictionary, stale after FN4's migration numbers changed in 05-database.md, which it reads), fixed by `pnpm db:docs` in `48e2899d9` (the field app's suite, stopped by Turbo when db failed, reported no result). The re-run: `=== INTEGRATION PARTIAL (unit)`, rc=0, 12 of 12 tasks: web 183 files, 1367 passed, 1 skipped; domain 131 files, 3259 passed; contracts 27 files, 349; db 15 files, 181; field 13 suites, 52; tally-connector 11 files, 68 passed, 1 skipped; tokens 146; ui 107; copy-lint 17; voice 49; voice-agent 23.
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`, both rc=0: db 78 files, 2424 passed; domain 132 files, 1862 passed; web 49 files, 569 passed, 2 skipped; 4 of 4 tasks. `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`): `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, every step rc=0: audit "3 ignored: 3 moderate", build 2 of 2, "Every page is within its budget (90 pages)", gitleaks "no leaks found" over 18 commits. `/finance/stock-valuation` 237.0 kB against 249. `/catalogue` measured 250.0 kB against 250, within 0.1 kB, so it is raised to 251 with its reason in the file's pattern (`07164e85e`); every other page is at least 0.4 kB under (`/price-master` 251.6 against 252, `/inventory/hubs` 247.3 against 248, `/admin/integrations` 245.3 against 246, `/inventory/serials/[id]` 243.2 against 244).
- **For the lead, checks files:** `apps/web/js-budget.json` (FN4's new `/finance/stock-valuation` at 249 and `/catalogue`'s raise to 251) needs the owner's `checks-ok`.
- **Journeys and Linux baselines** (`e2e:snap` in the Linux image, through `heavy.sh`, each project on a fresh slot database by `fresh-db.sh shakti-pg-fn4-stock-valuation 54350`, before its update run and again before its verifying run):

  | Project | Update (`--update-snapshots=changed`) | Verify | Pictures |
  |---|---|---|---|
  | desktop-light | 283 passed, 1 skipped | 283 passed, 1 skipped, nothing changed | 7 changed |
  | desktop-dark | 268 passed, 16 skipped | 268 passed, 16 skipped, nothing changed | 7 changed |
  | phone | 268 passed, 16 skipped | 268 passed, 16 skipped, nothing changed | 3 changed |

  The first desktop-light update run failed only `stock-valuation.spec.ts` (the corrected figure matched twice, above); after `ce6f61ac3` it ran again on a fresh database, and no journey failed or was flaky since. Commits `9c0adff3b` (desktop-light), `5da37e583` (desktop-dark), `a2227c922` (phone), each pushed.
- **Every picture, opened and measured against its old one:**
  - FN4's menu entry beside J3's and FN3's, desktop-light and desktop-dark: `admin.spec.ts/design`, `agents.spec.ts/admin-agents`, `integrations.spec.ts/integration-health`, `pipelines.spec.ts/settings-pipelines` and `finance.spec.ts/finance-order-payments-accounts`. Each differs only in the menu's mask (x 8 to 231), one entry's 34 px longer (7,582 pixels, 0.05 % to 0.39 %); in desktop-light, `settings-pipelines` also has 101 pixels of its Edit and Move down buttons one grey level apart (anti-aliasing, nothing moves).
  - FN4's home card (Month-end stock check), all three projects: `targets.spec.ts/home-accounts` (desktop 1322 to 1342 px tall, phone 2966 to 3096) and `targets.spec.ts/home-executive` (desktop 2638 to 2746, phone 6430 to 6560): the new card after Tally checks for Accounts and after Tally connector for the Executive, moving the cards after it one place on; read right in light and dark.
  - `phone/stock-valuation.spec.ts/stock-valuation-month`: the review note's fix; each version's "difference -₹12,50,000.00" (and "-₹12,45,000.50") now moves to the next line whole, with its minus sign (2,045 pixels, 0.75 %). The desktop pictures of FN4's screens did not change.
