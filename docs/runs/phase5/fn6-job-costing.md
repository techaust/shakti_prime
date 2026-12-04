# FN6 Job costing and project profit (Phase 5, wave 3)

| | |
|---|---|
| Branch | `feat/fn6-job-costing` on GitHub, from `main` `31e56c06` (the brief only); the build starts once FN5 (and with it F4), J6, TC3 and D2 have merged, with `main` taken in by a merge commit first |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): every cost and margin behind `finance.cost.read`, writers into a restricted table on other slices' write paths (the stock ledger, J6's charges, R3's claims), and revenue read from Tally |
| Usage | brief drafted 01-12-2026 14:25 UTC by a brief lane (Opus 5.5 at high); build lane to the early check 02-12-2026 07:50 to 09:55 UTC (Opus 5.5 at high); screens lane to done 02-12-2026 10:00 to 11:15 UTC (Opus 5.5 at high); fix round 02-12-2026 11:50 to 13:10 UTC (Opus 5.5 at high) |
| State | briefed (the lead read it 01-12-2026: every point marked lead to confirm is confirmed; point 14 settled below) |
| Next step | the build lane opens once FN5 has merged (with J6, TC3 and D2 on main) and the cap allows; the builder takes main in by a merge commit first |

## Brief
**The lead, 01-12-2026, point 14:** (a) the taxable value is the voucher's amount less the entries of ledgers named as GST, by a named default the Tally visit (FIN-1) confirms; (b) the budget is fixed when the order is confirmed; (c) a supplier's credit on a warranty claim reduces the job's warranty cost; (d) margin by engineer counts a job in full under each engineer who visited it, and the screen says in one sentence that those rows do not add up to the company's.

Build [phase5 §8.2](../../03-roadmap-appendix/phase5.md#82-fn6-job-costing-and-project-profit) as written, with question 10 (a) as decided: revenue is the taxable value of the Tally sales vouchers linked to the order or project, without GST, and a credit note reduces it; margin shows only with `finance.cost.read`. It answers PRD FIN-05 (a project's cost is the sum of its material at moving-average cost, labour, approved expenses, warranty replacements and other direct costs, from a pure tested roll-up; no cost or margin reaches a person or agent without `finance.cost.read`), the margin part of RPT-01 as queries RP1b will call, and [BLUEPRINT §8.8](../../01-blueprint.md#88-finance--job-costing)'s "budget (quote BOM at cost) vs actual; margin by project, segment, entity and engineer". Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) (the `add-table` skill); FN6 adds no command unless point 9's choice changes, so [AGENTS §5](../../../AGENTS.md#5-domain-commands) applies to its queries' access rules only. Points the design leaves open, settled here:

1. **What this slice needs first.** None of these is on `main` yet; each is queued or briefed on its branch, and the build does not start until all four have merged. Then take `main` into this branch by a merge commit (never a rebase, never a queued branch itself) and build on their code as merged.
   - **FN5** (`feat/fn5-expense-approval`, run file `fn5-expense-approval.md` of Phase 5 on that branch, briefed, waiting for F4): creates `job_cost_entries` (DATABASE §6.7's columns: `entity_id`, `project_id` or `so_id` exactly one, `type` `material`, `labour`, `expense`, `warranty` or `other`, `amount`, `incurred_on`, `ref_type`, `ref_id`, `created_at`, `created_by`; append-only, unique on `(ref_type, ref_id)`, forced row security, read only with `finance.cost.read` on both pools, written by no request role) and writes its `expense` rows from `app.expense_claim_cost_entries()` at Accounts' approval. FN6 reads those rows and adds the other writers.
   - **J6** (`feat/j6-qc-costs`, run file `j6-qc-costs.md` of Phase 4, prepped): `project_cost_lines` (`labour`, `contractor`, `other_direct`; signed, a reversal is a line of negative quantity and amount naming its line), `projects.cost.write`, and the project page's Costs tab (`costs-panel.tsx`, `getProjectCosts`).
   - **TC3** (`feat/tc3-reconciliation`, run file `tc3-reconciliation.md` of Phase 5, prepped): `reconciliation_links` (each link names the order it resolves to in `sales_order_id`, whatever its `ref_type`; a link stands while no later row names it in `reverses_id`), with the vouchers' states after a tombstone or an alteration.
   - **D2** (`feat/d2-dispatch`, run file `d2-dispatch.md` of Phase 3, prepped): the `issue` movements of a dispatch (`ref_type` `dispatch`, `ref_id` the dispatch, whose `sales_order_id` is null only for a transfer) and `dispatch_serials`, which tell which order a delivered serial left with. The lead's note names J6, TC3 and FN5; material at moving average has no source without D2's issues, so D2 is added here (lead to confirm).
   - F4 comes in with FN5. R2 (returns), HR3, RP1a and RP1b are not needed: point 3 says what R2 adds and point 10 what RP1b takes.

2. **A job is a sales order.** A project belongs to exactly one order (J1's `projects.sales_order_id`, one live project per order), so the job is the order with its projects (lead to confirm).
   - Material and warranty entries carry the order (`so_id`), because their sources (a dispatch, a delivered serial) know the order and not always a project.
   - Labour, contractor, other direct and expense entries carry the project (`project_id`), because J6's charges and FN5's expense lines name a project.
   - A job's cost is its order's entries plus the entries of every project of that order, a cancelled project's included (its money was spent).
   - The project page and the job sheet show the same figures, read by the same query.

3. **The writers of `job_cost_entries`.** Each is written in its source's own transaction, by a trigger function (`security definer`, `search_path = ''`, owned like the other definers) on the source's table, so no path that makes a source can skip its entry and nobody writes one by hand (lead to confirm; the alternative is an event worker under a new platform-only key, which redefines `app.platform_only_permissions()` beside TC3, D2, AU1 and DP1 and leaves a window in which the costs lag). Every row is once per source: FN5's unique `(ref_type, ref_id)` with `on conflict do nothing`. `incurred_on` is the source's day in India (IST); `created_by` is the source's own actor. Amounts are signed and never zero.
   - **Material** (`material`, `ref_type` `stock_movement`): after insert on `stock_movement_costs` (which `app.stock_move()` writes beside each movement), for an `issue` whose dispatch carries an order, `round(qty × unit_cost, 2)` on the order. A transfer's issue writes nothing. Do not redefine `app.stock_move()` or any D2 definer.
   - **Returns** (R2, `feat/r2-returns-surplus`, briefed, waiting for D2): a customer return received back into quarantine at the cost its issue left with is a negative `material` row on the order, keyed by its own movement. Whichever of R2 and FN6 merges second adds it, from the other's latest text. Leftovers logged into the surplus pool are at zero value and change no job (R2's question 11 (a)). Until R2 merges, FN6 has no returns to subtract, and the report says so.
   - **Labour and other direct costs** (J6): after insert on `project_cost_lines`, `labour` and `contractor` lines as `labour`, `other_direct` as `other`, at the line's signed amount on its project (`ref_type` `project_cost_line`). A reversal is its own negative row. These are the "other direct costs entered by Accounts" of phase5 §5: J6's charges are entered by holders of `projects.cost.write` (Executive, Accounts).
   - **Warranty** (R3, on `main`): after insert or update of `warranty_claim_costs`, its `replacement_cost` once set is a `warranty` row (`ref_type` `warranty_replacement`, `ref_id` the claim), and its `supplier_credit_amount` once set a negative `warranty` row (`ref_type` `warranty_credit`), so the job bears the replacement less what the supplier credited (lead to confirm). The job is the order whose delivered dispatch carried the failed serial (D2's `dispatch_serials`). A serial entered through the installed-base import, or delivered before D2, has no order: its claim costs stay on the claim's sheet and write no entry (lead to confirm). Do not redefine R3's definers.
   - **Expenses** stay FN5's writer, unchanged.
   - **FN5's checks.** If FN5 built `amount > 0` or a `ref_type` check naming only `expense_line`, widen them from FN5's latest text to `amount <> 0` and FN5's values plus `stock_movement`, `project_cost_line`, `warranty_replacement` and `warranty_credit`, under a comment naming FN6 (lead to confirm; if FN5's build has not begun, the lead may tell FN5 to build them so). Add the indexes the job reads need, `(entity_id, so_id)` and `(entity_id, project_id)`, if FN5 has not.
   - **Sources made before FN6:** the custom migration backfills an entry for every existing source by the same rules, with `on conflict do nothing`, so a rerun writes nothing twice.
   - No new permission, no platform-only key, no event, and no request role gains a write grant on `job_cost_entries`.

4. **The budget: the order's bill of materials at cost**, fixed when the order is confirmed (lead to confirm; the alternative of reading today's averages moves the budget after the sale, which is no budget).
   - A new restricted table `job_budgets`: `entity_id`, `sales_order_id` (a composite foreign key with the company, unique), `amount` `numeric(14,2)`, `uncosted_items` (how many of its items had no cost), `taken_at`. Append-only, never changed; forced row security; read with `finance.cost.read` for the company on both pools; no request role writes it.
   - Written by a trigger on `sales_orders` when an order first reaches `confirmed` (`on conflict do nothing`, so TC3's reopen and R2's return to `confirmed` take no second budget). The order's lines are the quote's snapshot; a kit line counts its components from `kit_components` as they stand at confirmation. Each item is costed at `item_costs.moving_avg_cost`, else `last_positive_avg_cost`; an item with neither counts in `uncosted_items`, and the budget shows as incomplete.
   - Orders confirmed before FN6 are backfilled in the migration at the averages of that day, and `taken_at` says so (lead to confirm).
   - The budget is material, so the variance is the actual material less the budget; the other costs show beside it with no budget of their own (lead to confirm).

5. **Revenue (question 10 (a)).** A job's revenue is the sum of the taxable values of the sales vouchers whose links to its order stand, less the taxable values of its standing credit notes. A voucher tombstoned or reversed counts nothing (TC3 also undoes its link). A purchase or debit note is never revenue.
   - The taxable value comes from a pure function, `voucherTaxableValue()`, beside the roll-up. Tally's voucher as TC2 stores it carries the total with GST (`amount`) and the ledger and inventory entries (`payload_json`); it carries no taxable value of its own and no ledger groups. The function's rule is point 14's question a; until the lead decides, build option (a): the voucher's amount less the absolute amounts of its GST ledger entries, a GST entry being one whose ledger name holds one of the words of a new named default, `WORKSHOP_DEFAULTS.finance.gstLedgerWords` (`CGST`, `SGST`, `UTGST`, `IGST`, `Cess`, matched as whole words in any case), never below zero. Add the confirmation of the GST ledgers' names to the workshop pack's FIN-1 line (lead to confirm).
   - Read revenue under the viewer's own `finance.read` (TC3's policies over the order); nothing widens it.

6. **The roll-up, `rollupJobCost()`**, pure, in `packages/domain/src/finance/job-cost.ts`, in paise as `bigint`:
   - In: a job's entries by type, its budget (or none, with `uncosted_items`), its revenue vouchers' taxable values with their signs.
   - Out: material, labour, expense, warranty and other; the total cost; the budget and the variance; revenue; margin (revenue less total cost); the margin as a share of revenue in basis points, null while revenue is zero or below; and the flags the screens show (no revenue yet, budget incomplete).
   - `rollupJobCosts()` adds jobs into groups. A job counts once in its company's and its segment's row. Under engineers it counts in full in each engineer's row, so the engineers' rows do not add up to the company's, and the screen says so in one sentence (lead to confirm).
   - Tests: a property test of both against hand sums over generated jobs, written with a seeded generator of the test's own (no new package).

7. **The dimensions** (lead to confirm each):
   - **Company:** the order's.
   - **Segment:** RP1a's rule: the pipeline segment of the order's lead (through its quote or opportunity); a dealer's order with no lead is `dealer_wholesale`; else the project's segment; else "No segment". If RP1a has merged, call its helper; otherwise write one helper that RP1a then calls, and whichever merges second keeps a single helper.
   - **Engineer:** the people who did the project's visits: J5's `schedule_slots` not cancelled, the slot's engineer or each member of its crew as the crew stands now (crews keep no history). An order with no project, or a project with no visit, is under "No engineer".

