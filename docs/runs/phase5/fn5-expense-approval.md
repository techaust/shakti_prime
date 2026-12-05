# FN5 Expense approval and reimbursement (Phase 5, wave 3)

| | |
|---|---|
| Branch | `feat/fn5-expense-approval` on GitHub, from `main` `31e56c06` (the brief only); the build starts after F4 merged, with `main` taken in by a merge commit first |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): money paid to staff, an approval chain that must never let a person approve their own claim, and job costs behind `finance.cost.read` |
| Usage | brief drafted 01-12-2026 14:15 UTC by a brief lane (Opus 5.5 at high); build lane from 01-12-2026 by a builder (Opus 5.5 at high), stopped at the early check; the screens, journeys, measures and documents lane on 01-12-2026 (Opus 5.5 at high) to its done report; the fix round on 02-12-2026 (Opus 5.5 at high) |
| State | briefed (the lead read it 01-12-2026: every point marked lead to confirm is confirmed; no approver event) |
| Next step | the build lane opens once F4 has merged; the builder takes main in by a merge commit first |

## Brief
Build [phase5 §8.1](../../03-roadmap-appendix/phase5.md#81-fn5-expense-approval-and-reimbursement) as written, with PRD FIN-07's criteria: a line over its policy limit is flagged; a claim is paid only after the manager's and Accounts' approval; the monthly export lists every approved claim once. Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands).

**What this slice needs first.** F4 (queued on `feat/f4-attendance-expenses`, run file `f4-attendance-expenses.md` of Phase 4 on that branch) owns `expense_claims`, `expense_lines`, the `expense-claim` machine's `create` and `submit`, `app.expense_claims_guard()`, the `expense_receipt` file purpose, `lineOverLimit()` and `WORKSHOP_DEFAULTS.expenses`, and the web's My expenses. None of them is on `main` yet. Do not start before F4 has merged. Then take `main` into this branch by a merge commit (never a rebase) and build on F4's code as merged. HR1 (merged: `employees.manager_id`, `app.hr_manages()`, the leave approval's scope rule) is the precedent for the manager step.

Points the design leaves open, settled here:

1. **The manager step (`manager.approve`).**
   - `submitted` → `manager_approved`, with `finance.expense.approve`, never on one's own claim (the machine's `notOwnClaim`).
   - At team scope (the Sales Lead), the approver decides only for the people they manage: the claimant's `employees.manager_id` is the caller's own active employee record in the claim's company. This is HR1's leave rule (`assertApproverScope()` in `commands/hr/leave.ts`). Lift it into one shared helper beside HR1's rows and use it from both, with no change to leave's behaviour (lead to confirm).
   - At entity scope (the GM, the Project Manager, Accounts) or all (the Executive), the approver decides for anyone in the company, as SECURITY §3.2 grants (lead to confirm).
   - The machine record's `claimantId` is the claim's `employees.user_id`, read by the command itself. F4's review finding 8 left this for FN5: never take the acting principal.
2. **The Accounts step (`accounts.approve`).**
   - `manager_approved` → `approved`, with `finance.expense.verify` for the company.
   - Never on one's own claim, and never by the person who gave the manager approval (the machine's `accountsStep`), so two different people always approve.
   - Its effect `cost_entry` is in point 5.
3. **Reject.**
   - From `submitted` or `manager_approved`, with `finance.expense.approve` in the scope of point 1 (Accounts holds it for its company, so it rejects at its own step). A reason of 3 to 300 characters is required, and the approver is never the claimant.
   - `rejected` is final. The person makes a new claim and photographs the receipts again, because `expense_lines_receipt_unique` keeps a receipt on one line for good (lead to confirm).
   - Take `proposed` off `reject` in the machine; the design names it.
   - Approval and rejection are of the whole claim, never of single lines (lead to confirm).
4. **Policy limits (HR-3; none until given).**
   - Extend `WORKSHOP_DEFAULTS.expenses` with `roleLimits`: per role key and category, `numeric(14,2)` text, empty. Keep F4's `categoryLimits` (all null) as the default for any role. Invent no value: both stay empty until HR-3 answers (phase5 §10).
   - The limit that applies to a line is the highest that any of the claimant's roles in the claim's company has for the category; with none, the category's limit; with neither, no limit (lead to confirm).
   - The flag is set at `submit` from the claimant's roles at that moment. Add `expense_lines.policy_limit` (`numeric(14,2)`, null for no limit) holding the limit that applied, so the approver sees the same limit later, whatever the defaults become. `over_limit` is `amount > policy_limit`, with a check constraint (lead to confirm). This is one change to F4's `finance.expense.claim.submit` and `lineOverLimit()`, kept under a comment naming FN5.
   - A line over its limit is flagged and shown, never refused. The approver's list and the claim page show each such line, with its limit and by how much it is over.
