# RP1b Margins, job-cost variance and incentive statements (Phase 6, wave 2)

| | |
|---|---|
| Branch | `feat/rp1b-margins` on GitHub, from `main` `31e56c06` (the brief only); the build starts once RP1a and FN6 have merged (FN6 itself waits for FN5, J6, TC3 and D2), with `main` taken in by a merge commit first; the incentive statements once HR3 has merged (point 1) |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): margins and job costs behind `finance.cost.read`, pay figures behind HR3's row security, every export audited, and an agent (`agent:chief`, AG3) holding `reports.read` beside them |
| Usage | brief drafted 01-12-2026 15:00 UTC by a brief lane (Opus 5.5 at high); built 03-12 to 04-12-2026 by a cloud builder in the lead's VM (Opus 5.5 at high) |
| State | built (report of 04-12-2026); waiting for review |
| Next step | the lead reviews the branch, runs the journeys on a fresh database and makes the Linux baselines |

## Brief
Build RP1b of [phase6 §3](../../03-roadmap-appendix/phase6.md#3-slices): the margin part of the RP1 line of [§5](../../03-roadmap-appendix/phase6.md#5-slices-in-detail), with question 9 (a) as decided and the split of RP1 ([DECISIONS](../../11-decisions.md), 01-12-2026: "RP1b, the margins, job-cost variance and incentive statements after FN6 and HR3"). It adds to RP1a's work, never beside it: the Executive home's margins by company and segment and its project margins ([BLUEPRINT §8.10](../../01-blueprint.md#810-dashboards-reports--search): "P&L by entity and segment … project margins"), and the library's job-cost variance and incentive statements, each downloaded through RP1a's `reports.report.export`. Requirements: PRD RPT-01's margin criterion ("a margin figure appears only for a viewer with `finance.cost.read`, from a report run under that viewer's permissions; no agent narrative contains one") and RPT-02 for the two new entries; [BLUEPRINT §8.8](../../01-blueprint.md#88-finance--job-costing)'s "margin by project, segment, entity and engineer. This feeds the Executive P&L"; [BLUEPRINT §9.3](../../01-blueprint.md#93-agent-autopilot)'s "cost and margin figures in the Executive briefing come from deterministic report queries that run under the viewing Executive's own permissions at render time". Follow [AGENTS §5](../../../AGENTS.md#5-domain-commands) for the export's new entries, and [AGENTS §6](../../../AGENTS.md#6-database-changes) only if you add an index. Points the design leaves open, settled here:

1. **What this slice needs first, and what waits.** None of these is on `main` yet. Take `main` into this branch by a merge commit as each merges (never a rebase, never a queued branch itself) and build on their code as merged.
   - **RP1a** (`feat/rp1a-reports`, run file `rp1a-reports.md` of Phase 6 on that branch, building): `reports.read`, the library at `/reports`, `REPORT_KEYS`, `REPORT_ROWS_MAX`, `ExportReportInput`, `ReportDto`, `readReport()`, `reportTooLarge()`, `requireReport()` and `reportPeriod()` in `packages/domain/src/queries/reports/`, the command `reports.report.export`, the Activity log's names for a download, and the Executive home's sales, cash and agents tiles. **Needed first.**
   - **FN6** (`feat/fn6-job-costing`, run file `fn6-job-costing.md` of Phase 5 on that branch, briefed, waiting for FN5, J6, TC3 and D2): `readJobCostSummary` (the period's jobs added up by company, segment or engineer, for one company or every company the viewer reads at `all`), `listJobCosts` (one company's jobs, keyset newest first, 50 a page), `getJobCost`, `rollupJobCost()` and `rollupJobCosts()`, the DTOs in `packages/contracts/src/finance/job-costs.ts`, the job sheet `/finance/job-costs/[orderId]`, its spike `packages/domain/tests/spike/job-costs-explain.ts` and its journey seed `apps/web/e2e/setup/job-costs.ts`. **Needed first.**
   - **HR3** (`feat/hr3-incentives`, run file `hr3-incentives.md` of Phase 5 on that branch, briefed, waiting for TC3): `hr.incentive.read`, `incentive_accruals`, `listIncentiveMonth` (a company's payees for a month, keyset by payee), `readIncentiveStatement`, the screen `/hr/incentives` and its journey seed `apps/web/e2e/setup/incentives.ts`. Needed for points 6 and 7's statements only.
   - The build lane opens once RP1a and FN6 have merged; build points 2 to 5 and the variance first, and add the incentive statements when HR3 merges. If HR3 has not merged when the rest is done, the statements are left out with no placeholder, the `done` report says so, and the lead decides whether they follow in the fix round or a follow-up (lead to confirm; the alternative is to open the build lane only once all three have merged).

2. **No new table, no new permission, no new query of cost.** Every figure comes from FN6's and HR3's queries, called through `executeQuery()` under the viewer's own grants and row security, on the reader pool where those queries run (lead to confirm).
   - RP1b never reads `job_cost_entries`, `job_budgets`, `item_costs`, `tally_vouchers`, `reconciliation_links` or `incentive_accruals` in SQL of its own, and never re-derives a margin, a share or a variance on a page: what FN6's `rollupJobCost()` and `rollupJobCosts()` answer is shown as answered.
   - If a figure this brief asks for is not in FN6's or HR3's answer, leave it out and name it in the report; do not change their query bodies (they are theirs).
   - A migration only for an index that `EXPLAIN (ANALYZE)` shows a report needs at volume (point 9), in its own migration.
   - `reports.read` (RP1a's), `reports.export`, `finance.cost.read`, `finance.read`, `hr.incentive.read` and `hr.incentive.manage` are the grants; none is added, widened or given to an agent, and `app.platform_only_permissions()` is not touched.

3. **The Executive home: margins by company and segment** (the BLUEPRINT's "P&L by entity and segment"; the `executive` section).
   - Shown only when the viewer holds `finance.cost.read` and `finance.read` for the company (FN6's queries refuse without both). Without them the part is simply absent: no tile, no failure message, no placeholder, so a customised Executive role without the grant sees the home as a General Manager would (lead to confirm).
   - The figures: for each company of the view, `readJobCostSummary` by segment (revenue, cost, margin and the margin's share of revenue, as FN6 answers them, with FN6's flags such as "No revenue yet" and "Budget incomplete" where it counts them); and the group's total by company, from one `readJobCostSummary` for every company the viewer reads at `all`, never a sum made on the page.
   - **The period:** orders confirmed this financial year so far in India (1 April to today, at most 366 days as FN6's queries allow), stated on the tile (lead to confirm). A month is too short: Tally invoices follow confirmation, so this month's jobs would show mostly "No revenue yet". The alternative is the last twelve months.
   - **Its name and words:** "Margin on jobs", never "P&L" or "Profit and loss": the BOS holds the jobs' costs and Tally's invoiced revenue, not the companies' overheads, which Tally keeps. One plain sentence under the tile says revenue is what was invoiced in Tally, without GST, less the jobs' costs, with overheads not included (lead to confirm). It sits beside RP1a's "Sales" tile, which counts orders' selling value; the two never share a label.

4. **The Executive home: project margins** (the BLUEPRINT's "project margins").
   - Per company, from the same `readJobCostSummary` answer as point 3 where it carries them: the material budget, the material used, the variance (FN6's: the material used less the budget), and the count of jobs whose budget is incomplete, with a link to the job-cost variance report of point 5 for that company and period (lead to confirm).
   - No list of single jobs on the home (the variance report is the list), and no chart (none may be added); stat tiles and tables from `packages/ui`.
   - No incentive figure on the home: the BLUEPRINT's Executive home names none, and statements live in the library (lead to confirm).
   - A new part beside RP1a's (`MarginsPart` in `apps/web/src/app/(bos)/home/page.tsx` and its component in `apps/web/src/components/home/margins.tsx`), joined to the `executive` section by one block under an RP1b comment. AG3's briefing card stays first in the section, if AG3 has merged.

5. **The library: job-cost variance** (`/reports/job-cost-variance`, report key `job_cost_variance`).
   - **Gate:** RP1a's `requireReport()` with `reports.read`, then FN6's own refusal without `finance.cost.read` and `finance.read` for the company. The library's index lists the entry only for a viewer holding all three (the Executive and Accounts) (lead to confirm).
   - **Filters:** one company of the viewer's, the period of RP1a's `reportPeriod()` (IST dates, this month by default, at most 366 days), and the view: `job` (the default), `segment` or `engineer`; with `job`, a segment filter as FN6's list takes.
   - **The `job` view:** one row per order confirmed in the period, newest first, read from `listJobCosts` page by page through its own keyset (never a copy of its SQL) up to `REPORT_ROWS_MAX.job_cost_variance`, 500 jobs (lead to confirm): order and project numbers, customer, segment, the material budget, the material used, the variance and its share of the budget, the other costs by type, the total cost, revenue, margin and its share, and FN6's flags; each row links to FN6's job sheet. The totals line is `readJobCostSummary`'s for the same company and period, so the totals count every job even when the rows stop at the cap, and the screen says more were left out as RP1a's do.
   - **The `segment` and `engineer` views:** `readJobCostSummary` by segment or by engineer. The engineer view repeats FN6's sentence that a job counts in full under each engineer who visited it, so its rows do not add up to the company's (FN6's point 14 d, settled by the lead on 01-12-2026).
   - **Its download** is RP1a's `reports.report.export` with `report: 'job_cost_variance'`: the same query, the same DTO, the file made in the browser with `csvText()`; over the cap it is refused with RP1a's `report_too_large`, never cut. The audit row carries the report, `from`, `to`, the view, the segment and the row count (RP1a's `auditFields`, plus `view` if RP1a has no key that fits): never an amount, a customer's name or an order number (lead to confirm).
   - **No Download on FN6's `/finance/job-costs`:** the library's variance is the job costs' download that FN6's point 9 leaves to RP1b, and FN6's screen stays as FN6 built it (lead to confirm; the alternative is RP1a's pattern for the stock valuation, a Download added to FN6's screen).

6. **The library: incentive statements** (report key `incentive_statements`; after HR3, point 1).
   - **The entry is HR3's `/hr/incentives`**, as RP1a's stock valuation entry is FN4's screen: one screen per figure (lead to confirm; the alternative is a page of RP1b's own at `/reports/incentive-statements`, which would repeat HR3's table).
   - **Gate:** `reports.read`, and HR3's row security over its ledger. The library's index lists the entry only for a viewer holding `hr.incentive.read` at `all` or `hr.incentive.manage` (the Executive and the HR Admin), since a person's own statement is already on HR › Incentives and a library entry showing one row would mislead (lead to confirm).
   - **Filters:** one company and one closed month (`month`, `YYYY-MM`, the newest closed month by default), not RP1a's period: HR3 closes and releases by month.
   - **The rows** are `listIncentiveMonth`'s for that company and month, page by page through its keyset up to `REPORT_ROWS_MAX.incentive_statements`, 500 payees (lead to confirm): the payee (a person, or a referral partner by name), the role or partner, earned, released, waiting, withdrawn and cancelled, and "Left on …" where HR3 shows it. Totals are the sums HR3's query answers, never a sum made on the page.
   - **The partner's phone never leaves in a report or a download**, masked or not: HR3 shows it on the statement to holders of `hr.incentive.manage`, and the file needs only the name (lead to confirm).
   - **Its download:** a Download in `/hr/incentives`'s page actions, shown only with `reports.export` and the gate above, running `reports.report.export` with `report: 'incentive_statements'`, one addition to HR3's page under an RP1b comment. The audit row carries the report, the month and the row count, never an amount, a name or a phone. HR4's monthly sheet for the CA stays HR4's and is not this download.

7. **RP1a's export list, extended.** In RP1a's files, one block each under an RP1b comment: the two keys in `REPORT_KEYS` with their `REPORT_ROWS_MAX` entries; their members of `ExportReportInput` and `ReportDto` (the DTOs in a file of RP1b's own, `packages/contracts/src/reports/margins.ts`); their cases in `readReport()` and `reportTooLarge()`; `month` (and `view` if added) in the command's `auditFields`; their names in the Activity log's download names and in `contract-values.ts`. `reports.report.export` keeps its permission, `alsoRequires`, `peopleOnly` and handler as RP1a built them: the new reports' own refusals come from the queries they call.

8. **No agent reads a margin, a job cost or a pay figure.**
   - Every agent principal, `system:workers` and a voice session are refused by FN6's and HR3's queries (none holds `finance.cost.read` or `hr.incentive.read`). Test it for each RP1b entry point, `agent:chief` with `reports.read` included (AG3 grants it): `reports.read` opens nothing of RP1b's without the data grants.
   - `reports.report.export` is `peopleOnly`, so no agent downloads.
   - No margin, cost or pay figure in an event, an audit value, a notification, a log line or a home part that AG3's briefing reads. AG3's card is AG3's; RP1b adds nothing to it.

9. **Every figure equals its list, and the volume.**
   - In the role × company fixture, with FN6's and HR3's fixtures (imported, never copied): the variance's `job` rows equal `listJobCosts`' jobs for the same viewer, company and period, each figure as the job sheet's `getJobCost`; its totals and the home's figures equal `readJobCostSummary`'s; the statements' rows and totals equal `listIncentiveMonth`'s, and each payee's figures equal `readIncentiveStatement`'s.
   - `EXPLAIN (ANALYZE)` under row security as `app_user` and `app_reader` for the home's reads (one company and the group at `all`) and the variance report's paging to its cap, at FN6's volume (4 companies of 1,000 jobs, about 30 entries and 2 vouchers a job), and for the statements' paging at HR3's measure. Put the spike in `packages/domain/tests/spike/margins-explain.ts`, building its data with FN6's and HR3's spike seeds (imported). Report the timings; an index only where a plan needs one.

10. **Screens and journeys** (web only).
    - `/reports/job-cost-variance` with RP1a's report page frame: company, period and view filters, and the Download in the page's actions (design system §6; no `items-end` alignment). Copy under `reports.jobCostVariance.*` and `home.margins.*` in `en.json`, plain words ("margin", "budget", "cost", "invoiced"); button keys in `copy-lint.config.json`. Amounts as rupees, dates as `<time>`.
    - No new menu entry (the library is RP1a's entry). If HP1 has merged, `/reports/job-cost-variance` gets its help file under `apps/web/help/`, and HP1's home help names the margins part if it names the home's parts.
    - Budgets in `js-budget.json` as measured (a checks file: the owner's `checks-ok`), or none once the menu-rendering slice (`fix/shell-menu-budget`) has merged (DECISIONS, 01-12-2026).
    - **Journeys** in `apps/web/e2e/margins.spec.ts`, seeded through FN6's and HR3's journey setups (called, not copied):
      1. The Executive's home shows margin on jobs by company and segment and the project margins, with the figures FN6's job-costs totals show for the same companies.
      2. The Executive opens Reports › Job-cost variance, switches to the engineer view (the sentence is shown), downloads, and finds the download on Admin › Activity log with its filters and row count and no amount.
      3. The HR Admin opens Incentive statements from the library, downloads a closed month, and finds its audit row.
      4. Accounts sees the variance entry and not the statements entry. The General Manager and the Sales Team Lead see neither, no margins on the home, and get not-found on `/reports/job-cost-variance`.

      With axe and snapshots, a run's numbers and times masked; the `home-executive` baseline changes (say which in the report).

11. **Documents.** PRD RPT-01's and RPT-02's test rows (RP1b's queries, tests and journey); SECURITY's RP1 line, margins only with `finance.cost.read` and statements only under HR3's rules, §3.2 unchanged; phase6 §5's RP1 line gets RP1b's "Built" note; and in the report, RP1b's row for G6's final-phase checklist: the Executive checks the home's margins and the variance against Tally on production after the first month of live invoices (lead to confirm).

**Early check (Tier A):** once RP1b's contracts, the two report queries, the home margins query, the export's new entries and their tests are committed, write a short report and push `report: rp1b-margins early check`, then stop. The tests to commit first:
- **Refusals.** The variance, the home margins and the statements are refused for a company outside the request, without `reports.read` (the library's two), without `finance.cost.read` or `finance.read` (the variance and the home), and without `hr.incentive.read` at `all` or `hr.incentive.manage` (the statements); for the General Manager, the Inventory Manager, the Project Manager, the Sales Team Lead, every agent principal (`agent:chief` holding `reports.read` named), `system:workers` and a voice session.
- **Figures equal their lists** (point 9), per role of the fixture, including a period with more jobs than the cap: the totals still count every job.
- **The engineer view:** a job visited by two engineers counts in full under each, and the rows' sum exceeds the company's total, as FN6 answers.
- **The export:** `reports.report.export` for each new key refused without `reports.export` and without the report's grants, for an agent principal and for another company; the happy path writes one audit row with the report, its filters and row count, and no amount, name, order number or phone (a scan of the row's values); over the cap it is refused with `report_too_large`.
- **No phone in the statements' DTO** (a key scan), and no RP1b figure in an event, a notification or a log line written during the tests.

Files owned:
- `packages/contracts/src/reports/margins.ts`; `packages/domain/src/queries/reports/job-cost-variance.ts`, `incentive-statements.ts` and the home margins query (`packages/domain/src/queries/home/margins.ts`), with their tests.
- RP1b's blocks in RP1a's `REPORT_KEYS`, `REPORT_ROWS_MAX`, `ExportReportInput`, `ReportDto`, `readReport()`, `reportTooLarge()`, the export's `auditFields`, the Activity log's download names and `contract-values.ts` (point 7).
- `apps/web/src/app/(bos)/reports/job-cost-variance`; `apps/web/src/components/home/margins.tsx`, the margins part on the home page and its action; the Download on `/hr/incentives` (point 6).
- `packages/domain/tests/spike/margins-explain.ts`; `apps/web/e2e/margins.spec.ts`; any index migration of point 9; the help file of the new route.

Do not touch:
- FN6's queries, `rollupJobCost()`, `rollupJobCosts()`, `voucherTaxableValue()`, its writers, `job_budgets`, `/finance/job-costs` and the Costs tab's summary (call them).
- HR3's tables, definers, close, workers, `listIncentiveMonth`, `readIncentiveStatement` and `/hr/incentives` beyond the one Download; HR4's export and `salary_sheets`.
- RP1a's report queries, home tiles, SLA tiles and `reports.read`'s grants, beyond point 7's blocks; FN3's ageing and its export; FN4's valuation.
- AG3's briefing card and its facts; the agents' grants; `app.platform_only_permissions()`.
- The cost tables' policies (`cost-permissions.test.ts`'s restricted tables are FN5's and FN6's).

Review checklist:
- No margin, cost, budget or pay figure reaches anyone without its grant on any path: the home, the two reports, the export, the audit row, events, notifications, logs, agents (`agent:chief` with `reports.read` included), `system:workers`, a voice session.
- Every figure is FN6's or HR3's query's, called under the viewer's own grants; no SQL of RP1b's reads a cost or pay table, and nothing re-derives a margin, share or variance on a page.
- Every figure equals its list under the same viewer, company and period; the totals count past the cap.
- Every download is `reports.report.export`, people only, audited with its report, filters and row count, with no amount, name, order number or phone; refused over its cap.
- The engineer view says its rows do not add up; "Margin on jobs" never claims to be the companies' profit and loss.
- No placeholder where a grant is missing or HR3 is not yet merged.
- `EXPLAIN (ANALYZE)` for the home's reads and both reports' paging.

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
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: rp1b-margins <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: rp1b-margins blocked` with the question and stop.
- **Migrations:** RP1b expects none. An index migration of point 9 is numbered after `main`'s last at the time you take `main` in (0304 on 01-12-2026, before the queue's). The lead renumbers it at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the merge queue of 01-12-2026, in order; [STATUS](../../10-status.md#in-progress)):**
- `f4-attendance-expenses`: attendance and expenses; needed through FN5 and FN6.
- `j6-qc-costs`: QC and labour cost lines; needed through FN6.
- `tc3-reconciliation`: payment reconciliation; needed through FN6 (revenue) and HR3 (`finance.order.paid`).
- `d2-dispatch`: dispatch; needed through FN6 (material).
- `tc4-connector-updates`, `j9-visit-booking`, `au1-autonomy` (the agent refusal sweep, which RP1b's refusals join), `dp1-privacy-rights`, `j4-subsidy`, `j7-whatsapp-documents` and `sr1-hardening`: no shared object with RP1b beyond the registration points below.
- `hp1-help`: help and guides (**RP1b adds** a help file for its route once it has merged).
- `chore/chromium-158`: `@sparticuz/chromium` 158 (no run file); no shared file.
- Briefed or building beside you on 01-12-2026: `rp1a-reports` (**needed first**: the library, the export and the home's tiles, point 1); `fn5-expense-approval` (needed through FN6); `fn6-job-costing` (**needed first**: the job-cost queries); `hr3-incentives` (**needed** for the statements); `ag3-chief-of-staff` (its briefing card joins the same `executive` home section; RP1b adds nothing to it); `hr4-ca-export` (the CA's sheet, read from HR3's ledger; no shared object); `fix/shell-menu-budget` (the menu's budget, point 10).
- After you: G6, whose final-phase checklist takes RP1b's row from this file's report (point 11).

Whichever of you merges second renumbers its migrations and keeps the other's lines in every function, check and list both redefine.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, the command registry, the state machine registry, the import kinds' registry, the print document registry, the testing lists, `nav.ts`, the copy lint's button keys, `turbo.json` and `.env.example`; and, for RP1b, RP1a's report list of point 7.

## Report

### 04-12-2026, done (cloud builder in the lead's VM, Opus 5.5 at high)

Built in the worktree `/home/user/shakti-wt/rp1b-margins` (Postgres 54370, app 3070), `main` taken in at `a8366b11b` by a merge commit (FN6, HR3 and RP1a merged). No skill was loaded through the Skill tool: the export's two new entries follow AGENTS §5 directly (no new command, only RP1a's `reports.report.export` extended). No migration, no new table, no new permission, no package.

**What was built**
- Contracts: `packages/contracts/src/reports/margins.ts` (inputs, `JobCostVarianceDto`, `IncentiveStatementsDto`, `MarginsOverviewDto`, the caps of 500 rows) and RP1b's blocks in `reports/library.ts` (`REPORT_KEYS`, `REPORT_ROWS_MAX`, `ExportReportInput`, `ReportDto`).
- Queries: `packages/domain/src/queries/reports/job-cost-variance.ts` (`readJobCostVariance`: each job through FN6's `listJobCosts` pages up to the cap, or `readJobCostSummary`'s groups by business line or engineer; the totals always `readJobCostSummary`'s), `incentive-statements.ts` (`readIncentiveStatements`: HR3's `listIncentiveMonth` paged to the cap, the newest closed month by default) and `packages/domain/src/queries/home/margins.ts` (`homeMargins` for the request's one company by business line, `homeMarginsGroup` by company, `marginsPeriod`, `readsMargins`); RP1b's cases in `readReport()`, `reportRowCount()`, `REPORT_GRANT` and the export's `auditFields` and filters.
- Web: `/reports/job-cost-variance` (page, `job-cost-variance-screen.tsx`, `variance-download.tsx`, `use-variance-words.ts`, `screens/margins.ts`); the Executive home's `MarginsBlock` (`components/home/margins.tsx`, the `homeMargins` action in `actions/home.ts`, the part in `home/page.tsx`), tables that become cards on a phone; the Download on `/hr/incentives` (`statements-download.tsx`); the two library entries (`screens/reports.ts`, the library page's any-of check), `contract-values.ts`, the Activity log's names for the two reports and the `job` and `engineer` groupings; `en.json` (`reports.jobCostVariance`, `reports.incentiveStatements`, `reports.entries.*`, `home.margins`, `activity.values.*`); the button key `openJobCosts` in the copy lint.
- Documents: PRD RPT-01 and RPT-02 test rows, SECURITY's RP1b line under RP1a's, phase6 §5's "Built (RP1b)".

**Tests added** (all passing)
- `packages/domain/tests/queries/margins.test.ts`, 14: the variance's rows equal `listJobCosts` and each row `getJobCost`, totals equal `readJobCostSummary`, for the Executive and Accounts on both pools; the business line filter; the cap (500 rows, `truncated`, totals still count 501); the business line and engineer views (a job under each of its two engineers, the rows' sum over the total); the refusals (another company, no `reports.read`, no `finance.cost.read`, no `finance.read`, HR Admin, GM, Inventory Manager, Project Manager, Sales Team Lead, `system:workers`, every agent, `agent:chief` with `reports.read`, a voice session) and a period over 366 days; the statements equal `listIncentiveMonth` and each payee `readIncentiveStatement`, the default month, the cap, no phone key or digits, the refusals, a manage-only principal allowed; the home equals the summaries; no figure in a log line.
- `packages/domain/tests/commands/reports-margins-export.test.ts`, 7: one audit row per download with the report, dates or month, view and row count, scanned for no amount, name, order number or phone; refused over the cap with `report_too_large`; the refusals write no audit row; no outbox event or notification.
- `packages/domain/tests/queries/reader-parity.test.ts`: the four RP1b reads join the parity list (8/8).
- Fixture `packages/domain/tests/fixtures/margins-data.ts`; spike `packages/domain/tests/spike/margins-explain.ts`.
- Web unit: `contract-values.test.ts` updated for the two keys and views.
- Journeys `apps/web/e2e/margins.spec.ts`, 6 tests × 3 projects; `targets.spec.ts`'s two Executive home tests now expect the margin part.

**Checks**
- `pnpm test:security`: db 94 files, 2983 passed; domain 155 files, 2338 passed (after the parity list fix); web 53 of 54 files, 603 passed, 1 failed: `tests/sync.test.ts` › "pages a round and carries on from each page" ("the pull never finished", also alone). It pulls company 2's project manager's working set 3 rows a page within 99 pages; RP1b touches no sync code and writes nothing in company 2, so I read it as this slot's aged database (many suite runs); it needs the fresh database to confirm.
- `pnpm test`: 12 tasks; domain 3776 passed, web 1489 passed (1 skipped), contracts 355, db 202, and the rest green.
- `pnpm typecheck`: 12 of 12 tasks. `pnpm copy-lint`: clean. `pnpm build`: passed. `pnpm --filter web js-budget`: `/reports/job-cost-variance` 243.8 kB against its new 256; `/home` 186.1 (195), `/hr/incentives` 233.8 (243), `/reports` 185.6 (195), `/leads` 244.9 (252), all within.
- `pnpm format:check`: "All matched files use Prettier code style!" (after formatting `packages/domain/src/index.ts`).
- `pnpm lint` (the final check, through the lock): passed with no warning, after the two tests' clean-up guard became a `seeded` flag (`no-unnecessary-condition`); the two RP1b suites again 21 of 21, the domain typecheck passed.
- Journeys on this slot's database (not fresh), `e2e:seed` then `margins.spec.ts` and `targets.spec.ts` filtered to its Executive tests: every margins journey passed on the three projects after two fixes (FN6's tiles are in its grouped views; a suite user's name holds 13 digits, so the phone check looks for a phone's form). `targets.spec.ts`'s `home-executive` picture fails as expected: the snapshot company's Executive home now has the margins and project budgets (4021 px to 4821 px high on desktop). The new picture `job-cost-variance` has no baseline; the ones written locally were deleted.

**`EXPLAIN (ANALYZE)`** (`margins-explain.ts`, FN6's spike seed of 4 companies × 1,000 jobs and HR3's of 2,000 payees, under row security; app_user / app_reader)
| Read | app_user | app_reader |
|---|---|---|
| Home, company 1, Accounts | 86.8 ms | 78.8 ms |
| Home, company 1, Executive | 91.7 ms | 86.0 ms |
| Home, the group by company, Executive | 331.8 ms | 309.3 ms |
| Variance, each job to the cap (22 pages and 2 summaries) | 233.0 ms | 220.6 ms |
| Variance, by engineer | 106.2 ms | 97.1 ms |
| Statements, 2,000 payees to the cap | 57.6 ms | 58.4 ms |

The group read is FN6's `readJobCostSummary` by company: its first statement took 92 ms, and its revenue statement 198 ms, almost all of it the row filter `app.order_finance_readable(sales_order_id)` (TC3's policy) over 6,616 `reconciliation_links` rows: a policy's cost, not one an index removes, so no index or migration. Each variance page took 2 to 3 ms a statement; the summary's two statements 26 and 51 ms.

**Decisions the brief did not settle**
- The export's audit row records the variance's view as `groupBy` (`job`, `segment`, `engineer`, named on the Activity log) and its business line as `segment`, and the statements' month as `monthEnd` (the last day, the field FN4 already records), so the Activity log names each without a new field.
- `REPORT_GRANT.incentive_statements` is empty: the statements' rule is any of `hr.incentive.read` or `hr.incentive.manage` at `all`, which the one-list-of-all grants cannot say, so the query checks it itself (a manage-only HR person is allowed; a test says so) and the library page shows the entry by the same any-of.
- `checkPerson` on all three reads: a voice session keeps `hr.incentive.read` (only the cost permissions are dropped), so without it a voice session could read the statements.
- The home's period is the financial year to date in India, as the brief proposed; the variance's default is RP1a's this month so far; the home's "See each job" opens the variance with the home's period.
- Without both grants for any company of the view the home part is absent (no tile, no message); a read that fails shows the failure sentence, as the home's other parts do.
- The library's statements entry opens `/hr/incentives`, where the Download is; the statements have no page of their own.
- The fixture is RP1b's own (`margins-data.ts`): FN6 and HR3 export no test fixture to import. The spike imports FN6's and HR3's spike seeds, for which their two spike files now export `seed`, `remove` (and FN6's `explainQuery`) and run `main()` only when run directly: a change to their test files, not their code.
- `targets.spec.ts` (R1's and RP1a's journey) asserted "no margin" on the Executive's home; RP1b changes that, so its two tests now expect the margin part and still no "profit".
- FN6's words reused where they meet: "No revenue yet", "Budget incomplete" and its engineer sentence.

**Left out, as FN6 and HR3 do not answer them:** the variance's share of budget (FN6 answers the material difference only), a month's totals of the statements (HR3 answers none, so the file has no totals line), the payee's role and the cancelled amount (not in `IncentivePayeeRowDto`).

**Checks-file change:** `apps/web/js-budget.json` gains `/reports/job-cost-variance` (256 kB, measured 243.8 plus 5 %): a new page needs its own budget, so it could not be avoided; the pull request needs the owner's `checks-ok`. No other checks file changed (`copy-lint.config.json` is not one).

**For the lead**
- The journeys and the Linux baselines on a fresh database: `home-executive` (changes), `reports-library` (the Executive's library lists the two new entries) and the new `job-cost-variance`.
- The `sync.test.ts` failure above, on the fresh database.
- The early check (Tier A) was not stopped at: the lead's task asked for the whole build ending in this report; the domain layer was committed and pushed first (`b4514fe5b` to `b091a7cb3`), so it can be read on its own.
- HP1 has not merged (`apps/web/help` is absent), so the route has no help file yet.
- This slot's database holds one fixture set of an interrupted run of mine (`MRG/mjbcjmbf/…`, companies 1 and 4, 507 orders); the suites ignore it, and the fresh database has none.

**G6 final-phase checklist row:** RP1b, after the first month of live Tally invoices on production: the Executive checks the home's margin on jobs by company and business line, and job costs against budget for one company and month, against Tally's sales and the job sheets (FN6), and HR checks one closed month's statements file against HR › Incentives.

### 04-12-2026, fixes (cloud builder in the lead's VM, Opus 5.5 at high)

One line per finding of the review of 04-12-2026:
1. The pay grant is checked at the download's guard. `alsoRequiresByInput` can now name an any-of requirement (`AnyOfRequirement` in `define-command.ts`; the guard passes when one holds and otherwise refuses as the first one does). `REPORT_ANY_GRANT.incentive_statements` (`shared.ts`) is `hr.incentive.read` or `hr.incentive.manage` at `all`. The download's guard and `readsEveryStatement()` both read it, and the agent sweep's `keys` include it. Test: `reports-margins-export.test.ts` "checks the pay grant at the guard". It checks three things: Accounts is refused before a key is claimed; a manage-only holder passes; and once both grants are gone, HR's same key and input are refused at the guard (`hr.incentive.read`). `agent-refusals.test.ts` passes, 73 of 73.
2. `csvField` (`screens/csv.ts`) lets a plain signed decimal through as a number (`-4000.00`, `-600`) and still guards `-1+1`, `-cmd`, `-4000.00+1`, a lone `-` and every other formula start. Test: the new `screens/csv.test.ts` (4 cases), and in `margins.test.ts` the variance file writes `,-4000.00,`.
3. New `apps/web/src/screens/margins.test.ts` (11 cases). Each view's columns, cells and totals line are equal in count, with figures under their own headings. Group names, the totals tiles and the statements' table (no totals line, no phone column) are covered. `varianceFilters` drops bad dates, an unknown view and a business line outside the job view. `varianceHref` leaves out `view=job`.
4. `docs/07-security.md`: RP1a's line now reads "No report but the stock valuation and RP1b's job costs against budget carries a cost, margin or rate". The RP1b line says the pay grant is checked at the download's guard too.
5. On the home, Project budgets shows a company's tiles and "See each job" only when it has jobs. Otherwise it shows "No order has been confirmed this financial year." (the margins' own sentence), with the company's name when there are several.
6. No baseline was touched. The variance's totals section keeps its heading "Every job in the period", a region by that name, and now also has `data-testid="variance-totals"`, so a picture can mask it with `page.getByTestId('variance-totals')` or the region.
7. (Re-check, low) `packages/domain/src/command/run-command.test.ts` adds four cases for the guard's any-of branch, run through a command open to agents so that only the any-of decides. It passes on the second option when the first is not held. With none held, it is refused at the guard with the first option's reason. An agent holding a people-only option's grant is refused (`people_only`) unless a later option admits it. An option held at a narrower scope (`own` or `entity` where `all` is named) does not count. `src/command`: 241 of 241. The domain typecheck and lint, and the whole-repo `pnpm lint`, passed.

Checks:
- RP1b's two domain suites and RP1a's `reports-export.test.ts`: 36 of 36.
- The domain unit tests: 3,776 passed.
- The domain's security suite: 2,338 passed and 1 failed, `inventory.test.ts` › listHubs, a 20-second timeout that also fails alone. This slot's database holds 426,659 bins from its many seeds, and RP1b touches no inventory code. The review's whole run on a fresh database passed.
- Web: typecheck passed; unit tests 1,504 passed (204 files); the folders I edited lint clean.
- `pnpm format:check` passed. The final whole-repo `pnpm lint`, through the lock, passed.
- The journeys were not run again, since no journey changed. The reviewer's suite results (its commit, taken in by a merge commit) add nothing to fix.

## Review

### 04-12-2026, review (a `slice-reviewer` subagent in the lead's cloud VM, worktree `rp1b-margins`, Postgres 54331), at `053b7a016`
No critical or high finding: nothing blocks the merge. Two medium findings and four low ones; each is a follow-up unless its fix is one line (finding 2's is).

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | Medium | `packages/domain/src/queries/reports/shared.ts` 126 (`REPORT_GRANT.incentive_statements: []`); `packages/domain/src/commands/reports/export-report.ts` 28-31 | The download's guard (`alsoRequiresByInput`) checks a report's own grant before a key is claimed or replayed; RP1a's review finding 3 was closed this way, and `reports-export.test.ts` ("once the cost grant is gone, the same key and input are refused at the guard") holds it. The statements' entry is empty, so the guard checks only `reports.export` and `reports.read`. The pay grant is checked only in the handler, which a replay never runs: `storedAnswer()` checks only the company and the DTO. | An HR Admin downloads a month's statements, then moves to General Manager (who keeps `reports.read` and `reports.export` at entity). Within 7 days, the same key and input return every payee's name and earned, released, waiting and withdrawn amounts from `idempotency_keys`, with no new audit row. The person already had that file, so nothing new leaks, but the rule RP1a set ("no one without it is answered ... not even from a stored call") no longer holds for pay. | Put the grant in the guard. (a) `incentive_statements: [{ permission: 'hr.incentive.read', minScope: 'all' }]`, and drop the manage-only path from `readsEveryStatement()`, the library's `anyOf` and the incentives page. Every seeded holder of `hr.incentive.manage` at all (the Executive and the HR Admin) also holds `hr.incentive.read` at all. (b) Or let the guard take an any-of requirement (a runner change). Then add the withdrawn-grant replay case to `reports-margins-export.test.ts`. | confirmed (read end to end: `checkedInput` → `claim` → `storedAnswer`) |
| 2 | Medium | `apps/web/src/screens/csv.ts` 7 (RP1a's `csvField`), reached by `apps/web/src/screens/margins.ts` `varianceTable()` through `reportCsv()` | The formula guard puts `'` before any field that starts with `-`. RP1b's variance is the first library file with negative amounts: a margin where cost exceeds revenue (the fixture's J2, −4,000), a variance where material came under budget, and the totals line. Each is written as `'-4000.00`. | Accounts opens the downloaded CSV in Excel to check margins against Tally. Every loss-making job's margin shows as the text `'-4000.00` and is left out of a column sum, so the sheet's total margin is wrong. | Let a plain signed number through the guard: `/^[=+\-@\t\r]/.test(value) && !/^-\d+(\.\d+)?$/.test(value)`. Add a `csv.test.ts` case for `-4000.00` and for `-1+1`, which must still be guarded. | confirmed (`csvField('-4000.00')` returns `'-4000.00`) |
| 3 | Low | `apps/web/src/screens/margins.ts` (no test file) | The pure helpers that decide the page and the file have no unit test: `varianceFilters`, `varianceHref`, `varianceTable` (16 job columns, the cells and the totals line laid out by position) and `statementsTable`. RP1a has `screens/reports.test.ts` for its own tables. The only check of a file's layout is the journey's engineer-view headings. | A later edit adds a column to `JOB_COLUMNS` but not to `jobCells` (or to the totals array). Every amount after it shifts one column in the page and the job-view download, and no test fails. | Add `apps/web/src/screens/margins.test.ts`: each view's column count equals its cells' and its totals', `varianceFilters` drops a segment outside the job view and bad dates, `varianceHref` leaves out `view=job`, and `statementsTable` has no totals line and no phone. | confirmed (read) |
| 4 | Low | `docs/07-security.md` 484, RP1a's line ("No report but the stock valuation carries a cost, margin or rate") | RP1b's job costs against budget carry costs and margins, so RP1a's sentence is no longer true. The contracts' doc comment (`library.ts`) was updated; SECURITY was not. | A reader of SECURITY takes the stock valuation for the library's only cost report and misses the variance in a cost review. | Change it to "No report but the stock valuation and RP1b's job costs against budget carries a cost, margin or rate" (one line). | confirmed (read) |
| 5 | Low | `apps/web/src/components/home/margins.tsx` 188-215 | With no order confirmed this financial year, "Margin on jobs" says so. "Project budgets" still shows three ₹0.00 tiles and "Every job has a full budget." | Early April, or a new company, the Executive's home says every job has a full budget when there is no job. | Show the project budgets' tiles only when `summary.total.jobs > 0`, and the same empty sentence otherwise. | confirmed (read) |
| 6 | Low | `apps/web/e2e/margins.spec.ts` 169-172 | The new picture `job-cost-variance` is the filter form only. The variance's grid and totals, and the home's margin tables with rows, have no picture at any width. `home-executive` pictures the snapshot company, whose margins are the seed's. | A layout fault in the variance's totals tiles or the home's margin cards on a phone (§5) is not caught by any baseline. | When the Linux baselines are made, picture the variance's totals section (amounts masked, as `home-executive` masks its numbers), or record that the grid is left out because the rows grow during the run. | confirmed (read) |

**Checked and sound**
- **Isolation and grants.** No table, policy, definer or migration. Every figure comes from FN6's `listJobCosts`, `readJobCostSummary` and `getJobCost`, or from HR3's `listIncentiveMonths` and `listIncentiveMonth`, called under the viewer's own principal. RP1b has no SQL of its own (`git diff` greps: no `job_cost_entries`, `job_budgets`, `item_costs`, `tally_vouchers`, `reconciliation_links` or `incentive_accruals`).
- **The variance's gate.** `requireReport()` checks `reports.read`, then `finance.cost.read` and `finance.read` at entity and the company, then `checkPerson`. FN6's `requireJobCostReader` checks again, and the export's guard carries both cost grants. The home group needs both grants at `all`, from the "All companies" principal's intersection of grants. Every company read uses `signedInIn(entityId)`, and `anyHolds` returns null, so the part is absent with no tile or message without both grants.
- **The statements' any-of rule.** `readsEveryStatement()` checks `hr.incentive.read` or `hr.incentive.manage` at `all` in the query, with `checkPermission` refusing otherwise. The library's `anyOf`, the incentives page's `seesAll` and SECURITY's line all say the same; a manage-only principal is tested.
- **Agents, workers and voice sessions.** `checkPerson` is in all three reads; the statements need it, since a voice session keeps `hr.incentive.read`, and `margins.test.ts` refuses a voice session on them. `agent:chief` with `reports.read`, every agent and `system:workers` are refused on every entry point, and the export is `peopleOnly` (`stage: 'guard'` for the chief). No agent, voice or AG3 code calls an RP1b read (grep). `app.platform_only_permissions()` and the grants are untouched.
- **The audit row.** `toEqual` on `after_json` holds exactly the report, dates or `monthEnd`, `groupBy` (the view), `segment` and `rowCount`, and a scan finds no amount, tag, order prefix, name or phone. No outbox event or notification is written during the files. The log-line test finds only timing lines with no figure.
- **The cap.** Over the cap, `report_too_large` is raised and no `report_export` row is written. Through `executeCommand` the refusal is recorded as every refused command's is (outcome `failed`, the input's filters only, no figure), as in RP1a.
- **No new money arithmetic.** The variance's rows `toEqual` FN6's pages and each row `getJobCost`'s rollup. Its totals equal `readJobCostSummary`'s total, or the chosen line's group, and count all 501 jobs past the cap. The engineer view's groups and total equal FN6's, and their jobs add up to more than the total. The page and file only format. The one sum on the home (`jobs`) is a count used to choose the empty sentence.
- **No phone.** There is no `phone` key or digits in the statements' DTO or the export's answer. HR3's `IncentivePayeeRowDto` has none.
- **FN6's and HR3's spike files.** The changes touch tests only: `export` of `seed`, `remove`, `explainQuery`, and `main()` only when run directly. No query body of theirs changed.
- **The web layer.** Reads go through `executeQuery()` with names (`homeMargins`, `homeMarginsGroup`, `readReport`) and the download through `executeCommand()`. The new page has `screenAccess(navRequires('reports'))`, `notFound()` without the grants or for a company not held, and the static route wins over `[report]` (`isPeriodReport` refuses the new keys there). Client files import only types from `@shakti/contracts` and pure `screens/*` modules. Nothing reads a secret at import.
- **Copy.** Every string is in `en.json` ("Margin on jobs", never profit). `openJobCosts` is in the copy lint's button keys; `targets.spec.ts` now asserts no "profit".
- **The budget entry.** `js-budget.json` (`/reports/job-cost-variance`, 256 kB against 243.8 measured) is a checks change and needs the owner's `checks-ok`.

**Tests run here** (this slot's database, 54331, through the lock)
- The four RP1b-related domain files (`margins.test.ts`, `reports-margins-export.test.ts`, `reader-parity.test.ts`, `reports-export.test.ts`): 4 files, 43 passed.
- `pnpm test:security`, run whole: db 94 files, 2,983 passed; domain 155 files, 2,338 passed; web 54 of 54 files, 604 passed and 2 skipped. `tests/sync.test.ts` passed here, so the builder's failure on its slot did not recur.

**Not checked here**
- **The journeys.** This session cannot sign in, so none of them ran. I read `margins.spec.ts`, which has 6 tests: the home against FN6's totals; the variance, the engineer view, its download and the Activity log; the statements' download by HR, found by the Executive; Accounts' library; and the General Manager and Sales Team Lead, twice. I also read `targets.spec.ts`'s two Executive tests. The lead runs them on a fresh database.
- **The layout (check 7).** No Linux baseline is committed. `home-executive` changes and `job-cost-variance` is new, so both pictures need looking at once they are made, at desktop light, desktop dark and phone width.
- **The build, the budget, lint, typecheck and format.** None was run again here; the builder's report lists them green. The `EXPLAIN` timings are the builder's (`margins-explain.ts`), and I did not run that spike.
- **Merging with `main`.** `main` has moved (F3 #374, DP1 #375). Merging it into this branch gives conflicts in `en.json`, `js-budget.json`, `contract-values.ts` and its test, `docs/07-security.md`, `packages/domain/src/index.ts`, `reader-parity.test.ts` and `copy-lint.config.json`, so the lead takes `main` in at integration. HP1's help for `/reports/job-cost-variance` follows if HP1 merges first.

### 04-12-2026, re-check of the fixes (a `slice-reviewer` subagent in the lead's cloud VM, worktree `rp1b-margins`, Postgres 54331 fresh), at `123a00291`
I read `git diff 313a61e66..123a00291`: `a198ab6cf`, `a16e82c1e` and `db4bef2aa`, and the fix report. All six findings are fixed or settled. No critical, high or medium finding is new; one low one is.

| # | Finding | Status | Evidence |
|---|---|---|---|
| 1 | The pay grant was not in the download's guard | Fixed | See "The runner change" below. |
| 2 | A negative amount was written as text in the CSV file | Fixed | `csvField` lets `^-\d+(\.\d+)?$` through. JavaScript's `$` matches only at the end of the string, so `-1\n` and `-1\r` are still guarded. I probed the new rule: `-1+1`, `-cmd`, `=1`, `+1`, `@x`, a tab, a CR, `-1e5` and `-.5` all get the `'`; `-4000.00` and `-0` stay numbers. `csv.test.ts` covers all of these except the CR, whose rule is unchanged. `margins.test.ts` checks the file holds `,-4000.00,` and no `'-4000.00`. |
| 3 | `screens/margins.ts` had no tests | Fixed | `apps/web/src/screens/margins.test.ts`, 11 cases. Each view's columns, cells and totals line are equal in count, and each figure sits under its own heading. `statementsTable` has no totals line and no phone column. `varianceFilters` and `varianceHref` are covered. |
| 4 | SECURITY's RP1a line | Fixed | `docs/07-security.md` 484 now names the variance. The RP1b line says the pay grant is checked at the guard too. |
| 5 | Project budgets showed ₹0.00 tiles with no jobs | Fixed | `margins.tsx`: with no job, a company shows the margins' empty sentence (and its name when there are several), with no tiles and no "See each job". |
| 6 | No picture of the variance's grid and totals | Settled, open for the baselines | No baseline changed. The totals section now has `data-testid="variance-totals"` (and its region name), so the lead can picture it with the figures masked. Whether to do so is the lead's call at integration. |

**The runner change** (`define-command.ts`, `run-command.ts` `checkAnyRequirement`)
- **The only user.** `grep` finds `alsoRequiresByInput` only on `reports.report.export`, and `AnyOfRequirement` is returned only for `incentive_statements`.
- **Existing guards are unchanged.** An entry without `anyOf` goes to the same `checkRequirement`: permission, scope, then `checkPerson` when the requirement is `peopleOnly`. `alsoRequires`, the permission by input, the command's own `peopleOnly`, the agent check and their order are untouched. The company check (`requireEntity`, `storedAnswer`) is untouched too. A refusal is still tagged `guard` by the same `try`/`catch`, so it carries the same reason, stage and refusal row.
- **Replays meet the same guard.** `checkedInput()` still runs before `claim()`. The Redis front (`fronted()` in `execute.ts`) calls the same `checkedInput()`, so a replay from the table or the front passes the any-of first.
- **The any-of semantics.** It passes when one option holds at its own scope. Otherwise it throws the first option's refusal (`hr.incentive.read`); the tuple type rules out an empty list.
- **Tested end to end.** In `reports-margins-export.test.ts`:
  - Accounts holds `hr.incentive.read` at `own` only. It is refused at the guard with `hr.incentive.read`, and no key is stored.
  - A manage-only HR Admin passes.
  - HR's own key and input are refused once both grants are withdrawn.
- **The query agrees with the guard.** `readsEveryStatement()` now reads the same `REPORT_ANY_GRANT`.
- **The agent refusal sweep.** `reports.report.export` was already in the sweep through `finance.cost.read` in its `keys`; `keys` now also lists both pay grants. Every agent is refused by `peopleOnly` before the any-of is reached. The sweep's export input is the stock valuation's; RP1b's own suite sends the statements' input as every agent and as `agent:chief` with `reports.read` and `reports.export`, and gets `forbidden` at the guard.

**New finding**

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 7 | Low | `packages/domain/src/command/run-command.test.ts` | The runner's new any-of branch has no unit test of its own; it is proven only through `reports.report.export`. In particular, an option that holds the permission but is `peopleOnly` (an agent must then fall through to the next option or be refused) is never exercised. | A later edit to `checkAnyRequirement` (returning on the first permission check, before `checkPerson`) lets an agent through an any-of `peopleOnly` option of a future command. No test fails, since the only user today is people-only as a whole. | Add a `run-command.test.ts` case for each path: an any-of passing on its second option; refused with the first option's reason; an agent refused by a `peopleOnly` option, and passing when a later option allows it. | confirmed (read) |

**Tests run here** (fresh database, 54331, each through the lock)
- The runner's unit tests (`packages/domain/src/command`): 16 files, 237 passed.
- On the security config: `agent-refusals.test.ts`, RP1a's `reports-export.test.ts`, RP1b's `reports-margins-export.test.ts` and `margins.test.ts`, `idempotency.test.ts`, `idempotency-front.test.ts`, `lead-guard.test.ts` and `reports.test.ts`: 8 files, 168 passed.
- Web: `csv.test.ts`, `margins.test.ts`, `reports.test.ts` and `contract-values.test.ts`: 4 files, 31 passed.
- Not re-run here: the whole security suite, typecheck, lint, build and the journeys. The fix report lists the first three green; the journeys still need a sign-in, and the lead runs them.

## Integration

### Integration prep (ahead), 04-12-2026, prep lane (cloud VM, an agent of the lead session, worktree `/home/user/shakti-wt/rp1b-margins`, branch `prep/rp1b-margins`, Postgres 54370, app 3070; `integrate.sh` on 54340): blocked on js-budget
Ahead-prep on AG2's prep head (the chain HP1 → J11 → #378 → AG2 → RP1b), from the slice's reviewed and fixed head `283e90808` (saved in `../rp1b-margins-premerge.sha`), following slice-integration §5. The journeys and the Linux baselines were not run: the prep stops at the budget, as the lane's note says.
- **Merged commits:**
  - `main` `a00bdfd26` (F3 #374, DP1 #375): merge commit `4f2e24e06`;
  - `origin/feat/ag2-orchestrator` `a4440e4ca` (AG2 #380, ahead-prepped on J11 #379, on HP1 #376, with #378): merge commit `901a58f2f`.
- **Install:** `pnpm install --offline --frozen-lockfile` after each merge: done, the lockfile unchanged.
- **Migrations:** RP1b has none. `renumber-migrations.mjs origin/main 283e90808` and `renumber-migrations.mjs origin/feat/ag2-orchestrator 283e90808` each printed "no branch-only migrations"; `packages/db/migrations` is identical to AG2's head (last `0383_ag2_orchestrator_rls`). `pnpm db:generate`: "No schema changes, nothing to migrate" after each merge; `pnpm db:docs` ran after each.
- **How the conflicts were settled:** only `apps/web/messages/en.json` and `tools/copy-lint/copy-lint.config.json`, in both merges.
  - `merge-json.py` on `en.json`: "conflicting values (main kept): []" both times.
  - `merge-copylint.py` for `main`; for AG2 its one hunk's closing marker read `>>>>>>> origin/feat/ag2-orchestrator`, which the helper's pattern does not match, so the marker line was renamed to `origin/main` and the same helper run (the tool is unchanged). RP1b's `openJobCosts` stays, with HP1's, J11's and AG2's keys after it; no key twice.
- **Redefinitions:** none. RP1b has no migration, so it redefines no function, check constraint or foreign key, and does not touch `app.platform_only_permissions()`.
- **Keys used twice, no conflict marker:** none.
  - The files both sides changed, each merged without a marker and read: `js-budget.json`, `contract-values.ts` and its test, `packages/domain/src/index.ts`, `reader-parity.test.ts`, `phase6.md` and `07-security.md`.
  - No key twice in `en.json`, `js-budget.json`, the copy-lint config or its button keys, `REPORT_KEYS` (11), the library's entries (11 keys, 11 links) or `nav.ts` (70 ids, 70 links).
  - RP1b adds no menu item: `/reports/job-cost-variance` shows the help of its longest menu match, `reports`.
- **Help (the one addition beyond the merge):** HP1's registry test fails on a help file the registry does not name, so the variance has no file of its own; `apps/web/help/reports.md` names the two new entries, the variance's views and its revenue, margin and engineer notes, from the screen's copy (`f4affcf1a`). `pnpm copy-lint`: "catalogues, templates and help files are clean"; `src/help`: 2 files, 12 passed; Prettier clean. `home.md` (the Executive's "Margin on jobs" and "Project budgets") and `hr-incentives.md` (the statements' Download) are not changed here: a line for each is the lead's call.
- **Typecheck right after the merges** (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total`.
- **Part 1** (`install lint format copylint generated typecheck`), on `f4affcf1a`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`. Every step rc=0, `urls_not_on_54340=0`; typecheck `12 successful`, 0 cached. No Prettier finding.
- **Part 2** (`unit`): `=== INTEGRATION PARTIAL (unit)`, `Tasks: 12 successful, 12 total`, 0 cached:
  - contracts 355 (29 files); db 207 (16); domain 3964 (158); web 1540 passed, 1 skipped (211);
  - ui 107 (11); tokens 146 (3); copy-lint 20 (1); voice 51 (5); voice-agent 36 (6); tally-connector 68 passed, 1 skipped (11); field 91 (19 suites).
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`:
  - db 3079 passed (98 files); domain 2433 passed (161 files); web 634 passed, 2 skipped (59 files). Neither known flake (`fail-closed.test.ts`'s pin codes, web `sync.test.ts`) failed.
  - `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`): `=== INTEGRATION FAILED`, only because of jsbudget:
  - audit rc=0 (5 moderate, already reviewed and ignored); build rc=0 (`2 successful`, 0 cached); gitleaks rc=0 (150 commits scanned, no leaks found);
  - jsbudget rc=1, 121 pages, two over:
    ```
    - /hr/incentives loads 243.5 kB of JavaScript (gzip), over its budget of 243 kB
    - /duplicates loads 203.0 kB of JavaScript (gzip), over its budget of 203 kB
    ```
    | Page | Chunks | Raw kB | Gzip kB | Budget (AG2's head) | Earlier measure |
    |---|---|---|---|---|---|
    | `/hr/incentives` | 20 | 776.6 | 243.5 | 243 | 233.8 on RP1b's own head, before HP1 |
    | `/duplicates` | 17 | 656.7 | 203.0 | 203 | 203.0 on AG2's prep, passing |
    | `/reports/job-cost-variance` | 21 | 816.9 | 254.2 | 256 | 243.8 on RP1b's own head |
    | `/reports/[report]` | 21 | 809.0 | 252.2 | 254 | |
    | `/home` | 17 | 636.4 | 195.5 | 196 | 186.1 on RP1b's own head |
    | `/reports` | 16 | 635.4 | 194.9 | 195 | 185.6 on RP1b's own head |

    `/hr/incentives` carries RP1b's statements Download, and every staff page grew by about 9.5 kB with HP1's help panel since RP1b's own measures. `/duplicates` is a page RP1b does not touch, a few bytes over the same rounding of 203.0. Within 0.3 kB of their budgets but passing: `/admin/integrations` 251.9 of 252, `/admin/users` 246.0 of 246, `/catalogue/kits` 241.8 of 242, `/projects/cmc` 218.9 of 219, `/inbox` 206.8 of 207, `/reports` 194.9 of 195, and five others at 0.2 kB under.
- **Blocked:** `js-budget.json` is not raised here (the lead raises it). The journeys and the Linux baselines (`fresh-db.sh shakti-pg-rp1b-margins 54370`, then `e2e:snap` per project) were not started.
- **Commits:** `4f2e24e06` and `901a58f2f` (the two merges), `f4affcf1a` (the reports help), all pushed to `prep/rp1b-margins`.
- **Final tree** before this entry (`f4affcf1a`): `6eac15e0c8ff03142df6e28d6b3b20724132584b`.

### Integration prep (ahead) continued, 04-12-2026, the budgets raised (same lane and worktree, Postgres 54370, app 3070; `integrate.sh` on 54340): ahead-prepped
The lead raised the two budgets and asked for one help line each on Home and Incentives; nothing was merged again. The merges stand as above: `main` `a00bdfd26` by `4f2e24e06`, then AG2's prep head `a4440e4ca` (HP1 → J11 → #378 → AG2) by `901a58f2f`. No redefinitions (RP1b has no migration) and no key used twice.
- **Budgets** (`95f322f58`, the lead's raise): `/hr/incentives` 243 to 244 kB ("…for the incentive statements' Download (RP1b), taken in after AG2's budgets with HP1's help panel: measured 243.5 kB."), `/duplicates` 203 to 204 kB ("…taken in after AG2's budgets with RP1b's shared code: measured 203.0 kB, at its budget."). Prettier on the file.
- **Help** (`13edbfe9d`): `home.md` names the Executive's margin on jobs this financial year and the project budgets, for a role that can see job costs; `hr-incentives.md` names the month's statements' download, for someone who sees everyone's statements and may download reports, kept in the activity log. `pnpm copy-lint` clean; the help, help screen and guide print tests: 4 files, 19 passed.
- **Part 1 again** (`lint format copylint`): `=== INTEGRATION PARTIAL (lint format copylint)`, each rc=0.
- **Part 4 again** (`audit build jsbudget gitleaks`): `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, each rc=0. Build `2 successful`, 0 cached; js-budget 121 pages within, `/reports/job-cost-variance` 254.2 of 256, `/hr/incentives` 243.5 of 244, `/duplicates` 203.0 of 204, `/home` 195.5 of 196; gitleaks 153 commits, no leaks.
- **Parts 2 and 3** stand from the first entry (unit and security on `f4affcf1a`); since then only `js-budget.json`, two help files and pictures changed.
- **Journeys and Linux baselines**, each project on a fresh database (`fresh-db.sh shakti-pg-rp1b-margins 54370`), `heavy.sh pnpm --filter web e2e:snap -- --project=<project>`, update with `--update-snapshots=changed`, then a fresh database and the same run without updating:

  | Project | Update run | Verify run | Pictures written |
  |---|---|---|---|
  | desktop-light | 382 passed, 1 flaky, 2 skipped | 383 passed, 2 skipped, nothing changed | 3 |
  | desktop-dark | 364 passed, 21 skipped | 364 passed, 21 skipped, nothing changed | 3 |
  | phone | 365 passed, 20 skipped | 365 passed, 20 skipped, nothing changed | 3 |

  - The flaky case is `click-to-dial.spec.ts:140` (desktop-light, the update run): "Recent activity" showed one "Outcome: Not reachable" where it waits for two; it passed on its retry and in the verify run. RP1b does not touch the calling screen.
  - **Pictures, each opened and compared with its old one:**
    - `targets.spec.ts/home-executive` (three projects): the Executive home gains RP1b's "Margin on jobs this financial year" (its sentence, "Orders confirmed from … to …" with both dates masked, and "No order has been confirmed this financial year.") and "Project budgets this financial year" with the same empty sentence, between "Agents this month" and "Where to go". Nothing else moved; the menu's mask is unchanged (no menu item added).
    - `reports.spec.ts/reports-library` (three projects): two new cards after "Payments due by age", "Job costs against budget" and "Incentive statements", each with its line; the page is longer by one row of cards.
    - `margins.spec.ts/job-cost-variance` (three projects, new): **wholly masked**, one magenta block (992 × 188 on desktop, 368 × 384 on phone). The spec masks `page.getByLabel('From')` and `page.getByLabel('To')` inside the picture of the form named "Choose the company, dates and what to show"; `getByLabel` matches a substring by default, so `'To'` matches the form's own name ("what **to** show") and masks the whole element. The picture is stable but shows nothing. Not caused by the merge, so not changed here: the fix is `{ exact: true }` on both masks in `apps/web/e2e/margins.spec.ts` and remaking the three pictures. The totals (`data-testid="variance-totals"`) are not pictured.
- **Commits since the first entry:** `95f322f58` (budgets), `13edbfe9d` (help), `b1000d031` and `d13bcce95` (desktop-light and desktop-dark pictures), `1c439870c` ("test(e2e): rp1b-margins's Linux baselines", the phone pictures), all pushed to `prep/rp1b-margins`.
- **Final tree** before this entry (`1c439870c`): `c3592c9ea60d5d52feebd4bf9565bbdb11560010`.
- **For the owner:** `js-budget.json` is a checks file, so RP1b's pull request merges only after the owner's `checks-ok` label.

**The variance picture** (04-12-2026, same lane and worktree, Postgres 54370). `apps/web/e2e/margins.spec.ts`'s two date masks are now `getByLabel('From', { exact: true })` and `getByLabel('To', { exact: true })` (`55406ce59`); no other locator of RP1b's journeys has the trap: the other substring locators are assertions, which strict mode or a count of 0 checks, and `targets.spec.ts`'s RP1b lines add no mask. Only `margins.spec.ts` was run, with its setup project, one project at a time on a fresh database, `--update-snapshots=changed`, then a fresh database and the same without updating: desktop-light 25 passed and 25 passed, desktop-dark 25 and 25, phone 25 and 25; each update wrote only its `job-cost-variance.png`, and each verify run changed nothing. Each picture, opened, shows the form (Company "Shakti Supreme", Show "Totals by engineer", the Show report button) with only the From and To fields masked; on phone the fields stack. Commit `63e208a9a` ("test(e2e): rp1b-margins's Linux baselines (the variance form unmasked)"). **Final tree** before this paragraph: `0f5be116abc67712be67b9c317f189ecb8c23934`.
