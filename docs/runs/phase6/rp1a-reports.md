# RP1a The report library, its audited exports and the Executive home without margins (Phase 6, wave 1)

| | |
|---|---|
| Branch | `feat/rp1a-reports` on GitHub, from `main` `31e56c06` (H3 #343 merged; last migration 0304) |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): a new permission, reports read under the viewer's row security beside cost data (`finance.cost.read`), and every export audited |
| Usage | brief drafted by a `brief` lane, Opus 5.5 at high, 01-12-2026 14:00 to 14:45 UTC; built by a `slice-builder` subagent of the lead's cloud session, Opus 5.5 at high, from 01-12-2026 14:18 UTC |
| State | briefed (the lead read it 01-12-2026: every point marked lead to confirm is confirmed) |
| Next step | build (the lead's session), then a review on a seat |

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

## Review
