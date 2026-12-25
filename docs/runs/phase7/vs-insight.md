# Reports and Targets (vs-insight)

| | |
|---|---|
| Branch | `feat/vs-insight` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): new reads under the caller's rights, no new write (confirmed) |
| Usage | the fix round on seat 20 (lane 1016), Opus 5.6 at high, 24 and 25-12-2026; the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 14, Opus 5.6 at high, 23-12-2026; the early check built on seat 12 (lane 742), Opus 5.6 at high |
| State | the fix round after the review is done: F1 to F12 and the lead's points built but for the sources' links (blocked, first in the report), `main` in with pull request 490, the suites and the journeys run (seat 20, lane 1016) |
| Next step | the reviewer looks at the points again, not at the figures; then the lead's prep: the pictures listed in the report, in the Linux image |

## Brief
The owner approved the design on 23-12-2026. This slice brings Reports and Targets to it. Read [visual-build.md](visual-build.md) first: its rules of the language, its 10/10 checklist and what a visual slice may change bind every point here and are not repeated. [visual-borders.md](visual-borders.md) says who owns which file, who builds what is needed twice, and the order; where it differs from this page, it holds. Then the drawing's `pages/insight.js` and `pages/insight.css` with the report of the lane `insight`, and the audit's `home` in `docs/14-reviews/2026-12-ux-audit/`; the codes in brackets are its findings (`home` F). A choice marked "(confirmed)" was the drafter's; the lead confirmed it on 23-12-2026 in [visual-borders §2](visual-borders.md#2-the-marked-choices), the rows `insight`, which hold for both files.

**It is the first of two slices.** The brief was more than a day of building, and its halves share no file, so it was cut in two (confirmed). This one, `feat/vs-insight`, holds the figures, points 1 to 9. The helpers (the Agent Inbox, Ask, Talk to Shakti, Files and the Playbook), points 10 to 21, are [vs-assistants](vs-assistants.md) on `feat/vs-assistants`. They may be built at the same time, by two seats.

**Needs:** `vs-kit` and `vs-shell` on `main`, then fu-page-weight (it lowers the limits of every page here and moves shared values into `screens/contract-values-by-area/`); fu-sales-assistants (it changes the quotes report, `report-screen.tsx` and `reports/library.ts`), fu-finance-speed (the job cost reads), fu-stock-truth (the stock reads).

**What stays as it is:** who may see, decide or download what; what each figure means; every command, its grants and its audit row. Where the drawing would need one of these changed, the point says what to do instead.

1. **One library of reports, at `/reports`** (F14, F15, F16). A person opens Reports and finds every report they may read in five groups: Sales, Stock, Projects, Money, People. Each is a row with its name, what it answers, and the kind of dates it takes (over a period, as of now, on a day, by month). Parts: the page header, sections with a heading, rows open as a whole. A search box shows only above eight reports, and filters the list in the page.
   - **The second library closes.** The five stock reports move to `/reports/<report>`. `/inventory/reports` and `/inventory/reports/<report>` send a person on to the new address with their choices kept, so no saved link or Home tile breaks.
   - **The Store Manager keeps the stock reports** (confirmed: for the stock reports only, and nothing is taken away). They read them today through the Inventory overview, hold no `reports.read`, and the drawing leaves them out. So the library opens for whoever may read at least one report in it, and each report still asks for its own grant (`inventory.stock.read` for the company, for the five). This is one line in the `reports` entry of `nav.ts` (`anyOf` in place of `requires`); the download stays with `reports.export`, which they do not hold, so it is not offered to them.
   - **Two reports that read alike become one** (F15): "Leads by source, campaign and caller" and "Results by source and campaign" are the tabs of "Where leads and orders come from" (point 3). `/reports/ad_roi` sends a person on. Both queries and both export commands stay.
   - **Reports that live elsewhere are links:** Stock value (`/inventory/valuation`), Payments due by age (`/finance/ageing`) and Incentive statements (`/hr/incentives`). Their pages belong to vs-stock and vs-money. Whether they also stand in the menu is vs-shell's; the HR Admin's library holds one report, so their menu should open it directly (tell vs-shell).
   - **Nothing to read:** "Reports are for managers. Your own figures are on Home.", with a link to Home.

2. **One way to ask a report for its dates** (F10, F17, F25, F29). Every period report has one row of choices that apply at once: company, This month, Last month, Last 3 months, Choose dates, and business line where the report takes one. *Show report* goes. The choices live in the address, so Back and a sent link keep them. Download file is in the page header, always in the same place, with the way back to Reports above the title.
   - **A mistake in the dates** is told beside the date, the cursor goes to it, and it gives the earliest start allowed ("A report covers one year at most. Choose a start date from 23 December 2025."). The limit is the server's `REPORT_PERIOD_DAYS_MAX`, not a second copy.
   - **A report that cannot be read** keeps its header and choices, says so, and offers Try again.
   - **On a phone** the choices are one line that opens a sheet, so the first figure is on the first screen.

3. **Where leads and orders come from** (`funnel` and `ad_roi`; F19, F28). One sentence that answers the question, made in code from the figures by a tested function, never by a model. Then four figures, each with last month beside it (point 4): Leads, Orders, Value of orders, Orders from 100 leads. Then a bar chart of how far the leads went (leads, qualified, quoted, ordered), and the table with its total. Tabs: Source, Campaign, Caller, Business line.
   - **"Orders" has one meaning on the page** (confirmed: orders, as `ad_roi` counts them). The funnel's *won* counts leads and `ad_roi` counts orders. Use the orders of `ad_roi` for the figures and the value, and show the funnel's count only as "Leads that ordered". Where a tab has no order value (Caller, Business line), the column is absent, not zero.
   - **A row opens its leads only if the Leads list can filter by it.** On 23-12-2026 it cannot (`ListLeadsInput` has a sort and no source). The row is then plain text, and the filter is asked of vs-leads. No link opens a list that is not what the row counts.
   - *Orders from 100 leads* is a new figure, worked out in the page from two it already has, and says "No leads yet" when there were none.

4. **Last month beside this month** (new). Today no query gives it. Run the report's **totals** a second time for the matching days and send both in one answer. The rule is one pure tested function beside `reportPeriod()`:

   | Chosen | Set beside it |
   |---|---|
   | This month, to today | last month, to the same day of the month (its last day when it is shorter) |
   | Last month | the month before it |
   | Last 3 months | the 3 months before them |
   | Chosen dates | the same number of days just before |

   - **It applies to** where leads and orders come from, quotes to orders, time to deliver, and days for each project step. **It does not apply to** the reports that say how things stand now (stock on hand, orders waiting, stock that has not moved, purchase orders, payments due, subsidy applications, customer loans): the product keeps no picture of an earlier day, and none is made up. Their figures carry an action or a share of the whole instead.
   - The comparison is under the viewer's own rights. It names the days compared, says in words whether it is more or fewer, and gives no colour a meaning alone. When the earlier days hold nothing it says so, and gives no percentage.
   - **An export does not change:** the file holds the period asked for.

5. **Quotes to orders, time to deliver orders, customer loans, subsidy applications** take the same page: a sentence, at most four figures, one chart where it helps, the table (F19: "usual days" and "9 in 10 orders took up to", never "median"). An order or quote opened from a figure opens a list only where that list has the filter.

6. **Days for each project step** (`project_cycle`; `home` F18). The steps stand in the order of the work, once each, for one kind of project at a time: a choice of kind is new. Each step has its usual days, the days of the slowest one in ten (new), and how many wait there now, which opens Projects with that business line and step (`/projects` takes `segment` and `step` already). A bar and line chart, then the same as a table.
   - **The kind is the project's flow**, not the step's name, because two flows share step names. Read how fu-projects-truth leaves PM Surya Ghar projects, which have stages in place of steps: they keep the subsidy part of this report, and no steps are shown for them.

7. **Job costs against budget** (F21, F28). Those over budget come first. Tabs: Over budget, All jobs, By business line, By engineer. A sentence ("4 of 52 jobs used more material than their budget."), bars of material used for each ₹100 of budget, over budget first, as the borders' §5 has it (the drawing's dot plot is not built), and a table of six columns: Budget, Material used, Over by, Other costs, Invoiced, Margin. On a phone each job is one row that opens to its figures. The other columns stay in the download, and a job's own page has every line.
   - **Who sees it does not change:** `finance.cost.read`, people only, whitelisted fields. No figure, count or sentence of this page reaches a person without it, the library's row included.
   - **A job with no full budget** is never over or under: it is counted in a note, and listed under All jobs.
   - **When the read stops at its row limit** the sentence and the tab's count say "of the first <n> jobs", never as if they were all.

8. **The five stock reports** (stock on hand, orders waiting for stock, stock that has not moved, stock movements, purchase orders and receipts) take the same header, choices and table, with their phone form. No figure is added. `components/inventory/reports-*` and `screens/inventory-reports.ts` move with them and change no meaning.

9. **Targets** (F12, F23, F25). A grid of people down and measures across, for one company and one length of time (Each day, Each week, Each month; This month or Next month). Each cell holds the target, what was done, and a bar with a mark for where a person should be today; one who is behind is told so in words. The boxes are typed in place, and one bar at the foot says "Save 3 changes". "Changed lately" stands below. On a phone it is one person at a time, their measures as a list.
   - **Saving** sends one `sales.target.set` for each changed box, with a key each. The command, its grants and its history stay. A box that is refused stays as typed with its reason; the others are saved, and the bar says how many are left. An emptied box asks first, then sends 0, which is how a target is removed today.
   - **Copy last month (new)** asks "Copy November's targets?", then only fills the boxes: nothing is saved until Save. A target holds until a newer one replaces it, so the question says that targets already carry over, and that this brings back what stood at the start of last month.
   - **Where a person should be today** is the share of the working days gone, by the company's own holidays if a query already gives them, or the share of the calendar days if none does (confirmed). Name the rule on the page: the sentence says which of the two it is.
   - `teamProgress` and `myProgress` feed Home and a tool of Ask: do not change what they return. A lead sees their team only, as today (`app.target_actuals()` refuses the rest).

**Reads this slice is missing.** Costs are from RP1a's and RP1b's runs at 50,000 leads and 3,000 projects; measure each again with `reports-explain.ts` and `job-costs-explain.ts`.

| Read | How | Cost expected |
|---|---|---|
| Totals of the days compared (point 4) | the totals statement a second time, in the same transaction | one statement: about 8 ms for a month, 60 to 110 ms for a year |
| Leads by business line (point 3) | one more grouping of the funnel's statement | as by source, 80 to 103 ms for a year |
| Days of the slowest one in ten, by flow (point 6) | `percentile_cont(0.9)` and a flow filter in the statement that exists | about 68 ms today; one more sort inside each group |
| Over budget first, and the counts (point 7) | sorted and counted in code over the rows the report already reads, by the rule of what is over budget that vs-money builds | no statement; the read is 233 ms to its limit |
| Targets of last month and progress for the grid (point 9) | the reads that exist, for another date, for all the people in one call | about 16 ms for 25 callers over a month |