8. **Access.** Queries in `packages/domain/src/queries/finance/job-costs.ts`, through `executeQuery()` on the reader pool where it is set up:
   - `listJobCosts` (one company, orders confirmed in a period of IST dates, at most 366 days, this month by default; keyset on `(entity_id, confirmed_at, id)` newest first, 50 a page; filters segment, engineer and the order's state);
   - `getJobCost` (one order: its entries by type with each source named, its budget, its revenue vouchers by number, day and taxable value, its roll-up);
   - `readJobCostSummary` (the period's jobs added up by company, segment or engineer, for one company or every company the viewer reads at `all`; the query RP1b's Executive home and job-cost variance call).
   - Each refuses before reading without `finance.cost.read` and `finance.read` for the company (the Executive and Accounts hold both), as J6's `getProjectCosts` refuses (lead to confirm). Row security decides every row; no definer widens a read.
   - Whitelisted DTOs in `packages/contracts/src/finance/job-costs.ts`, amounts as strings. No cost or margin in an event, audit value, notification, log line or agent input. Every agent principal, `system:workers` and a voice session are refused (none holds `finance.cost.read`).
   - `job_budgets` and FN6's columns go into the testing lists (`ENTITY_TABLES`), the role × company fixture, `app_reader` grants, `NARROWER`, `enum-sync` where a check pairs a contract enum, `cost-permissions.test.ts`'s restricted tables, and DATABASE §6.7.

9. **No command and no export in FN6** (lead to confirm). The writers are triggers, and a job's figures change only through their sources' own commands (dispatch, J6's charges, FN5's approval, R3's claim, TC3's links). The download of job costs is RP1b's, as an entry of RP1a's `reports.report.export` list, audited with its filters and row count. If the lead wants Accounts to download from `/finance/job-costs` now, add `finance.job_costs.export` as FN3's `finance.ageing.export` is (`reports.export` with `finance.cost.read`, people only, audited with the company, period and row count, never an amount), with its denied, wrong-company and happy-path tests.

10. **Screens** (web only).
    - **Finance › Job costs, `/finance/job-costs`.** A menu entry requiring `finance.cost.read` and `finance.read` at `entity`; its page guard asks the same, and anyone else gets not-found.
      - The company, the period and a view: jobs (the list) or totals by segment, by company (all companies, for the Executive) or by engineer.
      - Each job row: order number, project number, customer, segment, budget, cost, revenue, margin and its share, and the flags "No revenue yet" and "Budget incomplete".
    - **The job sheet, `/finance/job-costs/[orderId]`.** The roll-up; the entries by type, each naming its source (the dispatch number, the charge, the expense claim, the warranty claim); the budget with its day; the revenue vouchers.
    - **The project page's Costs tab** (J6's, already shown only with `finance.cost.read`): a summary above J6's charges (cost by type, budget and variance, revenue, margin) with a link to the job sheet: one addition under a comment naming FN6. Revenue and margin show only to a viewer who also holds `finance.read`.
    - The page helpers in `apps/web/src/screens/job-costs.ts`; copy in `en.json` (`finance.jobCosts.*`), plain words throughout ("margin", "budget", "cost"); stat tiles and tables from `packages/ui` only, no chart package; dates as `<time>`.
    - Budgets in `js-budget.json` as measured (a checks file: the owner's `checks-ok`), or none once the menu-rendering slice has merged (DECISIONS, 01-12-2026). If HP1 has merged, each new route gets its help file under `apps/web/help/`.

11. **Journeys** (`apps/web/e2e/job-costs.spec.ts`, its seed in `apps/web/e2e/setup/job-costs.ts`, made through the seed's existing paths). The seed gives one company a confirmed order with a project, a delivered dispatch, a J6 labour charge and its reversal, an approved FN5 expense line, a warranty replacement with a supplier credit, a linked sales voucher with GST and a credit note, and a visit by a seeded engineer.
    1. Accounts opens Job costs, finds the job with its cost by type, budget, revenue and margin, opens its sheet and sees each source.
    2. Accounts switches to totals by segment and by engineer.
    3. The Executive sees the summary on the project's Costs tab.
    4. The General Manager and the Inventory Manager have no menu entry and get not-found on `/finance/job-costs` and on the job sheet. The Project Manager sees no Costs tab.

    With axe and snapshots; a run's numbers and times masked.

12. **Measures.** Run `EXPLAIN (ANALYZE)` under row security as `app_user` and `app_reader`, at 4 companies of 1,000 jobs each, about 30 entries and 2 vouchers a job (G5's roll-up measure for 1,000 projects is the yardstick), for the job list, the job sheet and each summary view, and for each writer's lookup inside its trigger (the movement's dispatch, the serial's dispatch). Put the spike in `packages/domain/tests/spike/job-costs-explain.ts`.

13. **Documents.**
    - phase5 §8.2's "Built (FN6)" note.
    - DATABASE §6.7: `job_budgets`, the writers of `job_cost_entries` and FN6's checks; §4.1 for the trigger functions.
    - SECURITY: the FN6 line, with §3.2 unchanged.
    - PRD FIN-05's test row; RPT-01's row names FN6's queries.
    - `docs/data`, regenerated.

14. **Questions the lead settles before the build lane** (any may be the owner's):
    - a. **The taxable value of a Tally voucher.** (a) The default of point 5: the amount less the entries of ledgers named as GST, by a named default the Tally visit (FIN-1) confirms. Recommended: it needs nothing new from the connector and is exact while the ledgers are named as Tally's GST set-up names them. (b) The connector sends each ledger entry's group, so a GST entry is one under Duties & Taxes: exact, but a change to TC1's reader and the contract (TC4's branch, and the field names are confirmed only at the Tally visit). (c) The voucher's amount in proportion to the order's own taxable share of its total: needs nothing from Tally, but is only exact when one invoice covers the whole order at the order's rates.
    - b. **The budget fixed at confirmation** (point 4) or read at today's averages.
    - c. **A supplier's credit on a warranty claim** reduces the job's warranty cost (point 3), or stays off the job.
    - d. **Margin by engineer** counts a job in full under each engineer who visited it (points 6 and 7), or under the project's owner (J1's `owner_id`, one per project, so the rows add up).

**Early check (Tier A):** once `job_budgets`, the trigger functions, the backfill, the widened checks, `rollupJobCost()`, `voucherTaxableValue()`, the three queries and their tests are committed, write a short report and push `report: fn6-job-costing early check`, then stop. The tests to commit first:
- **The roll-up.** The property test of `rollupJobCost()` and `rollupJobCosts()` against hand sums; the margin share null at zero revenue; the engineers' rows counting a job in each.
- **The writers, on real Postgres.**
  - A dispatch's issue writes one `material` entry at quantity × the movement's unit cost; a transfer writes none.
  - A J6 charge and its reversal write a positive and a negative entry, which add to zero.
  - A warranty replacement and its supplier credit write their two entries on the order that delivered the failed serial; an installed-base serial's claim writes none.
  - Running the backfill again, or making a source twice, writes nothing twice.
  - For every job, the entries equal their sources.
- **The budget.** Taken once at confirmation, with a kit counted by its components and an item with no cost counted as uncosted; an order reopened or confirmed again takes no second budget.
- **Revenue.** `voucherTaxableValue()` on fixtures: CGST with SGST, IGST, a credit note, a voucher with no GST entry. A sales voucher less a credit note gives the job's revenue; a tombstoned or unlinked voucher drops out.
- **Isolation.**
  - `job_cost_entries` and `job_budgets` read per role × company on both pools only with `finance.cost.read`; written by no request role.
  - The three queries are refused for the General Manager, the Inventory Manager, the Project Manager, every agent principal, `system:workers` and a voice session, and for another company.

Files owned:
- `job_budgets` and its migrations; FN6's custom migration (the trigger functions and triggers, the backfill, the widened checks and indexes on `job_cost_entries`).
- `packages/domain/src/finance/job-cost.ts` (`rollupJobCost()`, `rollupJobCosts()`, `voucherTaxableValue()`) and its tests.
- `packages/domain/src/queries/finance/job-costs.ts`; `packages/contracts/src/finance/job-costs.ts`.
- `apps/web/src/app/(bos)/finance/job-costs`, `apps/web/src/screens/job-costs.ts`, its actions; the FN6 summary block on J6's Costs tab.
- `packages/domain/tests/spike/job-costs-explain.ts`; `apps/web/e2e/job-costs.spec.ts` and its seed.

Do not touch:
- `app.stock_move()`, X4's reason registry, D2's tables and definers (`app.dispatch_post()` and the rest).
- J6's `project_cost_lines`, its policies, commands and queries, and its Costs tab beyond the summary block.
- FN5's expense writer, `app.expense_claim_cost_entries()` and its definers; `job_cost_entries`' columns beyond point 3's checks and indexes.
- TC3's `reconciliation_links`, `payments`, the matcher and the review queue; TC2's ingest and the `tally_*` tables; the connector (TC1, TC4).
- R3's claims and definers; R2's returns (point 3 says who adds the return rows).
- RP1a's report library, its export and the home; RP1b's margins on the home and its library entries.
- `app.platform_only_permissions()`.

Review checklist:
- No cost, budget or margin reaches anyone without `finance.cost.read` on any path: row security on both pools, the DTOs, events, audit values, notifications, logs, agents, `system:workers`, a voice session.
- Each source writes its entry once, in its own transaction, and a person writes none; the entries of every job equal their sources, the backfill included.
- `rollupJobCost()` is pure, in paise, and its property test holds.
- Revenue is taxable, without GST: standing links only, credit notes subtracted, tombstoned and reversed vouchers out, purchases never.
- The budget is fixed once, at the first confirmation.
- No redefinition of `app.stock_move()`, a D2, R3, J6, TC3 or FN5 definer, or `app.platform_only_permissions()`; FN5's checks widened from its latest text with every value kept.
- `EXPLAIN (ANALYZE)` for the list, the sheet, each summary view and each trigger's lookup.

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
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: fn6-job-costing <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: fn6-job-costing blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last at the time you take `main` in (0304 on 01-12-2026, before F4's, J6's, TC3's, D2's and FN5's). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the queue of 01-12-2026, [STATUS](../../10-status.md#in-progress)):**
- `f4-attendance-expenses`: expense claims up to `submit`; needed through FN5.
- `j6-qc-costs`: **needed first.** `project_cost_lines`, `projects.cost.write` and the Costs tab; FN6 turns its charges into `job_cost_entries` and adds a summary to its tab.
- `tc3-reconciliation`: **needed first.** `reconciliation_links` and the vouchers' states, from which revenue is read.
- `d2-dispatch`: **needed first.** The dispatch's `issue` movements (material) and `dispatch_serials` (the order of a failed serial).
- `tc4-connector-updates`: the connector's updates; point 14's option (b) would change the connector's reading there.
- `j9-visit-booking`, `hp1-help` (the help files of point 10), `au1-autonomy` (the agent refusal sweep), `dp1-privacy-rights`, `j4-subsidy`, `j7-whatsapp-documents` and `sr1-hardening`: no shared object with FN6 beyond the registration points below.
- `chore/chromium-158`: no shared file.
- Briefed beside you on 01-12-2026: `fn5-expense-approval` (**needed first**: `job_cost_entries` and its `expense` rows); `r2-returns-surplus` (customer returns, point 3; whichever of R2 and FN6 merges second adds the return rows); `hr3-incentives` (no shared object); `rp1a-reports` (the segment helper of point 7; its export list, which RP1b extends).
- After you: RP1b (margins on the Executive home, job-cost variance), which calls `readJobCostSummary` and `listJobCosts`; G5's isolation sweep and its roll-up measure.

Whichever of you merges second renumbers its migrations and keeps the other's lines in every function, check and list both redefine.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json`, `.env.example`, the WhatsApp milestone values and the import kinds.

## Report

### 02-12-2026, the early check (build lane, the lead's cloud VM, slot worktree `fn6-job-costing`, Postgres 54332)
`main` (ffba9af06, with J6, TC3, FN5 and D2) taken in by a merge commit (8320613ce) first; `pnpm install --offline --frozen-lockfile` was enough. Skills loaded: `add-table` (no plugin skills in this session). Stopped here as a Tier A early check: no screen, action, journey or `en.json` change yet.

**Built**
- Schema (`packages/db/src/schema/job-costing.ts`): `job_budgets` (primary key `sales_order_id`, a composite foreign key with `entity_id` to the order, `amount numeric(14,2) >= 0`, `uncosted_items >= 0`, `taken_at`). On `job_cost_entries` (FN5's file): the new check `job_cost_entries_amount_check` (`amount <> 0`). On `sales_orders`: the partial index `sales_orders_entity_confirmed_idx (entity_id, confirmed_at, id) where confirmed_at is not null` for the job list's keyset.
- Migrations `0339_fn6_job_costing` (generated) and `0340_fn6_job_costing_rls` (custom), after `main`'s 0338, journal times after `main`'s:
  - `job_budgets`: row security enabled and forced, read with `finance.cost.read:entity` on both pools, append-only trigger, select only for `app_user` and `app_reader`, nothing for the reporting role.
  - Writers, all `security definer`, `search_path = ''`, executable by no role: `app.job_cost_entry_add()` (nothing for zero, each source once by `on conflict do nothing`); the triggers `app.job_cost_from_movement()` (after insert on `stock_movement_costs`: a dispatch `issue` of an order, `round(qty × unit_cost, 2)`, `material` on the order), `app.job_cost_from_charge()` (after insert on `project_cost_lines`: `labour`/`contractor` as `labour`, `other_direct` as `other`, on the project) and `app.job_cost_from_warranty()` (after insert or update on `warranty_claim_costs`: the replacement, and the credit as its negative, on the order of the serial's latest delivered dispatch, `app.warranty_claim_order()`); the budget `app.job_budget_take()` with its trigger `app.job_budget_on_confirm()` (after update of `state` on `sales_orders` when it becomes `confirmed` from another state); the backfill `app.job_costs_backfill(order_ids)`, called by the migration with null (every source and every confirmed order).
  - No definer of D2, R3, J6, TC3, FN5, `app.stock_move()` or `app.platform_only_permissions()` is redefined; no permission, event or platform key is added.
- `packages/domain/src/finance/job-cost.ts`: `rollupJobCost()`, `rollupJobCosts()`, `marginShareBp()`, `voucherTaxableValue()`, `isGstLedger()`, in paise.
- `WORKSHOP_DEFAULTS.finance.gstLedgerWords` (`CGST`, `SGST`, `UTGST`, `IGST`, `Cess`), the decision of point 14 (a), with the confirmation added to the workshop pack's FIN-1.
- `packages/domain/src/queries/finance/job-costs.ts`: `listJobCosts`, `getJobCost`, `readJobCostSummary`; the shared segment rule `orderSegmentSql()` in `packages/domain/src/queries/sales/order-segment.ts` (RP1a calls it, or keeps one of the two, whichever merges second).
- Contracts `packages/contracts/src/finance/job-costs.ts` (inputs and strict DTOs, amounts as strings).
- Testing lists: `job_budgets` in `ENTITY_TABLES`, a fixture row per company (the dealer order's budget), the matrix rule (`finance.cost.read:entity`), `NARROWER` (`i: false, u: false`); the fixture's cleanup also removes the entries its own labour charge now makes. No list-valued check is added, so `enum-sync` has no new pair (`ref_type` stays FN5's pattern check).
- Two merged suites' cleanups now remove the budget of an order they confirm through the command before removing the order (`packages/db/tests/security/sales-orders.test.ts`, `packages/domain/tests/commands/sales-integrity.test.ts`), under a comment naming FN6.
- Documents: DATABASE §4.1 (the definers), §4.3 (`job_budgets` restricted), §6.7 (`job_budgets`; the writers and the new check on `job_cost_entries`); `docs/data` and `docs/state-machines/readme.md` (the defaults table) regenerated. The phase5 "Built (FN6)" note, SECURITY, PRD FIN-05 and RPT-01 are left for the done stage, with the screens.

**Tests added**
- `packages/domain/src/finance/job-cost.test.ts`, 12: the property test of `rollupJobCost()` over 500 generated jobs and of `rollupJobCosts()` over 300 jobs in five groups against hand sums (seeded mulberry32, no package); the share null at zero or negative revenue; a hand-worked job; rounding of the share; a job counted in full under each engineer, the engineers' rows exceeding the company's; `voucherTaxableValue()` on CGST with SGST, IGST with a cess, a credit note, a voucher with no GST entry, never below zero; whole-word matching.
- `packages/domain/tests/commands/job-costs.test.ts`, 13, on real Postgres through the sources' own commands: the budget once at the first confirmation (a kit by its components, an item with no cost counted, a service left out), unchanged when the order returns to `confirmed` after the averages moved, refused to the owner's update and to a request role's insert; a dispatch's departure writing one `material` entry per issue at quantity × unit cost (none before it departs, none more on delivery); a transfer writing none; a J6 charge, its reversal and an other-direct charge (+3,000, −3,000, +450, on the project); R3's replacement (+9,000) and the supplier's credit (−7,000) on the order that delivered the serial; an installed-base serial's claim writing none; the backfill run again for the order and the claim's costs written again writing nothing; a request role's insert refused; every job's entries equal to their sources worked out apart, each once, dated today in India; revenue on the sheet (a sale of ₹20,000 taxable, a credit note of ₹2,000, a tombstoned sale, an undone link and a receipt left out), the full roll-up and the reader pool reading the same; the list filtered by engineer, by "none" and by segment; the summary by engineer counting the job under the engineer and the crew member, and the Executive's summary of every company; a credit note dropping out once its link is undone; the three queries refused (`forbidden`) to the General Manager, the Inventory Manager, the Project Manager, a Lead Converter, `system:workers`, every agent role and a voice session, to Accounts of another company, and every-company summaries to a reader below `all`; a period over a year refused.
- `packages/db/tests/security/job-costs.test.ts`, 82: the fixture's labour charge written as its project's entry by the trigger; every role × company on both pools reading budgets and job costs only with `finance.cost.read`; nothing without a context; no write privilege on either table for any request role; no request role (nor `public` or reporting) may execute any of the eight FN6 functions; neither table changed or removed even by the owner; a zero entry refused.
- `packages/domain/tests/queries/reader-parity.test.ts`: the three queries added.
- `packages/domain/src/workshop-defaults.test.ts`: the new default.

**Checks**
- `pnpm test:security` (the whole suite, on the slot's Postgres): db 87 files, 2,820 passed; domain 141 files, 2,074 passed; web 52 files, 595 passed, 2 skipped.
- Unit tests, forced: `@shakti/db` 197 passed, `@shakti/domain` 3,525 passed, `@shakti/contracts` 349 passed.
- `pnpm --filter <contracts, db, domain> typecheck`: clean. `eslint --max-warnings 0` over every folder and file touched: clean. `pnpm format:check`: clean. `pnpm db:docs` and `machines:docs` regenerated. Not run yet (no web change): `pnpm build`, `js-budget`, `copy-lint`, the whole-repository `pnpm lint`.
- `.env` checked: every `DATABASE_URL*` on 54332.

**`EXPLAIN (ANALYZE)`** (`packages/domain/tests/spike/job-costs-explain.ts`; 4 companies × 1,000 jobs, 30 entries and 2 vouchers a job, 120,021 entries, 8,015 vouchers; every statement the queries send, through a transaction that explains each one; Accounts of company 1 unless named):

| Read | app_user | app_reader |
|---|---|---|
| Job list, a page: orders with costs and budget / their vouchers | 3.7 / 6.0 ms | 3.6 / 8.2 ms |
| Job list by an engineer | 10.7 / 4.6 ms | 8.9 / 4.8 ms |
| Job sheet: order, projects, entries with sources, vouchers, engineers | 0.6, 0.05, 1.0, 2.5, 0.2 ms | 1.7, 0.05, 1.0, 2.0, 0.2 ms |
| Summary of 1,000 jobs by company: costs / vouchers | 30.9 / 53.3 ms | 31.5 / 59.8 ms |
| by segment | 31.9 / 52.6 ms | 29.1 / 62.1 ms |
| by engineer (+ the visits read) | 34.3 / 58.7 / 3.6 ms | 31.0 / 70.3 / 3.6 ms |
| Executive, every company (4,000 jobs) by company | | 132.1 / 240.7 ms |
| Trigger lookups as the owner: the movement's dispatch / the serial's dispatch | 0.09 / 0.09 ms (by key) | |

No sequential scan on `job_cost_entries`: FN5's `(so_id, incurred_on)` and `(project_id, incurred_on)` serve every job read, so the `(entity_id, so_id)` and `(entity_id, project_id)` indexes of point 3 were not added. The vouchers' read is TC3's link policy, `app.order_finance_readable()` once per link (about 22 µs each); the Executive's four-company summary (370 ms in all at 4,000 jobs) is above the 300 ms warning line for that reason alone.

**Decisions the brief did not settle**
1. Point 3's checks: FN5 built no amount check and a `ref_type` pattern check that every FN6 value meets, so nothing was widened; `amount <> 0` was added as a new check (all FN5 rows are positive, so it is added valid).
2. The budget leaves out items with `is_stocked = false` (services carry no material cost), and an average of zero counts as none (falling back to the last average above zero, else uncosted). `uncosted_items` counts distinct items.
3. `job_budgets` keys on the order (no id column), as `dispatch_costs` and `stock_movement_costs` do.
4. The budget trigger fires on an update into `confirmed` only (the machine's one path in, `draft → confirmed`); an order inserted already confirmed (only test fixtures do) gets no budget.
5. The warranty entry's actor is the request's person, else the claim's last editor; the replacement is dated by its movement, the credit by its recording (the costs row's `updated_at` for the backfill). A serial delivered more than once is costed to its latest delivered dispatch.
6. The backfill is a function (`app.job_costs_backfill(order_ids)`) so the suite can run it again for its own orders; a full rerun would make budgets for other suites' fixture orders, which their cleanups do not expect.
7. Revenue also leaves out vouchers Tally marks cancelled or optional.
8. The job list shows each order's live project (else its latest); a period is one to 366 days, this month in India by default; a summary of every company needs `finance.cost.read` and `finance.read` at `all`.
9. The source of an entry on the sheet is named as far as the viewer's own policies read it (dispatch number, the charge's kind, note and reversal, the warranty claim's number, the expense line's claim and category).

**Unfinished, for the next lane**: the screens (`/finance/job-costs`, the job sheet, the Costs tab's summary), their actions through `executeQuery()`, `en.json`, the menu entry, journeys and their seed, `js-budget`, the help files if HP1 has merged, and the documents named above. R2's return rows stay for whichever of R2 and FN6 merges second.

### 02-12-2026, done (screens lane, the lead's cloud VM, slot worktree `fn6-job-costing`, Postgres 54332, app 3032)
Went on from 1d8fdac07 after the lead accepted the early check. The slot's database was new, so it was migrated and seeded first. No skill beyond `add-table` was needed.

**Built**
- Actions `apps/web/src/actions/job-costs.ts`: `listJobCosts`, `getJobCost` and `readJobCostSummary`, each through `executeQuery()` with its name, in a request narrowed to the company. The summary of every company is narrowed to the caller's companies.
- Menu entry `finance-job-costs` (`nav.ts`, icon `PiggyBank`). It requires `finance.cost.read` and `finance.read` at `entity`, and the page guard asks the same.
- Screen helpers `apps/web/src/screens/job-costs.ts`:
  - what the address asks for (view, period of one to 366 IST days, business line, engineer, status, cursor);
  - the page addresses;
  - a margin's share as text from basis points;
  - the words naming each source.
- The browser mirrors of the contract values are in `contract-values.ts`, under an FN6 comment.
- Pages:
  - `/finance/job-costs`, with `JobCostsScreen`:
    - company, view, the period's two date fields, business line and status;
    - the jobs grid: order (linked to its sheet), project, customer, business line, budget, each kind of cost, total cost, revenue, margin, margin share, and the badges "No revenue yet" and "Budget incomplete";
    - pages by cursor link, as FN5's list does;
    - the totals by business line, by company (only for a reader of every company at `all`) or by engineer, each row linking to its jobs, with the period's total as tiles;
    - under engineers, the one sentence that their rows add up to more than the company's.
  - `/finance/job-costs/[orderId]`, with `JobCostSheet`:
    - the figures and the cost by kind as tiles;
    - the budget with the day it was taken, and the incomplete note;
    - the costs grid with the source of each entry: dispatch number, the charge's kind, a reversal, the expense, the warranty claim's number and the supplier's credit, plus the charge's note;
    - the Tally invoices and credit notes with their value without GST;
    - the projects (linked to their Costs tab) and the engineers who visited.
  - A `loading.tsx` for each page. Every date is shown in a `<time>`.
- The Costs tab: the server component `JobCostsTabSummary` sits above J6's charges. It shows the figures, the cost by kind and a link to the job sheet, read by the same `getJobCost`. The project page adds it in one block under an FN6 comment, only for a viewer who also holds `finance.read`.
- Copy in `en.json`: `finance.jobCosts.*`, `nav.financeJobCosts` and `home.hint.financeJobCosts`. `copy-lint` is clean. Business line names reuse `finance.terms.segments`.
- `js-budget.json`:
  - `/finance/job-costs`: 247 kB (measured 234.6 kB);
  - `/finance/job-costs/[orderId]`: 245 kB (measured 232.7 kB);
  - `/converting`: raised from 213 to 214 kB for the menu entry (measured 213.1 kB). This is a checks file, so it needs the owner's `checks-ok` until the menu-rendering slice merges.
- Journeys `apps/web/e2e/job-costs.spec.ts`, six per project:
  1. Accounts finds the job through the business line and status filters, with its project, customer, budget, each kind of cost, total, revenue, margin and share. Accounts opens its sheet and sees all seven sources, the invoice at ₹50,000.00, the credit note at −₹5,000.00, the budget and the engineer. Snapshot `job-cost-sheet`, dates masked.
  2. Accounts switches to the totals by business line and by engineer (with the sentence) and opens the engineer's jobs.
  3. The Executive sees the job's figures on the project's Costs tab and opens the sheet.
  4. The General Manager and the Inventory Manager have no menu entry and get not-found on both addresses.
  5. The Project Manager has no Costs tab, and its address is not found.

  Axe runs on every screen.
- The seed `apps/web/e2e/setup/job-costs.ts` and `JOB_COST_JOURNEY` in `support/users.ts`, called from `seed.ts`. It writes company 1's job through the sources' own tables, so FN6's triggers write its budget and costs:
  - the order made a draft, then confirmed;
  - the delivered dispatch's issue cost;
  - J6's labour charge, its reversal and a crane charge;
  - R3's replacement with the supplier's credit;
  - FN5's expense entry, written as Accounts' approval writes it;
  - a sales invoice with CGST and SGST and a credit note, linked;
  - a visit by the field engineer.

  D2's, R3's and FN5's own rows are written with their path guards set aside (`session_replication_role = replica`), as the other seeds write theirs. The costs then go in with triggers on.
- Documents:
  - phase5 §8.2 "Built (FN6)";
  - the SECURITY FN6 line (§3.2 unchanged);
  - PRD: the FIN-05 test row, and the RPT-01 row naming `readJobCostSummary` and `listJobCosts`.
- HP1 is not on `main`, so no help files.

**Tests added in this lane**
- `apps/web/src/screens/job-costs.test.ts`, 5:
  - the browser mirrors equal the contract's values;
  - the address read back, including a period over a year, reversed or half-given falling back to this month, and the totals by company only for a reader of every company;
  - the addresses;
  - the share text;
  - every source's words.
- The journeys above: 6 tests × 3 projects.

**Checks** (each through `heavy.sh`)
- `pnpm typecheck`: 12 of 12 tasks.
- `pnpm lint` (whole repository, the final check): clean.
- Web unit tests, forced: 193 files, 1,415 passed, 1 skipped.
- `pnpm copy-lint`: clean.
- `pnpm format:check`: clean.
- `pnpm build`: passed.
- `pnpm --filter web js-budget`: every page within its budget.
- Journeys, after `e2e:seed`, on this VM's own Chromium (not the Playwright image):
  - `job-costs.spec.ts`: 18 of 18 passed in each of two runs.
  - `qc-costs.spec.ts`, run because the Costs tab changed: every functional step passed, but all 12 of its picture comparisons failed by 600 to 650 pixels against J6's baselines from the image. That includes `qc-form`, `checklists` and `qc-engineer`, which FN6 does not touch, so this VM's rendering differs from the image. J6's one Costs tab picture, `costs-form`, is of the add-charge form alone, below FN6's block.
  - The lead should make the Linux baselines in the image (`e2e:snap`). I committed none; the pictures this VM wrote were removed.
- `pnpm test:security`: not run again. Nothing under `packages/db` or `packages/domain` changed after the early check's green run (db 2,820, domain 2,074, web 595 passed).

**Decisions the brief did not settle**
10. The Costs tab's summary shows only to a viewer who holds `finance.read` as well as `finance.cost.read`. The query refuses without both, as point 8 settled. A role with only the cost grant keeps J6's charges and sees no summary, rather than a summary without revenue.
11. The engineer filter is reached from the totals by engineer (each engineer's row opens their jobs, with a link back to every job), not from a list of names on the filter form.
12. The list pages by cursor links ("Next page" / "First page"), as FN5's lists do, rather than loading more into the grid.
13. The expense entry in the journeys' seed is written directly, as FN5's definer writes it, because that definer runs only inside Accounts' approval.

**Not done or uncertain**
- The Linux screenshot baselines for `job-cost-sheet` (three projects), and a re-check of J6's pictures in the image.
- R2's return rows, for whichever of R2 and FN6 merges second.

### 02-12-2026, fixes (fix round, the lead's cloud VM, slot worktree `fn6-job-costing`, Postgres 54332, app 3032)
Went on from 060b219ee (the review). `main` was not merged in. The slot's database was new, so it was migrated and seeded first (`pnpm db:migrate`, `pnpm db:seed`, through `heavy.sh`). No skill was loaded; no schema, migration or definer changed, so `docs/data` stands.

**Fixed (review findings 1 to 4)**
1. **The backfill's write path is tested.** A new test in `packages/domain/tests/commands/job-costs.test.ts` makes one source of each kind with every trigger set aside (as the migrator, `set local session_replication_role = replica`): an order confirmed so (no budget), two dispatch `issue` movements with their unit costs (one just before and one just after midnight in India, one rounding at half a paisa), J6's fitters charge with its reversal, a contractor's charge and a crane charge, and R3's closed claim with its replacement movement, replacement cost and supplier's credit (each recorded across midnight in India), with a different actor for each kind. It checks that nothing was written, runs `app.job_costs_backfill([order])`, and then checks:
   - every entry's target, type, signed amount, day in India, source and actor against the expected rows;
   - the entries against `sourcesOf()`;
   - the budget: ₹8,400.01, the pump at its average, the cable at its last average above zero and the item with no cost counted;
   - a second run writing nothing.
2. **Snapshots.** `job-costs.spec.ts` adds `job-costs-list` (Accounts' filtered list), `job-costs-by-engineer` (the totals by engineer with the sentence and the tiles) and `job-costs-tab` (the Costs tab's summary alone, as an element, so J6's charges below it stay out). Each masks the period's two date fields and its line. The list also masks every row or phone card other than the seed's job. The totals mask every row or card and the tiles' figures, because every job confirmed in company 1 this month counts there, other journeys' among them (the run showed Ravi Meena with 7 jobs and 47 under "No engineer"). No baseline is committed; the pictures this VM wrote were removed.
3. **The engineer sentence** is now "A job counts in full under each engineer who visited it, so these rows may not add up to the company's total." It is changed in `en.json` (`finance.jobCosts.engineerNote`), the journey, the phase5 "Built (FN6)" note and the contract's comment on the summary's `total`.
4. **The sheet's figures come from the list's sums.** `getJobCost` reads the job's sums by kind through the same `costsLateral` as `listJobCosts` and `readJobCostSummary`, and builds its roll-up from them with the list's `rollupOf()`.
   - It still lists at most `JOB_COST_SHEET_ENTRIES_MAX` (2,000, in the contract) entries, oldest first. It reads one more to tell whether the list is cut, and says so in the DTO's new `entriesCut`.
   - The sheet then shows "Only the oldest 2,000 costs of this job are listed here. The figures above count all of its costs." (`finance.jobCosts.sheet.entries.cut`; the limit is mirrored for the browser in `contract-values.ts`, which the screen test checks).
   - A new test writes 2,001 entries on one job and checks that the sheet lists 2,000, is marked cut, and has figures equal to the list's row for that job.
   - The phase5 note says so.

Findings 5 and 6 stay as they are, marked follow-up in the Review's Status column.

**Tests added**
- `packages/domain/tests/commands/job-costs.test.ts`: 2 new (the backfill's write path; the sheet's cut list and its figures against the list's), and `entriesCut` false on the writers' sheet. The file now has 15.
- `apps/web/src/screens/job-costs.test.ts`: the new mirror checked against the contract.
- `apps/web/e2e/job-costs.spec.ts`: 3 new snapshots in the existing journeys (6 tests × 3 projects, unchanged).

**Checks** (each through `heavy.sh`)
- `pnpm test:security` (whole suite, on the slot's Postgres): db 87 files, 2,820 passed; domain 141 files, 2,076 passed; web 52 files, 595 passed, 2 skipped.
- Unit tests, forced: `@shakti/contracts` 349 passed; `@shakti/domain` 3,525 passed; `web` 193 files, 1,415 passed, 1 skipped.
- `pnpm --filter <contracts, domain, web> typecheck`: clean. `eslint --max-warnings 0` on `packages/contracts/src/finance`, `packages/domain/src/queries/finance`, `packages/domain/tests/commands`, `apps/web/src/components/finance`, `apps/web/src/screens` and `apps/web/e2e`: clean.
- `pnpm copy-lint`: clean. `pnpm format:check`: clean, after Prettier rewrapped three of my files.
- `pnpm build`: passed. `pnpm --filter web js-budget`: every page within its budget, the two job cost pages unchanged at 234.6 and 232.7 kB.
- Journeys after `e2e:seed`, on this VM's Chromium: `job-costs.spec.ts`, 18 of 18 passed in each of two runs (37 with the sign-in setup). The second run came after the masks were widened to the phone's cards.
- `EXPLAIN (ANALYZE)` (`job-costs-explain.ts`, 4 × 1,000 jobs, run again): the sheet's first statement, now with the sums, takes 0.51 ms on `app_user` and 0.53 ms on `app_reader`, by FN5's `job_cost_entries_so_idx` and `job_cost_entries_project_idx`. The other statements are as before: the list page 2.8 / 1.6 ms, by an engineer 10.6 / 6.4 ms, the summaries 27 to 65 ms each, the Executive's every-company summary 120.6 / 246.2 ms on the reader pool, and the trigger lookups 0.25 / 0.12 ms.

**Decisions the brief did not settle**
14. The sheet's entry limit stays at 2,000, now a named contract value. The list is oldest first, so a cut drops the newest entries, and the line says so.
15. The totals by engineer mask all their rows and tile figures in the picture, so it checks the layout (filters, sentence, grid or cards, tiles) and not the numbers. The page's own figures are checked by the domain suite and the journey's text checks.

**Not done or uncertain**
- The Linux baselines of the four pictures × three projects (the lead's prep).
- The picture of the totals by engineer masks each row, but the number of rows (engineers with a visit on a job confirmed this month) still sets its height. If another journey books a visit on a job of company 1 for a new engineer, the picture changes height. On a fresh database per project, as CI runs it, the seed fixes the count.

## Review

### 02-12-2026, slice review (Tier A, cloud VM, slot worktree `fn6-job-costing`, Postgres 54331)
Reviewed `git diff origin/main...feat/fn6-job-costing` at 6638300af (merge base ffba9af06), against the brief, phase5 §8.2, PRD FIN-05 and RPT-01, CLAUDE.md and AGENTS §10. The slot's database was empty, so it was migrated and seeded first (`pnpm db:migrate`, `pnpm db:seed`, through `heavy.sh`).

**Verdict:** no critical or high finding. The cost gate, the writers, revenue, the budget and the backfill hold. Two medium findings (a test gap on the backfill and missing snapshots) and four low ones are below; all can be follow-ups, and finding 3 is a one-line copy fix.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | Medium | `packages/domain/tests/commands/job-costs.test.ts:530-551` | The backfill test never runs the backfill's write path. It calls `app.job_costs_backfill()` only after the triggers have already written every entry and budget, so `on conflict do nothing` turns every row into a no-op. The migration runs it on an empty database, and nothing else calls it. A backfill that computed a wrong amount, day, target or actor would pass. | A later edit to one of the backfill's four `perform` blocks (for example the warranty credit's sign, or the charge's `kind` mapping) changes what the hosted migration writes for every source made before FN6, and the suite stays green. | Make one source with the FN6 trigger off (as the migrator, `set local session_replication_role = replica` around the source's own insert), then run `app.job_costs_backfill([order])` and compare with `sourcesOf()`. Do this for each of the four kinds and for a budget. | Confirmed (read). I ran the check by hand in a rolled-back transaction on the slot's database: emptied the 7 FN6 entries and 2 budgets, ran `app.job_costs_backfill(null)`. All 7 entries came back identical in target, type, amount, day and actor. The 2 budgets differed only by the averages the tests had moved since confirmation, which is the decided behaviour. Fixed 02-12 (fix round). |
| 2 | Medium | `apps/web/e2e/job-costs.spec.ts` | Only one picture, `job-cost-sheet`. The job list (a 15-column grid with filters, the widest new screen), the totals with their tiles and the engineer sentence, and the Costs tab's summary have axe checks but no snapshot. Checklist items 6 and 7 (light, dark and phone width, layout) cannot be checked for them, and no Linux baseline is committed yet. | A clipped filter row, a tile running past its box or a grid overflowing at phone width on `/finance/job-costs` ships without a picture to catch it. | Add `snap()` for the job list (mask the period line and the dates), the totals by engineer, and the Costs tab summary. Make the Linux baselines in the image at integration. | Confirmed (read). Fixed 02-12 (fix round); baselines at the lead's prep. |
| 3 | Low | `apps/web/messages/en.json:9208` (`finance.jobCosts.engineerNote`), the same words in `job-costs.spec.ts:129` and the phase5 "Built (FN6)" note | The sentence says the engineers' rows "add up to more than the company's total". That is false whenever no job in the period has two visitors: the rows then add up exactly. It is also false for margin when jobs lose money, since a loss counted twice makes the sum lower. The lead's decision (point 14 (d)) asks the screen to say the rows do not add up to the company's. | An Accounts user compares the margin rows with the company's total, finds them lower, not higher, and stops trusting the screen. | "A job counts in full under each engineer who visited it, so these rows may not add up to the company's total." Update the journey and the Built note to match. | Confirmed (read). Fixed 02-12 (fix round). |
| 4 | Low | `packages/domain/src/queries/finance/job-costs.ts:407-420` | `getJobCost` reads at most 2,000 entries (`limit 2000`) and works out the roll-up from those rows. `listJobCosts` and `readJobCostSummary` add up every entry in SQL (`costsLateral`). | A job with more than 2,000 entries (a long project with daily charges and reversals) shows a lower cost and a higher margin on its sheet and on the Costs tab than on the list and the totals. | Take the sheet's roll-up from the same `costsLateral` sums the list uses, and keep the limit for the rows shown, saying when they are cut. Or drop the limit. | Plausible (it needs more than 2,000 entries; the measure's jobs have about 30). Fixed 02-12 (fix round). |
| 5 | Low | `packages/domain/src/finance/job-cost.ts:202-214` | `voucherTaxableValue()` takes the GST ledgers out of the voucher's total, so every other entry counts as taxable, including a "Round Off" ledger (up to ±₹0.99 a voucher) and any TCS or freight-recovery ledger. | A sale of ₹1,17,999.99 rounded to ₹1,18,000 shows revenue 1 paisa above its taxable value. The amount is small but repeats on every voucher. | Add the round-off ledger's name (and any other non-revenue ledger) to the FIN-1 confirmation at the Tally visit, as a second named default of ledger words to take out. No code change before the visit. | Plausible. Follow-up (FIN-1 at the Tally visit). |
| 6 | Low | `packages/db/migrations/0340_fn6_job_costing_rls.sql:120-129` | `app.warranty_claim_order()` finds the order only through a delivered dispatch of the failed serial. A replacement serial leaves through R3's `warranty_replacement` movement, not a dispatch. | The replacement fails in its turn: the second claim's replacement and credit reach no job, so the job's warranty cost is understated. This is the brief's rule as written (point 3), so it is a gap in the design rather than in the build. | A follow-up: follow `warranty_claims.replacement_serial_id` back to the earlier claim's order when the serial has no delivered dispatch. The lead decides whether it belongs here or in R2. | Plausible. Follow-up. |

**Checked and sound**
- **Writers.** Each of `app.job_cost_from_movement()`, `app.job_cost_from_charge()` and `app.job_cost_from_warranty()` is an `after` trigger on its source's table, so its entry is written in the source's own transaction. Each goes through `app.job_cost_entry_add()`, which writes nothing for zero and uses `on conflict (ref_type, ref_id) do nothing`.
  - Material counts only `issue` movements of a dispatch that carries an order, at `round(qty × unit_cost, 2)` from `stock_movement_costs`. A transfer (no order) and R3's `warranty_replacement` movement are not counted. An `issue` cannot be reversed (D2 registers it with `reversible false`), so no reversal is left uncosted. Movement `qty` is always positive, so the sign is right.
  - J6's kinds are mapped as decided (`labour`/`contractor` → `labour`, `other_direct` → `other`). The reversal is a negative line of its own.
  - R3 sets both the replacement cost and the supplier credit only once (`where … is null`), so the trigger's once-only writes lose nothing.
  - None of the actor columns these writers fill can be null (`moved_by`, J6's `created_by`, and `warranty_claims.updated_by`, an `actorsRequired` column), so a writer cannot break its source's command through `job_cost_entries.created_by`.
  - No definer of D2, R3, J6, TC3 or FN5 is redefined, nor `app.stock_move()` or `app.platform_only_permissions()`. FN5's checks keep every value, and `amount <> 0` is added valid.
- **No request role writes.** In the database, `job_cost_entries` and `job_budgets` grant `app_user` and `app_reader` select only (plus `app_backup` read), with row security enabled and forced. The only policy is select, to `app_user, app_reader`, with `finance.cost.read:entity` and the company list (null settings deny). Every FN6 function has ACL `{postgres=X/postgres}`, `prosecdef`, `search_path=""`. DATABASE §4.1 records the definers that check no permission, and why.
- **Cost gate on every path.** All three queries call `checkPermission` for `finance.cost.read` and `finance.read` before their first statement, and the every-company totals need both at `all`. `withRequestContext` refuses a company outside the principal. The DTOs are strict, with amounts as strings. No event, audit field, notification, export, command or agent tool is added, and `executeQuery` logs only the query's name. The test refuses the General Manager, the Inventory Manager, the Project Manager, a Lead Converter, `system:workers`, every agent role, a voice session and Accounts of another company. The menu and both page guards use `screenAccess(navRequires('finance-job-costs'))`, which requires both permissions at `entity`. The Costs tab's summary is shown only with `finance.read` as well, and is read through the same `getJobCost`.
- **Revenue.** Only standing links count (`reverses_id is null` and nothing undoes them). TC3 allows one live link per voucher, so a voucher cannot count twice. Only `sales` and `credit_note` vouchers count, never `tombstoned`, `reversed`, `is_cancelled` or `is_optional` ones. A credit note's taxable value is subtracted. Purchases live in another table, and receipts are left out.
  - The payload's `ledgerEntries` shape (`ledgerName`, signed `amount`) matches the connector's contract, and voucher amounts are non-negative (`MoneySchema`), so a credit note is not zeroed by its sign.
  - Revenue is read under the viewer's own TC3 policies.
- **Budget.** The `after update of state` trigger fires only on the change into `confirmed`. The sales-order machine has no path back to `draft`, and `reopen` and `uninvoice` never reach `confirmed` again, so the budget is taken once.
  - A kit is costed by its components. A non-stocked item (a service) is left out. An item with no average falls back to `last_positive_avg_cost`, else is counted as uncosted.
  - `uncosted_items` counts distinct items.
- **Money.** The roll-up works in `bigint` paise and is pure. The property test checks it against independent hand sums over 500 and 300 seeded jobs. `numeric(14,2)` in the tables. No discount, price or tax logic is touched.
- **Web layer.** The actions call `executeQuery()` with a name. Browser code imports only types from `@shakti/contracts` (its values come from the `contract-values.ts` mirrors, which a test checks). Both pages are `force-dynamic`, and nothing opens a connection or reads a secret at import time.
- **Isolation lists.** `ENTITY_TABLES`, the fixture row per company, the matrix rule, `NARROWER` (`i: false, u: false`) and reader parity for the three queries are all updated.
- **Documents.** DATABASE §4.1, §4.3 and §6.7, the SECURITY FN6 line (§3.2 unchanged), the phase5 "Built (FN6)" note, PRD FIN-05 and RPT-01, the workshop pack's FIN-1 line, and `docs/data` regenerated, with no change-log wording.
- **Measures.** The `EXPLAIN (ANALYZE)` spike covers the list, the sheet, each summary and both trigger lookups, on both pools.
- **Tests I ran** (each through `heavy.sh`, on the slot's database):
  - db: `job-costs`, `cost-permissions`, `role-entity-matrix` and `grants`, 4 files, 620 passed.
  - domain: `commands/job-costs`, `queries/reader-parity` and `commands/sales-integrity`, 3 files, 39 passed.
  - the whole `pnpm test:security` (exit 0): db 87 files, 2,820 passed; domain 141 files, 2,074 passed; web 52 files, 595 passed, 2 skipped.

**For the lead at integration (not findings)**
- `main` has moved to dc34ceeb5 (J4 #357), whose migrations are numbered 0339 and 0340. FN6's two migrations need renumbering, with journal times after J4's.
  - J4's SQL touches none of FN6's objects.
  - J4's suites insert orders already `confirmed`, so FN6's trigger takes no budget for them and their order cleanups are not blocked.
  - Expect conflicts in `en.json`, `nav.ts`, `js-budget.json` and the testing lists.
- `js-budget.json` is a checks file (`/converting` up 1 kB, two new pages), so the pull request needs the owner's `checks-ok`.

**Not checked**
- The journeys: I cannot sign in during this session, so I ran none of the 6 tests × 3 projects of `job-costs.spec.ts`. I read the spec: axe runs on every screen, and the sheet's picture masks the dates.
- `qc-costs.spec.ts` was not run here. The builder reports its functional steps passed but its pictures differed on that VM.
- The layout (item 7): no Linux baseline or builder picture is committed, so I looked at no screenshot.
- I did not run `pnpm build`, `js-budget`, `copy-lint`, the whole-repository lint or typecheck. I relied on the builder's report for them, and nothing under `apps/web` changed after it.

## Integration

### Integration prep against `main` `31917c5b4`, 02-12-2026, prep lane (cloud VM, an agent of the lead session, worktree `/home/user/shakti-wt/fn6-job-costing`, Postgres 54332, app 3032; `integrate.sh` on 54340): blocked
Opus 5.5 at high. `main` `31917c5b4` (J4 #357, Chromium 158 #342, the lint parts #358 and #360) was taken in by the merge commit `35ec01b97`, from the pre-merge commit `62b500a18` (saved in `../fn6-job-costing-premerge.sha`), as slice-integration §5 says. **`main` has since moved to `30060024c` (J7 #359, migrations 0341 to 0344)**: J7 is not in this branch, and FN6's two migrations now share J7's numbers, so the next take of `main` moves them to 0345 and 0346.
- **Conflicts:** six. `en.json` through `merge-json.py` (no key changed on both sides). The generated data documents and the migration meta took `main`'s side; `renumber-migrations.mjs` and `db:docs` rewrote them. Every list merged with no marker, so each was checked below.
- **`js-budget.json`:** no conflict; both sides' entries are there (`main`'s `/projects/subsidy` and `/price-master` at 254, FN6's two pages and `/converting` at 214).
- **`.env`:** has every key of `.env.example`; every URL stays on 54332.

**Migrations:** `pnpm install --offline --frozen-lockfile` first, then `renumber-migrations.mjs origin/main 62b500a18`:
- 0339_fn6_job_costing → **0341**
- 0340_fn6_job_costing_rls → **0342**

Their journal times are 1796198257543 and 1796198270990, after J4's 0340 (1796170586880). `pnpm db:generate` reported "No schema changes, nothing to migrate". DATABASE's three FN6 citations (the two definer rows and `job_budgets`) now name 0341 and 0342; J4's 0339 and 0340 citations are untouched.

**Redefinitions checked against `main`'s latest:**
- FN6's migrations create eight functions (`app.job_cost_entry_add`, `app.job_cost_from_movement`, `app.job_cost_from_charge`, `app.warranty_claim_order`, `app.job_cost_from_warranty`, `app.job_budget_take`, `app.job_budget_on_confirm`, `app.job_costs_backfill`), five triggers, the table `job_budgets` with its checks and keys, the index `sales_orders_entity_confirmed_idx` and the check `job_cost_entries_amount_check`. No name among them appears in any of `main`'s migrations 0000 to 0340.
- FN6 redefines nothing: not D2's, R3's, J6's or TC3's definers, FN5's `app.expense_claim_cost_entries()`, `app.stock_move()` or `app.platform_only_permissions()`. It alters no table but `job_budgets`, adds `job_cost_entries_amount_check` beside FN5's checks, and attaches triggers to `stock_movement_costs`, `project_cost_lines`, `warranty_claim_costs` and `sales_orders`.
- FN5's checks keep every value FN6 writes: `job_cost_entries_type_check` (0332) allows `material`, `labour`, `expense`, `warranty` and `other`, which are all FN6 writes; its `ref_type` values (`stock_movement`, `project_cost_line`, `warranty_replacement` and `warranty_credit`) match `job_cost_entries_ref_type_check`'s pattern; `job_cost_entries_target_check` holds (one of `project_id` or `so_id`).
- J4's 0339 and 0340 create only J4's own five functions and three tables. They touch none of FN6's source tables or objects.
- Matrix fixture: FN6 adds no `per(e, …)` offset (its `job_budgets` row is keyed by the dealer order 0x32). J4's 0xd8 to 0xdb are its own, and its cancelled project on order 0x32 does not meet FN6's budget row. The repeated `per(e, …)` constants are the same set as on `main` (separate blocks).
- Shared lists grepped for a key used twice, none found: `ENTITY_TABLES` and the other testing arrays; `nav.ts` (61 ids and hrefs); `en.json` and `js-budget.json` by raw parse; the journey numbers (FN6's `JRN/SO/2098-99/0901`, `JRN/PRJ/2098-99/0901`, dispatch 9701 and its `JRN-JOB-*` codes are its own); the fixed-id prefixes (FN6's `0000e2f6`, J4's `0000e2e4`). The object-literal lists are checked by TypeScript.
- Typecheck right after the merge: 12 of 12.

**What the merge broke:** nothing found.

**`integrate.sh` in parts** (through `heavy.sh`, each on a fresh Postgres on 54340, all on `35ec01b97`):
- **`install lint format copylint generated typecheck`:** `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- **`unit`:** `=== INTEGRATION PARTIAL (unit)`. Counts: contracts 349; db 197; domain 3,534; web 1,418 (1 skipped); tokens 146; ui 107; tally-connector 68 (1 skipped); voice 49; voice-agent 23; copy-lint 17; `@shakti/field` jest 15 suites, 68 tests.
- **`security dbverify`:** `=== INTEGRATION PARTIAL (security dbverify)`. db 88 files, 2,851 tests; domain 142 files, 2,090; web 52 files, 595 (2 skipped). `db:verify`: "every migration is applied as it is on disk".
- **`audit build jsbudget gitleaks`:** `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. The audit: "All found vulnerabilities were already reviewed" (5 moderate ignored). jsbudget: "Every page is within its budget (106 pages)": `/finance/job-costs` 234.5 of 247 kB, `/finance/job-costs/[orderId]` 232.6 of 245, `/converting` 213.0 of 214, `/price-master` 253.3 of 254, `/leads` 250.9 of 252. gitleaks: 21 commits, no leaks.

**Journeys and Linux baselines: blocked on desktop-light's update run.** `fresh-db.sh shakti-pg-fn6-job-costing 54332`, then `heavy.sh pnpm --filter web e2e:snap -- --project=desktop-light --update-snapshots=changed`: 315 passed, 1 skipped, **2 failed** (each on its retry as well):
```
✘ [desktop-light] › e2e/targets.spec.ts:223:3 › the Executive’s home › shows quotes and orders per company and for the group, and the pipeline, with no margin
✘ [desktop-light] › e2e/targets.spec.ts:301:3 › the snapshot company’s Executive › sees the quotes, the orders and the pipeline of the company
    Error: expect(locator).toHaveCount(expected) failed
    Locator:  getByText(/margin|profit/i)
    Expected: 0
    Received: 1
```
- **The cause is FN6's own menu entry, not the merge.** The element found is the menu's Job costs link: `link "Job costs What each job cost against its budget, what it earned and its margin."`. Its description is FN6's `nav.financeJobCosts` text in `en.json`, the same before the merge. `targets.spec.ts` has not changed since #291 (24-11-2026), on either side.
- An Executive holds `finance.cost.read` and so sees the entry, and the home test forbids any "margin" or "profit" text on the page, the menu included. The fix is the slice's: either FN6's menu description loses the word "margin", or the targets test reads only the page's main area. Which one is for the lead to decide; I changed neither.
- Under the rule for this lane, I made no picture commit. The update run's changes were set aside because nothing was verified: 14 changed and 4 new (FN6's `job-costs-list`, `job-cost-sheet`, `job-costs-tab` and `job-costs-by-engineer`). The changed ones are menu screens (`design`, `admin-agents`, the catalogue's four, `finance-order-payments-accounts`, `integration-health`, `stock-hubs`, `settings-pipelines`, `price-master-executive`, `home-accounts`, `warranty-list`) and `qc-costs`'s `costs-tab`. I opened `costs-tab`: it grows from 800 to 875 px for FN6's "This job's figures" summary on the project's Costs tab, as intended. desktop-dark and phone were not run.

### Integration prep against `main` `30060024c`, 02-12-2026, prep lane (cloud VM, an agent of the lead session, worktree `/home/user/shakti-wt/fn6-job-costing`, Postgres 54332, app 3032; `integrate.sh` on 54340): blocked on phone
Opus 5.5 at high. This continues the entry above, on the lead's decision: `targets.spec.ts` stays as it is.
- **The copy:** `cc3ffbc72` changes `nav.financeJobCosts` to "What each job cost against its budget, and what it earned." No test or journey quotes it. copy-lint: "catalogues and templates are clean".
- **The merge:** `main` `30060024c` (J7 #359) was taken in by the merge commit `f8e2f3752`, from `cc3ffbc72` (saved in `../fn6-job-costing-premerge.sha`).
  - Conflicts: `en.json` went through `merge-json.py`, with no key changed on both sides; the data documents and the migration meta took `main`'s side and were rewritten.
  - `.env` has every key of `.env.example`, and every URL stays on 54332.

**Migrations:** `pnpm install --offline --frozen-lockfile`, then `renumber-migrations.mjs origin/main cc3ffbc72`:
- 0341_fn6_job_costing → **0345**
- 0342_fn6_job_costing_rls → **0346**

Their journal times are 1796198257543 and 1796198270990, after J7's 0344 (1796170590880). `pnpm db:generate` reported "No schema changes, nothing to migrate". DATABASE's three FN6 citations now name 0345 and 0346, and `db:docs` was run again.

**Redefinitions checked against J7's 0341 to 0344:**
- J7 defines `app.platform_only_permissions()`, `whatsapp_templates_purpose_check`, its `app.document_*` and `app.documents_request_*` functions, and three `document_*` tables.
- None of these is FN6's. No FN6 function, trigger, table, index or check name appears in J7's SQL, and neither do FN6's source tables (`stock_movement_costs`, `project_cost_lines`, `warranty_claim_costs`, `sales_orders`) or `job_cost_entries`.
- The checks of the entry above stand.

**Shared lists:**
- The matrix fixture's repeated `per(e, …)` constants are the same set as on `main`.
- `nav.ts` has 62 ids and hrefs, with no repeat.
- The testing arrays have no repeat.
- J7's journey prefix `0199e2e0-…-0000000e` differs from FN6's `0000e2f6`.

Typecheck right after the merge: 12 of 12.

**What the merge broke, fixed:** `390bdabd9`. With FN6's menu entry beside J7's "Documents to check", `/catalogue` measured 252.0 kB against 252 and `/inventory/stock/[entityId]/[itemId]` 253.1 against 253. Each takes 1 kB, with the measure in the reason.

**`integrate.sh` in parts** (through `heavy.sh`, each on a fresh Postgres on 54340):
- **`install lint format copylint generated typecheck`** (`f8e2f3752`): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- **`unit`** (`f8e2f3752`): `=== INTEGRATION PARTIAL (unit)`.
  - Counts: contracts 349; db 198; domain 3,572; web 1,420 (1 skipped); tokens 146; ui 107; tally-connector 68 (1 skipped); voice 49; voice-agent 23; copy-lint 17; `@shakti/field` jest 15 suites, 68 tests.
- **`security dbverify`** (`f8e2f3752`): `=== INTEGRATION PARTIAL (security dbverify)`.
  - db 89 files, 2,872 tests; domain 143 files, 2,125; web 52 files, 595 (2 skipped).
  - `db:verify`: "every migration is applied as it is on disk".
- **`audit build jsbudget gitleaks`** (`390bdabd9`; the run on `f8e2f3752` failed on the two budgets above): `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`.
  - The audit: "All found vulnerabilities were already reviewed" (5 moderate ignored).
  - jsbudget: "Every page is within its budget (107 pages)"; `/finance/job-costs` is 234.5 of 247 kB and the sheet 232.6 of 245.
  - gitleaks: 25 commits, no leaks.

**Journeys and Linux baselines.** Each run had its own fresh database from `fresh-db.sh shakti-pg-fn6-job-costing 54332`, ran through `heavy.sh pnpm --filter web e2e:snap -- --project=<project>`, and was on `390bdabd9`.

| Project | Update (`--update-snapshots=changed`) | Verify | Commit |
|---|---|---|---|
| desktop-light | 320 passed, 1 skipped; 15 changed, 4 new | 320 passed, 1 skipped, nothing changed | `3ae8c3742` |
| desktop-dark | 304 passed, 17 skipped; 15 changed, 4 new | 304 passed, 17 skipped, nothing changed | `faf8ca3a4` |
| phone | 304 passed, 17 skipped; 10 changed, 4 new | **303 passed, 1 failed, 17 skipped** | none (the pictures were set aside) |

**The phone failure is FN6's own, not the merge's:**
```
✘ [phone] › e2e/job-costs.spec.ts:59:3 › job costs as Accounts › finds the job with its figures, opens its sheet and sees where each cost came from › screenshot job-cost-sheet (and its retry)
    Error: expect(page).toHaveScreenshot(expected) failed
      3344 pixels (ratio 0.01 of all image pixels) are different.
```
- The sheet's last two cost cards swap from run to run: "Charge taken back" (−₹3,000.00) and "Other direct charge" (₹1,200.00).
- **The cause:** `getJobCostSheet` orders by `e.incurred_on, e.created_at, e.id`.
  - The journey seed (`e2e/setup/job-costs.ts`, lines 189 to 196) writes the three `project_cost_lines` in one transaction, so their entries share `created_at`.
  - `app.uuid_v7()` gives ids made in the same millisecond a random tail, so the tie-break is random.
  - It is §10's lesson on rows that share `created_at`. The desktop pictures show the same three rows in a table and passed four runs by chance, so they carry the same risk in CI.
- **The fix is the slice's (lead to decide).** Either the sheet orders by a column that tells the rows apart (the source's own time or number), or the seed writes the three charges in separate transactions. Then make the sheet's pictures again on all three projects (`--update-snapshots=all --grep "opens its sheet"`).

**Pictures looked at** (each changed picture measured against its old one; every new one opened):
- **FN6's own:**
  - `job-costs-list`, `job-cost-sheet`, `job-costs-by-engineer` and `job-costs-tab` are new on every project.
  - `qc-costs`'s `costs-tab` grows for the "This job's figures" summary (desktop from 800 to 875 px; phone from 1,165 to 2,191). The tabs are unchanged.
- **The menu entry** (desktop only):
  - `design`, `admin-agents`, `integration-health`, `settings-pipelines` and `finance-order-payments-accounts`: only the masked menu changes, at x 8 to 230, one row of the mask.
  - `home-executive` (+108 px) and `home-accounts` (+20 px; phone +110 each) gain the Job costs card with its new description, and no margin text.
- **FN6's journey seed rows in shared screens**, as D2's and R3's journey rows already are:
  - the `JRN-JOB-PUMP` item in `catalogue-items`, `catalogue-read-only`, `tax-rates`, `tax-rates-one-company` and `price-master-executive`;
  - the `JRNJOBHUB` hub in `stock-hubs` (+237 px desktop, +462 phone);
  - the closed claim `JRN/WC/0901` in `warranty-list`'s masked list (one row).

### Integration prep against `main` `e8073244f`, 02-12-2026, prep lane (cloud VM, an agent of the lead session, worktree `/home/user/shakti-wt/fn6-job-costing`, Postgres 54332, app 3032; `integrate.sh` on 54340): prepped
Opus 5.5 at high. This continues the entry above, on the lead's decision: the job sheet's order is the product's, and the seed stays as it is.
- **`main` has moved since** to `1ae04fd5a` (#362, FN5's expense list cursor: `expense-approval.ts`, its test and its spike, with no migration and no file FN6 touches). I finished on the `main` I took.

**The merge:** `main` `e8073244f` (RP1a #361) was taken in by the merge commit `586984d27`, from `febfa9362` (saved in `../fn6-job-costing-premerge.sha`).
- `en.json` went through `merge-json.py`, with no key changed on both sides.
- `nav.ts` and `contract-values.ts` went through `merge-union.py`, both entries kept (FN6's Job costs and RP1a's Reports; FN6's `JOB_COST_*` values and RP1a's `REPORT_*` values). I read both hunks.
- `docs/02-prd.md`: RPT-01 names "R1, FN6, RP1a", with RP1a's tests and FN6's margin queries; RPT-02 is RP1a's.
- `js-budget.json`: both sides had raised `/converting`, `/catalogue` and the item stock page by the same 1 kB, for their own menu entries; `main`'s reasons were kept, and the measures below show both entries fit.
- Eight pictures took `main`'s side and were made again below.
- RP1a adds no migration. `renumber-migrations.mjs` left FN6's at **0345** and **0346**, with journal times after J7's 0344. `pnpm db:generate` reported "No schema changes, nothing to migrate"; `db:docs` was run again.

**Redefinitions and shared lists against RP1a:**
- RP1a has no SQL, so no function, check or key is redefined.
- `orderSegmentSql()` is FN6's own (`queries/sales/order-segment.ts`), and RP1a does not call it. RP1a's quote-to-order report groups by the lead's pipeline segment (`pl.segment`), not the order's. No code clashes; the two reports read a segment from different places.
- RP1a's `REPORT_KEYS` and its `reports.export` command do not include FN6's job costs, which stay for RP1b.
- `nav.ts`: 63 ids and hrefs, with no repeat. RP1a's one new permission is `reports.read`.
- Typecheck right after the merge: 12 of 12.

**The order (`99e06733b`):** `getJobCostSheet` now orders by `e.incurred_on, e.created_at, e.type, e.amount, e.id`, with a comment saying why. The sheet is the only list of entries FN6 shows: the Costs tab shows its figures and links to the sheet, J6's charge lines keep their own order, and FN6 has no export.
- **The test:** `job-costs.test.ts` › "the job sheet" › "lists the costs one transaction wrote by kind, then amount, whatever their ids". It writes three entries in one statement, so they share their time, with ids sorted opposite to the order expected.
- With the old order it failed ("expected [ [ 'other', '1200.00' ], …(2) ] to deeply equal [ [ 'labour', '-3000.00' ], …(2) ]"). With the fix the file passes: 16 tests.
- The sheet now reads the same on every run: Expenses ₹850, Labour −₹3,000 (Charge taken back), Labour ₹3,000, Material ₹30,000, Other costs ₹1,200, Warranty −₹25,000, Warranty ₹28,000. A reversal shows above its charge when both fall on the same day.

**What the merge broke, fixed (`259cab90a`):** with FN6's menu entry beside RP1a's Reports, `/admin/integrations` measured 248.0 kB against 248 and `/admin/activity` 243.1 against 243. Each takes 1 kB, with the measure in the reason. `js-budget.json` is a checks file, so the pull request needs the owner's `checks-ok`.

**`integrate.sh` in parts** (through `heavy.sh`, each on a fresh Postgres on 54340):
- **`install lint format copylint generated typecheck`** (`99e06733b`): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- **`unit`** (`99e06733b`): `=== INTEGRATION PARTIAL (unit)`.
  - Counts: contracts 349; db 199; domain 3,572; web 1,433 (1 skipped); tokens 146; ui 107; tally-connector 68 (1 skipped); voice 49; voice-agent 23; copy-lint 17; `@shakti/field` jest 15 suites, 68 tests.
- **`security dbverify`** (`99e06733b`): `=== INTEGRATION PARTIAL (security dbverify)`.
  - db 89 files, 2,872 tests; domain 146 files, 2,178; web 52 files, 595 (2 skipped).
  - `db:verify`: "every migration is applied as it is on disk".
- **`audit build jsbudget gitleaks`** (`259cab90a`; the run on `99e06733b` failed on the two budgets above): `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`.
  - The audit: "All found vulnerabilities were already reviewed" (5 moderate ignored).
  - jsbudget: "Every page is within its budget (109 pages)". Pages close to their limit: `/price-master` 253.7 of 254, `/inventory/stock/[entityId]/[itemId]` 253.3 of 254, `/catalogue` 252.3 of 253, `/converting` 213.2 of 214, `/leads` 251.4 of 252.
  - gitleaks: 28 commits, no leaks.

**Journeys and Linux baselines** (each run on its own fresh database from `fresh-db.sh shakti-pg-fn6-job-costing 54332`, through `heavy.sh pnpm --filter web e2e:snap -- --project=<project>`, on `259cab90a`):

| Project | Update (`--update-snapshots=changed`) | Verify | Commit |
|---|---|---|---|
| desktop-light | 329 passed, 1 skipped; 10 changed | 329 passed, 1 skipped, nothing changed | `cca17e7fa` |
| desktop-dark | 313 passed, 17 skipped; 10 changed | 313 passed, 17 skipped, nothing changed | `21c85e13f` |
| phone | 313 passed, 17 skipped; 10 changed, 4 new | 313 passed, 17 skipped, nothing changed | `5abfab906` |

**Pictures looked at** (each changed one measured against its old one; the sheet and the new ones opened):
- **The sheet's order:** `job-cost-sheet` (all three projects) shows the costs in the order above.
- **The menu entry beside RP1a's Reports:**
  - `design`, `admin-agents`, `integration-health`, `settings-pipelines` and `finance-order-payments-accounts`: one row of the masked menu, now at y 2210 to 2243 under RP1a's entry (desktop only).
  - `home-executive` and `home-accounts` gain the Job costs card next to RP1a's Reports card, with no margin text.
- **FN6's journey seed rows,** remade because the merge took `main`'s side:
  - the `JRNJOBHUB` hub in `stock-hubs`;
  - the closed claim in `warranty-list`'s masked list.
- **Phone, made for the first time since FN6** (the old ones were `main`'s):
  - the four job-costs pictures;
  - `costs-tab` (FN6's summary);
  - the `JRN-JOB-PUMP` item in the catalogue, tax rates and price master pictures;
  - `stock-hubs`, `warranty-list`, and the two homes (+110 px each, the Job costs card).

### Integration prep ahead on VC1's head, against `main` `fbc80351c` and `feat/vc1-voice-command` `fba3bb18b`, 03-12-2026, prep lane (cloud VM, an agent of the lead session, scratch branch `prep/fn6-job-costing`, worktree `/home/user/shakti-wt/fn6-job-costing`, Postgres 54331, app 3031; `integrate.sh` on 54340): prepped
Opus 5.5 at high. An ahead-prep ([slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice)) on the scratch branch, made from `feat/fn6-job-costing` at `1e66037a1`; the slice's own branch was not pushed to.

**The two merges:**
- `main` `fbc80351c` (HR2 #364, the menu slice #352, the list cursors #362 and #363, the documents #367) was taken in by the merge commit `a4276cc11`, from `1e66037a1` (saved in `../fn6-job-costing-premerge.sha`).
  - Twenty pictures conflicted and took `main`'s side; they are made again below.
  - `en.json` went through `merge-json.py`, with no key changed on both sides.
  - `nav.ts` went through `merge-union.py`: FN6's `PiggyBank` import beside HR2's `CalendarCheck` and `MapPin`. The menu slice's sprite (`components/shell/menu-icons.ts`) builds its symbols from `NAV_ITEMS`, so Job costs needs nothing more.
  - The testing lists (`entity-matrix-fixture.ts`, three hunks; `testing/index.ts`; `grants.test.ts`; `role-entity-matrix.test.ts`) went through `merge-union.py`, FN6's `job_budgets` before HR2's `regularisations` and `attendance_event_reviews` in each; I read every hunk.
  - `docs/02-prd.md` by hand: HR2's HR-01 row and its HR-02 to HR-04 row, with FN6's RPT-01 row (R1, FN6, RP1a).
  - `renumber-migrations.mjs origin/main 1e66037a1` moved FN6's to 0349 and 0350, after HR2's 0348.
- VC1's head `fba3bb18b` was then taken in by the merge commit `982e5a0a8`, from `a4276cc11` (saved in `../fn6-job-costing-premerge-vc1.sha`).
  - `apps/web/e2e/support/users.ts` went through `merge-union.py`: FN6's `JOB_COST_JOURNEY` and VC1's `VOICE_COMMAND_JOURNEY` with its seed type, a blank line between.
  - `en.json` went through `merge-json.py`, with no key changed on both sides.
  - The generated `docs/data` files and the migrations' journal and snapshots took VC1's side, then were written again.
  - `renumber-migrations.mjs origin/feat/vc1-voice-command a4276cc11` moved them on.

**The migrations' new numbers:** 0345_fn6_job_costing → **0353**, 0346_fn6_job_costing_rls → **0354**; their SQL is as the slice wrote it (compared with `1e66037a1`'s files). Their journal times are 1796215105589 and 1796215106589, after VC1's 0352 (1796215104589). `pnpm db:generate` reported "No schema changes, nothing to migrate" after each renumbering, and `pnpm db:docs` was run after DATABASE's last edit. DATABASE cites FN6's migrations three times (the two definer rows' 0354, `job_budgets`' "Built (0353, 0354)"), corrected.

**Redefinitions and shared lists:**
- FN6's migrations define eight functions (`app.job_cost_entry_add`, `job_cost_from_movement`, `job_cost_from_charge`, `warranty_claim_order`, `job_cost_from_warranty`, `job_budget_take`, `job_budget_on_confirm`, `job_costs_backfill`); none is defined in any migration of `main` or of VC1's head, so FN6 redefines no D2, R3, J6, TC3, FN5, HR2 or VC1 definer.
- HR2's 0345 to 0348 and VC1's 0349 to 0352 name none of `stock_movement_costs`, `project_cost_lines`, `warranty_claim_costs`, `sales_orders`, `warranty_claims` or `job_cost_entries`, and none redefines `app.platform_only_permissions()` against FN6 (FN6 does not define it).
- FN5's `job_cost_entries` checks keep every value: `type` in material, labour, expense, warranty, other; `num_nonnulls(project_id, so_id) = 1`; `ref_type`'s pattern; `(ref_type, ref_id)` unique. FN6 only adds `job_cost_entries_amount_check` (`amount <> 0`) and drops none. Its new keys are `job_budgets`' two foreign keys (to `entities`, and `(sales_order_id, entity_id)` to `sales_orders`), which no other slice defines.
- The sheet's total order is kept: `getJobCostSheet` orders by `e.incurred_on, e.created_at, e.type, e.amount, e.id` (`queries/finance/job-costs.ts`).
- `nav.ts`: 64 ids, no id or href repeated. `en.json` and `copy-lint.config.json` parse with no key repeated, and no list in the copy-lint configuration holds a value twice. The journey users' `key`s are unique. FN6's matrix rows reuse the dealer order `per(e, 0x32)` and take no new offset, so they clash with none of HR2's (0xb5, 0xcb to 0xce).
- Typecheck right after each merge: 12 of 12.

**`js-budget.json`** (a checks file): FN6's two raises of shared pages are dropped, since they pass without them now that the menu is drawn on the server: `/admin/activity` measures 236.1 kB under `main`'s 243, `/admin/integrations` 241.1 under 248. FN6's two pages are at their measure plus 5 %: `/finance/job-costs` 240 (227.7 kB), `/finance/job-costs/[orderId]` 237 (225.7 kB). Against `main` the branch now changes `js-budget.json` only by adding those two entries (`b1d30b70d`), so the pull request still needs the owner's `checks-ok`.

**`integrate.sh` in parts** (through `heavy.sh`, each on a fresh Postgres on 54340, on `b1d30b70d`):
- **`install lint format copylint generated typecheck`**: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- **`unit`**: `=== INTEGRATION PARTIAL (unit)`.
  - Counts: contracts 355; db 200; domain 3,671; web 1,473 (1 skipped); tokens 146; ui 107; tally-connector 68 (1 skipped); voice 51; voice-agent 36; copy-lint 17; `@shakti/field` jest 15 suites, 68 tests.
- **`security dbverify`**: `=== INTEGRATION PARTIAL (security dbverify)`.
  - db 91 files, 2,910 tests; domain 149 files, 2,226; web 52 files, 595 (2 skipped).
  - `db:verify`: "every migration is applied as it is on disk".
- **`audit build jsbudget gitleaks`**: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`.
  - The audit: "All found vulnerabilities were already reviewed" (5 moderate ignored).
  - jsbudget: "Every page is within its budget (112 pages)"; no page within 1 kB of its limit.
  - gitleaks: 62 commits, no leaks.

**Journeys and Linux baselines** (each run on its own fresh database from `fresh-db.sh shakti-pg-fn6-job-costing 54331`, through `heavy.sh pnpm --filter web e2e:snap -- --project=<project>`, on the build of `b1d30b70d`; VC1's `voice-command.spec.ts` ran with the rest). No journey failed.

| Project | Update (`--update-snapshots=changed`) | Verify | Commit |
|---|---|---|---|
| desktop-light | 335 passed, 1 skipped; 11 changed | 335 passed, 1 skipped, nothing changed | `afa2c7dc6` |
| desktop-dark | 319 passed, 17 skipped; 11 changed | 319 passed, 17 skipped, nothing changed | `856dd161d` |
| phone | 319 passed, 17 skipped; 2 changed | 319 passed, 17 skipped, nothing changed | `d62d0726e` |

**Pictures looked at** (each measured against the one it replaces; the homes, the catalogue, the hubs, the warranty list and the sheet opened):
- **FN6's menu entry beside HR2's and VC1's,** both desktop projects: `design`, `admin-agents`, `integration-health` and `settings-pipelines` gain one row of the masked menu (y 2312 to 2346, 7,582 pixels); `finance-order-payments-accounts` and `job-cost-sheet` the same row at y 1156 to 1190, the Accounts menu with HR2's My attendance beside Job costs.
- **The Job costs card** beside RP1a's Reports and HR2's attendance cards: `home-executive` (the cards from Job costs on move one place; same height) and `home-accounts` (+88 px) on both desktop projects; both homes on phone (+110 px each). No margin figure shows.
- **FN6's journey seed rows,** remade because the merge took `main`'s side: the `JRN-JOB-PUMP` item in `catalogue-read-only`, the `JRNJOBHUB` hub in `stock-hubs` (+237 px) and the closed claim in `warranty-list`'s masked list (one row taller).
- No picture changed for a reason outside FN6's own screens, its menu entry, its card and its seed rows.

The baselines' tree (`d62d0726e`) is `f75b18233f20c298e496229cdf69e20248356c87`; this entry's commit changes only this file.

### Integration ahead-prep on AG1's head, against `main` `42c7617c0` and `feat/ag1-sizing-agent` `be05be574`, 03-12-2026 and 04-12-2026, prep lane (cloud VM, an agent of the lead session, scratch branch `prep/fn6-job-costing`, worktree `/home/user/shakti-wt/fn6-job-costing`, Postgres 54358, app 3058; `integrate.sh` on 54340): prepped
Opus 5.5 at high. An ahead-prep ([slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice)) on the scratch branch, from `c1e03bf46` (the prep on VC1's head); the slice's own branch was not pushed to. The VM restarted during the first desktop-light run; that run's partial pictures were discarded and every journey run below started again on a fresh database.

**The two merges:**
- `main` `42c7617c0` (VC1, the documents #367, the lint fix #368, J10, J5's cancel fix #370, HR3, J8) was taken in by the merge commit `4d73729b8`, from `c1e03bf46` (saved in `../fn6-job-costing-premerge-ag1.sha`). It had two merge bases (`fbc80351c`, `fba3bb18b`).
  - 31 pictures conflicted and took `main`'s side; they are made again below.
  - `en.json` went through `merge-json.py`, with no key changed on both sides; the merged file keeps every one of `main`'s 10,042 keys with `main`'s value.
  - `nav.ts`, `screens/contract-values.ts` (the type imports and the constants) and `grants.test.ts` went through `merge-union.py`, FN6's before HR3's (and J8's DCR constants) in each; I read every hunk.
  - `docs/07-security.md` by hand: FN6's Job costing bullet, then HR3's Incentives bullet.
  - The generated `docs/data` files and the migrations' journal and snapshots took `main`'s side, then were written again; `renumber-migrations.mjs origin/main c1e03bf46` moved FN6's to 0360 and 0361.
- AG1's head `be05be574` was then taken in by the merge commit `fbd4f8ae0`, from `4d73729b8` (saved in `../fn6-job-costing-premerge-ag1b.sha`), with one merge base (`42c7617c0`).
  - Only the generated files conflicted (`docs/data`, the journal, the 0360 and 0361 snapshots); they took AG1's side and were written again. `en.json` and `copy-lint.config.json` merged without a conflict; the merged `en.json` keeps every one of AG1's 10,071 keys with AG1's value.
  - `renumber-migrations.mjs origin/feat/ag1-sizing-agent 4d73729b8` moved them on.

**The migrations' new numbers:** 0353_fn6_job_costing → **0362**, 0354_fn6_job_costing_rls → **0363**; their SQL is as the slice wrote it (compared with the files before each move). Their journal times are 1796218365184 and 1796218366184, after AG1's 0361 (1796218364184). `pnpm db:generate` reported "No schema changes, nothing to migrate" after each renumbering; `pnpm db:docs` and `machines:docs` were run after DATABASE's last edit. DATABASE cites FN6's migrations three times (the two definer rows' 0363, `job_budgets`' "Built (0362, 0363)"), corrected.

**Redefinitions and shared lists:**
- FN6's eight functions (`app.job_cost_entry_add`, `job_cost_from_movement`, `job_cost_from_charge`, `warranty_claim_order`, `job_cost_from_warranty`, `job_budget_take`, `job_budget_on_confirm`, `job_costs_backfill`) are defined only in 0363; FN6 redefines no D2, R3, J6, TC3, FN5, HR3, J8, J10 or AG1 definer, nor `app.stock_move()` or `app.platform_only_permissions()` (HR3's 0357 redefines the latter; FN6 does not define it).
- J10's 0353 to 0355, HR3's 0356 and 0357 and AG1's 0360 and 0361 touch none of `stock_movement_costs`, `project_cost_lines`, `warranty_claim_costs`, `warranty_claims` or `job_cost_entries`.
- J8's 0359 redefines `app.dispatch_depart()` and `app.dispatch_gate()`. Against D2's 0306, `dispatch_depart` only adds `app.dcr_dispatch_stamp()` (which updates the serials' `dcr_validated_at`) and `dispatch_gate` only adds DCR refusals; the departure still posts its issue movements through `app.dispatch_post()` with `reason 'issue'`, `ref_type 'dispatch'` and `ref_id` the dispatch, which is what FN6's `job_cost_from_movement()` reads (after insert on `stock_movement_costs`, joined to the dispatch's order). Neither `app.stock_move()` nor `app.dispatch_post()` changed.
- FN5's `job_cost_entries` checks are defined only in 0332 and keep every value FN6 writes: `type` material, labour, warranty, other (in material, labour, expense, warranty, other); `ref_type` stock_movement, project_cost_line, warranty_replacement, warranty_credit (all match `^[a-z][a-z_]{0,39}$`). FN6 drops no constraint and only adds `job_cost_entries_amount_check`.
- The sheet's total order is kept: `getJobCostSheet` orders by `e.incurred_on, e.created_at, e.type, e.amount, e.id`.
- `nav.ts`: 68 ids, no id or href repeated. `en.json` and `copy-lint.config.json` parse with no key repeated, and no list in the copy-lint configuration holds a value twice. The 18 journey users' `key`s are unique. FN6's matrix rows take no new offset.
- Typecheck right after each merge: 12 of 12.

**`js-budget.json`** (a checks file): no shared page raised. FN6's two pages at their measure plus 5 %: `/finance/job-costs` 240 (228.4 kB), `/finance/job-costs/[orderId]` 238 (226.3 kB; was 237) (`fe9ed7602`). Against AG1's head the branch changes `js-budget.json` only by adding those two entries, so the pull request still needs the owner's `checks-ok`.

**`integrate.sh` in parts** (through `heavy.sh`, each on a fresh Postgres on 54340, on `fe9ed7602`'s tree; part 4 first ran on `fbd4f8ae0`, then again after the budget commit):
- **`install lint format copylint generated typecheck`**: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- **`unit`**: `=== INTEGRATION PARTIAL (unit)`.
  - Counts: contracts 355; db 202; domain 3,776; web 1,489 (1 skipped); tokens 146; ui 107; tally-connector 68 (1 skipped); voice 51; voice-agent 36; copy-lint 17; `@shakti/field` jest 15 suites, 68 tests.
- **`security dbverify`**: `=== INTEGRATION PARTIAL (security dbverify)`.
  - db 94 files, 2,983 tests; domain 153 files, 2,317; web 54 files, 604 (2 skipped).
  - `db:verify`: "every migration is applied as it is on disk".
- **`audit build jsbudget gitleaks`**: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`; its first try stopped before any step with "shakti-pg-int did not become healthy" and passed when run again.
  - The audit: "All found vulnerabilities were already reviewed" (5 moderate ignored).
  - jsbudget: "Every page is within its budget (114 pages)"; no page within 1 kB of its limit.
  - gitleaks: 61 commits, no leaks.

**Journeys and Linux baselines** (each run on its own fresh database from `fresh-db.sh shakti-pg-fn6-job-costing 54358`, through `heavy.sh pnpm --filter web e2e:snap -- --project=<project>`, on the build of `fe9ed7602`'s tree; AG1's `sizing-agent.spec.ts` ran with the rest):

| Project | Update (`--update-snapshots=changed`) | Verify | Commit |
|---|---|---|---|
| desktop-light | 353 passed, 1 skipped; 16 changed | 353 passed, 1 skipped, nothing changed | `28ad17c70` |
| desktop-dark | 336 passed, 18 skipped; 16 changed | 336 passed, 18 skipped, nothing changed | `eca1edaee` |
| phone | 336 passed, 18 skipped; 8 changed | 336 passed, 18 skipped, nothing changed (second run) | `ada28bdc2` |

The phone's first verify run failed one journey and nothing changed: `calling.spec.ts`'s keyboard journey was flaky (passed on its retry), and `leads.spec.ts`'s WEB-1 check then measured the tele-caller's `/leads` at 51.3 kB of HTML against its 51 kB document budget. FN6 adds one string to every staff page's catalogue (`nav.financeJobCosts`, "Job costs"); the same check passed in the update run and in the second verify run on a fresh database. The page is close to its budget, so a retry that adds rows to the tele-caller's list can tip it over; the budget was not raised here.

**Pictures looked at** (each measured against the one it replaces; the changed areas opened):
- **FN6's menu entry,** both desktop projects: `design`, `admin-agents`, `integration-health` and `settings-pipelines` gain one row of the masked menu (y 2380 to 2414, 7,582 pixels); `finance-order-payments-accounts` and `job-cost-sheet` the same row at y 1190 to 1224; `stock-hubs` the masked menu only (y 2346 to 2414). The sheet's days (confirmed, the budget's, the costs' and the vouchers') stay masked.
- **The Job costs card:** `home-executive` (+108 px) and `home-accounts` (+20 px) on both desktop projects, `home-executive` and `home-accounts` (+110 px each) on phone; the cards from Job costs on move one place. No margin figure shows.
- **FN6's journey seed item `JRN-JOB-PUMP`,** remade because J8's pictures on `main` were made without it: one more row in `catalogue-items`, `catalogue-read-only`, `price-master-executive` and `price-master-read-only` (same height on desktop, the list scrolled), and in `tax-rates` and `tax-rates-one-company` (+40 px desktop, +196 px phone); on phone one more card in each (+256 px). The catalogue's last-changed day is masked. The GST rate's "Applies from" shows `01-04-2026`, the seed's fixed `2026-04-01` like every journey item's rate that `main`'s pictures already show unmasked; no date from the clock shows.
- **FN6's closed claim** in `warranty-list`'s masked list (one row taller), both desktop projects.
- In desktop-dark, `stock-hubs` and `home-accounts` also carry 29 pixels each, off by 1 in one channel on a button's border, rewritten with the picture's real change and stable on verify.
- No picture changed for a reason outside FN6's own screens, its menu entry, its card and its seed rows.

The baselines' tree (`ada28bdc2`) is `82d23cfcc83c35dde683015f7ecf8f47736a4b3f`; this entry's commit changes only this file.
