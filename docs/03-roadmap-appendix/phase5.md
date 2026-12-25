# Backend and product design: Phase 5 (Finance, costing and HR)

Date: 27-11-2026.

**Status:** approved by the owner on 27-11-2026, with every question of §2 decided as the recommended option.

**How it is built:** slice by slice in the order of §3. Each slice records what it built here in the same pull request. Progress is in [STATUS](../10-status.md).

**Governing documents:**
- BLUEPRINT §1, §4, §7.2, §8.8, §8.9, §9.3 (deterministic automations), §10, §12, §16 and §17
- ROADMAP §7
- PRD FIN-01 to FIN-07, HR-01 to HR-04, RPT-01 and RPT-02
- DATABASE §6.7 and §6.8
- API §2 and §3.5
- SECURITY §2, §3.2 and §3.4
- ADR 0013
- `docs/04-architecture-appendix/tally.md`
- the machines `tally-voucher`, `sales-order` and `expense-claim` in `docs/state-machines/`
- the workshop items FIN-1 to FIN-3, HR-1 to HR-3, SALE-2, SALE-4 to SALE-6 and STOCK-1
- [the Phase 4 design](phase4.md)

**Contents:** [1. Scope](#1-scope) · [2. Decisions for the owner](#2-decisions-for-the-owner) · [3. Slices](#3-slices) · [4. New permissions](#4-new-permissions) · [5. The money model](#5-the-money-model) · [6. Wave 1](#6-wave-1) · [7. Wave 2](#7-wave-2) · [8. Wave 3](#8-wave-3) · [9. Wave 4](#9-wave-4) · [10. Workshop defaults](#10-workshop-defaults) · [11. Final-phase verification](#11-final-phase-verification) · [12. Questions for the client](#12-questions-for-the-client-final-phase) · [13. Tests per slice](#13-tests-per-slice) · [14. Gaps and conflicts in the governing documents](#14-gaps-and-conflicts-in-the-governing-documents)

## 1. Scope
**What earlier phases left for this phase:**
- The Tally rules on the BOS side are built and tested with fixtures (`packages/domain/src/tally/sync-rules.ts`):
  - the forward-only AlterID cursor and newest-GUID-wins;
  - the snapshot diff into tombstones, with its 10 % and 20-voucher limit;
  - the heartbeat's states;
  - request signing (`apps/web/src/integrations/tally/signature.ts`);
  - payload parsing;
  - a spike reader of Tally's XML.
- The connector's contracts and endpoints are written (`packages/contracts/src/api/connector.ts`, `endpoints.ts`, all `connector_hmac`). No route, no table and no `apps/tally-connector` exist.
- The `tally-voucher` machine is specified and not in use. The sales order's `invoice` and `close` wait on a linked voucher.
- Dealer credit and the manual outstanding are built (S2: `dealer_terms`, `dealer_outstanding`, the credit check). So is `commission_accruals`, whose release on payment is this phase's.
- The stock valuation report is built (`readStockValuation`, H1).
- The proforma document type, its series code `PI` and `finance.proforma.write` exist, with no loader and no command.
- `entities.upi_id` exists. The bank details are sealed (`app.entity_bank_envelope()`). The `payment_due` milestone is listed with no values.
- Phase 4 brings:
  - attendance capture and expense claims up to `submit` (F4);
  - labour and contractor cost lines (J6);
  - customer loans with `app.order_loan_gate()` (J2);
  - projects (J1);
  - `unavailability` (J5);
  - warranty replacement costs on restricted columns (R3).

**In Phase 5:**
- **Proformas** per company with financial-year numbering on the letterhead. **Payment milestones** from templates per segment, with loan gates.
- **The Tally connector**, a Windows service reading each Tally company by AlterID:
  - local SQLite outbox, signed batches, heartbeat and daily snapshots;
  - signed self-update;
  - the BOS's routes and tables behind it;
  - purchase vouchers restricted by `procurement.rate.read`.
- **Reconciliation:**
  - Buyer Order No., then GSTIN, then phone; a review queue;
  - receipts paying milestones; credit notes adjusting balances;
  - dealer outstanding refreshed from Tally;
  - tombstones reversing their effects;
  - orders invoiced and closed through their linked vouchers.
- **Collections:** WhatsApp reminders with a UPI link or QR, and ageing per company.
- **The monthly stock valuation reconciliation** with Tally's closing stock.
- **Job costing:** material at moving average, labour and contractor lines, approved expenses, warranty replacements and other direct costs, against Tally-linked revenue. Budget against actual. Margin by project, segment, company and engineer.
- **Expenses:** the manager's and Accounts' approval, policy limits, project or overhead allocation, and the monthly reimbursement export.
- **HR:**
  - the employee directory, shifts and holidays;
  - the attendance review and regularisation;
  - leave types, balances and approvals;
  - the incentive engine tied to targets and released on confirmed events, for staff and referral partners;
  - the monthly salary, incentive and reimbursement export for the CA.

**In later phases:** the Chief of Staff's briefing over these figures (Phase 6), always from report queries under the viewer's permissions, never in an agent's narrative.

**In the final phase** (the owner's decision of 13-11-2026):
- the Tally discovery visit and a copy of a company (client-actions 20);
- the connector installed on the office PC with its key;
- each company mapped;
- the first month reconciled by Accounts for all four companies (the exit gate);
- the 3-day outage rehearsed on the real PC;
- the CA's retention periods;
- HR-1 to HR-3's rules.

## 2. Decisions for the owner
The owner decided all eleven on 27-11-2026, each the recommended option (a).

1. **The connector's runtime** (TC1). **Decided: (a).**
   - (a) *Recommended:* Node 24 packaged as a single executable, run as a Windows service by WinSW under a least-privilege local account. Its settings and key are encrypted with Windows DPAPI.
   - A CI job on `windows-latest` builds it and runs its tests. That is free while the repository is public, and it is a checks change.
   - (b) A plain Node install with a scheduled task.
2. **Signed updates** (TC4). **Decided: (a).**
   - (a) *Recommended:* each release is built by CI and signed with an Ed25519 key held as a GitHub secret. The connector verifies it against the public key it ships with before swapping, and keeps the last good version to roll back. An Authenticode certificate (about $200–400 a year) can be added later by the owner.
   - (b) Buy the certificate now.
3. **What the BOS issues** (FN1). **Decided: (a).**
   - (a) *Recommended:* proformas only. Tax invoices, receipts and credit notes stay in Tally (BLUEPRINT §1).
   - Numbering is `<company code>/PI/<financial year>/<number>`, per company and financial year with no gaps. This is the SALE-1 default shape, replaced by the answer.
4. **Payments** (TC3, FN3). **Decided: (a).**
   - (a) *Recommended:* a payment exists only from a Tally receipt voucher. A UPI link or QR in a reminder only invites payment. There is no payment gateway, and the `upi` source of `payments` stays unused.
   - (b) Record UPI payments by hand in the BOS too.
5. **Auto-linking a voucher** (TC3). **Decided: (a).**
   - (a) *Recommended:* a voucher links on its own only to a unique match: Buyer Order No. equal to a proforma or order number, else one open order of that customer by GSTIN, else by phone. A receipt also needs an amount at or below the open balance. Anything else waits in the review queue for Accounts (`finance.recon.write`).
6. **Milestone templates** (FN1). **Decided: (a).**
   - (a) *Recommended:* per company and segment, edited by an Executive and versioned like Phase 4's steps.
   - The named defaults are an advance and a balance, 50 % on confirmation and 50 % before dispatch, matching the order journey recorded on 02-11-2026.
   - A milestone may carry a loan gate read from `app.order_loan_gate()`.
7. **The attendance selfie** (HR1, F4). **Decided: (a).**
   - (a) *Recommended:* kept 90 days, never used for face matching (DPDP). Phase 4 decided it.
   - (b) No selfie, geofence only.
8. **Incentives** (HR3). **Decided: (a).**
   - (a) *Recommended:* rules as data: slabs per role and metric (R1's targets), and per referral partner. An accrual is made on the event and released only on its confirming event, such as a Tally receipt fully paying the order.
   - The engine ships with no rules until HR-3. The open ₹1 a watt commission question (checklist answers, question 5) becomes the first rule once answered.
9. **The salary export** (HR4). **Decided: (a).**
   - (a) *Recommended:* inputs only: days, leave, overtime, released incentives and approved reimbursements, per employee and month. PF, ESI, TDS and pay are the CA's.
   - The export is an `.xlsx` through the existing export path, audited.
10. **Job costing's revenue** (FN6). **Decided: (a).**
    - (a) *Recommended:* the taxable value of the Tally sales vouchers linked to the order or project, without GST. A credit note reduces it.
    - Margin shows only with `finance.cost.read`.
11. **Dealer outstanding** (TC3). **Decided: (a).**
    - (a) *Recommended:* once a company's connector has synced, Tally's ledger balance replaces the manual entry for that company. The manual command is refused there with a reason naming the sync, and stays open for a company without a connector.

## 3. Slices
| Wave | Slice | Needs | Tier | Requirements |
|---|---|---|---|---|
| 1 | FN1 Proformas and payment milestones | J2 | A | FIN-01 |
| 1 | TC1 The Tally connector | — | A | FIN-02 (reads, outbox, heartbeat, snapshot) |
| 1 | TC2 Tally ingest on the BOS | — | A | FIN-02 (routes, tables, tombstones, purchase vouchers) |
| 1 | HR1 Employees, shifts, holidays and leave | J5 | B | HR-01 (directory, shifts), HR-02 |
| 2 | TC3 Reconciliation | TC2, FN1 | A | FIN-03, FIN-01 (receipts pay milestones), SAL dealer outstanding |
| 2 | FN3 Collections | FN1 | A | FIN-04, WA-01 (`payment_due`) |
| 2 | FN4 Stock valuation reconciliation | TC2 | A | FIN-06 |
| 2 | HR2 Attendance review and regularisation | HR1, F4 | B | HR-01 |
| 3 | FN5 Expense approval and reimbursement | F4 | A | FIN-07 |
| 3 | FN6 Job costing and project profit | J6, TC3, FN5 | A | FIN-05, RPT-01 (margins) |
| 3 | HR3 Incentive engine | TC3 | A | HR-03 |
| 4 | HR4 The monthly export for the CA | HR2, HR3, FN5 | A | HR-04 |
| 4 | TC4 Self-update, Integration health and the outage test | TC1, TC2 | A | FIN-02 (self-update, alert, catch-up) |
| 4 | G5 Phase 5 exit pack | all | A | the exit gate's engineering items |

**Shared registration points** take one line each, as in Phases 3 and 4:
- the event catalogue and worker registry
- the permission catalogue and seed
- `MACHINES_IN_USE`
- `en.json` and `nav.ts`
- `turbo.json` and `.env.example`
- the testing lists and the retention list
- `WORKSHOP_DEFAULTS`
- the print registry
- the WhatsApp milestone values
- the import kinds

**Files owned where two could meet:**
- TC1 owns `apps/tally-connector`.
- TC2 owns `/api/v1/connector/tally/*` and the `tally_*` tables.
- TC3 owns `reconciliation_links`, `payments` and the review queue.
- FN1 owns `proformas`, `payment_milestones` and their templates.

## 4. New permissions
`finance.proforma.write`, `finance.payment.write`, `finance.recon.write`, `finance.cost.read`, `finance.expense.*` and `hr.*` are in the catalogue and the seed. This phase's slices are their first users. Each slice adds the SECURITY §3.2 row, the seed and the oracle case for anything new.

| Permission | Executive | GM | Accounts | HR | Others | Agents | Slice |
|---|---|---|---|---|---|---|---|
| `finance.read` (proformas, milestones, payments, ageing; no cost) | all | entity | entity | – | Sales Lead team, LC own (their orders) | – | FN1 |
| `hr.attendance.read` (a team's attendance) | all | entity | – | all | Sales Lead team, Project Mgr entity | – | HR2 |

**Platform-only grants** (ADR 0020):
- `finance.recon.match`: auto-link vouchers, apply receipts, credit notes and tombstones (TC3).
- `finance.reminders.process`: due-payment reminders (FN3).
- `hr.incentives.process`: accrue and release incentives (HR3).

**Connector principals:** each connector is a principal `connector:tally:<id>` holding nothing but its routes, mapped to the companies it serves. It reads nothing.

**Agents:** none gains a grant. No agent holds `finance.cost.read`, `procurement.rate.read` or `finance.expense.verify`. The refusal sweep covers every Phase 5 command.

## 5. The money model
- **Proformas and milestones:**
  - `proformas`: company, number, order, lines and tax snapshotted as quotes are, PDF.
  - `payment_milestone_templates` (versioned).
  - `payment_milestones`: order or project, sequence, amount, due rule, `loan_gate`, state `pending`, `due`, `part_paid`, `paid` or `waived`.
- **Tally:**
  - `tally_connectors`: id, the companies mapped (Tally company name to `entity_id`), two key hashes for rotation, version, last heartbeat.
  - `tally_cursors`: per connector and company, the AlterID accepted.
  - `tally_vouchers`: GUID unique, company, type, number, date, party, GSTIN, Buyer Order No., amounts, AlterID, state by the `tally-voucher` machine.
  - `tally_purchase_vouchers`: restricted by `procurement.rate.read`.
  - `tally_ledgers`: party balances for dealer outstanding.
  - `tally_voucher_tombstones`: append-only.
  - `tally_snapshots`: the daily GUID lists' summary.
- **Reconciliation:**
  - `reconciliation_links`: a voucher to a proforma, order or project, who or what linked it, reversible.
  - `payments`: append-only, from a receipt voucher, applied to milestones in order.
  - `unlinked_vouchers`: the review queue, a view.
- **Costs:** `job_cost_entries`, restricted by `finance.cost.read`: `type` `material`, `labour`, `expense`, `warranty` or `other`, project or order, amount, source reference.
  - Each is written by a definer from its source: a ledger issue at moving average, J6's lines, FN5's approved expenses, R3's replacements, and other direct costs entered by Accounts.
  - Never written by hand twice.
- **HR:**
  - `employees`: person or not, manager, shift, office, joining date, active.
  - `shifts`, `holidays`, `leave_types`, `leave_balances`, `leave_requests`.
  - `regularisations`.
  - `incentive_rules` and `incentive_accruals` (append-only, `released_on_event`).
  - `salary_sheets` (period, file).

## 6. Wave 1

### 6.1 FN1 Proformas and payment milestones
- **Commands:**
  - `finance.proforma.issue`: from a confirmed order, prices and the tax-rate version snapshotted from the order (never recomputed), PDF on the letterhead in the print registry.
  - `.cancel`: with a reason; the number stays used.
- **Milestones:** `finance.milestone.plan` (from the template on confirmation, or by hand) and `.waive` (Executive, with a reason).
- **Due:** a milestone becomes due by its rule, such as on confirmation or before dispatch.
- **The loan gate:** a loan-gated milestone stays pending until `app.order_loan_gate()` answers met.
- **The dispatch guard:** "before dispatch" milestones unpaid make D2's `depart` refuse with `payment_milestone_open` where the template says so. This is one guard added to the dispatch machine with its test.
- **Screens:** the order page's Payments tab (milestones, proformas, payments as they arrive); Settings › Payment terms (Executive).
- **Acceptance:** FIN-01's criteria.

**Built (FN1):**
- Tables `proformas`, `proforma_lines`, `payment_milestone_templates` and `payment_milestones` (DATABASE §6.7), with row security, guards and grants as DATABASE §6.7 and §4.1 give them; the file purpose `proforma_pdf`.
- `finance.read` (SECURITY §3.2) and the platform-only `finance.milestones.process` (SECURITY §3.3).
- The `proforma` and `payment_milestone` machines (`docs/state-machines/`); `planMilestones()`, `splitMilestoneAmounts()`, `milestoneDueOn()` and `milestoneLoanAnswer()` in `packages/domain/src/finance`; the named default terms `WORKSHOP_DEFAULTS.finance.milestoneSteps`.
- Commands `finance.proforma.issue`, `.cancel` and `.pdf.attach`, `finance.milestone.plan`, `.plan_confirmed` (the platform, on `sales.order.confirmed`) and `.waive`, and `finance.terms.publish`; the events `finance.proforma.issued`, `.cancelled`, `finance.milestones.planned`, `finance.milestone.waived` and `finance.terms.published`.
- `app.order_dispatch_payment_gate()` for D2's `depart` guard (`payment_milestone_open`); `app.order_loan_gate()` read for a loan-gated step.
- The proforma PDF in the print registry (`apps/web/src/print/proforma-template.ts`): what to pay now stands first, worked out by `proformaAsk()` from the payments that are due and what came in, with the bank account and, when a UPI ID is recorded and something is due, a code that pays that sum (`upiIntentLink()`); then the lines with HSN, the tax for each rate (`taxByRate()`), the total in words and the order's payments. A payment that waits for the customer's loan is named with what it waits for and no amount to pay now, and a waived payment leaves one line under the payments, that the rest of the total is not asked for. A cancelled proforma says so in that place, with the day, and at the foot of every page, and shows nowhere to pay.
- Screens: the order page's Payments tab and Settings › Payment terms (`/settings/payment-terms`).
- After the review: a platform plan that fails is recorded on the order (`sales_orders.payment_plan_failure`), Accounts are told (`payments_not_planned`) and the dispatch's payment gate holds the order until it is planned; a cancelled order's live proforma and waiting milestones are cancelled with it (`finance.order.settle_cancelled` on `sales.order.cancelled`); a cancelled proforma's PDF is printed again, every page marked cancelled with the day, and the PDF as issued is never attached once it is cancelled, however late its print ended; a held milestone falls due when its loan moves (`finance.order.follow`, below).
- **The order's money follows its goods** ([fu-goods-and-money](../runs/phase7/fu-goods-and-money.md)): one command, `finance.order.follow` (the platform, on the events of a dispatch ready, left, delivered or cancelled, a return, a loan and Tally's records, and each morning for the days that came, `/workers/finance/payments-due`), asks the pure `followMilestones()` what each payment does now: before dispatch falls due with the first part made ready, on installation with the installation, days after the invoice by each invoice's own day, the payment parted by invoice (`invoice_link_id`), a part paid one like a waiting one. It moves the order to invoiced and closed too, so an order invoiced on the road closes once it is delivered and paid.
- **A dealer pays by the days agreed with them** ([fu-goods-and-money](../runs/phase7/fu-goods-and-money.md)): the terms published for dealers come first; with none, the whole order is one payment so many days after the invoice as `dealer_terms` says, 0 days included, whatever the lead's line of business (`app.order_terms()`). Without days nothing can be planned (`dealer_days_missing`), and the release of a held order asks the Executive for them and keeps them as the dealer's. The goods never wait for a dealer's payment on credit.
- **Let the goods go:** an Executive lets goods leave before a payment that waits for the dispatch (`finance.milestone.let_go`, with a reason); it is owed as before, due from that day. *Waive* means that it is never asked for.
- **Follow-ups:** FN3's reminders chase only the milestones of open orders (a cancelled order's are `cancelled`).

### 6.2 TC1 The Tally connector
- **`apps/tally-connector`**, in Node 24 and TypeScript:
  - reads Tally's XML server (port 9000) per mapped company, using the spike reader as its start;
  - one company and one request at a time, small pages, a pause between;
  - fetches vouchers and ledgers above the cursor the BOS answers (`GET /connector/tally/cursor`);
  - writes each page to a local SQLite outbox before sending;
  - sends signed batches with an idempotency key;
  - sends a heartbeat every 5 minutes;
  - sends the daily GUID snapshot.
- **Packaging:**
  - packaged as a single executable with WinSW as a Windows service (question 1);
  - settings and its key in a DPAPI-encrypted file, written by a setup command run once by the owner;
  - logs rotated, with no voucher contents beyond ids.
- **Tests:**
  - against a Tally XML fixture server in the repository (recorded shapes from the spike and Tally's documented format);
  - the outbox surviving a kill mid-batch;
  - a resend after a lost answer applied once;
  - a 3-day outage caught up in order.
- **The Windows CI job** builds and tests it. This is a checks change (`checks-ok`).
- **Packages:** one SQLite package for Node (`node:sqlite` if stable in Node 24 at the time, else `better-sqlite3`) and WinSW's release. Each is named with its exact version for the owner's yes in the slice's brief.

**Built (TC1):**
- `apps/tally-connector` (`@shakti/tally-connector`), Node 24 and TypeScript, importing only `@shakti/contracts` and Node's own modules (the ESLint fence and `test/fences.test.ts`); its parts and the office-PC install steps are in its `README.md`.
- The reader (`src/tally/xml.ts`, `src/tally/reader.ts`): exports only, with `ISMODIFY="No"`; one request at a time across every company with `tallyPauseMs` between, each timed out and retried with a doubling wait; vouchers and Sundry Debtors ledgers by AlterID window, every voucher read from the books' first day, so a company whose status gives no `BOOKSFROM` is never read (`no_books_from`); a window of `pageSize` 200 AlterIDs that doubles after a page under 50 rows and halves after one over 400, between 200 and 10,000, and is read again narrower when it holds more than a batch carries. It replaced the Phase 0 spike script, which is retired.
- The outbox (`src/outbox.ts`, `node:sqlite` in WAL with a full sync): each page written with its `Idempotency-Key` before it is sent, marked sent on the BOS's answer and kept 7 days. A row the BOS refuses, or answers with what the connector cannot read, holds only the company's later batches and is set aside after `outboxMaxAttempts` (10) such answers, logged by key and code and counted in the heartbeat's `heldRows`; a newer snapshot replaces an older one still pending.
- The client (`src/client.ts`, `src/signing.ts`): every call signed per `connectorSigningString()`, redirects refused, a failed or unreadable answer retried briefly; answers read through the contracts' `ConnectorAnswers`, which drop a field the connector does not know.
- The sync and scheduler (`src/sync.ts`, `src/scheduler.ts`): the outbox first, then each company from the BOS's cursor; a heartbeat every 5 minutes on its own timer with the BOS's cursor, Tally's last AlterID and any problem per company; reads every 2 minutes; the GUID snapshot with every dealer's closing balance on the first cycle after 02:00 India time each day.
- Contracts (`connector.ts`): the snapshot's `ledgerBalances` (dealer outstanding, question 11), the batch's `refused` list (a row of the range the contract cannot carry, by GUID and field), the heartbeat's `tallyLastAlterId`, `problem` and `heldRows`, and `ConnectorAnswers`.
- Settings and keys: the BOS address, the connector's id and key and the company mappings in a DPAPI-sealed file written by the `setup` command (the key at a hidden prompt); a plain file only off Windows with `TALLY_CONNECTOR_DEV=1`. Logs hold ids and counts only, rotate by India day and are kept 30 days.
- Packaging (`packaging/`): a single executable built with esbuild and `postject` 1.0.0-alpha.6, run as a service by WinSW 2.12.0; `.github/workflows/tally-connector.yml` runs the tests on `windows-latest` with the real DPAPI, builds the executable and checks WinSW's SHA-256 and XML.
- Tests (vitest on Linux and Windows): a fixture Tally server built from the recorded export and a stub BOS that verifies every signature and replays idempotency keys; paging, the period, refused rows, throttling, retries, a kill mid-batch, a lost answer applied once, refusals and unreadable answers, a refused snapshot, adaptive windows and a 3-day outage caught up in order.

### 6.3 TC2 Tally ingest on the BOS
- **Routes** under `/api/v1/connector/tally/`:
  - `cursor`, `batches`, `snapshot`, `heartbeat` and `release`, per the contracts;
  - authenticated by the connector's HMAC (two keys during rotation, 5-minute skew);
  - every write through commands run as the connector's principal.
- **Tables:** those of §5's Tally group.
- **The `tally-voucher` machine** comes into use: `ingest`, `alter` and `tombstone` here; matching in TC3.
- **The batch path:**
  - `checkBatch` and `diffSnapshot` are the rules.
  - A snapshot over the limits waits for a person (Accounts) to confirm.
  - Purchase vouchers land in the restricted table.
- **Admin › Integrations › Tally:**
  - register a connector, show its one-time key, map companies, rotate and revoke keys (`admin.integrations.write`; all but the mapping in a request for every active company, ADR 0016);
  - Integration health's connector row: last heartbeat, version, lag.
- **The silence alert** at 30 minutes, once, through the jobs check and Sentry.

**Built (TC2):**
- Tables `tally_connectors`, `tally_connector_companies`, `tally_cursors`, `tally_vouchers`, `tally_purchase_vouchers`, `tally_ledgers`, `tally_snapshots`, `tally_voucher_tombstones` and `tally_refused_rows` (DATABASE §6.7), row security forced: request roles only read, a company's mirror with `finance.read`, purchase vouchers with `procurement.rate.read` as well, the connectors by an Executive (`admin.integrations.write`), never their sealed keys; every write through the definers of the TC2 migration; tombstones append-only.
- The connector principal: a `principals` row per connector in the role `system:tally_connector`, holding only the platform-only `tally.connector.sync`, scoped to its mapped companies; it reads no table. The routes check the headers and the five-minute timestamp, cap the calls per connector id and per address, and verify the HMAC over the headers and the body's digest from the keys the instance read in the last minute, before any transaction; otherwise they run one lookup first, `app.tally_connector_auth()`, which answers only the connector the header names its own row (SECURITY §3.3), and build the principal for the command only after the HMAC verified.
- Keys made on the server and shown once, kept only sealed by the field cipher (KMS on a hosted environment, as a company's bank account is); the connector signs with the key as shown; a rotation keeps both sealed keys until the old is retired.
- Routes `cursor`, `batches`, `snapshot`, `heartbeat` and `release` (no release until TC4) under `/api/v1/connector/tally/`; the commands `tally.batch.ingest`, `tally.snapshot.record`, `tally.snapshot.confirm`, `tally.heartbeat.record`, `tally.connector.register`, `.map`, `.unmap`, `.rotate`, `.retire_key`, `.revoke` and `.record_alert`; the `tally-voucher` machine in use (`ingest`, `alter`, `tombstone`).
- Batches: a row that cannot be stored as it is (its GUID held by another company or Tally company, a voucher moved between a purchase and a sale, a ledger under one of Tally's own groups other than Sundry Debtors) is held back for TC3's review queue with its reason, and the rest of the batch applies; the answer lists the rows held.
- Snapshots: a snapshot over `diffSnapshot`'s limits held for Accounts, who see the records it would mark removed (number, date, party and type, a page at a time) before confirming; one too large for a function (4.5 MB) sent in parts under one id, kept until the last and compared then, dropped a day later if incomplete; ledger balances stored with their date; GUIDs the BOS lacks and rows the connector refused kept for TC3's review queue.
- Screens: Admin › Integrations › Tally (`/admin/integrations/tally`; a connector's set-up, keys and turning off and a version's publishing are offered only while the request covers every company, the rest of the time only its links, with a sentence that says to choose All companies or who can; turning a key or a connector off and unlinking a company ask first, and `tally.connector.retire_key` takes the two keys shown, by their last four characters, and refuses another pair with `concurrent_change`), Tally checks for Accounts (`/tally-checks`: a check is confirmed only once its records were opened, and the screen asks first, saying how many records are marked removed and how many payments that undoes, both counted again as Confirm is pressed), and the Tally section of Integration health (health, lag, records waiting and set aside); the silence and held-rows alerts in the hourly jobs check through Sentry; the journeys in `apps/web/e2e/tally.spec.ts`.
- Decisions the design left open, taken by the builder: a group company may map several Tally companies (one per financial year), a Tally company one connector, and Unlink removes one mapping; the cursor is per company and Tally name; a snapshot compares only the vouchers dated from its `fromDate`; a tombstoned voucher sent again keeps its state; the heartbeat leaves an unmapped name out; the release route is `/connector/tally/release`, beside the other routes, and the endpoint catalogue names it there.

### 6.4 HR1 Employees, shifts, holidays and leave
**Built:**
- **Tables:** `employees`, `shifts`, `holidays`, `leave_types`, `leave_requests` and `leave_balances` (movements only), with the definers `app.hr_manages()` (a team lead's people are those whose manager is their own record) and `app.hr_own_manager_name()` (a person's own manager's name), and the guard `app.leave_requests_guard()` (DATABASE §4.1, §6.8).
- **The `leave-request` machine:** `request`, `approve`, `reject`, `cancel`, `withdraw`, `shorten`; never one's own decision; whoever typed a request for someone does not approve it, but for an Executive who is the only person in the company who could, which the audit row says (`onlyApprover`). `cancel` takes back a request while it waits: the person who asked or whose leave it is, and any HR Admin or Executive for a request HR made.
- **Commands:** `hr.employee.create`, `.update` (it writes every detail, so it is held to what the form was opened with, `seen`, by `assertAsRead()`), `.deactivate`, `.leaving.cancel`, `.reinstate`; `hr.shift.set`; `hr.holiday.set`; `hr.leave_type.set`; `hr.leave.request`, `.approve`, `.reject`, `.cancel`, `.withdraw`; `hr.leave.adjust`. A save of an existing shift or kind of leave, as of an office (`hr.attendance.site.set`), carries when its row was last changed as the form read it (`expectedUpdatedAt`), and one over another person's change is refused (`hr_setting_changed_meanwhile`). So does `hr.holiday.set`, whether it adds, renames or removes: a day the form read as no holiday carries nothing, and a day another person named meanwhile keeps their name (`holiday_changed_meanwhile`), while removing a holiday already gone is no error. The new permission `hr.leave.request` (own, every staff role) asks for one's own leave.
- **Leave days** are the working days of the span by the person's shift and the holidays (`countLeaveDays()`); an approval takes them off the balance once and is not refused for want of balance.
- **Leave before it is sent, who is away, and the staff** ([vs-people](../runs/phase7/vs-people.md)): `readLeavePreview`, the working days a request would take, the days left now and after it and the days already waiting, by the functions `hr.leave.request` itself uses (`packages/domain/src/hr/leave-asking.ts`), so what is shown is what is stored; `readLeaveAway`, with `hr.leave.approve`, who is on approved leave in one company between two days (at most 62), of the people whose leave the caller reads and saying whether that is the whole company, each only as away from one day to another, never the kind of leave, its note or its request; each waiting request of `getLeaveScreen` says what is left after it and which others the caller reads are away on its days, and `readLeaveRequest` says the same of one request to whoever row security lets read it, with whether they may decide it; `listStaff`, by name in three views (something missing, working here, left), of every company of the request or of one, with their counts under the same search, where each person is today for a reader of their attendance, and what a record lacks (a shift, a manager but for an Executive of the company, any leave given) for `hr.employee.write` alone; `readPersonFigures`, one person's month at work, newest closed month of incentives and what the record lacks, each left out of the answer, not nought, for a reader without the right.
- **Cancelling approved leave** ([fu-leave-cancel](../runs/phase7/fu-leave-cancel.md)): `hr.leave.withdraw`, for HR Admin and the Executive, never on one's own leave, cancels it whole or after a last day kept, on any day, one gone by too, with a reason. The approval stays as it was made. The days go back to the balance as a `return` movement: whole, exactly the days still taken; shortened, the days that stay are the working days up to the last day kept, counted afresh by today's calendar and shift and never more than the leave had, and everything else of the leave goes back (`planLeaveWithdrawal()`, the one function behind the question HR confirms and the command). The question, the request, the balance and the board take their number and dates from it; attendance and the salary sheet read the same dates, and mark every calendar day of them On leave (§7.4). With no working day kept it is refused, and HR cancels all of it. Attendance follows at its next read, so a cancelled day that is over with no check-in counts as Absent; a salary sheet already made never changes, its check names the person, and HR makes the next version. No visit is moved back. The reason stands on the request, read by whoever reads the leave; the audit row says only that one was given (`cancelReasonGiven`).
- **A person who leaves** ([fu-person-leaves](../runs/phase7/fu-person-leaves.md)):
  - `hr.employee.deactivate` gives the person's last day in one company. Until that day is over in India they are on the staff list and work as before ("Leaves on 31-01-2027"): at the check-in, in leave, corrections, claims and as somebody's manager. HR may give another day, or take it back with one press (`hr.employee.leaving.cancel`). From the day after they are off the list, by the date alone (`app.on_staff()`) and not by a job.
  - `hr.employee.reinstate` puts somebody who left back on the list: the same record, from a day after the last one and not still to come, with a reason kept in the trail. The days between count as days on the staff list, so attendance and the salary sheet show them; leave and incentives of those days stay as they are, leave cancelled meanwhile is named and not brought back, and a closed sign-in is an Executive's to open. Nobody does any of this to their own record.
  - None of these closes the sign-in, which is one for the group: the night's run does, the day after the last day. Whoever is on no company's staff list any more has left, whatever roles they still hold. Whoever the night left open is named to whoever manages people where a role remains, on Home and in People, under *Needs you* and on their own page, with *Suspend* beside them, which is refused, and says so, once HR has them back (`seen`, AGENTS §5); somebody another company still has at work is named with the roles to take away instead, and beside a reader's own name stands *Ask another Executive* in place of a button. A sign-in taken off a staff record counts as that person's leaving when the record ends within 30 days, said as "may have left".
  - `hr.employee.left` has each Executive of the company but the person told (`left_can_sign_in`), once a last day, of whoever is still open once a night has had its turn at them: from the day after the last day, or after HR wrote it down when that was later, between 09:00 and 21:00 in India, by the five-minute notice scan, which tells the Executives of the other companies too. What waits is read from the records (`listLeftSignIns()`), so it goes whatever closed the sign-in and comes back when somebody opens it again.
  - HR's question before *Mark as left* says until when the person can sign in and who closes it, that nobody would be told where no sign-in is linked or no other Executive works there, and what stands in their name (`readPersonStanding()`: open leads, visits to come, what the people under them wait for, teams they alone lead), each part as far as the reader may read it; their page at HR and their page in People then lead to where each is handed over.
  - `WORKSHOP_DEFAULTS.hr.signInAfterLeaving` is `close`, the owner's decision of 25-12-2026. The night's HR run, at 00:30 in India, closes the sign-in, its sessions and the field app's phones from the day after the last day (`hr.sign_in.close_left`): of somebody on two companies' staff once the last of them is over, and never an Executive's, whom another Executive closes. The Executives and HR read whose it closed for seven days, or until the person is back on a list and can sign in, with *Put back* beside them, which leads to the person's page, and *Reactivate* once they are back; where the person also works in a company that is not viewed, *Choose All companies* stands in place of *Reactivate* (`NightClosedDto.canChangeAccess`), and no other company is named. Somebody let in again whom no staff list has is closed again the next night. A company whose turn fails is logged and the others have theirs. At `tell` nothing closes by itself, and the Executives are told from the last day on.
  - A sign-in closed for a person on no company's staff list any more reads Left (`offboarded`), otherwise Suspended, and Suspended again once a staff list has them back; one suspended before they left reads Left after the next night's run. Their roles may be changed while it is closed. *Reactivate* gives back Active to whoever has a password and Invited to whoever never set one, whose invitation their page in People then sends again, and takes off a team archived meanwhile.
- **The seam for J5:** `hr.leave.approve` emits `hr.leave.approved` (the request, the person, the first and last day); the event worker then writes the person's time away on J5's schedule ([fu-hr-leave](../runs/phase7/fu-hr-leave.md); `projects.unavailability.record_leave`, the platform-only `projects.unavailability.process`), midnight to midnight in India, once per leave and linked to the request (`unavailability.leave_request_id`), from today on alone, never leave that is over, for a person who signs in and goes on visits in any company: a Field Engineer, a member of a crew on the board, or anybody with a visit still ahead of them, so an engineer who changes role keeps the clash until the visit has passed or is somebody else's. The time away then follows the leave: `hr.leave.changed` (cancelled or shortened), `hr.employee.sign_in_changed` (a sign-in linked late, corrected or taken away) and `projects.visit_people.changed` (a role, a crew, or the visits given to a person or their times changed, an ended project's cancelled visits included) run the same worker, the last in every company that holds leave of the person, which makes it equal the leave as it stands, in whatever order they come; the daily visit reminders run takes off leave that is over and the leave of people whose last visit has passed (`projects.unavailability.settle_leave`). The save of a visit, or of a crew somebody joins, names approved leave the schedule does not hold yet (`app.leave_meeting_visit()`), without waiting for the event, says who is on leave and asks for a reason, also when one was already typed for another clash; the check before a visit's save does not, so nobody looks a colleague's leave up day by day. A visit already booked on those days shows as a clash and is not moved. Leave under way is told to whoever books visits from today on, by the list, the board and the database alike; the person, HR and the approvers read its first day. The schedule's Unavailability list names it Approved leave and offers no removal, which the database refuses too, so the schedule never disagrees with HR's record; a visit is still booked over it with a reason.
- **Screens:** Staff (`/hr/people`: something missing, with the button that settles it, for `hr.employee.write`; working here; left), a person's page (`/hr/people/[id]`: what is missing, the month at work, the leave left and, for whoever may read them, the incentives; their leave and details; a last day still to come beside the name and as a band with *Take it back*, *Mark as left* or *Change last day* under More, and for somebody who left *Put back on the list* and what still stands in their name) and their form (`/hr/people/new`, `/hr/people/[id]/edit`). On a person's page HR also asks for leave for that person, who may have no sign-in, and cancels approved leave, all of it or the days after a date, after reading what that does (the days cancelled, the days given back, the balance then, that a day over with no check-in becomes Absent, the months whose salary sheet is made and, for a person who goes on visits, that no visit moves back); for leave under way the question opens on the days still to come; a waiting request is taken back there too, once asked. Approved leave that HR ended reads Cancelled, a request never approved Taken back; the person's own list says to when it was and why. My work › Leave (`/my-work/leave`: what is left, what the person asked for and the form to ask), Leave to decide (`/hr/leave`: what waits for an answer, with who else is away; one person's leave at `/hr/leave/[id]`, [vs-people](../runs/phase7/vs-people.md)), which offers no Approve to whoever asked on the person's behalf and says that someone else does, and HR's Shifts, Kinds of leave and Holidays (`/hr/shifts`, `/hr/leave-types`, `/hr/holidays`; each is a list, with its form as a page of its own at the list's address, [vs-settings-people](../runs/phase7/vs-settings-people.md)). A new row starts with no company chosen, taking a shift or a kind of leave out of use asks first and says how many people work the shift, and removing a holiday asks first, saying whose day off it is. The menu shows People and Leave to decide to holders of `hr.leave.approve`, My work to every staff role and the three settings to holders of `hr.employee.write`.
- **Defaults:** `WORKSHOP_DEFAULTS.hr` (HR-1's answer); no leave type or holiday is seeded.

## 7. Wave 2

### 7.1 TC3 Reconciliation
- **Matching:** `finance.recon.match` (platform-only) runs on each ingested voucher and links by question 5.
  - A receipt creates a `payment` applied to the order's milestones in sequence.
  - A sales voucher marks the order `invoiced` (the sales-order machine's `invoice`).
  - Fully paid and invoiced orders `close`.
  - A credit note reduces the order's balance.
  - A tombstone or an altered voucher reverses its effects and returns to the queue.
- **The review queue:** `/finance/reconciliation`, the unlinked vouchers with candidates. Link and unlink go through `finance.recon.write`, audited.
- **Dealer outstanding:** dealer outstanding is refreshed from `tally_ledgers` (question 11). The credit check reads the synced figure. Accruals of `commission_accruals` are released on full payment (HR3 takes them over).
- **Acceptance:** FIN-03's criteria; FIN-02's "a voucher sent twice is applied once" and "a tombstone reverses its effects".

**Built (TC3):**
- Tables `reconciliation_links` and `payments` (DATABASE §6.7), both append-only, row security forced, read with `finance.read` over the order and written only by the TC3 definers; a link and each payment it made are undone by new rows. The review queue `unlinked_vouchers` is a view under the reader's own rights, so a purchase shows only with `procurement.rate.read`.
- The platform-only `finance.recon.match` (SECURITY §3.3), held by `system:workers`. TC2's batch and snapshot commands emit `tally.batch.ingested` and `tally.vouchers.tombstoned`, and their worker runs `finance.recon.match` for the company until nothing waits.
- Matching (question 5 (a), `chooseMatch()`): the Buyer Order No. (trimmed, in capitals) equal to one order's or proforma's number decides; when it names none, the party's GSTIN must name exactly one open order of the company's customers; a credit note must be at or below what the order still owes, or what goods credited of it leave room for. Anything else waits for Accounts. A receipt of more than the order owes is taken up to what it owes, and the rest is money to give back ([fu-goods-and-money](../runs/phase7/fu-goods-and-money.md)). Tally's voucher carries no phone, so the phone step is a method value only.
- Effects: a receipt pays the open milestones in order and a credit note from the last (`spreadPayment()`, one `payments` row per milestone); a sale marks a dispatched order `invoiced`; an invoiced order owing nothing closes; a referral partner's commission is released (`released_at`) and `finance.order.paid` is emitted for HR3 when a receipt leaves the order owing nothing; a credit note never releases it, even when it is what leaves nothing owed (the owner's decision of 01-12-2026 on question 8 (a)). A voucher Tally changed or removed has its link undone in full (payments reversed, milestones back, the order reopened or uninvoiced, the commission withdrawn) and is matched again or reversed; a voucher is applied once (FIN-02).
- Machines: `tally-voucher` gains `unlink`; `payment-milestone` gains `unpay_part`, `unpay` and `unpay_pending`, so `paid` is no longer final; `sales-order` gains `uninvoice` and `reopen`, so `closed` is no longer final, and the platform may `close`.
- Commands `finance.recon.match`, `finance.recon.link` and `finance.recon.unlink`; the screen Money › Tally work ([vs-money](../runs/phase7/vs-money.md); `/finance/reconciliation`, `finance.recon.write`): the records to match with the orders each could belong to, a page of its own to find the order of one (`/finance/reconciliation/[voucherId]`: the orders that owe about its sum, and a search by customer or number), and the matched records with Undo, both lists searched by the party's name or the record's number; matching and undoing ask first, naming the record, the order and what stays to be paid; a match is sent the record's version and sum and what the order owes as shown, and is refused, with what changed, when one of them has moved; an unlink names the link it undoes, and answers `concurrent_change` when another is live by then; the journeys in `apps/web/e2e/reconciliation.spec.ts`.
- **Find the order, and Tally work's counts** ([vs-money](../runs/phase7/vs-money.md)), with `finance.recon.write`: `readReconVoucher`, one waiting record with the five orders whose sum due now, or one payment due on them, is nearest to its sum; `searchReconOrders`, the orders a record may be linked to by a customer's name or part of an order's or a proforma's number; `readTallyWorkCounts`, the records to match, the checks held, the months still to record (with `finance.cost.read`) and the records matched, each as its own list holds them; `readTallyLastRead`, when the connector last reached one of the company's books. Each record of a held check says which order it changes (`listHeldTallyVouchers`), never a sum.
- **Money to give back** ([fu-goods-and-money](../runs/phase7/fu-goods-and-money.md)): what was paid on an order that was then cancelled, a receipt that came after it, what a receipt brought beyond what was owed, and what was paid of goods credited since stand on the tab *To give back*, on the order and on Accounts' Home until Accounts settle them in their own words (`finance.order.money.settle`, `.unsettle`) or use a receipt's rest for another open order of the same customer (`finance.recon.link_rest`). Nothing is moved by itself.
- **Credit notes to write** ([fu-goods-and-money](../runs/phase7/fu-goods-and-money.md)): goods that came back and were credited, and the sales of a cancelled order, stand on the tab *Credit notes*, on the order and on Accounts' Home until the note is matched. A note may take off what the customer has already paid; that is then money to give back. *Never invoiced* (`finance.order.never_invoiced`) says that none is to come and takes the goods off what the order owes.
- Dealer outstanding (question 11 (a)): once a company's connector has synced (`app.tally_company_synced()`), a dealer whose ledger Tally holds (by GSTIN, else by name over ledgers carrying no GSTIN) takes Tally's balance in `app.dealer_credit_position()`, with the oldest unpaid invoice from its Tally sales the balance still covers (oldest paid first) or a linked sale still owed, and the confirmed orders not yet invoiced, so the credit check reads the synced figure; `sales.dealer_outstanding.record` is refused for that dealer (`outstanding_from_tally`). A dealer whose ledger is not found keeps the figure entered by hand, and `/dealer-credit` says which is which.
- After each link and undo, the order is followed (`finance.order.follow`, §6.1), and its payments whose moment has come as its vouchers now stand fall due, a loan still holding one back excepted. A payment taken back after its moment passed is due again, not waiting.
- **Follow-ups:** an order whose sale was linked before it was dispatched is invoiced when its dispatch completes, by whichever of D2 and TC3 merges second; a `days_after_invoice` milestone whose days have not passed when its sale links falls due on its day by a daily scan, which FN3's brief must name (its owner: FN3, or the lead's next slice), reading the start from the order's oldest linked Tally sale (`app.recon_order()`'s `invoicedOn`, or `milestonesFallingDue()` run for the order); a referral partner's accrual on an order a credit note left owing nothing stays accrued and unreleased, and HR3's brief must say what becomes of it.

### 7.2 FN3 Collections
- **Reminders:** the platform-only `finance.reminders.process` sends `payment_due` reminders, each with the company's UPI intent link and a QR from `entities.upi_id`.
  - When: on the due date, after 3 days and after 7 days (named defaults).
  - Within the WhatsApp rules (template, opt-out), never twice a day.
  - The milestone gets its values and shape.
- **The ageing view:** `/finance/ageing`, outstanding per company bucketed 0–30, 31–60, 61–90 and 90+ days, per customer and dealer, with exports audited.
- **Acceptance:** FIN-04's criteria.

**Built (FN3):**
- The table `payment_reminders` (DATABASE §6.7): append-only, unique per milestone and step, per milestone and day, and per customer and day across the companies; read with `finance.read` over the order. The partial index `payment_milestones_open_due_idx` on the open milestones' company and due day. `entities.upi_id` checked as a UPI id (`entities_upi_id_check`, `UpiIdSchema`); `whatsapp_templates.header` takes `image`.
- The platform-only `finance.reminders.process` (SECURITY §3.3) and the definers `app.payment_reminders_due()`, `app.payment_reminder_facts()` and `app.payment_reminder_queue()`; `app.whatsapp_send_extras()` answers the template's header.
- `payment_due` is live: values `order_no`, `payment`, `amount_due`, `due_on` and `upi_link` with the QR code as the header picture, or the first four plain for a company with no UPI id (`WHATSAPP_MILESTONE_PLAIN_SHAPES`); mapping a QR template needs the company's UPI id (`whatsapp_milestone_needs_upi`).
- `upiIntentLink()` (`packages/domain/src/finance/upi.ts`); the command `finance.reminder.send` and the daily job `runPaymentReminders()` on the schedule `payment-reminders` (04:00 UTC, 09:30 IST), on the due date and after 3 and 7 days (`WORKSHOP_DEFAULTS.finance.reminderDays`); a missed step catches up later and an earlier step never follows a later one; a reminder refused by the WhatsApp rules or waiting for its template's approval records nothing and is tried again the next day; a loan-held milestone, or one with nothing left to pay, is not reminded; a milestone whose reminder fails is logged and the run goes on; a run out of time hands the rest to a fresh call the same day. The order page lists each reminder by the day it was queued. The QR code is drawn at a signed address (`GET /api/v1/pay/qr/<token>`, API §3.7). Nothing records a payment (question 4 (a)).
- Payments due, `/finance/ageing` (`listPaymentsDue`, and one customer's page with `readCustomerDues`): one company's outstanding today (payments with something left to pay), per customer and dealer, by how late the oldest is, with the sums by age in the buckets of `WORKSHOP_DEFAULTS.finance.ageingBucketDays` (0–30, 31–60, 61–90, over 90), under the viewer's own `finance.read`; its download through `finance.ageing.export` (`reports.export` and `finance.read`, people only), audited with whose payments, the day and the row count.
- The order page's reminder history (`listOrderReminders`); the UPI id's help text in Settings › Companies.
- **Payments due as a list to work from** ([vs-money](../runs/phase7/vs-money.md)): `listPaymentsDue`, a page of 50 of the customers who owe one company (more than 30 days past the oldest payment's day, 1 to 30, or all; the oldest first or the largest sum; searched by a customer's or contact's name, a village, the last digits of a phone or an order's number), with each tab's count and sum, the totals by age and what is past its day, all from one statement; `readCustomerDues`, one customer's orders with something owed and the reminders sent for it, not found for a viewer who reads none of the customer's payments there; `readCustomerReach`, the number the customer's page would offer for a call and the newest chat, or why there is no number to call, for a page of customers. What counts as owed is one rule with the ageing view (`OPEN_PAYMENT`), whose download is unchanged.

### 7.3 FN4 Stock valuation reconciliation
- **The monthly check:** Accounts enters Tally's closing stock value per company, or it is read from Tally's stock summary when the connector sends it. It is set beside `readStockValuation` at month end, with the difference and a note.
- **Adjustments:** they are recorded in Tally, as BLUEPRINT §8.8 says. The BOS keeps the record.
- **Access:** `finance.cost.read` only.
- **Acceptance:** FIN-06's criterion.

**Built (FN4):**
- Table `stock_valuation_checks` (DATABASE §6.7), row security forced: read with `finance.cost.read` for the company; written with `finance.recon.write` and `finance.cost.read` for it, in the writer's own name, for a month already over in India; never changed or removed; a correction is the next version, accepted only with the BOS value of the version before (`app.stock_valuation_check_follows()`); the reporting role holds no grant.
- Commands `finance.stock_valuation.record` and `finance.stock_valuation.revise` (people only; `finance.recon.write`, with `finance.cost.read` and `inventory.stock.read`, which the valuation reads the company's movements with). `record` stores `readStockValuation`'s total at the close of the month's last day, and is refused when it is no longer the value the person compared (`stock_value_changed`); `revise` takes the version corrected, with its reason, and carries that value over. No event is written, and the audit row records the company, the month and the version, never a value or the note.
- Queries `listStockValuationChecks` (a company's months, newest first, at their current version) and `readStockValuationHistory` (a month's every version), both with `finance.cost.read`; `readMonthStockValue`, the value `record` would store for a month that is over, shown before Accounts record it, with `inventory.stock.read` too (the command works it out again and stores its own).
- Screens: Month-end stock, a tab of Tally work (`/finance/stock-valuation`, and the form `/finance/stock-valuation/new`), whose guard asks `finance.recon.write` and `finance.cost.read`; recording and correcting are offered to holders of `inventory.stock.read`. The form is there at once and our value comes to it when it is added up, since that takes longer as the stock ledger grows. The journeys are in `apps/web/e2e/stock-valuation.spec.ts`.
- Decisions the design left open, taken by the builder: the month is named `YYYY-MM` and stored as its last day; Tally's figure is zero or more; the difference is the BOS value less Tally's; a correction carries the note given with it; the connector's stock summary (`tally_source` `connector`) waits for a definer of TC4's.

### 7.4 HR2 Attendance review and regularisation
- **The review:** attendance from F4's `attendance_events` per day against the shift: present, late, half day or absent by HR-1's rules (named defaults). Check-ins outside the geofence wait for review.
- **Regularisation:** a request with a reason, approved by the manager (`hr.attendance.manage` or the manager by team), changes the day only once approved (HR-01's criterion).
- **Screens:** the person's own days (My work › Attendance), and Attendance of others (`hr.attendance.read`).

**Built (HR2):**
- Permission `hr.attendance.read` (team, entity, all: the Sales Team Lead at team scope, the GM and the Project Manager for their company, HR and the Executive for every company; no agent). Tables `regularisations` (a request to correct a day, the `regularisation` machine, at most one waiting per person and day) and `attendance_event_reviews` (append-only, one final decision per check-in marked for review) (DATABASE §6.8).
- Row security: check-ins, requests and reviews are read by the person, by `hr.attendance.read` for the company and at team scope for the people the caller manages (`app.attendance_manages()`), beside F4's readers; the roster, the approved leave days and the lists' people come from `app.attendance_roster()`, `app.attendance_leave_days()`, `app.attendance_person()` and `app.attendance_people()`, which answer only the people the caller's grant covers and never a phone. `app.regularisations_guard()` holds every move for any write: a decider is HR or the Executive for anyone, anyone else only for the people they manage (the GM and the Project Manager read their company but decide only for their team), never on their own day, check-in or request, and a decision is never stamped ahead of the database clock.
- The day: `classifyAttendanceDay()` (`packages/domain/src/hr/attendance-day.ts`) is the only place a day is decided (the window, the statuses in order, the marks, with `no_place` and not `outside_geofence` for a check-in sent with no place, and `no_job_site` for one at a job whose site is not entered, the worked minutes, `WORKSHOP_DEFAULTS.hr.missingCheckOut`), and `attendanceMonthTotals()` the month's totals HR4 reads, for any number of people; every day uses the person's current shift. What keeps a person from having to come (`dayOff`: approved leave, a holiday, a day off, the first that applies) is known on the day itself and of a day to come, while the status is still `not_due` and the totals count nothing. Approved corrections build on one another (`standingTimes()`): each time is the newest approved one that gives it, and `hr.regularisation.approve` works the day out again with the request on it and refuses, naming the times, one that would then end before it starts. To the person themselves a day counts as absent only when they came in, were on leave or had the day off in none of their companies (`elsewhere` of `readMyAttendanceMonth`); a company's own month and HR4's sheet know that company alone.
- Who is in: `attendancePresence()` over a classified day is the one rule of My work, the team's day, the staff list and Home. Whoever came in is in, on a day off too; then a check-in to look at, there too (`waiting`, beside a status that stays the day off); then leave, a holiday or a day off; `not_in` is only a person whose shift has begun and of whom nothing is recorded, never one whose shift starts later or who has no shift yet.
- Working days: the sentences and *Present x of n* use `workingDaysIn()`, which counts a leave as it was asked for, without the days off and holidays inside it; the CA's sheet and the team's month read `attendanceTotals()`, where every day of a leave counts.
- Commands `hr.regularisation.request`, `.approve`, `.reject`, `.cancel` and `hr.attendance.review` (up to 100 check-ins, one decision), people only, audited with the day, the times, the reason and the state (a review with the decision and the note, never a position or a distance); no event.
- **One queue to decide, and a day in numbers** ([vs-people](../runs/phase7/vs-people.md)): `listAttendanceToDecide`, a company's undecided check-ins and waiting corrections together, the oldest day first, with the count of each and why each check-in waits (`checkInReviewCause()`), given only to who may decide them by the commands' own rule: HR and the Executive for anyone but themselves, anyone else for the people they manage, nobody a correction they asked for; `readAttendanceDecision`, one of them with the distance allowed, its photo for `hr.attendance.manage` alone, or the day before and after a correction by `classifyAttendanceDay()`; a correction carries the times accepted for the day before, so its decider reads which go and which stay; `readAttendanceDayCounts`, over everyone the caller reads how many came in, came late, wait for a decision, are away, have a day off or have nothing recorded (`attendancePresence()`), the same word `readTeamAttendanceDay` gives each row. The plans of every read of vs-people are printed by `packages/domain/tests/spike/people-explain.ts`.
- Screens ([vs-people](../runs/phase7/vs-people.md)): My work › Attendance (`/my-work/attendance`, where `/hr/attendance` leads: the month as a calendar, the day chosen, the days to look at, the person's corrections), Attendance (`/hr/attendance/team`: what waits for the reader, a company's day and month for a page of 50; one check-in or correction at `/hr/attendance/team/[kind]/[id]`; the selfie only for HR and the Executive) and HR › Offices (`/hr/offices`, F4's `hr.attendance.site.set`: one company's offices, the location pasted as the two numbers a map app shows and read back with a link to it; taking one out of use asks first, [vs-settings-people](../runs/phase7/vs-settings-people.md)). Journeys in `apps/web/e2e/attendance.spec.ts` and `settings-hr.spec.ts`; plans in `packages/domain/tests/spike/attendance-review-explain.ts`.

## 8. Wave 3

### 8.1 FN5 Expense approval and reimbursement
- **The rest of the `expense-claim` machine:** `manager.approve` (team scope, never one's own), `accounts.approve` (`finance.expense.verify`, effect `cost_entry` into `job_cost_entries` for a project or into overhead), `reject` with a reason, and `reimburse` (`finance.payment.write`, effect `export_line`).
- **Policy limits:** per category and role (HR-3; none until given) set `over_limit` and show to the approver.
- **The monthly reimbursement export:** each approved claim once (FIN-07).

**Built (FN5):**
- Tables `job_cost_entries` (restricted, append-only: one `expense` entry per approved line with a project, `(ref_type, ref_id)` unique; read only with `finance.cost.read`, written by no request role) and `expense_reimbursements` (one run per company and month, append-only, read with `finance.payment.write`); FN5's columns on `expense_claims` (each step's stamp, the rejection with its reason, the run) and `expense_lines` (`policy_limit`, the limit kept at submit, with `over_limit` exactly the amount above it) (DATABASE §6.7).
- Row security: past its draft, a claim is read by the company's holders of `finance.expense.approve`, `finance.expense.verify` or `finance.payment.write` and by the claimant's manager at team scope (`app.expense_manages()`); a receipt by whoever reads its line. `app.expense_claims_guard()` keeps F4's submit rule word for word and holds every FN5 move for any write: each step's grant and scope, never a decision on one's own claim (the month's run pays the payer's own approved claim with the rest), Accounts' step never by the manager approver, a reason on reject, each stamp only in its step, after the step before it and not ahead of the database clock, `reimbursed` only through its month's run, and nothing once rejected or reimbursed.
- Machine: `reject` (no longer proposed) and `reimburse` (with `finance.payment.write`, not the platform's). Commands `finance.expense.claim.manager_approve`, `.accounts_approve` (its job cost entries through `app.expense_claim_cost_entries()`), `.reject`, `finance.expense.reimburse` (`app.expense_reimburse_month()`: once the month is over in India, every claim approved before the next month began, locked in id order; two runs of a month give one), `finance.expense.reimbursement.export` and `finance.expense.to_pay.export` (the list before the month is paid); people only, audited with the claim's state, total and reason, never a line's amount or a cost; no event. A payment and the list to pay from are sent the claims shown as a count, a sum and a fingerprint (`claimsFingerprint()`, which the page, both files' names and the payment's audit row share) and are refused, with what changed, when the claims are others by then; an approval and a rejection are held to the step the claim was shown at, so the second of two deciders is told where it stands (`expense_claim_moved`), not that they may not. The team-scope rule is shared with HR1's leave (`assertManagesEmployee()`).
- Policy limits: `WORKSHOP_DEFAULTS.expenses.roleLimits` beside `categoryLimits`, both empty until HR-3; at submit a line takes the highest limit of the person's roles in the company, else the category's, and is flagged, never refused, above it.
- Screens ([fu-money-confirm](../runs/phase7/fu-money-confirm.md)): Money › Expense claims (`/finance/expenses`: the claims that wait for the reader, with others or to be paid, each with its sum and whose step is next, Approve on the row when every spend is within a limit, and each state as a filter), the claim (`/finance/expenses/[id]`: lines with their limits and receipts, who took each step, Approve and Turn down for whoever may take them) and Pay a month (`/finance/expenses/reimbursements`: who is paid what, the list to pay from, each paid month's file); the claims are searched by the person's name; My work › Claims shows each step's day and a rejection's reason, opens every claim the person sent, to be read with its receipts, and copies a rejected one into a new claim with them (`finance.expense.claim.create`, as any claim); a claim refused for a spend's receipt or job says so at that spend, or under the form when it has left the form meanwhile; leaving a claim with something unsaved asks first. Journeys in `apps/web/e2e/expense-approval.spec.ts`; plans in `packages/domain/tests/spike/expense-approval-explain.ts`.
- Queries ([vs-money](../runs/phase7/vs-money.md)): `listExpenseClaims` also lists `others`, the claims not yet decided that wait for someone else (the caller's own included, a team approver's people alone), and each row says what the claim is for and whether every spend has a limit and is within it; `countExpenseClaims` counts and adds up the claims waiting for the caller, those with others and those to be paid, by the same conditions.

### 8.2 FN6 Job costing and project profit
- **The roll-up:** `rollupJobCost()` is pure and tested. It sums material at moving average (ledger issues to the project's or order's dispatches, less returns), labour and contractor lines, approved expenses, warranty replacements and other direct costs. Budget is the quote's bill of materials at cost.
- **Revenue:** per question 10.
- **Margin:** by project, segment, company and engineer, in `/finance/job-costs` and on the project page's Costs tab, with `finance.cost.read`.
- **Reports:** report queries run under the viewer's permissions, ready for the Executive home (RPT-01).
- **Acceptance:** FIN-05's criteria; no cost or margin reaches anyone without `finance.cost.read`.

**Built (FN6):**
- A job is a sales order with its projects. Its costs are `job_cost_entries` (FN5's table, now signed and never zero), each written once in its source's own transaction by a trigger on the source's table: a dispatch's `issue` of the order's goods at the unit cost it left stock at (`material`, on the order; a transfer writes none), J6's labour and contractor charges (`labour`) and other direct charges (`other`) with their reversals (on the project), R3's replacement cost and the supplier's credit as its negative (`warranty`, on the order whose delivered dispatch carried the failed serial; none for an installed-base serial), and FN5's approved expense lines (`expense`, FN5's writer). The sources made before FN6 were costed by the migration's backfill by the same rules (DATABASE §4.1, §6.7).
- The budget, `job_budgets` (restricted, append-only): the order's stocked items, a kit by its components, at the company's moving average (else its last average above zero) when the order is first confirmed, the items with no cost counted (the budget is then incomplete); orders confirmed before FN6 at the migration day's averages. The variance is the actual material less the budget.
- Revenue (question 10 (a), the lead's decision of 01-12-2026): the taxable value of the sales vouchers whose links to the order stand, less its credit notes; tombstoned, reversed, cancelled or optional vouchers, receipts and purchases never count. A voucher's taxable value is its amount less its entries on ledgers whose names hold `WORKSHOP_DEFAULTS.finance.gstLedgerWords` (CGST, SGST, UTGST, IGST, Cess, whole words), never below zero, which the Tally visit (FIN-1) confirms.
- `rollupJobCost()` and `rollupJobCosts()` (pure, in paise; property-tested against hand sums): cost by kind, total, budget and variance, revenue, margin and its share in basis points (none while revenue is not above zero), and the groups a job counts in, each group's budget, material against it and variance adding up only the jobs with a full budget and its margin only the jobs with revenue, the others standing beside by their number: once in its company's and its segment's, in full under each engineer who visited it (J5's visits not cancelled, a crew's members as it stands), so the engineers' rows may not add up to the company's. The segment is RP1a's rule, one helper (`orderSegmentSql()`).
- Queries `listJobCosts` (one company's orders confirmed in a period of IST days, at most a year, this month by default, 50 a page newest first, by business line, engineer and the order's status), `getJobCost` (one job's roll-up from the same sums as the list, its budget, revenue vouchers and its oldest 2,000 entries with their sources, the sheet saying when it lists fewer than the job has) and `readJobCostSummary` (the period's jobs by company, segment or engineer, for one company or every company at `all` scope, which RP1b calls), and `listJobsOverBudget` (the list's period and filters, the jobs whose material is past a full budget by `overBudget()`, the furthest over first, with how many there are; a job with no budget, or one with items not costed, is never over). Each refuses without `finance.cost.read` and `finance.read` for the company; row security decides every row; no command, permission, event or export (RP1b's library downloads job costs).
- Screens: Money › Job costs (`/finance/job-costs`: the jobs over their budget or every job, both searched by customer or order number, or the totals by business line, by engineer, or by company for the Executive), one job (`/finance/job-costs/[orderId]`) and the job's figures above J6's charges on the project's Costs tab, for a holder of `finance.read` too. Journeys in `apps/web/e2e/job-costs.spec.ts`; plans in `packages/domain/tests/spike/job-costs-explain.ts`. R2's customer returns, a negative `material` entry keyed by the return's own movement, are added by whichever of R2 and FN6 merges second.

### 8.3 HR3 Incentive engine
- **The rules:** `incentive_rules` as data (question 8).
- **The work:** the platform-only `hr.incentives.process` accrues on the rule's event and releases on its confirming event, such as TC3's full payment.
- **Statements:** per person and month.
- **Who sees what:** referral partners are payees by name and phone, held under the existing referral codes. A person sees their own statement. HR and the Executive see all.
- **Acceptance:** HR-03's criterion.

**Built (HR3):**
- Tables `incentive_rules` and `incentive_rule_slabs` (typed columns and slab rows in place of `rule_json`), `incentive_closes` (a company's month closed once, with HR's confirmation) and the append-only ledger `incentive_accruals` (DATABASE §6.8), row security forced on both pools: a person reads their own rows (`hr.incentive.read`, own for every staff role), HR and the Executive the company's (`hr.incentive.read` or `hr.incentive.manage` for every company), nobody else; written only by the HR3 definers. Nothing is seeded: the engine ships with no rule until HR-3.
- The platform-only `hr.incentives.process` (SECURITY §3.3). R1's counting moved into `app.target_actuals_figures()`, which `app.target_actuals()` and the close's `app.incentive_actuals()` share, so the close reads R1's own figures.
- The machine `incentive-accrual` (`accrued` → `released` ↔ `withdrawn`; `accrued` or `withdrawn` → `cancelled`); an accrual's state is its newest row.
- The close: the daily job `incentive-close` (19:00 UTC, 00:30 IST, `/api/v1/workers/hr/incentives/close`) closes each ended month from the company's earliest rule or referral partner's commission through `hr.incentive.close`, a month that fails left to the next day: per rule in force and person holding its role, their monthly caller target as it stood when the month ended and R1's figure give the slab (`slabAmount()`, `flat` or `stepped`), spread over the orders for orders and kW (`splitByOrder()`, the last order taking the remainder); no target or short of the first slab is recorded as a nil accrual so the statement says why.
- Releases on confirming events (question 8 (a)): `finance.order.paid` releases a part of a rule released on payment once a receipt's link leaves the order owing nothing, TC3's own moment (a credit note's link, a waiver or a cancelled payment never does) and a partner's copy once TC3 released the commission; `finance.order.unpaid` (emitted by TC3's match and unlink when an undo leaves an order owing that owed nothing) withdraws them; `sales.order.cancelled` cancels the parts not released; `sales.commission.accrued` copies a partner's commission once. Each event moves an accrual once (`released_on_event`), and each worker reads the order as it stands, locked against TC3's links and undoing first, as the close does. HR confirms a closed month (`hr.incentive.confirm_month`, held to the number of people and the amount its question showed, `seen`), which releases the month's accruals of rules released then (question 3 (a)); HR cancels with a reason a partner's accrual a credit note settled (`hr.incentive.cancel`, question 1 (a)); nothing is released by hand.
- Screens Incentives (`/hr/incentives`: for HR and the Executive one closed month of one company, with what waits for its confirmation, its totals beside the month before's, the staff or the partners by name with what each one's money waits for, and one statement, worked out against the target, with the orders that still wait by number and a commission a credit note settled first; everyone else is led to My work › Incentives, `/my-work/incentives`, their own results) and HR › Incentive rules (`/hr/incentive-rules`, `hr.incentive.manage`: one company's rules by role as sentences, the one in force, the one coming and the earlier versions; a rule is published from a month at `/hr/incentive-rules/new`, which reads it back in words and says what it does to the others, and is refused over a version its page did not read (`expectedVersion`, `incentive_rule_changed_meanwhile`); it is stopped from a month once asked, by the version the page read (`expectedVersion` too); a stop still to come is taken back by `hr.incentive.rule.resume`, which puts back exactly what stood before it, a rule that was still coming included, all of it or nothing, as new versions, and the page shows a rule put back once, since its first month, [vs-settings-people](../runs/phase7/vs-settings-people.md)). The reads `listIncentiveMonths`, `listIncentiveMonth`, `readIncentiveStatement` and `listIncentiveRules`, under the viewer's own rights, are ready for HR4 and RP1b. Journeys in `apps/web/e2e/incentives.spec.ts` and `settings-hr.spec.ts`.
- **A month for its page** ([vs-people](../runs/phase7/vs-people.md)), with `hr.incentive.manage`: `readIncentiveMonthSummary`, the month's totals with the month before's, how many people and partners it holds and what confirming it releases; `listIncentivePayees`, its people or its partners by name, found by part of a name, each with their statement's totals and what they wait for (the month's confirmation, so many orders still to be paid, so many a credit note settled), an order counted and never its customer or what is owed. `readOwnIncentiveLines` tells a person whether they have any line.
- **Follow-ups:** none of HR3's own; the client's answers to HR-3 and to questions 1 to 4 of the brief go to the client list.

## 9. Wave 4

### 9.1 HR4 The monthly export for the CA
- **The sheet:** per employee and month, the days present, leave, holidays, overtime, released incentives and approved reimbursements, each once (HR-04).
- **Access:** an `.xlsx` through the audited export path, with `hr.export`.
- **Storage:** a `salary_sheets` row keeps the file.

**Built (HR4):**
- Inputs only (question 9 (a)): per company and month already over in India (from the 2nd of the next month, once every HR2 day window of its last day has ended), each employee once, with the days from HR2's classifier (scheduled, present with late, late, half days, absent, paid and unpaid leave by the leave type, holidays, weekly days off, not yet decided), the time beyond the shift (on a working day the minutes beyond the shift's length, on a weekly day off or a holiday every minute worked, on a day of leave none) and the days worked on a day off (facts only: no overtime rule), the incentives released less withdrawn in the month (staff only) and the claims reimbursed by the runs the sheet takes. No pay, loss-of-pay, PF, ESI or TDS figure: those are the CA's.
- Tables `salary_sheets` (a version per company and month, never changed; a later version carries its reason; its file set once), `salary_sheet_lines` (the frozen rows, unique per person) and `salary_sheet_runs` (each reimbursement run on the first sheet that takes it, unique), all append-only, row security forced on both pools with `hr.export` for the company, written only by HR4's definers (DATABASE §6.8, §4.1). `app.salary_sheet_issue()` checks in SQL that the lines name exactly the month's people once each and that each line's money equals the ledgers'. The file purpose `salary_sheet` (no upload; read with `hr.export`; not even the file checks read one).
- Commands `hr.salary_sheet.issue` (held to the figures the check showed, by one word for all its rows, `seen.figures`), `hr.salary_sheet.file.record` and `hr.salary_sheet.download` (`hr.export`, people only, audited with the month, the version and counts, never an amount); reads `checkSalarySheetMonth` (its warnings name up to 50 of the people each count is of, from the same pass: a check-in, check-out or correction not decided on any day of the month, a day off or of leave too, leave asked for in it, no shift, and a payee whose sign-in is on no staff record, with the record in their name when there is one; the month's sums; and beside a person the other months their claims were paid with), `listSalarySheets`, `listSalarySheetVersions`, `readSalarySheet`, `readSalarySheetContent`, and `readSalarySheetStaff`, by which the page says who is on the staff of another company the viewer makes sheets for on the same day of the month. The `.xlsx` (`salarySheetWorkbook()`, with `exceljs`) is built from a version's frozen lines, stored under the version's key and recorded; "Make the file again" rebuilds a version's file from the same lines when storing failed.
- Screens Salary sheets (`/hr/salary-sheets`: a company's month due, with its state and how many things to look at first, then the months before it, 12 at a time) and the month (`/hr/salary-sheets/[month]`: what to look at first by name, each with its settling button for whoever may settle it; the month person by person with who changed since the current version; make the sheet or its next version with a reason; download each version through `/hr/salary-sheets/[month]/file`). Journeys in `apps/web/e2e/salary-sheet.spec.ts`. At 2,000 people with 248,000 check-ins, 20,000 incentive movements and 40,000 claims in 24 runs, `hr.salary_sheet.issue` took 2.8 s end to end (`tests/spike/salary-sheet-explain.ts`).
- **Follow-ups:** the overtime rule and the loss-of-pay rule when HR-1 gives them; a retention period for the sheets when FIN-2 gives the CA's periods (kept until then).

### 9.2 TC4 Self-update, Integration health and the outage test
- **Updates:** the connector checks `GET /connector/tally/release` daily, verifies the Ed25519 signature, swaps and keeps the last good version (question 2). CI builds and signs each connector release on a tag (a release workflow change: the owner's `checks-ok`, and the signing key as a GitHub secret, the owner's action).
- **Integration health:** the version, the last sync per company, the lag and the outbox depth.
- **The outage test:** a scripted 3-day outage against the fixture server and the local BOS. The connector catches up in order with nothing twice and nothing lost (the exit gate's second item, rehearsed now and run on the office PC in the final phase).

**Built (TC4):**
- **Releases on the BOS:** `tally_connector_releases` (append-only) written by `tally.release.publish`, an Executive in person (`admin.integrations.write`, audited), in a request for every active company (ADR 0016), pasting the four values from the GitHub release page: the version (newer than every one published, `tally_release_not_newer`), the address (exactly `tallyConnectorReleaseUrl(version)`, the release's asset on the repository's GitHub release), the SHA-256 and CI's signature. `GET /connector/tally/release` answers the highest version to a verified connector only, through `app.tally_release_latest()`; the heartbeat answers it as `latestVersion` with `updateAvailable`. The BOS does not verify the signature: the connector does.
- **The signature:** Ed25519 over `shakti-tally-connector-release`, the version and the executable's SHA-256 (`apps/tally-connector/src/release-signing.ts`), so a release cannot be offered under another version's number. The release keys are built into the connector (`src/release-key.ts`), empty until the owner makes the key; the private key exists only as the secret `TALLY_CONNECTOR_SIGNING_KEY`.
- **The self-update** (`src/updater.ts`, `src/download.ts`, `src/folder-guard.ts`, `src/service.ts`): once a day while the BOS answers; newer version, address, signature, a locked folder (no account but SYSTEM, the Administrators and the service may write the folder above `bin`, `bin` or the running executable, read from the ACL on Windows), then the download (200 MB, 15 minutes, redirects only to GitHub's release-asset hosts) and its SHA-256. The new file runs as a trial, once the folder is checked and the file hashed again, while the running version waits, and passes once the BOS answers its heartbeat within 10 minutes; only then are the files swapped (the swap recorded first), the running one kept as `.previous`, and the service ends with exit code 75 for WinSW to start the new one. No heartbeat answered within 10 minutes of the new version's start, or three starts without one, put the last good version back. A failure (`TALLY_UPDATE_PROBLEMS`) is reported with each heartbeat until a later release installs, stored in `tally_connector_update_reports`, and a release is tried at most three times, a folder another account may write not counted against it. The executable runs from `%ProgramData%\ShaktiTallyConnector\bin`, locked by the install (`apps/tally-connector/README.md`).
- **The release workflow** (`.github/workflows/tally-connector-release.yml`, a checks change): on a tag `tally-connector-v*` of a commit on `main`, three jobs. `build` (no secret, a read-only token) runs the tests and the single executable, checked to answer the tag's version; `sign`, in the GitHub environment `tally-connector-release` that alone holds the key and that the owner approves, installs nothing and signs with `packaging/sign-release.ts` (Node's own modules and the two key files only); `release` attaches the file, checked to be the one signed, with its SHA-256 and signature to the GitHub release. It stops with a plain sentence without the secret, on a tag not on `main` or an environment with no required reviewer, and refuses a key whose public half the connector does not hold. The owner sets up the environment and a tag ruleset (`apps/tally-connector/README.md`, Releases).
- **Integration health:** each Tally company's row shows the connector's version against the latest release (a version waiting to be installed), when its records last arrived, the lag, the records waiting in the outbox and the connector's last update that failed. Admin › Integrations › Tally lists the versions published and publishes a new one.
- **The outage rehearsal:** `apps/tally-connector/scripts/outage.ts` with `packages/domain/tests/spike/tally-outage-bos.ts` against the local BOS; the numbers are in `docs/04-architecture-appendix/tally.md` §6.
- **Decisions the design left open, taken by the builder:** no `minimumVersion` in the release answer; a trial before the swap rather than a swap watched afterwards; the executable moved to ProgramData so the service can replace it; Users read and run `bin` and get nothing on the folder holding the outbox; the update report a table of its own, written from the heartbeat command.

### 9.3 G5 Phase 5 exit pack
- **The isolation sweep:** every Phase 5 table, view, definer, route, export and event as every role, agent principal and connector principal. `procurement.rate.read` on purchase vouchers, `finance.cost.read` on costs and margins, and a connector reading nothing.
- **Runbooks:**
  - the connector silent;
  - a voucher deleted in Tally;
  - a snapshot over the limit;
  - a wrong link;
  - a key leaked;
  - the month-end valuation;
  - Tally restored from a backup, where AlterIDs go back.
- **Alerts in Sentry:** connector silence, the review queue over its age, reminders failing, and the outbox depth.
- **Measures** in a new record `finance.md` in `docs/04-architecture-appendix/`: batch ingest of 5,000 vouchers, the roll-up for 1,000 projects, and ageing at volume.
- **The final-phase checklist** of §11 in `exit-gate-actions.md`, and `currentPhase` moved by the exit gate.

**Built (G5):**
- The isolation sweep: an inventory of every Phase 5 table, view, definer, route, page, export, event, DTO, service command and file purpose with its rule (`packages/db/src/testing/phase5.ts`), a guard that fails on an object of the phase's stems left out, and three suites: tables, views and definers as every role, agent, `system:workers`, a voice session, a connector and `readonly_reporter` on both pools (`packages/db/tests/security/phase5-isolation.test.ts`); queries, DTOs, exports, audit values, events, notices and files (`packages/domain/tests/security/phase5-isolation.test.ts`); routes and pages (`apps/web/tests/phase5-isolation.test.ts`).
- Its findings, fixed under G5 comments: a connector's principal read HR1's `shifts`, `holidays` and `leave_types` and F4's `attendance_sites`, and got TC3's `app.tally_company_synced()` and `app.dealer_outstanding_from_tally()` answers; a voice session read its person's pay (the lead's decision: `voiceSessionPrincipal()` drops `hr.export`, `hr.incentive.read` and `hr.incentive.manage` too, SECURITY §3.4).
- TC2's routes count the per-connector cap only for calls whose signature verified, after the per-address cap, the unknown-id memory, the body's cap and the signature (API §3.5).
- The connector sends a daily snapshot over 4,000,000 bytes in parts under one id, each its own outbox row and key, sent in order, superseded whole by a newer one; one that would need more than 20 parts is held back and reported in the heartbeat (`snapshot_too_large`).
- Tally restored from a backup (question a (a)): Integration health says "Tally's records went back to an earlier copy" and `tally.connector.went_back` is raised once per stretch; an Executive's people-only `tally.company.read_again` (Admin › Tally connector › **Read again from start**, with a reason) sends the company's cursor back to 0 under a new `generation` on `tally_cursors`, `tally_vouchers`, `tally_purchase_vouchers` and `tally_ledgers`; TC2's writers replace a row of a later reading whatever its AlterID, `app.tally_vouchers_reread()` keeps an unchanged voucher's link and alters a changed one, and the next snapshot tombstones what the restore lost.
- The alerts (`apps/web/src/workers/phase5-alerts.ts`, from the hourly jobs check, with its own time limit and failure line): `tally.connector.backlog`, `tally.connector.went_back` and `finance.recon.queue_old` read through `app.tally_connector_alerts()` (widened) and the new `app.finance_alert_counts()`, `finance.reminders.failing` from the daily reminders; thresholds in `PHASE5_ALERT_THRESHOLDS`; the owner's Sentry rule in DEPLOY §1 step 8.
- The runbooks: INCIDENTS §34 to §40. The measures: [finance](../04-architecture-appendix/finance.md). The exit gate and the final-phase checklist: [exit-gate-actions §14 and §15](../13-client-packs/exit-gate-actions.md#14-phase-5-exit-gate).

## 10. Workshop defaults
- **`finance`:**
  - milestones 50 % on confirmation and 50 % before dispatch, named "Advance" and "Balance" (workshop data like the call outcomes: the names are stored on each order's milestones and printed on its proforma, and Settings › Payment terms shows them as the standard terms);
  - reminders on the due date, after 3 days and after 7 days;
  - ageing buckets 30, 60 and 90 days;
  - the snapshot limits of `DEFAULT_SNAPSHOT_LIMITS`;
  - silence after 30 minutes.
- **`hr`:**
  - the working day 09:30 to 18:00 with 30 minutes for lunch and 26 working days a month (HR-1's answer of 02-11-2026);
  - 10 minutes' grace;
  - half day under 4 hours;
  - leave types, balances and the holiday list empty until HR-2.
- **`expenses`:** no limits until HR-3.

## 11. Final-phase verification
| Slice | Live step | Needs |
|---|---|---|
| TC1, TC2 | The connector installed on the office PC, each Tally company mapped, the first sync | the Tally visit and data (client-actions 20), FIN-1 |
| TC3 | **One full month reconciled with Tally by Accounts for all four companies** (the exit gate) | a month of live data, Accounts |
| TC4 | The 3-day outage rehearsed on the office PC | the office PC |
| FN1, FN3 | Real proformas on each letterhead; one reminder with each company's UPI | letterheads, UPI IDs (SALE-2), approved templates |
| FN4 | The first month-end valuation set beside Tally | STOCK-1, the CA |
| HR1–HR4 | The staff list, shifts, leave, holidays and incentive rules entered; one month's export to the CA | HR-1 to HR-3 |

## 12. Questions for the client (final phase)
1. FIN-1: the Tally companies per entity, the version, and whether Buyer Order No. is filled.
2. FIN-2: the retention periods with the CA.
3. The payment terms per segment (advance, balance), and which payments must be in before dispatch.
4. SALE-2: each company's UPI ID and bank details.
5. HR-1 to HR-3: shifts, geofence, late and half-day rules, leave, holidays, incentive rules (who earns ₹1 a watt, and on what event) and the expense policy.
6. Who in Accounts works the review queue and signs off the month.

## 13. Tests per slice
Every slice gets the base of Phases 1 to 4 (§13 there). Beside it:

| Slice | Tests of its own |
|---|---|
| FN1 | Numbering with no gaps under concurrency; snapshots never recomputed; loan-gated milestones; the dispatch guard |
| TC1 | The outbox across a kill; signing; throttling; the fixture server's paging; the outage catch-up |
| TC2 | HMAC with two keys and skew; a resend applied once; the snapshot limit; purchase vouchers per role; a connector principal reading nothing |
| TC3 | Every match path and the queue; receipts across milestones; credit notes; tombstone reversal; dealer outstanding from Tally |
| FN3 | Reminders once per rule, inside the WhatsApp rules; ageing buckets |
| FN4 | Valuation against an entered figure; access by grant |
| HR1, HR2 | Shifts and lateness; regularisation only once approved; leave balances and approvers |
| FN5 | The approval chain, never one's own; over-limit flags; each claim once in the export |
| FN6 | The roll-up's property test against hand sums; margin by grant only |
| HR3 | Accrual and release on events; statements per person |
| HR4 | Each employee once; each claim and incentive once |
| TC4 | The signature refusal of a tampered release; rollback |
| G5 | The isolation sweep |

## 14. Gaps and conflicts in the governing documents
- **Connector tables:** DATABASE §6.7 names no table for the connector, its keys or its cursors. TC2 adds `tally_connectors`, `tally_cursors` and `tally_snapshots`.
- **Credit notes and the valuation check:** no table is planned for either. Credit notes are `tally_vouchers` of their type with their effects in `reconciliation_links`. FN4 adds `stock_valuation_checks`.
- **`payments.source`:** the planned `upi` value has no writer under question 4 (a).
- **The order journey:** the 02-11-2026 answers name an advance and a final payment, which question 6's default follows. The CA and Accounts confirm the terms.
- **Leave and the board:** Phase 4's `unavailability` gets approved leave from HR1.
