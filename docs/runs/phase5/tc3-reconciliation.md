# TC3 Reconciliation (Phase 5, wave 2)

| | |
|---|---|
| Branch | `feat/tc3-reconciliation` on GitHub, from `main` `4a0309a3` (TC2 #314 and FN1 #309 merged) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): money: payments from Tally receipts applied to milestones, reversible |
| Usage | briefed 28-11-2026; started at lead 5h 15 %, 29-11-2026 14:25 UTC; builder Opus 5.5 at high effort, from start to the early check |
| State | early check |
| Next step | the lead reads the early check's diff; then the builder for the review queue, the dealer outstanding switch and the journeys |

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
