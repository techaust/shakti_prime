# HR3 Incentive engine (Phase 5, wave 3)

| | |
|---|---|
| Branch | `feat/hr3-incentives` on GitHub, from `main` `31e56c06` (the brief only); the build starts once TC3 has merged, with `main` taken in first |
| Runs on | a seat (seats protocol v2.1) or the lead's session; the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): money owed to people, released by Tally receipts, row security on pay figures, a platform-only key |
| Usage | briefed 01-12-2026 by a subagent of the lead's cloud session (Opus 5.5 at high); built 02-12-2026 (early check and done) by the slice builder, a subagent of the lead's cloud session (Opus 5.5 at high); fix round 02-12-2026 by the slice builder, a subagent of the lead's cloud session (Opus 5.5 at high) |
| State | briefed (the lead read it 01-12-2026: every point marked lead to confirm is confirmed) |
| Next step | the build lane opens once TC3 has merged; the builder takes main in by a merge commit first |

## Brief
**The lead, 01-12-2026:** the four questions for the owner are the client's (STATUS's list for the client pack). Build each as its recommended option, as a named default in `WORKSHOP_DEFAULTS` where it is a value, and name each in the report; the owner or the client may change them later in one place.

Build [phase5 §8.3](../../03-roadmap-appendix/phase5.md#83-hr3-incentive-engine) as written, with question 8 (a) of [§2](../../03-roadmap-appendix/phase5.md#2-decisions-for-the-owner) and the owner's decision of 01-12-2026 on TC3's finding 8 ([DECISIONS](../../11-decisions.md): a referral partner's commission is released, and `finance.order.paid` emitted, only when Tally receipts pay what the order owes after credit notes; a credit note alone never releases it). Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands). The requirement is HR-03: "an accrual is released only on its confirming event (such as a Tally receipt); the rules are the workshop value (HR-3)", and TEL-06's "the incentive engine reads the same targets".

**What this slice needs, and waits for:**
- **TC3 Reconciliation** (queued, `feat/tc3-reconciliation`; not on `main` when this brief was drafted): the event `finance.order.paid` (aggregate the order, payload the voucher; emitted only when a receipt leaves the order owing nothing), the partner commission's release in `app.recon_link()` and its withdrawal in `app.recon_commission()`, and `payments`. **HR3 is built only after TC3 merges.**
- On `main` already: HR1's `employees` (#310); R1's `targets` and `app.target_actuals()`; C3 and S2's `referral_partners`, `commission_rules` and `commission_accruals` with `sales.commission.accrued`; S2's `sales.order.cancelled`; the permission `hr.incentive.manage` (Executive and HR Admin, `all`), already in the catalogue and the seed with no user.
- HR4 (the CA's export) and RP1b (incentive statements in the report library, DECISIONS 01-12-2026) build on this slice; neither is built here.

Points the design leaves open, settled here:

1. **Two kinds of payee, one ledger** (lead to confirm).
   - **Staff:** new rules in `incentive_rules`, per company, role and metric (point 2).
   - **Referral partners:** they keep the rules they have, `commission_rules` (CRM-5, per partner or the group's default, effective-dated, with `per_kw`), edited where they are today (Settings › Pipelines). HR3 adds no second rule table for partners.
   - Both kinds of payee are paid out of one append-only ledger, `incentive_accruals` (point 4). A partner's accrual is copied into it from `commission_accruals`, so a release later undone keeps its history: TC3's `released_at` is set and cleared in place.
   - The alternative, if the lead prefers: statements read `commission_accruals` directly, and a partner's release undone in a later month rewrites the earlier month's statement.
2. **`incentive_rules` and `incentive_rule_slabs`** (DATABASE §6.8 plans `rule_json`; typed columns are used instead, so Postgres checks every value) (lead to confirm).
   - A rule: `entity_id`, `role_key` (a staff role), `metric` (`calls`, `qualified`, `orders`, `kw`: R1's metrics, from the same contracts enum), `mode` (`flat`: the slab reached sets the rate of every unit of the month; `stepped`: each slab's rate applies to the units inside it), `release_on` (point 5), `effective_from` (the first day of a month, never a month already closed), `version`, `published_by`, `published_at`.
   - A version is published whole and never edited, as Phase 4's steps and FN1's payment terms are. The version in force for a month is the newest one whose `effective_from` is on or before the month's first day. Archiving a rule is a version that pays nothing from a month on.
   - A slab: `rule_id`, `from_pct` (percent of the month's target reached, 0 or more, unique within the rule, the first at 0 allowed) and `per_unit` (rupees per call, qualified lead, order or kW, `numeric(14,2)`, 0 or more).
   - There is no fixed bonus per slab. If HR-3's answer asks for one, it is a later rule shape.
   - Written with `hr.incentive.manage`, read by its holders.
   - **No rule is seeded and no default rule is named:** the engine ships empty until HR-3 (question 8 (a)). The ₹1 a watt commission is not entered by this slice in either table (Questions, 2).
3. **The month's close.** The platform-only `hr.incentives.process`, held by `system:workers` alone (ADR 0020), works out each staff accrual when the month closes. Redefine `app.platform_only_permissions()` with every key of `main`'s latest.
   - When: a daily job `incentive-close` (`JOB_SCHEDULES`) at 19:00 UTC (00:30 IST). It closes each month that has ended in India and is not closed yet, once per company, so a missed day catches up (lead to confirm).
   - What: for each company and each person holding the rule's role there at the close, it takes the person's caller target for the metric with period `month` in force for the month. Team, week and day targets are not read. A person with no monthly target, or a target of 0, earns nothing, and the statement says why. The achievement is the actual divided by the target, and `mode` gives the amount.
   - If a person holds two roles with rules on the same metric, the one paying more counts and the other is recorded as not applied, so nobody is paid twice for one unit (lead to confirm).
   - **The figures are R1's.** `app.target_actuals()` refuses the system principal, so move its counting into one internal helper. `target_actuals()` and a new platform definer, `app.incentive_actuals()`, then both call that helper, which no request role may execute. For `orders` and `kw`, the helper also answers the orders counted (order, person, kW), and their sum equals `target_actuals()`' figures, which a test asserts. This is the one change to R1's function, and its body's meaning is unchanged (lead to confirm).
   - The close is idempotent: a company and month close once (a unique `incentive_closes` row or an equivalent key), even when two runs start together. The close freezes the month: a call logged later for a closed month is not counted.
   - The pure functions are in `packages/domain/src/hr/incentives.ts`: `slabAmount()`, and `splitByOrder()`, which spreads an `orders` or `kw` accrual over its orders in confirmation order, so in `stepped` mode the first units take the first slab's rate. Amounts are in paise, and the remainder goes to the last order.
4. **`incentive_accruals`** (append-only; the design's `released_on_event`): one row per movement.
   - `kind`: `accrue`, `release`, `withdraw` or `cancel`. `accrual_id` is null on an `accrue` row and names it on every other row.
   - The payee: `user_id` (staff, with the rule, the month, the measure and the rate) or `partner_id` (with `commission_accrual_id`). `sales_order_id` is null only for `calls` and `qualified`.
   - `amount`, `released_on_event` (the outbox event's id on a `release` or `withdraw`, unique per accrual and event, so an event delivered twice is applied once), `reason` (on a person's `cancel`), `created_by` and `created_at`.
   - An accrual's state is its newest row: the new machine `incentive-accrual` (`accrued` → `released` ↔ `withdrawn`; `accrued` or `withdrawn` → `cancelled`), in `MACHINES_IN_USE`. A guard refuses any other order of rows (lead to confirm).
   - The month a release counts in is its own IST month. HR4 exports "released in the month". A withdrawal after the month's export shows as a minus in the month it happens.
5. **Release on confirming events** (`release_on`, rules as data):
   - `order_paid` (only `orders` and `kw`): each order's part is released on that order's `finance.order.paid`.
   - `month_confirmed` (any metric): HR confirms a closed month's statement for the company (`hr.incentive.confirm_month`, `hr.incentive.manage`, audited), which releases that month's accruals of such rules. This is the confirming event for calls and qualified leads, which no Tally voucher confirms (Questions, 3; lead to confirm).
   - The workers (`apps/web/src/workers/hr/`, registered in `events/registry.ts`):
     - `finance.order.paid` releases the order's staff parts and the partner's copy. The partner's copy is released only when `commission_accruals.released_at` is set, so the owner's rule of 01-12-2026 stays TC3's.
     - `sales.commission.accrued` copies a partner's accrual.
     - `sales.order.cancelled` cancels the parts still unreleased.
     - **A new event, `finance.order.unpaid`**, withdraws the released parts. TC3 emits nothing when an undone receipt leaves a paid order owing again, so emit it from TC3's `settleOrder()`, one block under an HR3 comment, whenever an undo leaves an order owing that a receipt had paid in full, whether or not it has a commission (lead to confirm: TC3's file).
   - Set `finance.order.paid` and `sales.commission.accrued` to `subscribed: true` (each a one-line change with an HR3 comment).
   - An order cancelled after the close cancels its own part only. The month's slab is not worked out again (lead to confirm).
   - A payee who left the company before the release is still released, and the statement says "Left on …" (Questions, 4).
6. **A partner's accrual that a credit note settled** (TC3's follow-up for this brief): the order owes nothing and no receipt paid it in full, so it is never released automatically, by the owner's rule.
   - Build option (a) of Questions, 1: it stays `accrued`, and the statement lists it as "Settled with a credit note" for HR.
   - A holder of `hr.incentive.manage` may cancel it with a reason (`hr.incentive.cancel`, audited, the only cancel by hand).
   - No command releases an accrual by hand.
7. **Commands:**
   - `hr.incentive.rule.publish` and `hr.incentive.rule.archive` (`hr.incentive.manage`, people only).
   - `hr.incentive.confirm_month` and `hr.incentive.cancel` (`hr.incentive.manage`, people only).
   - `hr.incentive.close`, `hr.incentive.release`, `hr.incentive.withdraw`, `hr.incentive.cancel_order` and `hr.incentive.copy_partner` (platform-only `hr.incentives.process`; `auditWhen: 'changed'`).
   - Each command gets its denied, wrong-company and happy-path tests. It is audited with ids, the month and counts, never an amount, a slab or a phone. Every agent is refused (the refusal sweep). The names may be merged where one command covers two, if the report says so.
8. **Who sees what** (§8.3: a person their own statement; HR and the Executive all) (lead to confirm).
   - A new permission, `hr.incentive.read`, is held at `own` by every staff role (as HR1's `hr.leave.request`), and at `all` by the Executive and the HR Admin. It gets the SECURITY §3.2 row, the seed, the oracle case and a role editor label.
   - Row security on all three tables is forced and fails closed, on both pools. A person reads their own rows (`user_id = app.user_id()`). Holders of `hr.incentive.manage` or `hr.incentive.read:all` read the company's rows. Nobody else reads any row: not a team lead, not Accounts, not an agent, not the reporting role.
   - No request role writes the ledger. Every write goes through definers that check the caller and the company again (`search_path = ''`, revoked from `public` and `readonly_reporter`).
   - A partner's name and phone reach a statement only through a definer that answers holders of `hr.incentive.manage`. The phone is masked by the existing rules (`packages/domain/src/privacy`) unless the viewer reads the customer.
9. **Screens:**
   - **HR › Incentives** (`/hr/incentives`, `hr.incentive.read`): the month (closed months only, newest first) and, for HR and the Executive, the company. The people and partners appear with earned, released, waiting and withdrawn amounts, each opening their statement: the rule, the target, the actual, the slab, and each order with its state. Everyone else sees their own statement only. HR confirms a month here, where a `month_confirmed` rule applies.
   - **HR › Incentive rules** (`/hr/incentive-rules`, `hr.incentive.manage`): rules per role and metric with their slabs, publish a version from a month, archive. The empty state says no rule is set until the company's incentive policy is given.
   - Menu entries in `nav.ts`, every word in `en.json`, and the button keys in `copy-lint.config.json`.
   - There is no export (HR4's) and no print (lead to confirm).
   - **Journeys** (`apps/web/e2e/incentives.spec.ts`, seeded by `e2e/setup/incentives.ts`, with axe and snapshots):
     1. The HR Admin publishes an `orders` rule released on payment. The setup closes a month with one order, and the statement shows it waiting. The order's receipt is linked (the setup through TC3's command), and it shows released.
     2. A tele-caller sees their own statement and no one else's.
10. **Queries and lists:** `listIncentiveMonth` (a company's payees for a month, keyset by payee) and `readIncentiveStatement` (one payee and month), both under the viewer's own permissions and on both pools (`reader-parity`). They are ready for HR4's "released incentives per employee and month" and RP1b's statements. `EXPLAIN (ANALYZE)` under RLS for both lists and the close's reads.
11. **Registration points**, each one line or block under an HR3 comment:
    - the permission catalogue, the seed and `SYSTEM_MATRIX`;
    - the event catalogue (`finance.order.unpaid`, two `subscribed` flips) and the worker registry;
    - `MACHINES_IN_USE`, `JOB_SCHEDULES` and `en.json` with `nav.ts`;
    - the testing lists (`ENTITY_TABLES`), the matrix fixture and rules, `NARROWER`, `enum-sync` and the reader definer list;
    - the retention list (DATABASE §7's period for pay records, or pending the CA, FIN-2);
    - `WORKSHOP_DEFAULTS.hr`: none, since no rule is named.
    - Documents: DATABASE §4.1 and §6.8, SECURITY §3.1 to §3.3, the design's "Built (HR3)" record, `pnpm db:docs` and `machines:docs`.

**Early check (Tier A):** once the three tables, the definers, the machine, the commands, the close and the event workers' commands are committed with their tests, write a short report and push `report: hr3-incentives early check`, then stop. The tests to commit first:
- **A month's close accrues exactly what the slab gives for R1's figures** (`flat` and `stepped`; `app.incentive_actuals()` equal to `app.target_actuals()` for the same people and month). Nothing accrues without a rule or a monthly target. A month closes once, even with two runs at once.
- **An `order_paid` accrual is released only by its order's `finance.order.paid`,** once when the event is delivered twice. It is withdrawn by `finance.order.unpaid` and cancelled by `sales.order.cancelled` while unreleased. **An order settled by a credit note releases nothing**, staff or partner.
- A partner's accrual is copied once and released only when TC3 released it.
- **Who reads what, per role, on both pools:** a person their own rows only, HR and the Executive the company's, every other role and every agent nothing, the reporting role nothing. The ledger is append-only, even to its owner. `hr.incentives.process` is held by no role. A person cannot run the platform's close or release.
- Unit: `slabAmount()` and `splitByOrder()`, with a property test that the parts sum to the accrual.

Files owned: `incentive_rules`, `incentive_rule_slabs`, `incentive_accruals` (and the close's key) with their migrations; the `incentive-accrual` machine; `packages/domain/src/hr/incentives.ts`; `packages/domain/src/commands/hr/incentives*.ts` and `packages/domain/src/queries/hr/incentives.ts`; `packages/contracts/src/hr/incentives.ts`; `apps/web/src/workers/hr/`; the route under `/api/v1/workers/hr/`; `/hr/incentives` and `/hr/incentive-rules`; `apps/web/e2e/incentives.spec.ts` and its setup.

Do not touch:
- TC3's matching, its definers and the commission's release rule, except the one `finance.order.unpaid` emit of point 5.
- `commission_rules` and its editor (C3, S2), and `targets` and their screens (R1), except moving `app.target_actuals()`' counting into the shared helper of point 3.
- HR1's tables beyond reading `employees`.
- HR4's export and `salary_sheets`.
- FN5's expenses, FN6's costs and RP1b's reports.

Review checklist:
- An accrual is released only by its confirming event, and applied once per event.
- A credit note alone never releases anything.
- The close's figures equal R1's progress, and the month closes once.
- No pay figure reaches anyone but the payee, HR or the Executive, by any table, view, definer, DTO, audit row or event.
- The ledger is append-only, and every undo is a new row.
- No rule, rate or slab is invented or seeded.
- `app.platform_only_permissions()` and `app.target_actuals()` match `main`'s latest with only this slice's change.

**Questions for the owner** (each has a build default above, so none blocks the build; the client's answers go to the client list):
1. **A referral commission that a credit note, not a receipt, left the order owing nothing on** (TC3's follow-up; on the client's list in STATUS).
   - (a) *Recommended:* it stays unreleased and is listed for HR as "Settled with a credit note". HR may cancel it with a reason. This keeps your rule of 01-12-2026.
   - (b) HR may also release it by hand with a reason (a person's pay decision outside the rules, audited).
   - (c) It is released reduced, in the share of the order the receipts paid.
2. **The ₹1 a watt commission** (checklist answers, question 5: who is paid, and when).
   - (a) *Recommended:* nothing is entered until the client answers. If it is a referral partner's, an Executive enters it as a `per_kw` rule of ₹1,000 in Settings › Pipelines, with no code. If it is staff's, HR enters a `kw` rule in HR › Incentive rules. Released on payment either way.
   - (b) Enter it now as the group's default partner rule.
3. **Incentives on calls and qualified leads**, which no Tally receipt confirms.
   - (a) *Recommended:* released when HR confirms the closed month (`month_confirmed`), a person's audited act.
   - (b) Released automatically at the month's close.
   - (c) Only orders and kW earn incentives until HR-3 says otherwise.
4. **A person who leaves before their incentive is released.**
   - (a) *Recommended:* released all the same, with "Left on …" on the statement, and the CA settles it. Withholding it would be a policy the client has not given.
   - (b) Withheld from the day they leave.
   - (c) HR decides each case.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 5 design](../../03-roadmap-appendix/phase5.md) (§1, §2, §3, §4, §5, §10, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push of 01-12 to 07-12-2026 (seats protocol v2.1, `seats/readme.md` on `ops/seats`), or the lead's session. Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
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

  Run your own journeys through the lock (`pnpm --filter web e2e:seed && pnpm --filter web exec playwright test e2e/incentives.spec.ts --ignore-snapshots`) and say in the report which ran. A seat's integration prep now runs the whole journey set and makes the Linux baselines (DECISIONS, 28-11 and 01-12-2026), so make no baseline yourself.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>" (or "lead's session"). Commit it with the subject `report: hr3-incentives <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: hr3-incentives blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0304 on 01-12-2026; TC3's and the other queued slices' will come before yours once they merge). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns beyond what point 3 and point 5 name.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).
- **For the owner at the merge:** the QStash schedule `incentive-close-<env>` on dev and staging (`/api/v1/workers/hr/incentives/close`, `0 19 * * *`), as for `payment-reminders`.

**Built beside you (the merge queue of 01-12-2026, docs/10-status.md "In progress"):**
- `f4-attendance-expenses`: F4, attendance and expenses (phase 4);
- `j6-qc-costs`: J6, QC and labour cost lines (phase 4);
- `tc3-reconciliation`: TC3, payment reconciliation (phase 5). **This slice needs it merged.**
- `d2-dispatch`: D2, dispatch (phase 3);
- `tc4-connector-updates`: TC4, connector updates (phase 5);
- `j9-visit-booking`: J9, visit booking (phase 4);
- `hp1-help`: HP1, help and guides (phase 7);
- `au1-autonomy`: AU1, agent autonomy (phase 6). It may redefine `app.platform_only_permissions()` too.
- `dp1-privacy-rights`: DP1, privacy rights (phase 7);
- `j4-subsidy`: J4, subsidy (phase 4);
- `j7-whatsapp-documents`: J7, WhatsApp documents (phase 4);
- `sr1-hardening`: SR1 part two, hardening (phase 7);
- `chore/chromium-158`: `@sparticuz/chromium` 158.

Wave 3's other slices are FN5 (expenses), which waits for F4, and FN6 (job costing), which needs TC3 and FN5. HR2 (attendance review) is in wave 2 and waits for F4. HR4 (the CA's export) follows this slice and reads its released incentives.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are:
- `en.json`, `nav.ts` and `copy-lint.config.json`;
- `WORKSHOP_DEFAULTS`;
- the permission catalogue and seed;
- the event catalogue and worker registry;
- `MACHINES_IN_USE` and `JOB_SCHEDULES`;
- the testing lists and the retention list;
- `turbo.json` and `.env.example`.

## Report

### 02-12-2026, early check (lead's cloud session, slice builder)
Skills loaded: `add-table`, `add-command`. `main` (TC3 #353, J9 #354, FN5 #355) was taken in first by a merge commit (`8b61b525d`). Migrations are numbered 0336 and 0337, after `main`'s 0335.

**What is built (the data layer, the definers, the machine, the commands, the close and the event workers):**
- Schema `packages/db/src/schema/incentives.ts`, with the generated migration `0336_hr3_incentives.sql` and the custom one `0337_hr3_incentives_rls.sql`:
  - `incentive_rules` and `incentive_rule_slabs`: typed columns and slab rows, as point 2 says.
  - `incentive_closes`: the close's key, unique per company and month, holding HR's confirmation (`confirmed_at`, `confirmed_by`).
  - `incentive_accruals`: the append-only ledger of point 4. Each row has a `seq` and the `state` it leaves the accrual in, so the newest row gives the state. An accrual has an `outcome` (`earned`, `no_target` or `below_slab`) so the statement can say why it pays nothing.
  - Row security is forced on all four tables and read on both pools as point 8 says. No request role writes them (`NARROWER`). They have append-only triggers, plus `app.incentive_closes_guard()` (a close changes once, by its confirmation) and `app.incentive_accruals_guard()` (rows follow the machine's order and carry only their accrual's payee, order and amount).
  - `app.platform_only_permissions()` is redefined with J9's thirty keys plus `hr.incentives.process`.
  - R1's counting is moved into `app.target_counted_orders()` and `app.target_actuals_figures()`, which no role can execute. `app.target_actuals()` keeps its checks word for word and returns the helper's rows.
  - Definers, all `search_path = ''`, revoked from `public` and `readonly_reporter`, none granted to `app_reader`:
    - internal: `app.incentive_caller()`; `app.incentive_order_paid()` (no milestone open, one paid, the newest standing payment a receipt: TC3's moment of release); `app.incentive_insert_movement()`;
    - platform: `app.incentive_actuals()`, `app.incentive_close_facts()`, `app.incentive_orders_paid()`, `app.incentive_months_due()` (for the daily job to come), `app.incentive_close_record()`, `app.incentive_order_facts()`, `app.incentive_commission_facts()`, `app.incentive_copy_partner()`, `app.incentive_move()`;
    - person: `app.incentive_month_facts()`, `app.incentive_confirm_month()`, `app.incentive_accrual_facts()`, `app.incentive_cancel()`, `app.incentive_rule_publish()`.
- Contracts:
  - `packages/contracts/src/hr/incentives.ts`.
  - Permission `hr.incentive.read` (own and all): seeded at own for every staff role and at all for the Executive and the HR Admin, with its SECURITY row and role label.
  - The platform-only `hr.incentives.process`, in `SYSTEM_MATRIX` and the seed.
  - Events: `finance.order.unpaid` is new; `finance.order.paid` and `sales.commission.accrued` are now subscribed.
- Pure functions `packages/domain/src/hr/incentives.ts`: `slabAmount()`, `splitByOrder()` and `planClose()`.
- Machine `incentive-accrual`, in `MACHINES_IN_USE`; `docs/state-machines/incentive-accrual.md` regenerated.
- Commands (audited with ids, `monthEnd`, states and counts, never an amount, rate or slab):
  - people only, with `hr.incentive.manage`: `hr.incentive.rule.publish`, `.rule.archive`, `.confirm_month` and `.cancel`;
  - platform, with `hr.incentives.process` and `auditWhen: 'changed'`: `hr.incentive.close`, `.release`, `.withdraw`, `.cancel_order` and `.copy_partner`.
- `finance.order.unpaid` (see decision 1): `packages/domain/src/finance/order-unpaid.ts`, plus three HR3-marked lines in TC3's `reconciliation.ts`.
- Event workers in `apps/web/src/workers/hr/incentives.ts`, registered in `events/registry.ts`: `finance.order.paid`, `finance.order.unpaid` and `sales.commission.accrued`, plus an incentives step on `sales.order.cancelled`.
- Registration points:
  - `ENTITY_TABLES`, the matrix fixture and rules, `NARROWER`, the `enum-sync` pairs and the refusal sweep's inputs;
  - `audit.ts` and `en.json`: actions, the event, three fields, error sentences and permission labels;
  - DATABASE §6.8 rows, the SECURITY §3.1 to §3.3 rows and an HR3 paragraph;
  - `pnpm db:docs` and `machines:docs` re-run.

**Tests added:**
- `packages/domain/src/hr/incentives.test.ts`, 13 unit tests: flat; stepped; slab edges; no target; below the slab; nothing counted; the split; the remainder; `planClose`; and a seeded 2,000-case check that the parts always sum to the accrual (`fast-check` is not a dependency of `@shakti/domain`).
- `packages/domain/tests/commands/incentives.test.ts`, 27 tests on real Postgres. Company 3's months of 1996 belong to this file and are cleared at its start.
  - Flat and stepped closes. An order confirmed at 00:30 IST on the 1st counts in the new month.
  - `app.incentive_actuals()` equals `app.target_actuals()` for every person of company 3, in June 1996 (kW on a lead counted once) and in the current month. The orders it returns match R1's count and kW sum.
  - No accrual without a rule; nil accruals for no target and for short of the first slab.
  - A month closes once, including with two runs at once; a month that has not ended is refused.
  - A part is released only by its order's `finance.order.paid` (raised through TC3's own `finance.recon.link`), and once when the event is delivered twice. It is withdrawn by `finance.order.unpaid` (through TC3's `finance.recon.unlink`) and released again by the next full payment.
  - An order settled by a credit note releases nothing, staff or partner.
  - A partner's commission is copied once and released only when TC3 released it.
  - HR's cancel by hand works only for a partner's accrual a credit note settled.
  - A cancelled order cancels only its own part not yet released.
  - HR confirms a month once.
  - Rules: publish and archive; a past month refused; release on payment refused for calls; repeated slabs refused.
  - Every command has its denied, wrong-company and happy-path cases.
- `packages/db/tests/security/incentives.test.ts`, 31 tests:
  - every role key, on both pools; a person's own rows; another company; the reporting role; no context;
  - no request role writes; append-only even to the owner; the machine's order of rows and the payee and amount it carries;
  - `hr.incentives.process` held by no person or agent role, and none may hold it;
  - a person reaches no platform definer, the platform no HR definer, an agent neither; the internal helpers are executable by no role; `app.target_actuals()` still refuses the platform.
- Additions to existing tests: the machine's fixture and three guard refusals (`machines.test.ts`), the four tables in the role × company matrix, the catalogue's subscribed list, the `enum-sync` pairs, the refusal sweep's nine inputs, and `NARROWER`.

**Checks run** (all through `tools/integration/heavy.sh`):
- `pnpm --filter <ws> typecheck` for contracts, db, domain and web: clean.
- `pnpm exec eslint --max-warnings 0` on `packages/contracts`, `packages/db`, `packages/domain`, `apps/web/src/workers` and `apps/web/src/screens`: clean, after two fixes in the domain test.
- Unit tests:
  - contracts: 27 files, 349 tests passed;
  - db: 16 files, 198 tests passed;
  - domain: `src/command`, `src/state-machines` and `src/hr` passed after the fixes (`refusal-coverage` and `event-emitters` included). The whole domain unit run before those fixes: 3 failed, 3,505 passed. All three failures are now fixed.
  - web: 190 files, 1,399 passed, 1 skipped.
- `pnpm test:security`:
  - db: 86 files, 2,679 tests passed;
  - domain: 140 files, 2,070 passed and 1 failed. The failure is J9's race test `visits.test.ts` ("takes one of two picks of different places made at once"). Run alone with `incentives.test.ts`, both files passed (50 tests). It is not HR3's.
  - web (`pnpm --filter web test:security`, run on its own because turbo stopped after the domain failure): 52 files, 595 passed, 2 skipped.
- `pnpm format:check` on the changed files: clean.
- Not run yet (the screens' stage): `copy-lint`, the whole-repository `pnpm lint`, `build`, `js-budget` and the journeys. Only the error sentences and labels are in `en.json` so far.

**Decisions the brief did not settle, or where I had to differ from it:**
1. **Where `finance.order.unpaid` is emitted (TC3's file).** The brief asked for one block in `settleOrder()`. `event-emitters.test.ts` refuses an emit outside a command's own source, and `settleOrder()` and `undoLink()` sit before the first command. So:
   - `undoLink()` notes the order (`noteOrderUnpaid()`) when the undo leaves owing an order that owed nothing;
   - `finance.recon.match` and `finance.recon.unlink` each call `emitOrdersUnpaid()` once at the end;
   - the helper lives in `packages/domain/src/finance/order-unpaid.ts`;
   - in TC3's file that is one import and three HR3-marked lines; the catalogue's `emittedBy` names both commands.

   The condition is wider than "a receipt had paid it in full": it also fires for an order a credit note completed. The worker withdraws only what a payment released, so in that case it moves nothing.
2. **The workers act on the order as it stands, not on the event alone.** A release needs the order paid by receipts now. A withdrawal needs it not paid now. A partner's copy follows TC3's `released_at`. Events delivered twice or out of order (TC3 can emit paid and unpaid in one transaction) therefore end where the order is. `released_on_event` still applies each event once.
3. **A part whose order is already paid at the close is released at the close.** Its confirming event came before the accrual existed. That release row has no `released_on_event`.
4. **A copy that arrives late.** If TC3 has already released the commission, or S2 cancelled it, before the copy arrives, the copy is released or cancelled in the same transaction. The release records the copy event's id.
5. **A partner's month** is the month in India the commission was recorded.
6. **"Two roles with rules on the same metric" cannot happen.** `user_entity_roles` is unique per person and company, so a person holds one role per company, and a rule is per company, role and metric. I built no "not applied" outcome. If a person could later hold several roles, `planClose()` is where it would go.
7. **Nil accruals.** A person holding the rule's role gets one nil accrual for "no monthly target" or "short of the first slab", so the statement can say why. A month with nothing counted pays nothing even when a slab starts at 0 %.
8. **A rule starts this month or later, never in a month that has begun before.** The brief said "never a month already closed"; this is stricter. With it, a new rule never pays back in time. The daily job will close the months from a company's earliest rule onwards.
9. **Rounding.** Units are kept in thousandths: an order's kW to three decimals, the month's kW as R1 rounds it to two. Amounts round half-up to the paisa. In the split, each order's cumulative paise is rounded down and the last order takes the remainder, so the parts always sum to the accrual.
10. **The cancel by hand is held in two places,** the machine's guard and the definer. Only a partner's accrual whose order owes nothing and was not paid by a receipt can be cancelled. Cancelling a released one is refused by the machine.
11. **Who reads `incentive_closes`:** every reader of a statement, since a close row carries no figure.
12. **Local database.** To re-apply my own two migrations after editing them (they are not on `main`), I removed the four HR3 tables and their two `drizzle.__drizzle_migrations` rows from this slot's own database with a local, untracked script, then migrated again. I touched nothing else in the database.
13. **DATABASE §6.8 cites "Built (0336, 0337)"**, because `data-docs.test.ts` requires the creating migration's number there. The lead renumbers at the merge.

**Still to build (after this check):**
- The daily job: the route `/api/v1/workers/hr/incentives/close`, the `incentive-close` entry in `JOB_SCHEDULES` (`0 19 * * *`), and its worker test.
- The queries `listIncentiveMonth` and `readIncentiveStatement`, with `reader-parity` and `EXPLAIN (ANALYZE)` evidence for both and for the close's reads.
- The partner name and phone definer.
- The two screens, the menu entries, the copy and the button keys.
- The journeys.
- The retention line.
- The design's "Built (HR3)" record and the DATABASE §4.1 definer rows.

### 02-12-2026, done (lead's cloud session, slice builder)
Picked up from the early check (`8b1295599`), as the lead's note said. Everything the early check listed as still to build is built, and all 13 early-check decisions stand. Skills: `add-table` and `add-command`, as before.

**What was added since the early check:**
- **The daily close:**
  - `apps/web/src/workers/incentive-close.ts` (`runIncentiveClose()`): every live company in turn, as `system:workers`. Each month that has ended and is not closed is closed through `hr.incentive.close`, oldest first, at most 12 a company per run (`INCENTIVE_CLOSE_MONTHS_PER_RUN`), within a 40-second budget.
  - The route `/api/v1/workers/hr/incentives/close` (`nightlyWorkerRoute`).
  - `INCENTIVE_CLOSE_PATH`; `JOB_SCHEDULES['incentive-close'] = '0 19 * * *'`; the QStash route entry (3 retries).
  - The contracts `IncentiveCloseWorkerBody` and `IncentiveCloseWorkerResponse`.
  - The schedule and check-in tests now count 16 jobs.
  - `app.incentive_months_due()` is now also granted to `app_reader`: the job reads it on the read-only pool, as FN3's job reads its due list.
- **Reads** (`packages/domain/src/queries/hr/incentives.ts`), all under the viewer's own rights, on both pools:
  - `listIncentiveMonths`;
  - `listIncentiveMonth`: a company's payees of a month, keyset by payee, each with earned, released, waiting and taken back;
  - `readIncentiveStatement`: one payee's lines, each with metric, target, actual, slab, rate, units, order number, state, release rule and "Settled with a credit note";
  - `listIncentiveRules` (`hr.incentive.manage`);
  - `incentiveMonthsDue`, the job's read.
  - Two definers added to `0337`, both granted to `app_user` and `app_reader` and on the reader definer list:
    - `app.incentive_payees()`: a person's name and leaving day go to themselves and to HR and the Executive. A partner's name and first contact's phone go only to `hr.incentive.manage`, with whether the reader reads that customer's record; the statement shows the full phone only then, the last four digits otherwise.
    - `app.incentive_accrual_details()`.
- **Screens:**
  - HR › Incentives (`/hr/incentives`, `hr.incentive.read` own or `hr.incentive.manage`). The closed months, newest first. HR and the Executive see the month's people and partners with their totals, open a statement, confirm the month (dialog) and cancel a credit-note-settled partner commission (dialog with reason). Everyone else sees their own statement, whatever `?payee=` says.
  - HR › Incentive rules (`/hr/incentive-rules`, `hr.incentive.manage`). Every version with its slabs, newest first. A publish dialog with a slab editor (the remove button sits in the field's `actions`). A stop dialog from a month. The empty state says no rule is set until the policy is given.
  - Supporting files:
    - `apps/web/src/actions/incentives.ts`;
    - `apps/web/src/screens/incentives.ts` (address helpers);
    - `nav.ts` (two HR entries);
    - the `incentives` namespace in `en.json` (and `/hr` in `client-namespaces.ts`);
    - five button keys in `copy-lint.config.json`;
    - the browser's contract values (`contract-values.ts` and its test).
  - Month and role names are worked out on the server, so the `/hr` scope does not carry `stockValuation` or `roles`.
- **Journeys:**
  - `apps/web/e2e/incentives.spec.ts`, seeded by `apps/web/e2e/setup/incentives.ts` (registered in `seed.ts`, typed in `support/users.ts`).
  - The seed gives company 1 a rule for the Lead Converter's role (orders, flat, released on payment, from June 2025) and her monthly target. Per project, it gives a 2025 month with two of her orders: one waits; the other is paid in full by a receipt Accounts link through TC3's `finance.recon.link`, and its part is released on the `finance.order.paid` that link emits.
  - (1) HR publishes an orders rule released on payment, for a role of each project's own, so the three projects never publish the same rule at once. HR then reads the converter's statement: one order Waiting, one Released, and the totals.
  - (2) The converter sees her own statement, no month list of the people, her own statement again when another payee is asked for by address, and no rules screen.
  - Each has an axe check and `snap` calls. I made no baselines.
- **JS budgets** (`apps/web/js-budget.json`, a checks file, so it needs `checks-ok`):
  - `/hr/incentives` (measured 237.6 kB) and `/hr/incentive-rules` (237.7 kB), each at 250.
  - The shell's two new menu entries pushed four pages over their budgets by 0.1 to 0.4 kB. I raised each by 1 kB with the reason: `/inventory/hubs` (249.2), `/admin/integrations` (247.2), `/inventory/serials/[id]` (245.4), `/converting` (213.1).
- **Documents:**
  - DATABASE §4.1: the HR3 definer rows; `app.target_actuals()`'s row notes 0337.
  - DATABASE §7: the retention line for pay records (kept, nothing removed until the CA gives FIN-2's period; proposed 8 years). The same sentence is in the workshop pack's FIN-2.
  - API §3.6 (the route), ARCHITECTURE §6 (the schedule), and the design's **Built (HR3)** record in phase5 §8.3.
  - `pnpm db:docs` and `machines:docs` re-run: no further change.

**Tests added since the early check:**
- `packages/domain/tests/commands/incentives.test.ts`: 4 more (31 in all). HR pages through April 1996's payees, each once, with the person's totals (earned ₹100, released ₹50, waiting ₹50; the cancelled part left out). A person reads only their own month and statement (orders, states, release rule, order numbers, one "settled with a credit note"); a colleague's comes back empty and unnamed. A partner is named only to HR. An agent and another company's HR are refused.
- `packages/domain/tests/queries/reader-parity.test.ts`: the four reads, for every caller on both pools.
- `apps/web/tests/incentive-close.test.ts`: 6. The signature refusals, a non-empty body refused for good, a signed call done, and a run with no time left.
- The two new definers and the months-due grant on the reader definer list of `grants.test.ts`, plus the schedule and check-in counts and the contract values.
- The journeys: 3 tests in each of the three projects.

**Checks run** (all through `tools/integration/heavy.sh`):
- `pnpm format:check`: "All matched files use Prettier code style!"
- `pnpm lint` (the whole repository): no findings.
- Typecheck of contracts, db, domain and web: clean.
- `pnpm copy-lint`: "catalogues and templates are clean".
- Unit tests:
  - contracts: 27 files, 349 passed;
  - db: 16 files, 198 passed;
  - domain: 137 files, 3,508 passed;
  - web: 190 files, 1,399 passed, 1 skipped.
- `pnpm test:security`, on this slot's database. It was empty when the lane started and was migrated and seeded fresh, so the migrations apply cleanly on a fresh database.
  - **db:** 86 files, 2,678 passed and 1 failed: `alert-counts.test.ts` ("counts failed and waiting rows…") hit a duplicate `agent_configs_scope_unique` key for `agent:copilot` in company 3. Its insert collides with a row the journeys' seed (`e2e/setup/copilot.ts`) left in this same database. That run came after the seed; the early check's run before any seed passed all 2,679. It is not HR3's; worth a look as a follow-up, since a suite run after the journeys' seed fails.
  - **domain** (`pnpm --filter @shakti/domain test:security`): 140 files, 2,074 passed and 1 failed. The failure was my own partner test, which assumed the partner was on the first page; with every role holder of company 3 a payee, it was not. I fixed it to page through: alone, 31/31 pass. J9's `visits.test.ts` race case passed in this run.
  - **web** (`pnpm --filter web test:security`): 53 files, 601 passed, 2 skipped.
- `pnpm build`: passed.
- `pnpm --filter web js-budget`: passed after the budget changes above. The first run named the two new pages and the four shell pages.
- Journeys: `pnpm --filter web e2e:seed && pnpm --filter web exec playwright test e2e/incentives.spec.ts --ignore-snapshots`: 28 passed. The first run failed axe on the payees' name links (the `text-primary` colour had too little contrast); they now use `text-accent-text`, as other grids do.

**`EXPLAIN (ANALYZE)` under RLS.** The spike `packages/domain/tests/spike/incentives-explain.ts` fills the database with 2,000 people of company 2, 24,000 accruals and 12,000 releases.

| Read | Plan | Time |
|---|---|---|
| `listIncentiveMonth`, HR, first page of payees | bitmap on `incentive_accruals_month_idx` (entity, month) | 2.2 ms |
| `listIncentiveMonth`, HR, a later page | the same index | 1.3 ms |
| `listIncentiveMonth`, a person, their own month | the same index | 1.0 ms |
| `readIncentiveStatement`, a person | index scan on `incentive_accruals_month_idx` (entity, month, user) | 0.09 ms |
| `listIncentiveMonths` | seq scan of the 12 closes | 0.06 ms |
| Close: the rules in force | `incentive_rules_in_force_idx` | 0.12 ms |
| Close: role holders and their targets (2,003 people) | `user_entity_roles` by role and entity, `targets_subject_idx` per person | 5.5 ms |
| Close: `app.target_actuals_figures()` for 2,000 people | | 7.3 ms |

Each movement's newest state is found on `incentive_accruals_movement_unique`.

**Decisions taken in this stage:**
1. **What earned, released, waiting and taken back mean.** They are the month's earned accruals as each stands now, cancelled ones left out. HR4's "released in the month" is a separate read by `created_at`, served by `incentive_accruals_moved_idx`, and is HR4's to write.
2. **A payee the reader may not read** comes back as an empty, unnamed statement, not a refusal. The page shows a person their own statement, whatever is asked.
3. **Month names and role names** come from the server's catalogue (`stockValuation.months`, `roles`) and are passed to the screens.
4. **The publish dialog** defaults to the Lead Converter's role, orders, flat and released on payment. These are form defaults only; nothing is seeded.
5. **The journeys' seed** writes its 2025 rule and target past the commands, as the table owner, because a rule from a past month is refused by design. It closes the month through `hr.incentive.close`, pays through TC3's `finance.recon.link` and releases through `hr.incentive.release`.

**For the lead and the owner at the merge:**
- `apps/web/js-budget.json` is a checks file, so the pull request needs `checks-ok`.
- The QStash schedule `incentive-close-<env>` on dev and staging (`/api/v1/workers/hr/incentives/close`, `0 19 * * *`).
- The event URL groups `evt-finance.order.paid`, `evt-finance.order.unpaid` and `evt-sales.commission.accrued` are made by the app itself on the first event (DEPLOY §2).
- The Linux baselines for `incentive-rule-publish`, `incentive-statement-hr` and `incentive-statement-own` are the integration prep's to make.
- Follow-up (not HR3's): `alert-counts.test.ts` collides with the journeys' seed when both use one database.

### 02-12-2026, fixes (lead's cloud session, slice builder)
The one fix round: H1, M1 to M4 and L1 to L3, every one, as the lead marked them. The slot's database (now on 54332) was empty: it was migrated and seeded first. Skills: none newly loaded (the fixes change no table and add no command).

**What changed, by finding:**
- **H1, the payee lookup.** `app.incentive_payees()` now answers only a payee of the request's company:
  - a person only with an accrual in that company's ledger;
  - a referral partner only with an accrual there and an `account_entities` link to the company;
  - it returns `phone` (the whole number, only when the reader reads the partner's customer record) and `phone_last4`, never the whole number otherwise. The old `phone_readable` column is gone.
  - `readIncentiveStatement` names a payee only when the statement has lines the reader reads.
- **M1, "paid" is TC3's rule.** A new internal helper, `app.incentive_order_settlement(order)`, answers what last left the order owing nothing:
  - `receipt` (TC3's `finance.order.paid` moment), `credit_note`, or null;
  - null when the order is cancelled, owes something, has no milestone paid, has a cancelled milestone left owing, or had a milestone waived after its newest standing payment (the waiver, not a link, is what left nothing owed).
  - `app.incentive_order_paid()` is now `settlement = 'receipt'`. "Settled with a credit note" (statement, HR's cancel by hand, its facts) is now `settlement = 'credit_note'`, so a waiver is never offered for cancelling.
- **M2, the order's lock.** A new internal helper, `app.incentive_lock_orders(orders)`, locks the orders `for share` in order of id, in a statement of its own, before the order's payment is read.
  - TC3's `app.recon_link()` and `app.recon_undo()` lock the voucher, then the order `for update`. HR3 locks no voucher, so it takes the order's lock in the same order and never holds what TC3 waits on first.
  - The definers that read payment and are now `volatile` so the read after the lock sees what a link or undo committed:
    - `app.incentive_orders_paid()` (the close);
    - `app.incentive_order_facts()` (the release, withdraw and cancel workers);
    - `app.incentive_commission_facts()` and `app.incentive_copy_partner()` (the copy);
    - `app.incentive_accrual_facts()` and `app.incentive_cancel()` (HR's cancel).
  - `app.incentive_move()` and `app.incentive_close_record()` lock again before checking.
  - `app.incentive_close_record()` also checks that the releases it is given are exactly the earned parts of order-paid rules whose order is paid now, both ways. A mismatch is refused as a concurrent change (`incentive_accrual_moved`, now in the close's `constraintReasons`).
  - With `for share`, S2's cancel of an order also waits for the close, so a close no longer accrues an order cancelled meanwhile.
- **M3, months from a partner's commission.** `app.incentive_months_due()` starts from the earlier of the company's first rule and its first referral partner copy (`least()`), so partner statements and HR's cancel by hand are reachable with no staff rule.
- **M4, targets as they stood.** The close reads a monthly target only if it was set before the month ended in India (`set_at < next month's start, IST`).
- **L1, an event moves an accrual once.** `app.incentive_order_facts()` answers each accrual's `events` (`released_on_event`). The release and withdraw commands leave out an accrual that this event has already moved, so a repeated event no longer hits `incentive_accruals_event_unique`.
- **L2, one failed month never stops the run.** `runIncentiveClose()` catches each month's failure, logs `hr.incentives.close_failed` (ids and month only), counts it, and goes on with the company's next month and the next company.
  - The response has a new `failed` count (`IncentiveCloseWorkerResponse`).
  - The close and the months-due read are now injectable (`closeMonth`, `monthsDue`) for the test.
- **L3, the missing tests:** see below.

**Files:**
- `packages/db/migrations/0337_hr3_incentives_rls.sql` (only this slice's own migration; no number changes);
- `packages/domain/src/commands/hr/incentives-close.ts`, `incentives-moves.ts`, `incentives-shared.ts`;
- `packages/domain/src/queries/hr/incentives.ts`;
- `packages/contracts/src/hr/incentives.ts` (`failed`);
- `apps/web/src/workers/incentive-close.ts`;
- the journeys' seed `apps/web/e2e/setup/incentives.ts` (its target's `set_at` is now 1 June 2025, as M4 requires);
- the spike `packages/domain/tests/spike/incentives-explain.ts` (the target read with `set_at`, the partner month, the payee check);
- documents: DATABASE §4.1 rows, SECURITY §3.3 row and the HR3 paragraph, API §3.6, and the design's Built (HR3) record.

**Tests added:**
- `packages/domain/tests/commands/incentives.test.ts`: 10 more (41 in all), on months of 1995 and 1996 the file owns. Its clean-up now covers 1995, and its target helper sets `set_at` to the month's start.
  - paid is TC3's rule (M1, L3):
    - a receipt and then a waiver never pays the order, and no `finance.order.paid` is emitted;
    - a waiver and then a receipt pays it, as TC3 does;
    - an order with every milestone waived never pays;
    - two orders paid by receipts before the close are released at the close (`release` row with no event);
    - the copies of the waived orders' partners stay accrued, HR's cancel of them is refused (`incentive_cancel_not_settled`), and the statement does not mark them as settled with a credit note;
    - a credit note and then a receipt paying the rest releases the staff part and the partner's copy;
    - events out of order: an unpaid event before the paid one withdraws nothing, and a paid event delivered again before its unpaid one moves nothing;
    - the first paid event delivered again after a withdrawal and a new payment moves nothing and fails nothing; the new event releases the part. The ledger reads accrue, release (E1), withdraw (U1), release (E2).
  - the order's lock (M2), two race tests, each held 800 ms:
    - a close started while a receipt's link is under way (TC3's own `app.recon_link()` in an open transaction of Accounts) waits, then releases the part at the close;
    - a TC3 link started while a worker holds `app.incentive_order_facts()` waits, and its `finance.order.paid` then releases the part.
  - the close's inputs:
    - M4: a lower target set after the month ended changes nothing (`below_slab`, target 2);
    - M3: a partner commission in June 1995, before any staff rule, makes `incentiveMonthsDue` answer `1995-06`, and HR reads the closed month and the partner's statement.
  - H1:
    - HR is answered nothing for a customer that is no payee, a person with no accrual in the company, or a company-3 partner asked for company 1;
    - the statement for such a customer is empty and unnamed;
    - a partner's whole number goes to the Executive (who reads the customer), and only its last four digits to the HR Admin.
- `packages/db/tests/security/incentives.test.ts`: the person-refusal list now also covers `app.incentive_orders_paid()` and `app.incentive_commission_facts()`. The no-role list now also covers `app.incentive_order_settlement()` and `app.incentive_lock_orders()`. Still 31 tests.
- `apps/web/tests/incentive-close.test.ts`: 1 more (7). Company 1's two months fail, its second month is still tried, and every later live company is asked for both of its months (`failed: 2`). The budget test now expects `failed: 0`.

**Checks run** (all through `tools/integration/heavy.sh`, on this slot's database):
- `pnpm db:migrate` and `pnpm db:seed` on the empty database: applied.
- Typecheck of contracts, db, domain and web: clean.
- `pnpm exec eslint --max-warnings 0`, clean for each of: `packages/domain`, `packages/db`, `packages/contracts`, `apps/web/src/workers`, `apps/web/tests`, `apps/web/e2e`.
- `pnpm format:check`: it named the domain test file; formatted, then "All matched files use Prettier code style!".
- Unit tests:
  - contracts: 27 files, 349 passed;
  - db: 16 files, 198 passed;
  - domain: 137 files, 3,508 passed;
  - web: 190 files, 1,399 passed, 1 skipped.
- `pnpm test:security` (whole, exit 0):
  - db: 86 files, 2,679 passed;
  - domain: 140 files, 2,085 passed;
  - web: 53 files, 602 passed, 2 skipped.
  - The domain file `incentives.test.ts` also passed twice more on its own, on the same database (41/41 each), so it can run again on the same database.
- `pnpm build`: passed. `pnpm --filter web js-budget`: "Every page is within its budget (104 pages)".
- Journeys: `pnpm --filter web e2e:seed && pnpm --filter web exec playwright test e2e/incentives.spec.ts --ignore-snapshots`: 28 passed.
- `pnpm lint` (the whole repository): no findings (exit 0).

**`EXPLAIN (ANALYZE)`**, from the spike (2,000 people of company 2, 24,000 accruals and 12,000 releases):

| Read | Plan | Time |
|---|---|---|
| `listIncentiveMonth`, HR, first page | bitmap on `incentive_accruals_month_idx` | 2.2 ms |
| `listIncentiveMonth`, HR, a later page | the same index | 1.3 ms |
| `listIncentiveMonth`, a person | the same index | 1.1 ms |
| `readIncentiveStatement`, a person | index scan on `incentive_accruals_month_idx` | 0.09 ms |
| Close: the people and their targets as they stood at the month's end | `targets_subject_idx`, now with `set_at` in the index condition | 5.6 ms |
| Close: `app.target_actuals_figures()` for 2,000 people | | 7.2 ms |
| Months due: the first partner copy | `incentive_accruals_partner_idx` | 0.08 ms |
| `app.incentive_payees()`: the person's ledger check | `incentive_accruals_user_idx` (user, entity) | 0.17 ms |

**Decisions the review and the lead's note did not settle:**
1. **A waiver before the paying receipt counts as paid; one after it never does.** This matches TC3: `app.recon_link()` releases, and `finance.order.paid` is emitted, when a receipt's link leaves the order owing nothing, whatever was waived earlier. "After" is measured by `waived_at` against the newest standing payment's `created_at`. A cancelled milestone left owing blocks "paid" outright; FN1 cancels milestones only when it cancels the order.
2. **A credit note's settlement is the same test with the newest standing payment a credit note's.** A credit note followed by a waiver is therefore not "settled with a credit note", and HR cannot cancel it by hand. It waits like any other order a waiver left owing nothing.
3. **The lock is `for share`, not `for key share`.** `for key share` would let S2's cancel update the order under a close that is checking the order was not cancelled. `for share` also makes an ordinary update of the order wait the few milliseconds an HR3 move takes.
4. **A deadlock remains possible but is broken by Postgres.** TC3's `finance.recon.match` links a batch of vouchers in one transaction, locking their orders in voucher order, while the close locks a month's orders in id order. Both would have to touch two of the same orders at 00:30 IST. Postgres then refuses one side (`40P01`, a conflict). A failed close is retried the next day (L2). A failed match is retried on its next run.
5. **The close's release check is both ways and refuses as a conflict, not a validation failure.** With the lock held from the payment read to the record, a mismatch means another writer bypassed the lock, so trying again is the right answer.
6. **L2 catches per month, not per company.** A company's later months still close when an earlier one fails. Months are independent: each is a close of its own, and a month's figures do not depend on the one before.
7. **Re-applying 0337 locally.** The function bodies changed after the first migrate. As in the early check, I removed the four HR3 tables, their `app.incentive_*` functions and the two `drizzle.__drizzle_migrations` rows from this slot's own database, with a local, untracked script, then migrated again. Nothing else in the database was touched.

**For the lead:** nothing new at the merge beyond the done report's list. `js-budget.json` is unchanged in this round.

## Review

### 02-12-2026, slice reviewer (seat, Opus 5.5 at high), reviewed at `5de0879e9`
One high finding blocks the merge (H1). The four medium findings touch the release rule, the close's inputs and the screens' reach; the lead decides whether they go in the fix round or become follow-ups.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Evidence |
|---|---|---|---|---|---|---|
| H1 | high | `0337_hr3_incentives_rls.sql` 966-995 (`app.incentive_payees()`); `queries/hr/incentives.ts` 277-281 (`readIncentiveStatement`) | The partner branch answers **any** `accounts` id to a holder of `hr.incentive.manage`: no check that it is a referral partner, that it has a ledger row, or that it is a customer of the request's company (`account_entities`). The full primary phone is in the definer's answer; only the query drops it. The person branch likewise names any user id, with their leaving date, to `hr.incentive.read:all`. `readIncentiveStatement` passes the payee from the address (`?payee=partner:<id>`) straight in, whether or not the payee has a row. | An HR Admin opens `/hr/incentives?company=1&payee=partner:<any customer id>` and the statement shows that customer's name and the last four digits of their phone, for a customer of another company. Reproduced on this slot: an HR Admin request for company 1 got "Incentive test customer" (company 3 only, not a partner) from the definer, while `select … from accounts` in the same request returns 0 rows. | In the definer, answer a partner only `where exists (select 1 from public.incentive_accruals x where x.partner_id = a.id and x.entity_id = p_entity)`, and a person only with a ledger row or a role in `p_entity`. Return the phone already masked unless `phone_readable`. Name the payee in `readIncentiveStatement` only when it has rows. Add a security test with an account that has no ledger row and one from another company. | confirmed (reproduced) |
| M1 | medium | `0337` 318-329 (`app.incentive_order_paid()`), 864-866 and 1017-1019 (the credit-note test) | "Paid by receipts" and "settled by a credit note" are both worked out from the balance, which a waiver (`finance.milestone.waive`) or cancelled milestones also bring to zero. TC3 releases only when a receipt link leaves the order owing nothing. | (a) A receipt pays milestone 1 and the Executive waives milestone 2. `incentive_order_paid()` is now true. If the waiver came before the close, the staff part is released at the close; if after, it waits for ever (`finance.milestone.waived` is not subscribed, so nothing moves it). The partner's commission on the same order is never released. One order, three outcomes, depending only on timing. (b) An order with every milestone waived and no payment shows "Settled with a credit note", and HR may cancel the partner's commission as one a credit note settled. | Decide with the lead whether a waiver counts as paid. Then make one test serve the close, the workers and TC3: for example, paid only when the payment that brought the balance to zero was a standing receipt and no milestone was waived after it. Label a line "settled with a credit note" only when a standing credit-note payment exists. Add a test for each case. | confirmed (code read end to end) |
| M2 | medium | `commands/hr/incentives-close.ts` 130-175; `0337` 524-596, 712-751, 675-695 | The paid test and the write are not serialised with TC3, which locks the order `for update` in `app.recon_link()` and `app.recon_undo()`. HR3 never locks the order. | (a) The close reads `app.incentive_orders_paid()` (not paid). A receipt link then commits and emits `finance.order.paid`. Its worker runs before the close commits, sees no accrual and moves nothing. The close then commits the part as `accrued`. Nothing ever releases it: no event comes again, there is no sweep, and no release by hand. (b) The release worker passes `app.incentive_move()`'s paid test. An unlink commits, and its `finance.order.unpaid` worker sees `accrued` and withdraws nothing. The release then commits on an order that owes. (c) The same between `copy_partner` and TC3's release. | Take `select 1 from public.sales_orders where id = … for share` before deciding, in `app.incentive_close_record()` (deciding the releases at the close inside the definer under that lock), `app.incentive_move()` and `app.incentive_copy_partner()`. A link or unlink then waits for HR3's commit, and its event's worker sees the committed accrual. | plausible (a narrow window, but money is lost for good) |
| M3 | medium | `0337` 451-472 (`app.incentive_months_due()`) | Months are closed only from a company's earliest **staff** rule. With no rule, which is how the engine ships until HR-3, `generate_series(null, …)` yields no month. No month closes, `listIncentiveMonths` is empty, and the screen says no month has been worked out. | The copied referral commissions (point 1), the "Settled with a credit note" list and HR's cancel by hand (point 6, question 1 (a)) cannot be reached on the screen. If question 2 is answered as a partner rule in Settings › Pipelines, HR never sees those statements. | Start from the earliest of the first rule's month and the first partner accrual's month (`incentive_accruals` with `partner_id`). Or list months that hold partner accruals as well. Add a test with no staff rule. | confirmed (code read; `generate_series` with a null start yields no row) |
| M4 | medium | `0337` 403-411 (targets in `app.incentive_close_facts()`) | The close reads each target as it stands **at the close** (`t.starts_on <= p_month`, newest by `starts_on`, then `set_at`), not as it stood during the month. R1's `sales.target.set` accepts any past period start (`set-target.ts` checks only `isPeriodStart`). | After a month ends and before it closes (30 minutes normally; days when the job fails or catches up, up to 12 months a run), a team lead sets a lower monthly target for the ended month, and the close pays that month at a higher slab. Pay changes after the fact: what the lead asked be ruled out for rules. | Count only targets set before the month ended (`and t.set_at < (p_month + interval '1 month')::timestamp at time zone 'Asia/Kolkata'`), and add a test. | confirmed (code read) |
| L1 | low | `commands/hr/incentives-moves.ts` 48-73 with `incentive_accruals_event_unique` | A release does not skip an accrual this event has already moved. | `finance.order.paid` E1 is delivered again after the part was withdrawn and a later receipt paid the order, before that receipt's event arrives. The move hits the unique index (23505), which is not in `constraintReasons`, so the worker fails and QStash retries until the later event lands. It ends right, with error noise or a dead letter. | Leave out accruals that already have a row for this event (in `app.incentive_order_facts()`, or by filtering in the command). | confirmed (code read) |
| L2 | low | `workers/incentive-close.ts` 55-90 | There is no per-company catch: one company's failed close throws out the whole run, and the next run starts again at company 1 with the oldest month. | A month that fails every time in one company stops every later company's close, every day. | Catch and log per company, count it, and carry on. | plausible |
| L3 | low | `tests/commands/incentives.test.ts` | Tests are missing for: a release at the close (the `releases` branch of `app.incentive_close_record()`, never exercised with released > 0); events out of order (unpaid before paid, and paid delivered again after a withdrawal); a credit note first and then a receipt completing the order (which must release); and H1's payee lookup. | A regression in these paths passes CI. | Add the four cases. | confirmed |

**Checked and found sound:**
- **Data isolation:** the four tables are in `ENTITY_TABLES` with fixture rows and matrix rules, and RLS is forced on them. Policies fail closed with no context and grant `app_reader`. Nothing is granted to `readonly_reporter`. No request role inserts or updates (`NARROWER`, `grants.test.ts`), and there are append-only triggers plus the close and movement guards. The ledger is read by its person, and by holders of `hr.incentive.read:all` or `hr.incentive.manage`, on both pools. Agents, team leads, Accounts and the platform read nothing.
- **Definers:** each checks the caller in its body (`app.incentive_caller()`, platform or person, plus `request_is_person()`), sets `search_path = ''` and is revoked from `public` and `readonly_reporter`. The helpers (`target_counted_orders`, `target_actuals_figures`, `incentive_order_paid`, `incentive_insert_movement`, `incentive_caller`) are revoked from `app_user` and `app_reader` too.
- **Shared functions:** `app.platform_only_permissions()` equals J9's thirty keys plus `hr.incentives.process`. `app.target_actuals()` keeps 0127's checks word for word, and the moved counting means the same thing (first order of each lead for kW, `round(…, 2)`; only an `id` tie-break added).
- **The release rule:** a staff part is released only on its order's paid test, and a partner's copy only on TC3's `released_at`. A credit note completing the order releases nothing (tested). `finance.order.unpaid` withdraws only parts of rules released on payment, and partner copies whose `released_at` TC3 cleared. A repeated event moves nothing twice (state check plus `(accrual_id, released_on_event)`). Out-of-order events end where the order stands. The withdrawal emit in TC3's file is three marked lines plus an import, emitted by the command.
- **The close:** the month closes once (`on conflict do nothing` on the unique key; two at once tested). A month not yet ended is refused in both TS and SQL. A rule is refused before this month in India, so a closed or ended month never gets a rule. The newest version in force is used, and archived versions pay nothing.
- **Money and rounding:** amounts are worked in paise and stored as `numeric(14,2)`. `slabAmount()` rounds half up. `splitByOrder()` floors each running total and gives the last order the remainder, so the parts are never negative and always sum to the paisa (2,000-case seeded check). There is no discount, price or tax in the slice.
- **Commands:** the HR commands are `peopleOnly`, and the platform's are on `hr.incentives.process` (held by `system:workers` alone; no role may hold it). Denied, wrong-company and happy-path tests exist. Audits carry ids, states, the month and counts, never an amount, rate or slab. Events carry ids only. All nine inputs are in the refusal sweep.
- **Web:** reads go through named `executeQuery()` and writes through `executeCommand()` with idempotency keys. `screenAccess(navRequires())` is on both pages, and the own-reader path ignores `?payee=`. Browser code imports types only from `@shakti/contracts`. The route uses `nightlyWorkerRoute` and opens nothing at import.
- **Copy and layout:** the strings are in `en.json`, plain, with button keys listed. The slab remove button sits in `Field`'s `actions`. Axe checks and `snap` calls are in the journeys.
- **Documents:** DATABASE §4.1, §6.8 and §7, SECURITY §3.1 to §3.3, API §3.6, ARCHITECTURE §6 and the Built record match the code.

**Tests I ran** (on this slot's database, each through `heavy.sh`):
- db security `incentives`, `role-entity-matrix` and `grants`: 484 passed.
- domain security `commands/incentives`, `queries/reader-parity` and `security/agent-refusals`: 112 passed.
- domain unit `src/hr`, `src/state-machines` and `src/command`: 2,047 passed.
- contracts `src/events`: 8 passed.
- H1 reproduced with `psql` as `app_user` in a rolled-back transaction.

**Not checked:**
- The journeys (`e2e/incentives.spec.ts`, 3 tests × 3 projects). This session cannot sign in, so I read the spec only.
- The screenshots: no baselines exist yet; the integration prep makes them.
- The whole `pnpm test:security`, `pnpm build`, `js-budget`, and a re-run of the `EXPLAIN` spike. I read the builder's figures; the plans use the stated indexes.

**For the lead:**
- `js-budget.json` also raises four other pages' budgets by 1 kB for the shell's two menu entries, and needs `checks-ok`.
- A rule published during a month, for that month, pays the whole month. The brief allows this ("never a month already closed"); confirm that it is meant.

### 02-12-2026, re-check of the fix round (slice reviewer, Opus 5.5 at high), at `203aa9def`
Read `git diff 2d35fbc9e 203aa9def` (`878941558`, `a52befcab`, `203aa9def`) and the fix report. Every finding is fixed as the review asked, each with a test that fails without its fix. Nothing new blocks the merge.

| # | Status | Evidence |
|---|---|---|
| H1 | Fixed | `app.incentive_payees()` answers a person only with an `accrue` row in `p_entity`'s ledger, and a partner only with an `accrue` row there and an `account_entities` link to `p_entity`. The whole number leaves the definer only when the reader reads the customer; otherwise `phone_last4` alone (`phone_readable` is gone). `readIncentiveStatement` calls the definer only when the statement has lines the reader reads. Tests (`commands/incentives.test.ts`, "a payee is named only when it is a payee of the company"): a customer that is no payee and a person with no accrual give `[]`; a company-3 partner asked for company 1 gives `[]`; the statement for a non-payee is empty and unnamed; the HR Admin gets the last four digits and the Executive the whole number. Each assertion fails on the reviewed definer, which answered any account and any user. |
| M1 | Fixed | `app.incentive_order_settlement()` answers `receipt`, `credit_note` or null; `incentive_order_paid()`, the statement's flag, `incentive_accrual_facts()` and `incentive_cancel()` all use it. Checked against TC3: `settleOrder()` emits `finance.order.paid` only for a receipt link leaving `owed = 0`; `app.recon_link()` releases the commission on the same test; a waiver can only take an open milestone, so it never turns a paid order unpaid, and a milestone is cancelled only with its order (`payment-milestone.ts`), so the "cancelled milestone left owing" branch never disagrees with TC3. Payment ids are UUIDv7, so the same-transaction tie-break follows link order. Tests: receipt then waiver (no event, stays accrued, release moves 0), waiver then receipt (event, released at the close), all waived (no event, not settled by credit note, HR's cancel refused with `incentive_cancel_not_settled`). The old balance-based test released the first and flagged the third, so these fail without the fix. |
| M2 | Fixed | `app.incentive_lock_orders()` takes `for share` on the orders in id order, in a statement of its own, in `incentive_orders_paid()`, `incentive_close_record()`, `incentive_order_facts()`, `incentive_commission_facts()`, `incentive_copy_partner()`, `incentive_move()`, `incentive_accrual_facts()` and `incentive_cancel()`; the reading definers are now `volatile`, so the read after the lock takes a fresh snapshot. Confirmed `app.recon_link()` and `app.recon_undo()` (0325) lock the voucher, then the order `for update`, so HR3 never holds what TC3 takes first. `incentive_close_record()` also checks the releases against the paid parts both ways (`40001`, `incentive_accrual_moved` in `constraintReasons`, mapped to `conflict`). None of the locking definers is granted to `app_reader`, so no read on the read-only pool takes a row lock. Race tests: a close started under an uncommitted `app.recon_link()` ends with accrue and release rows (without the fix the FK key-share wait would still block it, but it would record the part accrued only, so the ledger assertion fails); a link started while a worker holds `incentive_order_facts()` stays pending for 800 ms (without the lock it commits at once, so the assertion fails) and its event then releases the part. |
| M3 | Fixed | `app.incentive_months_due()` starts from `least()` of the first rule's month and the first partner `accrue` row's month (`least` skips a null). Test: a partner commission in June 1995, before any staff rule, makes `incentiveMonthsDue` answer `['1995-06']`, the month closes, HR lists it and reads the partner's one-line statement. Without the fix the first month due is a 1996 rule's. |
| M4 | Fixed | `app.incentive_close_facts()` reads a target only when `set_at < (month + 1 month)` taken as IST midnight. Test: a lower target set after the month ended leaves `below_slab` at target 2 (the reviewed code took the newer target and paid). The journeys' seed and the spike set `set_at` to match. |
| L1 | Fixed | `incentive_order_facts()` answers each accrual's `events`; `moveOrder()` leaves out accruals this event has moved. Test: paid event E1 delivered again after a withdrawal and a new payment moves 0 and does not fail; the ledger reads accrue, release (E1), withdraw (U1), release (E2). Without the filter the repeat hits `incentive_accruals_event_unique`. |
| L2 | Fixed | `runIncentiveClose()` catches each month's failure, logs `hr.incentives.close_failed` with ids and the month (the error object, as `imports.ts` and the other workers log it), counts `failed`, and goes on. `IncentiveCloseWorkerResponse` has `failed`. Test (`apps/web/tests/incentive-close.test.ts`): company 1's two months fail, both are tried, every later company is asked for both, `failed: 2`. |
| L3 | Fixed | The four cases are added: a release at the close (two orders paid before it, `release` rows with no event), events out of order, a credit note then a receipt releasing the staff part and the partner's copy (`moved: 2`), and H1. |

**New findings:** none at critical, high or medium. Nothing low beyond what the fix report already records for the lead: TC3's `finance.recon.match` locks a batch's orders in voucher order while the close locks a month's orders in id order, so the two can deadlock at 00:30 IST; Postgres refuses one side (`40P01`, mapped to `conflict`), the close is retried the next day (L2) and the match on its next run. No money, rate or amount is logged or audited by the fix; nothing is seeded; the row security, the cost and rate permissions, `peopleOnly` and the audit fields are unchanged; months are IST throughout.

**Tests run** (the slot's database on 54346, migrated and seeded fresh, each through `heavy.sh`):
- `pnpm test:security` (whole, exit 0): db 86 files, 2,679 passed (`incentives.test.ts` 31); domain 140 files, 2,085 passed (`commands/incentives.test.ts` 41); web 53 files, 602 passed, 2 skipped (`incentive-close.test.ts` 7).
- `commands/incentives.test.ts` again on the same database: 41 passed.
- contracts unit: 27 files, 349 passed.

**Not checked:** the journeys and the Linux baselines (the lead's prep), `build` and `js-budget` (unchanged in this round), and a re-run of the `EXPLAIN` spike.

**Verdict:** nothing blocks the merge.

## Integration

### Integration prep, 02-12-2026, prep lane (cloud VM, an agent of the lead session, worktree `/home/user/shakti-wt/hr3-incentives`, Postgres 54331, app 3031; `integrate.sh` on 54340): prepped
Took `main` `30060024c` (J7 #359) into the branch from `ec9fd4d95` (saved in `../hr3-incentives-premerge.sha`) with a merge commit, following slice-integration §5: merge commit `4ad308c17`, pushed.
- **Install:** `pnpm install --offline --frozen-lockfile` stopped on missing registry metadata (`ERR_PNPM_NO_OFFLINE_META`, `@anthropic-ai/sdk`); `pnpm install --frozen-lockfile` from the registry worked, as `integrate.sh`'s own install step does. `main` changed `apps/web/package.json` and the lockfile; the branch changed neither.
- **Migrations:** `renumber-migrations.mjs origin/main ec9fd4d95` moved `0336_hr3_incentives` to `0345` and `0337_hr3_incentives_rls` to `0346`, with journal times after `main`'s 0344 (J7's review fixes). `pnpm db:generate` printed "No schema changes, nothing to migrate". `05-database.md`'s sixteen HR3 rows now cite 0345 and 0346 (`main`'s 0336 and 0337 are J6's, left as they were); `pnpm db:docs` ran after that last edit.
- **How the conflicts were settled:**
  - Joined (`merge-union.py`, each hunk read): `screens/audit.ts` (J7's and J6's actions beside HR3's), `workers/events/registry.ts` (J7's `documentsEvent` beside HR3's `incentives`; a blank line put back between the two functions), `enum-sync.test.ts` (J4's checks beside HR3's) and the machine registry (J7's `document_filing`, J4's `project_surya_ghar` and `subsidy_gate` beside `incentive_accrual`).
  - `en.json` and the copy-lint config: their helpers; no key changed by both sides.
  - By hand: `docs/05-database.md` (J6's longer Projects retention line, then HR3's Incentives line), `docs/07-security.md` (the platform-only list is `main`'s with `hr.incentives.process` added; both matrix rows kept) and `js-budget.json` (`main`'s reasons, then the raise below).
  - The migration journal and snapshots and the data documents: `main`'s, then renumbered and regenerated.
- **Redefinitions checked against `main`'s latest:**
  - **`app.platform_only_permissions()`: fixed.** 0346 was J9's list plus `hr.incentives.process`, so it dropped J7's `documents.classify` (`0342_j7_document_collection_rls`, `main`'s latest). 0346 now has J7's list line for line plus `hr.incentives.process`: `diff` against J7's function shows the one added key, and both keys are in `PLATFORM_ONLY_PERMISSIONS`, `PERMISSION_SCOPES` and the system principal's grants. Its comment names J7's migration.
  - `app.target_actuals()`: `main`'s latest is still 0127's; 0346 is the only redefinition.
  - TC3's `app.recon_link()`, `app.recon_undo()` and `app.recon_commission()` (0325) and `settleOrder`: HR3 redefines none of them (it reads TC3's moment through its own `app.incentive_order_settlement()`). FN5's checks and AU1's notice checks (0322): HR3 alters no table but its own four and adds no notice kind. Of the 24 functions `main`'s migrations since the branch point define, `app.platform_only_permissions()` is the only one HR3's migrations name.
  - Foreign keys: HR3's go to `entities`, `principals`, `users`, `commission_accruals`, `referral_partners(account_id)` (no action, as `commission_accruals`' own key; a customer merge refuses a partner's account, 0113) and composite keys to `sales_orders` and its own tables; `main` altered none of those tables since the branch point.
- **Keys used twice:** none. Checked `en.json` and the copy-lint config for raw duplicate keys and repeated list entries, the exported lists of `testing/index.ts`, `permissions.ts`, `system-principal.ts` and the event catalogue, the events registry's keys, the journey users' keys, the job schedules, the menu's ids and links, and the matrix fixture's offsets (HR3 0xf0 to 0xf5; `main`'s new J6 0xa0 to 0xa2, J7 0xd0 to 0xd4, J4 0xd8 to 0xdb).
- **Typecheck right after the merge** (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total`.
- **Part 1** (`install lint format copylint generated typecheck`), on `4ad308c17`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0, `urls_not_on_54340=0`. No Prettier finding.
- **Part 2** (`unit`): `=== INTEGRATION PARTIAL (unit)`, `Tasks: 12 successful, 12 total`, none cached:
  - contracts 349 (27 files); db 200 (16 files); domain 3602 (142 files); web 1415 passed, 1 skipped (194 files);
  - ui 107; tokens 146; copy-lint 17; voice 49; voice-agent 23; tally-connector 68 passed, 1 skipped; field 68 (15 suites).
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`, `Tasks: 4 successful, 4 total`:
  - db 2833 passed (89 files); domain 2151 passed (143 files); web 602 passed, 2 skipped (53 files);
  - `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`): the first run ended `=== INTEGRATION FAILED` on jsbudget alone (audit, build and gitleaks rc=0): four routes 0.1 kB over, `/inventory/stock/[entityId]/[itemId]` 253.3 of 253, `/catalogue` 252.3 of 252, `/admin/integrations` 248.1 of 248, `/admin/activity` 243.1 of 243. The merge caused it: HR3 and J6 (or FN5) had each raised these routes by 1 kB from the same base, and git kept one raise. Each is raised by 1 kB with this run's measure in its reason (`320aa430b`). The second run: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`:
  - audit rc=0 (5 moderate, already reviewed and ignored); build rc=0 (forced, `.env` aside and back); gitleaks rc=0 (21 commits scanned, no leaks found);
  - jsbudget: "Every page is within its budget (107 pages)". **`js-budget.json` is a checks file (`checks-ok`).**
- **Journeys and Linux baselines.** Each project ran on a fresh database (`fresh-db.sh shakti-pg-hr3-incentives 54331`, then `pnpm db:migrate && pnpm db:seed`) with `heavy.sh pnpm --filter web e2e:snap -- --project=<project> --update-snapshots=changed`; a second fresh database then ran the same without updating. No journey failed.

  | Project | Update | Verify |
  |---|---|---|
  | desktop-light | 317 passed, 1 skipped (11.4m): 49 changed, 3 new | 317 passed, 1 skipped (11.0m), nothing changed |
  | desktop-dark | 301 passed, 17 skipped (11.1m): 49 changed, 3 new | 301 passed, 17 skipped (10.1m), nothing changed |
  | phone | 301 passed, 17 skipped (8.8m): 9 changed, 3 new | 301 passed, 17 skipped (8.8m), nothing changed |

  The allowance is an absolute 300 pixels (`maxDiffPixels`), and one menu entry differs by 7,582, so no menu change stays unrecorded under `--update-snapshots=changed`. The pictures are in `5930c42ee`, `229785420` and `6968031cc`; `25f512245` ("test(e2e): hr3-incentives's Linux baselines") names them, since the `wip:` commits were already pushed.
- **The pictures that changed** (each measured against its old one; the homes, the notification centre, the roles list and HR3's own opened). All are HR3's own changes:
  - Desktop, light and dark alike (49 each): the masked menu one entry (34 px) longer with Incentives (every role now holds `hr.incentive.read`) on 35 staff pictures, and two entries (68 px, with Incentive rules) on the Executive's and HR Admin's (`design`, `admin-agents`, `integration-health`, `stock-hubs`, `settings-pipelines`, `hr-leave-types`, `hr-shifts`); the homes gain the Incentives card in "Where to go" (a callers', the Executive's and the notification centre's caller home 108 px taller, Accounts' 20 px as its cards reflow, the GM's and the team lead's cards moved within the same height); `roles` counts one more permission for every role.
  - Phone (9): the same home cards (110 px taller each; the Executive's 220 px with both cards), the notification centre's caller home, and `roles`. The phone has no side menu.
  - New in each project: `incentive-rule-publish`, `incentive-statement-hr` and `incentive-statement-own`.
- **For the lead, outside the merge (not changed here):**
  - `incentive-rule-publish` shows the dialog's From month and Year as the current month in India (December 2026), with no test clock and no mask, so the three pictures stop matching from 1 January 2027. A mask on the two fields or the journeys' test clock (`e2e/support/clock.ts`) would hold them.
  - The phone's `incentive-rule-publish` is the dialog's visible part only: its heading and its Cancel and Publish buttons are cut off by the scrolling dialog.
- **`main` moved during the prep:** it is now `e8073244f` (RP1a #361, with #360), which adds the Reports menu entry, raises budgets on the same routes and remakes the same desktop pictures. This branch needs `main` taken in again (and its pictures and budgets remade) before its pull request.

### Integration ahead-prep on HR2's head, 02-12-2026, prep lane (lead's cloud VM, scratch branch `prep/hr3-incentives`, slot worktree `/home/user/shakti-wt/hr3-incentives`, Postgres 54346, app 3046; `integrate.sh` on 54340)
Opus 5.5 at high. As [slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice) (Ahead-prep) says, from `feat/hr3-incentives` `33eb751cc` (saved in `../hr3-incentives-premerge2.sha`), pushed as the new branch `prep/hr3-incentives`:
- **Merged:** `origin/main` `650f41bb9` (#360, RP1a #361, #362 and the menu slice #352) by `1873cfbc3`; then HR2's head `origin/feat/hr2-attendance-review` `cf58fa3cc` (#364, already `main` plus HR2) by `e3db679e4`. The branch is now `main` plus HR2 plus HR3.
- **Conflicts in the merge of `main`:** `en.json` through `merge-json.py` and the copy-lint config through `merge-copylint.py` (no key changed on both sides), `screens/contract-values.ts` through `merge-union.py` (one hunk, read: HR3's incentive values beside RP1a's report keys), `main`'s side for `js-budget.json` (below) and 30 pictures (remade below). `nav.ts`, `client-namespaces.ts`, the audit screens, `07-security.md`, the permission catalogue and seeds, and the registries merged without a conflict.
- **Conflicts in the merge of HR2's head:**
  - `en.json` through `merge-json.py` (no key changed on both sides); the copy-lint config through a scratch copy of `merge-copylint.py` whose closing marker names `origin/feat/hr2-attendance-review` (one hunk, both sides' button keys).
  - Joined (`merge-union.py`, each hunk read): `contracts/src/index.ts` and `domain/src/index.ts` (HR3's exports, then HR2's), the machine registry (`incentiveAccrualMachine` and `regularisationMachine` in both lists), `grants.test.ts` (HR3's four tables, then HR2's two), `role-entity-matrix.test.ts` (HR3's `INCENTIVE_MANAGE` beside HR2's `ATTENDANCE_ROW`) and `agent-refusals.test.ts` (HR3's four inputs, then HR2's).
  - By hand: `nav.ts`: the lucide imports of both, and in the menu HR2's My attendance and Team attendance after Leave, then HR3's Incentives and Incentive rules, then My expenses (HR2 merges first). The menu's sprite draws every `NAV_ITEMS` entry, so no icon needed more.
  - HR2's side for the migration journal and snapshots and the generated data and machine documents (renumbered and regenerated below), HR3's side for 18 pictures (remade below).
- **Install:** `pnpm install --offline --frozen-lockfile`: the lockfile is `main`'s, nothing to do.
- **`.env`:** every URL stays on 54346.

**Migrations:** `renumber-migrations.mjs origin/feat/hr2-attendance-review 33eb751cc` moved HR3's two after HR2's 0348 (journal time 1796209709731), each SQL file as written (compared byte for byte); HR3's own journal times were older than HR2's, so each takes HR2's last plus a second:
- 0345_hr3_incentives → **0349** (1796209710731)
- 0346_hr3_incentives_rls → **0350** (1796209711731)

`pnpm db:generate`: "No schema changes, nothing to migrate". DATABASE's sixteen HR3 lines (§4.1's twelve definer rows and §6.8's four incentive tables) now cite 0349 and 0350; HR2's seven lines keep 0345 to 0348. `db:docs` and `machines:docs` ran after that edit. The code cites no number.

**Redefinitions checked against HR2's head (`main` plus HR2):**

| Object | Latest on the merged base | Result |
|---|---|---|
| `app.platform_only_permissions()` | J7's 0342 (HR2 does not redefine it) | 0350 is J7's list line for line plus `hr.incentives.process`: `diff` against 0342's function shows the one added key. |
| `app.target_actuals()` | 0127 | 0350 is the only redefinition; `target_actuals_figures()` and `target_counted_orders()` are HR3's own. |
| TC3's `app.recon_link()`, `app.recon_undo()`, `app.recon_commission()` (0325) and `settleOrder` | as on `main` | Not redefined. HR3's change to `reconciliation.ts` only adds `noteOrderUnpaid()` after `settleOrder()` in `undoLink()` and `emitOrdersUnpaid()` in two commands; `main` and HR2 have not changed the file since TC3. |
| FN5's checks and guards (0335), AU1's notice checks (0322) | as on `main` | HR3 alters no table but its own four and adds no notice kind. |
| HR2's 0345 to 0348: `app.attendance_*`, `app.regularisations_guard()`, `app.attendance_event_reviews_check()`, the policies `attendance_events_team_read`, `regularisations_*`, `attendance_event_reviews_*`, the keys and indexes on `regularisations` and `attendance_event_reviews` | HR2's | HR3 names none of them; HR2 names no `incentive_*` object, no target function and no TC3 function. |
| Check constraints and foreign keys | — | Only on HR3's own four tables, as in the previous entry; HR2 altered none of the tables they point to. |
| The HR permissions | — | HR2's `hr.attendance.*` and `hr.regularisation.*` keys and HR3's `hr.incentive.read`, `hr.incentive.manage` and `hr.incentives.process` each appear once in the catalogue, the seeds and the scopes. |

**Shared lists, a key used twice:** none. The menu's ids and hrefs, `en.json`, the copy-lint config, the permission catalogue (the same repeat pattern as HR2's head: key list, scopes and the platform-only list), the event catalogue, the events registry, the job schedules, the testing lists and the matrix fixture (HR2 0xcb to 0xce, HR3 0xf0 to 0xf5). Typecheck right after the merges (`heavy.sh`): `Tasks: 12 successful, 12 total`.

**`js-budget.json`** (`4bfc76809`): `main`'s file, which HR2's head keeps, without HR3's earlier raises on `/admin/activity`, `/admin/integrations`, `/converting`, `/catalogue` and the stock card: with the menu drawn on the server each is well within `main`'s budget (`/admin/activity` 236.2 of 243, `/admin/integrations` 241.2 of 248, `/converting` 206.2 of 214, `/catalogue` 245.5 of 253, the stock card 246.5 of 254), so none is raised. HR3's own pages at their measure plus 5 %, with the measure in the reason: `/hr/incentives` 243 (230.7 kB) and `/hr/incentive-rules` 243 (230.9 kB), down from the 250 kB default.

**`integrate.sh` in parts** (through `heavy.sh`, each on a fresh Postgres on 54340, never the e2e step):
- **`audit build jsbudget gitleaks`**, first on `e3db679e4` to measure: `=== INTEGRATION FAILED` on `jsbudget` alone (HR3's two pages had no budget); then on `4bfc76809`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, every step rc=0. The audit: "All found vulnerabilities were already reviewed" (5 moderate, ignored); the build 2 tasks, 0 cached; "Every page is within its budget (112 pages)"; gitleaks 54 commits scanned, "no leaks found".
- **`install lint format copylint generated typecheck`** (on `4bfc76809`): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0; typecheck 12 of 12 tasks.
- **`unit`:** `=== INTEGRATION PARTIAL (unit)`, rc=0, 12 of 12 tasks: contracts 349; db 202; domain 3,655; web 1,460 (1 skipped); tokens 146; ui 107; tally-connector 68 (1 skipped); voice 49; voice-agent 23; copy-lint 17; `@shakti/field` 68.
- **`security dbverify`:** the first run failed one case of `main`'s, `fail-closed.test.ts` "pin_codes returns zero rows when the context has an empty entity scope" (`expected 0 to be greater than 0`), with `fail-closed.test.ts` run first from vitest's saved results, as HR2's entry records. With `packages/db/node_modules/.vite/vitest/…/results.json` removed, the order went back (`crm-scope.test.ts` 13th, `fail-closed.test.ts` 85th) and the run gave `=== INTEGRATION PARTIAL (security dbverify)`, both rc=0: db 90 files, 2,859 passed; domain 148 files, 2,229 passed; web 53 files, 602 passed, 2 skipped. `db:verify`: "every migration is applied as it is on disk".

**Journeys and Linux baselines** (`e2e:snap -- --project=<project>`, through `heavy.sh`; each run on its own fresh database from `fresh-db.sh shakti-pg-hr3-incentives 54346`, then `pnpm db:migrate && pnpm db:seed`; the update run with `--update-snapshots=changed`, the verify run on a second fresh database; the build of `4bfc76809`). No journey failed.

| Project | Update | Verify | Commit |
|---|---|---|---|
| desktop-light | 330 passed, 1 skipped (10.8m); 49 changed | 330 passed, 1 skipped (9.8m), nothing changed | `82a6ed9e5` |
| desktop-dark | 314 passed, 17 skipped (10.0m); 49 changed | 314 passed, 17 skipped (10.0m), nothing changed | `59c60bb6b` |
| phone | 314 passed, 17 skipped (8.9m); 9 changed | 314 passed, 17 skipped (9.3m), nothing changed | `d1e432c7e` |

- **The pictures** (each measured against HR2's head's picture, HR3's own against HR3's earlier one; the homes, the roles list and HR3's own statement opened). All are HR3's own changes on top of HR2's:
  - **Desktop, light and dark alike (49 each):** the masked menu one entry (7,582 pixels) longer with Incentives on 33 staff pictures, a few with a few dozen pixels of anti-aliasing beside it; two entries (15,164, with Incentive rules) on `design`, `admin-agents`, `hr-leave-types`, `hr-shifts`, `integration-health` and `settings-pipelines`. The homes gain the Incentives card in Where to go, after HR2's My attendance: Accounts' home 88 px taller, and on the callers' three homes, the notification centre's caller home, the team lead's, the GM's and the Executive's (with Incentive rules too) the later cards move within the same height. `roles` counts one more permission for every role (Executive 86, GM 49, team lead 30, …). HR3's `incentive-statement-own` (the tele-caller's statement) has a menu one entry longer, with HR2's My attendance.
  - **Phone (9):** the same home cards (110 px taller each; the Executive's 220 px with both cards), the notification centre's caller home and `roles`. The phone has no side menu, so HR3's own three pictures are unchanged.
  - Nothing new: HR3's three pictures were already in the branch.
- The skips are as on `main`.

**For the lead:**
- Once HR2 has merged, merge `main` into `feat/hr3-incentives`, take `git checkout prep/hr3-incentives -- .` and compare `git rev-parse HEAD^{tree}` with this branch's (`5ac299d32`, the code tree of `d1e432c7e`; the report commit changes only this file).
- `js-budget.json` is a checks file: the branch adds HR3's two pages and raises no shared page, so the pull request waits for the owner's `checks-ok`.
- At the lead's word, `incentive-rule-publish` masks the dialog's From month and Year (`a6e3cb697`), so its pictures no longer hold the current month; the three were remade on fresh databases with `--update-snapshots=all --grep "publishes an orders rule released on payment"` (`e80d6744f`) and verified on others with nothing changed (20 passed each, the setup included). The phone's picture is still the dialog's visible part only.
- `main`'s `fail-closed.test.ts` `pin_codes` case is order-sensitive (above); CI's fresh runner has no saved results.
- **The lead's merge of main after HR2 (02-12-2026, 22:20 UTC):** `83ba2eb5b` takes `main` `19776343d` (#363, the list cursors to the microsecond, and HR2 #364's merge) into the prep; no conflict, no migration of main's after 0348, so HR3 keeps 0349 and 0350. #363 changes domain queries and their tests only, so the parts it can touch ran again in the lead's VM: `unit` INTEGRATION PARTIAL (domain 3,655, web 1,460, db 202, contracts 349, the rest unchanged; 12 of 12 tasks) and `security dbverify` INTEGRATION PARTIAL (db 2,859, domain 2,232, web 602 and 2 skipped; `db:verify` clean). The journeys and baselines stand from the ahead-prep (no screen or seed changed).

### The lead's re-take after VC1 and J10, 03-12-2026 (lead's cloud VM, an agent of the lead session, worktree `/home/user/shakti-wt/hr3-incentives`, Postgres 54346; `integrate.sh` on 54340)
- **Order:** at the lead's word J10 merged before HR3, so the first merge of `main` (VC1 only) was aborted unpushed and the branch reset to `7d5dbef27`; the merge below waited for J10 #369.
- **The merge:** `7a5e087d9` takes `main` `14c62b5f1` (VC1 #366, the documents #367, the lint fix #368, J10 #369). Conflicts: `en.json` through `merge-json.py` (no key changed on both sides), the copy-lint config through `merge-copylint.py`, `entity-matrix-fixture.ts`, `state-machines/registry.ts` and `schema/index.ts` through `merge-union.py` (five hunks, read: HR3's blocks beside VC1's and J10's), `05-database.md` by hand (J10's Projects retention line, then HR3's Incentives line), and `main`'s side for the migration journal and snapshots, the generated data and machine documents (renumbered and regenerated) and the two desktop `subsidy-tab` pictures (J10's).
- **Migrations:** `renumber-migrations.mjs` moved HR3's two after J10's 0355: `0356_hr3_incentives` and `0357_hr3_incentives_rls`, journal times after 0355's. `pnpm db:generate` reported no changes; `db:docs` and `machines:docs` regenerated; DATABASE's HR3 citations corrected (0349/0350 to 0356/0357; `voice_commands` keeps VC1's 0349). The data dictionary, which reads DATABASE, was regenerated again after the correction (`76e28558b`), after the first `unit` run failed on it in `data-docs.test.ts`.
- **Redefinitions:** `main`'s 0349 to 0355 redefine `voice_sessions_mode_check` (VC1) and `files_purpose_check` (J10) only, neither of which HR3 touches. HR3's `app.platform_only_permissions()` in 0357 holds the quoted keys of `main`'s latest definition (0342, J7) plus `hr.incentives.process` and nothing else (32 keys). `app.target_actuals()` is defined only in 0127 and HR3's 0357; `main` did not change it.
- **Checks** (`integrate.sh` in four parts through `heavy.sh`, each INTEGRATION PARTIAL with every step rc=0):
  - `install lint format copylint generated typecheck`: all rc=0.
  - `unit` (after the dictionary fix): contracts 355, db 202, domain 3,701, web 1,482 and 1 skipped, tally-connector 68 and 1 skipped, voice 51, voice-agent 36, ui 107, tokens 146, copy-lint 17; 12 of 12 tasks.
  - `security dbverify`: db 2,882, domain 2,259, web 604 and 2 skipped; 4 of 4 tasks; `db:verify` clean. The `pin_codes` case passed with no cache removed.
  - `audit build jsbudget gitleaks`: all rc=0; every page within its budget (112 pages); 28 commits scanned, no leaks.
- **Journeys and Linux baselines** (at the lead's later word; the build of `76e28558b`, whose code `b5e5b0cc2` keeps; `e2e:snap -- --project=<project>` through `heavy.sh`, each run on its own fresh database from `fresh-db.sh shakti-pg-hr3-incentives 54346`, then `pnpm db:migrate && pnpm db:seed`; the update run with `--update-snapshots=changed`, the verify run on a second fresh database). No journey failed.

| Project | Update run | Pictures changed | Verify run | Commit |
|---|---|---|---|---|
| desktop-light | 337 passed, 1 skipped | 1 | 337 passed, 1 skipped, nothing changed | `53fd12c24` |
| desktop-dark | 320 passed, 18 skipped | 1 | 320 passed, 18 skipped, nothing changed | `bfb077884` |
| phone | 320 passed, 18 skipped | 0 | 320 passed, 18 skipped, nothing changed | none |

- **The pictures that changed:** `subsidy-tab`, light and dark, measured against J10's picture: the masked menu one entry (7,582 pixels) longer with HR3's Incentives, and nothing else (the dark one also has 44 pixels of anti-aliasing in the header, at most 3 colour levels apart). VC1's and J10's other desktop pictures and HR3's homes and `roles` matched as they were: none changed by more than the 300-pixel allowance.
