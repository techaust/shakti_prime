# G5 Phase 5 exit pack (Phase 5, wave 4)

| | |
|---|---|
| Branch | `feat/g5-phase5-exit` on GitHub, from `main` `31e56c06` (the brief only); the build starts once every other Phase 5 slice has merged, with `main` taken in by a merge commit first |
| Runs on | a seat (seats protocol v2.1) or the lead's session; the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the isolation sweep over every Phase 5 table, definer, route, export and event (costs, supplier rates, pay, the connector), a change to the connector routes' order of checks, and the connector's snapshot sent in parts |
| Usage | brief drafted 01-12-2026 14:50 UTC by a brief lane (Opus 5.5 at high); built from 05-12-2026 in the lead's cloud session (Opus 5.5 at high, start and early check) |
| State | briefed (the lead read it 01-12-2026: every point marked lead to confirm is confirmed) |
| Next step | the build lane opens once every Phase 5 slice has merged |

## Brief
**The lead, 01-12-2026, the questions before the build lane:** (a) as recommended: detection on Integration health with `tally.connector.went_back`, and the people-only recovery `tally.company.read_again` with a new reading generation; (b) and (c) as written, each a named default the owner may change in one place.

Build [phase5 §9.3](../../03-roadmap-appendix/phase5.md#93-g5-phase-5-exit-pack): the engineering items of the Phase 5 exit pack. ROADMAP §7's gate reads in two parts, as Phase 2's did ([exit-gate-actions §6](../../13-client-packs/exit-gate-actions.md#6-phase-2-exit-gate)):
- The engineering part is this slice's: the isolation sweep, the runbooks, the alerts with the owner's Sentry steps, the measures in `finance.md`, and the final-phase checklist.
- The month reconciled with Tally by Accounts for all four companies, and the outage test on the real Tally, are people's work and the final phase's (phase5 §11). They go into the checklist as rows; nothing here runs them.

Two of Phase 5's open follow-ups in STATUS are folded in (points 6 and 7). Follow [AGENTS §5](../../../AGENTS.md#5-domain-commands) and [AGENTS §6](../../../AGENTS.md#6-database-changes) for anything that adds a definer or a command.

**What this slice needs first, and waits for.** G5 sweeps the whole phase, so it is built last (DECISIONS, 01-12-2026: the exit packs are built once their phase's features have merged; the gates are closed later by the owner's decision). None of the slices below is on `main` yet. Do not start before all of them have merged. Then take `main` into this branch by a merge commit (never a rebase) and build on their code as merged. Where a merged slice named a thing differently from its brief, use the merged name and say so in the report.
- **TC3** (`feat/tc3-reconciliation`, prepped): `reconciliation_links`, `payments`, the view `unlinked_vouchers`, the review queue `/finance/reconciliation` with Link and Unlink, dealer outstanding from Tally, `finance.order.paid`.
- **TC4** (`feat/tc4-connector-updates`, prepped): `tally_connector_releases`, `tally_connector_update_reports`, the release route and command, the connector's updater, Integration health's version, lag and queue depth, and the outage rehearsal script with its record.
- **FN5** (`feat/fn5-expense-approval`, briefed, waits for F4): `job_cost_entries`, `expense_reimbursements`, the approval chain, the reimbursement export.
- **HR2** (`feat/hr2-attendance-review`, briefed, waits for F4): `hr.attendance.read`, `regularisations`, `attendance_event_reviews`, the roster definers.
- **FN6** (`feat/fn6-job-costing`, briefed, waits for FN5, J6, TC3 and D2): `job_budgets`, the trigger writers of `job_cost_entries`, the job-cost queries, the spike `job-costs-explain.ts`.
- **HR3** (`feat/hr3-incentives`, briefed, waits for TC3): `incentive_rules`, `incentive_rule_slabs`, `incentive_accruals` and the close's key, `hr.incentive.read`, the platform-only `hr.incentives.process`.
- **HR4** (`feat/hr4-ca-export`, briefed, waits for HR2, HR3 and FN5): `salary_sheets`, `salary_sheet_lines`, `salary_sheet_runs`, the file purpose `salary_sheet`.
- Through them, **F4** (`expense_claims`, `attendance_events`; Phase 4), **J6** (`project_cost_lines`) and **D2** (the dispatch's `issue` movements) are needed too.
- On `main` already: TC1 (#303), FN1 (#309), HR1 (#310), TC2 (#314), FN3 (#335) and FN4 (#337); G2's alerts pattern (`apps/web/src/workers/phase2-alerts.ts`, `app.alert_counts()`, DEPLOY §1 step 8), TC2's connector alerts (`apps/web/src/workers/tally-alerts.ts`), G2's measuring harness (`apps/web/tests/measures/`).

Points the design leaves open, settled here:

1. **The sweep's inventory, with a completeness guard.**
   - One list of every Phase 5 object, in `packages/db/src/testing/phase5.ts`, exported for the three suites of points 2 to 4:
     - each table and view;
     - each `app.` function a Phase 5 migration created or redefined;
     - each route under `/api/v1` and each page under `(bos)` the phase added;
     - each export command;
     - each event in the catalogue;
     - each file purpose.
   - Each entry names the rule it is held to: who reads it, on which pool, and which grant gates it (`finance.read`, `finance.cost.read`, `procurement.rate.read`, `hr.*`, `admin.integrations.write`, a platform-only key, or the connector's `tally.connector.sync`).
   - **The guard:** a test reads `pg_class` and `pg_proc` for every table, view and `app.` function whose name contains one of the phase's stems, and fails on any not in the list. The stems are `tally_`, `proforma`, `payment_`, `payments`, `reconciliation_`, `unlinked_vouchers`, `stock_valuation_`, `job_cost`, `job_budget`, `expense_`, `employee`, `shift`, `holiday`, `leave_`, `attendance_`, `regularisation`, `incentive_`, `salary_sheet`, `recon_`, `finance_` and `hr_`. A second test fails on a Phase 5 event or file purpose in the catalogue that is not in the list. So a later slice that adds a Phase 5 object without a rule fails here (lead to confirm).
   - F4's tables (Phase 4) are in the list only for the policies Phase 5 added to them (FN5's approvers, HR2's team readers). G4 sweeps the rest.

2. **Tables and views, per role, company and pool** (`packages/db/tests/security/phase5-isolation.test.ts`).
   - **Every staff role in each of two companies, on `app_user` and on `app_reader`:**
     - each table and view answers exactly the rows its rule gives;
     - another company's rows never;
     - a null company setting nothing (fail closed).

     Reuse the role × company fixture and `NARROWER`. Where a slice's own test already proves a table, the sweep still reads it, so the phase is proved in one place.
   - **Costs:** `job_cost_entries`, `job_budgets`, `stock_valuation_checks` and every cost column a Phase 5 view or definer returns are read only with `finance.cost.read`. The General Manager and the Inventory Manager read none of them.
   - **Supplier rates:**
     - `tally_purchase_vouchers` and the purchase rows of `unlinked_vouchers` are read only with `procurement.rate.read` as well as `finance.read`;
     - the GM sees neither;
     - the Inventory Manager sees rates but no margins (BLUEPRINT §17).
   - **Pay:**
     - `incentive_accruals` and the rule tables: the payee, HR and the Executive only;
     - `salary_sheet*`: `hr.export` only;
     - a regularisation or an attendance review: as HR2's rule gives it.
   - **Agents, `system:workers`, the voice session:** every agent principal, `system:workers`, a voice session and `readonly_reporter` read no row of a cost, rate or pay table on either pool. A platform-only definer answers `system:workers` only what its key allows (ADR 0020).
   - **The connector reads nothing:**
     - a connector principal (`system:tally_connector`) is refused every Phase 5 table and view on both pools, including the `tally_*` mirror it feeds;
     - it executes only the definers its routes call, and each of those checks the live connector and its mapping again.
   - **No request role writes** an append-only or definer-written table: `payments`, `reconciliation_links`, `payment_reminders`, `tally_voucher_tombstones`, `job_cost_entries`, `job_budgets`, `incentive_accruals`, `salary_sheet*`, `expense_reimbursements`, `stock_valuation_checks` beyond its own insert rule.

3. **Definers** (the same file).
   - Every Phase 5 `app.` function in the list is `security definer` with `search_path = ''`, and is revoked from `public` and `readonly_reporter`.
   - Each is called as every staff role, every agent principal, `system:workers` and a connector principal. It answers only those its rule names, and refuses the rest (`42501` or its own refusal).
   - A function that redefines one of another phase's (`app.platform_only_permissions()`, `app.file_purpose_grant()`, `app.dealer_credit_position()`, `app.target_actuals()`) is checked against `main`'s latest text: every key, purpose and branch of the earlier phases is still there. This catches the merges that dropped a line (slice-integration §10).

4. **Routes, pages, exports, events, audit values, notifications and files** (`packages/domain/tests/security/phase5-isolation.test.ts` and `apps/web/tests/phase5-isolation.test.ts`).
   - **Queries:** every Phase 5 query (the `queries/finance`, `queries/hr` and `queries/tally` files the phase added) is called as the GM, the Inventory Manager, the Project Manager, a tele-caller, every agent principal, `system:workers`, a voice session and another company's Accounts.
     - Each is refused, or answers with no cost, rate or pay field, as its rule says.
     - The DTOs are checked by key against a list of the phase's cost, rate and pay field names, so a new field in a DTO fails the sweep until it is listed.
   - **Exports:** `finance.ageing.export`, `finance.expense.reimbursement.export`, HR4's sheet and any export FN6 added are each refused:
     - without their grants;
     - in another company;
     - to every agent (people only).

     Each audit row holds no amount, rate, cost or phone.
   - **Events:**
     - no Phase 5 event's payload carries a cost, a margin, a supplier rate, a salary input or an incentive amount;
     - a payment's amount (`finance.read` data) is allowed only where the catalogue's schema already holds it, and the sweep lists those few by name.
   - **Notifications:** no notification a Phase 5 worker writes holds a cost, rate or pay figure.
   - **Routes:**
     - `/api/v1/connector/tally/*` answers 401 without a valid signature and reads nothing before it verifies;
     - `/api/v1/pay/qr/<token>` answers only a valid signed token and returns the picture only;
     - each worker route the phase added refuses a call without QStash's signature.
   - **Pages:** each Phase 5 page's guard (`screenAccess()`) is read from its module and checked against the list, so a role without the grant gets not-found.
   - **Files:** `proforma_pdf` and `salary_sheet` open only for their readers, and no request role uploads a `salary_sheet`.
   - **Agents:** every Phase 5 command key is in the agent refusal sweep (`agent-refusals.test.ts`); the test fails on a key that is not.

5. **What the sweep finds.**
   - A hole the sweep finds is a finding: write it in the report with its test.
     - Fix it here when the fix closes a policy, a column grant or a definer's check (fail closed), from that object's latest text on `main` and under a comment naming G5.
     - When the fix would change who holds a grant, or what a role sees by design, stop and push `report: g5-phase5-exit blocked` with the finding. That is the lead's or the owner's decision.
   - Do not weaken any existing assertion to make the sweep pass.

6. **TC2's cap counted before the signature check** (STATUS follow-up, from SR1).
   - Today `verified()` in `apps/web/src/integrations/tally/routes.ts` counts the per-connector cap before the signature is checked. Anyone who knows a connector's id can spend that connector's 240 calls a minute and lock the office PC out.
   - **The new order:**
     1. the headers and the timestamp;
     2. the per-address cap (before the body is read or the database asked, as now);
     3. the unknown-id memory;
     4. the body within its cap;
     5. the signature;
     6. only then the per-connector cap, counted for verified calls only.
   - Refused signatures are counted per address under the existing address cap, which stays the flood limit (lead to confirm).
   - **Tests** (`apps/web/tests/tally-connector.test.ts`):
     - 300 forged calls naming a real connector's id from one address get 429 from the address cap;
     - the real connector, from another address, still passes;
     - 241 verified calls in a minute get 429 with `Retry-After`;
     - the order of checks of API §3.5 is unchanged otherwise.
   - Update API §3.5's order of checks and SECURITY §3.3's connector paragraph in single lines.
   - SR1 part two changes `answer()` in the same file: take its text.

7. **The connector sends a snapshot in parts** (STATUS follow-up "TC4: the connector sends snapshots in parts"). TC4's branch still sends the whole snapshot in one body. TC2 already accepts parts (`ConnectorSnapshotRequest.part`, `SNAPSHOT_MAX_PARTS` 20, `TALLY_SNAPSHOT_MAX_BYTES` 4.5 MB, `app.tally_snapshot_part()`).
   - In `apps/tally-connector/src/sync.ts`, split a snapshot whose JSON body would pass 4,000,000 bytes into parts, each under that bound, under one `snapshotId`, numbered `part` of `parts`. Every part carries the same `asOf` and `fromDate`. Put the ledger balances where `app.tally_snapshot_part()` reads them, and say which part in the report.
   - Each part is its own outbox row with its own `Idempotency-Key`, sent in order. A newer snapshot of the company supersedes every unsent part of the older one, as a whole snapshot is superseded today.
   - A snapshot that would need more than 20 parts is not sent. It is logged by count, and reported in the heartbeat's `problem` for the company, so Integration health shows it (lead to confirm the problem code's wording in `en.json`).
   - **Tests** against the fixture Tally server and the stub BOS:
     - 200,000 GUIDs go in parts, each under the bound, and the BOS compares once;
     - a kill between parts resends only the parts not answered;
     - a lost answer on a part is applied once;
     - a newer snapshot supersedes the older one's unsent parts;
     - a snapshot over 20 parts is held back with its problem.
   - TC1 and TC4 own `apps/tally-connector`; both have merged by the time G5 builds, so G5 edits it from TC4's latest text. Do not touch the updater or the release workflow.

8. **Alerts, with the owner's Sentry steps.** Phase 5's alerts are added to `ALERT_NAMES` under a G5 comment, run from the hourly jobs check as `runPhase2Alerts` is, in a new `apps/web/src/workers/phase5-alerts.ts` with its own time limit and failure line. The thresholds are named defaults in one block, `PHASE5_ALERT_THRESHOLDS`, each for the owner to confirm.
   - **Connector silence:** `tally.connector.silent` exists (TC2) and stays as it is. G5 adds only its Sentry steps.
   - **The outbox depth:** `tally.connector.backlog` fires when a connector's `queueDepth` (the heartbeat's, which Integration health shows) is at or above 100 rows, about 50,000 vouchers waiting (lead to confirm). It is told once per stretch, as TC2's `rows_held` is, and carries the connector id, the company code and the depth. `tally.connector.rows_held` (TC2) stays.
   - **The review queue over its age:** `finance.recon.queue_old` fires when a company's oldest voucher waiting in TC3's review queue (unlinked, or tombstoned and not yet resolved) has waited 3 days or more (lead to confirm). It is told once a day per company, and carries the company code, the count waiting and the oldest's days.
   - **Reminders failing:** `finance.reminders.failing` fires from FN3's daily run (`runPaymentReminders()`) when the run's failed reminders for a company are 1 or more. It is told once per run per company, and carries the company code and the count (lead to confirm: the run's own failures, not reminders the WhatsApp rules held back, which FN3 retries by design). The whole run failing is already `job.failing`.
   - **How the counts are read:** the queue's age and count go through a new narrow definer, `app.finance_alert_counts()`, which only `platform.jobs.check` may call and which returns counts and company codes only, as `app.alert_counts()` does. Do not redefine `app.alert_counts()`. Add the definer's line to SECURITY §3.3's `platform.jobs.check` row. The depth comes from TC2 and TC4's existing connector read (`readTallyConnectorAlerts`, widened under a G5 comment if it lacks the depth).
   - **Nothing personal in an alert:** an alert carries counts, ids, company codes and connector ids only, never a party's name, a GSTIN, a phone or an amount. A test passes each alert through `sentry-scrub.ts`.
   - **Integration health:** where it already shows the figure an alert reads (the depth, the queue waiting), it reads the same source. No new screen.
   - **The owner's steps:** DEPLOY §1 step 8 gains a fourth rule, `Phase 5 alerts (<environment>)`, field by field as the Phase 2 rule is written. Its filters are `tally.connector.silent`, `tally.connector.rows_held`, `tally.connector.backlog`, `finance.recon.queue_old` and `finance.reminders.failing` (and `tally.connector.went_back` if question a is (a)). Then list each alert with its threshold and what it carries. The rule is made by the owner in Sentry; the slice changes no hosted setting. List the steps under "For the owner" in the report.

9. **Runbooks** (BLUEPRINT §12's "Tally connector offline" and phase5 §9.3's list). Write INCIDENTS sections numbered after the last (18 on `main` today; if G3 or G4 merged first, after theirs) for:
   - the connector silent;
   - a voucher deleted in Tally;
   - a snapshot over the limit;
   - a wrong link;
   - a key leaked;
   - the month-end valuation;
   - Tally restored from a backup, where AlterIDs go back.

   Each section, in the form of §13 to §18:
   - how it shows (the alert by its name, the screen's message, Integration health);
   - who acts (Accounts, the Executive, the office PC's IT person, the developer);
   - the numbered steps, each naming a real screen, command or setting: Admin › Integrations › Tally (rotate, retire, revoke, the release), Tally checks (`/tally-checks`, a held snapshot confirmed), the review queue (`/finance/reconciliation`, Link and Unlink), Finance › Month-end stock check (`/finance/stock-valuation`, record and correct), and the connector's README for the office PC;
   - what staff and customers see meanwhile (dealer outstanding as of the last sync, payments not yet shown, reminders that may chase a payment already made in Tally);
   - how to recover, and how to check that it recovered.

   "A key leaked" points to §5 for the steps every secret shares. Where a fallback the design promises does not exist in the code, say plainly what staff do instead, and list it in the report. Update INCIDENTS' contents line. Edit by hand in targeted lines.

10. **Measures** in a new record, `finance.md` in `docs/04-architecture-appendix/`, with its row in the appendix readme's table. Each figure comes from a run on this branch's commit and says where it ran (the VM's processors and memory) and its target, met or missed. A run against dev or staging is the owner's go-ahead, not part of this slice. No new `package.json` script (a checks change): run each with `pnpm --filter <workspace> exec tsx <file>` and give the command in the record.
    - **Batch ingest of 5,000 vouchers:** 10 signed batches of 500 through `POST /api/v1/connector/tally/batches` on `next start`, with G2's server harness (`apps/web/tests/measures/server.ts`), as a new `apps/web/tests/measures/tally-ingest.ts`. Then TC3's matcher until nothing waits. Record each batch's answer time (p50, p95, longest), the whole, and the matcher's total.
      - Target: each batch answers well inside the connector's `bosTimeoutMs` (30 s), and the 5,000 are applied and matched within a minute on the VM (lead to confirm).
      - Every voucher is stored once and the cursor ends at the last batch's maximum.
    - **The roll-up for 1,000 projects:** run FN6's spike (`packages/domain/tests/spike/job-costs-explain.ts`, 4 companies of 1,000 jobs) and record its plans and times. Do not write a second spike. Add the pure `rollupJobCosts()` over 1,000 generated jobs, timed. Target: NFR-01's 300 ms p95 for the job list and each summary view, under row security as `app_user` and `app_reader`.
    - **Ageing at volume:** `readAgeing` as Accounts and as the Executive, with `EXPLAIN (ANALYZE)` under row security on both pools, in a new `packages/domain/tests/spike/finance-explain.ts`. The volume is a year's orders at the group's scale: 30,000 orders with two milestones each in one company, a quarter of them due or part paid, on 10,000 customers and dealers (lead to confirm). Target: NFR-01's 300 ms. The same spike prints the plan of the review queue's list (`/finance/reconciliation`) at 5,000 waiting vouchers, since the queue's alert reads it.
    - A missed target is stated as missed, with the plan's step that missed it. An index the plans show is needed goes into G5's migration, never into another slice's.

11. **The exit gate in `exit-gate-actions.md`** (phase5 §9.3's last bullet). Add two sections after the last phase's, as §6 and §7 are for Phase 2:
    - **"Phase 5 exit gate":** ROADMAP §7's two items, each split into its engineering part and its final-phase part, with state and evidence.
      - The month reconciled: TC3's tests and journeys are the engineering part; one full month by Accounts for all four companies is the final phase's.
      - The outage: TC4's rehearsal and its record are the engineering part; the run on the office PC is the final phase's.
      - Then this slice's sweep, alerts, runbooks and measures, each with its evidence.
    - **"Phase 5 final-phase checklist":** phase5 §11's table, one row per slice, with:
      - the live step;
      - what it needs;
      - who acts;
      - where the result is recorded.

      Name the client's questions of phase5 §12 where a row waits on one. FN6's GST ledger names (FIN-1) and HR3's four questions go in their rows.
    - **Section numbers:** G3 and G4 may add their own phases' sections before or after G5. Whichever merges second renumbers, and the link check passes.
    - **`currentPhase`:** do not change it in `.claude/tooling.json`. It is 3 today, and the owner closes each gate by decision (DECISIONS, 01-12-2026). Write in the section that the exit gate moves it, as §6 does (lead to confirm).

12. **Documents.**
    - phase5 §9.3's "Built (G5)" note.
    - PRD's test rows for FIN-02 to FIN-07 and HR-01 to HR-04 name the sweep's files.
    - TESTING, if it lists the security suites by file.
    - SECURITY §3.3 for point 6 and the alert definer.
    - API §3.5 for point 6.
    - DEPLOY §1 step 8 for point 8.
    - DATABASE §4.1 for any definer G5 adds.
    - `pnpm db:docs` if the schema changes.
    - `tools/integration/check-doc-links.py` passes.

**Questions the lead settles before the build lane** (any may be the owner's):
- **a. Tally restored from a backup, where AlterIDs go back.** The runbook of point 9 needs a recovery the code lacks today.
  - The BOS's cursor only moves forward, a batch whose maximum is below the cursor is refused, and a stored voucher keeps its version while a later read's AlterID is lower (`tally_vouchers` upserts `where alter_id < excluded.alter_id`).
  - After a restore, vouchers entered in Tally again get AlterIDs at or below the cursor and are never read, until Tally's AlterIDs pass the old cursor. Receipts would be missing from milestones and dealer outstanding with no alert.
  - **(a) Recommended:** G5 adds two things.
    - **Detection:** a company whose heartbeat `tallyLastAlterId` is below the BOS's cursor shows on Integration health as "Tally's records went back to an earlier copy", and raises `tally.connector.went_back` once per stretch.
    - **Recovery:** a people-only command `tally.company.read_again` (Executive, `admin.integrations.write` at `all`, audited with the connector, the Tally company and a reason; a button on Admin › Integrations › Tally with a confirmation). It sets the company's cursor to 0 and starts a new reading, a `generation` on `tally_cursors` and on the stored rows.
      - A voucher or ledger sent in the new generation replaces the stored one, whatever its AlterID. A changed voucher is an alteration that TC3 undoes and matches again.
      - The next snapshot, compared once the reading has caught up with Tally's last AlterID, tombstones what the restore lost, within the snapshot limits that Accounts confirms.
      - The connector already reads again from the BOS's cursor on `cursor_mismatch` (TC1's path for "a person reset it").
      - This redefines TC2's upsert definers from their latest text, under G5 comments, with tests: a re-read after a restore replaces versions with lower AlterIDs; an unchanged voucher is not reversed; a lost voucher is tombstoned; the command is refused to everyone but the Executive and to every agent. It adds a button and a journey, so `pnpm build`, `js-budget` (a checks file if a budget moves) and the Linux baselines.
  - **(b)** Detection and runbook only. The runbook tells Accounts to check, voucher by voucher, what the restore lost, and the recovery waits for a later slice. Vouchers entered after the restore stay unread until the AlterIDs pass the old cursor.
- **b. The new alerts' thresholds** (point 8): a connector outbox of 100 rows, a review queue's oldest at 3 days, and any failed reminder in a run. Or other numbers. Each is a named default the owner may change in one place.
- **c. The measures' volumes and targets** (point 10): 5,000 vouchers applied and matched within a minute with each batch well inside 30 seconds; ageing at 30,000 orders in one company; NFR-01's 300 ms for the reads.

**Early check (Tier A):** once the inventory and its guard, the sweep's three files, the cap's new order, the snapshot parts, the alert checks with their definer, and (if question a is (a)) the generation, the rewind command and its detection are committed with their tests, write a short report and push `report: g5-phase5-exit early check`, then stop. The tests to commit first:
- **The completeness guard:** it fails on a table, view, definer, event or file purpose of the phase's stems that is not in the inventory (shown by a test that adds one in a transaction and rolls it back).
- **Costs and rates:** `finance.cost.read` and `procurement.rate.read` hold on every Phase 5 table, view, definer, DTO, export, event and audit value, as every role, agent principal, `system:workers`, a voice session and `readonly_reporter`, on both pools.
- **Pay:** incentive, salary-sheet and attendance rows reach only their rule's readers, on both pools.
- **The connector reads nothing:** a connector principal is refused every Phase 5 table and view on both pools, and every definer but its routes' own.
- **The cap:** forged calls naming a real connector's id cannot use up its cap; verified calls over the cap get 429.
- **The parts:** a large snapshot goes in parts, each under the bound, is compared once, and survives a kill between parts.
- **The alerts:** each fires at its threshold and above, stays silent below, is told once per its period, and carries no personal data; `app.finance_alert_counts()` answers only `platform.jobs.check`.

Files owned:
- `packages/db/src/testing/phase5.ts`; `packages/db/tests/security/phase5-isolation.test.ts`, `packages/domain/tests/security/phase5-isolation.test.ts`, `apps/web/tests/phase5-isolation.test.ts`.
- Any fix the sweep requires under point 5, each under a G5 comment, in G5's own migration.
- `apps/web/src/workers/phase5-alerts.ts` and its test; G5's block in `ALERT_NAMES`; one call line in `jobs-check.ts`; one report line in `payment-reminders.ts`; `app.finance_alert_counts()` and its migration.
- In `apps/web/src/integrations/tally/routes.ts`, `verified()` and `capped()` only; their tests in `apps/web/tests/tally-connector.test.ts`.
- The snapshot's splitting in `apps/tally-connector/src/sync.ts` (and `outbox.ts` or `client.ts` where needed) with its tests.
- If question a is (a): the `generation` columns, `tally.company.read_again`, the redefined upsert definers and the detection, with their tests, the button and its journey.
- The new record `finance.md` in `docs/04-architecture-appendix/` and its readme row; `packages/domain/tests/spike/finance-explain.ts`; `apps/web/tests/measures/tally-ingest.ts`.
- The new sections of INCIDENTS and exit-gate-actions; the Phase 5 rule in DEPLOY §1 step 8; the lines of point 12.

Do not touch:
- Any Phase 5 slice's tables, policies, definers, commands or screens beyond a point 5 fix or question a's redefinitions, each from `main`'s latest text.
- `app.platform_only_permissions()` (G5 adds no platform-only key) and `app.alert_counts()`.
- TC4's updater, the release workflow and `.github/` (no checks change).
- `.claude/tooling.json`.
- G3's and G4's sections of INCIDENTS and exit-gate-actions.
- STATUS, CHANGELOG and DECISIONS (the lead's).

Review checklist:
- The inventory holds every Phase 5 object, and its guard fails on one left out.
- No cost or supplier rate reaches anyone without `finance.cost.read` or `procurement.rate.read` on any path: tables, views, definers, DTOs, exports, events, audit values, notifications, agents, `system:workers`, a voice session, `readonly_reporter`, both pools.
- Pay figures reach only their payee, HR, the Executive or `hr.export`, as each rule says.
- A connector principal reads nothing and runs only its routes' definers.
- Redefined shared functions keep every earlier phase's line.
- A forged call cannot use up a real connector's cap; floods are still capped per address before the body is read or the database asked.
- A snapshot in parts is applied once, survives a kill and is superseded whole.
- Each alert fires at its threshold, stays silent below, is told once per period, carries no personal data, and reads its counts without a person's grant.
- Every runbook step names a screen, command or setting that exists on `main`.
- Each measure comes from a run on this commit, with where it ran, its target, and a missed one stated as missed.
- `currentPhase` unchanged; no hosted setting changed.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 5 design](../../03-roadmap-appendix/phase5.md) (§1, §2, §3, §4, §5, §10, §11, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push of 01-12 to 07-12-2026 (seats protocol v2.1, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched (`@shakti/tally-connector` among them for point 7);
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries, and always for the sweep;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier);
  - `python3 tools/integration/check-doc-links.py`;
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys (if question a adds one) and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: g5-phase5-exit <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool, a sweep finding that changes who holds a grant), push `report: g5-phase5-exit blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last at the time you take `main` in (0304 on 01-12-2026, before the queue's). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test or a measure; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the queue of 01-12-2026, [STATUS](../../10-status.md#in-progress)):**
- `f4-attendance-expenses`, `j6-qc-costs` and `d2-dispatch`: **needed first** (through FN5, HR2 and FN6). F4's tables carry the policies FN5 and HR2 add; J6's `project_cost_lines` and D2's issues feed FN6's writers.
- `tc3-reconciliation` and `tc4-connector-updates`: **needed first.** They own the review queue, payments and links (TC3), and the releases, the updater, Integration health's depth and the outage rehearsal (TC4).
- `j9-visit-booking`, `hp1-help`, `au1-autonomy` (the agent refusal sweep and autonomy: G5 reads the sweep, never edits its rules), `dp1-privacy-rights`, `j4-subsidy` and `j7-whatsapp-documents`: no shared object with G5 beyond the registration points below. AU1 and DP1 redefine `app.platform_only_permissions()`, so point 3 checks its latest text.
- `sr1-hardening` (SR1 part two): changes `answer()` in `apps/web/src/integrations/tally/routes.ts` (point 6).
- `chore/chromium-158`: no shared file.

**Waiting beside you (briefed 01-12-2026, each built before G5):** `fn5-expense-approval`, `hr2-attendance-review`, `fn6-job-costing`, `hr3-incentives` and `hr4-ca-export`: **all needed first.** G3 and G4 (the Phase 3 and 4 exit packs, not yet briefed) add their own sections to INCIDENTS and exit-gate-actions. Whichever merges second renumbers.

Whichever of you merges second renumbers its migrations and keeps the other's lines in every function, check and list both redefine.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `ALERT_NAMES`, `nav.ts`, `turbo.json`, `.env.example`, the WhatsApp milestone values and the import kinds.

## Report

### 05-12-2026, the lead's cloud session: early check (points 1 to 3)
Opus 5.5 at high. `main` (6859376fa, HR4 #389) was taken in by a merge commit (b00cb87c4) before the build; the slot database is `127.0.0.1:54375`. Skills loaded: none of the listed ones applies to points 1 to 3 (no command, no table; `add-table` and `add-command` are for point 8 and question a). As the lead asked, this stage is points 1 to 3 only; points 4 and 6 to 12, and question a's generation and command, follow on "continue".

**Built**
- `packages/db/src/testing/sweep.ts` and its export block in `testing/index.ts`: byte for byte G4's and G3's (`feat/g4-phase4-exit`, `feat/g3-phase3-exit`), so whichever merges first, the others merge cleanly.
- `packages/db/src/testing/phase5.ts` (exported under a `// G5:` comment in `testing/index.ts`): the inventory.
  - `PHASE5_STEMS` (the brief's 21) and `PHASE5_STEM_PATTERN`.
  - `PHASE5_TABLES`: 39 tables (35 of Phase 5, and F4's `attendance_sites`, `attendance_events`, `expense_claims`, `expense_lines` for Phase 5's policies), each with its slice, its read rule (the role × company matrix's rules, in one typed `SweepRule` with a pure `ruleHolds()`), the grant that gates it in words, `restricted` (`cost`: `job_cost_entries`, `job_budgets`, `stock_valuation_checks`; `rate`: `tally_purchase_vouchers`; `pay`: the incentive rules, slabs and accruals, and the three `salary_sheet*` tables), `appendOnly` (the brief's list) and `app_user`'s write privileges.
  - `PHASE5_VIEWS`: `unlinked_vouchers`, a sale's row with `finance.read`, a purchase's (`restricted`) with `procurement.rate.read` as well.
  - `PHASE5_FUNCTIONS`: 138 `app.` functions (121 of the stems, and 17 others Phase 5 migrations made or redefined), by signature: 94 definers a request role may execute, each with its callers' rule (or `open` with its reason) and the pools it is executable on; 10 internal definers no request role executes; 16 trigger functions; 18 security-invoker helpers.
  - `PHASE5_SHARED_FRAGMENTS` (the earlier phases' lines of `app.dealer_credit_position()` and `app.target_actuals()`), `PHASE5_RECORDS` (the matrix fixture's records in company 1 the definers' arguments name), `PHASE5_EVENTS` (11), `PHASE5_FILE_PURPOSES` (4: `proforma_pdf`, `salary_sheet`, and F4's `attendance_selfie` and `expense_receipt`, which the stems catch), `PHASE5_PENDING_FINDINGS` (below).
- `packages/db/tests/security/phase5-isolation.test.ts` (27 test definitions, 122 cases):
  - **Guards.** Every table, view and `app.` function of the stems in `pg_class` and `pg_proc` is listed, and every listed one exists; a second test creates `g5_probe_payment_plans` and `app.g5_probe_tally_echo()` in a migrator transaction, runs the same guard (it names both) and rolls back. Every `app.` function a Phase 5 migration file creates or redefines is listed, whatever its name. Every catalogue event of Finance, HR or Tally or of the stems, and every file purpose of the stems, is listed, and a catalogue with one more of each fails. Every listed table forces row security; the view is `security_invoker`.
  - **Tables and the view, per pool** (`describe.each(SWEEP_POOLS)`): nothing with no settings; then as every staff role acting as the fixture's owner in their team in company 1 and in company 2, every agent and `system:workers` (as the owner too, so a leak through an `own` grant shows), voice sessions of the Executive, the GM, Accounts, the HR Admin and a Project Manager (built as `voiceSessionPrincipal()` builds them, without the cost grants), and the fixture's connector as itself: each table answers exactly the fixture rows its rule gives, nothing of another company, nothing at all without its read rule; no cost, rate or pay row reaches an agent, the platform, a voice session or the connector; the connector reads no row of any table or the view. The view holds two waiting vouchers per company the test adds (a sale and a purchase) and removes.
  - **The design's lines:** the GM reads no cost, rate or purchase row; the Inventory Manager no cost; the incentive rules only the Executive and HR, the salary sheets only the Executive, Accounts and HR, another person's accrual only the Executive and HR.
  - **`readonly_reporter`:** the migrator may not take the role on this image (`set role` is refused), so the catalogue is read: where it may select at all (FN1's, FN3's and TC3's seven tables), row security is forced and no policy is for it or for `public`, so it reads no row.
  - **Writes:** `app_user`'s insert, update (any column), delete and truncate on every table equal the inventory's; `app_reader`, `readonly_reporter`, `auth_service`, `outbox_publisher` and `webhook_receiver` hold none; the twelve append-only or definer-written tables have no update or delete; a stock valuation check is refused (`42501`) to the GM, the Inventory Manager and an agent.
  - **Functions:** each has `search_path=''`; each is the kind listed (definer, internal, trigger, helper), closed to `public`, `readonly_reporter` and the other login roles, executable on exactly the pools listed; the trigger functions `public` may execute are the five the lead named, each returning `trigger`.
  - **Definers, called** (arguments by parameter name naming company 1's fixture records; every call in a transaction always undone): refused or nothing with no settings; refused or nothing to every principal of the sweep its rule does not name; refused or nothing to Accounts, the Executive and the connector acting only in company 2 (three definers answering only of the caller's own records are skipped with their reason); the connector's route definers are the fifteen its code calls, each refusing an unknown connector, and every other definer refuses or answers it nothing; each definer reaches past its guard (no `42501`) for a principal its rule names (one skipped with its reason: `app.expense_claim_cost_entries()` costs only an approved claim, the fixture's is submitted); no definer answers a cost, rate or margin key to anyone without `finance.cost.read`.
  - **Shared redefinitions:** `app.platform_only_permissions()` holds every key it ever held in any migration, and equals the contracts' list; `app.file_purpose_grant()` names every purpose it ever named, and each Phase 5 redefinition (FN1, HR4) kept every branch of the definition it replaced; `app.dealer_credit_position()` keeps S2's guard and the outstanding entered by hand; `app.target_actuals()` keeps T1's guard, and its four figures are in `app.target_actuals_figures()` and `app.target_counted_orders()`.
- `packages/db/migrations/0420_g5_phase5_exit.sql` (custom, numbered 0420 as the lead asked; journal idx 397): finding 1's fix. With it, `role-entity-matrix.test.ts` reads the four set-up tables with a new rule kind, `notConnector` (anyone acting in the company but a Tally connector), under G5 comments: its connector cases expected the rows the fix closes. The matrix's expectation is stricter, not weaker. `docs/05-database.md` §4.1's two rows, and `docs/data/` regenerated (`pnpm db:docs`).

**Findings** (point 5)
1. **Fixed: a Tally connector's principal read four tables and got two definers' answers.** HR1's `shifts`, `holidays` and `leave_types` and F4's `attendance_sites` are read by any principal acting in the company, the connector's included; TC3's `app.tally_company_synced()` and `app.dealer_outstanding_from_tally()` answered it a yes or no. The design says the connector reads no table and executes only its routes' definers (phase5 §4). The fix (G5's migration, each from `main`'s latest text under a G5 comment) adds `app.role <> 'system:tally_connector'` to the four read policies and to the two definers; no person's, agent's or the platform's reads change. Tests: the connector's table case on both pools and the connector's definer case.
2. **Waits for the lead's decision: a voice session reads its person's pay.** `voiceSessionPrincipal()` drops only the two cost grants, and HR3's and HR4's table policies do not ask for a person, so a voice session of the Executive or the HR Admin reads the incentive rules, slabs and everyone's accruals and the salary sheets, of Accounts the salary sheets, and of anyone with `hr.incentive.read` their own accruals; HR3's `app.incentive_accrual_details()` and `app.incentive_payees()` answer it as they answer its person. Point 2 holds that no voice session reads a pay row. HR4's definers already refuse a voice session. Closing it changes what a voice session sees by design (SECURITY §3.4: a session acts under its person's grants, less the cost grants), so per point 5 it is not fixed here. Two ways: (a) `voiceSessionPrincipal()` also drops `hr.export`, `hr.incentive.read` and `hr.incentive.manage` (a change of who holds a grant), or (b) the six pay tables' read policies and HR3's two read definers refuse a voice session (`app.voice_session_id` set), as HR4's definers do. Until then the sweep lists it in `PHASE5_PENDING_FINDINGS.voicePay`: every other principal and table stays held to the rule, and a test fails once the hole is closed, so the entry goes with the fix.

**Observations** (not G5's to change)
- The five trigger functions `public` may execute (`attendance_event_reviews_check`, `expense_claims_guard`, `leave_requests_guard`, `payment_reminders_append_only`, `regularisations_guard`, of HR2, F4, HR1, FN3 and HR2): Postgres refuses to call a trigger function directly, so nothing opens; their grants are left alone and the test checks only that they return `trigger`. `app.file_purpose_grant()` is executable by `public` too: a fixed lookup of names that reads no table (0066).
- **The `restrict_and_check_grant` lines of `pnpm db:migrate` come from `main`, not G5:** migration 0024 (AUDIT batch 6, M1) runs `revoke all on all functions in schema public from anon`, `authenticated` and `service_role`. The migrator is not a superuser and does not own the extensions' functions in `public` (pg_trgm, btree_gist and vector: 337 functions owned by `supabase_admin`), so Postgres warns `01006 no privileges could be revoked for "<function>"` for each, from `restrict_and_check_grant` in `aclchk.c`, three times over, and goes on: warnings, not errors, printed by postgres.js on a database that applies 0024 (a fresh one). Earlier security logs on this VM show the same lines. G5's migration grants and revokes nothing.
- **Two existing suites' reporting-role tests pass for the wrong reason here:** `salary-sheets.test.ts` ("the reporting role reads none of the tables and runs no definer") and `targets.test.ts` ("is not callable by the reporting role") expect `/permission denied/` after `set role readonly_reporter`, but on the Supabase image the migrator may not take the role, so the message they match is "permission denied to set role". G5 reads the catalogue instead; those files belong to HR4 and T1.
- `app.file_purpose_grant()`'s `arrival_photo` write branch moved from D2's `inventory.dispatch.write:entity` to `inventory.dispatch.arrive:own` (F3); the history check therefore holds every purpose ever named, and every branch only across Phase 5's own redefinitions.

**Names on `main` that differ from the brief** (the merged names are used): TC4 has not merged (`tally_connector_releases` and `tally_connector_update_reports` are not on `main`), so they are not in the inventory, and the guard will fail when TC4 merges until G5's list takes them (by design). HR3's close is `incentive_closes`. FN5's approval chain lives on F4's `expense_claims`. Every other name is as the brief writes it.

**Checks**
- `pnpm --filter @shakti/db typecheck`: passed.
- `pnpm exec eslint packages/db --max-warnings 0`: passed.
- `pnpm exec prettier --check` on the files touched: passed.
- `pnpm --filter @shakti/db exec vitest run --config vitest.security.config.ts tests/security/phase5-isolation.test.ts`: 1 file, 122 passed (16.8 s).
- `pnpm db:docs`: regenerated `docs/data/erd.md` and `data-dictionary.md` (the four policies and the snapshot's name).
- `pnpm test:security`: db 103 files, 3277 passed; domain 169 files, 2547 passed; web 61 files, 650 passed and 2 skipped. (The first run failed the matrix's four connector cases on finding 1's fix; the matrix change above made it pass.)
- `pnpm --filter @shakti/db test`: 16 files, 208 passed (the data documents' freshness test among them).
- `python3 tools/integration/check-doc-links.py`: "bad 72", the same count as the tree without G5's change (the help guides' in-app addresses and one orphan run file); G5 adds none.

**Decisions the brief did not settle**
- Every principal acts as the fixture's owner in their team, as the matrix does (the strongest reading for `own` grants); the connector acts as itself, the fixture's live connector mapped to every company.
- A voice session is built as the domain builds it (no cost grants), not as `sweepPrincipals()`' voice entries, which keep them.
- A definer's rule is read for the arguments the sweep passes (company 1's fixture records, overridden per definer in `with`); "answers only those its rule names" is shown both ways: refused or nothing to the rest, and past the guard for a named one.
- Routes, pages and exports are not yet in the inventory: they are point 4's, after "continue".
- `readonly_reporter` is proved by the catalogue, since the migrator may not take the role here.

**Point 7's test plan** (waits for TC4, #390; `apps/tally-connector` untouched)
- Against the fixture Tally server and the stub BOS (`apps/tally-connector`'s own harness), in `apps/tally-connector/src/sync.test.ts` (or `snapshot-parts.test.ts`):
  1. 200,000 GUIDs: the snapshot is split into parts each under 4,000,000 bytes of JSON body, numbered `part` of `parts` under one `snapshotId`, each with the same `asOf` and `fromDate`; the stub BOS receives every part once and runs one comparison, at the last part.
  2. The ledger balances ride in the part `app.tally_snapshot_part()` reads them from (to be read from TC2's definer when built), and only there.
  3. A kill between parts (the process stopped after part k's answer): on restart only parts k+1 onward are sent, each with its own `Idempotency-Key`, from its own outbox row.
  4. A lost answer on a part (the stub applies it and drops the reply): the resend is answered from the idempotency record and applied once.
  5. A newer snapshot of the company while parts of the older one are unsent: the older one's unsent parts are dropped whole and only the newer one is sent.
  6. A snapshot needing more than 20 parts is not sent: logged by count only, and the next heartbeat carries the company's `problem` code, which Integration health shows in plain words (`en.json`).

**Unfinished:** points 4 and 6 to 12 and question a's generation, command and detection, after "continue".

### 05-12-2026, the lead's cloud session: done
Opus 5.5 at high, in the lead's VM (4 processors, 16 GB), worktree `/home/user/shakti-wt/g5-phase5-exit`, slot database `127.0.0.1:54375`. Skills loaded: `add-command` (`tally.company.read_again`). `main` was taken in twice by merge commits: b00cb87c4 (HR4) before the build and 74c3aa68b (TC4, #390, 54c60af15); G5's migrations moved after `main`'s last with `tools/integration/renumber-migrations.mjs` (0400 to 0405, journal times after `main`'s) and `pnpm db:generate` reports no changes.

**Built** (points 1 to 3 as in the early check, then)
- **Point 4, the sweep's domain and web parts:** `packages/domain/tests/security/phase5-isolation.test.ts` (every Phase 5 query of `queries/finance`, `queries/hr` and `queries/tally`, TC4's `queries/tally/releases.ts` included, as the GM, the Inventory Manager, the Project Manager, a tele-caller, every agent, `system:workers`, a voice session and another company's Accounts on both pools, each DTO's fields against `PHASE5_DTOS`; the exports refused without their grants, in another company and to every agent, with their audit rows; events, notices, files; every Phase 5 command in the agent refusal sweep) and `apps/web/tests/phase5-isolation.test.ts` (the connector routes 401 before reading, the QR route, the worker routes' QStash check, each page's `screenAccess()` guard). The inventory (`packages/db/src/testing/phase5.ts`) gained the routes, pages, exports, DTOs and TC4's objects: `tally_connector_releases` and `tally_connector_update_reports` (no company, an Executive's read, definer-written), `app.tally_release_publish()`, `app.tally_release_latest()` and `app.tally_update_report_write()`, `TallyReleaseDto`, `ConnectorReleaseResponse` and `ConnectorHealth`'s new fields; the db sweep adds a release and an update report of its own (removed before the fixture and at the end) and checks the connector's route definers include TC4's two.
- **Finding 2, the lead's option (a):** `voiceSessionPrincipal()` also drops `hr.export`, `hr.incentive.read` and `hr.incentive.manage` (SECURITY §3.4); `PHASE5_PENDING_FINDINGS.voicePay` removed with it.
- **Point 6:** `apps/web/src/integrations/tally/routes.ts` checks the headers and timestamp, the per-address cap (every call, a forged one too), the unknown-id memory, the body's cap, the signature, and only then the per-connector cap, for verified calls alone. API §3.5 and SECURITY §3.3 say so in single lines.
- **Point 7:** `apps/tally-connector/src/snapshot-parts.ts` and `src/sync.ts`: a snapshot whose body would pass `snapshotPartMaxBytes` (a new named setting, 4,000,000) goes in parts under one `snapshotId`, each with the same company, `asOf` and `fromDate`, each its own outbox row and `Idempotency-Key`, sent in order (a part the BOS does not take holds the company's later parts in the drain); a newer snapshot supersedes every unsent part of the older one; one needing more than 20 parts is not sent, logged by count (`snapshot_too_large`: GUIDs, ledgers, parts needed) and reported in the heartbeat's `problem` until a snapshot of the company goes again (kept in the outbox file, so a restart still reports it). The stub BOS keeps parts and compares a snapshot once. Integration health's words for `snapshot_too_large` are in `en.json`; the contract's `TALLY_COMPANY_PROBLEMS` takes the value (0404 widens the check).
- **Point 8, alerts:** `apps/web/src/workers/phase5-alerts.ts` from the hourly jobs check, its own time limit and failure line: `finance.recon.queue_old` (the review queue's oldest at 3 days, per company, once a day) through `app.finance_alert_counts()` (0401, `platform.jobs.check`, counts and codes only), `finance.reminders.failing` (one failed reminder in a run, per company and run), and, per question a and the connector's backlog, `tally.connector.backlog` (100 rows in the outbox) and `tally.connector.went_back` (a company whose Tally went back), each once per stretch and told again after it clears, read through `app.tally_connector_alerts()` (0405 adds `queue_depth` and `companies`, codes with a yes or no) by a read of its own, `readTallyConnectorStretches()` (`queries/platform`). `ALERT_NAMES` takes the four under a G5 comment; DEPLOY §1 step 8 holds the owner's Sentry rule.
- **Point 9:** INCIDENTS §19 to §25 (the connector stopped, a voucher deleted in Tally, the daily check waiting or too large, a wrong link, a key leaked, the month-end valuation, Tally restored from a backup), with the alerts named in the Tally part's opening.
- **Point 10:** `docs/04-architecture-appendix/finance.md` with its row in the appendix readme (figures below).
- **Point 11:** `exit-gate-actions.md` §8 (Phase 5's exit gate, engineering and final-phase parts) and §9 (the final-phase checklist, one row a slice).
- **Point 12:** DATABASE (§4.1's definers, §6.7's `generation`), API, SECURITY, PRD (FIN and HR rows name the sweep), phase5 §9.3's Built note, `docs/data/` regenerated.
- **Question a, option (a):** `generation` on `tally_cursors`, `tally_vouchers`, `tally_purchase_vouchers` and `tally_ledgers` (0402); TC2's writers redefined from `main`'s latest text under G5 (a row of a later reading replaces the stored one whatever its AlterID; within a reading the newest AlterID wins as before), `app.tally_vouchers_reread()` (which stored vouchers of an earlier reading a batch carries, and whether each changed) and `app.tally_company_read_again()` (0403); the people-only command `tally.company.read_again` (`admin.integrations.write` at every company, a reason of 3 to 300 characters, audited with the reading and where the cursor stood; `tally_company_not_mapped`, `tally_company_not_read`), its server action, **Read again from start** beside each linked company on Admin › Tally connector (the confirmation fetched on first open), and the problem's words pointing there.

**Tests added** (counts are test cases as run)
- `packages/db/tests/security/phase5-isolation.test.ts`: 132 (the early check's 122, the Phase 5 alert count, the connector alerts' columns on both pools, finding 2's voice cases, TC4's rows).
- `packages/domain/tests/security/phase5-isolation.test.ts`: the queries on both pools for every principal (15 definitions); `packages/domain/tests/commands/tally-read-again.test.ts`: 6; `agent-refusals.test.ts` and `reader-parity.test.ts` entries for the new command and reads.
- `apps/web/tests/phase5-isolation.test.ts`: 8; `apps/web/tests/tally-connector.test.ts`: 2 (300 forged calls naming a real connector from one address never touch its cap and the real one passes from another, then the address cap answers 429 with `Retry-After`; 241 verified calls in a minute get 429 with `Retry-After`).
- `apps/web/src/workers/phase5-alerts.test.ts`: 13.
- `apps/tally-connector/test/snapshot-parts.test.ts`: 8 (whole, cut and too large; 200,000 GUIDs in parts each under 4,000,000 bytes with one comparison; a kill between parts resends only the parts not answered; a lost answer on a part applied once; a newer snapshot supersedes the older one's unsent parts; over 20 parts held back with its problem, after a restart too, and cleared when one goes).
- Journey `apps/web/e2e/tally-read-again.spec.ts`: 1 (desktop-light; the other two projects skip by design).

**Checks** (all through `tools/integration/heavy.sh`)
- `pnpm --filter <workspace> typecheck` for contracts, db, domain, web and tally-connector: passed.
- `pnpm exec eslint --max-warnings 0` on each folder touched: passed. Final `pnpm lint` (whole repository): passed, exit 0. `pnpm format:check`: "All matched files use Prettier code style!"
- `pnpm copy-lint`: "catalogues, templates and help files are clean".
- `pnpm db:generate`: "No schema changes, nothing to migrate"; `pnpm db:verify`: "every migration is applied as it is on disk"; `pnpm db:docs`: regenerated and committed.
- Unit: `phase5-alerts.test.ts` 13 passed; `@shakti/tally-connector` 148 passed, 1 skipped (149).
- `pnpm build`: passed. `pnpm --filter web js-budget`: "Every page is within its budget (131 pages)"; Admin › Tally connector at 201.0 kB of its 201, after the confirmation was made to load on first open (it was 215.2 kB with the dialog in the page's first load).
- `pnpm --filter web e2e:seed` then `playwright test e2e/tally-read-again.spec.ts`: 20 passed (the sign-ins and the journey on desktop-light), 2 skipped (the other two projects, by design).
- `pnpm test:security` (the last full run, on this slot's database after the TC4 merge): db 104 files, 3320 passed; domain 172 files, 2618 passed and 5 failed; web (run on its own after the domain stage stopped turbo) 63 files, 690 passed, 2 failed and 2 skipped. The G5 files on their own, after the last change to 0403: db `phase5-isolation`, `tally` and `tally-releases` 245 passed; domain `tally-read-again` and `tally` 26 passed; web `tally-connector` and `phase5-isolation` 58 passed; and before it: domain `phase5-isolation`, `agent-refusals`, `tally-read-again` and `tally` passed (176 cases, run beside `reader-parity.test.ts`, whose 7 failures are below); web `jobs-check` and `jobs-check-route` 11 passed; `reader-parity.test.ts` 8 passed alone earlier in the day, before the database grew. The failures are of the database, not G5, and need a fresh one (below).
- `python3 tools/integration/check-doc-links.py`: "bad 70", the same as the tree without G5's changes (the help guides' in-app addresses and orphan run files).

**`EXPLAIN (ANALYZE)`**
- The batch's re-read (`app.tally_vouchers_reread()`'s statement, 500 GUIDs, 60,000 stored vouchers in one company, in a transaction rolled back): a nested loop on `tally_vouchers_guid_unique`, 2.5 ms (the first text scanned the company's vouchers, 25.4 ms; changed before the report). A company never read again returns at once.
- `app.finance_alert_counts()`: 1.8 ms at 5,033 waiting vouchers beside 60,000 linked, a bitmap scan of `tally_vouchers_queue_idx`.
- The review queue's first page: p95 23.6 ms (`app_user`), 26.4 ms (`app_reader`). Ageing and the job costs: in finance.md, with the two misses below.
- `readTallyConnectorStretches()` reads one row a live connector (a handful) through the definer; `app.tally_company_read_again()` updates one cursor row by its unique key.

**Measures** (finance.md)
- Batch ingest of 5,000 vouchers: met. A batch's answer p50 912.6 ms, p95 and longest 1,963.4 ms (the connector waits 30 s); all applied and matched in 10.3 s (target a minute); each GUID stored once; the cursor at 5,000.
- The roll-up for 1,000 projects: met for one company (at most 58.6 ms a statement); **missed for the Executive's four-company summary**, 124.3 + 231.7 = 356 ms on `app_reader`: the per-row `app.order_finance_readable()` on `reconciliation_links`, 210 ms over 8,035 links.
- **Ageing at 30,000 orders: missed**, p95 426.5 to 501.0 ms by role and pool: the same per-row check on `payment_milestones`, about 200 ms a statement, run twice. The plan step (one statement for the rows and totals, the readable orders checked once per statement) is FN1's, FN3's and TC3's code: a follow-up for the lead.

**Decisions the brief did not settle**
- The four alerts' subjects and fields carry connector ids and company codes only; `tally.connector.went_back` is per connector and company code, `tally.connector.backlog` per connector, each once per stretch with a no-repeat key held a week and dropped when the subject clears (`rearm`).
- The connector alerts read G5's two columns through `readTallyConnectorStretches()` beside TC2's `readTallyConnectorAlerts()`, which stays as TC4 left it (its file was TC4's while G5 built).
- The ledger balances go first, so part 1 carries them (and the next parts only when they pass the bound alone): TC2's command writes each part's balances as it arrives (`writeBalances()`), and `app.tally_snapshot_part()` keeps only the GUIDs, so a snapshot that never completes still updates the dealers' balances.
- A snapshot over 20 parts is not read again the same day (the day is marked), and older unsent parts are left as they were; the problem is kept in the outbox file, not in memory.
- `snapshot_too_large`'s words, and `tally_behind_bos`'s new ones pointing at **Read again from start**, are mine (the lead to confirm, as point 7 says).
- Read again (question a): rather than hold the snapshot until the company caught up, the next daily snapshot tombstones what the restore lost, since the connector's cycle reads each company before it snapshots; a voucher read again unchanged keeps its state (no reversal), a changed one is an alteration TC3 matches again; refused rows are not reset.
- `app.tally_vouchers_reread()` returns nothing for a company never read again, and looks up only the batch's GUIDs.
- The reasons the command can give are the catalogue's (`tally_company_not_mapped`, `tally_company_not_read`).
- Each continuation of a reminders run reports its own failures to `finance.reminders.failing`.
- The read-again confirmation is fetched on first open (`next/dynamic`, as Settings › Companies' dialogs are), so the page's first load keeps within its budget.
- The ingest measure counts the matcher with the batches, as the server runs it locally.

**Unfinished or uncertain**
- **A fresh database is needed for the final security run.** This slot's database has carried every run of the day (846 MB; 471,243 `bins` rows from repeated suite runs, and other suites' leftovers). On it, five domain cases (`projects.test.ts` paging 117 projects where it expects 100, `schedule.test.ts` twice, `inventory-home.test.ts`, `inventory.test.ts`'s hubs timing out on the bins) and two web cases (`orchestrator-scan.test.ts` taking an earlier run's company-4 project first, `sync.test.ts` paging past its limit) fail, and `reader-parity.test.ts` alone times out on the same tables; none touches G5's code, and each fails the same way when run alone. TC4's three migrations were applied to this database by hand with their journal hashes (the migrator skips a migration older than the last applied), and 0403's changed definer the same way, so `pnpm db:verify` passes; a fresh database with the lead's integration run is the real check.
- The connector's snapshot parts are tested against the stub BOS; the BOS's own handling of parts is TC2's, tested in `tally.test.ts`.

**Follow-ups for the lead**
- The reporting-role tests of `salary-sheets.test.ts` (HR4) and `targets.test.ts` (T1) pass for the wrong reason on the Supabase image: they match "permission denied" from `set role readonly_reporter`, which the migrator may not take there. G5's sweep reads the catalogue instead.
- The per-row order check on `reconciliation_links` and `payment_milestones` (both misses above).

**The owner's steps in Sentry** (DEPLOY §1 step 8): a fourth alert rule per environment, `Phase 5 alerts (production)`, `(staging)` and `(dev)`, with the six filters given there, for `tally.connector.backlog`, `tally.connector.went_back`, `finance.recon.queue_old`, `finance.reminders.failing`; and the four thresholds of `PHASE5_ALERT_THRESHOLDS` to confirm (100 rows, a company gone back, 3 days, 1 failed reminder).

**The disk event of about 11:00 UTC:** the security run started at 10:57 showed no "No space left on device" line; its one failure was G5's own (the reader's definer list), fixed in cd2b75756, so it was not treated as void.

### 05-12-2026, the lead's cloud session, fix round (lane 405): fixes
Opus 5.5 at high, in the lead's VM (4 processors, 16 GB), worktree `/home/user/shakti-wt/g5-phase5-exit`, slot database `127.0.0.1:54331`, on the review of ebc6fa072. `main` was not taken in and nothing was renumbered (the lead's integration). Commits 7b73d688f, 7318c3a4d and 04228ced3.

**Fixed**
- **M1:** `app.tally_company_synced()` counts a company as synced when a cursor is past 0 or under a later reading (`c.last_alter_id > 0 or c.generation > 0`). The redefinition is in `0403_g5_tally_read_again.sql` (section 5, 0400's text plus the clause), not in 0400 as the note says: the function is `language sql`, whose body Postgres checks when it is made, and `generation` comes in 0402, so 0400 could not name it. `packages/domain/tests/commands/tally-read-again.test.ts` gains the case: after `read_again` and before any batch, `app.tally_company_synced(1)` is true, `app.dealer_outstanding_from_tally()` is true and `app.dealer_credit_position()` answers Tally's 5,000.00 for a dealer of this run matched by its GSTIN (the ledger fixture now carries it). Company 1 is synced by other suites, so the case sets their cursors to 0 inside a transaction it rolls back; with 0400's text the same reads answer false (checked by hand on this database: old text false, new text true). DATABASE §4.1's row for the definer says so in the same line.
- **L1:** DATABASE §4.1's `app.tally_connector_alerts()` row and SECURITY's `platform.jobs.check` row name the outbox depth and each linked company's code with whether its Tally went back, never a Tally company's name (one line each).
- **L2:** PRD's HR-02, HR-03 row: slices HR1, HR3, with `packages/db/tests/security/hr.test.ts` (leave), `packages/db/tests/security/incentives.test.ts` and `packages/domain/tests/commands/incentives.test.ts` (incentives), then the sweep.
- **L3:** `reportReminderFailures()` raises `finance.reminders.failing` through `raiseOnce()`, period the run's `runDate`, subject the company code; `runPaymentReminders()` takes `alerts` and `keyValue` options (the app's sink and store by default). A failure of the store or sink is logged (`finance.reminders_alert_failed`) and never rejects the run.
- **L5:** `apps/web/e2e/tally-read-again.spec.ts` runs in every project, each with a connector and Tally company named for it, with `snap()` of the linked company's row (`tally-read-again-row`, the company's sentence masked) and of the confirmation with the reason's error (`tally-read-again-dialog`, the title masked), and asserts the reason box is `aria-invalid` with the error sentence in its description. No baseline was made (the lead's at prep).
- **L6:** `apps/web/messages/en.json` is `main`'s at the merge base 54c60af15 with G5's 12 keys and 1 rewording added: the diff against it is 17 lines added and 3 removed, and a flattened compare against the branch's previous file finds no difference.

**Tests added:** `tally-read-again.test.ts` 7 (was 6); `apps/web/src/workers/phase5-alerts.test.ts` 14 (was 13: the run and two hand-overs raise once, the next day again); `apps/web/tests/payment-reminders.test.ts` 1 (a run that hands over, with a failure in each part, raises the alert once).

**Checks** (each through `tools/integration/heavy.sh`)
- `fresh-db.sh shakti-pg-g5-phase5-exit 54331`, then `pnpm db:migrate`, `pnpm db:seed`:
  - `@shakti/db` security: 104 files, 3,320 passed.
  - `@shakti/domain` security: 172 files, 2,624 passed. (The first fresh run failed the new case alone, for want of the request's grants in its hand-made settings; fixed in 04228ced3, then the database was made fresh again for this run.)
  - `web` security, `tests/payment-reminders.test.ts` and `tests/jobs-check.test.ts`: 2 files, 23 passed.
- Unit: `pnpm --filter web exec vitest run src/workers/phase5-alerts.test.ts`: 14 passed.
- `pnpm --filter @shakti/domain typecheck` and `pnpm --filter web typecheck`: passed. `pnpm exec eslint --max-warnings 0` on `apps/web/src/workers`, `apps/web/tests/payment-reminders.test.ts`, `apps/web/e2e/tally-read-again.spec.ts` and `packages/domain/tests/commands`: passed.
- `pnpm copy-lint`: "catalogues, templates and help files are clean". `pnpm format:check`: "All matched files use Prettier code style!" `pnpm db:docs`: no change. `pnpm db:verify`: "every migration is applied as it is on disk".
- Not run: the journey (its two new pictures have no baseline until the lead makes them, and a seat cannot sign in), `pnpm build` and the whole-repository `pnpm lint`.

**Decisions the note did not settle**
- M1's clause sits in 0403, beside the read again, for the reason above.
- L6: JSON holds no comment, so G5's keys sit beside their neighbours in their own parents (four lines in `errors`, `activity.actions`, `activity.fields` and `integrations.tally.problem`), and `tallyConnectors.readAgain` is one block at the end of `tallyConnectors`.
- L3 is also tested at the run's level in the web suite, not only on `reportReminderFailures()`.

**Follow-ups for the lead**
- **L4** (the review's): the db sweep's `call()` counts any error as a refusal; each definer's own refusal codes belong in the inventory, with a negative case failing on any other code. The same shared-prober point as G4's finding 6.
- The two new baselines, `tally-read-again-row` and `tally-read-again-dialog`, in each of the three projects, at prep.

## Review

### 05-12-2026, the slice reviewer (the lead's cloud session): done
Opus 5.5 at high, Tier A, the full slice-reviewer checklist, on head 9969966b5 against `origin/main` 54c60af15 (the merge base). No critical or high finding: nothing blocks the merge. M1 is a one-line fix and should be made here; the low findings are follow-ups unless the lead takes them with M1.

**Findings, ranked**

| # | Severity | Where | What is wrong | Failure scenario | Fix | |
|---|---|---|---|---|---|---|
| M1 | Medium | `packages/db/migrations/0403_g5_tally_read_again.sql` (`app.tally_company_read_again`, `last_alter_id = 0`) with `0400_g5_phase5_exit.sql:42` (`app.tally_company_synced`, `c.last_alter_id > 0`) | **Read again from start** sets the company's cursor to 0. TC3's `app.tally_company_synced()` counts a company as synced only while a cursor is past 0, and `app.dealer_tally_ledger()` (so `app.dealer_credit_position()`) and `listDealerCredit()`'s `fromTally` depend on it. | From the moment an Executive reads a company again until the connector's first batch of the new reading is accepted, the company counts as never synced. Its dealers' outstanding falls back to the figure entered by hand (or none) in credit checks and on the dealer credit screen, and `sales.dealer_outstanding.record` is accepted again. That is about 2 minutes if the office computer is up, and much longer if it is off, which is likely after a restore. No test covers it: `tally-read-again.test.ts` checks the cursor, versions and tombstones only. | In G5's redefinition in 0400: `where c.entity_id = p_entity and (c.last_alter_id > 0 or c.generation > 0)`. Add a case to `tally-read-again.test.ts`: after `read_again` and before any batch, `app.tally_company_synced(1)` is true and the dealer's outstanding is still Tally's. | confirmed (code path read end to end) |
| L1 | Low | `docs/05-database.md:144`; `docs/07-security.md:374` | DATABASE §4.1 still says `app.tally_connector_alerts()` answers "nothing of any company". Since 0405 it also answers `queue_depth` and each mapped company's code with a went-back flag. SECURITY's `platform.jobs.check` row names G5's `app.finance_alert_counts()` but not the widened connector read. | The documents do not match the code for a definer of the workers principal (checklist 11). | One line each: the depth and the company codes with whether Tally went back, never a Tally company's name (G5, 0405). | confirmed |
| L2 | Low | `docs/02-prd.md:405` | The row for HR-02 and HR-03 names **G5** as the slice and only the sweep's three files. HR-02 (leave) is HR1's and HR-03 (incentives) is HR3's. | The PRD trace credits the requirements to the exit pack and hides their own tests. | Slice `HR1, HR3`, with their suites (`packages/db/tests/security/hr.test.ts`, `packages/db/tests/security/incentives.test.ts`, `packages/domain/tests/commands/incentives.test.ts`), then the sweep. | confirmed |
| L3 | Low | `apps/web/src/workers/payment-reminders.ts:146` → `reportReminderFailures()` | `finance.reminders.failing` is reported on every invocation of the run, with no no-repeat key. `runCompanyBatches` hands a long run over to new requests through QStash (`company-batches.ts:99`), and QStash retries a failed request. The brief says the alert is told once per run per company. | One night's run that hands over twice, with a failing company in each part, raises the alert three times. Sentry groups the events by subject, so the owner gets one email, but the event count misleads. | Raise it through `raiseOnce()` with the period `runDate` and the subject the company code, as `finance.recon.queue_old` does. | confirmed |
| L4 | Low | `packages/db/tests/security/phase5-isolation.test.ts:933-951`, `1027-1044` | `call()` counts any exception as a refusal, so the negative definer cases pass on any error code. The brief says "42501 or its own refusal". | A definer that fails on the sweep's arguments (a bad cast, a missing record) before it reaches its guard passes as "refused" for principals it does not name, so a guard that was dropped would go unseen. The positive case ("reaches past its guard") only shows that named principals do not get 42501. | Record each definer's own refusal codes in the inventory, and fail a negative case on any other code. | plausible |
| L5 | Low | `apps/web/e2e/tally-read-again.spec.ts`; `apps/web/e2e/__screenshots__/*/tally.spec.ts/` | The new row (**Read again from start** beside **Unlink**) and the confirmation dialog have no screenshot in any project. The journey runs on desktop-light only. Its "no reason" step checks only that the dialog stays open, not that the reason's error shows. | A layout fault in the button row at phone width, or in the dark dialog, would pass CI (checklist 6 and 7). | One `snap()` of a linked company's row and one of the dialog in every project. Assert the field error under **Why it is read again**. | confirmed |
| L6 | Low | `apps/web/messages/en.json` | The `main` merge 74c3aa68b kept the branch's key order. The diff against `main` therefore moves about 2,370 lines of other slices' keys. No key is lost or changed: 12 are added and 1 is reworded, which I checked by a flattened compare. | Every slice that merges after G5 (G4 first) gets wide, spurious conflicts in `en.json`. | Take `main`'s `en.json` and add G5's 12 keys back in one block under a G5 comment. | confirmed |

**Checked and sound**
- **(a) Coverage and guards.**
  - Every table that a Phase 5 migration creates (`tc1`–`tc4`, `fn1`–`fn6`, `hr1`–`hr4`, `g5`) holds a stem.
  - The guard reads `pg_class` and `pg_proc` for the stems. A second guard lists every `app.` function a Phase 5 migration creates, whatever its name. Its rolled-back probe shows the guard fails on a missing table and function.
  - TC4's two tables and three definers are in the inventory, and so are G5's `tally_vouchers_reread`, `tally_company_read_again`, `finance_alert_counts` and `tally_connector_alerts`.
  - The table sweep reads on both pools as every role, agent, `system:workers`, voice session and the connector. The connector reads no row. Cost, rate and pay rows reach no agent, the platform or a voice session.
  - `voiceSessionPrincipal()` and `voiceGrants()` drop `VOICE_DROPPED_PERMISSIONS`, so a voice session holds neither `procurement.rate.read` nor `finance.cost.read`. It reads no `tally_purchase_vouchers` row, cost or pay. No other builder of a voice principal still uses only `COST_PERMISSIONS`.
  - Finding 1's fix in 0400 is `main`'s latest text plus the connector line only: shifts, holidays and leave types from 0270, offices from 0318, the two definers from 0326. `app.role` is set by `withRequestContext`. The matrix's `notConnector` rule is stricter than before, not weaker.
- **(b) Point 6.**
  - `verified()` checks, in this order: the headers and the timestamp, the address cap (every call), the unknown-id memory, the body's cap, and the signature. Only then does `passed()` count the per-connector cap. This holds on both the warm and the cold path.
  - A cap-store failure fails closed (503).
  - The forged-calls test would fail on the old order: 300 forged calls are more than the cap of 240, and the real connector then passes.
  - I found no unauthenticated way to spend a real connector's cap. A refused signature reads the connector again at most once per 10 s per instance.
- **(c) Point 7.**
  - `snapshotBodies()` reserves room for the widest part header (20 of 20) and puts the balances first, so part 1 carries them.
  - It refuses a snapshot that needs a 21st part, or one where a single item alone passes the bound.
  - Each part gets its own outbox row and key and is sent in order. The drain holds a company's later parts behind one that was not sent.
  - `supersedeSnapshots(company, rows[0].id)` supersedes only older rows (`id < first new`).
  - If the connector is killed while enqueuing, the parts already queued are superseded at the next cycle, because the day's state is written only after every part is queued.
  - At the BOS, `app.tally_snapshot_part()` keeps each part number once, compares once when the last part is in, and answers a late resend with zeros. A replayed key is answered from its record. Nothing is applied twice.
- **(d) The writers in 0403 against 0284.** The diff of both writers adds only the `generation` read, its column and the `where` clause (a later reading, or a higher AlterID within the same reading). The tombstone and `deleted_at` handling, the cross-company checks and the grants are as on `main`.
  - `app.tally_vouchers_reread()`'s change in 0ecea95dd only adds the `guid in (…)` lookup and the early return for generation 0.
  - The batch takes the cursor row's lock (`app.tally_cursor_lock`) before it rereads or writes, so a concurrent read again waits for it.
- **(e) Alerts.**
  - The four thresholds sit in `PHASE5_ALERT_THRESHOLDS`.
  - The connector alerts are told once per stretch, re-armed when the stretch clears, and their no-repeat keys are kept a week. `finance.recon.queue_old` is told once a day per company.
  - The reminder count takes only reminders that threw, not ones the WhatsApp rules held back.
  - `app.finance_alert_counts()` needs `platform.jobs.check:all`, sets `search_path=''`, and is revoked from `public` and `readonly_reporter`.
  - Every alert passes through the scrubber unchanged.
- **(f) The measures.**
  - The read of the two misses is right. Both policies call `app.order_finance_readable(sales_order_id)` once per row; at about 26 µs a row that is about 200 ms per ageing statement, and 210 ms over 8,035 links. No index removes it.
  - Recording them as missed is honest: finance.md says missed, the appendix readme says missed, and exit-gate §8 says "Met, apart from ageing and the Executive's job-cost summary".
  - A note for the follow-up: putting `(select app.has_perm('finance.read:entity')) or …` ahead of the per-row call would let Accounts and the Executive skip it, as an init plan. It is the same rule for them unless an order without an opportunity has no `account_entities` row in its company, so check that case before taking it.
- **Commands.** `tally.company.read_again`:
  - is `peopleOnly` and in `agent-refusals` `INPUTS`;
  - has its denied, wrong-company and happy-path tests and the audit with its labelled `auditFields`;
  - takes a fresh idempotency key per run (`useCommand`);
  - is called through `executeCommand()`.
- **Web and copy.**
  - The dialog loads on first open, and the page is within its budget (201.0 of 201 kB).
  - Every string is in `en.json`, and button labels are at most 24 characters.
  - Every screen, label and message the runbooks name exists in `en.json`.
  - `check-doc-links.py` gives "bad 70", none of them G5's.

**Test runs** (this slot's fresh database, `127.0.0.1:54331`, each through `heavy.sh`)
- `pnpm test:security`, exit 0:
  - db: 104 files, 3,320 passed;
  - domain: 172 files, 2,623 passed;
  - web: 63 files, 692 passed and 2 skipped.

  This confirms that the builder's 7 failures came from the aged database.
- `pnpm --filter @shakti/tally-connector test`: 17 files, 148 passed, 1 skipped.
- `pnpm --filter web exec vitest run src/workers/phase5-alerts.test.ts src/auth/voice-principal.test.ts`: 2 files, 16 passed.

**Not checked**
- The journeys: a cloud seat cannot sign in. Not run: `apps/web/e2e/tally-read-again.spec.ts`, and `tally.spec.ts` with its `tally-connector-card` baseline. Read only: the read-again spec looks correct against `en.json`.
- No Linux baselines, `pnpm build` or `js-budget` were run here. The budget figure is the builder's.
- The `EXPLAIN` and measure figures were not re-run. Their cause was checked against the policies' text.

## Integration
The lead merged `main` (G4 #395 and G3 #396, `2761304cc`) into the branch on 05-12-2026, in the lead's cloud VM:
- **Migrations:** G5's six move after G3's 0403 (slice-integration §5) and are now `0404_g5_phase5_exit` to `0409_g5_connector_alerts`, with `main`'s journal and snapshots taken first and the renumbering run last. `pnpm db:generate` reports no schema changes. None of the eight functions G5's migrations define is redefined by `main`'s 0390 to 0403, and no check constraint or foreign key is shared.
- **The hourly jobs check:** the Phase 5 alerts now run after G4's Phase 4 alerts, so the order is Phase 2, Phase 3, Phase 4, Phase 5; a Phase 5 failure counts as one problem beside the others.
- **Shared files:** `packages/db/src/testing/index.ts` and `sweep.ts` are `main`'s, with G5's `export * from './phase5'` added back; the agent refusal input for `tally.company.read_again` moved into `command-inputs.ts`, where G4 put the others.
- **Documents:** the Tally runbooks are INCIDENTS §34 to §40 and the exit gate and its checklist exit-gate-actions §14 and §15, after G4's, G3's and G6's sections; the Sentry rule `Phase 5 alerts` is DEPLOY §1 step 8's seventh. The references in G5's code comments and phase5 §9.3 follow; this run file's earlier sections keep the numbers they had when written.
- **Found on the merged tree and fixed:**
  - `0408_g5_snapshot_too_large` adds the widened `tally_connector_companies_problem_check` `NOT VALID`, as the DATA-5 migration rule asks (`packages/db/src/migration-rules.test.ts`); a widening needs no scan of the rows already there.
  - G3's registry of restricted reads (`packages/db/src/testing/restricted-reads.ts`) names G5's two definers that read `tally_purchase_vouchers`, `app.finance_alert_counts()` and `app.tally_vouchers_reread()`, each answering counts or guids only, and G3's definer sweep calls them with their arguments as every principal.
- **The journeys, first run in the lead's VM** (the seats could not sign in): the read-again button's accessible name now starts with its visible text ("Read again from start: {tally}, for {company}"; axe's `label-content-name-mismatch` failed every journey on the Tally connector page), and `tally-read-again.spec.ts` finds the company's row by its text (its `has` locator started from the card, so it matched nothing).
- **Ahead-prep on G6** (`prep/g5-phase5-exit`, DECISIONS 01-12-2026): G6's head merged in, G5's alerts after G6's in `ALERT_NAMES`, INCIDENTS §34 to §40 after G6's §31 to §33, exit-gate-actions §14 and §15 after §12 and §13, and DEPLOY's seventh rule after G6's sixth. Every integrate part passed on that tree, the security suite on a fresh database included, and the Linux baselines were made and verified one project at a time on a fresh database: only the read-again journey's two new pictures were added in each project.
