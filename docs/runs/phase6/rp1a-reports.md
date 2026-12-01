# RP1a The report library, its audited exports and the Executive home without margins (Phase 6, wave 1)

| | |
|---|---|
| Branch | `feat/rp1a-reports` on GitHub, from `main` `31e56c06` (H3 #343 merged; last migration 0304) |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): a new permission, reports read under the viewer's row security beside cost data (`finance.cost.read`), and every export audited |
| Usage | brief drafted by a `brief` lane, Opus 5.5 at high, 01-12-2026 14:00 to 14:45 UTC; built by a `slice-builder` subagent of the lead's cloud session, Opus 5.5 at high, from 01-12-2026 14:18 UTC (early check reported 01-12-2026 15:38 UTC; done reported 01-12-2026 16:26 UTC) |
| State | done reported (early check accepted by the lead 01-12-2026, decisions 1 to 4 standing) |
| Next step | review, then integration (the lead: Linux baselines, the `checks-ok` label for `js-budget.json`) |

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

**Left out, waiting for queued slices** (point 10; nothing of them is on screen or in a contract): order fulfilment time and the e-way bill figure (D2); cash received this month and the unlinked-voucher figure (TC3); subsidy status and the gates' cycle time (J4); the agents' decided proposals and unedited share (AU1); the help files (HP1). `fulfilment` and the subsidy report join `REPORT_KEYS` when their slices merge.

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
- The parts waiting for D2, TC3, J4 and AU1, and HP1's help files for `/reports` and `/reports/[report]`, as listed in the early check.

**Decisions in this stage:**
- One dynamic page `/reports/[report]` serves the five period reports; the stock valuation and payments due by age stay on their own pages, listed in the library with their menu grants.
- The home's new blocks render after the existing ones, each with its own failure message, so a missing grant on one does not hide the rest.
- The totals of a report show as tiles under its table and as the file's last line ("All"); project cycle shows the number of projects started instead.

## Review
