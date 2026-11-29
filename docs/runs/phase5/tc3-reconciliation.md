# TC3 Reconciliation (Phase 5, wave 2)

| | |
|---|---|
| Branch | `feat/tc3-reconciliation` on GitHub, from `main` `4a0309a3` (TC2 #314 and FN1 #309 merged) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): money: payments from Tally receipts applied to milestones, reversible |
| Usage | briefed 28-11-2026; started at lead 5h 15 %, 29-11-2026 14:25 UTC; builder Opus 5.5 at high effort, from start to done |
| State | done |
| Next step | the reviewer, then the lead's integration (QStash URL groups and `checks-ok` by the owner) |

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
| 8 | Low | `0286` line 746 (`app.recon_commission`), `settleOrder()` | The commission is released and `finance.order.paid` emitted when a credit note, not a receipt, brings the balance to nothing; question 8 (a) releases on "a Tally receipt fully paying the order". | An order of ₹1,00,000 paid ₹90,000 with a ₹10,000 credit note: the partner's full accrual is released for HR3 to pay. | Release only when receipts cover what remains after credit notes, or record the call under Assumptions for the owner. | confirmed (behaviour), owner's call |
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
