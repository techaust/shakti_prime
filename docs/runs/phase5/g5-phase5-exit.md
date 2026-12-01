# G5 Phase 5 exit pack (Phase 5, wave 4)

| | |
|---|---|
| Branch | `feat/g5-phase5-exit` on GitHub, from `main` `31e56c06` (the brief only); the build starts once every other Phase 5 slice has merged, with `main` taken in by a merge commit first |
| Runs on | a seat (seats protocol v2.1) or the lead's session; the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the isolation sweep over every Phase 5 table, definer, route, export and event (costs, supplier rates, pay, the connector), a change to the connector routes' order of checks, and the connector's snapshot sent in parts |
| Usage | brief drafted 01-12-2026 14:50 UTC by a brief lane (Opus 5.5 at high) |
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

## Review
