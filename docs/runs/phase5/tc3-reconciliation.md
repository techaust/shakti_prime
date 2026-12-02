# TC3 Reconciliation (Phase 5, wave 2)

| | |
|---|---|
| Branch | `feat/tc3-reconciliation` on GitHub, from `main` `4a0309a3` (TC2 #314 and FN1 #309 merged) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): money: payments from Tally receipts applied to milestones, reversible |
| Usage | briefed 28-11-2026; started at lead 5h 15 %, 29-11-2026 14:25 UTC; builder Opus 5.5 at high effort, from start to done |
| State | ahead-prepped on `prep/tc3-reconciliation` after AU1: `main` `7e0c3bd8` and AU1's head `9aa4a57d` taken in, migrations 0324 to 0326, the four parts green with no budget raise, the three projects' baselines verified (01-12-2026) |
| Next step | the pull request (it changes `js-budget.json`, so it waits for the owner's `checks-ok`) |

## Brief
Build [phase5 §7.1](../../03-roadmap-appendix/phase5.md#71-tc3-reconciliation) as written, with questions 4 (a), 5 (a) and 11 (a). Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands). Points the design leaves to you, settled here:

1. **Tables** (the money model, phase5 §5): `reconciliation_links` (a voucher to a proforma, order or project; linked by a person or by the matcher; reversible by a new row, never an update) and `payments` (append-only, from a receipt voucher, applied to milestones in order). The review queue `unlinked_vouchers` is a view under the viewer's own permissions.
2. **The matcher:** the platform-only `finance.recon.match` (add it as ADR 0020 says, redefining `app.platform_only_permissions()` with every key of `main`'s latest) runs on each ingested voucher (TC2's outbox event) and links only by question 5's unique-match rule. A receipt also needs an amount at or below the open balance.
   - A receipt creates a `payment` applied to the order's milestones in sequence (FN1's machine: `part_paid`, `paid`).
   - A sales voucher marks the order `invoiced` (the sales-order machine's `invoice`); fully paid and invoiced orders `close`.
   - A credit note reduces the order's balance.
   - A tombstone or an altered voucher reverses its effects (payments by reversal rows, milestones and the order back by the machines' events) and returns the voucher to the queue.
   - Idempotent: a voucher sent twice is applied once (FIN-02).
3. **The review queue:** `/finance/reconciliation`, the unlinked vouchers with their candidates; Link and Unlink through `finance.recon.write`, audited. Purchase vouchers stay behind `procurement.rate.read`.
4. **Dealer outstanding** (question 11): once a company's connector has synced, `tally_ledgers`' balance replaces the manual entry for that company; the manual command is refused there with a reason naming the sync. The credit check reads the synced figure.
5. **Commission accruals:** if `commission_accruals` exists on `main`, release them on full payment; otherwise record this as HR3's hook.
6. **Journeys:** Accounts links an unlinked receipt and sees the milestone paid; unlinks it and sees it back. With axe and snapshots.

**Early check (Tier A):** once the tables, the matcher, its reversal on a tombstone and their tests are committed, write a short report and push `report: tc3-reconciliation early check`, then stop.

Files owned: `reconciliation_links`, `payments` and the view, and their migrations; the matcher; `/finance/reconciliation`; the dealer-outstanding switch.

Do not touch: TC2's ingest (subscribe to its event); FN1's milestones beyond their machine's events; the connector (TC1, TC4).

Review checklist: links only on a unique match; a receipt never over the open balance; a voucher applied once; every effect of a tombstone or alteration reversed; payments append-only; purchase vouchers behind `procurement.rate.read`.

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
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: tc3-reconciliation <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: tc3-reconciliation blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0284 on 29-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (29-11-2026):** on `main` already: FN1 (proformas and payment milestones), TC1 (`apps/tally-connector`), TC2 (the connector's routes and the `tally_*` tables), HR1 (employees, shifts, holidays and leave), H2, U2, F2. Being built or integrated beside you: `fn3-collections` (reminders and the ageing view; a platform-only key), `tc3-reconciliation` and `fn4-stock-valuation` (each other's neighbours: TC3 owns matching and the receipts, FN4 the valuation comparison), `d2-dispatch`, `f4-attendance-expenses`, `j5-scheduling`, `j6-qc-costs`, `h3-stock-counts`, `r3-warranty`, `j3-documents`.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 29-11-2026, early check (seat, worktree `tc3-reconciliation`, Postgres 54331)
**Built** (the tables, the matcher, its undoing on a tombstone or an alteration, Accounts' link and unlink, with their tests; no screen yet). Skills loaded: `add-table`, `add-command`.
- **Schema and migrations:** `packages/db/src/schema/reconciliation.ts`; `0285_tc3_reconciliation` (generated) and `0286_tc3_reconciliation_rls` (custom).
  - `reconciliation_links` (append-only): voucher, its AlterID, the order it resolves to (composite key), `ref_type` (`sales_order`, `proforma`, `project`) and `ref_id`, `method` (`buyer_order_no`, `gstin`, `phone`, `manual`), `applied`; a link is undone by a second row naming it in `reverses_id` (unique) with `undo_reason` (`unlinked`, `altered`, `tombstoned`).
  - `payments` (append-only): one row per milestone a receipt or credit note paid (`source` `tally_receipt` or `tally_credit_note`), undone by a row of the opposite amount naming it (unique); a link pays a milestone once while it stands (partial unique index).
  - `unlinked_vouchers`: a `security_invoker` view over both voucher tables (`unlinked` and `tombstoned`), so the mirror's own row security applies: a purchase shows only with `procurement.rate.read`.
  - Both tables: RLS forced, read with `finance.read` over the order (`app.order_finance_readable()`, FN1's), no insert, update or delete grant to any request role, append-only triggers.
  - `app.platform_only_permissions()` redefined from TC2's (0284) with every key kept, plus `finance.recon.match`.
  - Two indexes on other slices' tables, in the custom migration only: `accounts_gstin_idx` (the GSTIN step) and `tally_vouchers_waiting_idx` (the matcher's work list).
- **Definers** (all `search_path = ''`, closed to `public` and `readonly_reporter`, each checking the caller and the company again through `app.recon_caller()`: the platform with `finance.recon.match:all`, or a person with `finance.recon.write:entity`):
  - reads: `recon_waiting` (platform only; locks with `skip locked`; purchases by id only, never a rate), `recon_voucher`, `recon_order`, `recon_candidates` (also to `app_reader`), `recon_ref_order`;
  - writes: `recon_link` (the voucher usable and with no live link, the order open and of its company, what the link names that order's; a sale pays nothing; a receipt or credit note pays exactly its amount over open milestones, each part paid or paid, never past what it owes), `recon_undo`, `recon_voucher_state`, `recon_order_state` (each order move checked again against the order as it stands), `recon_commission`;
  - `app.guard_commission_accrual()` redefined (S2's): besides its cancel, an accrued row may change only its `released_at`.
- **Contracts:** `packages/contracts/src/finance/reconciliation.ts` (enums, `ReconcileVouchersInput`/`Outcome`, `LinkVoucherInput`, `UnlinkVoucherInput`, `VoucherLinkDto`, `RECONCILE_BATCH` 50); the platform-only `finance.recon.match` (catalogue, scopes, seed label, no role, `SYSTEM_MATRIX['system:workers']`); events `tally.batch.ingested` and `tally.vouchers.tombstoned` (subscribed) and `finance.order.paid` (not subscribed; HR3's hook).
- **Domain:**
  - `packages/domain/src/finance/reconcile.ts`, pure: `chooseMatch()` (question 5 (a)), `spreadPayment()` (a receipt from the first open milestone, a credit note from the last; `reconciliation_over_balance`, `reconciliation_not_planned`), `takeBack()`, `orderMoves()`.
  - `packages/domain/src/commands/finance/reconciliation.ts`: `finance.recon.match` (platform; up to 50 waiting vouchers a call: a received one has a changed voucher's old link undone, then is matched or queued; one gone from Tally has its link undone and is reversed; a purchase gone from Tally is only reversed; `auditWhen: 'changed'`), `finance.recon.link` and `finance.recon.unlink` (`finance.recon.write`, people only, audited).
  - The order moves after each link or undo: a dispatched order with a sale linked is invoiced, an invoiced one owing nothing closes, and both are taken back when their voucher's link goes. The commission is released on full payment and withdrawn when that payment is undone.
- **Machines** (every new move `proposed`; `machines:docs` regenerated):
  - `tally-voucher` + `unlink` (linked → unlinked, `finance.recon.write`);
  - `payment-milestone` + `unpay_part` (paid → part paid), `unpay` (→ due, it had fallen due), `unpay_pending` (→ pending, it had not); `paid` is no longer terminal;
  - `sales-order`: `close` may be fired by the platform, + `uninvoice` (invoiced → dispatched, no sale linked), `reopen` (closed → invoiced, a payment or the sale undone); `closed` is no longer terminal.
- **Web:** `apps/web/src/workers/finance/reconcile.ts` and the two event workers in `events/registry.ts` (loops the command until nothing waits, at most 20 calls a delivery). Activity log: three actions, seven field labels, five value groups (`audit.ts`, `activity-details.tsx`, `en.json`); three event names; eight `errors.*` sentences; the role editor's label for `finance.recon.match`.
- **Registration points** (each under a TC3 comment): permissions and seed, `SYSTEM_MATRIX`, the event catalogue and worker registry, the testing lists (`ENTITY_TABLES` +2), the matrix fixture and rules, `enum-sync` (4 pairs), `grants` (`NARROWER`, the reader's `recon_candidates`), the people-only sweep inputs, the registry and the domain index, `en.json`.
- **Documents:** DATABASE §4.1 (the TC3 definers) and §6.7 (both tables built, the view described in the links row: the data-docs test counts only tables), SECURITY §3.1 platform-only list, the §3.2 row, the §3.3 row and a reconciliation paragraph beside FN1's; `pnpm db:docs` regenerated. The design's "Built" record waits for the done report.

**Tests added:**
- `packages/db/tests/security/reconciliation.test.ts`, 51: no rows without a context; no request role writes either table or the view, the reporting role reads no view; append-only even to the owner; a person cannot reach the platform's work list or link as the platform; without `finance.recon.write`, or in another company, nothing; **past what a milestone owes, an amount other than the voucher's, or another order's milestone: refused**; **a voucher linked twice refused**; the order moves only as it stands; **links and payments read exactly with `finance.read`, per role, on both pools**, never from another company; the undo of a changed voucher (a milestone that had fallen due goes back to due, not pending; a person cannot undo as the platform; an undo once); **the review queue per role: a purchase only with `procurement.rate.read`**; the platform's work list of its company only, with no supplier rate.
- `packages/domain/tests/commands/reconciliation.test.ts`, 15 (vouchers come in through TC2's own batch and snapshot commands): links by Buyer Order No. (any case), by a proforma's number (with spaces), by GSTIN to the one open order and **not when the customer has two**; **queues a receipt above the balance** and one naming nothing; **a voucher sent twice applied once** (the batch again refused `cursor_mismatch`, the event again applies nothing); a credit note from the last milestone; a dispatched order invoiced by its sale, closed by the receipts paying it and its commission released (`finance.order.paid` once); **a receipt gone from Tally undone**: payments reversed, milestone back, order reopened, commission withdrawn, tombstone marked reversed; the sale gone takes the order back to dispatched; a purchase gone is reversed; **an altered receipt's old link undone and applied again at its new amount**; link and unlink by Accounts (refused without the grant, in another company and to the platform; over the balance refused; linked twice refused; unlink takes everything back; both audited).
- `packages/domain/src/finance/reconcile.test.ts`, 16 unit tests; `machines.test.ts`: the new moves' legal and illegal cases and four guard cases.
- Updated: `agent-refusals.test.ts` (two people-only inputs), `role-entity-matrix.test.ts`, `grants.test.ts`, `enum-sync.test.ts`, the matrix fixture.

**Checks** (each through `tools/integration/heavy.sh`):
- typecheck: `@shakti/contracts`, `@shakti/db`, `@shakti/domain`, `web`: clean.
- eslint `--max-warnings 0`: `packages/contracts`, `packages/db`, `packages/domain`, `apps/web/src/screens`, `apps/web/src/workers`, `apps/web/src/components/activity`: clean.
- Unit: db 12 files, 172 passed; domain `src/command` 174 passed, `src/state-machines` and `src/finance` 1,685 passed; web 175 files, 1,311 passed, 1 skipped (after the two catalogue fixes, the affected files 31 passed).
- Security suite on this worktree's Postgres (54331, migrated and seeded fresh at the start): db 74 files, 2,345 passed; domain 125 files, 1,772 passed; web 47 files, 550 passed (each workspace's suite run on its own; the db and domain suites again after the last migration change).
- `pnpm copy-lint`: clean. `pnpm db:docs`, `machines:docs`: regenerated and committed. Prettier check of every changed file: clean.
- `EXPLAIN (ANALYZE)` of the matcher's lookups (as the definers run them): the work list on `tally_vouchers_waiting_idx` (bitmap index scan, `entity_id = 4`, seq scan off: the table holds 124 rows); GSTIN on `accounts_gstin_idx` then `sales_orders_exposure_idx`; Buyer Order No. on `sales_orders_entity_so_no_unique` and `proformas_entity_no_unique`; the live link on `reconciliation_links_reverses_unique`. Each under 0.2 ms.
- Not run yet: journeys (no screen), `pnpm build` and `js-budget`, the whole-repository `pnpm lint` (the final check at done).

**For the lead:**
1. **TC2's ingest emits no event**, though the brief says to subscribe to one. I added two emits to `packages/domain/src/commands/tally/ingest.ts`, each one block under a TC3 comment: `tally.batch.ingested` (a batch stored sales, receipts or credit notes) and `tally.vouchers.tombstoned` (a snapshot or Accounts' confirmation made tombstones). The brief lists TC2's ingest as not to touch; the alternative is a timed sweep, which needs a QStash schedule.
2. **Hosted:** both event types are `subscribed: true`, so their QStash URL groups `evt-tally.batch.ingested` and `evt-tally.vouchers.tombstoned` must exist before the merge reaches a hosted environment.
3. **Machines of other slices changed** (FN1's milestone, S2's sales order): `paid` and `closed` are no longer terminal, so a tombstone can undo them, and the platform may `close`.
4. **The order's `invoice` stays from `dispatched` only**, as the machine has it. A sale linked while the order is confirmed or part dispatched is kept, and the order is not invoiced until something fires `invoice` after `dispatch.complete`. D2 should do that, or TC3 can subscribe to a dispatch event once D2 has one.
5. **The phone step of question 5 has no data:** Tally's voucher carries no phone. Matching stops at Buyer Order No. and GSTIN; `phone` stays a method value for when the connector sends the party's phone.
6. A `days_after_invoice` milestone does not fall due at the invoice. Its day comes later, so it needs a daily scan; FN3's reminders run daily.

**Assumptions** (calls the brief did not settle):
- One `payments` row per milestone paid, so a milestone's `paid_amount` is the sum of its rows and an undo is row for row; a credit note is a `payments` row (`tally_credit_note`) taken from the last milestone, since it reduces the balance, not the advance. `upi` is left out of `source` (question 4 (a): nothing writes it).
- An order with no milestones planned takes no receipt or credit note: the platform queues it (`not_planned`), Accounts are refused `reconciliation_not_planned`; a sale links all the same.
- A cancelled or optional voucher is queued, never linked (`reconciliation_voucher_unusable` by hand); one whose later reading the connector refused stays out of matching until a later version arrives (TC2's `refused_at`).
- Purchases and debit notes are never linked to an order; one gone from Tally is reversed with nothing to undo.
- The Buyer Order No. is compared trimmed and in capitals with order and proforma numbers, which every series writes in capitals; a number naming several orders never falls back to the GSTIN.
- A match the order refuses as it is applied (it moved meanwhile) is queued for Accounts, not retried.
- Accounts fire the voucher's `link` and `unlink`; what those apply to the milestones and the order runs as the platform, which the machines give those moves to.
- A person's undo leaves the voucher `unlinked` in the queue; the platform's undo for an alteration leaves it `received` and matches it again at once.
- The commission accrual is released by setting `released_at` (S2's column) when the order owes nothing with at least one milestone paid, and withdrawn when that is undone; `finance.order.paid` is emitted for HR3.

**Next, after the lead's read:** the review queue `/finance/reconciliation` (the list with candidates, Link and Unlink, `EXPLAIN` of the list), the dealer outstanding switch (question 11: `tally_ledgers` replacing the manual entry once a company has synced, the manual command refused there, the credit check reading the synced figure), the journeys with axe, the design's "Built" record, and the full checks.

### 29-11-2026, done (seat, worktree `tc3-reconciliation`, Postgres 54331, app 3031)
On from the early check, whose assumptions stand. The lead's six points are settled: (1) TC2's two emits are kept, and a test shows that a batch with no sale, receipt or credit note emits nothing; (2) the URL groups are under "For the owner" below; (3) `paid` and `closed` are no longer final, stated in SECURITY's reconciliation paragraph and in the machines' documents; (4) and (6) are named follow-ups in the design's "Built" record; (5) phone matching stays a method value only. Skills loaded: `add-table`, `add-command`.

**Built since the early check:**
- **The review queue** `/finance/reconciliation` (Finance › Reconciliation in the menu, `finance.recon.write`):
  - one company's waiting records (sales, receipts, credit notes, a purchase shown only with `procurement.rate.read`), each with the orders it could belong to: number, customer, what each still owes, and a Link button;
  - a "Find the order" dialog that finds an order or proforma by its number; its Find button sits in the field's `actions`;
  - the linked records, newest first, each with its order and an Unlink button.
  - Files: `apps/web/src/app/(bos)/finance/{layout,reconciliation/page}.tsx`, `components/finance/reconciliation-screen.tsx`, `actions/reconciliation.ts`, `screens/reconciliation.ts`, `nav.ts`, `session-gate.ts`, `i18n/client-namespaces.ts` (scope `/finance`), `en.json` (`reconciliation.*`, `nav`, `home.hint`), `copy-lint.config.json` (two button keys).
- **Queries** (`packages/domain/src/queries/finance/reconciliation.ts`): `listReconQueue`, `listLinkedVouchers`, `findReconTargets`. Each checks `finance.recon.write` in the company; customers' names and order numbers are read as the caller reads them. New contracts sit in `contracts/finance/reconciliation.ts`.
- **Dealer outstanding (question 11 (a))**, migration `0287_tc3_queue_outstanding` (custom):
  - `app.tally_company_synced()`: a company has synced once its connector's cursor has moved past 0.
  - `app.dealer_credit_position()` (S2's, the one place the exposure is worked out) is redefined. For a synced company it reads:
    - the dealer's Sundry Debtors ledger balance: found by GSTIN, else by name in any case, in the Tally company holding the newest of them; a debit balance (negative, as Tally signs it) is owed, never below nothing;
    - the oldest linked sale on an order still owing;
    - only the confirmed orders with no sale linked yet.
  - A company with no connector keeps the manual figure exactly as before.
  - The confirmation's credit check reads the synced figure through the same function.
  - `sales.dealer_outstanding.record` is refused there (`outstanding_from_tally`). `/dealer-credit` says the figure comes from Tally and hides "Enter outstanding" (`DealerCreditPageDto.fromTally`).
  - Indexes for the two queue lists and for the ledger lookups.
- **Documents:** the design's "Built (TC3)" record with the two follow-ups; DATABASE §4.1 (`tally_company_synced`, the redefined `dealer_credit_position`) and the `dealer_outstanding` row; SECURITY's reconciliation paragraph (states no longer final, the outstanding switch); `pnpm db:docs` and `machines:docs` regenerated.
- **Journeys:** `apps/web/e2e/reconciliation.spec.ts`, seeded by `e2e/setup/reconciliation.ts`. Per project, a dealer of company 1 with its GSTIN and confirmed order (FN1's seed helpers, now exported), and its Tally receipt for the advance waiting unlinked; each run puts the receipt and the order's payments back.
  1. Accounts link the receipt to the suggested order, see the advance Paid on the order's Payments tab, unlink it and see the advance Due again.
  2. Accounts find the order by its number in the dialog.
  - Both run axe; screenshots: `reconciliation-waiting-receipt` and `reconciliation-find-order`.
- **JavaScript budget:** `/finance/reconciliation` gets 244 kB (measured 232.0 kB plus 5 %). Four pages went past their budget by 0.1 to 0.6 kB with the menu's new entry, so each is raised by 1 kB with its reason: `/price-master`, `/catalogue`, `/inventory/hubs`, `/admin/activity`. This is a checks change (`js-budget.json`).

**Tests added since the early check:**
- `packages/domain/tests/commands/reconciliation.test.ts`, now 20 tests (+5):
  - a batch with only a purchase emits no `tally.batch.ingested`, and the next one with a receipt emits one;
  - the queue lists a waiting receipt with its two candidates and the customer's name; an order is found by its number in any case; once linked, the receipt leaves the waiting list for the linked one; the queue is refused without the grant and in another company;
  - dealer outstanding from Tally: by GSTIN (12,345.50 from a balance of -12,345.50, as of the ledger's date, the oldest linked sale still owed, an invoiced order not counted again), by name in any case (800.00, a confirmed order not yet invoiced counted), `fromTally` on the page, and the manual entry refused with `outstanding_from_tally`.
  - The suite now reconciles in company 3, which TC2's suites sync too, so company 4, whose dealer outstanding the order suites enter by hand, never syncs.
- Updated: `catalogue.test.ts` (the two subscribed types), `grants.test.ts` (the reader's `tally_company_synced`), `reader-parity.test.ts` (both queue lists on both pools).

**Checks** (each through `tools/integration/heavy.sh`; the slot's database migrated and seeded fresh at the start of this lane):
- `pnpm format:check`: all files use Prettier code style.
- `pnpm lint` (whole repository): clean.
- `pnpm typecheck`: 12 tasks successful.
- Unit (`turbo run test --force`), 12 tasks successful: contracts 347; db 172; domain 3,230; web 175 files, 1,314 passed, 1 skipped; tally-connector 68 passed, 1 skipped; ui 107; tokens 146; copy-lint 17; voice 49; voice-agent 23.
- Security suites, one workspace at a time: db 74 files, 2,345 passed; domain 125 files, 1,777 passed; web 47 files, 550 passed (after the reader-parity and reader-definer fixes; a first db run had one `alert-counts.test.ts` case fail on a duplicate `agent_configs` row, a test outside this slice that passed alone and in the rerun)
- `pnpm copy-lint`: clean.
- `pnpm build`: 2 tasks successful. `pnpm --filter web js-budget`: every page within its budget (85 pages).
- Journeys: `reconciliation.spec.ts` 25 passed (setup and both journeys in all three projects). An earlier run of `reconciliation.spec.ts`, `finance.spec.ts` and `orders.spec.ts` passed every finance and orders journey; my own journey's two failures there were in the test's checks and are fixed. Run with `--ignore-snapshots`: no baseline is made outside the Playwright image, so the lead makes the two new Linux baselines.
- `EXPLAIN (ANALYZE)` under row security as Accounts (company 3):
  - waiting list: index-only scans on `tally_vouchers_queue_idx` and `tally_purchase_vouchers_queue_idx`, 0.22 ms;
  - linked list: `tally_vouchers_linked_idx` then the links, 6.7 ms at 16 vouchers, where the planner prefers a bitmap scan over `reconciliation_links`;
  - the matcher's lookups are in the early check.

**For the owner:**
1. Before the hosted migrate: make the QStash URL groups `evt-tally.batch.ingested` and `evt-tally.vouchers.tombstoned`, each pointing at `/api/v1/workers/outbox/<type>`, as every subscribed type needs.
2. The pull request changes `apps/web/js-budget.json` (the new page and four 1 kB raises), so it needs the `checks-ok` label.

**For the lead:**
- Migrations `0285`, `0286` and `0287` follow `main`'s `0284`; J5 (#315, 0285 to 0287) will likely merge first, so they move after it at the merge.
- `0286` redefines `app.platform_only_permissions()` (TC2's keys plus `finance.recon.match`) and `app.guard_commission_accrual()`; `0287` redefines `app.dealer_credit_position()`. Check each against `main`'s latest at the merge (FN3 adds a platform-only key too).
- Two screenshot baselines to make: `reconciliation-waiting-receipt` and `reconciliation-find-order`.
- On this slot's database the suites and the journeys' seed shared one database: the seed refused manual outstanding where the suites had left companies synced, so the test cursors were cleared before the journeys. The journeys run on their own database in CI, where this cannot happen.
- **Follow-ups (named in the design):** invoicing an order whose sale was linked before it was dispatched, once its dispatch completes, falls to whichever of D2 and TC3 merges second; a `days_after_invoice` milestone falls due by FN3's daily scan.

**Assumptions** (since the early check):
- "Synced" means the company's cursor moved past 0 (a batch accepted). A dealer with no ledger found shows no figure, as a dealer with no manual entry did. The oldest unpaid invoice comes from TC3's links only, so a Tally sale not linked to a BOS order is not seen.
- A dealer's ledgers are taken from the one Tally company holding the newest of them, since each financial year's Tally company carries the last one's balance forward.
- The queue shows at most five candidates a record; others are found by number.
- The dealer credit screen hides "Enter outstanding" for a synced company and says why.

### 30-11-2026, fix round (seat, worktree `tc3-reconciliation`, Postgres 54331, app 3031)
From the review at `0355b790`; `main` not taken in. Every finding of medium or worse is fixed with its test; of the lows, 5, 6, 7, 9, 10 and 11 are done and 8 is the owner's call. The migrations `0286` and `0287` were edited in place: they are not on `main`, and this slot's database was new for this lane.

| # | Severity | What was done | Test |
|---|---|---|---|
| 1 | High | `app.recon_caller()`, `app.recon_live_link()`, `app.recon_voucher_facts()` and `app.recon_order_balance()`, and the new `app.dealer_tally_ledger()`, are now revoked from `app_user` as well as `public` and `readonly_reporter`; only the TC3 definers call them, as the owner. DATABASE §4.1 lists the three helpers and the ledger helper under the exceptions, "executable by no role", and `recon_caller`'s row says the same. | `packages/db/tests/security/reconciliation.test.ts`: none of the five is executable by `app_user`, `app_reader` or `readonly_reporter`; calling `recon_voucher_facts` or `recon_order_balance` from a request is refused with `42501`. |
| 2 | Medium | Dealer outstanding falls back to the figure entered by hand for any dealer whose ledger the synced Tally books do not hold (`app.dealer_tally_ledger()` finds none), so the credit check never reads nothing where Tally has no answer. `sales.dealer_outstanding.record` is refused only for a dealer whose ledger is found (`app.dealer_outstanding_from_tally()`). For a dealer read from Tally, the oldest unpaid invoice is now dated from its Tally sales: payments settle the oldest invoices first, so it is the oldest sale the balance still covers, counted newest first (or the oldest sale when the sales do not cover the balance, as with a balance carried from before the books), or a linked sale still owed if that is older. Invoices raised before the BOS therefore trip `credit_overdue`. `/dealer-credit` marks each row: "From Tally, as of …" for a dealer read from Tally, "No ledger found in Tally. Enter it here." where a synced company holds none, and "Enter outstanding" only where the figure is the manual one (`DealerCreditRowDto.fromTally`). | `packages/domain/tests/commands/reconciliation.test.ts`: refused for a dealer whose ledger Tally holds; kept and used for a dealer whose ledger it does not hold (its oldest unpaid invoice included), the row marked `fromTally: false`; three Tally sales before any link with a balance covering the newest two give the middle one as the oldest unpaid. |
| 3 | Medium | After every link and undo, the order's waiting payments whose moment has come, as its vouchers now stand, fall due (`milestonesFallingDue()`, FN1's `milestoneDueOn()` and `milestoneLoanAnswer()`, the machine's `fall_due`, the new definer `app.recon_milestones_fall_due()`, which checks each rule again against the order). The rules: on confirmation once confirmed; before dispatch once dispatched (from today, the day not being known here); days after the invoice once its oldest linked sale is that many days old; never on installation; a payment its customer's loan still holds back keeps waiting. So a payment taken back after its moment passed is due again, not waiting for good. | Unit: `reconcile.test.ts` (3 cases). Domain: a dispatched order's balance paid early and unlinked is due again. The tombstone test's balance now ends due, its moment having come. |
| 4 | Medium | When the sale links, a `days_after_invoice` payment whose days have already passed falls due at once, dated from its oldest linked sale; `app.recon_order()` answers that start (`invoicedOn`). One whose day comes later needs a daily scan. The design's follow-ups name it for FN3's brief, with where it reads the start. | Domain: a sale dated 1 November on a 15-day balance brings it due from 16 November. |
| 5 | Low | The matcher translates a definer's refusal inside the savepoint (`translateDatabaseError`) and, on `conflict` or `validation_failed`, queues that voucher with the reason in its audit row (`matchRefused`, labelled "Why it was not linked"). The company's other vouchers go on. | None: a refusal past the TypeScript checks cannot be provoked without a race; the path shares `queue()` with the tested one. |
| 6 | Low | `app.recon_waiting()` takes `pg_advisory_xact_lock` on the company, so two matchers of one company run one after the other. | Domain: two `finance.recon.match` calls at once link the receipt once, with one payment. |
| 7 | Low | The name fallback reads only ledgers carrying no GSTIN. | Domain: a namesake's ledger carrying another GSTIN is not read (the dealer keeps its manual figure). |
| 8 | Low | Not changed. The commission is still released when a credit note, not a receipt, leaves the order owing nothing. Question 8 (a) names "a Tally receipt fully paying the order", and whether a credit note releases the full accrual or a reduced one is the owner's call. It is named in the design's follow-ups and under "For the owner" below. | — |
| 9 | Low | Concurrency tests and named constraints. | Domain: two matchers at once, and two of Accounts' links of one voucher at once, each applied once (one payment). DB: an overpayment is refused by name (`payment_milestones_amounts_check` or `_paid_check`), an amount other than the voucher's by `reconciliation_amount_mismatch`. |
| 10 | Low | PRD §8's FIN-02/FIN-03 row names TC3 with its three suites and the journey. The find query is renamed `searchReconTargets` (with its action and contract), so the reader-parity sweep's naming rule takes it in, and it is in `QUERIES`. | `reader-parity.test.ts`. |
| 11 | Low | The synced branch of `app.dealer_credit_position()` now writes out the live-link and balance checks, so the planner can plan them in. Measured with 300 synced dealers, 3,000 linked sales and 3,000 orders, all rolled back, for every dealer at once (`cross join lateral`): 690 to 870 ms; the unsynced branch on the same rows took 834 ms. The cost is the per-dealer function call, as on `main`, not the Tally reads. | Measurement only. |

**Checks** (each through `tools/integration/heavy.sh`; the slot's database migrated and seeded fresh at the start of the lane): 
- `pnpm format:check`: all files use Prettier code style. `pnpm lint` (whole repository): clean. `pnpm typecheck`: 12 tasks successful.
- Unit (`turbo run test --force` on the four touched workspaces): contracts 347; db 172; domain 127 files, 3,233; web 175 files, 1,314 passed, 1 skipped.
- Security suites, one workspace at a time: db 74 files, 2,352 passed; domain 125 files, 1,783 passed; web 47 files, 550 passed. A first web run had one `outbox-event-route.test.ts` case (the in-process probe) fail; it passed alone, and the whole suite then passed again.
- `pnpm build`: 2 tasks successful; `pnpm --filter web js-budget`: every page within its budget (85 pages).
- Journeys (the dealer credit screen changed), seeded on this slot's database: `reconciliation.spec.ts` and `orders.spec.ts`, 55 passed in all three projects, with `--ignore-snapshots` (the two Linux baselines are still the lead's).

**For the owner:**
1. Before the hosted migrate, create the QStash URL groups `evt-tally.batch.ingested` and `evt-tally.vouchers.tombstoned` (unchanged from the done report).
2. `checks-ok`: the branch changes `apps/web/js-budget.json` (unchanged from the done report).
3. Review finding 8: should a referral partner's commission be released when a credit note, not a receipt, leaves the order owing nothing, and in full or reduced by the credit note? Decided by the owner on 01-12-2026: only receipts paying what the order owes after credit notes release it; a credit note alone never does (the finding 8 round).

**For the lead:** `0286` and `0287` were edited in place: the helpers' revokes, the per-company lock, `app.recon_milestones_fall_due()`, `invoicedOn` and the rules on `recon_order()`, `app.dealer_tally_ledger()` and `app.dealer_outstanding_from_tally()`, and the reworked `app.dealer_credit_position()`. A database that applied the earlier text must be made fresh. Two follow-ups remain:
- a daily scan for days-after-invoice payments whose day comes after the sale links, which FN3's brief must name;
- invoicing an order whose sale was linked before it was dispatched, which falls to whichever of D2 and TC3 merges second.


### 01-12-2026, finding 8 (cloud VM, worktree `/home/user/shakti-wt/tc3-reconciliation`, Postgres 54332, app 3032)
Opus 5.5 at high. The owner's decision on review finding 8 (01-12-2026): a referral partner's commission is released, and `finance.order.paid` emitted, only when Tally receipts pay what the order owes after credit notes; a credit note alone never releases it. `main` was not taken in.

**Built:**
- `packages/db/migrations/0301_tc3_reconciliation_rls.sql` (TC3's own migration, edited as written since TC3 has not merged):
  - `app.recon_link()` now answers `text`: after applying a receipt that leaves the order owing nothing with a milestone paid, it releases the order's accrued commission (`released_at`) and answers `released`; a credit note or a sale never releases.
  - `app.recon_commission(order_id)` only withdraws a released accrual when the order owes again (after an undo), answering `withdrawn` or null. Called again by hand on an order a credit note settled, it releases nothing.
  - The guard's comment (18) names both definers.
- `packages/domain/src/commands/finance/reconciliation.ts`: `applyLink()` reads `recon_link()`'s answer; `settleOrder()` takes the link just made (`receipt`, `released`) or null after an undo, audits a release or a withdrawal, and answers the order for `finance.order.paid` only when a receipt left it owing nothing.
- `packages/contracts/src/events/catalogue.ts`: `finance.order.paid`'s meaning names a receipt only; `docs/data/events.md` regenerated (`pnpm db:docs`).
- DATABASE §4.1 (`recon_link`, `recon_commission`), SECURITY §3.3 (`finance.recon.match`), and the design §7.1 (Effects; the follow-up on the owner's call replaced by one for HR3: an accrual on an order a credit note settled stays accrued and unreleased, and HR3's brief must say what becomes of it).
- This file: finding 8's status in the review and the re-check, and item 3 of the fix round's "For the owner".

**Tests** (`packages/domain/tests/commands/reconciliation.test.ts`, 2 new; the commission's partner, accrual, release read and event count moved into shared helpers, and `order()` takes other milestone amounts):
- The review's case: a ₹1,00,000 order (₹60,000 and ₹40,000), a ₹90,000 receipt, then a ₹10,000 credit note leaving nothing owed: nothing released, no `finance.order.paid`; `app.recon_commission()` called again by Accounts still releases nothing.
- Receipts paying the rest after a credit note: ₹10,000 credit note, ₹50,000 receipt (nothing yet), ₹40,000 receipt: released once and the event once; the event delivered again adds nothing.
- Receipts alone: the existing case (two receipts close the order, release the commission, one event; the tombstone withdraws it) passes unchanged.

**Checks** (each through `tools/integration/heavy.sh`, on 54332, migrated and seeded fresh with the edited `0301` before the suites; `app.recon_link(jsonb)` answers `text` there):
- Typecheck: contracts, db, domain and web, each `tsc --noEmit` clean.
- Lint: `pnpm exec eslint packages/domain/src/commands/finance packages/domain/tests/commands packages/contracts/src/events --max-warnings 0`, clean.
- Unit: contracts 27 files, 349 passed; db 16 files, 189 passed; domain 132 files, 3,331 passed.
- `pnpm db:migrate` and `pnpm db:seed`: "migrations applied", "seeds applied".
- Security, one package at a time: db 78 files, 2,478 passed; domain 132 files, 1,881 passed (1,879 at the last prep, plus the two new cases).
- `pnpm format:check`: all files use Prettier code style.
- Not run: the web security suite, the journeys and the whole-repository lint (the lane's checks were the brief's; no web file changed).

**Decisions the brief did not settle:**
- The release moved into `app.recon_link()`, the definer that applies the receipt, rather than a voucher argument to `app.recon_commission()`. The rule depends on which voucher left nothing owed, which the stored rows cannot tell apart (two links made in one matcher call share `created_at`), so only the link itself knows it; this also means no direct call can release on the caller's word.
- A credit note linked again after a release was withdrawn (its link undone, then linked anew) does not release it again: the receipt rule applies to every link.
- The event follows the same rule as the release and is emitted for an order with no commission too, as before.

**For the lead:** `0301` was edited in place again (`recon_link`'s result type and both definers' bodies): a database that applied the earlier text must be made fresh. The owner's decision belongs in DECISIONS; that document is the lead's. HR3's brief must say what becomes of an accrual a credit note left unreleased.

## Review

### 29-11-2026, slice reviewer (Tier A, reviewed at `495c9601`, worktree `tc3-reconciliation`, Postgres 54331)
**Verdict:** one high finding blocks the merge (a four-line fix); the rest are follow-ups unless the lead takes the one-line ones now.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | High | `packages/db/migrations/0286_tc3_reconciliation_rls.sql` lines 126, 137, 171, 256; `docs/05-database.md` line 339 | `app.recon_caller`, `app.recon_live_link`, `app.recon_voucher_facts` and `app.recon_order_balance` are security definers that check no permission and no company, and are revoked only from `public` and `readonly_reporter`. The schema's default privileges (0000) give `app_user` execute on every `app` function, so all four are callable by the request role. DATABASE says `recon_caller` is "executable by none"; the other three are not listed as exceptions at all (DATABASE line 108 requires it). | As `app_user` with no request context (`app.entity_ids` unset, 0 rows visible in `tally_vouchers`), `select app.recon_voucher_facts('<company 3 receipt>')` returned the voucher, its live link, the order id and every payment with amounts; `app.recon_order_balance('<company 1 order>')` answered the balance of an order the role cannot see. Reproduced on 54331. Any SQL run as `app_user` outside the TC3 definers (a bug or an injection in another query) reads every company's reconciliation past row security. | `revoke execute on function ... from public, app_user, readonly_reporter` for the four functions (as 0117 does for `app.may_confirm_order`), and list `recon_live_link`, `recon_voucher_facts` and `recon_order_balance` in DATABASE's exceptions table as "called only by the TC3 definers, executable by no role". A `grants.test.ts` case that asserts `has_function_privilege('app_user', ..., 'execute')` is false for them. | confirmed |
| 2 | Medium | `packages/db/migrations/0287_tc3_queue_outstanding.sql` lines 115 to 138, 154 to 165; `packages/domain/src/commands/sales/dealer-credit.ts` | Once a company has synced, the credit check fails open for a dealer whose Tally ledger is not found, and Accounts can no longer correct it: no ledger found gives outstanding 0 and no `as_of`, the manual entry is ignored, and `sales.dealer_outstanding.record` is refused (`outstanding_from_tally`). The oldest unpaid invoice comes only from sales linked through TC3, so a Tally invoice from before go-live, or one still waiting in the review queue, never trips `credit_overdue`. | A dealer named "Sharma Traders" in the BOS and "Sharma Traders (Jaipur)" in Tally, with no GSTIN on one side and ₹4,00,000 due on invoices raised before the BOS: after the first batch, its outstanding reads 0, the overdue test sees no invoice, its next order confirms with no credit hold, and Accounts cannot enter the figure. | When no ledger matches, keep the newest manual entry (and allow it for that dealer), or answer "no Tally ledger found" and hold the dealer's orders for the Executive; take the oldest unpaid invoice from the manual entry until Tally's bill-wise data exists. Show "no ledger found in Tally" on `/dealer-credit`. | confirmed (code read end to end) |
| 3 | Medium | `packages/domain/src/finance/reconcile.ts` lines 212 to 214; `0286` `app.recon_undo()` (the "waits again until it falls due" check) | A milestone paid before it fell due goes back to `pending` when its payment is undone, even if its due rule has been met since (`before_dispatch` after the dispatch, `on_installation` after the installation, a loan gate released). Nothing brings it due again: FN1's `fall_due` runs on the loan's events, D2's dispatch and the installation, which have already happened. | An advance receipt pays the `before_dispatch` balance early; the order is dispatched; a month later Accounts unlink the receipt (wrong order) or Tally deletes it. The balance shows "Not due yet" for good, so FN3's reminders and ageing never chase it. | On `unpay_pending`, evaluate the milestone's rule as FN1's refresh does (`ruleMet`, the loan gate) and fire `fall_due` with today's IST date when it is met, or make FN3's daily scan bring rule-met pending milestones due; test both. | plausible (depends on D2 and FN3, not yet on `main`) |
| 4 | Medium | design §7.1 and FN1's machine note ("the dispatch (D2), the installation and the Tally invoice (TC3) bring the others due") | A `days_after_invoice` milestone never falls due: TC3 links the sale and invoices the order but does not start the milestone's clock, and the follow-up hands it to "FN3's daily scan", which FN3's design (phase5 §7.2) does not name: its reminders read milestones already due. | A dealer's "30 days after invoice" balance stays pending after the invoice and its 30 days; no reminder, no ageing bucket. | Either record the invoice date on the order's `days_after_invoice` milestones when the sale links (so a daily scan has a date to read), or have the lead add the scan to FN3's brief explicitly before this merges, and name it in the design's follow-ups with its owner. | confirmed (design gap, flagged by the builder) |
| 5 | Low | `packages/domain/src/commands/finance/reconciliation.ts` line 430 | The matcher's savepoint keeps going only on a `DomainError` with code `conflict` thrown in TypeScript. A definer's refusal arrives as a raw database error (not yet translated), so it rolls back the whole call of up to 50 vouchers; a `23514` is then translated to `validation_failed`, which the event worker does not deliver again. | An Executive waives a milestone while the matcher pays it: `recon_link` raises `40001` ("a milestone changed while it was paid"), the 50 vouchers of that call roll back. A check refusal instead drops the event, and those vouchers wait for the next batch's event. Self-heals, but a voucher whose link the database always refuses would hold every voucher behind it. | Translate the error inside the savepoint (`translateDatabaseError`) and queue that voucher on `conflict` or `validation_failed`, logging the reason, so one voucher never stops its company. | confirmed (code path read) |
| 6 | Low | `0286` `app.recon_waiting()`; `apps/web/src/workers/finance/reconcile.ts` | Two deliveries for one company (a batch and a snapshot at once) run two matchers; each locks its vouchers (skip locked) and then orders in voucher order, so two orders locked in opposite orders deadlock (`40P01`, redelivered). Correct, but wasteful. | One of two concurrent calls fails and is redelivered. | `pg_advisory_xact_lock` on the company at the top of `recon_waiting()` serialises matching per company and removes the case. | plausible |
| 7 | Low | `0287` lines 120 to 128 | The name fallback for a dealer's ledger also takes a ledger whose GSTIN belongs to another dealer of the same name. | Two "Sharma Traders" dealers, one with a GSTIN: the one without reads the other's balance. | Fall back by name only over ledgers with no GSTIN. | plausible |
| 8 | Low | `0286` line 746 (`app.recon_commission`), `settleOrder()` | The commission is released and `finance.order.paid` emitted when a credit note, not a receipt, brings the balance to nothing; question 8 (a) releases on "a Tally receipt fully paying the order". | An order of ₹1,00,000 paid ₹90,000 with a ₹10,000 credit note: the partner's full accrual is released for HR3 to pay. | Release only when receipts cover what remains after credit notes, or record the call under Assumptions for the owner. | confirmed (behaviour); the owner decided on 01-12-2026 (a credit note alone never releases it), fixed in the finding 8 round |
| 9 | Low | `packages/db/tests/security/reconciliation.test.ts`, `packages/domain/tests/commands/reconciliation.test.ts` | No concurrency test in a Tier A money slice: two matchers at once, a matcher beside Accounts' link, an unlink beside a tombstone. The once-only property rests on the voucher row lock (`for update` in every write definer, `skip locked` in the work list), which I read end to end and find sound, but nothing pins it. The over-balance cases assert only the SQLSTATE, not the constraint. | A later edit that drops a `for update` passes every test. | Two transactions on one voucher (`Promise.all` of two `finance.recon.match` calls, and link beside unlink), asserting one set of payments; assert `reconciliation_amount_mismatch` by name. | confirmed |
| 10 | Low | `docs/02-prd.md` §8 (FIN-02, FIN-03 row); `packages/domain/tests/queries/reader-parity.test.ts` | The trace row still lists only TC2's tests with no slice; `findReconTargets` is not in the reader-parity sweep. | The PRD trace does not show where FIN-03 is proved. | Add TC3 and its three suites and the journey to the row; add `findReconTargets` to `QUERIES`. | confirmed |
| 11 | Low | `0287` `app.dealer_credit_position()` | No `EXPLAIN` for the synced branch, which runs once per dealer on `/dealer-credit` and for every dealer of every company on Accounts' home (`dealerPositionsSql`), with a `recon_live_link()` and `recon_order_balance()` call per order. | Accounts' home slows as links grow. | `EXPLAIN (ANALYZE)` at a few hundred dealers and a few thousand links; an index on `reconciliation_links (sales_order_id)` exists, so a plan may already be fine. | plausible |

**Checked and sound:**
- **A payment applied twice:** every write definer locks the voucher `for update` and checks its state and live link again under the lock (`recon_link`: `received` for the platform, `unlinked` for a person, no live link; `recon_undo`: the link still live); the work list takes `received` and `tombstoned` vouchers with `for update skip locked`, and Postgres re-checks the state of a row another call has just linked. A replayed batch is refused by TC2's cursor, an unchanged GUID is not rewritten (`alter_id <` guard), and a repeated event finds nothing waiting. `payments_link_milestone_unique` stops one link paying a milestone twice.
- **Past what a milestone owes, another order's or company's milestone:** `recon_link` holds each row to an open milestone of the locked order (`m.sales_order_id = v_order.id`), the order to the voucher's company, the sum to the voucher's amount, and `payment_milestones_amounts_check` and `_paid_check` hold `paid_amount` and the state in the database whatever the caller sends. The proforma or project named must be that order's.
- **The undo takes back exactly what was applied:** payments are reversed row for row from the stored amounts (not the voucher's new amount), each once (`payments_reverses_unique`), every standing payment of the link and nothing else; milestones get back what each paid; the order moves (`reopen`, `uninvoice`) are checked again in `recon_order_state()` against the order as it stands; the commission is withdrawn by `recon_commission()`. An altered voucher keeps TC2's `received` and is re-matched at its new amount; a cancelled alteration is queued unusable.
- **Purchase vouchers and rates:** the queue view is `security_invoker`, so `tally_purchase_vouchers_read` (`finance.read` and `procurement.rate.read`) applies on both pools; the platform reads purchases by id only and writes only their state; audit rows carry states, events carry counts and ids, `ReconcileVouchersOutcome` counts only.
- **Caller checks:** `recon_waiting` and `recon_voucher_state` refuse a person; a manual link and an `unlinked` undo refuse the platform, and the platform's methods and reasons refuse a person; `recon_caller` asks `request_is_person()` for a person, so no agent passes; every definer sets `search_path = ''` and is closed to `public` and `readonly_reporter`.
- **`app.platform_only_permissions()`:** all 25 keys of TC2's 0284 (`main`'s latest) kept, plus `finance.recon.match`; J5's 0285 to 0287 on `main` redefine none of the functions this slice redefines. `app.guard_commission_accrual()` keeps 0117's cancel rule and adds only the `released_at` change while accrued. `app.dealer_credit_position()`'s unsynced branch is 0117's body unchanged, with its grants.
- **TC2's two emits:** in the same transaction as the writes, only when a sale, receipt or credit note was stored or a tombstone made (`count` at least 1 in both branches of the confirmation).
- **Machines:** `paid` and `closed` are no longer terminal; the new moves are system-only and guarded; nothing in the code reads `terminal` beyond the machine checks and the documents, which are regenerated.
- **Commands and web:** denied, wrong-company and happy-path tests; `auditFields` labelled in `audit.ts` and `en.json`; `peopleOnly` on link and unlink with both in the agent refusal sweep; idempotency key per form through `useCommand`; reads through `executeQuery()` with names; `screenAccess(navRequires('reconciliation'))`; the browser imports only types from `@shakti/contracts`; the Find button sits in `Field`'s `actions`; money is paise inside and `numeric(14,2)` in the tables; cost permissions untouched.
- **Isolation:** both tables in `ENTITY_TABLES` with a fixture row per company and matrix rules; policies to `app_user` and `app_reader` fail closed without a context; no write grant to any request role; append-only triggers hold even for the owner.

**Run:** `bash tools/integration/heavy.sh pnpm test:security` on 54331 (migrated and seeded by the suite): db 74 files, 2,345 passed; domain 125 files, 1,777 passed; web 47 files, 550 passed. Finding 1 reproduced with `psql` as `app_user`.

**Not checked:** the journeys (`apps/web/e2e/reconciliation.spec.ts`, both) were read, not run: this database is shared with the suites, which leave companies synced, and the journeys' seed then refuses manual outstanding (the builder's note); clearing it means writing to the database, and a fresh one is the lead's. No screenshot exists yet (the two Linux baselines are the lead's), so the layout check waits for them. `pnpm build`, `js-budget`, lint and typecheck were not re-run (the builder's are in the done report).

### 30-11-2026, re-check of the fix round (`0355b790..00d56aa2`, slot 2, Postgres 54332)
**Verdict:** findings 1 to 7 and 9 to 11 are fixed; finding 8 waits for the owner. Nothing blocks the merge. The slot's database was new: migrated and seeded with the edited `0286` and `0287` before any probe. Every probe ran in a transaction that was rolled back.

| # | Status | Evidence |
|---|---|---|
| 1 | Fixed | `0286` revokes `recon_caller`, `recon_live_link`, `recon_voucher_facts` and `recon_order_balance` from `app_user`, and `0287` does the same for the new `dealer_tally_ledger`. `has_function_privilege` is false for all five, for `app_user`, `app_reader`, `readonly_reporter` and `public`. Calling each directly with `psql`, as `app_user` and as `app_reader`, gives `permission denied for function ...`. The definers that call them still work: the whole db and domain suites pass. DATABASE §4.1 lists the four helpers as "executable by no role", and `grants.test.ts` and `reconciliation.test.ts` pin it. |
| 2 | Fixed | Probe of company 3, which is synced (cursor past 0), with `app.dealer_credit_position()`:<br>- the dealer with no ledger in Tally keeps its manual entry: outstanding 2,500.00 as of 25-11-2026, oldest unpaid invoice `OLD/1` on 05-10-2026, `dealer_outstanding_from_tally` false;<br>- a namesake's ledger that carries another GSTIN is not read (finding 7);<br>- the dealer read from Tally by GSTIN gets 1,500.00 and an oldest unpaid invoice from its own Tally sales;<br>- `sales.dealer_outstanding.record` is refused only where the ledger is found;<br>- `/dealer-credit` marks each row "From Tally, as of ..." or "No ledger found in Tally. Enter it here." |
| 3 | Fixed | A dispatched order's balance (`before_dispatch`) was paid by receipt `TC3/120` and then unlinked. Its two payments were reversed (net 0.00), and the balance is `due` from today (30-11-2026), not `pending`. The advance is back to `due` from 01-11-2026. `app.recon_milestones_fall_due()` checks each rule again against the order: a pending milestone of that order, a day no later than today in India. |
| 4 | Fixed | Sale `TC3/121`, dated 01-11-2026, linked to an order whose balance is `days_after_invoice` 15. The order is now `invoiced` and the balance is `due` from 16-11-2026. A balance whose day comes after the sale links still needs a daily scan; the design's follow-ups name it for FN3's brief. |
| 5 | Fixed | The savepoint now translates the definer's error (`translateDatabaseError` with `LINK_REFUSALS`). On `conflict` or `validation_failed`, that voucher is queued with `matchRefused` in its audit row; anything else still throws. No test covers this path, as the builder says; I read the code and it is sound. |
| 6 | Fixed | `recon_waiting()` takes `pg_advisory_xact_lock` on the company. Two-session probe on company 3: the second call asked at 00:36:50.69, while the first held the lock, and returned at 00:36:54.70, as the first transaction ended at 00:36:54.69. |
| 7 | Fixed | The name fallback reads only ledgers with no GSTIN of their own (`dealer_tally_ledger()`), and the domain test pins it. |
| 8 | Decided, fixed | The owner decided on 01-12-2026; fixed in the finding 8 round (Report, 01-12-2026). |
| 9 | Fixed | On this database, two `finance.recon.match` calls at once left one live link and one payment (`TC3/130`, 2,000.00). Two of Accounts' links of one voucher at once left one payment (`TC3/131`, 3,000.00). The over-balance cases are now asserted by constraint name. |
| 10 | Fixed | The PRD §8 row for FIN-02 and FIN-03 names TC3 and its suites. `searchReconTargets` (renamed) is in the reader-parity sweep. |
| 11 | Fixed | The builder's measurement is in the fix report: 300 synced dealers, 690 to 870 ms against 834 ms unsynced, with the checks written out in the synced branch. |

**New, low (follow-ups, not blocking):**
- **The database does not check the loan gate.** `app.recon_milestones_fall_due()` (`0286`, 12a) leaves the loan gate to its caller, and it takes the day it is given (only "no later than today" is checked). Today only the commands call it, and they read `app.order_loan_gate()` and treat a refused read as held. But a definer that brings a loan-held payment due on the caller's word is weaker than its siblings. Fix: call `app.order_loan_gate()` inside it and refuse a gated milestone the loan still holds.
- **A linked sale can make a paid invoice look unpaid** (`0287`, the `unpaid` part of the query). The oldest unpaid invoice also counts a linked sale whose BOS order still owes, even when Tally's balance says that invoice is settled. In the probe, dealer "five" shows `TC3/110` of 01-09-2026, though its 1,500.00 balance covers only the October and November sales: the matcher linked its sales to its one open order, whose milestones receive no unlinked receipt. The error is on the safe side (a dealer may be held for `credit_overdue` and released by the Executive). Prefer Tally's figure when the ledger is found.

**Run:** `bash tools/integration/heavy.sh pnpm test:security` on 54332:
- db: 74 files, 2,352 passed.
- domain: 125 files, 1,783 passed.
- web: 47 files, 549 passed and 1 failed. The failure is `outbox-event-route.test.ts`, "the publisher delivers a subscribed event to its worker", which the builder also saw once. It reads one publish run and expects its probe row published, while about 90 unpublished events of other types (messaging, admin, print) sat in this database's outbox from the earlier suites. Every TC3 event there was published. The file passed alone (25 of 25), so this is the probe meeting a backlog, not this slice.

**Not run:** the journeys (the builder ran `reconciliation.spec.ts` and `orders.spec.ts` with `--ignore-snapshots`, 55 passed). The Linux baselines are still the lead's, so the layout check waits for them.

## Integration

### Integration prep after R3, 30-11-2026, cloud (lead's VM, worktree `/home/user/shakti-wt/tc3-reconciliation`, Postgres 54331, app 3031; integrate.sh on 54340): prepped
Took `main` `747b63db` (J5, R3 #317, #323 to #328: SR1, the outbox route flake, the merge helpers, batched audit and outbox writers) into the branch from `dde98747` (saved in `../tc3-reconciliation-premerge.sha`) with a merge commit, following slice-integration §5: merge commit `475bde8f`, pushed. J3 had not merged when the prep started or ended; `main` did not move during it.
- **Install:** `pnpm install --offline --frozen-lockfile` worked; the lockfile is `main`'s.
- **Migrations:** `renumber-migrations.mjs origin/main dde98747` moved `0285_tc3_reconciliation` to `0292`, `0286_tc3_reconciliation_rls` to `0293` and `0287_tc3_queue_outstanding` to `0294`. Each file's SQL is the same as on the branch. Journal times: `main`'s last (0291) 1795883566639; 0292 1795962328120, 0293 1795962340189, 0294 1795967658031, all ascending. Snapshots chain from 0291's id; 0294's was written by drizzle-kit. `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` ran after the last edit of `05-database.md`, whose fourteen TC3 rows now cite 0292 to 0294 (J5's rows keep 0285 to 0287).
- **How the conflicts were settled:**
  - `en.json` (`merge-json.py`: no key both sides changed) and the copy-lint config (`merge-copylint.py`: the union keeps TC3's `findOrder` and `find`).
  - `merge-union.py` on the schema index and `enum-sync` (J5's and TC3's entries both kept; every hunk read).
  - `activity-details.tsx` by hand: J5's `slotState` and `awayKind` and TC3's five code groups share one case, with one comment naming both.
  - `js-budget.json`: `main`'s entries kept (`/admin/activity` 241, `/catalogue` 250, `/price-master` 252, `/inventory/hubs` 247, `/inventory/serials/[id]` 243), plus TC3's own `/finance/reconciliation`.
  - The generated documents and the migration meta files: `main`'s, then rewritten by `renumber-migrations.mjs` and `db:docs`.
- **Redefinitions checked against `main`'s latest:**
  - `app.platform_only_permissions()` (0293): `main`'s latest is TC2's 0284 (25 keys). 0293 holds all 25 and adds `finance.recon.match` (26); `PLATFORM_ONLY_PERMISSIONS` in the contracts also lists 26. No migration from 0285 to 0291 redefines it.
  - `app.dealer_credit_position()` and `app.guard_commission_accrual()` (0294, 0293): `main`'s only other definition is S2's 0117, so no later change is lost.
  - Every other TC3 function (`app.recon_*`, `app.tally_company_synced`, `app.dealer_tally_ledger`, `app.dealer_outstanding_from_tally`) has no definition on `main`.
  - TC3 redefines none of `app.next_document_no()`, `document_sequences_doc_type_check`, `app.file_purpose_grant()`, `files_purpose_check`, the notification checks or the activity checks, so R3's additions stand untouched.
  - Every check and foreign key in 0292 is on TC3's own tables (`payments`, `reconciliation_links`).
- **Keys used twice:** none in `en.json` (parsed with a duplicate-key hook), the audit field kinds and code groups, the command registry, the event catalogue, the permission lists, `nav.ts`'s links, the testing lists, or the journey users. The matrix fixture: TC3's offsets `0xd0` and `0xd1` are used nowhere else (R3's claim is `0x83`; J5's `0xa0` to `0xa2` overlap FN1's on other tables, as on `main`).
- **`.env`:** `main` added only a commented `SCHEDULE_MAP_TILE_URL` to `.env.example`. The four F1 keys `.env` lacked were added empty; every database URL is on 54331.
- **Typecheck right after the merge** (through `heavy.sh`): `Tasks: 12 successful, 12 total`.
- **Part 1** (`install lint format copylint generated typecheck`): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`. Every step rc=0, `urls_not_on_54340=0`, typecheck `Tasks: 12 successful, 12 total`.
- **Part 2** (`unit`): `=== INTEGRATION PARTIAL (unit)`, `Tasks: 12 successful, 12 total`, none cached:
  - contracts 347 passed (26 files);
  - db 172 passed (12 files);
  - domain 3325 passed (130 files);
  - web 1355 passed, 1 skipped (179 files);
  - ui 107; tokens 146; copy-lint 17; voice 49; voice-agent 23; tally-connector 68 passed, 1 skipped.
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`. The security suite: `Tasks: 4 successful, 4 total`:
  - db 2414 passed (76 files);
  - domain 1835 passed (129 files);
  - web 553 passed (47 files).

  `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`), first run: `=== INTEGRATION FAILED`, on jsbudget alone. The merged shell carries TC3's Reconciliation entry beside J5's Visit schedule and R3's Warranty claims, and two pages went over by 0.1 kB:
  - `/inventory/hubs` 247.1 kB against 247;
  - `/admin/integrations` 245.1 kB against 245.

  Fixed in `1aa7f2c7`: each raised by 1 kB in the file's pattern ("Raised by 1 kB on 30-11-2026 for the shell's Reconciliation menu entry (TC3) beside J5's and R3's: measured …"). The other pages hold `main`'s budgets: `/price-master` 251.4 of 252, `/catalogue` 249.7 of 250, `/inventory/serials/[id]` 243.0 of 243, `/admin/activity` 240.9 of 241; `/finance/reconciliation` 232.4 of 244.
- **Part 4**, again on `1aa7f2c7`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. audit rc=0 (3 moderate findings, already reviewed and ignored), build rc=0, jsbudget "Every page is within its budget (88 pages)", gitleaks "23 commits scanned … no leaks found", and `.env` back in place.
- **Journeys and Linux baselines**, one project at a time, each run on a fresh database (`fresh-db.sh shakti-pg-tc3-reconciliation 54331`), the update with `--update-snapshots=changed`, the verify without it on another fresh database:

  | Project | Update run | Pictures written | Verify run | Changed by the verify |
  |---|---|---|---|---|
  | desktop-light | 275 passed | 7 changed, 2 new | 275 passed | none |
  | desktop-dark | 260 passed, 15 skipped | 7 changed, 2 new | 260 passed, 15 skipped | none |
  | phone | 260 passed, 15 skipped | 2 changed, 2 new | 260 passed, 15 skipped | none |

  The 15 skipped are the desktop-light-only journeys (print, labels and others), as on `main`. Commits `430e5bf1`, `deba6281` and `c3e63288`.
- **Every new or changed picture, opened and compared with its old one:**
  - New, TC3's own screens in each project: `reconciliation-waiting-receipt` (the waiting row, its values masked, with Link and Find the order) and `reconciliation-find-order` (the dialog with RCT/9113's fixed figures).
  - The Reconciliation menu entry (desktop-light and desktop-dark): `admin/design`, `agents/admin-agents`, `finance/finance-order-payments-accounts`, `integrations/integration-health` and `pipelines/settings-pipelines`. Each changes by 7,582 pixels in one 223 × 34 box at the foot of the masked menu, exactly one entry's height. The dark `settings-pipelines` has 29 more pixels at one spot, by at most 2 colour levels: rendering noise under the threshold.
  - The Reconciliation home card (all three projects): `targets/home-accounts` (desktop 1214 to 1322 px tall, phone 2856 to 2966) and `targets/home-executive` (desktop 2618 to 2638, phone 6210 to 6320). The card sits after Tally checks for Accounts and after Tally connector for the Executive.
- **For the lead (the slice's own pictures, not changed here):** in `reconciliation-find-order`, the masks of the queue row behind the dialog are drawn across the dialog. In each project they cover parts of its text and field. The pictures are stable (all three verify runs passed), but the dialog is only partly checked. Masking only the dialog's own changing values, or taking the picture after the row's masks are dropped, would fix it. That is the slice's call.
- **Not changed:** finding 8 waits for the owner, as before. `js-budget.json` is in this branch's diff (its own `/finance/reconciliation` entry and the two raises), so the pull request waits for the owner's `checks-ok`.

### Integration prep after 339, 01-12-2026, seat (cloud VM, worktree `/home/user/shakti-wt/tc3-reconciliation`, Postgres 54331, app 3031; integrate.sh on 54340): prepped
Opus 5.5 at high. `main` `06d9c373` (J3 #329, LT1 #333, FN3 #335, #334, #331, #336, DR1 #338, #339) was taken in by the merge commit `8c4ef61b`, from the pre-merge commit `b7889ae1` (saved in `../tc3-reconciliation-premerge.sha`), as slice-integration §5 says.
- **`merge-union.py`** ran before `git add` on 15 list files and left no hunk. I read each of its 21 union hunks against `main`, and each adds only TC3's lines. The files: the journey seed and users, the finance contracts, `permissions.ts`, `system-principal.ts`, the seeded permissions and role grants, the schema index, the matrix fixture, the testing lists, `grants` and `role-entity-matrix`, the finance commands' index, `reader-parity` and the agent refusal sweep.
- **`merge-json.py`** on `en.json`: no key changed on both sides. **`merge-copylint.py`** on the copy-lint config.
- **By hand:**
  - `finance/layout.tsx` (both sides added it; `main`'s comment kept).
  - PRD §8: TC3's FIN-02 and FIN-03 row, then FN3's FIN-04 and `main`'s FIN-05 to FIN-06.
  - DATABASE: the definers of both TC3 and FN3; FN3's `payment_reminders` row; TC3's built `payments` row in place of `main`'s planned one.
  - SECURITY: both sides' rows and paragraphs, and the platform-only list with FN3's and TC3's keys.
- **`js-budget.json`:** `main`'s entries, plus TC3's own `/finance/reconciliation` entry put back, since `main`'s file lacks it.
- **Generated files:** the 16 conflicted pictures and the generated data documents were taken from `main`'s side; the pictures were to be remade (not reached), and `db:docs` and `machines:docs` were rerun.

**Migrations:** `pnpm install --offline --frozen-lockfile` ran first; the lockfile is `main`'s, unchanged. Then `renumber-migrations.mjs origin/main b7889ae1`:
- 0292_tc3_reconciliation → **0300**
- 0293_tc3_reconciliation_rls → **0301**
- 0294_tc3_queue_outstanding → **0302**

Their journal times are 1796078177417, 1796078178417 and 1796078179417, after #339's 0299 (1796078176417). `pnpm db:generate` reported "No schema changes, nothing to migrate". DATABASE's fourteen TC3 lines now cite 0300 to 0302; only lines TC3 added were renumbered, so J3's lines keep 0292 to 0294. If FN4 (#337, 0300 and 0301) merges first, a light re-take moves these three by two.

**Clashes the merge made with no conflict marker** (each fixed):
- **`CLIENT_SCOPES` and `BOS_PREFIXES` each held `/finance` twice:** FN3's ageing view and TC3's reconciliation each added it. The second `CLIENT_SCOPES` key would have replaced FN3's `['collections']`, dropping the ageing view's words. Each list now keeps one `/finance` (scopes `collections`, `common`, `reconciliation`, with one comment naming both). This was fixed in the merge commit `8c4ef61b`.
- **`app.platform_only_permissions()` (0301)** was built on TC2's 0284 and dropped FN3's `finance.reminders.process` (`main`'s latest is FN3's 0296). `e9d1be70` puts it back after the renumber. The function now holds all 26 of `main`'s keys plus `finance.recon.match` (27), the same set as `PLATFORM_ONLY_PERMISSIONS` in the contracts. SECURITY §3.3's list names both.
- **`data-docs.test.ts`:** `main`'s version uses `payments` as its example of a planned table pointing at a built one (`payments }o--|| accounts`), and TC3 builds `payments`, so the unit step failed. `18979d24` uses `subsidy_applications }o--|| projects` instead and asserts that `payments` is no longer drawn as planned.
- **`js-budget.json`:** `/catalogue` measured 250.0 kB against 250 kB (TC3's Reconciliation entry beside J3's and FN3's). `832463ca` raises it to 251 kB. No other page is within 0.1 kB of its budget: `/finance/reconciliation` is 232.5 of 244 kB, and FN3's `/finance/ageing` 232.1 of 244 kB.

**Other redefinitions checked against `main`'s latest:**
- `app.dealer_credit_position()` (0302) and `app.guard_commission_accrual()` (0301): `main`'s only definitions are S2's 0117, so nothing later is lost.
- Every other TC3 function (`app.recon_*`, `app.tally_company_synced`, `app.dealer_tally_ledger`, `app.dealer_outstanding_from_tally`) has no definition on `main`.
- TC3 redefines none of `app.role_may_hold()`, `app.file_purpose_grant()`, `files_purpose_check`, `app.next_document_no()`, `document_sequences_doc_type_check`, or the notification and activity checks. Its migrations alter no table but its own two, and add triggers only on those (plus the view `unlinked_vouchers`).
- Matrix fixture: TC3's rows 0xd0 and 0xd1 appear nowhere else. They point at TC2's sale (0xc1), the lead's order (0x31), the customer (0x02) and FN1's milestone (0xa2 in `payment_milestones`; J5's 0xa2 is in `schedule_slots`).
- Shared lists grepped for a key used twice, apart from the `/finance` clash above:
  - none in `BOS_PREFIXES` (28), `CLIENT_SCOPES` (31 keys, and within each scope), `nav.ts` (53), both `en.json` files, the copy-lint config or `js-budget.json`;
  - none in the testing lists, the command registry (305), the sync collections, the journey users (18), the fixture's row keys, the event catalogue or the role grants;
  - `finance.recon.match` sits in `PERMISSION_KEYS` and `PLATFORM_ONLY_PERMISSIONS`, as every platform-only key does.
- Typecheck right after the merge: 12 of 12.

**#334 and #336** (`1c45079c`): both suites' `RUN` is `testTag(8)`. The domain suite's order and proforma numbers use `inLetters()`, and its GSTINs come from `testGstin()` (one per number `n`, memoised). Tally GUIDs keep `newId()`, as #334 left TC2's. The journey seed's three GSTINs (`08TCRL…`) stay fixed: the seed runs on a fresh database each time, its pictures show its figures, and no other seed uses them.

**`.env`:** the four keys `.env.example` has and `.env` lacked (`FIELD_MIN_APP_VERSION`, `FIELD_LATEST_APP_VERSION`, `MOBILE_JWT_PRIVATE_KEY`, `MOBILE_JWT_PUBLIC_KEY`) were added empty. Every URL stays on 54331.

**`integrate.sh` in parts** (through `heavy.sh`):
- **`install lint format copylint generated typecheck`:** `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`. It ran before `18979d24` and `832463ca`, which touch one test line and the budget file; both were checked alone with Prettier, eslint and the db typecheck.
- **`unit`:** the first run failed on `data-docs.test.ts` (above). After `18979d24`: `=== INTEGRATION PARTIAL (unit)`. Counts: contracts 349; db 189; domain 3,331; web 1,362 (1 skipped); tokens 146; ui 107; tally-connector 68 (1 skipped); voice 49; voice-agent 23; copy-lint 17; `@shakti/field` jest 13 suites, 52 tests.
- **`security dbverify`:** `=== INTEGRATION PARTIAL (security dbverify)`. db 78 files, 2,478 tests; domain 132 files, 1,879; web 49 files, 569 (2 skipped: J3's `customer-documents.test.ts` cases that need the real OCR). `db:verify`: every migration is applied as it is on disk.
- **`audit build jsbudget gitleaks`:** `=== INTEGRATION FAILED`, on `audit` alone after `832463ca`. build rc=0; jsbudget "Every page is within its budget (90 pages)"; gitleaks "28 commits scanned", "no leaks found".

**The audit** (blocked, then answered by the lead): `pnpm audit --audit-level=moderate` fails on an advisory published since the morning's preps:

```
│ moderate            │ Glob : `ignore` patterns lack the braceExpandMax limit applied to `pattern`
│ Package             │ glob
│ Vulnerable versions │ >=13.0.5 <=14.0.5
│ Patched versions    │ >=14.0.6
│ Paths               │ apps__voice-agent>@livekit/agents>@livekit/throws-transformer>glob
│                     │ packages__db>drizzle-orm>expo-sqlite>expo>@expo/cli>…>jest-runtime>glob
│                     │ ... Found 102 paths
│ More info           │ https://github.com/advisories/GHSA-qxr8-q827-836c
1 vulnerabilities found
Severity: 1 moderate
3 ignored: 3 moderate
```

The merge did not cause it. TC3's lockfile is `main`'s, unchanged, and the same command fails in F4's worktree, which also holds `main`'s lockfile. It fails on `main` and on every branch until the advisory is answered. Answering it means either bumping `glob` past 14.0.5 (a package change) or adding the advisory to the audit's ignore list (a checks change that waits for the owner's `checks-ok`). Neither is a prep's to make, so the prep stops here.

**After the lead's answer** (lane 257): the advisory is the same on `main` and every branch. The lead's #340 (`fix/audit-glob-advisory`) lists it as reviewed and waits for the owner's `checks-ok`. It is not taken in here, no package or checks file changed, and the lead counts the audit step as answered. Everything else in part 4 had passed.

**One more clash with no conflict marker, found by the journeys:** TC3's journey seed (`e2e/setup/reconciliation.ts`) and FN3's collections seed both made company 1's orders `SS/SO/2026-27/9111` to `9113`. TC3's seed runs first, so FN3's `ensureConfirmedOrder()` found TC3's dealer orders by their numbers. Those orders were already planned and their dealers have no chat, so FN3's reminder job sent no reminder and its ageing view showed nothing due. The first desktop-light update run failed `collections.spec.ts:29` and `:81` (2 failed, 280 passed). `26c52350` moves TC3's three orders to 9121 to 9123, free across the journeys, with a comment naming FN3's 9111 to 9113 and FN1's 9101 to 9106. TC3's vouchers (`RCT/9111` to `9113`) and GSTINs clash with nothing, so they stay.

**Journeys and Linux baselines** (`e2e:snap -- --project=<project>`, each run on its own fresh database from `fresh-db.sh shakti-pg-tc3-reconciliation 54331`, then `db:migrate` and `db:seed`; the update run used `--update-snapshots=changed`, and the verify run used a second fresh database):

| Project | Update | Verify | Commit |
|---|---|---|---|
| desktop-light | 282 passed, 1 skipped; 7 pictures changed | 282 passed, 1 skipped, nothing changed | `9cb84b3a` |
| desktop-dark | 267 passed, 16 skipped; 7 changed | 267 passed, 16 skipped, nothing changed | `65474cd6` |
| phone | 267 passed, 16 skipped; 2 changed | 267 passed, 16 skipped, nothing changed | `ed4a6bfa` |

The desktop-light skip is J3's `documents.spec.ts:48` upload, and the 16 skipped on the other two projects are the desktop-light-only journeys, both as on `main`.

Each changed picture was measured against its committed one, and I opened crops of every home page changed and of a menu picture:
- **The menu's mask one entry (34 px) taller**, for Reconciliation, and nothing else (7,582 pixels in the 223 × 34 strip of the menu column), in five desktop pictures per theme: `admin` design, `agents` admin-agents, `finance` order payments for Accounts, `integrations` health and `pipelines` settings. These are the pictures the merge took from `main` at the conflicts, which lacked TC3's entry.
- **The home pages' Where to go cards gain the Reconciliation card**, after Tally checks for Accounts and after Tally connector for the Executive. The cards after it move along. The Executive's desktop page grows 108 px and Accounts' desktop page keeps its length. On the phone both pages grow 110 px. These are `targets.spec.ts`'s Accounts and Executive home pictures in all three projects.
- TC3's own `reconciliation-find-order` and `reconciliation-waiting-receipt` did not change. The order number moved from 9111 to 9121, but its digits sit under the queue row's masks drawn across the dialog (the R3 prep's note: the field shows only "ss/"), and every verify passed.
- No changed picture shows today's date, a notice or another value that changes from run to run.

**Not done here:** the pull request. `js-budget.json` is in the branch's diff (its own `/finance/reconciliation` entry and `/catalogue`'s raise), so it waits for the owner's `checks-ok`, as does #340 for the audit. Finding 8 still waits for the owner. If FN4 (#337, 0300 and 0301) merges first, a light re-take moves TC3's migrations by two.

### Integration prep after H3, 01-12-2026, seat (cloud VM, worktree `/home/user/shakti-wt/tc3-reconciliation`, Postgres 54331, app 3031; integrate.sh on 54340): prepped
Opus 5.5 at high. `main` `31e56c06` (FN4 #337, H3 #343, #340, #341, #344, #345, #346) was taken in by the merge commit `1e595829`, from the pre-merge commit `12114726` (saved in `../tc3-reconciliation-premerge.sha`), as slice-integration §5 says. Finding 8's fix (`ef2c3eff`) is in the merged branch and passed every suite below.
- **`merge-union.py`** ran before `git add` on four list files: the matrix fixture (four hunks, one repeating the shared `}`), `enum-sync`, `role-entity-matrix` and `reader-parity`. I read each hunk against `main`, and each adds only TC3's lines beside FN4's. `reader-parity`'s import hunk did not parse after the union (the second side lacked its `import {`); I put it back by hand.
- **`merge-json.py`** on `en.json`: no key changed on both sides. **`merge-copylint.py`** on the copy-lint config.
- **By hand:**
  - `client-namespaces.ts`: `/finance` keeps one key with `collections`, `common`, `reconciliation` and `stockValuation`, and one comment naming FN3, TC3 and FN4.
  - `nav.ts`: TC3's Reconciliation entry, then FN4's Month-end stock check entry (TC3's closing `},` restored between them).
  - `screens/audit.ts`: TC3's eight audit fields, then FN4's `monthEnd`.
  - `session-gate.ts`: one comment over the one `/finance`.
  - The contracts' finance index, the schema index and the finance commands' index: both sides' exports.
  - DATABASE: TC3's built `reconciliation_links` and `dealer_outstanding` rows, then FN4's `stock_valuation_checks` row (`main` changed no other line of that hunk).
- **`js-budget.json`:** `main`'s side. TC3's `/catalogue` raise is dropped (`main` already has it at 251 kB, from FN4, and it measures 250.3 kB). TC3's own `/finance/reconciliation` entry stays, since every page must name its own budget.
- **Generated files:** the 16 conflicted pictures, the migration journal and snapshots, and the data documents were taken from `main`'s side. Then the pictures were remade, the renumber wrote the journal and snapshots, and `db:docs` and `machines:docs` were run again.

**Migrations:** `pnpm install --offline --frozen-lockfile` ran first; the lockfile is `main`'s, unchanged. Then `renumber-migrations.mjs origin/main 12114726`:
- 0300_tc3_reconciliation → **0305**
- 0301_tc3_reconciliation_rls → **0306**
- 0302_tc3_queue_outstanding → **0307**

Their journal times are 1796078182417, 1796078183417 and 1796078184417, after H3's 0304 (1796078181417), and the snapshots chain from 0304's. `pnpm db:generate` reported "No schema changes, nothing to migrate". DATABASE's fourteen TC3 lines now cite 0305 to 0307. Only lines that differ from `main`'s were renumbered, so FN4's (0300, 0301) and H3's (0302) keep theirs.

**Redefinitions checked against `main`'s latest:**
- **`app.platform_only_permissions()` (0306):** `main`'s latest is still FN3's 0296, since FN4 and H3 do not redefine it. TC3's holds `main`'s 26 keys plus `finance.recon.match` (27). Nothing is lost.
- **`app.dealer_credit_position()` (0307) and `app.guard_commission_accrual()` (0306):** `main`'s only definitions are S2's 0117. Nothing is lost.
- **Every other TC3 function** (`app.recon_*`, `app.tally_company_synced`, `app.dealer_tally_ledger`, `app.dealer_outstanding_from_tally`) has no definition on `main`.
- **What `main` added since the last prep** (FN4's 0300 and 0301, H3's 0302 to 0304) defines only its own functions (`app.stock_valuation_check_follows`, `app.stock_count_*`, `app.free_availability`, `app.line_availability`) and constraints on its own tables. None is one TC3 defines or reads. None of the handover's watch list is touched by either side (`role_may_hold`, `file_purpose_grant`, `files_purpose_check`, `next_document_no`, `document_sequences_doc_type_check`, the notification and activity checks, `roles_key_check`, `status_summary`, `order_loan_gate`, `stock_move`, the WhatsApp milestone definers).
- **Checks and foreign keys:** every constraint TC3's migrations add is on its own `payments` and `reconciliation_links`. Its triggers and policies are on those two and its view `unlinked_vouchers`. Its five indexes on shared tables (`accounts_gstin_idx`, `tally_vouchers_waiting_idx`, `_queue_idx`, `_linked_idx`, `tally_ledgers_entity_gstin_idx`) have names `main` does not use.
- **Matrix fixture:** TC3's 0xd0 and 0xd1 and FN4's 0xe4 appear nowhere else. Apart from `main`'s own repeats (per-table ids), the only offsets used twice are TC3's references to the lead's order (0x31) and TC2's sale (0xc1), as at the last prep.
- **Shared lists grepped for a key used twice:**
  - none in `BOS_PREFIXES` (28), `CLIENT_SCOPES` (28 keys, and within each scope), `nav.ts` (53 entries: ids, links and labels) or the audit field list;
  - none in both `en.json` files, the copy-lint config or `js-budget.json`;
  - none in the command registry, `PERMISSION_KEYS`, `PLATFORM_ONLY_PERMISSIONS`, the seeded permissions, the role grants (per role), the event catalogue, the testing lists, the fixture's table maps, the matrix test's tables, `enum-sync`'s checks or the journey users (16).
- **Journey seeds:** H3's new `stock-counts.ts` makes no orders, so TC3's 9121 to 9123 still clash with nothing (FN1's 9101 to 9106, FN3's 9111 to 9113).
- **Typecheck right after the merge:** 12 of 12.

**`.env`:** has every key `.env.example` has; every database URL stays on 54331.

**`integrate.sh` in parts** (each through `heavy.sh`, in the background):
- **`install lint format copylint generated typecheck`:** `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0. Prettier found nothing.
- **`unit`:** `=== INTEGRATION PARTIAL (unit)`. Counts: contracts 349; db 190; domain 3,393; web 1,379 (1 skipped); tokens 146; ui 107; tally-connector 68 (1 skipped); voice 49; voice-agent 23; copy-lint 17; `@shakti/field` jest 13 suites, 52 tests.
- **`security dbverify`:** `=== INTEGRATION PARTIAL (security dbverify)`. db 80 files, 2,514 tests; domain 134 files, 1,906; web 49 files, 569 (2 skipped: J3's `customer-documents.test.ts` cases that need the real OCR). `db:verify`: "every migration is applied as it is on disk".
- **`audit build jsbudget gitleaks`:** the first run ended `=== INTEGRATION FAILED`, on `jsbudget` alone:

  ```
  - /price-master loads 252.0 kB of JavaScript (gzip), over its budget of 252 kB
  ```

  That is TC3's Reconciliation menu entry in the shell beside FN4's Month-end stock check and H3's Stock counts entries. `bdb68cc8` raises `/price-master` by 1 kB, to 253 kB, with its reason. The re-run ended `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`:
  - audit: "All found vulnerabilities were already reviewed and decided to be ignored", 4 ignored (4 moderate);
  - build rc=0; jsbudget "Every page is within its budget (95 pages)";
  - gitleaks "35 commits scanned", "no leaks found".

  The pages nearest their budgets are `/inventory/stock/[entityId]/[itemId]` (250.8 of 251 kB) and `/catalogue` (250.3 of 251). `/finance/reconciliation` is 232.7 of 244 kB.

**Journeys and Linux baselines** (`e2e:snap -- --project=<project>`, each run on its own fresh database from `fresh-db.sh shakti-pg-tc3-reconciliation 54331`, then `db:migrate` and `db:seed`; the update run used `--update-snapshots=changed`, and the verify run used a second fresh database):

| Project | Update | Verify | Commit |
|---|---|---|---|
| desktop-light | 288 passed, 1 skipped; 8 pictures changed | 288 passed, 1 skipped, nothing changed | `3bfdd606` |
| desktop-dark | 273 passed, 16 skipped; 8 changed | 273 passed, 16 skipped, nothing changed | `afc241d1` |
| phone | 273 passed, 16 skipped; 2 changed | 273 passed, 16 skipped, nothing changed | `52048f1f` |

The desktop-light skip is J3's `documents.spec.ts:48` upload, and the 16 skipped on the other two projects are the desktop-light-only journeys, both as on `main`. No journey failed.

Each changed picture was measured against its committed one, and I opened side-by-side crops of the home pages and of a menu picture in each theme:
- **The menu's mask one entry (34 px) taller**, for Reconciliation, and nothing else (7,582 pixels in the 223 × 34 strip of the menu column), in six desktop pictures per theme: `admin` design, `agents` admin-agents, `finance` order payments for Accounts, `integrations` health, `inventory` stock-hubs and `pipelines` settings. The first five were taken from `main` at the conflicts. `stock-hubs` merged without a conflict, because `main` remade it for FN4's and H3's entries and TC3's branch had not changed it. All six lacked TC3's entry.
- **The home pages' Where to go cards gain the Reconciliation card** ("Link the Tally records that could not be matched to their orders."), after Tally checks, for Accounts and for the Executive. The cards after it, from Month-end stock check on, move along. Accounts' desktop page grows by one row of cards (1,322 to 1,430 px). The Executive's desktop page fills the empty last slot and keeps its length. On the phone both pages grow 110 px. These are `targets.spec.ts`'s Accounts and Executive home pictures in all three projects.
- TC3's own pictures did not change. No changed picture shows today's date, a notice or another value that changes from run to run.

**Not done here:** the pull request. `js-budget.json` is in the branch's diff (its own `/finance/reconciliation` entry and `/price-master`'s raise), so it waits for the owner's `checks-ok`.

### Integration ahead-prep after AU1, 01-12-2026, cloud (seat's VM, worktree `/home/user/shakti-wt/tc3-ahead`, branch `prep/tc3-reconciliation`, Postgres 54331, app 3031; integrate.sh on 54340): prepped
Opus 5.5 at high. From the pre-merge commit `f6ab7dc1` (saved in `../tc3-ahead-premerge.sha`), as slice-integration §5's ahead-prep says:
- **First merge, `8cc1ac6a`:** `main` `7e0c3bd8` (D2 #347, #350, F4 #349).
  - `merge-union.py` on `screens/audit.ts` (TC3's two state groups, then F4's), the contracts' finance index and the schema index (both sides' exports); each hunk read.
  - `merge-json.py` on `en.json` (no key changed on both sides); `merge-copylint.py` on the copy-lint config.
  - By hand: `session-gate.ts` (F4's `/expenses`, then one `/finance` with one comment naming FN3, TC3 and FN4); SECURITY §3.1's platform-only list (`main`'s, with `finance.recon.match` last) and both sides' bullets (TC3's Reconciliation, then F4's Attendance and expenses); `data-docs.test.ts` (TC3 built `payments` and D2 built `dispatch_lines`, so the planned table pointing at a built one is TC3's `subsidy_applications }o--|| projects`).
  - `js-budget.json`: `main`'s side. TC3's `/price-master` raise is dropped (`main` holds 253 kB, from D2); TC3's own `/finance/reconciliation` entry stays.
  - The 18 conflicted pictures, the migration journal and snapshots and the generated documents were taken from `main`'s side, to be remade below.
- **Second merge, `35e153e2`:** AU1's head `9aa4a57d2` (#351), exactly that commit.
  - `merge-union.py` on `permissions.ts` (three hunks), `system-principal.ts`, the seeded permissions and the role grants: TC3's `finance.recon.match` lines beside AU1's `agents.promotion.signoff` and `agents.autonomy.demote`.
  - `merge-json.py` on `en.json` (no key changed on both sides). `merge-copylint.py` only reads a hunk ending `>>>>>>> origin/main`, so the hunk's closing marker was relabelled to that and the helper run (TC3's `findOrder` and `find` added to AU1's list).
  - By hand: SECURITY §3.1's platform-only list (AU1's, with `finance.recon.match` last).
- **Migrations:** `pnpm install --frozen-lockfile --prefer-offline` first (the lockfile is `main`'s, which #350 changed; `--offline` alone lacked one package's metadata in the store). Then `renumber-migrations.mjs origin/feat/au1-autonomy f6ab7dc1`:
  - 0305_tc3_reconciliation → **0324**
  - 0306_tc3_reconciliation_rls → **0325**
  - 0307_tc3_queue_outstanding → **0326**

  Their journal times are 1796078201417, 1796078202417 and 1796078203417, after AU1's 0323 (1796078200417), and the snapshots chain from 0323's. The SQL was byte for byte TC3's before the one edit below. `pnpm db:generate`: "No schema changes, nothing to migrate". DATABASE's fourteen TC3 lines now cite 0324 to 0326 (only lines that differ from AU1's, so D2's 0305 to 0316 keep theirs); `db:docs` and `machines:docs` were run after the last edit.

**Redefinitions checked against the latest on `main` and AU1:**
- **`app.platform_only_permissions()` (0325):** the latest was AU1's 0321 (28 keys, with D2's `inventory.eway.watch` from 0310 and AU1's `agents.autonomy.demote`). TC3's held FN3's 26 plus its own, so it would have dropped both. 0325 now carries all 28 of 0321's, in its order, plus `finance.recon.match` (29), and its comment says so. The edit was made after the renumber (§10). The security suite's comparison with `PLATFORM_ONLY_PERMISSIONS` passed.
- **`app.dealer_credit_position()` (0326) and `app.guard_commission_accrual()` (0325):** still defined only by S2's 0117 before TC3. Nothing is lost.
- **`app.file_purpose_grant()` (F4's 0318), the notice checks (AU1's 0322) and `app.role_may_hold()` (AU1's 0321):** TC3 redefines none of them, and adds no file purpose, notice type or activity type.
- **Every other TC3 function** (`app.recon_*`, `app.tally_company_synced`, `app.dealer_tally_ledger`, `app.dealer_outstanding_from_tally`) has no definition on `main` or AU1. None of D2's, F4's or AU1's migrations (0305 to 0323) touches `sales_orders`, `payment_milestones`, `tally_vouchers`, `tally_ledgers`, `accounts` or `commission_accruals`; D2's `app.dispatch_deliver()` moves an order to `dispatched` through the same sales-order machine, which no side but TC3 changed.
- **Checks, keys and indexes:** every constraint TC3 adds is on its own `payments` and `reconciliation_links`; its five indexes on shared tables have names no other migration uses.
- **Matrix fixture:** TC3's 0xd0 and 0xd1 appear nowhere else; D2, F4 and AU1 use 0x80, 0x81, 0xb3, 0xb4, 0xc0 to 0xca and 0xea, each on its own tables (0xc1 is a D2 dispatch line and an F4 receipt file beside TC2's sale voucher, three tables, as `main` already repeats per-table ids).
- **Shared lists grepped for a key used twice:** none in `BOS_PREFIXES` (29), `PERMISSION_KEYS` (112), `PLATFORM_ONLY_PERMISSIONS` (29), `nav.ts` (57 ids, links and labels), the command registry (143), the event catalogue (110), the journey users (18 keys), `en.json`, `js-budget.json`, the copy-lint button keys (362), the testing lists, `enum-sync`, `role-entity-matrix`, `grants`, `reader-parity`, the audit field and state-group lists, the seeded permissions, the role grants or the system matrix.
- **Journey seeds:** D2's dispatch orders are `JRN/SO/2098-99/D001` to `D013` and F4's and AU1's seeds make no orders, so TC3's 9121 to 9123 clash with nothing.
- **Typecheck right after the merges:** 12 of 12.

**`.env`:** every key of `.env.example`; every database URL on 54331.

**`integrate.sh` in parts** (each through `heavy.sh`, in the background):
- **`install lint format copylint generated typecheck`:** `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0. Prettier found nothing.
- **`unit`:** `=== INTEGRATION PARTIAL (unit)`. Counts: contracts 349; db 194; domain 3,438; web 1,390 (1 skipped); tokens 146; ui 107; tally-connector 68 (1 skipped); voice 49; voice-agent 23; copy-lint 17; `@shakti/field` jest 15 suites, 68 tests.
- **`security dbverify`:** `=== INTEGRATION PARTIAL (security dbverify)`. db 84 files, 2,605 tests; domain 137 files, 1,986; web 51 files, 589 (2 skipped: J3's OCR cases). `db:verify`: "every migration is applied as it is on disk".
- **`audit build jsbudget gitleaks`:** `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, first run:
  - audit "All found vulnerabilities were already reviewed and decided to be ignored", 5 ignored (5 moderate);
  - build rc=0; jsbudget "Every page is within its budget (99 pages)";
  - gitleaks "74 commits scanned", "no leaks found".

  No budget was raised: `/price-master` is 252.3 of 253 kB with TC3's entry beside D2's and F4's, so the branch's only `js-budget.json` change is its own `/finance/reconciliation` entry (232.9 of 244 kB). The pages nearest their budgets are `/price-master`, `/inventory/stock/[entityId]/[itemId]` (251.8 of 252) and `/catalogue` (250.8 of 251).

**Journeys and Linux baselines** (`e2e:snap -- --project=<project>`, each run on its own fresh database from `fresh-db.sh shakti-pg-tc3-ahead 54331`, then `db:migrate` and `db:seed`; the update run used `--update-snapshots=changed`, and the verify run used a second fresh database):

| Project | Update | Verify | Commit |
|---|---|---|---|
| desktop-light | 296 passed, 1 skipped; 8 pictures changed | 296 passed, 1 skipped, nothing changed | `c0bf6528` |
| desktop-dark | 280 passed, 17 skipped; 8 changed | 280 passed, 17 skipped, nothing changed | `9f01883d` |
| phone | 280 passed, 17 skipped; 2 changed | 280 passed, 17 skipped, nothing changed | `d6e44d75` |

The desktop-light skip is J3's `documents.spec.ts:48` upload, and the 17 skipped on the other two projects are the desktop-light-only journeys. No journey failed or was flaky.

Each changed picture was measured against `main`'s, and I opened side-by-side crops of the home pages in each project:
- **The menu's mask one entry (34 px) taller**, for Reconciliation, and nothing else (7,582 pixels in the 223 × 34 strip of the menu column), in six desktop pictures per theme: `admin` design, `agents` admin-agents, `finance` order payments for Accounts, `integrations` health, `inventory` stock-hubs and `pipelines` settings. These are the same six as at the last prep; `main` remade them for D2's and F4's entries without TC3's. Shorter pages for Accounts (`dispatch-sheet`, `expenses-new-claim`) clip the menu at the window, so their mask does not change.
- **The home pages' Where to go cards gain the Reconciliation card** ("Link the Tally records that could not be matched to their orders."), after Tally checks, for Accounts and for the Executive, and the cards after it move along. Accounts' desktop page keeps its length (the card fills the empty last slot); the Executive's desktop page grows 20 px (2,854 to 2,874); on the phone both pages grow 110 px (Accounts 3,426 to 3,536, the Executive 6,890 to 7,000). These are `targets.spec.ts`'s Accounts and Executive home pictures in all three projects.
- TC3's own pictures did not change. No changed picture shows today's date, a notice or another value that changes from run to run.

**Commits:** the merges `8cc1ac6a` (`main` `7e0c3bd8`) and `35e153e2` (AU1 `9aa4a57d2`); the pictures `c0bf6528`, `9f01883d`, `d6e44d75` (tree `b91cb92e`). The final tree, with this entry, is in the report to the lead.

**Not done here:** the pull request. With the `/price-master` raise dropped, `js-budget.json` still changes (TC3's own `/finance/reconciliation` entry), so it waits for the owner's `checks-ok`.
