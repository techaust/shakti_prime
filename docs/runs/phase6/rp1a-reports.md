# RP1a The report library, its audited exports and the Executive home without margins (Phase 6, wave 1)

| | |
|---|---|
| Branch | `feat/rp1a-reports` on GitHub, from `main` `31e56c06` (H3 #343 merged; last migration 0304) |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): a new permission, reports read under the viewer's row security beside cost data (`finance.cost.read`), and every export audited |
| Usage | brief drafted by a `brief` lane, Opus 5.5 at high, 01-12-2026 14:00 to 14:45 UTC; built by a `slice-builder` subagent of the lead's cloud session, Opus 5.5 at high, from 01-12-2026 14:18 UTC (early check reported 01-12-2026 15:38 UTC; done reported 01-12-2026 16:26 UTC; fixes reported 01-12-2026 17:34 UTC); integration prep by a subagent of the lead's cloud session, Opus 5.5 at high, 01-12-2026 18:55 to 19:50 UTC (blocked at the audit), resumed 02-12-2026 08:00 to 11:20 UTC after J6 (prepped); J4's parts by a subagent of the lead's cloud session, Opus 5.5 at high, 02-12-2026 12:00 to 12:45 UTC |
| State | prepped after J6: `main` `ffba9af06` merged in, the D2, AU1 and TC3 parts built, every `integrate.sh` part green, Linux baselines made and verified in the three projects; then `main` `c23c630e4` (J4 #357) merged in and J4's parts built (no baselines remade) |
| Next step | the lead's integration run with the journeys and the new and changed baselines (`reports-subsidy`, `reports-library`), then the pull request (`checks-ok` for `js-budget.json`, and the lead's look at `tools/lint/run.mjs`) |

## Brief
Build RP1a of [phase6 §3](../../03-roadmap-appendix/phase6.md#3-slices) and the RP1 line of [§5](../../03-roadmap-appendix/phase6.md#5-slices-in-detail) without the margins, with question 9 (a) as decided and the split of RP1 ([DECISIONS](../../11-decisions.md), 01-12-2026): the report library of [BLUEPRINT §8.10](../../01-blueprint.md#810-dashboards-reports--search) as queries under the viewer's permissions, each export a command with `reports.export` audited with its filters and row count, and the Executive home's sales, pipeline, cash and collections, agent performance and AI spend, with the General Manager's SLAs. **No project margin, job-cost variance or incentive statement** (RP1b, after FN6 and HR3), and no placeholder for them anywhere. Requirements: PRD RPT-01 (without its margin criterion, which is RP1b's) and RPT-02. Follow [AGENTS §5](../../../AGENTS.md#5-domain-commands) for the command, and [AGENTS §6](../../../AGENTS.md#6-database-changes) only if you add an index. Points the design leaves to you, settled here:

1. **No new table.** Every report is a query in `packages/domain/src/queries/reports/` over the tables as they are, read under the viewer's row security on the request's pool (the reader pool where `executeQuery` picks it). An export is an audit row, as FN3's `finance.ageing.export` is; nothing stores a report or a file. A migration only for an index that `EXPLAIN (ANALYZE)` shows a report needs at volume (point 11) (lead to confirm).
2. **`reports.read`, a new permission** (phase6 §4 names it for AG3's `agent:chief`): the gate of the library's screens and queries, with scopes `team`, `entity` and `all` and the same role column as `reports.export` in [SECURITY §3.2](../../07-security.md) (Executive all, GM entity, Sales Lead team, Inventory entity, Project Mgr entity, Accounts entity, HR all; no caller, store or field role) (lead to confirm). Add the catalogue entry and scopes, the seed's label and role grants, the SECURITY §3.2 row and the oracle case. No agent gets it here: AG3 grants it to `agent:chief`. It is a person's permission, not platform-only, so `app.platform_only_permissions()` is not touched.
3. **Each report needs `reports.read` and its own data grant, checked in the query** (as `readAgeing` checks `finance.read`); row security decides the rows, so a Sales Team Lead's funnel is their team's and a GM's is their company's. A report query refuses no principal by kind (AG3's `agent:chief` reads the count reports with `reports.read`); every figure of cost stays behind `finance.cost.read`, which no agent holds (lead to confirm).
4. **The library in RP1a** (`/reports`, one page per report at `/reports/<report>`). Every report reads one company, chosen from the viewer's companies, over a period of IST calendar dates (`from`, `to`; this month by default; at most 366 days) (lead to confirm):
   1. **Funnel by source, campaign and caller** (`crm.lead.read`): the leads created in the period, then how many reached Qualified (`qualified_at`), were quoted, won and lost, grouped by source, by campaign or by caller (the lead's owner). The campaign is `campaign_json`'s `utm.campaign` where present, else its `campaignId`, else "No campaign"; an anonymised lead counts under "No campaign" (lead to confirm).
   2. **Ad ROI** (`crm.lead.read`): per source and campaign, the leads, the leads won, and the orders confirmed from those leads with their value. The BOS holds no ad spend, so this is attribution only; recording spend per source and month is a question for the owner, listed in the report, never a figure invented (lead to confirm).
   3. **Quote to order** (`crm.lead.read`): quotes sent in the period, accepted, and orders confirmed from them, with the rate, by segment and by caller.
   4. **Order fulfilment time** (`crm.account.read`, and D2's dispatch read): orders confirmed in the period, days from `confirmed_at` to the last delivered dispatch, the median and the 90th percentile by segment, and the orders still open with their age. Needs D2 (point 10).
   5. **Project cycle time per step** (`projects.read`): per step of the project's flow (J1's `project_milestones`), the median days from the step before (or the project's start) to the step done; after J4, per subsidy gate, submitted to decided. Skipped steps are left out of the median and counted.
   6. **Subsidy and loan status**: customer loans (J2) by state, and after J4 the subsidy applications by state, each with the count and the oldest age in its state, under the grants their own screens read with.
   7. **Stock valuation**: the existing screen `/inventory/valuation` (`readStockValuation`, `finance.cost.read`) is the library's entry and gains a Download through the export command; its query is called, never copied.
   8. **Collections ageing**: the existing `/finance/ageing` (FN3) is the library's entry with its own export `finance.ageing.export`, unchanged (lead to confirm).
   - Segment: the pipeline's `segment` of the order's or quote's lead; a dealer order with no lead counts as `dealer_wholesale` (lead to confirm).
   - The library's index shows only the reports whose grants the viewer holds. Tables and stat tiles from `packages/ui` only: no chart package (none may be added).
5. **The export: one command, `reports.report.export`** (lead to confirm; the alternative is one command per report): `reports.export` at `team` or wider, people only, input `{ report, entityId, filters }`, where `report` is a closed list of the keys of point 4 (1 to 7). The handler runs the same query the screen runs, under the caller's own grants (so the report's own grant and `reports.read` are checked again), and answers the same DTO; the file is made in the browser from the answer with `csvText()` (`apps/web/src/screens/csv.ts`), as FN3's is.
   - Audited with `aggregateType` `report_export`, a new id, the company, and `after` `{ report, from, to, groupBy, segment, rowCount }`: ids, dates and keys only, never a name, phone or amount (lead to confirm).
   - No event and no outbox row (as FN3's export).
   - A report keeps a row cap of its own (a named constant in contracts, as `AGEING_ROWS_MAX`); an export over the cap is refused with a catalogue reason that says to narrow the period, never cut silently (lead to confirm).
6. **The Executive home** (`executive` section) gains, per company of the view and with the group's total as `salesGroupTotal()` adds them:
   - **Sales by company and segment this month**: orders confirmed, their count and value per segment. Called "Sales", never "P&L": the P&L, with its costs, is RP1b's (lead to confirm).
   - **Cash and collections**: the outstanding total and the over-90-days figure from `readAgeing`'s totals (FN3, `finance.read`), and the money received this month from TC3's `payments` (after TC3, point 10).
   - **Agent performance and AI spend**: per agent this month, the runs, the proposals decided and the unedited share (AU1's promotion report query, called), and the spend today and this month (`readAgentSpend`, as Integration health reads it), under the agent controls' row security (lead to confirm).
   - The pipeline stays as it is.
7. **The General Manager's SLAs** (`manager` section): only limits that already exist as named defaults or settings, each a count with the oldest age, shown only where the viewer's grants read it; a figure with no limit of its own is shown as a count and an age, never as "late" (lead to confirm):
   - first calls past the pipeline's limit (the response times, as now);
   - callbacks due and late (the calling queue's counts);
   - orders held for credit (`heldOrdersSql`);
   - quotes lapsing within the expiry notice's window (`app.notice_expiring_quotes()`'s window);
   - reservations lapsing within `WORKSHOP_DEFAULTS.stock.reservationReminderDays`;
   - purchase orders past their expected date by `WORKSHOP_DEFAULTS.procurement.overdueAfterDays`;
   - after D2, dispatches ready above the e-way bill threshold with no e-way bill; after TC3, unlinked vouchers in the review queue with the oldest's age.
8. **Every figure equals its list** (phase6 §7): each report's count is the count of the rows the matching list query answers for the same viewer, company and period, tested per report in the role × company fixture.
9. **Screens and journeys:** `/reports` and its report pages in a menu entry "Reports" (`group: 'work'`, `requires` `reports.read` at `team`); each page has the company, period and grouping filters and a Download button in the page's actions (§6 of the design system; no `items-end` alignment). Journeys in `apps/web/e2e/reports.spec.ts`: the Executive runs the funnel and downloads it, and the download's audit row is on Admin › Activity log with its filters and row count; a Sales Team Lead sees only their team's funnel; a person without `finance.cost.read` sees no stock valuation entry; the GM sees the SLA tiles. With axe and snapshots; the home's `home-executive` and `home-general-manager` baselines change (say which in the report). If HP1 has merged, every new `nav.ts` route gets its help file under `apps/web/help/` (HP1's test fails without one).
10. **The queued slices it reads from, and what waits for them.** RP1a needs no slice to start (phase6 §3). Build first everything that reads `main` as it is: points 1 to 3, 5 and 8, the funnel, ad ROI, quote to order, project cycle time per step, loan status, stock valuation's export, the sales and AI-spend tiles, and the SLAs that exist. Four parts read queued slices; take `main` into the branch by a merge commit (never a rebase, never a queued branch itself) as each merges, and add its part then:
    - **TC3** (`feat/tc3-reconciliation`, `payments`): the cash received this month and the unlinked-voucher SLA;
    - **D2** (`feat/d2-dispatch`, `dispatches.delivered_at` and the e-way bills): order fulfilment time and the e-way bill SLA;
    - **J4** (`feat/j4-subsidy`, `subsidy_applications`, `subsidy_gates`): subsidy status and the gates' cycle time;
    - **AU1** (`feat/au1-autonomy`, the promotion report query): the agents' unedited share.
    - HP1 (`feat/hp1-help`) only adds the help files of point 9.

    A part whose slice has not merged when the rest is done is left out, with no placeholder, and the `done` report lists it; the lead decides whether it follows in RP1a's fix round or in a follow-up (lead to confirm).
11. **Volume:** `EXPLAIN (ANALYZE)` for every report and home tile over the `pnpm spike:lists` volume (50,000 leads), in the report; an index only where the plan needs one, in its own migration.

**Early check (Tier A):** once `reports.read` (catalogue, seed, SECURITY row, oracle), the report queries of point 10's first list, the home and SLA queries, `reports.report.export` and their tests are committed, write a short report and push `report: rp1a-reports early check`, then stop. The tests to commit first:
- every report's figures equal its list for each role of the role × company fixture, and a Sales Team Lead's are their team's only;
- no RP1a DTO carries a cost, margin or rate field (a key scan of the DTOs), and the stock valuation is refused without `finance.cost.read`;
- each report is refused without `reports.read` and without its own grant, and for a company outside the request;
- `reports.report.export`: refused without `reports.export`, refused for an agent principal, wrong company, and the happy path writes one audit row with the report, filters and row count and no personal value or amount; an export over the cap is refused with its reason.

Files owned: `packages/domain/src/queries/reports/`, `packages/domain/src/commands/reports/` and their tests; the reports contracts in `packages/contracts/src`; the `reports.read` permission's entries; the new home and SLA queries in `packages/domain/src/queries/home/home.ts` and their home-section components and actions; `apps/web/src/app/(bos)/reports`, `apps/web/src/actions/reports.ts`, `apps/web/src/screens/reports.ts`; the Download on `/inventory/valuation`; `apps/web/e2e/reports.spec.ts`; any index migration of point 11; the help files of its routes.

Do not touch: FN3's ageing and `finance.ageing.export`; FN4's month-end checks and their commands; the bodies of `readStockValuation`, `readAgentSpend` and `readAgeing` (call them); AU1's promotion report, TC3's `payments` and review queue, D2's dispatches and J4's subsidy tables (read them once merged); the agents' grants (AG3 grants `reports.read` to `agent:chief`); `app.platform_only_permissions()`; everything of RP1b (margins, job costs, incentive statements, the P&L's cost side).

Review checklist: no cost, margin or rate reaches a report, a home tile or an export without `finance.cost.read`, and none at all outside the stock valuation; every figure equals its list under the same viewer; row security decides the rows and no definer widens them; every export is a command, audited with its report, filters and row count, refused without `reports.export` or the report's grant, people only, with no personal value in the audit row; no placeholder for RP1b's reports; IST periods; `EXPLAIN (ANALYZE)` for every report; the parts that wait for TC3, D2, J4 and AU1 are either built on `main` with them merged or listed as left out.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 6 design](../../03-roadmap-appendix/phase6.md) (§1 to §8, and the RP1 lines of §3, §5 and §7) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push of 01-12 to 07-12-2026 (seats protocol v2.1, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier) before the `done` and `fixes` reports;
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: rp1a-reports <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: rp1a-reports blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0304 on 01-12-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the merge queue of 01-12-2026, in order; [STATUS](../../10-status.md)):**
- `f4-attendance-expenses`: attendance and expenses;
- `j6-qc-costs`: QC and labour cost lines;
- `tc3-reconciliation`: payment reconciliation, `payments` and the review queue (**RP1a reads it**: the cash received, the unlinked-voucher SLA);
- `d2-dispatch`: dispatch, challans and the e-way bill gate (**RP1a reads it**: fulfilment time, the e-way bill SLA);
- `tc4-connector-updates`: the connector's self-update and Integration health;
- `j9-visit-booking`: visit booking;
- `hp1-help`: help and guides (**RP1a adds** a help file per new route once it has merged);
- `au1-autonomy`: agent autonomy and the promotion report (**RP1a reads it**: the unedited share);
- `dp1-privacy-rights`: privacy rights;
- `j4-subsidy`: subsidy (**RP1a reads it**: subsidy status, the gates' cycle time);
- `j7-whatsapp-documents`: WhatsApp documents;
- `sr1-hardening`: SR1 part two, hardening;
- `chore/chromium-158`: `@sparticuz/chromium` 158 (no run file).

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, the command registry, the state machine registry, the import kinds' registry, the print document registry, the testing lists, `nav.ts`, the copy lint's button keys, `turbo.json` and `.env.example`.

## Report

### 01-12-2026, early check (a `slice-builder` subagent of the lead's cloud session, worktree `rp1a-reports`, Postgres 54345)
**Built** (points 1 to 3, 5, 8 and the queries of 4, 6 and 7 that read `main` as it is; no migration):
- `reports.read` (point 2): `packages/contracts/src/permissions.ts` (key, scopes team/entity/all), `packages/db/seeds/permissions.ts` ("See reports"), `packages/db/seeds/role-permissions.ts` (STAFF_MATRIX, the oracle: Executive all, GM entity, Sales Lead team, Inventory entity, Project Mgr entity, Accounts entity, HR all), `docs/07-security.md` §3.2 (one row `reports.read` / `.export`) and a line on the report library, the role editor's name in `en.json` (`adminRoles.permissions.reports_read`). No agent grant; `app.platform_only_permissions()` untouched.
- Contracts `packages/contracts/src/reports/` (`library.ts`, `home.ts`): `REPORT_KEYS` (funnel, ad_roi, quote_to_order, project_cycle, loan_status, stock_valuation), `REPORT_PERIOD_DAYS_MAX` 366, `REPORT_ROWS_MAX` per report, each report's input, filters and strict DTO (each with `report` as its tag), `ExportReportInput` and `ReportDto` (discriminated unions), and the home DTOs (sales by segment, cash, agents, the GM's service figures).
- Queries `packages/domain/src/queries/reports/`: `readFunnel`, `readAdRoi`, `readQuoteToOrder`, `readProjectCycle`, `readLoanStatus`, `readStockValuationReport` (calls `readStockValuation`, adds the `reports.read` check), `readReport` (the dispatcher the export uses); `shared.ts` holds the period (`reportPeriod`, IST dates, this month by default) and the gate (`requireReport`: `reports.read` at team, the report's own grant at own, a company of the request; no refusal by kind).
- Command `reports.report.export` (`packages/domain/src/commands/reports/export-report.ts`, registered): `reports.export` at team, `alsoRequires` `reports.read` at team, people only, runs `readReport` under the caller's grants, refuses a report over its cap (`report_too_large`), audits `report_export` with `{ report, from, to, groupBy, segment, rowCount }` (stock valuation: `{ report, asOf, rowCount }`), no event, no outbox row.
- Home (`packages/domain/src/queries/home/home.ts`): `homeSalesBySegment` and `salesBySegmentGroupTotal`, `homeCash` (from `readAgeing`'s totals) and `cashGroupTotal`, `homeAgents` (from `readAgentSpend`) and `agentsOverview`, `homeSlas`; `heldOrdersSql` now also answers the oldest hold (`homeCredit` unchanged in what it returns). Exported from `@shakti/domain`.
- Web registration only (needed by the command's own checks): the Activity log's names for the download (`audit.ts`, `activity-details.tsx`, `contract-values.ts` with its parity test, `en.json` labels) and the three error sentences (`report_period_backwards`, `report_period_too_long`, `report_too_large`). No screen, action, menu entry or journey yet.
- `packages/domain/tests/spike/reports-explain.ts`, run by hand (`pnpm --filter @shakti/domain exec tsx tests/spike/reports-explain.ts`; no `package.json` script added).

**Tests added** (all on the local Postgres):
- `packages/domain/tests/queries/reports.test.ts`, 22: every figure against its list (`listLeads`, `listQuotes`, `listSalesOrders`, `listProjects`, `getOrderLoans`) for each of 9 roles (Executive, GM, Sales Team Lead, CC, Store, Inventory, Project Mgr, Accounts, HR; refused where the role lacks `reports.read` or the report's grant); the figures themselves (funnel by caller, source and campaign, the segment filter, ad ROI, quote to order, project cycle medians and skipped steps, loan status); the Sales Team Lead's are their team's only; the default month and both period refusals; refused without `reports.read`, without the report's own grant, for another company; the stock valuation refused without `finance.cost.read` and without `reports.read`; an agent holding `reports.read` reads counts; the key scan (no cost, margin, profit, valuation, price or rate key in any RP1a DTO).
- `packages/domain/tests/commands/reports-export.test.ts`, 9: happy path equal to the screen with one audit row `{ report, from, to, groupBy, segment, rowCount }`; no name, campaign or amount in the audit row; the stock valuation for Accounts and refused to the GM; refused without `reports.export` at the guard; refused without the report's own grant; another company; an agent at the guard whatever it holds; over the cap (501 campaigns) refused with `report_too_large` while the screen shows 500 and `truncated`; the period too long.
- `packages/domain/tests/queries/home-reports.test.ts`, 8: sales by segment (a dealer's order as dealer wholesale) adds up to `homeSales`; cash equals `readAgeing`'s totals for three roles; agents equal `readAgentSpend`; the service figures count and date a callback, a lapsing quote and a held order; figures the viewer cannot read are null; refusals.
- The agent sweep's people-only input, 11 reader-parity cases (7 queries, 4 home reads), and the web parity test of the report constants.

**Checks** (each through `tools/integration/heavy.sh`):
- `pnpm --filter @shakti/contracts --filter @shakti/domain --filter @shakti/db --filter web typecheck`: clean.
- `pnpm exec eslint --max-warnings 0` on every file and folder touched: clean.
- Unit tests: contracts 349 passed; db 190 passed; web 1380 passed, 1 skipped (184 files); domain 3320 passed, 1 failed (`refusal-coverage.test.ts`: the export's wrong-company case went through a helper the check does not follow); after a direct wrong-company case was added, `refusal-coverage.test.ts` 4 passed. The domain's other unit files were not run again after that test-only change and a type-to-interface lint fix in `home.ts`; the security suite below ran after both.
- `pnpm test:security`: db 2448 passed (79 files), domain 1917 passed (136 files), web 569 passed, 2 skipped (49 files); `Tasks: 4 successful`.
- `pnpm copy-lint`: clean. `pnpm format:check`: all files use Prettier code style. `pnpm db:docs` and `machines:docs` do not apply (no schema or machine change).

**`EXPLAIN (ANALYZE)` at volume** (`reports-explain.ts`: 50,000 leads over a year in company 2, 25 callers of one team, 15,000 quotes, 4,900 orders, 2,966 projects with 8 steps, 1,984 loans, 10,000 callbacks; run under the policies; each pair is the grouped rows, then the totals):
- Funnel over a year, Executive: by source 103 / 80 ms, by campaign 87 / 81 ms, by caller 95 / 80 ms; this month 7 / 8 ms. Team lead (25,000 of their team): 59 / 59, 56 / 48, 58 / 47 ms; this month 8 / 7 ms.
- Ad ROI over a year: Executive 131 / 109 ms, team lead 72 / 60 ms (orders through `sales_orders_opportunity_idx`).
- Quote to order by caller over a year: Executive 81 / 76 ms, team lead 53 / 49 ms (`quotes_entity_created_idx`, orders through `sales_orders_quote_unique`).
- Project cycle over a year, Project Manager: 64 ms, the project count 0.9 ms. Loan status over a year, GM: 14 ms (`customer_loans_entity_created_idx`).
- Home: sales by segment this month 0.6 ms; the GM's service figures: callbacks 24 ms, held orders 1.7 ms, quotes lapsing 21 ms, reservations and purchase orders under 0.1 ms (none seeded; `reservations_expiry_idx` and `purchase_orders_entity_state_idx` serve them).
- A year's funnel reads every lead of the company in the year by a sequential scan, which is the right plan when most rows match; this month's reads 136 rows in 7 ms. No index is needed, so no migration.

**Left out, waiting for queued slices** (point 10; nothing of them is on screen or in a contract): order fulfilment time and the e-way bill figure (D2); cash received this month and the unlinked-voucher figure (TC3); subsidy status and the gates' cycle time (J4, added on 02-12-2026 under "J4's parts added"); the agents' decided proposals and unedited share (AU1); the help files (HP1). `fulfilment` and the subsidy report join `REPORT_KEYS` when their slices merge.

**Not yet built:** the screens (`/reports`, `/reports/<report>`, the menu entry, the Download on `/inventory/valuation`), `apps/web/src/actions/reports.ts`, `apps/web/src/screens/reports.ts`, the home sections and their actions, `apps/web/e2e/reports.spec.ts`.

**Decisions the brief did not settle:**
1. A quote stores no time it was sent (no column, and `sales.quote.send` only sets the state), so quote to order counts the quotes made in the period that are no longer drafts and were not replaced by a re-quote; "accepted" includes a quote withdrawn after acceptance when its order was cancelled (`accepted_via`); the rate is orders per quote. The funnel's "quoted" is any quote made for the lead. A `sent_at` on quotes, stamped by `sales.quote.send`, would allow "sent in the period"; that is a change to files RP1a does not own, so it is left for the lead to decide.
2. The funnel and ad ROI leave out a lead archived by a merge (as the leads list does) and count one archived when its personal details were removed, under "No campaign".
3. Project cycle reads the projects started in the period (not cancelled); a step's days run from the latest step done earlier in the flow, or the project's start, to its being done; the median is over done steps; skipped and open steps are counted per step.
4. Loan status reads the loans applied for in the period, by their state now, with the oldest's whole days in that state; only loans of orders the viewer can open, so it equals the orders' Loan tabs (an Inventory Manager reads customers but not the leads' orders).
5. The period: `from` and `to` are IST calendar dates, both counted; left out, this month to today; a missing `to` is today (or `from` when `from` is later). Errors `report_period_backwards` and `report_period_too_long`.
6. Row caps (`REPORT_ROWS_MAX`): funnel, ad ROI and quote to order 500 groups; project cycle 200 steps; loan status 20; stock valuation 2,000 hub and category rows. The stock valuation's own view has no cap; its download is refused over 2,000.
7. Callbacks due (point 7) are the open callback tasks due now in the company, counted directly, with the oldest due time; the calling queue's own counts are per owner and count leads, not callbacks. Quotes lapsing use the expiry notice's 24-hour window (`QUOTE_EXPIRY_NOTICE_MS`). Each figure is null where the viewer lacks its grant: callbacks `calls.log` and `crm.lead.read`; held orders `crm.lead.read` or `crm.account.read`; quotes `crm.lead.read`; reservations `inventory.stock.read` at entity; purchase orders that or `procurement.po.write` at entity (the tables' policies).
8. The agents' home figure is gated on `agents.autonomy.write` or `agents.killswitch` at company scope, the grants `agent_runs`' policy reads with, and refuses anyone else rather than showing nothing.
9. The Activity log names a download "Report downloaded" with the report's name, its dates, its grouping and its rows; the report names in `activity.values.reportKey` are final copy the screens will reuse.

### 01-12-2026, done (a `slice-builder` subagent of the lead's cloud session, worktree `rp1a-reports`, Postgres 54345, app 3045)
`main` did not move while this stage was built (still `31e56c06`), so D2, TC3, J4, AU1 and HP1 are not in it; their parts are left out as listed in the early check.

**Built in this stage:**
- `apps/web/src/actions/reports.ts`: `readReport` (one report through `readReport`, `executeQuery`) and `exportReport` (`reports.report.export` through `executeCommand`); `apps/web/src/actions/home.ts`: `homeSalesBySegment`, `homeCash`, `homeAgents` (the Executive's companies) and `homeSlas` (the General Manager's).
- `apps/web/src/screens/reports.ts`: the library (`REPORT_LIBRARY`, the five period reports at `/reports/<key>`, the stock valuation and payments due by age with their own menu grants), the address filters, the period check, and each report as one table (`reportTable`) that both the page and the file (`reportCsv`, `valuationCsv`, through `csvText()`) read, so the file equals the screen. Tests in `screens/reports.test.ts`.
- Pages: `app/(bos)/reports/page.tsx` (the library, only the reports whose grants the viewer holds), `app/(bos)/reports/[report]/page.tsx` (`screenAccess(navRequires('reports'))`, then the report's own grant, else not found), with `layout.tsx` and `loading.tsx`. Components `components/reports/report-screen.tsx` (company, period, grouping and business line; the table and the totals), `download-report.tsx` (Download file in the page's actions), `use-report-words.ts`; `components/screens/save-file.ts`.
- Menu entry Reports (`nav.ts`, `group: 'work'`, `reports.read` at team), `/reports` in `BOS_PREFIXES`, the client scope `/reports` (`loans`, `projects`, `reports`).
- `/inventory/valuation` gains Download file in its actions (`components/inventory/valuation-download.tsx`, for holders of `reports.read` and `reports.export`, through `reports.report.export`).
- Home: `components/home/report-sections.tsx` with the Executive's "Sales by business line this month", "Money to come in" and "Agents this month", and the General Manager's "Waiting on the team"; wired in `app/(bos)/home/page.tsx`, each block showing its own failure in its place.
- Quote to order's one-line description says the quotes are those made in the period that went to the customer, drafts and replaced quotes left out (the lead's point 1). Ad ROI says on its page that advert spending is not kept.
- `apps/web/messages/en.json`: `reports.*`, `nav.reports`, `home.hint.reports`, the new home lines, the valuation's download lines. `apps/web/js-budget.json`: `/reports` 202 kB and `/reports/[report]` 258 kB (measured 192.2 and 245.1 kB, plus 5 %). This is a checks file: the pull request needs the owner's `checks-ok`.
- Documents: the `Built (RP1a)` record in `docs/03-roadmap-appendix/phase6.md`; PRD traceability rows RPT-01 and RPT-02.
- `apps/web/e2e/reports.spec.ts`, 5 journeys: the Executive opens the library, runs the funnel by caller, downloads it (headings and totals line checked) and finds "Report downloaded" on the Activity log with the report's name, its grouping and "Rows in the file"; a Sales Team Lead's funnel lists only the team's callers and no project steps in the library; the General Manager's library has no stock valuation; the General Manager's home shows "Waiting on the team"; Accounts opens the stock valuation from the library and downloads it. Each with axe; snapshots `reports-library` and `reports-funnel`.

**Checks** (each through `heavy.sh`, after the last code change unless said):
- `pnpm typecheck`: 12 tasks successful. `pnpm lint` (whole repository, the final check): clean.
- Unit: web 1389 passed, 1 skipped (185 files); domain 3321 passed (132 files), the refusal-coverage change and `home.ts`'s lint fix included.
- `pnpm test:security`: not run again in this stage, which changed no domain, db or contracts file; the run after the early check stands (db 2448, domain 1917, web 569 passed, 2 skipped).
- `pnpm copy-lint`: clean. `pnpm format:check`: all files use Prettier code style.
- `pnpm build`: passed (2 m 37 s). `pnpm --filter web js-budget`: "Every page is within its budget (96 pages)" after the two entries were added; `/inventory/valuation` measures 245.6 kB against its 250.
- Journeys, run fully in this VM (not only to the sign-in), after `pnpm --filter web e2e:seed` on the slot's database (which the suites had used): `reports.spec.ts` on `desktop-light`, 5 of 5 passed with axe. The `desktop-dark` and `phone` projects were not run.
- `targets.spec.ts`'s `home-general-manager` and `home-executive` on `desktop-light`: both fail only on their screenshots (the pages are taller: 1795 to 2248 px and 2766 to 3483 px), as point 9 expects; their axe checks run before the snapshot and passed. Both baselines change in every project. The new `reports-library` and `reports-funnel` pictures were written locally as unreviewed first pictures and are not committed; the lead makes the Linux baselines.

**Follow-ups (not in this slice):**
- Quotes have no `sent_at`: set it in `sales.quote.send`, so quote to order can count the quotes sent in the period.
- The owner's question for ad ROI: whether to record advert spending per source and month. Until then the report is attribution only.
- The parts waiting for D2, TC3, J4 and AU1 (each added since, under the Integration notes), and HP1's help files for `/reports` and `/reports/[report]`, as listed in the early check.

**Decisions in this stage:**
- One dynamic page `/reports/[report]` serves the five period reports; the stock valuation and payments due by age stay on their own pages, listed in the library with their menu grants.
- The home's new blocks render after the existing ones, each with its own failure message, so a missing grant on one does not hide the rest.
- The totals of a report show as tiles under its table and as the file's last line ("All"); project cycle shows the number of projects started instead.

### 01-12-2026, fixes (a `slice-builder` subagent of the lead's cloud session, worktree `rp1a-reports`, Postgres 54345, app 3045)
The review's nine findings, each fixed as it proposes, at `b671a372e` (commits `1c2a7b4d3` to `b671a372e`); `main` had not moved.

1. **Every figure against its list** (`packages/domain/tests/queries/reports.test.ts`): the per-role loop now also compares, for each role that reads the report:
   - the funnel's `quoted`, in total and per caller, with the leads that have a quote in `listQuotes`;
   - ad ROI's `orders` and `ordersValue` (in paise) with the confirmed, not cancelled orders of the listed leads in `listSalesOrders`;
   - quote to order's rows by segment and by caller (quotes and orders per lead owner);
   - project cycle's `done`, `skipped` and `open` per step with each project's steps on its page (`getProject`), and their sum with every step.
2. **The GM's holds and purchase orders** (`packages/domain/tests/queries/home-reports.test.ts`):
   - Seeds four reservations: active and ending in a day, active and ending a day past `remindBefore()`, active and already ended, and released. Only the first counts, and its `at` is checked.
   - Seeds five purchase orders: approved one day past the limit, partly received five days past it, sent on the limit's last day, a draft long past, and one received in full. `purchaseOrderOverdue()` calls the first two overdue, the count rises by 2, and `at` is checked against the start of the day after the limit's last day in India.
   - The rows are removed after the file.
3. **The report's own grant in the guard:**
   - New `alsoRequiresByInput` on `defineCommand`: `keys` lists every permission it can name, for the agent sweep, and `of(input)` gives the requirements. The runner's guard checks it with `alsoRequires`, before a key is claimed or a stored answer given back.
   - `reports.report.export` names each report's grant from `REPORT_GRANT` (`packages/domain/src/queries/reports/shared.ts`, which the queries' `requireReport` now reads too): `finance.cost.read` at entity for the stock valuation; `crm.lead.read`, `projects.read` or `crm.account.read` at own for the rest.
   - New test: the General Manager's stock valuation download is refused at the guard with `finance.cost.read`, and no `idempotency_keys` row is left for the key. Accounts downloads with a key (one row is stored); with `finance.cost.read` taken away, the same key and input are refused at the guard instead of answered from the stored call. The Inventory Manager's funnel download is now refused at the guard too.
   - The sweep's `needs()` reads `alsoRequiresByInput.keys`, so the export counts as restricted, and its stock valuation input is in `INPUTS`.
   - Files outside RP1a's list that this needed: `packages/domain/src/command/define-command.ts`, `packages/domain/src/command/run-command.ts` (three lines), `packages/domain/tests/security/agent-refusals.test.ts`.
4. **The Executive's home:** `homeSalesBySegment`, `homeCash` and `homeAgents` (`apps/web/src/actions/home.ts`) run only in the companies where the person holds the block's grant. With none, they answer `null` and the page leaves the block out, as the GM's figures do. A real failure still shows its sentence.
5. **Library entries that read nothing:** kept as the brief's role table sets them. The Inventory Manager's loan status shows only loans on orders they open (dealer orders without a lead). HR holds `reports.read` and no report's grant, so its library shows the "None of the reports covers the work your role sees" line. Recorded here for the lead to decide whether to take `reports.read` off HR or require an order read for loan status, in a follow-up.
6. `errors.report_too_large` is now "This report has too many rows to download. Choose a shorter period, then try again."
7. `tools/copy-lint/copy-lint.config.json`: `reportsLink` and `openAgeing` are added to the button keys (24 characters).
8. `apps/web/js-budget.json`, `/inventory/valuation`: `maxKb` 258 with its reason updated (measured 245.6 kB with the download, plus 5 %).
9. **Journeys** (`apps/web/e2e/reports.spec.ts`):
   - The team lead's journey reads the last 31 days. It asserts the grid is visible with at least one row, and that every caller is one of the calling team or a seeded team leaver (`E2E team leaver <project>`, who are in that team). The old row locator matched nothing, so it had passed without checking.
   - The Accounts journey asserts the Download button is there and that the file holds the seed's "Journey godown".
   - The Executive now downloads the funnel grouped by source, which has a few rows on any database. On this slot's aged database the callers of company 1 this month pass the 500-row limit, and the download was correctly refused with `report_too_large`.
   - `reports-funnel` now pictures the filters form only. With the figures masked, the page's height still grew as other journeys added leads.

**Checks** (each through `heavy.sh`):
- `pnpm typecheck`: passed after the source fixes. After the later test-only commits, `web` and `@shakti/domain` typechecks passed again.
- ESLint on every folder touched: clean, `apps/web/e2e/reports.spec.ts` again after each edit.
- Unit tests: domain 3321 passed (132 files); web 1389 passed, 1 skipped (185 files).
- The changed domain suites first: `reports.test.ts`, `reports-export.test.ts`, `home-reports.test.ts` and `agent-refusals.test.ts`. 103 of 104 passed; the one failure was the seeded purchase orders missing their actors, fixed, and `home-reports.test.ts` then passed 9 of 9.
- `pnpm test:security`:
  - db: 2447 passed, 1 failed. `alert-counts.test.ts` inserts an `agent_configs` row for `agent:copilot` in company 3 and met `agent_configs_scope_unique`: the done stage's `e2e:seed` (`apps/web/e2e/setup/seed.ts` line 1123) had made that row at 16:17 on this slot's database. No db file changed in RP1a. The review's run on a database without the journeys' seed passed db 2448.
  - Turbo stopped the other suites after that failure, so I ran them through `turbo run test:security --filter=@shakti/domain --filter=web --force`: domain 1919 passed (136 files), web 569 passed, 2 skipped (49 files), `Tasks: 3 successful`.
  - The db suite needs a fresh database to run clean here; I did not run `fresh-db.sh`.
- `pnpm copy-lint`: clean. `pnpm format:check`: all files use Prettier code style (run again at the end).
- `pnpm build`: passed. `pnpm --filter web js-budget`: every page within its budget (96 pages).
- `reports.spec.ts` on `desktop-light`, after `e2e:seed`: 5 of 5 passed with axe on the last run (`b671a372e`). Earlier runs in this round failed on the vacuous team-lead check, the funnel picture's height and the 500-row refusal on the aged database, each fixed as above. `desktop-dark` and `phone` were not run.
- The local, uncommitted `reports-funnel.png` from the done stage was moved aside (scratchpad) so the new element picture is written. No picture is committed.

**Second change (the lead's decision on item 5, 01-12-2026, on the owner's word for the recommended option), at `efce9ddbd`:**
- HR keeps `reports.read`; RP1b adds HR's report, the incentive statements.
- **Loan status now also needs `crm.lead.read` (own), beside `crm.account.read`.** The reason is the `sales_orders_read` policy: a customer's order (one with a lead) is readable only when its lead is readable (`exists (select 1 from opportunities o where o.id = sales_orders.opportunity_id)`), so the grant that opens it is `crm.lead.read`. The order's Loan tab reads the order first under that policy. The dealer's order without a lead, read through `account_entities`, is not a customer loan's order.
- **One source for the grant.** `REPORT_GRANT` (`packages/domain/src/queries/reports/shared.ts`) now gives each report a list of grants. Loan status lists both. The query's `requireReport`, the export's guard (`alsoRequiresByInput`) and the library's `REPORT_LIBRARY` entry (`apps/web/src/screens/reports.ts`) all require them, so the Inventory Manager no longer sees the entry, and its page and download are refused. The SECURITY line on the report library says the same.
- **Tests:**
  - `reports.test.ts`: each report is refused without each of its grants. The Inventory Manager is refused loan status with `crm.lead.read`. The Executive, General Manager, Project Manager and Accounts still read its 3 loans. The per-role loop's grant check reads `REPORT_GRANT`, so the Inventory Manager's case there is now a refusal, and the other roles' figures still equal the Loan tabs.
  - `reports-export.test.ts`: the Inventory Manager's loan status download is refused at the guard with `crm.lead.read`; Accounts' download answers the 3 loans.
  - `reports.spec.ts`: the Inventory Manager's library lists no report (it now holds none of their grants) and shows its "None of the reports" line. `/reports/loan_status` opens no report for them. Accounts opens Customer loans by status from the library.
- **Checks** (through `heavy.sh`):
  - `bash tools/integration/fresh-db.sh shakti-pg-rp1a-reports 54345` first, as the lead allowed.
  - `pnpm --filter @shakti/domain --filter web typecheck`: passed. ESLint on the touched folders: clean.
  - Unit tests: domain 3321 passed, web 1389 passed and 1 skipped.
  - `pnpm test:security` on the fresh database: db 2448 passed (79 files), domain 1921 passed (136 files), web 569 passed and 2 skipped (49 files); `Tasks: 4 successful, 4 total`.
  - `pnpm format:check`: all files use Prettier code style.
  - `pnpm build` and `js-budget`: passed, every page within its budget (96 pages).
  - `reports.spec.ts` on `desktop-light`, after `e2e:seed`: 7 of 7 passed with axe. The first run of this round used the previous build, so the Inventory Manager still saw the entry; after `pnpm build` all passed.

## Review

### 01-12-2026, review (a `slice-reviewer` subagent of the lead's cloud session, worktree `rp1a-reports`, Postgres 54332), at `2a8e194f3`
No critical or high finding: nothing blocks the merge. Two medium findings and seven low ones, each a follow-up unless its fix is one line.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | Medium | `packages/domain/tests/queries/reports.test.ts` 84-197 | Point 8 ("every figure equals its list, for each role") is proven for only some figures. The per-role loop compares the funnel's leads, won and lost totals and each caller's leads, ad ROI's leads and won, quote to order's totals and the project count. It never compares the funnel's `qualified` and `quoted`, ad ROI's `orders` and `ordersValue`, quote to order's per-group rows, or project cycle's per-step `done`, `skipped` and `open` with a list. The fixed-value cases cover these only for the Executive, the team lead and one Project Manager case. | A change to the quotes or orders policies hides a company's quotes from the General Manager or Accounts. Their funnel's `quoted` or ad ROI's `orders` and value then undercount, and the suite still passes. | Inside the role loop, also compare `quoted` with the fixture leads that have a quote in `listQuotes`, ad ROI's `orders` and `ordersValue` with `listSalesOrders` (orders confirmed, not cancelled, of the fixture leads), quote to order's rows by segment and caller, and each step's counts with the projects' milestones. | confirmed (read) |
| 2 | Medium | `packages/domain/tests/queries/home-reports.test.ts` 186-198; `packages/domain/tests/spike/reports-explain.ts` | The General Manager's "stock holds ending" and "purchase orders late" figures (`homeSlas`) are checked only for being non-null. No row is seeded, so their count, their boundary and their date are never tested. The `EXPLAIN` run seeded none either ("none seeded"). I read both queries and found them equal to `remindBefore()` and `purchaseOrderOverdue()` (`expected_at + days < today`; the date is the next IST midnight), so this is a test gap, not a known bug. | A later edit moves the overdue boundary by a day (`<=` for `<`), or drops `partially_received`. The GM's home then counts the wrong orders and no test fails. | Seed one reservation inside and one outside the reminder window, and purchase orders on each side of the overdue boundary (including `partially_received` and `draft`). Assert each count and `at` against `purchaseOrderOverdue()`. | confirmed (read) |
| 3 | Low | `packages/domain/src/commands/reports/export-report.ts` 18-24 | For the stock valuation, `finance.cost.read` is checked only inside the handler (`readStockValuation`), not by the guard. The answer, with the average cost and value per hub and category, is kept in `idempotency_keys.response_json` for 7 days and in the Redis front for 24 hours, as every command's answer is. A replay with the same key is answered from that store after the guard's checks only (`reports.export`, `reports.read`; `storedAnswer()` checks the company and the DTO). The same holds for any report's own data grant. | A person's `finance.cost.read` is withdrawn after a download. Within 24 hours (Redis) or 7 days (table), the same idempotency key with the same input returns the stored costs, with no new audit row. The browser drops the key after a successful download, so this needs a hand-made call. | Make the guard know the report's grant: a `PermissionByInput`-style `alsoRequires` keyed on `report` (`finance.cost.read` at entity for `stock_valuation`; `crm.lead.read`, `projects.read` or `crm.account.read` at own for the rest). Then a refused caller is stopped before a key is claimed or replayed. This needs a small runner change, so it is a follow-up. | plausible |
| 4 | Low | `packages/domain/src/queries/home/home.ts` 367-470; `apps/web/src/app/(bos)/home/page.tsx` 133-163 | `homeSalesBySegment`, `homeCash` and `homeAgents` refuse a viewer without `crm.lead.read` at entity, `finance.read` or the agent controls. The Executive's home then shows the refusal sentence in the block's place, where the GM's service figures leave out what the viewer cannot read (point 7's rule). | An Executive whose role an Admin has customised to drop `finance.read` or `agents.killswitch` opens the home page. They see one or two failure messages instead of the blocks being left out. | Check the grant in `ExecutivePart` (or return null from the query) and leave the block out, as `ServiceBlock` does. | plausible |
| 5 | Low | `apps/web/src/screens/reports.ts` 43-67; `packages/db/seeds/role-permissions.ts` 309-317 | The library lists every report whose grants the viewer holds, but some of those reports can never have rows. The Inventory Manager is shown "Customer loans by status", yet the loans query keeps only loans of orders the viewer can open, and that role opens only dealer orders without a lead (the `sales_orders_read` policy). So the report is effectively always empty. HR holds `reports.read` at all and no report's data grant, so its Reports menu entry opens an empty library. Both follow the brief's role table literally. | An Inventory Manager or HR administrator opens Reports and finds a report that always shows nothing, or no report at all. | A lead decision. Either keep `reports.read` off roles that read no report (HR), and require an order-read grant for loan status, or accept the current behaviour and record it. | confirmed (read) |
| 6 | Low | `apps/web/messages/en.json`, `errors.report_too_large` | "Choose a shorter period or another grouping" is shown for ad ROI, project cycle, loan status and the stock valuation, which have no grouping to choose. | A Download of a long ad ROI is refused, and the sentence sends the person to look for a grouping choice that does not exist. | Say "Choose a shorter period, then try again." (and mention grouping only on reports that have one). | confirmed (read) |
| 7 | Low | `tools/copy-lint/copy-lint.config.json` | The new button labels `home.executive.reportsLink` ("Open reports") and `home.executive.openAgeing` ("Open payments due") are not in the button-key pattern, so the 24-character limit does not cover them. Both are within the limit today. `download` and `apply` are already covered. | A later rewrite makes either label longer than 24 characters, and copy-lint does not fail. | Add `reportsLink` and `openAgeing` to the pattern (one line). | confirmed |
| 8 | Low | `apps/web/js-budget.json`, `/inventory/valuation` | The page now includes the download (`valuation-download.tsx`, measured 245.6 kB against its 250), but its `reason` still reads "Measured 238.0 kB on 23-11-2026" and names only the grid. | The next slice that touches the page has 4.4 kB of headroom, against a reason that no longer describes the page. | Update the reason to the new measurement and contents (this is a checks file, already under `checks-ok` for this pull request). | confirmed |
| 9 | Low | `apps/web/e2e/reports.spec.ts` 95-102, 145-150 | Two journeys pass without checking their point when there is no data. The team lead's "only the team's callers" loop runs only when the grid is visible, and the Accounts download runs only when the button is visible ("held no stock"). | On a seed where the team has no lead this month, or company 1 holds no costed stock on the day, both journeys pass and prove nothing. | Assert that the grid (and the button) are visible, since the e2e seed makes leads and stock, or seed what each journey reads in its own setup. | plausible |

**Checked and sound:**
- **Cost isolation.** No RP1a DTO carries a cost, margin or rate (`FunnelDto`, `AdRoiDto`, `QuoteToOrderDto`, `ProjectCycleDto`, `LoanStatusDto`, the four home DTOs). The amounts are selling values (`grand_total`), the ageing's totals and AI spending. The key-scan test covers them. The stock valuation reaches a report or a file only through `readStockValuation`, which checks `finance.cost.read` at entity and is called, not copied. The export's audit row is `{ report, from, to, groupBy, segment | asOf, rowCount }` and the refusal row records only the input's filters, so no name, campaign or amount reaches the audit trail. The test asserts the absence of the value, the caller's name and the campaign.
- **Grants.** `reports.read` has the same cells and scopes as `reports.export` in the seed matrix, `PERMISSION_SCOPES` and SECURITY §3.2. `permission-matrix.test.ts` parses the combined row as both keys. No agent principal or agent role grants it (`agent-principals.ts`, `roles.ts`), and `app.platform_only_permissions()` is untouched.
- **The export.** `peopleOnly`, `reports.export` at team with `reports.read` in `alsoRequires`, `requireEntity` first, the same query as the screen (the test asserts `toEqual`), refusal over the cap (`truncated` from a `limit + 1` read), no event and no outbox row. `auditFields` are declared and labelled; the Activity log's `report`, `from`, `to` and `groupBy` field kinds clash with no other command's audited keys. Its input is in the agent sweep's `PEOPLE_ONLY_INPUTS`. Each successful download gets a fresh key (`useCommand`), so each one writes its own audit row.
- **Row security.** Every report reads base tables under the caller's policies on the request's pool, with no definer. The company is checked in the query and by `withRequestContext` (entities outside the principal's are refused). The reader-parity cases cover all seven queries and the four home reads. `tasks`, `reservations`, `purchase_orders`, `sales_orders` and `customer_loans` are read by `app_reader`.
- **The web layer.** Reads go through `executeQuery` with a name and the download through `executeCommand`. `screenAccess(navRequires('reports'))` guards both report pages, and each report page also checks its own grants. The Download on `/inventory/valuation` sits on a page whose menu entry still needs `inventory.stock.read` and `finance.cost.read` at entity, appears only with `reports.read` and `reports.export`, and its command re-checks `finance.cost.read`. Client files import only types from `@shakti/contracts`. CSV fields pass through `csvField`, so a campaign name from an advert's UTM cannot open as a formula. Dates show in IST (`formatDate`).
- **The figures.** I read each query end to end: IST period bounds, default this month, both period refusals, quotes lapsing equal to `app.notice_expiring_quotes()`'s states and window, held orders from `heldOrdersSql` (with `homeCredit` unchanged), cash equal to `readAgeing`'s totals, agents equal to `readAgentSpend`, and the group totals added in paise.
- **Design and PRD.** Every point of the brief built on `main` as it is is present. The D2, TC3, J4 and AU1 parts and HP1's help files are left out with no placeholder, and none of RP1b appears. The documents (SECURITY §3.2 and the report-library paragraph, phase6's `Built (RP1a)`, PRD traceability) match the code. There is no schema change, so `db:docs` does not apply.
- **Performance.** `EXPLAIN (ANALYZE)` at 50,000 leads is in the done report for every report and the new home queries. The year-long funnel's sequential scan (about 100 ms) is the right plan.
- **Security suite, run by this review** at `2a8e194f3` on the slot's Postgres (54332), through `heavy.sh`: db 2448 passed (79 files), domain 1917 passed (136 files), web 569 passed and 2 skipped (49 files); `Tasks: 4 successful`.

**Not run or not checked:**
- Journeys: none run in this session (no sign-in here). Not run: all five of `apps/web/e2e/reports.spec.ts`, and `targets.spec.ts`'s `home-executive` and `home-general-manager`. The builder ran `reports.spec.ts` on `desktop-light` only. `desktop-dark` and `phone` have not been run by anyone.
- Layout: no new or changed screenshot is committed (`reports-library`, `reports-funnel`, and the changed `home-executive` and `home-general-manager` are the lead's to make in Linux), so check 7 is open until the baselines exist.
- `pnpm build` and `js-budget` were not re-run; I relied on the builder's figures.

## Integration

### 01-12-2026, integration prep: blocked at the audit (a subagent of the lead's cloud session, worktree `rp1a-reports`, Postgres 54345, app 3045)
**`main` taken in:** `c17dedb5` (D2 #347 merged) by the merge commit `c6396ce16`. RP1a has no migrations, so nothing moved.
- Conflicts: `apps/web/messages/en.json` (`merge-json.py`, no key changed on both sides), `tools/copy-lint/copy-lint.config.json` (`merge-copylint.py`; 346 button keys, none twice, every one of `main`'s kept, RP1a's `reportsLink` and `openAgeing` added), `apps/web/src/screens/contract-values.ts` (`merge-union.py`, the import list: RP1a's report types beside D2's dispatch types).
- Every other file both sides changed, read by hand: `js-budget.json`, `activity-details.tsx`, `client-namespaces.ts`, `nav.ts`, `audit.ts`, `contract-values.test.ts`, SECURITY, the contracts' and domain's indexes, the permission catalogue and seed, the command registry, `reader-parity.test.ts`, `agent-refusals.test.ts`. Each is the two sides' blocks side by side.
- Shared lists checked for a key used twice, with none found: the Activity log's `ACTIONS` (330), `CODE_GROUPS` (110) and `FIELD_KINDS` (457, so `report`, `from`, `to` and `groupBy` still have one kind each), the copy lint's button keys, and the agent sweep's `INPUTS` and `PEOPLE_ONLY_INPUTS`.
- `pnpm install --offline --frozen-lockfile`: lockfile up to date. `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs`: regenerated, no change. `pnpm typecheck` right after the merge: 12 tasks successful.

**D2's parts added (point 10), in `fb0f929f1`, `f0c61dc7f`, `879e61e15` and `97f4c747a`:**
- **Order fulfilment time** (`fulfilment`, `/reports/fulfilment`, the library's fourth entry):
  - Contracts: `REPORT_KEYS`, `REPORT_ROWS_MAX.fulfilment` (10: one row per business line), `FulfilmentFilters`, `FulfilmentInput`, `FulfilmentDto`, and the export and `ReportDto` unions.
  - The query: `packages/domain/src/queries/reports/fulfilment.ts`, `readFulfilment`. The orders confirmed in the period (not cancelled), by business line (the lead's pipeline segment; `dealer_wholesale` for a dealer's order with no lead). For each line: the orders; those delivered in full (`dispatched`, `invoiced`, `closed`); the median and 90th-percentile days from `confirmed_at` to the last delivered dispatch (`dispatches.delivered_at`); those still open (`confirmed`, `partially_dispatched`); and the oldest open order's whole days since confirmed. It returns the same figures as totals, and no value or cost.
  - Grants (`REPORT_GRANT`, the library's entry and the export's guard): `crm.account.read` and `crm.lead.read` at own (the orders, opened as loan status opens them), and `inventory.stock.read` at own. That last one is the brief's "D2's dispatch read": each order's Dispatch tab (`listOrderDispatches`) joins the hubs, which only `inventory.stock.read` reads (`warehouses_read`), so without it a Sales Team Lead would be timed on dispatches their own tab does not show. So the Executive, General Manager, Project Manager and Accounts read it. The Sales Team Lead and Inventory Manager do not. SECURITY's report-library line and phase6's `Built (RP1a)` record say so.
  - The web side: the library entry, the table (business line, Orders confirmed, Delivered in full, Usual days (median), Days for 9 in 10 orders, Still open, Days the oldest open order has waited) and its file, the Activity log's name of the report, and the `en.json` lines.
- **The e-way bill figure** (`homeSlas`' `ewayBillsMissing`, the General Manager's "Dispatches ready but missing an e-way bill"): dispatches `ready` with no `eway_bills` row for which `app.dispatch_needs_eway()` answers yes, so a transfer's value, a cost, is never read. It is counted with the oldest's `state_changed_at`, for holders of `inventory.stock.read` or `inventory.dispatch.write` at entity (the function's own gate), and null otherwise.
- **Tests:**
  - `reports.test.ts`: 23 to 24 cases. The per-role loop compares fulfilment with the orders list, each order's page (`confirmedAt`) and its Dispatch tab, in total and per business line, for 9 roles, and refuses the roles without the grants. A fixed-figure case covers both business lines and the totals (median 4.5, 90th percentile 6.5). The gates refuse without each grant and for another company. The key scan covers `FulfilmentDto`.
  - `reports-export.test.ts`: 11 to 12. The download equals the screen and is audited `{ report, from, to, rowCount }`; the Inventory Manager is refused at the guard with `crm.lead.read`.
  - `home-reports.test.ts`: 9 to 10. Five seeded dispatches: ready above the threshold with no bill (counted), ready with a bill, ready at the threshold, a draft and one in transit. The count rises by 1 and `at` is checked. The team lead's figure is null.
  - `reader-parity.test.ts`: `readFulfilment`. The web `reports.test.ts` (8 to 9): the fulfilment table and file, with an empty median for a line none delivered.
  - `reports.spec.ts`, 7 to 8 journeys: the General Manager opens Time to deliver orders from the library (with axe) and sees the e-way bill figure on the home page. Not run here (the baselines below were not made).
  - The fixture (`tests/fixtures/report-data.ts`) gains a dealer's order and four delivered dispatches, numbered as `app.dispatch_create()` numbers them. `removeReportData()` takes them away after each file, since D2's "delivered today" section would count a dispatch dated in the fixture's far-off year.
- **`EXPLAIN (ANALYZE)` at volume** (`tests/spike/reports-explain.ts`, now with a hub, two in three of 4,920 confirmed orders delivered in full or in part by a dispatch each, and 300 dispatches ready above the threshold, half with a bill):
  - Fulfilment over a year: 42 and 35 ms for the Executive (rows, then totals) and 34 and 62 ms for the General Manager. The orders come through the `confirmed_at` bitmap and each order's dispatches through `dispatches_order_idx`.
  - The e-way bill figure: 5.7 ms through `dispatches_entity_state_idx`, with an anti-join on `eway_bills`; 150 counted.
  - No index is needed.

**Checks** (`integrate.sh` in parts through `heavy.sh`, on its fresh Postgres on 54340; the e2e step not run):
| Step | Result |
|---|---|
| install, lint, format, copylint, generated, typecheck | all `rc=0` |
| unit | `rc=0`: contracts 349, db 191, domain 3352 (132 files), web 1393 and 1 skipped (186 files), ui 107, tokens 146, copy-lint 17, voice 49, voice-agent 23, tally-connector 68 and 1 skipped, field 52; `Tasks: 12 successful` |
| security | `rc=0`: db 2492 (80 files), domain 1956 (137 files), web 569 and 2 skipped (49 files); `Tasks: 4 successful` |
| dbverify | `rc=0`: "every migration is applied as it is on disk" |
| **audit** | **`rc=1`, outside the merge** (below) |
| build | `rc=0` |
| jsbudget | `rc=1` at first: `/inventory/stock/[entityId]/[itemId]` 251.0 kB over its 251. Fixed in `af60b2cec`; the rerun passed: "Every page is within its budget (99 pages)" |
| gitleaks | `rc=0`: 26 commits scanned, no leaks found |

**The block: `pnpm audit --audit-level=moderate`** fails on an advisory against `main`'s own dependency tree. RP1a changes no `package.json`, `pnpm-workspace.yaml` or `pnpm-lock.yaml`; each equals `main`'s, which holds `minimatch@11.0.5`. The failure lines:
```
high | minimatch: Quadratic compile time for long wildcard patterns (regression in 11.0.0 `mergeRows`)
Vulnerable versions >=11.0.0 <=11.0.6 | Patched versions >=11.0.7
Paths apps__web>@sentry/nextjs>@sentry/bundler-plugins>glob>minimatch; .>typescript-eslint>@typescript-eslint/parser>@typescript-eslint/typescript-estree>minimatch; ... Found 20 paths
More info https://github.com/advisories/GHSA-cf2h-pxjq-68xw
1 vulnerabilities found. Severity: 1 high. 4 ignored: 4 moderate
```
The cure is a dependency bump or an `auditConfig.ignoreGhsas` line in `pnpm-workspace.yaml` on `main`. Both are a lockfile or checks-file change that a slice must not make, so the prep stops here.

**`js-budget.json`** (a checks file: the pull request needs the owner's `checks-ok`):
- Kept RP1a's two new entries, unchanged: `/reports` 202 kB (measured 192.1) and `/reports/[report]` 258 kB (measured 245.8).
- Dropped RP1a's raise of `/inventory/valuation`: it measures 246.1 kB with its download, within `main`'s 250, so its entry is `main`'s again, reason included.
- Raised `/inventory/stock/[entityId]/[itemId]` from 251 to 252 kB, with a reason line. It measured 251.0 kB with RP1a's Reports menu entry beside D2's Dispatch entry, the same menu growth D2's own `/price-master` raise on `main` names.

**Not done:** the Linux baselines (desktop-light, desktop-dark, phone), stopped by the audit as the lead's instruction for a failure outside the merge says. Nothing of them is committed. The expected pictures are unchanged from the done report: `reports-library` and `reports-funnel` are new; `home-executive`, `home-general-manager` and the menu's change, and now also from the library's fourth entry and the General Manager's sixth service figure.

**Decisions the brief did not settle:**
1. Fulfilment needs `inventory.stock.read` beside the two order grants, so its figures equal what each order's Dispatch tab shows the same viewer; a Sales Team Lead does not read it (above).
2. "The orders still open with their age" is a count per business line with the oldest's days since confirmed, as loan status shows its states, not a list of orders (no name or number leaves the report).
3. An order is delivered in full when it is `dispatched`, `invoiced` or `closed` (D2 moves it there with its last line delivered). Its days run to its last delivered dispatch. A partly delivered order is open and is not timed.
4. The e-way bill figure counts a dispatch with no bill recorded at all. One whose bill has lapsed or names another vehicle is D2's gate's to refuse at departure, and not counted here.

### 02-12-2026, integration prep after J6 (a subagent of the lead's cloud session, worktree `rp1a-reports`, Postgres 54345, app 3045)
**`main` taken in:** `ffba9af06` (#350 the `minimatch` fix, F4 #349, AU1 #351, TC3 #353, J9 #354, FN5 #355, J6 #356) by the merge commit `2752e5cd3`. RP1a has no migrations, so nothing moved. The audit block of 01-12-2026 is answered by #350.
- **Conflicts:**
  - `en.json` (`merge-json.py`, no key changed on both sides) and `copy-lint.config.json` (`merge-copylint.py`).
  - `nav.ts`, `contract-values.ts`, the command registry and the domain's index (`merge-union.py`, RP1a's blocks beside F4's, J6's, J9's, AU1's and FN5's). The menu now runs Payments due by age, Reports, Expense claims.
  - `js-budget.json`: `main`'s file, with RP1a's two entries put back.
- **Read by hand:** every other file both sides changed. `main`'s `define-command.ts` and `run-command.ts` (J6's `peopleOnly` requirement and `checkRequirement()`) beside RP1a's `alsoRequiresByInput`. RP1a's per-input requirements now go through `checkRequirement()`, so they honour `peopleOnly` as `alsoRequires` does.
- **Keys used twice:** none, in `ACTIONS` (358), `CODE_GROUPS` (122), `FIELD_KINDS` (493), the permission catalogue and seed (116 each), the copy lint's button keys (382) or the reader-parity names.
- **After the merge:** the install found the lockfile up to date, `db:generate` reported no changes, `db:docs` was regenerated, and the typecheck was clean.

**The parts added** (`73b7fb5d6`, `a7e854291`), for the slices that merged (point 10):
- **AU1, the agents' decided suggestions and their unedited share.**
  - The Executive's "Agents this month" gains, per agent, "Suggestions decided in the last 90 days" and "Approved without a change". These are added up over the agent's action types from AU1's promotion report (`loadPromotionReport`, called per company), with `AgentsOverviewDto.decisionDays` naming its window (`AGENT_DEFAULTS.promotion.windowDays`).
  - The figures are null, and their columns left out, where the report does not open for the viewer: it asks for an agent control at `all`.
- **TC3, cash received this month.** "Money to come in" gains "Received this month" per company and for the group. It is `payments` of source `tally_receipt` dated (`paid_on`) in this month in India, under `payments_read`. An undone receipt's negative row carries the receipt's date, so it nets out; credit notes are left out, since they bring in no money.
- **TC3, the unlinked-voucher figure.** The General Manager's "Tally entries waiting to be matched": the rows of `unlinked_vouchers` (unmatched, or gone from Tally and not yet undone), with the oldest's `state_changed_at`. It is shown to a holder of `finance.read` at entity; the view reads the Tally mirror under the viewer's rights, and a purchase only with `procurement.rate.read`. It is a count and a date, never an amount.
- **Tests:** `home-reports.test.ts` goes from 10 to 13 cases.
  - The received figure rises by the month's receipts for the Executive and Accounts (₹1,500.00) and by team A's only for the team lead (₹1,000.00). An undone receipt, a credit note and last month's receipt are left out.
  - Each agent's decided and unedited counts equal its rows of the promotion report, and a seeded 3 + 1 + 1 decisions raise them by 5 and 3. Two waiting suggestions do not count.
  - The queue figure rises by 2 for a waiting and a gone entry, not a linked one, equals what Accounts' review queue lists, and is null for the team lead.
  - `cashGroupTotal` adds the received figure.
- **`EXPLAIN (ANALYZE)` at volume** (`reports-explain.ts`, now with a receipt per confirmed order and 1,000 waiting Tally entries):
  - Received this month: 4.6 ms through `payments_entity_paid_idx`.
  - The queue figure: 0.6 ms (a scan of the view's 1,001 rows).
  - Fulfilment and the e-way bill figure are unchanged from the earlier entry.
  - The promotion report's reads go through drizzle's builder, which the spike's wrapper does not see. Their plans are AU1's own (`agent_actions_record_idx`).
- **Documents:** phase6's `Built (RP1a)` record. J4's subsidy status and the gates' cycle time, waiting for J4 at this prep, are added under "J4's parts added" below. The help files wait for HP1.

**The lint runner** (`fa5492a6b`, `tools/lint/run.mjs`):
- **What failed:** `pnpm lint` ran out of its 6 GB heap with this merge, every time (three runs; the "apps" part peaked at about 6.5 GB of memory).
- **The parts:** `packages` had outgrown the heap as well. `apps/web/src` and `packages/domain` each pass alone; so do the rest of `apps` and the other packages. With a 9 GB heap the "apps" part was clean (no finding), so it is memory, not a lint error.
- **The fix:** the runner now lints in seven parts: `apps/web/src`, the rest of `apps`, `packages/domain`, the other packages, `tools`, and the root. The rules and the files linted are unchanged. The whole lint then passed in 400 s.
- **Your call:** it is the lint check's own runner, so please look at it before the pull request. `main`'s CI lint passed at `ffba9af06`, so `main` sits just under the line.

**Checks** (`integrate.sh` in four parts through `heavy.sh`, each ending `INTEGRATION PARTIAL`; the e2e step not run):
| Part | Steps | Result |
|---|---|---|
| 1 | install, lint, format, copylint, generated, typecheck | all `rc=0` (lint after the runner split; the first run ran out of heap) |
| 2 | unit | `rc=0`: contracts 349, db 198, domain 3513 (138 files), web 1421 and 1 skipped (193 files), ui 107, tokens 146, copy-lint 17, voice 49, voice-agent 23, tally-connector 68 and 1 skipped, field 68; `Tasks: 12 successful` |
| 3 | security, dbverify | `rc=0`: db 2734 (86 files), domain 2110 (143 files), web 595 and 2 skipped (52 files); `Tasks: 4 successful`; "every migration is applied as it is on disk" |
| 4 | audit, build, jsbudget, gitleaks | `rc=0`: audit "already reviewed" (5 moderate ignored); "Every page is within its budget (105 pages)"; 32 commits scanned, no leaks |

**`js-budget.json`:** `main`'s, with RP1a's two entries:
- `/reports` 202 kB (measured 192.5) and `/reports/[report]` 258 kB (measured 247.2).
- RP1a raises no shared page now. `main`'s budgets hold with RP1a's menu entry: `/inventory/stock/[entityId]/[itemId]` 252.4 of 253, `/price-master` 252.9 of 253, `/inventory/valuation` 247.5 of 250. My 252 raise of 01-12-2026 for the stock card is superseded by `main`'s 253.

**Linux baselines** (`pnpm build` on its own with `.env`, then for each project `fresh-db.sh` and `e2e:snap --update-snapshots=changed`, then `fresh-db.sh` again and `e2e:snap` without updating):
| Project | Update run | Pictures changed, new | Verify run |
|---|---|---|---|
| desktop-light | 315 passed, 1 skipped | 24 changed, 2 new | 314 passed, 1 flaky, 1 skipped; nothing changed. After the fix below, run again: 315 passed, 1 skipped, nothing changed |
| desktop-dark | 299 passed, 17 skipped | 24 changed, 2 new | 299 passed, 17 skipped, nothing changed |
| phone | 299 passed, 17 skipped | 7 changed, 2 new | 299 passed, 17 skipped, nothing changed |

- **The flaky case** was RP1a's own "as Accounts, the stock valuation". Axe read the page while the "The file is saved in your downloads." notice was still fading in (a 3.88 contrast on its half-drawn colours). The journey now waits for the notice to show and close before axe reads the page (`20a538446`), as the runbook's lesson on floating notices says.
- **Why each picture changed** (each measured against its old one and looked at):
  - **The menu, 17 desktop pictures per theme:** `design`, `admin-agents`, `dispatch-list`, `dispatch-picking`, `dispatch-sheet`, `finance-order-payments-accounts`, `hr-leave-types`, `hr-shifts`, `imports-identity-left-out`, `imports-job`, `integration-health`, `stock-hubs`, `leads-new-teamLead`, `settings-pipelines`, `procurement-vendors`, `schedule-board-day`, `warranty-list`. The project page is listed below. Each differs only in one 34 px row of the masked sidebar (x 8 to 230): the menu has the Reports entry for roles holding `reports.read`.
  - **`project-page`:** the same menu row, and J6's "Quality checks" tab. `PROJECT_TABS` always shows it, but `main`'s baseline predates it and passed only under the 1 % allowance. The phone picture already had it.
  - **`stock-valuation`:** RP1a's Download file button in the page's actions. On the phone it sits under the title, so the page is 58 px taller.
  - **`roles`:** one more permission for the seven roles given `reports.read` (Executive 84, General Manager 47, Sales Team Lead 28, Inventory Manager 23, Project Manager 25, Accounts 32, HR 12).
  - **`home-accounts`, `home-team-lead`:** the Reports shortcut under "Where to go" (+40 px and +20 px on desktop, +110 px on the phone).
  - **`home-executive`:** Sales by business line this month, Money to come in with Received this month, and Agents this month with the decisions' columns (+715 px on desktop), plus the Reports shortcut.
  - **`home-general-manager`:** Waiting on the team with its seven figures, the e-way bill and Tally entries' among them (+542 px), plus the Reports shortcut.
  - **New pictures:** `reports-library` (eight entries, Time to deliver orders the fourth) and `reports-funnel` (the filters form, its dates masked), in each project.
- **Commits:** `fcdb3394c` (desktop-light), `d52ab359f` (desktop-dark) and `7208e234d` (phone). The last two are `wip:` commits made before their verify runs, which then passed unchanged.

**Decisions the brief did not settle:**
1. The unlinked-voucher figure is shown with `finance.read` at entity, so the General Manager sees it. The review queue itself needs `finance.recon.write`, which the General Manager does not hold. It counts the view under the viewer's own rights, a count and a date only, and equals Accounts' queue.
2. The cash received counts Tally receipts only, by their voucher date in Tally (`paid_on`), not when the BOS linked them.
3. The agents' decisions use the promotion report's 90-day window, not the calendar month, and are added up over each agent's action types. An agent with decisions but no run this month is not listed, since the list is Integration health's.

### 02-12-2026, J4's parts added (a subagent of the lead's cloud session, worktree `rp1a-reports`, Postgres 54345)
`main` `c23c630e4` (J4 #357, the lint runner #358) was merged in by the lead at `5f2d5f24c`. J4's parts of point 10 were then added in `5c6774728` to `0116f728e`. No J4 table, definer, policy or machine was touched, and no grant was widened.

**Built:**
- **Subsidy status** (`subsidy_status`, `/reports/subsidy_status`, the library's entry after the customer loans):
  - Contracts: `REPORT_KEYS`, `REPORT_ROWS_MAX.subsidy_status` (20, one row per stage), `SubsidyStatusFilters`, `SubsidyStatusInput`, `SubsidyStatusDto` (strict), and the export and `ReportDto` unions.
  - The query `readSubsidyStatus` (`packages/domain/src/queries/reports/subsidy-status.ts`): the PM Surya Ghar applications (`subsidy_applications`) opened in the period, by the stage each is at now (the `project_surya_ghar` machine's order), with the count and the oldest's whole days at that stage (`state_changed_at`).
  - The grant: `projects.read` at own, the grant J4's own reads check (`getSubsidyFlow`, `listSubsidyQueue`), in `REPORT_GRANT`, the library's entry and the export's guard. Row security decides the applications (`subsidy_applications_read`).
  - The dispatcher `readReport`, the domain's exports, the screen's table and file, `en.json` (`reports.entries.subsidy_status`, its caption and columns, the Activity log's name), and the `/reports` client scope gains `subsidy` for the stage and gate names. No new button, so no copy-lint key.
- **The gates' days in project cycle:** `ProjectCycleDto.gates` (strict, at most the three gates). For each J4 gate (`subsidy_gates`) of the period's projects (started in the period, not cancelled, as the steps), in the gates' order:
  - how many are approved, returned (`rejected`), waiting for an answer (`submitted`) and not sent yet (`pending`);
  - the median days from the gate's last sending (`submitted_at`) to its answer (`decided_at`).
  - Gates without an answer are counted and left out of the median, as open steps are.
  - The page shows them as a second table under the steps ("Days for each subsidy approval"), and the file has them after an empty line. The export's `rowCount` counts the steps and the gates (`reportRowCount`).

**Tests:**
- The fixture (`tests/fixtures/report-data.ts`): P2 and the cancelled P3 become PM Surya Ghar projects, and P4 (the dealer's order's project, no steps) is new. Each has an application and its three gates. `removeReportData()` takes the applications and gates away, since the subsidy queue lists them whatever their date.
- `reports.test.ts`, 24 to 25 cases.
  - The per-role loop (9 roles) checks subsidy status against each project's Subsidy tab (`getSubsidyFlow`) and against the subsidy queue (`listSubsidyQueue`: its fixture gates per gated stage). It checks the gates in project cycle against the Subsidy tabs' gates (counts and median), and refuses the roles without `projects.read`.
  - Fixed figures: the gates (registration 2 approved, median 2; feasibility 1 approved and 1 returned, median 3.5; net meter 1 waiting and 1 not sent) with 3 projects, and subsidy status (feasibility 1 at 6 days, net meter 1 at 4, cancelled 1 at 2; none in an earlier period).
  - The gates: refused without `reports.read`, without `projects.read`, and for another company. The key scan covers `SubsidyStatusDto` and the gates' keys.
- `reports-export.test.ts`, 12 to 14 cases:
  - subsidy status downloaded as its screen reads it, audited `{ report, from, to, rowCount: 3 }`, and refused at the guard with `projects.read` to a Sales Team Lead;
  - project cycle's download audited with `rowCount` 6 (3 steps, 3 gates).
- `reader-parity.test.ts`: `readSubsidyStatus`. The web `screens/reports.test.ts`, 9 to 11 cases: subsidy status's table and file, and project cycle's gates as a second table in the file.
- `reports.spec.ts`, 8 to 9 journeys: the General Manager opens Subsidy applications by stage from the library (axe, `snap('reports-subsidy')` of the filters form with the dates masked, as `reports-funnel`), then project cycle's "Days for each subsidy approval" table with the portal registration (axe). J4's journey seed (`e2e/setup/subsidy.ts`) already makes the rows, so no seed was added. **Not run here**, and no baseline made.

**Checks** (each through `heavy.sh`):
- `pnpm --filter @shakti/contracts --filter @shakti/domain --filter web typecheck`: clean.
- ESLint (`--max-warnings 0`) on every file and folder touched: clean. Prettier on them: clean.
- `pnpm copy-lint`: "catalogues and templates are clean".
- Unit tests: contracts 349 passed (27 files) and domain 3522 passed (138 files). Web: 1426 passed and 1 skipped (194 files). Its first run failed one case, `client-namespaces.test.ts` for `/reports`, which lacked `subsidy`; fixed in `0116f728e`.
- On the slot's Postgres (54345): `reports.test.ts` and `reports-export.test.ts` 39 passed; `reader-parity.test.ts`, `home-reports.test.ts` and `agent-refusals.test.ts` 94 passed. The whole `pnpm test:security` was not run in this stage.

**`EXPLAIN (ANALYZE)` at volume** (`tests/spike/reports-explain.ts`, now with one in three of its 3,000 projects under PM Surya Ghar: 1,000 applications at eight stages, 3,000 gates):
- Subsidy status over a year: 0.40 ms for the General Manager and 0.36 ms for the Project Manager. It scans the 1,000 applications (986 in the year) under the policy; the table holds one row per rooftop project, so no index is needed.
- Project cycle over a year, Project Manager: the gates 5.1 ms (a hash join of the period's 2,957 projects and the 3,000 gates); the steps 67.8 ms and the project count 0.8 ms, as before.
- No index, so no migration.

**Baselines for the lead's integration:** `reports-subsidy` is new in each project. `reports-library` changes (a ninth entry, Subsidy applications by stage, after the customer loans). No home picture changes.

**Decisions the brief did not settle:**
1. Subsidy status is its own report (`subsidy_status`), as the early check said, with the loans' period rule: applications opened in the period, by the stage they are at now.
2. A gate's days run from its last sending to its answer, approved or returned. A gate returned, sent again and then approved counts only its last round, since the gate row keeps only that round (every round stays in `subsidy_gate_events`). A returned gate is counted as returned until it is sent again.
3. The gates are read for the period's projects as the steps are, so a cancelled project's gates are left out. Its application still counts under "Cancelled" in subsidy status.
4. Both parts need `projects.read` at own, the grant J4's Subsidy tab and queue read with, not `projects.gate.approve`, which the queue's menu entry asks for.

### 02-12-2026, Integration ahead-prep on J7's head (a subagent of the lead's cloud session, worktree `rp1a-reports`, Postgres 54345, app 3045)
On the scratch branch `prep/rp1a-reports`, made from `feat/rp1a-reports` at `94c8540f8` ([slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice), Ahead-prep). RP1a has no migrations, so nothing moved.

**Merged in, each by a merge commit:**
- `main` `cbff63f3d` (#342, `@sparticuz/chromium` 158), in `9852100b5`. No conflict; only `apps/web/package.json` and `pnpm-lock.yaml` changed.
- J7's head `18648d561` (PR #359, document collection on WhatsApp), in `70871b1e8`. J7's migrations 0341 to 0344 came in unchanged.
- `main` `31917c5b4` (#360, the domain source's own lint part), in `822c005bd`; then J7's new head `82e530337` (J7 with that `main`), in `434a51a0f`.
- `main` `30060024c` (J7 #359 merged), in `447d215dc`. Its tree equals J7's head already taken in, so nothing changed; the prep's tree is `main` + RP1a.

**Conflicts and how they were settled:**
- `apps/web/messages/en.json`: `merge-json.py`, no key changed on both sides.
- `tools/copy-lint/copy-lint.config.json`: `merge-copylint.py`, run from a scratch copy that names J7's branch in place of `origin/main` in its end marker (the script reads only that marker). 398 button keys, none twice; every one of both sides kept, J7's `fileSubmit` added.
- Every other file both sides changed merged without a marker and was read by hand: `nav.ts` (J7's Documents to check in the work group beside J4's Subsidy approvals; RP1a's Reports stays between Payments due by age and Expense claims), `client-namespaces.ts` (J7's comment on `/projects`; RP1a's `/reports` scope untouched), `js-budget.json` (J7's `/projects/documents` entry and `/leads` raise beside RP1a's two entries), `activity-details.tsx`, `audit.ts`, `contract-values.ts` and its test, the contracts' and domain's indexes, the permission catalogue and seed, the command registry, `reader-parity.test.ts`, `agent-refusals.test.ts`, PRD and SECURITY. Each is the two sides' blocks side by side.
- The PNG baselines: no conflict; the 51 J7 changed were taken from J7 and all were remade below.
- After each merge: the install found the lockfile up to date, `pnpm db:generate` reported no changes, `pnpm db:docs` and `machines:docs` (29 files) wrote no change, and `pnpm typecheck` was clean (12 tasks).

**Clashes checked:**
- Keys used twice: none in `ACTIONS` (386), `CODE_GROUPS` (127), `FIELD_KINDS` (515), the permission seed (117) or the copy lint's button keys (398).
- Redefinitions: RP1a has no migration and redefines no SQL function, view or policy. J7's migrations define its own `app.document_*` and `app.documents_request_*` functions, its tables' policies, `files_document_intake_read` on `files`, and `app.platform_only_permissions()` (taken from `main` `c23c630e4`, so it holds J4's keys). RP1a's queries call `app.dispatch_needs_eway()`, `app.dealer_credit_position()` and `app.target_actuals()`, none of which J7 or J4 touches.
- RP1a's reports and home figures read no J7 table. The report fixture (`report-data.ts`) deletes only its dispatches, subsidy gates and applications and its hub; no J7 key points at any of them.
- J7's project Documents tab and its menu entry change no RP1a screen beyond the menu and the home shortcuts.

**Fix the merge needed** (`03238e9a6`, `js-budget.json`): three shared pages were 0.1 kB over with RP1a's Reports entry beside J7's Documents to check in the shell. Each was raised by 1 kB with its measure in the reason:
- `/inventory/stock/[entityId]/[itemId]`: measured 253.1 kB, raised to 254;
- `/catalogue`: measured 252.1 kB, raised to 253;
- `/converting`: measured 213.1 kB, raised to 214.

**Checks** (`integrate.sh` in four parts through `heavy.sh`, on its fresh Postgres on 54340, each ending `INTEGRATION PARTIAL`; the e2e step not run there):
| Part | Steps | Result |
|---|---|---|
| 1 | install, lint, format, copylint, generated, typecheck | all `rc=0`. Lint run again after `main`'s #360 (`INTEGRATE_STEPS=lint`): `rc=0` |
| 2 | unit | `rc=0`: contracts 349, db 199, domain 3560 (141 files), web 1428 and 1 skipped (195 files), ui 107, tokens 146, copy-lint 17, voice 49, voice-agent 23, tally-connector 68 and 1 skipped, field 68; `Tasks: 12 successful` |
| 3 | security, dbverify | `rc=0`: db 2786 (88 files), domain 2162 (145 files), web 595 and 2 skipped (52 files); `Tasks: 4 successful`; "every migration is applied as it is on disk" |
| 4 | audit, build, jsbudget, gitleaks | First run: jsbudget `rc=1` (the three pages above). After `03238e9a6`, all `rc=0`: audit "already reviewed" (5 moderate ignored); "Every page is within its budget (107 pages)"; 83 commits scanned, no leaks |

**Journeys and Linux baselines** (`pnpm build` with `.env`, then for each project `fresh-db.sh shakti-pg-rp1a-reports 54345`, migrate, seed and `e2e:snap -- --project=<p> --update-snapshots=changed`, then a fresh database again and `e2e:snap -- --project=<p>` without updating):
| Project | Update run | Pictures changed, new | Verify run |
|---|---|---|---|
| desktop-light | 323 passed, 1 skipped | 12 changed, 1 new | 323 passed, 1 skipped, nothing changed |
| desktop-dark | 307 passed, 17 skipped | 12 changed, 1 new | 307 passed, 17 skipped, nothing changed |
| phone | 307 passed, 17 skipped | 3 changed, 1 new | 307 passed, 17 skipped, nothing changed |

No flaky case in any run.

**Why each picture changed** (each measured against its J7 version and looked at):
- **The menu, 8 desktop pictures per theme:** `design`, `admin-agents`, `imports-identity-left-out`, `imports-job`, `integration-health`, `stock-hubs`, `settings-pipelines`, and J7's own `documents-to-check`; also J4's `subsidy-tab`. Each differs only in one 34 px row of the masked sidebar (x 8 to 230, 7,582 pixels): RP1a's Reports entry beside J7's Documents to check.
- **`reports-library`:** the ninth entry, Subsidy applications by stage (J4's part), after the customer loans (2.7 % on desktop; +152 px on the phone).
- **`home-executive`:** RP1a's Sales by business line, Money to come in with Received this month, Agents this month with its decisions' columns, and the Reports shortcut, beside J7's Documents to check shortcut (+823 px on desktop, +1,792 px on the phone).
- **`home-general-manager`:** Waiting on the team with its seven figures, and the Reports shortcut beside J7's (+434 px on desktop, +1,012 px on the phone).
- **New:** `reports-subsidy` (the filters form, its dates masked), in each project.
- No other picture changed: RP1a's earlier menu, home and valuation baselines already held what this merge shows, and J7's screens for roles without `reports.read` are J7's own.

**Commits:** `e781fbcd7` (desktop-light), `2d22f0b28` (desktop-dark), `4771bb41a` (phone), each a `wip:` commit made before its verify run, which then passed unchanged.

**Checks files changed** against `main`: `apps/web/js-budget.json` only (RP1a's `/reports` and `/reports/[report]` entries, and the three raises above). The pull request needs the owner's `checks-ok`.

**The tree checked:** `a7830505288c21a1d9a1939a24b10f67972998fc` (at `4771bb41a`). The report commit after it changes only this run file.