No table, no migration and no new write are expected. An index is added only when `EXPLAIN (ANALYZE)` shows the need. A report that passes 300 ms at p95 with its comparison loads the comparison after the figures, in its own part of the page.

**Early check (Tier B):** the domain and contract half before any screen, then `report: vs-insight early check` and stop. The tests to commit first:
- the days compared, on the last day of a long month, in March, across a year's end, and for one day, all in Indian time;
- last month's totals equal the same report asked for last month, for an Executive, a team lead (their team only) and Accounts;
- leads by business line add up to the total; the steps in order, once each, with two flows that share a step's name;
- the library for all eleven roles: each sees exactly the reports they could read before, and the Store Manager the five of stock;
- job costs: over budget first, a job without a full budget in neither count, and refusal without `finance.cost.read`;
- each old address leads to its new one.

**Journeys and pictures:** `reports.spec.ts` (choose Last month and see the comparison; a wrong date takes the cursor; a failed report tries again; an old address), `margins.spec.ts` (over budget first), `inventory-home.spec.ts` (its stock report steps only, as a Store Manager too), `phase6-reports.spec.ts` (the moved names), `targets.spec.ts` (its Targets steps: two changes in one save, one refused, Copy last month saves nothing alone). Pictures in the three projects: `reports-library`, `reports-funnel`, `reports-subsidy`, `job-cost-variance`, `inventory-reports` (removed), `inventory-report-stock-on-hand`, `targets`; new: days for each project step, a wrong date, a failed report. The `home-*` pictures are vs-home's.

**Files owned:** `apps/web/src/app/(bos)/reports`, `(bos)/inventory/reports`, `(bos)/targets`; `components/reports`, `components/targets`, `components/inventory/reports-{download,grid,words}`; `screens/reports.ts`, `screens/inventory-reports.ts`; `actions/{reports,inventory-reports,targets}.ts`; `packages/domain/src/queries/reports`, `packages/domain/src/queries/sales/targets.ts`; `packages/contracts/src/reports`; their tests, the two `EXPLAIN` spikes and the journeys above; their keys in `en.json`; the `reports` entry of `nav.ts` (one line, point 1); the help pages `reports.md` and `targets.md`; the Targets step of the acceptance scripts `sales-team-lead.md` and `general-manager.md`.

**Do not touch:** Home and its blocks, `home/progress.tsx` too (vs-home); `/inventory/valuation`, `/inventory` and the stock pages (vs-stock); `/finance/ageing`, `/finance/job-costs`, `/hr/incentives` and `queries/reports/{stock-valuation,incentive-statements}.ts` (vs-money, vs-stock); the Leads, Quotes, Orders and Projects lists; `queries/finance`; the inventory queries behind the stock reports; the export commands; `js-budget.json`.

**Review checklist:** every figure equals its list and its download under the same viewer; no cost, margin or rate, nor a count or sentence made from one, reaches a person without `finance.cost.read`; the comparison names its days and never compares a part of a month with a whole one; no role gains or loses a report; no old address is dead; a chart says the same as the table behind it; a target is saved once, by its own command, with its own history.

**The kit and the shell**
- **A part the kit lacks is reported, never built here.** What this slice asks for was answered in the borders (§5; confirmed): the choice of period with a sorting sign on a heading, the bar against a goal and a question with one field of the caller's come from `vs-kit`; the bar at the foot that says how many changes wait comes from `vs-shell` (border 30); the dot plot of point 7 is not built.
- **Weight:** the limits fu-page-weight sets stand. The charts, the questions, More and the tabs that are not open load when used. A page that passes its limit is reported with its measure, and no limit is raised here.
- **Reasons for the tier:** B, because it adds reads under the caller's rights, and no read across companies, no table and no new write.
- **After `vs-kit` and `vs-shell` merge,** check the names of their parts and props before the first screen, and list in the early check each part this brief counts on that is not there.
- **Skills:** `vercel-react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines`, `writing-guidelines`.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-insight <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-insight blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

**Built beside you:** after `vs-kit`, `vs-shell` and `vs-home`, the areas are built side by side and merge one after another. What each owns next to this one:
- `vs-leads`: the Leads list (point 3 asks it for a filter by source);
- `vs-sales`: quotes and orders;
- `vs-stock`: the Inventory overview with its link to the stock reports, and Stock value; it leaves `/inventory/reports` to this slice;
- `vs-projects`: the Projects list that point 6 opens;
- `vs-money`: Payments due by age, Job costs with the rule of what is over budget, Incentive statements;
- `vs-public`, `vs-print`, `vs-field`: nothing shared but `en.json`.
- `close`: Home's tab Figures goes into Reports in that last slice, not here.

## Report

### 23-12-2026, seat 12 (lane 742, Opus 5.6 at high): early check of part 1

The domain and contract half, with no screen, page, component or redirect. **One point is open:** two reports pass 300 ms when a full year stands beside a full year (below).

**Checks**, on the code of `1be80f1fc`; since then only this report and two spike files changed (`reports-explain.ts`, `targets-explain.ts`), which pass ESLint, the format check and the domain's typecheck again

| Check | Result |
|---|---|
| `pnpm typecheck`; `pnpm format:check`; `pnpm copy-lint`; `pnpm db:docs` (nothing changed) | pass |
| ESLint on `packages/contracts`, `packages/domain`, `apps/web/src/screens` | pass, no warning |
| Unit tests: contracts; domain; web | 382; 4,336; 2,648 and 1 skipped: pass |
| `pnpm test:security`, `@shakti/db` | 117 files, 3,847 tests: pass |
| `pnpm test:security`, `@shakti/domain` | 193 files, 3,080 tests: 3,079 pass, **1 fails, not from this slice** (below) |
| `pnpm test:security`, `web` | 75 files, 862 tests pass, 3 skipped; run alone, since turbo stopped after the domain failure |
| `pnpm build`; `pnpm --filter web js-budget` | pass; 137 pages within budget |
| `check-doc-links.py` | `bad 0`; it was `bad 1` before (`ORPHAN docs/runs/phase7/vs-kit.md`, on the line before this slice), and passes now only because this report names that file |

**The failing test:** `tests/security/shared-writes.test.ts`, "stand in the list, each once, with its rule and its reason". The commands `agents.inbox.dismiss` and `agents.inbox.reject` are missing from `shared-write-commands.ts`. It fails the same way on the untouched base `b07c1a38a` (1 failed, 28 passed), and this slice changes no command. `cf4c09d00` on `origin/feat/vs-kit-more` adds the two lines; it is not taken here.

**Built**
- Contracts: `packages/contracts/src/reports/pages.ts` (the library, the choice of dates, leads and orders, a report with its earlier days, job costs against budget), `commands/sales/targets-grid.ts`; `reports/library.ts` gains the funnel's grouping by business line, project cycle's `kind`, `p90Days` and `waitingNow`.
- Domain, `packages/domain/src/queries/reports/`: `chosenPeriod()` and `comparedPeriod()` in `shared.ts`; `lead-figures.ts` (one set of figures for the funnel, ad ROI and the page of both); `leads-and-orders.ts`; `report-page.ts` (quote to order, fulfilment, project cycle, loans, subsidies); `job-costs-against-budget.ts`; `library.ts`; `work-order.ts`. `targetsGrid()` in `queries/sales/targets.ts`, with `periodGone()`, `sharedDaysOff()` and `isBehind()` in `sales/targets.ts`.
- Web, pure only: `screens/report-addresses.ts`; the web's copy of the funnel's groupings and the business line's name in `reportTable()`.
- No migration, no table, no new write, no change to an agent's file.

**Plans at volume**, `reports-explain.ts` on the local Postgres: 50,000 leads over a year, 15,000 quotes, about 5,000 orders, 3,000 projects of 8 steps. The times are of the whole read, 100 runs each; p95 in ms, `app_user` / `app_reader`. The VM is shared with another agent, whose light checks may have run beside these. The rows cover one year, so the comparison of a full year is read alone, by asking for the year ahead; the second table holds both years.

| Page read | Executive | Accounts | Team lead |
|---|---|---|---|
| Leads and orders by source, this month | 98 / 92 | 85 / 76 | 77 / 83 |
| The same, last 3 months | 172 / 155 | 168 / 153 | 115 / 108 |
| The same, a year | 235 / 234 | 238 / 252 | 157 / 165 |
| By campaign, a year | 213 / 217 | 210 / 210 | 147 / 142 |
| By caller, a year | 242 / 240 | 246 / 241 | 150 / 164 |
| By business line, a year | 215 / 206 | 222 / 250 | 142 / 188 |
| Its comparison of a full year, alone | 194 / 198 | 218 / 222 | 153 / 138 |
| Quote to order by caller, a year | 233 / 237 | 266 / 282 | 172 / 176 |
| Its comparison of a full year, alone | 115 / 118 | 124 / 146 | 88 / 81 |
| Fulfilment, a year | 131 / 125 | 140 / 129 | refused |
| Its comparison of a full year, alone | 92 / 96 | 96 / 81 | refused |
| Project cycle, a year | 121 / 127 | 118 / 146 | refused |
| Its comparison of a full year, alone | 123 / 102 | 128 / 108 | refused |
| Project cycle of farmer pumps, a year | 126 / 147 | 131 / 141 | refused |

The main plan of leads and orders for a year (Executive): one sequential scan of `opportunities` (50,236 rows, 1,451 buffers), hash join to `pipelines`, then for each lead the index `sales_orders_opportunity_idx` (120,199 buffers), 126,462 buffers and 234 ms in all under `EXPLAIN`; the comparison's statement is the same scan, 126,461 buffers and 190 ms.

| Page read | Executive | Accounts | General Manager | Team lead |
|---|---|---|---|---|
| Job costs against budget, a year to the cap of 500 (`job-costs-explain.ts`: 30,000 orders, 1,000 jobs a company) | **304 / 322** | **329** / 283 | refused | refused |
| The Targets grid, this month, all four measures (`targets-explain.ts`: 25 callers, 30,000 calls) | 64 / 47 | refused | 59 / 55 | 75 / 78 |

Other main plans (Executive): quote to order, rows 89 ms and 50,191 buffers, comparison 92 ms and 50,156; fulfilment, rows 56 ms and 35,265 buffers, comparison 60 ms and 35,253; project cycle, steps 75 ms and 83,846 buffers, who waits now 24 ms and 39,763. Job costs: 24 statements, eleven pages of 51 jobs at 2 to 6 ms each with their revenue at 1 to 2 ms, then the totals at 35 ms (20,461 buffers) and 40 ms (16,224). Targets: `app.target_actuals()` 16 to 20 ms and about 10,000 buffers, every other statement under 8 ms.

**The job costs page is over 300 ms at p95** in three of its four readings (the brief expected 233 ms). It sends exactly the statements `readJobCostVariance()` sent before; ordering and counting add none. The report alone was not timed beside it, so how much of the difference is this VM is not known. No index is missing in the plans: the time is in 24 round trips.

