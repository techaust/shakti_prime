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

## Review
