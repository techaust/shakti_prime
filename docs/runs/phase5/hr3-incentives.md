# HR3 Incentive engine (Phase 5, wave 3)

| | |
|---|---|
| Branch | `feat/hr3-incentives` on GitHub, from `main` `31e56c06` (the brief only); the build starts once TC3 has merged, with `main` taken in first |
| Runs on | a seat (seats protocol v2.1) or the lead's session; the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): money owed to people, released by Tally receipts, row security on pay figures, a platform-only key |
| Usage | briefed 01-12-2026 by a subagent of the lead's cloud session (Opus 5.5 at high); built from 02-12-2026 by the slice builder, a subagent of the lead's cloud session (Opus 5.5 at high) |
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

## Review