**A full year beside a full year** (the same rows again a year earlier: 100,000 leads, 30,000 quotes held):

| Page read | Executive | Accounts | Team lead |
|---|---|---|---|
| Leads and orders by source | **504 / 512** | **510 / 481** | 295 / **300.1** |
| The same, last 3 months beside the 3 before | 186 / 185 | 168 / 170 | 130 / 121 |
| Quote to order by caller | **493 / 447** | **481** / **449** | **303 / 312** |

So by the brief's rule these two load their comparison after the figures, in its own part of the page. The two reads here answer both together, and **giving the comparison apart is not built**: it is the first thing for the screens part (the totals are already functions of their own, `quoteToOrderTotals()` and the second statement of `readLeadsAndOrders()`). The figures of a year alone stay under 300 ms at the brief's volume. Fulfilment and project cycle, by the sum of their two readings above, stay under it; they were not read with both years filled.

**Against the brief's expected numbers:** a comparison of a year was expected at 60 to 110 ms and business line at 80 to 103 ms. Leads and orders take about twice that, since the page reads the orders of every lead beside the funnel.

**What each role reads** (as before, proved below)

| Role | Library |
|---|---|
| Executive | all fifteen |
| Accounts | all but incentive statements |
| General Manager | leads and orders, quote to order, fulfilment, the five stock reports, project cycle, subsidies, payments due, loans |
| Project Manager | the same without payments due |
| Sales Team Lead | leads and orders, quote to order, payments due, loans, each their team's |
| Store Manager, Inventory Manager | the five stock reports |
| HR Admin | incentive statements |
| Both tele-callers, Field Engineer | none |

Job costs, their counts and the stock value reach only holders of `finance.cost.read` (Executive and Accounts). The Targets grid is the Executive's, the General Manager's and a team lead's (their own team).

**Decided**
- "This month" is set beside last month to the same day, or its last day when shorter; "Last month" beside the whole month before; "Last 3 months" is this month and the two before it, to today, beside the three before to the same day; chosen dates beside as many days just before.
- Loans and subsidies have no earlier days: they are counted by where they stand now, and no picture of a past day is kept.
- Orders and their value are given by source and campaign only; the totals always carry them.
- Jobs over budget stand by how far over, in rupees. A job without a full budget is counted apart. Past the cap of 500 the sentence counts the 500 newest jobs, and `truncated` says so. The download keeps its order.
- Two kinds of project never mix. Steps follow the newest checklist; a step only an older one has stands after the step it followed there.
- A working day is neither a holiday of the company or the group nor a weekday every one of its shifts has off; calendar days when neither is recorded, and the answer names the rule. Behind means less than what was due by yesterday; nobody is behind in a period of one day or one not begun. Past 200 callers a team's figure is not given.
- The `reports` entry of `nav.ts` is unchanged: opened now, it would send the Store Manager to a library page that does not list the stock reports yet. It changes with the screens.

**Meeting points**
- vs-money: `overBudget()` and its test are byte for byte the ones on `feat/vs-money`; `git merge-tree` shows no conflict in either file.
- fu-team-day: `targetsGrid()` reads its figures only through `actualsOf()`; `teamProgress()`, `myProgress()` and `LeaderboardRowDto` return what they did.