5. **Job cost entries (the `cost_entry` effect).**
   - `job_cost_entries` does not exist yet. DATABASE §6.7 plans it, FN5 is its first writer, and FN6 adds the others. Create it with DATABASE's columns:
     - `entity_id`, `project_id` or `so_id` (exactly one), `type` (`material`, `labour`, `expense`, `warranty`, `other`);
     - `amount` `numeric(14,2)`, `incurred_on` (the spend's day), `ref_type`, `ref_id`;
     - `created_at`, `created_by`.
   - It is append-only, unique on `(ref_type, ref_id)` so a source is never costed twice, and has forced row security.
   - It is read only with `finance.cost.read` for the company, on both pools. No request role inserts, changes or deletes a row.
   - Rows are written by one definer, `app.expense_claim_cost_entries(claim)` (`search_path = ''`, checks `finance.expense.verify` for the claim's company and that the claim is `approved`). It writes one `expense` row per line with a project (`ref_type` `expense_line`), with `on conflict do nothing`, in the Accounts step's transaction.
   - A line with no project is overhead and writes no job cost entry, because a job cost is a project's or an order's. Overhead is read from the approved lines themselves (lead to confirm).
   - No cost figure goes into an event, an audit value or a DTO read without `finance.cost.read`.
6. **The monthly reimbursement (`reimburse`).**
   - New table `expense_reimbursements`, append-only:
     - `entity_id`, `month_end` (the month's last day, as FN4 stores a month);
     - `claim_count`, `total`, `created_at`, `created_by`;
     - unique on `(entity_id, month_end)`.
   - New column `expense_claims.reimbursement_id`: a composite foreign key with the company, set once and never changed.
   - One definer, `app.expense_reimburse_month(entity, month_end)`, with `finance.payment.write` for the company, does the whole run in one transaction. It creates the run, locks in id order every claim in `approved` whose `approved_at` falls before the next month's first instant in India (IST), and moves each to `reimbursed` with the run's id and a stamp.
   - A run for a month not yet over in India is refused. So is a run that would take no claim, which records nothing (lead to confirm).
   - A claim approved after its month's run goes into the next month's run. Two runs of one month at once give one run (the unique key, mapped through `constraintReasons`).
   - The command `finance.expense.reimburse` fires `reimburse` per claim through the machine. A reimbursement is the BOS's record that Accounts pays the claim; it is not a `payments` row (TC3's, customers' money).
   - Take `system: true` off `reimburse` in the machine, because no platform job fires it (lead to confirm).
7. **The export.**
   - The command `finance.expense.reimbursement.export` (`reports.export` with `finance.payment.write`, people only) downloads one run as CSV through the existing `csvText()`, as FN3's ageing download does.
   - It has one row per claim: the person, the company, the claim's submitted and approved days, its total and its lines' categories.
   - It is audited with the company, the month and the row count, never an amount (RPT-02).
   - HR4's sheet for the CA reads the same runs later; the `.xlsx` is HR4's (question 9) (lead to confirm).
8. **Database rules.** All of these are in FN5's custom migration, under comments naming FN5.
   - New columns on `expense_claims`:
     - `manager_approved_at`, `approved_at`;
     - `rejected_by`, `rejected_at`, `rejection_reason`;
     - `reimbursed_at`, `reimbursement_id`;
     - check constraints that tie each stamp to its state.
   - A new index for the approvers' lists on `(entity_id, state, submitted_at, id)`.
   - **Read.** Widen claim reads with a new permissive policy on `expense_claims`, beside F4's, and leave F4's own-claims policy as it is. A non-claimant reads a claim only once it is out of `draft`, and only as one of these:
     - a holder of `finance.expense.approve`, `finance.expense.verify` or `finance.payment.write` for the company;
     - a team-scope approver for the people they manage, through a new definer of FN5's own, `app.expense_manages(employee)`, which answers only to holders of `finance.expense.approve:team`.
     - Lines are read with their claim (F4's policy already does).
   - **Update.**
     - A new update policy and column grants let the deciders write only the state, its stamps, the reason and `updated_by`.
     - Redefine `app.expense_claims_guard()` from F4's latest text, keeping its draft → submitted rule word for word. It must also hold every FN5 move for any write: the permission and scope of each step, never one's own claim, the Accounts step never by the manager approver, a reason on reject, `reimbursed` only with a run's id, and each stamp only in its own step (H3's L2 lesson). Nothing changes once `rejected` or `reimbursed`.
     - Do not redefine `app.hr_manages()` or `employees_read`, which carries the phone.
   - **Names.** The approvers' lists read the claimant's name through a definer that answers only for a claim the caller reads (lead to confirm).
   - **Receipts.**
     - A new `files` policy, `files_expense_receipt_approver_read`, opens an `expense_receipt` to whoever reads the line that names it.
     - Do not redefine `app.file_purpose_grant()`: F4, J6 and others redefine it.
   - The testing lists (`ENTITY_TABLES`), the role × company fixture, `app_reader` grants, `NARROWER`, `enum-sync` and DATABASE §6.7 rows for the two new tables and the new columns.
9. **Commands.** Every command is people only, audited with the claim's state, its total and the reason (never a line's amount or a cost), and in the agent refusal sweep. Each has its denied, wrong-company and happy-path tests.
   - `finance.expense.claim.manager_approve`
   - `finance.expense.claim.accounts_approve`
   - `finance.expense.claim.reject`
   - `finance.expense.reimburse`
   - `finance.expense.reimbursement.export`

   No event is emitted, since no worker consumes one: FN6 reads `job_cost_entries` and HR4 reads the runs. Add an ids-only event only if the lead wants an approver notified (lead to confirm). No new permission: every key exists in the catalogue and the seed.
10. **Screens** (web only; the field app's claims show the new states through F4's sync as they are).
    - **Finance › Expense claims, `/finance/expenses`.** A menu entry with `anyOf` `finance.expense.approve` (team), `finance.expense.verify` and `finance.payment.write` (entity).
      - It lists claims by company and by state. "Waiting for me" holds the claims whose next step the caller may take, and never the caller's own.
      - Each row shows the person, the submitted day, the total and the over-limit flag.
    - **The claim, `/finance/expenses/[id]`.** Its lines, with category, day, amount, project or overhead and an over-limit flag with the limit; each receipt opens in place.
      - It shows who approved each step and when.
      - Approve (named for the step) and Reject (with a reason in the dialog's field) are shown only to someone who may take the step. Neither shows on one's own claim.
    - **Reimbursements, `/finance/expenses/reimbursements`.**
      - Each company's monthly runs.
      - Pay a month: the approved claims and the total, then a confirmation.
      - Each run's download.
    - **F4's My expenses.** It shows a rejected claim's reason and each step's day: one addition, under a comment naming FN5.
    - The page helpers go in `apps/web/src/screens/expense-approval.ts`. Copy in `en.json` (`finance.expenses.*`), with new button keys in `copy-lint.config.json`.
    - The pages' budgets go in `js-budget.json` as measured. It is a checks file, so the pull request needs the owner's `checks-ok`. Drop any shared page's raise if the menu-rendering slice (DECISIONS 01-12-2026) has merged.
11. **Journeys** (`apps/web/e2e/expense-approval.spec.ts`, with axe and snapshots, its seed in `e2e/setup/`). The seed gives F4's office person a manager on the staff list.
    1. The person submits a claim with a project line over a test limit and an overhead line.
    2. Their manager (a Sales Lead) sees it waiting, with the over-limit flag, and approves it. The manager's own claim shows no Approve.
    3. Accounts approves it, and rejects another claim with a reason. The claimant sees that reason on My expenses.
    4. Accounts pays the month and downloads the file.
    5. A Field Engineer has no menu entry and gets not-found on `/finance/expenses`.

    The test limit comes from the seed's own fixture, never from `WORKSHOP_DEFAULTS` (lead to confirm).
12. **Measures.** Run `EXPLAIN (ANALYZE)` at volume (2,000 people and 40,000 claims per company, as F4's spike) on:
    - the waiting list for Accounts, for the GM and for a team lead;
    - the claim page;
    - the run's selection of a month's approved claims;
    - the export.

    Extend F4's spike, `packages/domain/tests/spike/attendance-expenses-explain.ts`, or add an FN5 spike beside it.
13. **Documents.**
    - phase5 §8.1's "Built (FN5)" note.
    - DATABASE §6.7.
    - SECURITY: the FN5 line, with §3.2 unchanged.
    - PRD FIN-07's test row.
    - `docs/data` and `docs/state-machines`, regenerated.

**Early check (Tier A):** once the tables, the columns, the policies, the guard, the definers, the machine's changes, the five commands and their tests are committed, write a short report and push `report: fn5-expense-approval early check`, then stop. The tests to commit first:
- **The chain.** On real Postgres, a claim goes submitted → manager → Accounts → reimbursed. Each of these is refused, both by the command and by a hand-written update as `app_user`:
  - one's own claim at each step;
  - the Accounts step by the manager approver;
  - a team approver for someone they do not manage;
  - another company's approver.

  A draft reaches no approver on either pool, and a rejected or reimbursed claim never changes.
- **Over the limit.** With a test limit for a category and for a role, a line over it is flagged at submit and keeps its limit. A line at the limit is not flagged. With no limit, nothing is flagged.
- **Cost entries.**
  - Two project lines and one overhead line give two `expense` entries and none for overhead.
  - A repeat or a race writes nothing twice.
  - The rows are read only with `finance.cost.read`, on both pools, and are written by no request role.
- **Each claim once.**
  - Across two months, a claim approved after its month's run goes into the next.
  - Two runs of one month at once give one.
  - No claim in `submitted`, `manager_approved` or `rejected` is ever in a run.
  - The export of a run lists each of its claims once.

Files owned:
- The migrations for `job_cost_entries`, `expense_reimbursements`, FN5's columns on `expense_claims` and `expense_lines`, the approvers' policies, the redefined `app.expense_claims_guard()`, `app.expense_manages()`, `app.expense_claim_cost_entries()`, `app.expense_reimburse_month()` and the receipt policy.
- The approval transitions of `packages/domain/src/state-machines/machines/expense-claim.ts`.
- `packages/domain/src/commands/finance/expense-approval*.ts` and `expense-reimburse*.ts`, and their queries in `packages/domain/src/queries/finance/`.
- `packages/contracts/src/finance/expense-approval.ts`.
- `apps/web/src/app/(bos)/finance/expenses` and its actions.

Do not touch:
- F4's capture (`create`, `update`, the two routes, the sync collection, `apps/field`), beyond the two changes named in points 4 and 10.
- HR1's `employees` policies and `app.hr_manages()`.
- `app.file_purpose_grant()` and `files_purpose_check`.
- J6's `project_cost_lines`.
- FN6's roll-up and the other job cost writers (material, labour, warranty, other).
- HR4's sheet and `salary_sheets`.
- TC3's `payments` and reconciliation.

Review checklist:
- Nobody approves or rejects their own claim on any path: the command, a hand-written update, either pool.
- The Accounts step is never taken by the manager approver.
- A team approver decides only for the people they manage.
- Drafts reach no approver.
- A line over its limit is flagged and shown, never refused, with the limit it had when submitted.
- Each approved claim is in exactly one month's run, also when two runs race.
- Job cost entries are written once per project line, and no cost reaches anyone without `finance.cost.read`: row security on both pools, DTOs, events, audit, the export, agents.
- A receipt opens only for the readers of its claim.
- `app.expense_claims_guard()` keeps F4's submit rule word for word.
- No agent takes any step.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 5 design](../../03-roadmap-appendix/phase5.md) (§1, §2, §3, §4, §5, §10, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push of 01-12 to 07-12-2026 (seats protocol v2.1, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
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
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: fn5-expense-approval <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: fn5-expense-approval blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last at the time you take `main` in (0304 on 01-12-2026, before F4's three). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the queue of 01-12-2026, [STATUS](../../10-status.md#in-progress)):**
- `f4-attendance-expenses`: **needed first.** It owns `expense_claims`, `expense_lines`, the machine's capture and My expenses. Wait for it to merge, then take `main` in.
- `j6-qc-costs`: `project_cost_lines` and contractors, with cost isolation behind `finance.cost.read`. FN6, not FN5, turns its lines into `job_cost_entries`. J6 redefines `app.file_purpose_grant()`.
- `tc3-reconciliation`: `payments` and `reconciliation_links` (`finance.payment.write`); a reimbursement is not a payment.
- `d2-dispatch`, `tc4-connector-updates`, `j9-visit-booking`, `hp1-help`, `au1-autonomy` (the agent refusal sweep and autonomy), `dp1-privacy-rights`, `j4-subsidy`, `j7-whatsapp-documents` and `sr1-hardening`: no shared object with FN5 beyond the registration points below.
- `chore/chromium-158`: no shared file.
- Waiting on F4 beside you: `hr2-attendance-review` (not yet briefed), which also decides by the manager's team. Whichever of HR2 and FN5 merges second keeps the other's use of the shared team-scope helper.
- After you: FN6 (job costing, which reads `job_cost_entries` and FN5's approved lines) and HR4 (the CA's sheet, which reads FN5's runs).

Whichever of you merges second renumbers its migrations and keeps the other's lines in every function, check and list both redefine.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json`, `.env.example`, the WhatsApp milestone values and the import kinds.

## Report

### 01-12-2026, cloud slot worktree (early check)
`main` (7e0c3bd86, F4 #349) taken in by a merge commit first (ef7148f8a), then `pnpm install --frozen-lockfile` (the offline install found no mirror for one platform package; the online one changed nothing). Skills loaded: `add-table`, `add-command`. Stopped here as the brief's Tier A early check says; the queries for the screens, the screens, the journeys, the measures and the remaining documents are not started.

**Built**
- Schema: `packages/db/src/schema/expense-approval.ts` (`expense_reimbursements`, `job_cost_entries`); FN5's columns and checks on `expense_claims` and `expense_lines` in `attendance-expenses.ts`, under a comment naming FN5. Migrations `0320_fn5_expense_approval.sql` (generated) and `0321_fn5_expense_approval_rls.sql` (custom), journal times after `main`'s.
- Database rules (0321): `app.expense_manages()`; the read policy `expense_claims_approver_read` beside F4's (kept); the update policy `expense_claims_decide` with column grants (state, stamps, reason only); `app.expense_claims_guard()` redefined from 0318 with F4's draft → submitted block word for word after FN5's checks; `app.expense_claimants()` (the person behind a claim the caller reads, name only); `files_expense_receipt_approver_read`; `job_cost_entries` (forced row security, `finance.cost.read`, append-only, no request role writes); `app.expense_claim_cost_entries()`; `expense_reimbursements` (forced, `finance.payment.write`, append-only); `app.expense_reimburse_month()`.
- Machine (`expense-claim.ts`): `proposed` off `reject` (with a note), `system: true` off `reimburse` (now `finance.payment.write` at entity scope); docs regenerated.
- Domain: `commands/finance/expense-approval.ts` (`manager_approve`, `accounts_approve`, `reject`), `expense-reimburse.ts` (`finance.expense.reimburse`, `finance.expense.reimbursement.export`), `expense-approval-limits.ts` (submit's limits), `expense-limits.ts` (`linePolicyLimit()`, `lineOverLimit(amount, limit)`), `queries/finance/expense-approval.ts` (claimants, the run, the export rows), the shared team rule `hr/approver-scope.ts` (`assertManagesEmployee()`, now used by leave with the same message and reason). F4's `submit` and `lineValues()` changed under FN5 comments. `WORKSHOP_DEFAULTS.expenses.roleLimits` (empty). Registry and package index.
- Contracts: `packages/contracts/src/finance/expense-approval.ts`.
- Registration points: the testing lists and matrix fixture (two tables), the matrix rules (claims, lines and receipts past the draft; the two new tables), `NARROWER`, `enum-sync` (five checks), `app_reader`'s definer list, the agent refusal sweep (all five people-only; `accounts_approve` also restricted), Activity log labels and command names, five `errors.*` sentences. DATABASE §6.7 rows and the four definers' rows; `docs/data` regenerated.

**Tests added**
- `packages/domain/tests/commands/expense-approval.test.ts`: 18 cases on real Postgres (denied, wrong-company and happy path of all five; own claim at each step; the Accounts step by the manager approver; a team approver who does not manage the person; another company's approver; drafts reach no approver; rejection final; limits at submit with test limits for a category and a role, a line at the limit not flagged, the kept limit after the defaults return, nothing flagged with no limit; two project lines and one overhead line give two `expense` entries, a repeat and two at once write nothing more, no cost in the audit; two months with a claim approved after its month's run going into the next, two runs at once giving one, no `submitted`, `manager_approved` or `rejected` claim in a run, each run's file listing each of its claims once, the download audited with company, month and row count only).
- `packages/db/tests/security/expense-approval.test.ts`: 13 cases (fail closed; draft unseen by approvers on both pools, lines, receipt and names included; a submitted claim's readers and non-readers on both pools; hand-written updates as `app_user` refused for one's own claim, the Accounts step by the manager approver, a team approver of someone else or who has left, another company, out of order, stamps outside their step, a changed total, a missing reason, any change once rejected or reimbursed even by the owner, `reimbursed` without the run; job costs read only with `finance.cost.read` and runs only with `finance.payment.write` on both pools; neither written nor changed by a request role; the definers refuse non-holders, another company, a month not over or not a month end).
- `expense-limits.test.ts`: 5 unit cases (2 of F4's rewritten for the new signature, 3 new).

**Checks** (all through `tools/integration/heavy.sh`)
- `pnpm test:security`: db 82 files, 2544 passed; domain 136 files, 1955 passed; web 50 files, 583 passed, 2 skipped (Tasks 4 successful). The two later commits (wrong-company cases, Activity log names) were rerun alone: the FN5 command file 18 passed, `refusal-coverage` 4 passed.
- Unit tests: contracts, db and domain (domain 3367 with the refusal-coverage fix), web 1385 (audit names fixed, `src/screens` 289 passed after).
- `pnpm --filter` typecheck of contracts, db, domain and web: clean. ESLint of every touched folder: clean. `pnpm copy-lint`: clean. `pnpm format:check`: clean. `machines:docs` and `db:docs` regenerated.
- Not yet run: the whole-repository `pnpm lint`, `pnpm build`, `js-budget`, journeys and `EXPLAIN (ANALYZE)` (they belong to the screens stage).

**Assumptions and decisions the brief did not settle**
1. F4's own-claims policy still lets the Executive (`finance.expense.verify:all`) read drafts, as the brief says to keep it; "drafts reach no approver" is tested for the GM, a Sales Lead and Accounts.
2. `over_limit = coalesce(amount > policy_limit, false)` is a check. For it to hold on drafts, F4's `lineValues()` gives a draft's line its category's limit for anyone (null today); `submit` replaces it with the person's own. `lineOverLimit()` now takes `(amount, limit)`; `linePolicyLimit(category, roleKeys)` picks the limit.
3. The roles read at submit are the caller's `user_entity_roles` in the claim's company (one per company today; the rule takes any number).
4. The guard requires each stamp to be the caller's and present, not equal to the database clock, so the suites can approve in a past month through the runner's `now`; a backdated approval still goes into exactly one run.
5. Only the definer writes `reimbursed_at` and `reimbursement_id` (no column grant to `app_user`). The guard also checks the run's month ended after the claim's approval.
6. A month already paid answers `expense_reimbursements_entity_month_unique` from the definer itself (raised with the constraint's name after the claims are locked), so the second of two racing runs maps to `expense_month_reimbursed`. A month with no claim records nothing and answers `expense_reimburse_none`.
7. The reimbursement input is a calendar month `YYYY-MM` (FN4's schema, as `ExpenseMonthSchema`).
8. `reimburse` fires through the machine after the definer moved the claims, with `claimantId` the claim's `created_by` (the move has no guard). The decision commands take the claimant from `app.expense_claimants()` (`employees.user_id`), falling back to `created_by` only if the record lost its sign-in.
9. A team approver who does not manage the person cannot read the claim, so the command answers `expense_claim_missing` (not found); `expense_outside_scope` remains for a manager record no longer in post or a write that reaches nothing.
10. `job_cost_entries.amount` has no sign check (FN6's returns may lower a cost); `ref_type` has a format check rather than a list, so FN6 adds kinds without a migration.
11. Audit: decisions record `state`, `claimTotal`, `rejectionReason`; the run records `monthEnd`, `claimCount`, `reimbursementTotal` and each claim's `state` and `claimTotal`; the export `monthEnd` and `rowCount`. New labels and names are in `en.json`.
12. DATABASE §6.7 cites 0320 and 0321, to be renumbered with the files at the merge.

**For the lead**
- The schema, migrations, guard, definers and the five commands with their tests are on the branch (`report: fn5-expense-approval early check`). The suites passed on the slot's database; a fresh database was not needed.

### 01-12-2026, cloud slot worktree (done)
Continued from the early check (549737793) after the lead's go-ahead. Everything below is on the branch; the report is `report: fn5-expense-approval done`.

**Built since the early check**
- Queries (`packages/domain/src/queries/finance/expense-approval.ts`): `listExpenseClaims` (Waiting for me and each state, keyset pages of 50; a team approver alone reads the people managed first through a new definer `app.expense_managed_employees()`, migration `0322_fn5_expense_team_list.sql`), `readExpenseClaim` (lines with each limit and how much over, who took each step, and the steps the caller may take), `listExpenseReimbursements`, `previewExpenseReimbursement`. F4's `getMyExpenses` gives each claim's progress (one addition under an FN5 comment; `MyExpensesDto.progress`).
- Contracts: the list, claim, runs and preview DTOs in `packages/contracts/src/finance/expense-approval.ts`; `ExpenseClaimProgressDto` beside F4's `MyExpensesDto`.
- Web: actions `apps/web/src/actions/expense-approval.ts`; pages `apps/web/src/app/(bos)/finance/expenses` (the list), `[id]` (the claim) and `reimbursements` (Monthly payments, guarded with `finance.payment.write` beside the menu's grants); components `apps/web/src/components/finance/expense-claims-screen.tsx`, `expense-claim-screen.tsx`, `expense-reimbursements-screen.tsx`, `expense-dialogs.tsx` (reject with a reason, pay confirmation); helpers `apps/web/src/screens/expense-approval.ts`; My expenses' Progress column; the menu entry `finance-expenses` (`anyOf` approve team, verify and payment.write entity); copy under `finance.expenses.*`, `nav.financeExpenses`, `home.hint.financeExpenses`, `expenses.progress.*`, the error `list_cursor_invalid`; nine button keys in `copy-lint.config.json`; the `finance` namespace for `/finance`; `contract-values` for the views and the reason's length; budgets for the three pages in `js-budget.json` (a checks file: the pull request needs the owner's `checks-ok`). No shared page needed a raise.
- Journeys `apps/web/e2e/expense-approval.spec.ts` with the seed `apps/web/e2e/setup/expense-approval.ts` and constants `apps/web/e2e/support/expense-approval.ts`, registered in `seed.ts` after J1's projects.
- Measures: `packages/domain/tests/spike/expense-approval-explain.ts` (run with `pnpm --filter @shakti/domain exec tsx tests/spike/expense-approval-explain.ts`; no script added).
- Documents: phase5 §8.1 "Built (FN5)", SECURITY's FN5 line (§3.2 unchanged), PRD FIN-07's test row, DATABASE's `app.expense_managed_employees()` row; `docs/data` regenerated.

**Tests added since the early check**: 5 more cases in `packages/domain/tests/commands/expense-approval.test.ts` (23 in all: the waiting lists of a team lead and of Accounts never their own, paging each claim once, the claim page's limits and allowed steps, a draft never shown, the preview matching the run); 4 unit cases in `apps/web/src/screens/expense-approval.test.ts`; the contract-values pairs; the reader-parity entries of the four queries; the `app_reader` definer list.

**Checks** (through `tools/integration/heavy.sh`)
- `pnpm format:check`: all files in Prettier's style. `pnpm copy-lint`: clean. `pnpm typecheck`: 12 tasks successful. `pnpm lint` (whole repository): exit 0.
- Unit tests: contracts 349, db 191, domain 3367, web 1388 passed (1 skipped).
- `pnpm build`: passed. `pnpm --filter web js-budget`: every page within its budget (101 pages): `/finance/expenses` 232.8 kB (budget 245), `/finance/expenses/[id]` 229.4 kB (241), `/finance/expenses/reimbursements` 229.8 kB (242).
- Security suites: domain 136 files, 1960 passed after the reader-parity entries (rerun of that file: 8 passed); web 50 files, 583 passed, 2 skipped; db 82 files with one failure, `alert-counts.test.ts`, whose insert of an `agent:copilot` config for company 3 meets the row the journeys' seed left on this slot's database (`agent_configs_scope_unique`); it passed in the early check's full run before any journey seed, and FN5 touches no agent table. A fresh database for the lead's full run clears it.
- Journeys: `e2e/expense-approval.spec.ts` on all three projects, 34 passed with the setup (a second run after a fresh seed also passed, so the seed's month reset works). Run beside `expenses.spec.ts` and `hr.spec.ts`: their behaviour passes; their full-page screenshots (`expenses-new-claim`, `hr-*`) differ by about 1 % because the menu now holds Expense claims for Accounts, HR's Executive and the snapshot company's people: Linux baselines for the lead to remake. The new `expense-claim-waiting` baseline is left for the lead to make in the Playwright image (the ones this machine wrote were removed).

**EXPLAIN (ANALYZE) at volume** (40,081 claims, 80,087 lines, 13 runs on company 1; full plans from the spike)
- Accounts waiting: submitted 0.26 ms; manager-approved, not by Accounts 0.30 ms (both `expense_claims_state_idx`, 51 rows).
- GM waiting: 0.44 ms (`expense_claims_state_idx`).
- Team lead waiting: 3.8 ms (bitmap on the people managed; it was 166 ms with row security alone, which led to `app.expense_managed_employees()`).
- A state's view (approved, newest first): 0.16 ms (backward index scan).
- Claim page: the claim 0.09 ms, its lines 0.24 ms, its person 0.87 ms.
- The month's preview (8,000 approved): 6.6 ms; the run's selection with its locks (owner): 13.0 ms (bitmap on `expense_claims_state_idx`, sort by id).
- Export of a 2,000-claim run: claims 2.2 ms (`expense_claims_reimbursement_idx`), their categories 32.3 ms.

**Assumptions and decisions the brief did not settle (screens and journeys)**
13. The journey's claimant is the HR journeys' asker, the tele-caller Neha, whose manager is the team lead: F4's office person is Accounts, who cannot approve her own claim at the Accounts step the journey takes.
14. The seed writes the claims sent for approval directly, with the job line's test limit (`1000.00`) kept on the line, as the brief asks ("from the seed's own fixture"); a claim through the web form would take the empty defaults. The job is the seed's own customer, order and project (`JRN/PRJ/2098-99/0091`), made once and kept: J1's journey projects are replaced each seed and a claimed line or a job cost keeps its job.
15. Paying a month runs on desktop-light alone (the three projects share company 1, and a month is paid once); the seed makes last month payable again on every seed (taking back its run as the table owner) and keeps a month paid before it for every project's download.
16. A receipt "opens in place" through the existing `useOpenFile()` (a new tab at the click, the signed address filled in), as the other receipts and PDFs open; no viewer was added.
17. The approvers' screens name the states in their own words ("Waiting for the manager", "Waiting for Accounts", "Approved, to be paid", "Rejected", "Paid"); My expenses keeps F4's ("Turned down", "Paid back") and its progress lines use them.
18. The list of a team approver alone (no entity-wide grant) also shows their own claims in each state's view, marked "Your own claim", with nothing to decide on them.
19. Monthly payments offer the twelve months before the current one.

**Not done or for the lead**
- Linux baselines: `expense-claim-waiting` (new) and the full-page pictures of the roles that now see Expense claims in the menu.
- The db suite's `alert-counts` case on a fresh database.
- `js-budget.json` is a checks file: the owner's `checks-ok`.
- Migrations 0320 to 0322 are renumbered at the merge (DATABASE §6.7 cites them).

### 02-12-2026, cloud slot worktree (fixes)
The one fix round, from b1757d2e0, on all five findings of the review as the lead marked them. Every command ran through `tools/integration/heavy.sh` on the slot's database (54332), migrated first. No fresh database was needed.

**Fixed**
1. **Finding 1 (high): paying is not deciding.** A new migration, `0323_fn5_expense_guard_steps.sql`, comes after 0322 with a later journal time. It redefines `app.expense_claims_guard()` from FN5's text:
   - The own-claim check now covers only the manager step, the Accounts step and a rejection.
   - The reimburse branch keeps its other rules: `finance.payment.write`, a run of the claim's company whose month ended after the approval, `reimbursed` only from `approved`, and the run's columns only in that step.
   - A write with no signed-in person is still refused at every step, now under a message of its own.
   - F4's draft → submitted block is word for word (compared with F4's text). The machine is unchanged.
   - Regression tests: the payer's own approved claim (approved by the GM and the other Accounts person) and another person's claim in the same month are both previewed and both paid, through the command (domain) and through `app.expense_reimburse_month()` as `app_user` (db).
2. **Finding 2: each decision stamp is bounded** in the same guard:
   - `manager_approved_at` ≥ `submitted_at`; `approved_at` ≥ `manager_approved_at`; `rejected_at` ≥ the manager step's stamp, or the submission's when there was no manager step; `reimbursed_at` ≥ `approved_at`.
   - Each stamp is ≤ the database clock plus 2 minutes.
   - A missing stamp fails closed (`is not true`).
   - The run's month rule is unchanged.
   - Tests: as `app_user`, the manager step, a rejection at either step and the Accounts step are refused when stamped before the step they follow or an hour ahead, and accepted in order (db). Through the commands, with the runner's clock a day before the submission or a day ahead, each is refused as `forbidden` (domain).
   - The journeys' seed sent its claims at 04:30 UTC on India's date. Before 10:00 in India that is in the future, so the manager's approval would have been refused. The seed now sends them in the first seconds of the day in India, in the same order.
3. **Finding 3:** the seed's take-back of last month's run (both triggers switched off and on, the update and the delete) now runs in one `m.begin()` transaction. This round's seed ran through that path, because the last round's journey had paid that month.
4. **Finding 4:** `expense-claims-waiting` (the team lead's Waiting for me, the Sent on days masked) and `expense-payments` (Monthly payments before any payment, the years and the Month field masked) are new screenshots. The pictures written on this VM were deleted. The Linux baselines are the lead's, beside `expense-claim-waiting`.
5. **Finding 5:** in `agent-refusals.test.ts`, FN5's block now sits above J2's comment.

Documents: the guard's line in DATABASE §6.7's `expense_claims` row (which now cites 0323), SECURITY's FN5 line and phase5 §8.1's row-security line; `docs/data` regenerated.

**Tests added:** db `expense-approval.test.ts` +2 (15 in all); domain `expense-approval.test.ts` +2 (25 in all).

**Checks** (all through the lock)
- `pnpm test:security`: db 82 files, 2546 passed; domain 136 files, 1962 passed; web 50 files, 583 passed, 2 skipped (Tasks 4 successful). The db suite's `alert-counts.test.ts` passed this time.
- Unit tests: db 191, domain 3367, web 1388 passed (1 skipped).
- `pnpm typecheck`: 12 tasks successful. `pnpm lint` (whole repository): exit 0. `pnpm format:check`: all files in Prettier's style. `pnpm db:docs`: regenerated (two files).
- Journeys: `e2e:seed`, then `e2e/expense-approval.spec.ts` on all three projects with the setup: 34 passed. `pnpm build` and `js-budget` were not rerun, because no file under `apps/web/src` changed; the build of the done round served the journeys.

**Decisions the review did not settle**
20. The allowance ahead of the database clock is 2 minutes. The application stamps each decision with its own clock (the runner's `now`), and hosted clocks are kept in step to well under that.
21. `reimbursed_at` has the same bound as the decisions (not before the approval, not ahead of the clock), though only the definer writes it.
22. The new tests' months are chosen among months company 2 has no run for yet: 1981 to 1999 for the domain case and 2000 to 2024 for the db case. The older cases use earlier years, so no pass of either file pays another's claims. The stamp cases leave two approved claims of March and May 2025 in company 2, after every month a test pays.

**For the lead**
- The Linux baselines `expense-claims-waiting` and `expense-payments` (new), with `expense-claim-waiting` and the full-page pictures the done round named.
- Migration 0323 is renumbered with 0320 to 0322 at the merge. DATABASE §6.7 cites it.

## Review

### 02-12-2026, cloud review lane (slice-reviewer, Opus 5.5 at high)
Reviewed `git diff origin/main...feat/fn5-expense-approval` at `ce1b99d70` against the brief's review checklist first, then the reviewer's eleven checks. Verdict: **one high finding blocks the merge**; the rest are low follow-ups.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | high | `packages/db/migrations/0321_fn5_expense_approval_rls.sql` lines 120-126 (the guard's own-claim check runs for `v_step = 'reimburse'`), reached from `app.expense_reimburse_month()` lines 345-348 | The guard refuses "nobody decides their own expense claim" on the `reimburse` step too. The definer's one `update` covers every approved claim of the month, so a single claim of the payer's own makes the whole month's run fail with 42501, which the runner maps to `forbidden`. The machine's `reimburse` has no `notOwnClaim`, the brief names no such rule for payment, and the preview (`previewExpenseReimbursement`) lists the payer's claim with "Pay this month" shown. | Accounts hold `finance.expense.submit:own`. An Accounts person whose own claim was approved (by the Executive, as the Accounts step requires) opens Monthly payments, sees the month and its total, presses Mark as paid, and gets a no-access message: no claim of that company is paid for the month. If the Executive also has an approved claim in it, no holder of `finance.payment.write` can ever pay that month, and every later month's run sweeps the same claims and fails the same way. Reproduced on the slot's database as `app_user`: two approved claims of company 3 (one the payer's), `select * from app.expense_reimburse_month(3, '2025-06-30')` answered `ERROR: nobody decides their own expense claim` (CONTEXT `app.expense_claims_guard() line 43`). No test covers a payer with an approved claim. | Take `'reimburse'` out of the guard's own-claim check: paying is not deciding, and both approvals already ran by two other people. If the owner wants payers never to pay themselves, the definer should instead leave the caller's own claims for another payer's run, with the preview and the machine matching. Either way, add a domain case where the payer's own approved claim is in the month. | confirmed |
| 2 | low | `0321_fn5_expense_approval_rls.sql` lines 133-145 (guard, the manager and Accounts steps) | The guard requires each stamp to be the caller's but sets no bound on its time (assumption 4). A hand-written update as `app_user` can set `approved_at` in the future or before `submitted_at`. | A future `approved_at` keeps an approved claim out of every month's run until that date. An `approved_at` before submission puts it in an earlier month's file. Only the commands write today, so this is defence in depth. | In the guard, require `submitted_at <= manager_approved_at <= approved_at <= now()` for the step being taken. The suites' past-month approvals can still use the runner's `now`, since the bound is only `<= now()`. | confirmed (read) |
| 3 | low | `apps/web/e2e/setup/expense-approval.ts` lines 215-222 | The seed disables `expense_claims_guard` and `expense_reimbursements_append_only` on a bare `asMigrator` connection, outside a transaction. The precedents (`quotes.ts`, `stock.ts`, `stock-counts.ts`) do it inside `m.begin()`. | If the update or the delete fails between `disable` and `enable`, the slot's or CI's database keeps the guard (or the append-only trigger) switched off. Every later suite and journey on that database then runs without it. | Wrap the take-back in `m.begin(async (tx) => …)`. | confirmed (read) |
| 4 | low | `apps/web/e2e/expense-approval.spec.ts` | Only the claim page has a screenshot (`expense-claim-waiting`). Finance › Expense claims and Monthly payments are new screens with axe checks but no baseline. The brief asks for "axe and snapshots". | A layout regression on either list screen would pass CI. | Add a `snap()` of the waiting list and of Monthly payments, masking the seed's dates, when the lead makes the Linux baselines. | confirmed (read) |
| 5 | low | `packages/domain/tests/security/agent-refusals.test.ts` lines 121-122 | `FN5_INPUTS` was inserted between J2's doc comment and `J2_LENDER_INPUTS`, so J2's comment now sits above FN5's block. | It misleads a reader of the sweep. | Move the FN5 block above the J2 comment (one line). | confirmed |

**The brief's checklist**
- Nobody approves or rejects their own claim. Sound on every path: the machine's `notOwnClaim` uses the claim's `employees.user_id` (read through `app.expense_claimants()`, never the acting principal), and the guard repeats the check for any write as `app_user`. It still holds under invoker rights, because `employees_read` always shows a person their own row. The domain and db suites cover all three steps and pass on this slot.
- The Accounts step is never taken by the manager approver: the machine's `accountsStep` and the guard's `old.manager_approved_by = v_actor`. The waiting list also drops those claims.
- A team approver decides only for the people they manage. `app.expense_manages()` checks that the manager record is the caller's, in post and in the same company. It is used in the read policy, the decide policy and the guard, and `assertManagesEmployee()` applies the same rule in the commands. Leave's behaviour is unchanged (HR1's `hr.test.ts` passes, 34 cases).
- Drafts reach no approver: `state <> 'draft'` in the read policy, the claimants definer and the claim page. The Executive's draft read is F4's policy, as the brief chose.
- Over-limit lines are flagged and shown, never refused, and keep the limit they had at submit (`policy_limit` with its check). A role limit beats the category limit (tested).
- Each approved claim is in exactly one run, also under a race. The definer locks in id order and re-checks the run after its locks, the unique key is mapped through `constraintReasons`, and the test of two runs at once passes. A claim approved during a run commits into the next month's run. Finding 1 is the exception: some months cannot be paid at all.
- Job costs are written once per project line (`on conflict do nothing` on `(ref_type, ref_id)`, inside the Accounts step's transaction). They are readable only with `finance.cost.read`, on both pools, and written by no request role. No cost appears in a DTO, the audit (`state`, `claimTotal`, `rejectionReason` only), the export or an event.
- Receipts open only for the claim's readers: `files_expense_receipt_approver_read` goes through the lines' row security, and `openFile` reads under that row security.
- `app.expense_claims_guard()` keeps F4's draft → submitted block word for word (compared against 0318).
- No agent takes any step: all five commands are `peopleOnly` and in the sweep, and `accounts_approve` is also in `INPUTS`. The sweep passed (86 cases together with the FN5 command file).

**Also checked and sound**
- Every definer checks its permission or read rule in its body, sets `search_path = ''`, and revokes `public` and `readonly_reporter`. The three read definers are granted to `app_reader` and are in the grants list.
- The new tables have forced row security, are append-only, and are in `ENTITY_TABLES`, the matrix fixture and the matrix rules. Money is `numeric(14,2)`, and over-by amounts are worked in paise.
- The web layer: named `executeQuery()` reads, writes through `executeCommand()` with idempotency keys, `screenAccess(navRequires())` plus the `anyOf` check, and `finance.payment.write` on Monthly payments. Browser code imports only types from `@shakti/contracts`, and nothing reads a connection or secret at import time.
- Copy is all in `en.json`, and `copy-lint` is clean. The documents (DATABASE §6.7 and its definer rows, the SECURITY line, PRD FIN-07, the phase5 Built note) match the code, and `docs/data` and `docs/state-machines` are current (`data-docs` and `render` tests pass). The EXPLAIN results are recorded from the spike.

**Run here** (slot database on 54331, migrated and seeded first, every command through `heavy.sh`): db `expense-approval` 13 passed; `role-entity-matrix`, `grants` and `enum-sync` 441 passed; domain `expense-approval` with `agent-refusals` 86 passed; `attendance-expenses` 25 passed; `hr` commands and queries 34 passed; `reader-parity` 8 passed; `data-docs` 18 passed; `render` with `expense-limits` 35 passed; `copy-lint` clean. The finding 1 reproduction ran as `app_user`, and its rows were removed afterwards.

**Not run or not checked:** the journeys (`e2e/expense-approval.spec.ts`; a review session cannot sign in), so I did not run them and checked them only by reading. I did not see any screenshots, so no layout check was possible: the new baseline and the remade full-page ones are still the lead's to make. Not run here: the whole `pnpm test:security`, `pnpm build`, `js-budget` and whole-repository lint; the builder reports them green. `js-budget.json` is a checks file, so the pull request needs the owner's `checks-ok`.

### Re-check, 02-12-2026, cloud review lane (slice-reviewer, Opus 5.5 at high)
Read `git diff b1757d2e0..9897f43fe` (766fe80e3, f2e06f331, 9897f43fe) against the five findings above. No file under `packages/domain/src`, `packages/contracts` or `apps/web/src` changed; the fix is migration 0323, tests, the journeys' seed and spec, and documents. Verdict: **all five findings are fixed, and the fix introduced nothing new; nothing blocks the merge.**

| # | Was | Now | Evidence |
|---|---|---|---|
| 1 | high | fixed | 0323 redefines `app.expense_claims_guard()`. The own-claim check runs only for `v_step in ('manager', 'accounts', 'reject')`; a null actor is still refused at every step (its own message, still 42501). The reimburse branch keeps `finance.payment.write:entity`, a run of the claim's company whose month ended after the approval, and `approved` → `reimbursed` only. The new db case pays the payer's own approved claim (approved by the GM and `accounts2`) and another's through `app.expense_reimburse_month()` as `app_user`; the domain case does the same through `reimburseExpenses`, with the preview listing both and `claimCount` equal to it. Both passed here. |
| 2 | low | fixed | Each step's stamp must be at or after the one it follows (`submitted_at`, then `manager_approved_at`; a rejection after whichever came last) and at most 2 minutes ahead of `now()`; a missing stamp fails closed through `is not true`. `reimbursed_at` is the definer's `now()`, and that is after `approved_at`, since `approved_at < v_until <= now()`. The db case refuses early and future stamps at the manager step, a rejection at either step and the Accounts step, and then accepts them in order. The domain case refuses them as `forbidden` through the commands; with no domain source changed, the guard is the only thing that can refuse them. |
| 3 | low | fixed | The seed's take-back (both triggers off and on again, the update and the delete) is in one `m.begin()`, as in the precedents. The seed's claims are now sent at the start of India's day, so a decision the journeys take later that day is never stamped before the submission. |
| 4 | low | fixed (baselines still to make) | `snap()` of `expense-claims-waiting` (dates masked) and of `expense-payments` before any payment (years and the Month field masked). Neither has a baseline in the tree yet; the lead makes them in the Linux image. |
| 5 | low | fixed | FN5's block sits above J2's comment in `agent-refusals.test.ts`. |

**The decisions still refuse one's own claim on every path.** On the domain side, nothing changed (no source file in the diff): `notOwnClaim` still covers the manager step, the Accounts step and a rejection. In the database, the three decision steps run the own-claim check, and any other move falls through to F4's block, which refuses everything but draft → submitted. A stamp written outside its own step is still refused. The db and domain own-claim cases for all three steps are unchanged and pass.

**Also checked:**
- F4's draft → submitted block in 0323 is identical to 0318's (diffed).
- The whole guard diffed against 0321 shows only the changes above.
- `main` has no later migration that redefines the guard (its last is 0319).
- The 0323 snapshot chains to 0322 with identical tables.
- DATABASE §6.7, SECURITY's FN5 line and phase5 §8.1 match the guard, and `docs/data` is current.
- The new tests' months (1981 to 1999 for the domain case, 2000 to 2024 for the db case) and the 2025 stamp claims do not collide with the older cases' months. The journeys pay company 1 and the suites company 2.

**Run here** (slot database on 54331, migrated first, every command through `heavy.sh`):
- db `expense-approval`: 15 passed.
- domain `expense-approval` with `agent-refusals`: 88 passed.
- `data-docs`: 18 passed.
- eslint on the five changed code files: clean.

**Not run:**
- The journeys (`e2e/expense-approval.spec.ts`): this session cannot sign in, so they were checked by reading only.
- No screenshots seen.
- The whole `pnpm test:security`, typecheck and whole-repository lint: the builder reports them green.

## Integration

### Integration ahead-prep after J9, 02-12-2026, cloud (an agent of the lead session, the lead's VM, worktree `/home/user/shakti-wt/fn5-expense-approval`, branch `prep/fn5-expense-approval`, Postgres 54331, app 3031; integrate.sh on 54340): prepped
**Verdict: prepped.** Every `integrate.sh` part ends INTEGRATION PARTIAL, and all three projects' journeys pass in both the update and the verify run. The merge broke one thing: three shared pages' script budgets, now raised by 1 kB. One layout point of the slice's own, which no test catches, is below.

**Merges** (§5, premerge `43fe87a03`):
1. `origin/main` at `7e0c3bd86` (#349 F4, #350): already in the branch, so `git merge` answered "Already up to date" and made no commit.
2. `prep/j9-visit-booking` at `411ceee36` (AU1's head, TC3's prepped head and J9's), taken by the merge commit `e218f5428`.
   - Conflicts:
     - `client-namespaces.ts` (by hand): `/finance` loads `collections`, `common`, `finance`, `reconciliation`, `stockValuation`, with TC3's and FN5's comments.
     - `en.json` (`merge-json.py`): no key changed on both sides.
     - `copy-lint.config.json` (`merge-copylint.py`): every key of both sides kept, 374 keys, none twice. The helper matches only a hunk that ends `>>>>>>> origin/main`, so the marker was renamed to that first.
     - `docs/data/*`: J9's, then `pnpm db:docs`.
     - The journal and snapshots 0320 to 0323: `renumber-migrations.mjs`.
   - `pnpm install --offline --frozen-lockfile` ("Lockfile is up to date"), then `node tools/integration/renumber-migrations.mjs 411ceee36 43fe87a03`.
   - `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` and `machines:docs` regenerated.
   - `.env` already holds every key of `.env.example`, and every URL stays on 54331.

**Migrations:** `0320_fn5_expense_approval` → `0332`, `0321_fn5_expense_approval_rls` → `0333`, `0322_fn5_expense_team_list` → `0334`, `0323_fn5_expense_guard_steps` → `0335`.
- Journal times come after `0331_j9_recheck_fixes`'s.
- Each SQL file is byte for byte as before (diffed).
- No stale `03xx_fn5_*` file was left, and the journal ends 0329, 0330, 0331 (J9), then 0332 to 0335 (FN5).
- `05-database.md` cites the new numbers: the five FN5 functions (0333, 0334), and `job_cost_entries`, `expense_reimbursements` (0332, 0333), `expense_claims` (FN5 0332, 0333, 0335) and `expense_lines` (FN5 0332, 0333). AU1's `agent_run_traces` keeps its 0322.
- No migration or code comment cites an FN5 number (0333's mention of F4's 0318 stays true).

**Redefinitions checked against the merged tree's latest**
| Definition | Latest before FN5 | Result |
|---|---|---|
| `app.expense_claims_guard()` (0333, then 0335) | F4's 0318 | No migration of AU1, TC3 or J9 (0320 to 0331) touches it. Every line of 0318's guard is in 0335 (diff: no line of 0318 missing). 0335 differs from 0333 only in the fix round's changes (the own-claim check only for the three decisions). |
| `app.platform_only_permissions()`, `app.role_may_hold()` | J9's 0328 (after TC3's 0325, AU1's 0321) | FN5 does not redefine them (grep of 0332 to 0335). |
| `app.file_purpose_grant()`, `files_purpose_check` | F4's 0318 | Not redefined; 0333 only adds the `files_expense_receipt_approver_read` policy and says they stay as they are. |
| The notice checks, `app.notice_executives()` | AU1's 0323 | Not touched by FN5. |
| FN5's checks and keys (`expense_claims_*_check`, `expense_lines_*_check`, `job_cost_entries_project_fk` and `_so_fk`, `expense_claims_reimbursement_fk`) | — | All on F4's or FN5's own tables. No AU1, TC3 or J9 migration touches `expense_*` or `job_cost_entries`. |
| Shared lists | — | None of FN5's added lines is used twice: the testing lists, matrix fixture, enum-sync, grants, registry, domain index, contracts, `nav.ts`, `audit.ts`, `contract-values.ts`, reader parity, agent refusals and workshop defaults. The repeats found are separate lists (`EXPENSE_CLAIM_STATES` beside `EXPENSE_APPROVAL_VIEWS`; the expenses menu entry and My expenses' share an icon). Journey users: no key or email twice. |

Typecheck right after the merge: 12 tasks successful.

**`integrate.sh`** (fresh Postgres on 54340, each part through `heavy.sh`, in the background):
- `install lint format copylint generated typecheck`: INTEGRATION PARTIAL, every step rc=0.
- `unit`: INTEGRATION PARTIAL. Results:
  - db: 16 files, 196 tests.
  - contracts: 27 files, 349 tests.
  - domain: 136 files, 3466 tests.
  - web: 190 files, 1399 passed and 1 skipped.
  - tokens: 3 files, 146 tests.
  - ui: 11 files, 107 tests.
  - copy-lint: 1 file, 17 tests.
  - voice: 5 files, 49 tests.
  - voice-agent: 5 files, 23 tests.
  - tally-connector: 11 files, 68 passed and 1 skipped.
- `security dbverify`: INTEGRATION PARTIAL. Results:
  - db: 85 files, 2632 tests.
  - domain: 139 files, 2044 tests.
  - web: 52 files, 595 passed and 2 skipped.
  - `db:verify`: "db: every migration is applied as it is on disk".
- `audit build jsbudget gitleaks`: the first run failed at `jsbudget` only. Three pages that are not FN5's were at their budgets:
  - `/inventory/stock/[entityId]/[itemId]`: 252.0 kB, budget 252.
  - `/catalogue`: 251.0 kB, budget 251.
  - `/admin/activity`: 242.0 kB, budget 242.

  Each passed beside J9's, TC3's and AU1's menu entries before the merge; FN5's Expense claims menu entry is what pushes them over. `48ecec78c` raises each by 1 kB, with the reason, as J9's `/admin/agents` raise did. The rerun was INTEGRATION PARTIAL:
  - The audit found 5 moderate advisories, all already reviewed and ignored.
  - The build passed.
  - js-budget: "Every page is within its budget (102 pages)".
  - gitleaks: 145 commits, no leaks.
- FN5's three budget entries (`/finance/expenses` 245, measured 232.9; `/finance/expenses/[id]` 241, measured 229.5; `/finance/expenses/reimbursements` 242, measured 229.9) are new pages, not raises. Every page must name its own, so none could be dropped. FN5 raises no existing page's budget.

**Journeys and Linux baselines** (`e2e:snap`, each run on a fresh 54331 from `fresh-db.sh`)
| Project | Update (`--update-snapshots=changed`) | Verify |
|---|---|---|
| desktop-light | 303 passed, 1 skipped; 3 new and 15 changed pictures | 303 passed, 1 skipped; nothing changed |
| desktop-dark | 287 passed, 17 skipped; 3 new and 15 changed | 287 passed, 17 skipped; nothing changed |
| phone | 287 passed, 17 skipped; 3 new and 4 changed | 287 passed, 17 skipped; nothing changed |

Pictures (`44ec9a6db` desktop-light, `e9eca7f49` desktop-dark, `6f4ddf056` phone). Each new picture was opened, and each changed one was compared with its old one by pixel diff and by eye:
- New, all three projects: `expense-approval.spec.ts`'s `expense-claims-waiting`, `expense-claim-waiting` and `expense-payments`.
  - The waiting list and claim are Neha Saini's claims. The totals are offset per project (₹1,430.00, ₹1,431.00, ₹1,432.00).
  - The dates and the Month field are masked.
  - The payments page shows the seeded paid month (1 claim, ₹1,111.00).
- Changed on desktop (light and dark, 15 each): the Expense claims menu entry.
  - Eleven pictures differ only in the menu's masked block, which is 34 px taller (one more entry): `admin.spec.ts/design`, `agents.spec.ts/admin-agents`, `finance.spec.ts/finance-order-payments-accounts`, `imports.spec.ts/imports-identity-left-out` and `imports-job`, `integrations.spec.ts/integration-health`, `inventory.spec.ts/stock-hubs`, `leads.spec.ts/leads-new-teamLead` (the team lead holds `finance.expense.approve:team`), `pipelines.spec.ts/settings-pipelines`, `projects.spec.ts/project-page` and `schedule.spec.ts/schedule-board-day`. Dark's `leads-new-teamLead` also has 95 scattered pixels off by 1 in one channel, which is rendering noise.
  - The four `targets.spec.ts` home screens (`home-accounts`, `home-executive`, `home-general-manager`, `home-team-lead`) gain the "Expense claims" tile ("Approve the expense claims waiting for you and pay each month."), and the tiles after it move one place.
- Changed on phone (4): the same four home screens, each 110 px taller for the tile.
- No other picture changed.

**Layout point (the slice's own, not the merge; no test fails):** on `expense-claim-waiting`, the over-limit badge "₹250.00 over the limit of ₹1,000.00" does not fit.
- On desktop, it runs under the "Open receipt" button, and the amount's last digits are hidden ("₹1,000.0").
- On phone, it runs a few pixels past the card's right edge.

A fix (letting the badge wrap, or giving the limit column more room) needs the three pictures remade.

**Commits:** the merge `e218f5428`, the budgets `48ecec78c`, and the pictures `44ec9a6db`, `e9eca7f49` and `6f4ddf056`. Before this entry the tree was `f90c90fe888547803270c632caafc625cc4a9cc3` (`6f4ddf056`). The final tree, with this entry, is in the report to the lead.

**Next:** once J9 has merged, the lead merges `main` into `feat/fn5-expense-approval`, takes this resolution (`git checkout prep/fn5-expense-approval -- .`) and compares the trees. `js-budget.json` is a checks file, so the pull request waits for the owner's `checks-ok`.
