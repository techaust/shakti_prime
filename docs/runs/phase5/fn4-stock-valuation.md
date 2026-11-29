# FN4 Stock valuation reconciliation (Phase 5, wave 2)

| | |
|---|---|
| Branch | `feat/fn4-stock-valuation` on GitHub, from `main` `4a0309a3` (TC2 #314 and FN1 #309 merged) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): cost figures behind finance.cost.read |
| Usage | briefed 28-11-2026; started at lead 5h 15 %, 29-11-2026 14:25 UTC; builder on Opus 5.5 at high effort |
| State | early check |
| Next step | the lead reads the early-check diff, then the builder continues with the screen |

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