**Tests added** (all pass)
- Domain, on real Postgres: `tests/queries/report-pages.test.ts` 31 (the days compared by role, business lines, steps, the library of all eleven roles read against the seeded grants and refused for another company); `margins.test.ts` 4; `targets.test.ts` 5; three reads added to `reader-parity.test.ts`.
- Domain, unit: `period.test.ts` (31 March, February, a year's end, one day, Indian time), `work-order.test.ts`, the shares of a period and who is behind, `overBudget()`.
- Web, unit: `report-addresses.test.ts`; the business line's name; and, for each role, the one library against the two old lists as their pages gate them.
- The tests were committed first, at `829b20c8e`, before the reads they name.

**Left for the screens**
- First, the comparison given apart for leads and orders and for quote to order (see the plans).
- The redirect pages, on `movedReportAddress()`; the `reports` entry of `nav.ts`; the pages reading `reportLibrary()` in place of `REPORT_LIBRARY`.
- All words in `en.json`: the sentences, the difference from the earlier days (nothing earlier gives no percentage), which rule the working days follow.
- The two new project cycle figures in the page and its download. The funnel's present screen already offers "Business line" as a grouping, since its list follows the contract's.
- The journeys and pictures; none was run, as no page changed.
- One line for the one library in `docs/07-security.md`, when it is true on screen.

**For the lead**
- Job costs over a year pass 300 ms with no comparison to move out. Reading the 500 jobs in fewer round trips would change `listJobCosts()`, which is vs-money's.
- `shared-writes.test.ts` fails on the line itself, and the fix waits on `feat/vs-kit-more`.
- `docs/runs/phase7/vs-kit.md` is named by no document but this report; it needs its place in an index.
- The kit and the shell are not in this line, so the parts the brief counts on (the choice of period, the sorting sign, the bar against a goal, a question with one field, the bar that counts changes) are all still missing here.
- The filter of the Leads list by source belongs to vs-leads.

**Assumptions:** those under Decided; "Last 3 months" as the drawing has it. **Skills loaded:** none; the four the brief names are for screens and prose, and no screen was built. **Database:** the spikes remove their rows but leave their made-up people and teams, so journeys on this slot need a fresh one.

### 24-12-2026, the lead's answers to the early check

Read, and very good. **A full year beside a full year** passes 300 ms in two reports: it stands. The page draws the chosen year first and puts the earlier year in as a second read, so nobody waits for both; job costs to the cap of 500 the same, a page at a time. No index is added for it. The figures are noted for the next look at volume. The failing test is mended on `main` (#472). Everything else stands; the screens wait for `vs-shell`, and part 2 (`vs-assistants`) is with seat 14.

### 24-12-2026, seat 19 (lane 857, Opus 5.6 at high): what is built, tested and missing

Written after taking in `feat/vs-shell` (`bfd94f74e`) and `main` (`740c52083`), before any new work. The screens were left without a report; this is from reading the branch.

**Built**
- Point 1: the one library `/reports` with its search, all roles' lists, the `reports` line of `nav.ts` (the Store Manager's menu has Reports), the old addresses sent on.
- Points 2 to 5: the one page of a report (choices in one row and in a sheet on a phone, the dates' mistakes, a failed read with Try again, no signal), leads and orders with its four tabs, quotes to orders, time to deliver, customer loans, subsidy applications. The earlier days are a read of their own, so the page's own days come first.
- Point 6: days for each project step; point 7: job costs against budget; point 8: the five stock reports on the same page.
- Point 9: Targets as one grid, Copy last month, the question before one is taken away.
- The help pages, the two acceptance scripts, `docs/07-security.md`.

**Tested:** unit and component tests of all of it; the journeys are written (`reports`, `margins`, `targets`, `inventory-home`), and no run of them is on record.

**Mended while taking the line in:** why nobody is there to set a target for (fu-teams' three sentences) stands in the new grid; the error sentences go through `useErrorWords()` and `useSayError()`; each report's read names its own timing line (`query-names.test.ts` failed).

**Missing**
- A run of the journeys in the three projects, and every screen looked at beside the drawing: wide and phone, light and dark, with much, little and nothing, and with no signal.
- The weights since the shell's last change; the three suites on fresh databases; the pictures from the Linux image.
- The checklist with its scores, and the final report.

### 24-12-2026, seat 19 (lane 857, Opus 5.6 at high): the screens, ready for the suites

Built on `feat/vs-shell` at `ec89cccf5` and `main` at `b5176ecab` (#485); the last merge is `394618bde`, and the lead's prep takes in what comes after. No migration, no table, no new write, no change to an agent's file, none to the kit or to `components/shell` but its test's list of pages still to move, which is four shorter.

**What is built, by the brief's points**

| Point | Where |
|---|---|
| 1 One library | `app/(bos)/reports/page.tsx`, `components/reports/find-report.tsx`, `screens/report-library.ts`; the old addresses in `screens/report-addresses.ts` and the two pages under `(bos)/inventory/reports`; the `reports` line of `nav.ts` (`anyOf`). Whoever reads no report and types the address is told "Reports are for managers. Your own figures are on Home." |
| 2 One way to ask | `components/reports/{report-page,period-report-page,report-choices,report-choices-sheet,report-failed}.tsx`, `screens/report-choices.ts` |
| 3 to 5 Leads and orders, quotes, delivery, loans, subsidies | `components/reports/{leads,quotes,delivery,standing}-report.tsx`; the sentences in `screens/report-answers.ts`, the days before in `screens/report-differences.ts`, both pure |
| 6 Project steps | `components/reports/steps-report.tsx` |
| 7 Job costs against budget | `components/reports/{jobs-report,job-tabs}.tsx`, `screens/job-budget.ts` |
| 8 The five stock reports | `components/reports/stock-report-page.tsx`, `components/inventory/reports-{download,grid,words}` |
| 9 Targets | `components/targets/*`, `screens/target-{address,edits}.ts`, `actions/targets.ts` |
| Reads | the earlier days are a read of their own (`readLeadsAndOrdersBefore()`, `readReportBefore()`), so a page shows its own days first; `targetHistorySql()` gives what each target replaced |
| Words and documents | `en.json`, the help pages, the two acceptance scripts, `docs/07-security.md` |

**Changed in this lane:** the merges; why nobody is there to set a target for, in the new grid; the empty library; error sentences through `useErrorWords()` and `useSayError()`; a name for each report's timing line; an item's name before its code in the stock reports (the downloaded file keeps its order); a sentence for jobs added up; "No target" on the line of its box; no empty value on a phone's card; jobs as rows that open wherever the money columns do not fit, not only on a phone; the first team's journey in `teams.spec.ts` sets its target in the new box.

**Tests added:** web, unit and component: `reports.test.tsx` 13, `report-answers` 16, `report-choices` 9, `target-edits` 9, `report-addresses` 6, `report-differences` 5, `report-library` 4, `job-budget` 4. `report-screen.test.tsx` (3) and four cases of `reports.test.ts` tested the screen that is gone; the new files hold what they checked. Domain, beside the early check's: `targets.test.ts` holds what a target replaced. Journeys: `reports` 12 (new: a tele-caller's empty library, a report that does not open), `targets` 4, `margins` 1.

**Checks**

| Check | Result |
|---|---|
| `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm copy-lint`, `pnpm db:docs` (nothing changed), all whole, on `394618bde` | pass |
| Unit tests there: web; domain | 3,491 passed and 1 skipped (346 files); 4,465 (173). Contracts: 382 (33), before the last merges |
| `pnpm build`; `pnpm --filter web js-budget`, there | pass; all 139 pages within budget, no limit changed |
| Journeys `reports margins targets inventory-home phase6-reports`, pictures not compared | desktop-light 46, desktop-dark 46, phone 46 passed |
| Journeys `shell teams leave-guard design reports help`, desktop-light | 122 passed, 11 skipped by their own rules, 1 failed: `teams` still set its target in the old form. Mended; `teams` and `targets` in desktop-light and phone: 38 passed |
| `reports margins` once more on `2c1fd226f`, desktop-light and phone | 52 passed. No journey ran after that: what came later is the list "Changed lately" and three merges |
| Domain suite, five files on this slot: `targets`, `report-pages`, `margins`; then `targets`, `reader-parity` | 77 of 78, then 35 of 35. The one failure was the grid's own test: a test team's name carries a tag since `main`'s #481. It reads the name now |
| `check-doc-links.py` | `bad 1`, `main`'s (below) |
| The three security suites whole; the Linux pictures; Lighthouse | **not run here** |

**Plans.** The reports' statements are those of the early check, only sent apart, so its figures stand. The one statement that changed is the list "Changed lately", which now says what each target replaced (`spike:targets`, 600 targets, 30 shown):

| Reader | Before this lane | Now |
|---|---|---|
| Team lead | 54.4 ms, 8,114 buffers | 14.8 ms, 2,549 buffers |
| General Manager | 5.2 ms, 3,914 buffers | 0.9 ms, 175 buffers |

It looked up what every target of the company replaced and then kept 30; now it chooses the 30 first, and each one's earlier target comes through `targets_subject_idx`. The team lead's time is the row rule asking of each caller whether they are in the team. The whole grid at p95, `app_user` / `app_reader`: team lead 105 / 109 ms, General Manager 50 / 51, Executive 55 / 57.

**Seen by eye** in this VM's Chromium, on seed rows and on made-up ones since taken out (620 leads over two months, 167 quotes, 62 orders, 60 projects with steps done, 30 jobs with budgets): every report and Targets at 1360 and 400, light and dark in turn, several at 1024 and 320; with much, little and nothing; a wrong date; a failed read; no signal; the choices' sheet; boxes changed and refused. The page itself never scrolls sideways, and the console holds no error.

**Beside the drawing: what differs, and why**
- **A failed report** is the kit's failed part in the middle of the page; the drawing has a yellow band with a filled button. Download file stays in the header, since the header is sent before the read fails.
- **The phone's choices** are one line that opens a sheet, as the brief says; the drawing has a row of chips.
- **The leads' chart** is four totals (leads, qualified, quoted, ordered), as the brief says; the drawing stacks the sources. Job costs have bars, not dots (borders §5).
- **Figures on a phone** stand one under another; the drawing has two by two. The kit's `Figures` needs 13rem for each.
- **A bar's name** takes half the width; the drawing gives it a third (the kit, below).
- **Changed lately** also says how long each target runs and from when, because the grid shows one length at a time.
- **The stock reports** keep the boxed grid: many columns, fifty rows a page, the kit's own rule for it.
- **The charts' words** say "line", not "bar": the copy rules ban "bar".

**The 10/10 checklist**

| Point | Score | What stands, and what keeps it from 10 |
|---|---|---|
| 1 Tokens and parts | 10 | the kit's parts; `components/reports` and `components/targets` are off the lists of what is still to move |
| 2 Layout | 10 | one page for every report; Targets is a list with its boxes |
| 3 Actions | 9 | one main action, the rest under More; taking a target away asks first. Not 10: Download file is offered beside a report that did not open |
| 4 The way in | 9 | the menu by grants, the way back above the title. Not 10: the HR Admin's library holds one report, and their menu does not open it directly (vs-shell's) |
| 5 Words and states | 10 | copy-lint clean; empty, reading, failed and wrong states drawn and seen |
| 6 Accessibility | 9 | axe in every journey, the cursor goes to the mistake, 44 px on the phone. Not 10: no screen reader was used, and at 1024 the jobs added up scroll sideways inside their table with no sign of it |
| 7 Weight | 9 | every page within its limit, none raised. Not 10: Lighthouse was not run here |
| 8 Journeys and pictures | 9 | the journeys pass in the three projects. 10 once the Linux pictures are made and looked at |
| 9 The drawing | 9 | each difference is named above; the last two of the kit's keep it from 10 |
| 10 Critique, by the audit's nine questions, by the builder's own eyes (the skill is not here) | 9 | Reports 9, Targets 9. Not 10: on a phone four figures stand between the sentence and the chart |

**For the lead: the kit and the shell** (nothing changed here)
- `BarChart`: the hidden caption and head in its fixed table undo `w-1/3` on the names, so they take half (measured 536 of 1,071 px; 357 without them). A `<colgroup>` with the width mends it.
- `Figures`: two in a row on a phone, as drawn, needs a smaller least width.
- `PlainTable`: between a phone and about 1,200 px a table of eight columns scrolls with no sign that more stands at the side.
- vs-shell: the HR Admin's menu should open Incentive statements directly.
- `check-doc-links.py` says `bad 1`: the run file of fu-label-files names a path that is not there. It is `main`'s, not this slice's.
- The web's typecheck takes about ten minutes, most of it at `components/agents/shadow-review-sheet.tsx:285` (`const shadow: Translate = await getTranslations('agents.shadow')`), `main`'s file.
- The Leads list has no filter by source yet, so a source is plain text in the report (point 3; vs-leads).

**Decided**
- The library's address answers whoever reads no report with a sentence and a way to Home, as point 1 says; a single report they may not read stays not-found, so its name is not told.
- A report that fails keeps its choices, and making another choice is a new try.
- Leads that ordered counts leads marked won, as the funnel does; a seeded order whose lead was never marked won shows as an order and no such lead.

**For the seat to run**
- The three security suites, each on a fresh database.
- In the Linux image, in the three projects: `reports margins targets inventory-home phase6-reports teams help`. New pictures: `reports-library`, `reports-funnel`, `reports-wrong-date`, `reports-failed`, `reports-project-steps`, `reports-subsidy`, `job-cost-variance`, `inventory-report-stock-on-hand`, `targets`. `inventory-reports` is removed. Every other one is compared.

**Skills loaded:** `vercel-react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines`, `writing-guidelines`. The last two read their rules from a site outside this session's reach by the builder's rules, so the design system's §6 and §11 were used in their place. **Database:** the slot has had several journey runs and a spike's people; nothing more should be proved on it.

### 24-12-2026, seat 19 (lane 857, Opus 5.6 at high): the pictures, and the Targets journey that passed on its second try

**The pictures** (`1028069b6`), made by the seat in the Linux image and then compared again there, each project on its own fresh database

| Project | Made | Compared again |
|---|---|---|
| desktop-light | 75 passed, 1 on its second try, 1 skipped | 76 passed, 1 skipped |
| desktop-dark | 75 passed, 2 skipped | 75 passed, 2 skipped |
| phone | 76 passed, 1 skipped | 76 passed, 1 skipped |

21 changed and 9 are new; the seat looked at all of them. `orchestrator-review` (dark) and `sizing-review` (light and dark) changed by one pixel in width with the new frame, and are byte for byte those of `feat/vs-shell`.

**The journey on its second try:** `targets.spec.ts`, "saves the boxes it can, keeps the one it cannot, and asks before one is taken away", once in desktop-light. After "Keep editing" the journey emptied the box that held "many", and Save still counted a change 15 seconds later.

- **Most likely cause:** the question gives the focus back to the link a moment after it closes. Playwright empties a box by selecting its text and pressing Delete on whatever has the focus, so a focus that moves in between sends the key to the link.
- **Proven:** the order of these steps, in the code of Playwright, Radix and the kit; and the same end state on the real grid in Chromium with its server actions replaced: with the page's zero-delay timers held back 20 to 60 ms, 2 of 41 tries ended so, and none of 41 when the script first waited for the link to have the focus. A unit case shows that the grid counts nothing once the box is emptied, before and after the new read.
- **Not proven:** that the failed run was this. Its picture and trace were overwritten before anyone looked, and with natural timing it did not come back in 265 tries.
- **For a person:** only keys pressed within milliseconds of "Keep editing" would go to the link. Nothing typed is replaced and nothing wrong is saved.

**Mended**
- The journey waits until the link has the focus again before it types. No limit is longer and no retry is added.
- `targets-grid.tsx`, two small faults found on the way, neither the cause above. A refused box mended while the others were still being saved was called wrong when the answers came. A grid read between two of the saves showed the old target for the later one until the next read.
- `targets-grid.test.tsx` is new, with three cases: the emptied box, and one for each fault. Run against the grid as it was, the first passes and the other two fail.

**Checks of the mends**, through the lock: the new cases with `target-edits.test.ts`, 12 passed; the web's typecheck, and ESLint and Prettier on the three files, pass. **Not run here:** `targets.spec.ts` with the mends; the seat runs it in the three projects. The db and domain suites ran from this worktree while the mends went in. One domain test, `several-company-reads.test.ts`, reads every file under `apps/web/src`; the grid calls none of the reads it looks for, but `actions/reports.ts` does, and there it failed (next section).

**For the lead, the kit:** `returnFocusHandler()` in `packages/ui/src/return-focus.ts` moves the focus to the opener even when the person is already in a box. It could stop there when the focus is in an `input`, `textarea`, `select` or `[contenteditable]`, and only then, since a sheet under the question may take the focus by itself. The case that shows it: with a box changed, press the "Each week" link, press "Keep editing", focus the box in the same step, wait, and expect the box to keep the focus. It fails today and passed with a draft of this mend; the kit's own tests were not run on the draft.

### 24-12-2026, seat 19 (lane 857, Opus 5.6 at high): reports of a person whose roles differ by company

The domain suite failed one test of 3,581: `several-company-reads.test.ts` did not have the five reads of `actions/reports.ts` in its list. They took their scope from `asking()`, an async function, which the guard cannot follow. **None of them read too much, and four of them could read too little.** That is mended, and the guard now finds nothing to list in that file.

**Not too much, before or after.** Every read names one company, and one out of view is refused before the first statement. With several companies in view a person held only the rights their roles share, each at its narrowest reach, so a manager's reach never came along to a company where they lead a team.

**Too little, before.** The same rule worked against the company they manage: with both in view their right to leads there was a team's, and a manager has no team, so leads and orders, quotes and loans, their earlier days and their files said nought (4 leads worth 4,00,000 read as 0 leads and 0.00) without a word. The reads of delivery, project steps, subsidies and job costs would have refused; the pages of those were hidden anyway. The report screen before this slice asked in the same way.

**The mend, `actions/reports.ts`:** `asking()` takes the person as they act in the report's company (`signedInIn()`), as Home, a person's call queue and team progress do; `exportReport` asks through it too; each call writes its one company out, where the guard sees it. A company out of view is refused in `asking()` itself. `principalForEntity()` refuses it as well, since it asks for the companies in view.

**The trial, `apps/web/tests/report-companies.test.ts`:** the server actions on real Postgres, with real people whose rights are loaded as a sign-in's are: a manager of one company who leads a team, or takes calls, in another, and the Accounts of one who leads a team in another. Asked with both in view and with one: of each company, and of one they have no role in; the figures, the rows, the earlier days and the files. Each answer is that of a person who holds that one role alone. Before the mend 12 of 81 cases failed, all "of the company they manage, all of it"; after it, with 30 cases more, all 111 pass. Delivery, steps, subsidies and job costs are compared with no projects or costs of their own in the trial.

**What a manager of one company who leads a team in another sees with both in view**
- `/reports` lists the team lead's reports: leads and orders, quotes to orders, customer loans, payments due. Delivery, project steps, subsidies and the stock reports are not listed, though they read them in the company they manage; choosing that company at the top lists them.
- One report opens for either company, and its file with it. Nothing is offered that then refuses: what two roles share, each of them opens (`report-library.test.ts`, every pair of the eleven roles).

**Checks**, through the lock: the trial 111 passed; `several-company-reads.test.ts` 10; the unit tests of `actions`, `components/reports` and the library 55; the web's typecheck, ESLint and Prettier on the files pass. The web suite whole and the journeys of the reports are the seat's to run again.

**For the lead**
- A report now answers with the person's role in its company. It stands beside the sentence of `docs/07-security.md` §3.2 that viewing several companies gives only what the roles share; that line now names what is asked of one company as the exception.
- The library and the menu still go by the shared rights, so a report can be hidden that one company alone would list. Not mended here: the menu, the library and the pages of other areas it links to (stock value, payments due, incentive statements) would have to change together, or the library would offer pages that then are not found.

### 24-12-2026, seat 19 (lane 857, Opus 5.6 at high): done

The slice is built as the brief says; the sections above hold what, where and why. The last change to code is `567a2bdea`.

**The seat's runs**, each on its own fresh database

| Run | On | Result |
|---|---|---|
| Journeys `reports margins inventory-home` in the Linux image, pictures compared | `567a2bdea` | desktop-light, desktop-dark and phone: 50 passed each; no picture changed |
| Journeys `targets teams`, the same way | `d0c08a988` | 38 passed in each of the three projects, none on a second try. Since then only the reports' actions, tests and documents changed |
| `pnpm test:security`, `web` | `567a2bdea` | 81 files: 1,025 passed, 3 skipped |
| `pnpm test:security`, `@shakti/domain` | `f3be42b47` | 3,581 tests: 3,580 passed, **1 failed**, `several-company-reads.test.ts`. Mended in the web app since, and that file run alone passes (10). **The whole suite was not run again after the mend**; nothing under `packages` has changed since this run |
| `pnpm test:security`, `@shakti/db` | `451181b85` | 121 files: 3,936 passed. Nothing under `packages` has changed since |

**The builder's last checks:** `pnpm format:check` and `pnpm copy-lint` whole on `567a2bdea`: pass. `check-doc-links.py`: `bad 1`, `main`'s run file of fu-label-files, not this slice's. The checklist's point 8 is 10 now that the pictures are made, looked at and compared; the other scores stand.

**For the lead**
- **A report answers with the person's role in its company**, not with what their roles share across the companies in view. The line that says so is "Several companies at once" in `docs/07-security.md` §3.2. It gives nobody more than choosing that company at the top does.
- **The library and the menu go by the shared rights**, so with several companies in view a report can be hidden that one of them alone would list. Mending it means changing the menu, the library and the pages it links to together.
- **The kit's `returnFocusHandler()`** takes the focus out of a box somebody has just gone to as a dialog closes. The mend and the case that shows it are in the section on the Targets journey; the other points on the kit and the shell are in the section on the screens.
- **No migration**, so none to renumber.
- **The trial's limits** (`report-companies.test.ts`): it holds leads, quotes, orders and loans, but no projects, deliveries or costs, so for delivery, steps, subsidies and job costs it proves who is answered or refused, not whose rows are counted.

**Not run**
- The whole-repository lint, typecheck and unit tests since `394618bde`. The files changed after it are the Targets grid, the reports' actions and tests: each was linted, the web's typecheck passed, and the unit tests of the grid, the actions, `components/reports` and the library passed.
- `pnpm build` and `js-budget` by themselves since `394618bde`; the grid grew by a few lines after it.
- Lighthouse; a screen reader; `phase6-reports` and `help` in the Linux image since the pictures were made at `1028069b6`.
- `main` and `feat/vs-shell` after `394618bde` are not taken in.

### 24-12-2026, the lead: the review, and the fix round

21,696 figures worked out again and none differs: the hard part of this area is right. **F1 to F12 now,** by the reviewer's fixes, with these words where a choice was left:

- **F1.** The grid goes by the room its own box has, not by the screen's width; from the room it needs downwards, a person's targets stand under each other. Seen at the nine widths and at twice the text.
- **F3.** The two figures keep their meaning and get its name: "Orders from these leads" and "Value of orders from these leads", with one line that leads to the orders confirmed in the days, with their own count. An Executive must be able to lay it beside Home and understand the difference in one reading.
- **F4.** Where somebody waits now never depends on the days chosen: every step at which a project waits is a row.
- **F5.** `signedInIn()` in both places of Targets.
- **F10.** One clock for the whole page.
- From the scores: "0" where the chart says "Under a day" is said in the same words; "Nothing matches these filters" only where a filter is set; a source opens its leads.

Take `main` in when #490 is there (its rows and #487's frame), the suites once, and the list of pictures: `report: vs-insight fixes`. Seat 7 looks at the points again, not at the figures.

### 25-12-2026, seat 20 (lane 1016, Opus 5.6 at high): the fix round after the review

F1 to F12 and the lead's extra points are built, each with a test, but for one: a source does not open its leads. `main` is taken in with pull request 490.

**For the lead, first**
- **A team's figures on Targets are now Home's,** the one figure changed that no finding asked for. `main` counts a team's work by the days each caller was in it, and refuses a team lead the reading the grid used. So the grid takes a team from `teamWorkOf()` (`packages/domain/src/queries/sales/targets.ts:212`); a team lead reads a caller's work in their own team, and who sets the company's targets reads the caller's whole period. Held by `packages/domain/tests/commands/targets.test.ts:736`.
- **A year of leads and orders is at the edge of NFR-01's 300 ms,** by itself and before this round's count: see "How fast".
- **A signal lost in the first 1.5 seconds of a page is not told,** on any page of the app: the kit's gap, at the end of this section.
- **Two sentences of this round were untrue and are mended.** An empty Reorder alerts said "No item is at its reorder level.", but that report lists drafted orders, not items: "No reorder alert is open." Waiting for approval, which leaves the alerts out: "Besides the reorder alerts, no purchase order waits for approval."

**Not done**
- **A source opens its leads.** The Leads page has no filter that could hold it, on `main` or on any branch: `ListLeadsInput` (`packages/contracts/src/dto/reads.ts:60`) takes a page, a size and an order. Point 3 allows no link to a list that is not what the row counts, so the source stays plain text. It needs a filter by company, source (and "no source") and the first and last day the lead came in, and it must treat archived and merged leads as the report does. The Leads list is `vs-leads`'; the link is then one line in `leads-report.tsx`.

**The points.** Paths are under `apps/web/src` unless they start with `packages`.

| Point | What was done | Where | The test that holds it |
|---|---|---|---|
| F1 | The grid's columns go by the room its own box has against the size of the text; with less, a person's targets stand under each other | `components/targets/targets-grid.tsx:275`, `target-row.tsx:48` | `e2e/targets.spec.ts:497`: nine widths, and text at twice its size |
| F2 | No choices are drawn where there is nothing to choose | `components/reports/report-page.tsx:201` | `report-page.test.tsx:144` |
| F3 | "Orders from these leads" and "Value of orders from these leads"; a line under them gives the orders confirmed in the days and their value by Home's own rule (`salesBySegmentSql()`), with a link to Time to deliver orders for the same days for whoever may open it. It is read beside the report, which does not wait for it. Who is shown no such count on Home, a team lead for one, is not shown the line | `packages/domain/src/queries/reports/leads-and-orders.ts:63`, `components/reports/leads-report.tsx:261` | `report-pages.test.ts:365`, `:382`, `:396`; `reports.test.tsx:142`; `e2e/reports.spec.ts:190`, beside Home |
| F4 | Every step at which a project waits is a row, whichever days are chosen; the sentence says so when none started | `packages/domain/src/queries/reports/project-cycle.ts:109`, `screens/report-answers.ts:153` | `report-pages.test.ts:520`, `reports.test.tsx:464` |
| F5 | `signedInIn()` for the grid and for setting a target; the sentence of an empty grid goes by the company's own grants | `actions/targets.ts:40`, `:98`; `app/(bos)/targets/page.tsx:45` | `report-companies.test.ts:374` to `:414`, `targets/page.test.tsx:56` |
| F6 | The tab names a report only to whoever may open it | `app/(bos)/reports/[report]/page.tsx:54` | `report-page.test.tsx:180` |
| F7 | A dash where a loan or an application is over | `components/reports/standing-report.tsx:37`, `:54` | `reports.test.tsx:477` |
| F8 | A tab with no signal keeps the page and says why, on the reports, the jobs and Targets | `components/reports/view-link.tsx:12` | `view-link.test.tsx:55`, `:60`, `:66`; `e2e/reports.spec.ts:290` |
| F9 | Choose dates puts two dates in the address and nothing else | `components/reports/report-page.tsx:46` | `report-page.test.tsx:122` |
| F10 | The page asks the clock once, and each read is sent that day | `components/reports/report-page.tsx:68`, `period-report-page.tsx:245`, `stock-report-page.tsx:70`; `packages/domain/src/queries/reports/shared.ts:98` | `report-page.test.tsx:102`, `report-pages.test.ts:405` |
| F11 | Where the table does not fit, each row opens to all its figures. The table of leads had the same fault at 820 px and has the same mend | `components/reports/open-rows.tsx`, used at `jobs-report.tsx:167`, `:308` and `leads-report.tsx:210` | `reports.test.tsx:315`, `e2e/reports.spec.ts:218` |
| F12 | The library's rows go by their own room; the header of Targets has its line only once the page is scrolled | `components/reports/find-report.tsx:85`, `components/targets/targets-grid.tsx` (`useScrolled()`) | `e2e/reports.spec.ts:218`, `e2e/targets.spec.ts:497` |
| "Under a day" | The tables say it in the chart's words | `steps-report.tsx:55`, `delivery-report.tsx` | `reports.test.tsx:434` |
| "Nothing matches these filters" | Only where a filter is set; else each stock report says what is not there | `stock-report-page.tsx:273`, `:311` | `report-page.test.tsx:153` |

**`main`, by two merge commits** (`bebc02d1d`, then `dd15d0152` with pull request 490). Every conflict was compared on both sides, and `en.json` key by key: nothing of `main` is lost. What it asked for beyond the conflicts and the team figures:
- **On a phone** the tables are the kit's new rows. At the right stands what the report is opened for: the usual days, what is free, the value.
- **The weight of `/targets`** rose to 189.4 kB with `main`'s frame, over its limit of 189. The limit stands. The grid's days are written on the server (`components/targets/target-days.ts`) and `formatCount` has a file of its own, still exported by `screens/format.ts`: 188.6 kB.

**The other figures.** No calculation changed but F3's added count, F4's rows, F10's clock and the team figures above. The report suites before the round: 7 files, 120 passed. After the change the same files and `reports-export.test.ts`: 8 files, 147 passed.

**The new tests were seen to fail** on the old code: 12 unit tests, 2 of `report-companies.test.ts`, F4's, and the case at nine widths, which on a production build with F1's mend undone fails at 768 px with the reviewer's own fault.

**Checks**

| Check | On | Result |
|---|---|---|
| Whole typecheck | `dd15d0152`; after it the workspaces that changed, each whole | pass |
| Whole lint, `format:check`, `copy-lint` | `0a323763a` | pass |
| Unit tests | `0a323763a` | web 3,732 passed, 1 skipped; domain 4,571, ui 275, contracts 392, db 249, tokens 218, tally-connector 151 (1 skipped), voice-agent 72, voice 51, copy-lint 20 passed |
| `pnpm build`, `js-budget` | `0a323763a` | pass; 139 pages within their limits |
| `check-doc-links.py` | the last commit | `bad 1`, `main`'s run file of fu-label-files |
| `pnpm test:security`, whole, on a new empty database | `08bcd0fa8` | db 122 files, 3,970 passed; web 85 files, 1,118 passed, 3 skipped; domain 217 files, 3,723 passed, **6 failed** (below) |
| The domain suite whole again, on another new empty database | `3e25e07a9` | 217 files, 3,729 passed |
| The report files after the last change: `report-pages`, `reports`, `reader-parity`, `reports-export`, `home`; `report-companies` | as `0a323763a` but for an unused import | 94 passed; 119 passed |
| Journeys on the production build, new database, the three projects, pictures not compared: `reports`, `targets`, `margins`, `inventory-home`, `job-costs`, `phase6-reports`, `help`, `teams`, `team-lead-across`, `shell`, `deferred-menus` | `2d60bfce4` | light 150 passed, 3 failed, 1 on its second try; dark 149 passed, 2 failed; phone 151 passed, 2 failed (below) |
| `inventory-home` after the mends, the three projects | `1d318c769` | passed |
| `targets` after the mends, the three projects | `1d318c769` | 37 passed each |
| `reports` after F3's count was read apart, the three projects, a used database | the build of `0a323763a` | light 42 passed; dark 40 passed and **1 on its second try** (below), 1 skipped; phone 41 passed, 1 skipped |
| `reports` with its journey mended, no second try allowed | the same build | 84 passed, 2 skipped; "with no signal" and the team lead's case five times more in each project: all passed |

**The failures of the journeys** in the first run were all in `inventory-home` and `targets`.
- `inventory-home` waited for "Nothing matches these filters.", which this round took away where no filter is set. It names each list's own sentence now, and showed that two of those were untrue (above).
- `targets` looked for a box as soon as it was in the page. A production build sends the grid hidden first, so the journey took a box in plain sight for a hidden one and waited for "Add a target", which is rightly not there. It waits for the grid now.
- `targets`, on the phone: `main`'s rows put the new target before what it replaced. The journey looks for the same words in any order.
- "Copies the targets that stood before" then failed once in each project, on what the runs before it had left: a target of 900 for the next month. Those were taken away through the screen and the unchanged case passed.
- **Skipped:** cases for the other size of screen, for one theme or for another project's role. The cases behind a failed step of `targets` have run since.
- "Keep their figures with no signal" needed a second try once, in dark: no toast came. The kit fetches what shows a toast up to 1.5 seconds after the page works, and the journey took the signal away before that. It waits for the toast region now. **The gap behind it is real, and the kit's** (below).
- The team lead's journey now also asserts that the page tells no count of orders confirmed, and offers no link to them.
- **Not run again after `0a323763a`:** the other ten files.

**The db and web suites ran before `0a323763a`** and not whole since: nothing under `packages/db` has changed, and of the web suite `report-companies.test.ts`, the file that calls the reports' actions, ran again (119 passed).

**The six failures were this round's own,** in `report-pages.test.ts` (4), `reports.test.ts` and `reports-export.test.ts`, all on the project steps. Since F4 a step where anybody waits now is a row whichever days are chosen, and the files run before these leave 12 active projects at another step of the same company. The tests expected the steps of their own projects and no other row, which holds only while nobody else waits. The code does what F4 asks, so the tests were wrong and are mended: they compare the steps of their own days, and each further row must have somebody waiting and time nothing (`stepsOfTheDays()` in `tests/fixtures/report-data.ts`). On the same database the six fail as they were and pass as they are, and F4's test still fails on the code before F4.

**How fast,** at 50,000 leads and 100 runs each, the 95th in milliseconds as `app_user` / `app_reader`, with `EXPLAIN (ANALYZE)` of every statement read. The first four rows were measured before the second merge, on a quiet machine

| Read | Time |
|---|---|
| Leads and orders by source with F3's count in the same reading, an Executive: this month; last 3 months | 92 / 84; 121 / 129 |
| The same, a team lead: this month; last 3 months; a year | 36 / 43; 94 / 84; 177 / 183 |
| Project steps, a year; farmer pumps | 168 / 195; 150 / 149 |
| The Targets grid, a team lead | 98; `app.team_actuals()` for 25 callers 26.5 |

**The year, an Executive, in turns** (two rounds; a reviewer's browser worked on the machine meanwhile, so each figure is set only beside its neighbour)

| A year by source | Median | 95th | Longest |
|---|---|---|---|
| Without F3's count | 213 to 235 | 270 to 314 | 312 to 370 |
| With it, in the same reading, as it was | 266 to 279 | 319 to 342 | 357 to 410 |
| The report alone, as it is now | 245 to 284 | 311 to 390 | 336 to 455 |
| The report with the count read beside it, as it is now | 235 to 262 | 292 to 358 | 343 to 416 |

- **The count took 21 to 66 ms of the median,** by source, campaign, caller and business line; most of it is row security finding which of the 50,000 leads the reader sees; the orders themselves are an index scan (`sales_orders_entity_confirmed_idx`, 4,860 rows). It is a reading of its own now, started with the report, and over 16 pairs the report's median is 4 ms higher on average, between 49 lower and 29 higher: nothing that can be told from the noise.
- **The report by itself is what is left:** 235 / 234 on a quiet machine before this round, up to 390 with a browser beside it. By campaign, caller and business line it lies between 264 and 339. For less, the statement itself would have to change; that is a slice of its own.

**Pictures for the prep.** None was made here: this machine's own Chromium draws them otherwise than the Linux image.
- **New:** `targets.spec.ts/targets-tablet.png` in desktop-light and desktop-dark.
- **Changed, in the three projects:** `reports.spec.ts` (`reports-library`, `reports-funnel`, `reports-project-steps`, `reports-subsidy`, `reports-wrong-date`, `reports-failed`), `margins.spec.ts/job-cost-variance.png`, `targets.spec.ts/targets.png`, `inventory-home.spec.ts/inventory-report-stock-on-hand.png`.
- **In conflict with `main`, this branch's kept only until they are made again:** `inventory-report-stock-on-hand` in desktop-light and phone, `targets` in phone.

**Assumptions**
- A count of orders confirmed that could not be read is left out, and the report stands.
- The orders confirmed keep to the page's company, days and business line. A campaign, a caller or a source does not narrow them, since an order without a lead has none.
- The line leads to Time to deliver orders, the one report that counts the orders confirmed in the days.
- In the stock reports on a phone, "Free", "Days since" and "Quantity" are the figures at the right.

**For the lead**
- **A signal lost in the first 1.5 seconds of a page is not told,** on any page: `toast()` (`packages/ui/src/toast.tsx`) then has nothing to show it with, and that sentence is lost. Shown here three times out of three with that fetch held back: the figures stay and no sentence comes. The file is the kit's, so it is not mended here; the kit would have to keep the sentence and try again, or fetch the region sooner.
- At 820 px with text at twice its size the page still scrolls sideways: it is the shell's top bar, `vs-shell`'s. No part of the reports or of Targets runs past the page.

**For the prep, found after the report was pushed** (`main` moved to `7044118d4` with pull request 493, the new Home; a trial merge shows no conflict)
- `apps/web/e2e/reports.spec.ts:196` opens `/home` for Home's figures. With the new Home they stand at `/home?view=figures`: change that line at the merge, else F3's journey fails.
- `quotesWithoutSentTime` stood twice in `apps/web/messages/en.json`, with the same text, since the first merge of `main` here. One of the two is taken out in the commit that adds this note; the parsed catalogue is the same before and after.
- Nothing of this branch was run together with `7044118d4`.

### 25-12-2026, the lead: the last mends and the way onto the collecting branch

1. **N1, N2, N3, N5, and the two sentences under the scores** (*None yet* twice beside one figure; "3" with "3 of 3" under it), each with the case at the width where it was seen. N3 in the kit's grid: a column that stands out of sight is announced at the side and can be reached; the figure a stock report is opened for is in sight at every width. N5 in the page's header: the buttons wrap. Look at every page that uses what you change in the kit. N4 stands as it is.
2. **Take in `origin/join/two`** by one merge commit: `main`, prices, projects, a person who leaves, the settings, purchasing and both parts of what a page showed. This slice's migrations, if any, move behind its last one. The two of the check's list are to be made there: `home/links.test.ts` reads `REPORT_PATHS` and `opensReport()`, and `reports.spec.ts` opens `/home?view=figures`.
3. A source that opens its leads comes after `feat/vs-customers` has merged: a line in the report of what is left to build.
4. `pnpm test:security` whole on a fresh database, the unit tests, the build with `js-budget`, this slice's journeys, and `report: vs-insight ready`, scored again: none under 9. The lead reads the difference; no further review.

### 25-12-2026, 18:06, the lead: the last stretch moves to seat 5

Seat 17 has purchasing's join in hand, and this lane has been quiet for two hours. **Seat 17: if your agent of this lane is still there, push what it has and end it.** Seat 5 goes on from `4dc424207` or what stands then; the mends N1 to N5 are built.

1. Take `origin/join/two` in once more, by one merge commit (`d883ece27` or later: Stock, HR's people, visits, the assistants, the commas). Seven files clash: `targets-screen.tsx` is gone here (what `join/two` changed in it, the comma's words of a target, goes onto the new page of targets); `shell/page.tsx` (this slice's wrapping of the header with what is new there); the page list, the help and Home's Inventory journey.
2. The kit's grid with its sides: look at the pages that came since (Stock, dispatch, HR's lists, the inbox, visits) at 400 and 320 px and with large text; none may be worse than before.
3. The suites on a fresh database of your slot, the build with `js-budget` (no limit raised), this slice's journeys, and the scores: none under 9. `report: vs-insight ready`. The lead reads the difference; no further review.

## Review

### 24-12-2026, seat 7 (lane 996, Opus 5.6 at high): the review

**One high finding, which holds the merge: F1. F2 is a one-line mend and should go with it.** Every figure tried agrees with its own second calculation, and no cost figure or margin reached anyone without its permission.

**What was judged.** The slice's own diff: `git merge-tree --write-tree ec89cccf5 b5176ecab` (tree `421afc164`, the shell and `main` as the slice took them in) against the head `43dd964cc`, without `docs/runs`: 153 files. The last code is `567a2bdea`. A merge with today's `origin/main` (`63a819c69`, `vs-shell` as #487) was tried without writing it: it conflicts in `inventory-report-stock-on-hand.png` (desktop-light), `help/targets.md`, `en.json`, `queries/sales/targets.ts` and `tests/spike/targets-explain.ts`. That is the prep's work.

**Findings**

| No. | Severity | Where | What is wrong, and when | How it is known | The mend |
|---|---|---|---|---|---|
| F1 | **High** | `components/targets/target-row.tsx:46,106`, `targets-grid.tsx:284` | The grid's four columns begin at 768 px, beside the menu, where there is no room for them. From 768 to about 960 px "0 so far" stands one letter under another, "No target" lies under the next box, and the words of kW sold run out of the page. With text at twice its size at 1280 px the boxes lie over each other (1,250 reads "1,2") and the page scrolls 138 px sideways. A tablet, half a window, or a 1366 px laptop at 150 % meets it. At 400 px with twice the text, "Leads qualified" runs into "0 so far". | Confirmed. Chromium at nine widths and with the root's text at 200 %: at 768 px 30 of 51 words stand under a box; at 820 and 900 px 41 of 51 are narrower than 25 px and 2 run past the page; at 1024 px it holds | Let the grid's own width decide, not the window's: a container query in rem, with the phone's rows until about 56rem. A picture at 820 px would keep it |
| F2 | Medium, one line | `components/reports/report-choices.tsx:107`, from `stock-report-page.tsx` (`backorders` has no choices) | Orders waiting for stock, on a phone, for whoever sees one company: a full-width button with no word on it, which opens an empty sheet. A screen reader says only "button". | Confirmed. Store Manager at 400 and 320 px, light and dark: axe `button-name`, and the picture. No journey audits this report on a phone | Draw no choices when there is no period and no list |
| F3 | Medium | `components/reports/leads-report.tsx:191`, `en.json` `figures.orders`, `figures.ordersValue` | Under "Shakti Supreme, 01-12-2026 to 24-12-2026", Orders and Value of orders are those **of the leads that came in** during these days, not the orders confirmed in them, and no line says so. An Executive reads 8 orders and ₹29,596.37 here, and 105 orders on Home and in Time to deliver orders for the same company and days. Of the orders that do have a lead, 9 were confirmed in those days (₹30,948.87); in Shakti Motor Pumps 8 against the report's 5. The count itself is right and is what `ad_roi` always gave. | Confirmed. The three pages read as the Executive, and the orders counted in the database | One note under the figures: these are the orders of the leads that came in during these days, whenever they were confirmed |
| F4 | Medium | `queries/reports/project-cycle.ts:102,167-189` | "Waiting there now" counts projects whenever they started, but a step is a row only when a project that started **in the chosen days** has it. So where projects wait now depends on the period. With Last month chosen for farmer pumps, 27 projects waiting at the site survey are nowhere on the page; on the 1st of a month, or in a company that started nothing, there is no table and the page says only that no projects started. | Confirmed. The second calculation lists the steps left out; the page of RCREF, where one project waits | Add the steps somebody waits at to the rows, with no days |
| F5 | Medium, **older** | `actions/targets.ts:36,52`, `app/(bos)/targets/page.tsx:82` | A manager of one company who leads a team in another, with both in view, opens Targets of the company they manage: no rows, and "You are not in a team yet. Ask an Executive to add you to one.", which is untrue. Choosing that company alone shows all 10 rows. `main` reads the same way; the slice mended this for the reports (`signedInIn()`) and left Targets. | Confirmed. The General Manager given a team lead's role in company 2, in the browser; and `targetsGrid()` as that person: 0 rows with both, 10 with one | `signedInIn(input.entityId)` in both actions, and the sentence chosen by that company's grants |
| F6 | Low | `app/(bos)/reports/[report]/page.tsx:43` | The tab's title names a report the person may not read, while the page says it was not found: a Team Lead at `/reports/project_cycle` reads "Days for each project step" in the tab. Decided above is that its name is not told. Job costs keep it to themselves. | Confirmed, as Team Lead, Store Manager and HR Admin | Ask `opensReport()` in `generateMetadata`, as job costs do |
| F7 | Low | `components/reports/standing-report.tsx:135` | "The oldest has waited 337 days" stands beside loans that are Paid out or Turned down, and beside completed and cancelled applications. Those wait for nobody. | Confirmed, by eye | A dash for the places that are an end |
| F8 | Low | `components/reports/period-report-page.tsx:191`, `job-tabs.tsx:48` | With no signal a choice of days keeps the page and says why, but a tab (Campaign, Caller, All jobs) leaves it for the browser's own error page. Every link of the app does so; here the tabs stand in the row of choices that says it does not. | Confirmed: `chrome-error://` after pressing Campaign | The same question of `navigator.onLine` on the tabs |
| F9 | Low | `components/reports/report-choices.tsx:211` with `report-page.tsx:47` | Pressing Choose dates puts the query's own bounds in the address: `&start=2026-12-01T00%3A00%3A00%2B05%3A30&end=...`. Nothing reads them; a link sent on carries them. | Confirmed, from the address | Hand on `from` and `to` alone |
| F10 | Low | `report-page.tsx:47`, `queries/reports/report-page.ts` | The days in the header, the figures and the earlier days each ask the clock for themselves. A page opened as midnight passes can name one day and count another. | Plausible, read only | Ask the clock once, and send the days |
| F11 | Low | `components/reports/jobs-report.tsx`, By business line and By engineer; the kit's `PlainTable` | At 820 px the table is cut exactly after "Material against budget", so it looks whole, and Other costs, Invoiced and Margin are out of sight. The builder names the same at 1024 px. | Confirmed, by eye | The kit's sign that more stands at the side, or rows that open, as the jobs have |
| F12 | Low | the library's rows, `find-report.tsx`; the Targets header | With twice the text at 1280 px a report's name has a column of about 65 px, a word to a line. On Targets a second line, 8 px wider than the page on each side, stands above the tabs' own; the drawing has one. | Confirmed, by eye | The kind of dates under the name when it is narrow; no line where tabs follow |

**A, the figures.** 400 made-up leads in each of companies 1 and 2 over 13 months, with leads on each side of midnight in India at the first and last day of months, of the financial year and of the comparison, and their quotes, orders, deliveries, projects with steps, loans, subsidy applications, budgets, costs and Tally invoices. A script worked every figure out again from the raw rows, in JavaScript and not in SQL, and compared it: **21,696 comparisons, none differs.**
- **For:** the Executive in companies 1, 2 and 4, a General Manager and Accounts in company 1, and two Team Leads in companies 1 and 2.
- **At eight moments:** now, the last and the first instant of a month and of the financial year, the first of a calendar year and of a day, and the last day of May, all by Indian time; and over seven choices of days, a single day and two whole financial years among them.
- **What was compared:** the totals and each row of leads and orders by source, campaign, caller and business line; quotes; delivery with its usual and slow days; every step and who waits there; loans; subsidies; each job's budget, material, margin and order in the list; the earlier days; and the leads' and adverts' files.
- **The pages the figures lead to:** each "waiting there now" against the Projects list, in the queries and in the browser (27, 6, 3, 6, 4 and 5); the first five jobs of each choice of days against the job costs list and their own sheets; Targets against the team's leaderboard for a day, a week and a month; orders confirmed this month against Home (105 and 10).
- **A month not closed** is set beside the same days of the month before, and says that those have had longer. **A company with nothing** says so in a sentence, with no figure made up.

**What a person may not see.** Job costs are refused to the General Manager in the query, on the page, in the title and in the library's page source. A company out of view is not found, on every report and on Targets. The library lists what each role reads: the Team Lead 4, the Store Manager 5, the General Manager 12, the HR Admin 1, the tele-caller a sentence and a way to Home. The one thing told is F6.

**B, the screens**, on a fresh database: 43 scenes at 1280, 400 and 320 px, light and dark, and again in light at 1280 and 400 px with twice the text (the scene that saves two targets worked only the first time, since the first save changed what the next ones found), beside the drawing opened in the same browser. axe finds nothing but F2; no page scrolls sideways at the usual text size; no error in the console. By keyboard every control is reached in its order with its ring to be seen, and the arrows change the days without losing the place. With no signal, a choice, a download and saving a target each say so and keep what is there. A box changed on Targets is asked about before a tab or the next month takes it.

| Screen | Score | What keeps it from 10 |
|---|---|---|
| The library | 9 | F6, and the narrow names at twice the text |
| Leads and orders | 8 | F3; on a phone four figures one under another put the chart on the second screen; a source does not open its leads yet (named above) |
| Quotes to orders | 9 | the same figures on a phone; the names of the bars take half the width |
| Time to deliver orders | 9 | the same |
| Project steps | 8 | F4; "Under a day" in the chart is 0 in the table under it |
| Customer loans, subsidy applications | 8 | F7; "20" with "20 of 33" under it says the same thing twice |
| Job costs against budget | 9 | F11; on a phone the first tab opens cut at its left edge |
| The five stock reports | 7 | F2; at 1280 px a long code breaks over two lines in a row made for one; an empty company is told "Nothing matches these filters" when none is set |
| Wrong dates; a report that did not open | 9 | on a phone the dates to mend are one press away |
| Targets | 6 | F1, F5; 9 at 1280 px and on a phone |

The differences from the drawing that the builder names are true, and each has its reason.

**Run here**
- `pnpm db:migrate` and `pnpm build`: pass.
- Journeys `reports margins targets inventory-home` in this VM's Chromium, desktop-light and phone, pictures not compared: 92 passed with the sign-ins.
- On the made-up rows: `report-pages`, `targets`, `margins`, `several-company-reads` 88 passed; `report-companies` 111; 32 unit tests of the grid, the sentences and the report parts.

**Read and found sound:** each report asks for its own grant before it reads; job costs ask for a person and both money grants; every read and write goes through `executeQuery()` and `executeCommand()`; no table, no migration, no new command; the old addresses keep their choices; words in `en.json`.

**Not checked**
- The three security suites whole, desktop-dark's journeys, the Linux pictures compared, Lighthouse, `js-budget`, a screen reader, a real phone.
- The page itself at midnight: the queries were given the moments, the page's own clock was not moved.
- The stock reports' quantities were not worked out a second time: the slice does not change those queries. Their pages were looked at and two files opened.
- Stock value, payments due and incentive statements, which the library links to and other slices own.
- `EXPLAIN` was not run again; the builder's figures were read.
- The merge with today's `main`.

**The slot's database** holds the made-up rows, some people of the tests and changed targets: the next journeys need a fresh one.

### 25-12-2026, seat 17 (lane 1100, Opus 5.6 at high): the check after the fix round

**It may merge, once the prep has made the two mends `main` asks for (below).** Nothing found is critical or high. F1 to F10 and F12 are closed; F11 is closed on the tables it named, and this round gave the same fault to one other table (N1). The lead's extra points are done but for the source that opens its leads. N1 and N2 are small and best go with the prep. This seat wrote neither the slice nor the first review, and judged the code of `6cf9e415f`.

**For the prep: `main` breaks this branch where git sees no conflict**
- `git merge-tree` with `origin/main` (`dc077ccf3`) has no conflict, but the merged tree fails its typecheck and 31 unit tests. All are in `main`'s new `apps/web/src/app/(bos)/home/links.test.ts:28,456`, which reads `REPORT_LIBRARY` of `screens/reports`; this slice took that away. With `REPORT_PATHS` and `opensReport()` of `screens/report-library` in its place (tried in a copy outside the repository) the file's 36 tests and the typecheck pass, so every link on the new Home still opens. The rest of the merged tree's unit tests pass: web 3,849, domain 4,583, and ui.
- `apps/web/e2e/reports.spec.ts:196` opens `/home`, and has to open `/home?view=figures`, as the builder says.

**Findings**

| No. | Severity | Where | What is wrong, and when | How it is known | The mend |
|---|---|---|---|---|---|
| N1 | Medium, **new** | `components/reports/delivery-report.tsx:38,141` | Time to deliver orders, beside the menu from 768 to 900 px: its table runs on inside itself (635 px in 539 at 820). It is cut exactly after Still open, so it looks whole, and "Oldest open, days" is out of sight; at 768 px "Still open" too. Nothing in the table takes the keyboard, so it cannot be moved by keys. The words "Under a day" in the cells made it wider: with 0 in their place it fits. | Confirmed. Chromium at 13 widths; axe `scrollable-region-focusable` at 820 px, light and dark. No journey opens this report at a tablet's width | `OpenRows` where it does not fit, as the leads and the jobs have, and the report added to the case at 820 px |
| N2 | Low, **new** | `en.json` `reportPages.notes.confirmed`, `confirmedLine`, `noneConfirmed`, `noneConfirmedLine`; `help/reports.md`; `queries/reports/leads-and-orders.ts:57` | The line under Orders says "as Home counts them" to the General Manager, the Project Manager and Accounts. Their Home shows no such count, here or on `main`: it stands in the Executive's part. The count is right and is one they may read. The builder's sentence, that whoever is shown no such count on Home is not shown the line, holds for the team lead only. | Confirmed. Both pages read as each role; `actions/home.ts` (`homeSales`, `homeSalesBySegment`) | Leave the four words out, and the clause in the help page |
| N3 | Low, older | the stock reports' tables | F11's fault, in the kit's grid. Stock on hand hides "Free", the figure it is opened for, to 860 px; Stock that has not moved hides "Days since" to 900 px and "No movement" to 1024 px. The names stand in three or four lines that touch the row's edges. The keyboard does move these. | Confirmed, at 13 widths and by eye | The kit's sign that more stands at the side, or fewer columns there: a follow-up |
| N4 | Low | `queries/reports/project-cycle.ts:220` | F4's rows go into the download of Days for each project step too: it now has steps where nobody of the chosen days stood, with nothing timed. The brief says "An export does not change". The file is then the page's, which is the better rule. The builder shows it only by the changed `reports-export.test.ts`. | Confirmed, from the test and the query | None; for the lead to know |
| N5 | Low, the shell's | the header of `components/shell/page.tsx`, on Targets | With something typed, "Save 8 changes" runs out of the page at 768 px with text at 150 % and at 1024 px with twice the text (48 and 55 px sideways); at 820 px with twice the text the title stands a letter to a line. The builder says that no part of Targets runs past the page. | Confirmed, four people, light and dark | The header's buttons wrap: a follow-up of the shell |

**A source that does not open its leads: the reason holds, but one part of it is not true.** `feat/vs-customers` has had the filter since 24-12-2026: `sourceId` and `campaign` in `packages/contracts/src/dto/lead-list.ts`, "set by the address alone, for a report". What is still missing is the days a lead came in, "no source", and a view of every state; without them the list is not what the row counts, which point 3 forbids. That slice's own report says the same. Leaving it out is right; what is left to build is less than the report says.

**The points**

| Point | Now | By what |
|---|---|---|
| F1 | Closed | The nine widths as four people, light and dark, untouched and typed in: no word under a box, none out of the page, no scrolling sideways. At 1280, 1360 and 1680 px with twice the text: the same. The case fails with the mend undone, by the builder's record; not repeated |
| F2 | Closed | Orders waiting for stock as the Store Manager at 400 and 320 px: no button, axe clean. Fault planted: its test fails |
| F3 | Closed, but N2 | The names say "from these leads"; the line and its link stand under the figures. The link leads to a page with the same count |
| F4 | Closed | Farmer pumps with January 2025 chosen: "No projects of this kind started in these days. 27 projects that started on other days wait at a step now.", and the row Site survey with its 27. Fault planted: its test fails |
| F5 | Closed | The General Manager made team lead in company 2, both in view: 10 rows in the company they manage, 6 in the other. Two faults planted: a test fails for each |
| F6 | Closed | Twelve addresses as eleven roles: whoever may not read a report has "Shakti Prime" in the tab, and the page's source is that of an address that does not exist |
| F7 | Closed | The code and `reports.test.tsx:477`; no loan or application of the seed is over, so not seen in the browser |
| F8 | Closed | Every tab of the leads, quotes, jobs and Targets with no signal, on a desktop and a phone, by press and by Enter: the page and its figures stay and the sentence comes. A choice of days or of a list goes back to what it was. With the signal back the tab works |
| F9 | Closed | Choose dates on four reports: `period`, `from` and `to`, and nothing else |
| F10 | Closed | See "The clock" |
| F11 | Closed for the jobs and the leads | All widths; N1 is the same fault in a table it did not name |
| F12 | Closed | Names keep their width at twice the text; Targets has one line above its tabs, and the header's own only once scrolled |
| "Under a day" | Done | Tables, figures and chart say the same; it made N1 |
| "Nothing matches these filters" | Done | Only with a filter set; an empty company is told what is not there, on each of the five |

**The figures this round changed,** worked out again in JavaScript from own rows in companies 1 and 2 (24 people with random changes of team, 5,200 calls, 1,000 orders, 520 projects; five moments, the ends of the calendar and the financial year among them): **3,642 comparisons, none differs.** With three rules broken on purpose in the calculation, 1,185 do.
- **Targets, 1,995:** each team and person for a day, a week and a month, as the Executive, the General Manager and four team leads, one of them a caller in the other company; 216 are of people who moved inside the period. Every figure is Home's own (`teamProgress()`).
- **In the browser too:** the seed's team whose people came and left within the month: 6 of 10 on Targets and on Home, and each person the same.
- **Orders confirmed, 977:** four roles, five choices of days, each business line; the same as Home's count and as Time to deliver orders. A team lead is told nothing.
- **Steps, 670:** who waits is the same whichever days are chosen, and 42 agree with the Projects list.

**Rights.** The line under Orders is read by the Executive, the General Manager, the Project Manager and Accounts, who may all read the company's leads; the team lead sees the sentence without a count or a link; the other six do not open the report. A team lead reads the work of their callers in their own team, and no other team's. `report-companies` passes (119).

**The clock.** The production server was run with its clock moved, on nine pages at the ends of November, December, February and March and on a plain day: standing on each side of midnight in India, and then passing it a thousand times as fast while the page was made. 495 pages; the header, the figures and the earlier days are always of one day. In two the oldest open order was a day older than beside it, as its 24 hours were full in that moment: an age, not a day of the report. The choices of days and the days before them, for each day from 25-12-2025 to 30-04-2028: 51,480 comparisons, none differs.

**What the merges of `main` brought.** Both were done again by git and compared, and `en.json` by its keys: nothing of `main` or of the slice is lost. The keys that are gone were taken away by the slice before, or by `main` itself.

**NFR-01 is met, and the year is no finding.** 50,000 leads, 100 runs each, no other heavy command running. The year by source as the Executive: 95th 207 ms as `app_user`, 201 as `app_reader`, longest 216. By campaign, caller and line at most 199. The orders confirmed 32. No read of the file is over 216. The builder's 311 to 390 were measured beside another browser.

**The screens:** 384 scenes at 1280, 820, 400 and 320 px, light and dark; 144 with twice the text at 1280, 820 and 400 px; Targets 288 more. axe finds nothing but N1; no error in the console; no page scrolls sideways at the usual text size. By keyboard, five pages at 1280 and 820 px: each control in its order, each with its ring.

| Screen | Before | Now | What keeps it from 10 |
|---|---|---|---|
| The library | 9 | 10 | |
| Leads and orders | 8 | 9 | N2; on a phone four figures one under another before the chart; a source does not open its leads |
| Quotes to orders | 9 | 9 | the same figures on a phone |
| Time to deliver orders | 9 | 8 | N1; 9 at the other widths |
| Project steps | 8 | 9 | a step only waited at says "None yet" twice beside its one figure |
| Customer loans, subsidy applications | 8 | 9 | "3" with "3 of 3" under it says the same thing twice |
| Job costs against budget | 9 | 9 | on a phone the fourth tab is cut at the edge |
| The five stock reports | 7 | 8 | N3; at 1280 px a long code still breaks over two lines in a row made for one |
| Wrong dates; a report that did not open | 9 | 9 | on a phone the dates to mend are one press away |
| Targets | 6 | 9 | N5 |

**Run here,** on `6cf9e415f`
- `report-pages`, `reports`, `reader-parity`, `reports-export`, `targets`, `home`: 122 passed; `report-companies`: 119; `pnpm build`: passes.
- Journeys `reports`, `targets`, `margins`, `inventory-home`, each project on its own new database, no second try, pictures not compared: light 70 passed; dark 69 and phone 69 passed, 1 skipped each.
- Eleven faults planted one at a time and put back, for F2, F3 (two), F4, F5 (two), F6, F8, F9 and F10 (two): each fails its own test.

**Not repeated exactly.** The first review's rows are not kept, so the figures stand on new ones; its 105 orders against 8 are 98 against 3 here.

**Not checked**
- The three security suites whole, the lint, `js-budget`, Lighthouse, the Linux pictures, a screen reader, a real phone: the builder's results were read.
- The other seven files of journeys the builder ran.
- The kit's lost sentence in a page's first 1.5 seconds: read, outside this slice.
- The merged tree in a browser: only its typecheck and unit tests ran.
