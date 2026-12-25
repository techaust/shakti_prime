# Home of the six roles whose work is stock, visits, money and people (vs-home-work)

| | |
|---|---|
| Branch | `feat/vs-home-work` on GitHub, from `main` after `vs-home` has merged |
| Runs on | a seat of the push from 23-12-2026 |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): reads inside one company at a time, and no new write. It becomes A if any read is made to cross companies in one statement |
| Usage | moved whole out of [vs-home](vs-home.md) on 23-12-2026, Opus 5.6 at high; the early check on seat 1 (lane 881), Opus 5.6 at high, 24-12-2026; the screens on seat 1 (lane 952), then Opus 5.6 at high, seat 20 (lane 1099), 25-12-2026 |
| State | done on `main` at `7044118d4`: the six homes are looked at and scored 9 or more, and every check of this slice has passed; the pictures are to be made |
| Next step | the lead answers the three questions on *Not in yet*; once Visits, Projects, Stock, Buying and Sales are on `main`, a lane takes `main` in and the placeholder migrations go; then the pictures and the review |

## Brief
This is Part B of the brief of [vs-home](vs-home.md), moved here as it stood. It builds the homes of the Store Manager, the Inventory Manager, the Project Manager, the Field Engineer, Accounts and HR on that slice's frame. Its points keep their numbers, 13 to 19, and its reads theirs. Points 1 to 8 (the frame), the table of the reads that exist (E1 to E26), "Where a line opens", "What the drawing shows and the product cannot do", the shared rules and the review checklist are in `vs-home.md` and hold here too. Where this brief says otherwise, [the borders between the briefs](visual-borders.md) hold: section 3 there gives several of the reads below to another slice, and this one imports them.

### Part B: the homes of the work

13. **Store Manager** (`HOME.S`; today only the menu's copy, F2).
    - *Changes:* the main action is Add a walk-in customer. The day line has Left, To leave, Coming in and Callbacks. "Your customers" shows a callback, a quote that ends and goods ready to be collected. "Goods going out" and "Goods coming in" are two plain tables. "Running low" shows items under their level, and the open stock count shows how far it is.
    - *Kit:* day line, plain table, list of things to do.
    - *Rights:* the Store Manager reads stock and records counts but sends no goods, so no Send button.
    - *Reads:* E12; missing M1, M3 (own quotes that end), M13, M14, M15, M16.

14. **Inventory Manager** (`HOME.I`; today 17 figures).
    - *Changes:* the title counts the dispatches to pick and the main action opens the oldest. The day line has Left, To leave, E-way bills and Coming in. "Needs you" has the missing e-way bill number, goods ready to leave (Send), late purchase orders, purchase orders to approve, a count to check and warranty claims that wait for the supplier. "To pick" is oldest first. Then Running low and Not moving. A figure that is zero is left out; the whole set stays at `/inventory`.
    - *Kit:* as for the Store Manager.
    - *Rights:* they approve a purchase order only below `poApprovalFromRupees` (`packages/domain/src/workshop-defaults.ts:618`); above it the row says an Executive approves.
    - *Reads:* E12, E14; missing M10, M13 to M16. Not moving is `noMovementDays`, 180 today (`workshop-defaults.ts:550`), not the drawing's 90.

15. **Project Manager** (`HOME.P`; today only the menu's copy).
    - *Changes:* the title counts the visits and the clashes; the main action is Book a visit. The day line has one lane an engineer, with leave. "Needs you" has clashes, projects past their days, projects with no visit (Book), quality checks to sign off, papers ready to send and papers not filed. Then tomorrow's visits, the subsidy projects by stage as bars, and the team.
    - *Kit:* day line, list of things to do, bar chart.
    - *Reads:* E16, E17, E19, E20; missing M6, M8, M17.
    - A clash names the two visits and opens the schedule on that day; it never says who is free.

16. **Field Engineer** (`HOME.F`; today only the menu's copy). The engineer works in the field app; this page is short.
    - *Changes:* the title is the visit of this hour and until when; the main action is Open this job. The day line has Visits and At work. "What this job needs" has the goods and the checks as plain facts with no button, and says they are filled in the field app. Then the next visits, this month's attendance and their own claims.
    - *Kit:* day line, label-and-value list, plain list.
    - *Reads:* E21, E22; missing M18.

17. **Accounts** (`HOME.A`; today dealer credit alone, F8).
    - *Changes:* the day line has E-way bills, Reminders and Tally. "Needs you" has the missing e-way bill number (the main action), payments in Tally with no order (Match), Tally records that were held back (Check), claims to check and approved claims to pay, each with its count and sum. "Who to ask first" is a table of payments past their date, oldest first: customer, order and due date, days late, last reminder, amount. Then Money to come in, Dealers over their limit and Month end.
    - *Kit:* day line, list of things to do, plain table, bar chart, figure.
    - *Reads:* E19, E23, E24, E26; missing M11, M13, M19 to M22 (M22 is E15 with its names).
    - No "Record a payment": payments come from Tally, which stays read-only.

18. **HR** (`HOME.H`; today only the menu's copy).
    - *Changes:* the title counts the people who wait for an answer. The day line has At work, Not in yet and On leave. "Waits for you" has each leave asked for with its dates, the days left and who else is away then, the corrections asked for and the check-ins away from a site. "Not in yet" is a table: person, role, company, when the shift began. Then Month end.
    - *Kit:* day line, list of things to do, plain table.
    - *Reads:* E18, E25, E26; missing M8, M23.
    - Sickness and other reasons for leave are not shown on Home, only that the person is away.

19. **What Part B closes.** The shortcuts and `home.hint.*` go for everyone; a person whose role has no home (none today) sees the quiet state. The menu is the one way to every screen.

### The reads that are missing
As in `vs-home.md`: each under the person's own rights and row security, with its tests and its plan at volume. M1, M3, M6, M8, M10, M11, M13 and M18 are built by `vs-home` and serve this slice too.

| | What is missing | For | What it reads, its index and its cost |
|---|---|---|---|
| M14 | Purchase orders expected today, soon or late, with what they bring | S, I | by `purchase_orders_entity_state_idx` over the open states, then the day; at most 10 rows. "Late" is `overdueAfterDays`, 7 days after the expected day (`workshop-defaults.ts:620`); before that it says "expected on", never "late" |
| M15 | The items lowest against their level, with both figures | S, I | `belowReorder` (`inventory/reports.ts:110`) sums the balances of each reorder rule; at most 3 rows and a count. Bounded by the rules, not the items |
| M16 | How far the open stock count is | S, I | counted lines of all lines for the counts not posted (`stock_counts_state_idx`); a counter must still not see the expected quantities, so only the two numbers |
| M17 | Quality checks waiting for a sign-off, for a company | P | only a project's own exist (`projects/qc-queries.ts:38`), and `qc_inspections` has no index by company (`schema/project-qc.ts:112-117`): I3; at most 3 rows and a count |
| M19 | Who to ask first | A | payments past their date, oldest first, with order, customer, days late and the last reminder: `payment_milestones_open_due_idx`, then `payment_reminders` by the payment's unique key; at most 5 rows |
| M20 | Reminders sent today | A | `payment_reminders` has no index by company and day (`schema/payment-reminders.ts:72-77`): I4; one count |
| M21 | The sums of claims to check, claims to pay and payments in Tally with no order | A | one sum beside each count E19 and E23 already make; claims by `expense_claims_state_idx`. A purchase's amount only with `procurement.rate.read`, so the sum is of receipts only |
| M22 | Dealers over their limit by name, limit and what they owe | A | E15 already works each one out and keeps only the count (`home/home.ts:304`): return at most 3 with it. No new cost |
| M23 | Who else is away on the days a leave asks for | H, and G and T on their leave rows | approved leave of the same company that overlaps the days, at most 3 names a request: `leave_requests_employee_idx` by the company's people. **Open:** whether an index by company and day is needed; the plan decides |

**Who builds which**, by [visual-borders §3](visual-borders.md#asked-for-by-more-than-one): M15 and M16 come from `stock`, M21 from `money`, M22 from `prices`, M23 from `people`; M14 follows the rule of `buying`, and M19 takes the first five of the page of `money`. This slice builds M14, M17, M19 and M20.

**Indexes** (one generated migration; no table, no policy). I3 `qc_inspections (entity_id, submitted_at)` where submitted. I4 `payment_reminders (entity_id, reminded_on)`. Each is made only if its plan at volume shows it is needed.

### Files owned
One new file a role in `apps/web/src/components/home/`, `apps/web/src/actions/` and `packages/domain/src/queries/home/`, `apps/web/e2e/home-work.spec.ts`, its own lines in the table of roles and of kinds, one migration.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-home-work <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-home-work blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 24-12-2026, seat 1: early check
Opus 5.6 at high. Reads, counts and their tests only: no screen, no command, no table, no policy, no definer and no migration of this slice's own. It stays Tier B: every read refuses a request over more than one company (`oneCompany()`), so none crosses companies in one statement.

**Branches taken in,** each by a merge commit with a typecheck after it. Each migration stands once, the journal's times rise, `db:generate` reports no change, and no two branches redefine one function.

| Branch | At | Migrations here | Why |
|---|---|---|---|
| `feat/vs-people` | `7b340aad0` | 0466 to 0468 | M23, the attendance to decide; it holds the reads of `feat/vs-money` (M19, M21, Tally's counts), whose later commits were tests alone, so that branch was not taken by itself |
| `feat/vs-projects` | `f95f9a274` | 0469, 0470 | the stages, the rule of what a project waits for |
| `feat/vs-visits` | `4b1946ef2` | none more | the queue of checks, approvals and papers (M17's rule); the schedule's count |
| `feat/vs-prices` | `712116dab` | 0471 to 0473 | M22, the dealers' positions. Its typing of price lists was still being mended |
| `feat/vs-buying` | `c0538e208` | 0474, 0475 | M14's rule |
| `feat/vs-stock` | `c829f41df` | 0476, 0477 | M15, M16, the dispatches with what holds them |
| `feat/vs-home` | `bc16c5719`, `87398edc9` | none | this slice's frame, as its review began |
| `main` | `b5176ecab` | to 0465, its own | the tests that a used database failed, and one that `fu-calls-lists` needed |

The areas moved on while this was built; their later commits are not here.

**What two branches said differently,** mended here so that the whole compiles and its tests pass, for the area to look at when the second of them merges:
- *An item an undone import took out of sale* (`fu-calls-lists` through `vs-buying`) could be kept out in the item's sheet, which `vs-prices` replaced by a page: the page has it now (`ItemUndone` in `catalogue/record-more.tsx`), with the same test.
- *A serial counted in another bin than the records had it* (`fu-stock-lists`) was said in the review screen `vs-stock` rewrote: the new review says it (`found` in `screens/stock-counts.ts`), with the test's cases moved there. **Its journey** (`e2e/stock-counts.spec.ts`, "of a bin holding a unit the records have in another") still walks through the old counting screen and will fail: `vs-stock` rewrites it when it takes that line.
- *The list of reads over several companies* (`several-company-reads.ts`) did not know the reads of `vs-buying`, `vs-prices` and `vs-stock`: each stands there now under the reason that is true of it, three of the stock's under the one for reads that name a customer by the order's own rule. The two ids an undone import leaves (`archived_by_import`) are decided in the test of joined customers, as on `main`.
- The errors of `vs-stock`'s screens now come from the one file of error sentences (`FailureWords`, the arrival's photo).

**Built** (19 reads, exported from `@shakti/domain`; contracts in `packages/contracts/src/dto/home-work.ts` and twelve kinds in `home-day.ts`)

| File in `queries/home/` | Reads |
|---|---|
| `inventory.ts` | `homeGoodsIn` (**M14**), `homeDispatchesToSend`, `homeCountsToCheck`, `homeClaimsAtSupplier` |
| `project-manager.ts` | `homeChecksToSign` (**M17**), `homeApprovalsToSend`, `homePapersToFile`, `homeVisitsToBook`, `homeSchedule` |
| `engineer.ts` | `homeJob` |
| `accounts.ts` | `homeWhoToAsk` (**M19**), `homeMoneyWork` (**M20**, M21), `homeTallyUnmatched`, `homeTallyHeld`, `homeClaimsToPay`, `homeDealersOverLimit` (M22) |
| `hr.ts` | `homeLeaveAsked` (M23), `homeAttendanceToDecide`, `homeRolesOf` |
| `area-list.ts` | a waiting line that is an area's own list: its count, rows and cursor go through |

Called as they are, with no wrapper: `listRunningLow` (M15), `listCountWork` (M16), `listDispatchWork`, `readInventoryHome`, `readProjectBoard`, `readMyAttendanceMonth`, `getMyExpenses`, `readTallyWorkCounts`, `readTallyLastRead`, `listIncentiveMonths`, `listSalarySheets`.

In `apps/web` only the table of kinds: the twelve new kinds in `screens/home-waiting.ts` with their address, button and grant, their sentences in `en.json`, and their tests. No role's home names them yet (`KINDS_OF_SECTION`, `DAY_SECTIONS`): that comes with the screens.

**Every line of the six homes, its read and the list it opens.** `co` is `company=<id>`; *same* is proved by a test in `tests/queries/home-work.test.ts` for the same person on the same data, unless the row says otherwise.

| Home and line | Read | Opens | Counts the same? |
|---|---|---|---|
| **S, I** To leave | `homeDispatches` | `/inventory/dispatch?co&view=to_do&kind=ready` | same |
| S, I Left | `homeDispatches` | each mark its dispatch | a day's; no list of a day |
| S, I Coming in, Goods coming in | `homeGoodsIn` | `/procurement/orders?co&view=due` | same count, rows and order; the tab counts no further than a hundred |
| S Callbacks; a late one; a quote that ends today | `homeCallbacks`, `homeQuotesToday` | the lead; `/home?list=` | one read (tests of `vs-home`) |
| S Goods to be collected | `homeDispatchesToCollect` | `/home?list=dispatches_to_collect` | one read; the area has no such filter |
| S Goods going out | `listDispatchWork` | `/inventory/dispatch?co&view=to_do&kind=ready` | the list itself |
| S, I Running low | `listRunningLow` | `/inventory/stock?co&view=low` | the list itself. **Differs** from the figure on `/inventory`, finding 1 |
| S The open stock count | `listCountWork` | the count; `/inventory/counts?co&view=open` | the list itself |
| **I** Title, To pick | `readInventoryHome` (`toPick`), `listDispatchWork` | `/inventory/dispatch?co&view=to_do&kind=to_pick` | same |
| I E-way bill missing | `homeDispatchesWithoutEway` | `/home?list=dispatches_without_eway` | same as the rows the list holds back for it; no filter |
| I May leave (Send) | `homeDispatchesToSend` | `/home?list=dispatches_to_send` | the rows of the list with nothing held; the list also has those held |
| I Late purchase orders; to approve | `homePurchaseOrdersLate`, `homePurchaseOrdersToApprove` | the stock report, as `vs-home` has it; Buying's `/procurement/orders?co&view=attention&only=late`, `&only=approve` holds the same | same, both lists |
| I Counts to check | `homeCountsToCheck` | `/inventory/counts?co&view=open&state=review` | same |
| I Warranty claims | `homeClaimsAtSupplier` | `/inventory/warranty?co&state=rma_raised` | same |
| I Not moving | `readInventoryHome` (`noMovement`) | `/inventory/reports/ageing?co&noMovement=1` | same |
| **P** Title, lanes, clashes, tomorrow | `homeSchedule` | `/projects/schedule?co&tab=day&day=` | same visits, same marks, and the clashes its band counts: those not over yet. `homeVisits` **differs**, finding 2 |
| P Late projects | `homeLateProjects` | `/home?list=projects_late` | the same projects the lists call late; *Needs attention* holds more |
| P No visit booked | `homeVisitsToBook` | `/projects/schedule?co`, beside the day's visits | same up to 100, finding 3 |
| P Checks to sign | `homeChecksToSign` | `/projects/approvals?kind=check&co` | the list itself |
| P Subsidy papers to send | `homeApprovalsToSend` | `/projects/approvals?kind=approval&co` | the list itself, those sent back included |
| P Papers not filed | `homePapersToFile` | `/projects/approvals?kind=paper&co` | the list itself |
| P Subsidy by stage | `readProjectBoard` lanes | `/projects?co&view=going&flow=surya_ghar&step=` | same |
| P Claims; the team | `homeClaimsToCheck`; `homePeople` | `/finance/expenses?co&view=waiting`; the attendance of the day | same (claims, for Accounts); **differs**, finding 4 |
| **F** Title, Visits, Next | `homeOwnVisits` | each its project | no list |
| F At work, the month | `readMyAttendanceMonth` | `/my-work/attendance` | the list itself |
| F What the job needs | `homeJob` | nothing | no button |
| F Own claims | `getMyExpenses` | `/my-work/claims` | the list itself |
| **A** E-way bill missing | as I | as I | as I |
| A Reminders; Tally's last read | `homeMoneyWork`; `readTallyLastRead` | nothing | no list of a day's reminders |
| A Tally records with no order | `homeTallyUnmatched` | `/finance/reconciliation?co` | same, and the tab's number |
| A Tally held back | `homeTallyHeld` | `/tally-checks?co` | same, and the tab's number |
| A Claims to check; to pay | `homeClaimsToCheck`, `homeClaimsToPay`, sums `homeMoneyWork` | `/finance/expenses?co&view=waiting`; `&view=approved` | same, count and sum |
| A Who to ask first | `homeWhoToAsk` | the customer, `/finance/ageing/<id>`; `/home?list=customers_past_due` | the first five of *All*; finding 5 |
| A Money to come in | `homePastDue` | `/home?list=customers_past_due` | same count and sum as Payments due says in its band |
| A Dealers over their limit | `homeDealersOverLimit` | `/dealer-credit/<company>/<dealer>`; `/home?list=dealers_over_limit` | the same dealers, in the same order; finding 5 |
| A Month end | `readTallyWorkCounts`, `listSalarySheets` | `/finance/stock-valuation?co`; the salary sheets | the list itself; not tested here |
| **H** Title | the leave and the attendance added up | | |
| H Leave to decide | `homeLeaveAsked` | `/hr/leave` | same rows, days, days left and who is away |
| H Corrections, check-ins | `homeAttendanceToDecide` | `/hr/attendance/team?co&view=decide` | the list itself, both kinds in one count |
| H At work, On leave, Not in yet | `homePeople`, `homeRolesOf` | `/hr/attendance/team?co&view=day&date=`; `/home?list=people_not_in` | **differs**, finding 4 |
| H Month end | `listIncentiveMonths`, `listSalarySheets` | their pages | the list itself; not tested here |

**Where a line and a list count differently**
1. *Running low* (`vs-stock`). Stock › Running low counts items, those an order waits for without any rule included; the figure *Below the reorder level* on `/inventory` counts rules, an item once a hub. Home takes the list's. Two numbers for one thing stay in the product until the area makes the figure the list's.
2. *Visits today* (`vs-home`). `homeVisits()` counts visits confirmed and done; the schedule it opens also shows the times kept and not confirmed. The Project Manager's page takes the schedule's own (`homeSchedule()`); the General Manager's and the Executive's line on `feat/vs-home` counts fewer than the page.
3. *No visit booked* (`vs-visits`). The queue lists a hundred at most, its tab counts all. Home says the tab's number.
4. *The day's people* (`vs-people`). For today, Attendance's day says nothing of who is on leave or has the day off: until the day closes `classifyAttendanceDay()` answers `not_due` for whoever has not come in, and the page counts them all as not in, with those whose shift starts later or who have no shift. Home tells them apart (`homePeople()`). In the test's day the page has nobody on leave where one is. So Home's *Not in yet* opens Home's own list, and *At work* and *On leave* open a page with other numbers. **For `vs-people`:** a person on leave today should be away today.
5. *Payments due* and *Dealer credit* (`vs-money`, `vs-prices`) have no tab that holds just these. *All* also holds money not yet due; *Needs attention* also holds dealers who are late, held or without a limit. Home shows its own list of them; a filter in the area would give the line the area's address.

**Tests**
- `tests/queries/home-work.test.ts`, 72 tests over the fixture `home-work-fixture.ts` made in two companies beside `seedHomeDay()`. *By role:* every read over all 11 staff roles, two assistants and the workers. *By company:* two at once and none at all are refused before anything is read, a company of no role is refused, the other company's rows never show, a person with another role in each gets each one's answer, and an empty company is answered with nothing. *By line:* the table above. *Pages:* each new kind walked one row at a time gives the list its count promises. *Both pools:* the same answer as `app_reader`.
- **What must not show:** no expected quantity and no difference to who counts; no rate or amount beside goods coming in; a purchase's amount in Tally nowhere, and not in the sum; neither the kind of a leave nor its note, nor a correction's reason, nor why somebody is away from the schedule.
- They were written after the code, so they were not seen to fail first. Instead twelve single changes to the reads were tried; ten were caught at once, and the two that were not (who is not late yet, a visit with one clash) got the rows that catch them.
- `reader-parity.test.ts`: the 19 reads added. `home-waiting.test.ts`: the address of each kind for one company and for several, one record's page, and the button only with its grant.

**Plans at volume** (`home-explain.ts --work --indexes`, 24-12-2026, everything in memory; each read for one company of four, beside `vs-home`'s rows: 46,000 checks, 186,000 reminders, 100,000 records of Tally, 243,000 count lines, 16,000 balances and 3,200 rules, 4,000 rooftops, 12,000 papers, in all)

| Read | p50 `app_user` | p50 `app_reader` | The dearest statement |
|---|---|---|---|
| `homeGoodsIn` (M14) | 9.5 ms | 8.7 ms | 1.1 ms, 60 orders by `purchase_orders_entity_state_idx` |
| `listDispatchWork`, ready | 67.8 | 68.4 | the area's; about 47 ms of it planning the policies |
| `listRunningLow` (M15) | 21.7 | 21.9 | the area's; 16.7 ms, 800 rules |
| `listCountWork` (M16) | 5.9 | 6.2 | 1.2 ms |
| `homeDispatchesToSend` | 49.5 | 50.0 | 40 ready; about 29 ms planning the policies |
| `homeCountsToCheck` | 16.9 | 16.8 | 9.7 ms, the review's 400 lines |
| `homeClaimsAtSupplier` | 3.1 | 3.3 | `warranty_claims_list_idx` |
| `readInventoryHome`, two figures | 21.3 | 19.8 | the area's; 5,000 items |
| `homeSchedule` | 13.5 | 11.7 | 1.3 ms, seven statements |
| `homeVisitsToBook` | 24.0 | 23.2 | 8.1 and 6.3 ms, the queue and its count |
| `homeChecksToSign` (M17) | 9.4 | 9.7 | 1.7 ms: the 450 projects under way, then `qc_inspections_project_idx` |
| `homeApprovalsToSend`, `homePapersToFile` | 9.5, 10.4 | 9.6, 10.2 | 2.4, 2.7 ms |
| `readProjectBoard`, the stages | 84.3 | 74.6 | the area's; 45.2 ms |
| `homeJob` | 17.9 | 17.3 | 1.3 ms; fifteen statements, ten of them one a step for its checklist (`getProjectQc()`) |
| `homeTallyUnmatched`, `homeTallyHeld` | 2.6, 1.9 | 2.6, 1.8 | `tally_vouchers_queue_idx`, `tally_snapshots_held_idx` |
| `homeClaimsToPay` | 6.6 | 6.3 | 1,940 claims by `expense_claims_state_idx` |
| `homeWhoToAsk` (M19) | 25.4 | 25.2 | 17.6 ms, the area's statement, 1,299 payments by `payment_milestones_open_due_idx` |
| `homeMoneyWork` (M20, M21) | 14.4 | 14.7 | 7.3 ms, the receipts and today's reminders |
| `homeDealersOverLimit` (M22) | 14.5 | 13.6 | 6.5 ms, 300 dealers in one call |
| `homeLeaveAsked` (M23) | 6.6 | 6.3 | 0.5 ms, all 1,805 leaves of the company |
| `homeAttendanceToDecide` | 10.8 | 9.8 | 3.7 ms, `attendance_events_review_queue_idx` |
| `homeRolesOf` | 1.9 | 1.9 | |

**The indexes: none made (lead to confirm), as `vs-home` did with I1 and I2.** With I3 the checks' statement falls from 1.7 to 1.0 ms and the read stays the same (9.4 and 9.2 ms). With I4 the statement with the reminders falls from 7.3 to 3.6 ms, the read from 14.4 to 9.6 ms. Without I4 the day's reminders are found through `payment_reminders_milestone_day_unique`, whose second column the day is, over all companies, so this statement grows with their history; at two years it does not need it. M23 needs no index by days.

**Checks,** on the code as it is here unless a row says otherwise

| Check | Result |
|---|---|
| `pnpm test:security`, whole, run by the lead on `d969f3726`, on a new database, not from the cache, ended 12:01 UTC on 24-12-2026 | **green**: db 3,978 passed (123 files); domain 4,161 passed (234 files); web 960 passed, 3 skipped (83 files). The four failures of the domain suite and the one of web that this slot's used database had shown before `main` was taken in did not come again |
| Typecheck; `pnpm lint`, whole; `pnpm format:check`; `pnpm copy-lint` | passed |
| Unit tests | contracts 382, db 249, domain 4,648 and web 3,900 passed, 1 skipped |
| `pnpm build` | passed, before `main` was taken in |
| `js-budget`, before `main` was taken in | `/home` 183.6 of 185 kB. **Over, by the areas meeting and not by this slice:** `/customers/[accountId]` 193.2 of 193, `/projects` 193.2 of 192, `/procurement/orders/[id]/edit` 188.0 of 188 |
| `check-doc-links.py` | one, `fu-label-files.md`, which came with the line |

**Not run:** the journeys and pictures (no screen; and the one journey named above); the reads by several people at once.

**Questions for the lead**
1. No I3 and no I4: confirmed? The read with the day's reminders grows with the history of all companies; two years of it does not need the index.
2. Should `homeVisits()` of `vs-home` count what the schedule shows, so that the General Manager's and the Executive's number is the page's (finding 2)?
3. Will `vs-people` show leave taken today as away on the day itself (finding 4)?
4. Should Home's two lines of purchase orders open Buying's list and not the stock report? Both hold the same rows, and Buying's is where the person acts. The addresses of `vs-home` stand as they were.

**Assumptions**
- *Goods coming in* are the orders sent and not whole, Buying's *Due in*; one approved and not sent is work for whoever sends it, and is late among the late ones only. A receipt that was reversed is not on the day's line.
- *May leave* is only for who sends goods: a reader of the stock is not told of every hold, so for them more would seem free. The Store Manager's table shows what each waits for as far as they may know, and no button.
- *Who to ask first* gives all a customer owes, a part not yet due included, as the page it opens does; the sum that is past due is the line's own.
- A clash is counted as the schedule's band counts it, by the visit: two visits at once are two. The title says "2 visits clash", not "1 clash".
- *Records in Tally*, not *payments*: the queue holds sales, credit notes, purchases and records gone from Tally too. Only receipts are added up.
- *Reminders sent today* are those put in the queue today; whether each was delivered is not said.
- The role of who is not in yet is the one held in the company for signing in; someone on the staff who does not sign in has none.

**For the screens:** the day line's lanes for goods coming in, reminders, Tally, at work and leave; the Store Manager's customers; the sums beside the claims; `differ` beside a count; the six homes' kinds and sections.

### 24-12-2026, the lead: the early check is approved; the screens are open

Nineteen reads, each held against the list it opens: this is how a number earns its place. **Answers:** 1. Confirmed, no I3 and no I4. 2. Yes, `homeVisits()` counts what the schedule shows; `feat/vs-home` gets it in its round. 3. Yes: `feat/vs-people` mends it now (its finding 1); hold *Not in yet* against it once it is in. 4. Yes, Buying's list. 5. Home's own list stands for these two. Finding 1 goes to `feat/vs-stock`: the figure on `/inventory` becomes the list's.

**The screens of the six roles now,** on `feat/vs-home`'s frame. The rulings on its review hold here too (its run file, the lead's last answer): *Needs you* first on a phone, few marks a person, every period with a target, only the companies whose section names a kind, columns by the room there is. The callers' and rows' short form comes with `feat/vs-kit-rows`. The mends of what two branches said differently stay here: say them in the report by branch, the lead takes them to the joins. The bar is 9 for every home.

### 24-12-2026, seat 1 (lane 1004): alive, 16:44 UTC

The account's 5-hour limit stopped both of this seat's agents until 15:50 UTC; they go on now, and nothing is lost. Lane 952, the six homes: their screens stand and their journeys passed on the computer; next are the phone, the rounds of vs-home and vs-people as they are reported, and the whole suite on a fresh database. It waits for nothing. Lane 880, the review of vs-sales' screens: the app is built and seeded and the drawing's pictures are made; the findings are not written yet. It waits for nothing. Lane 985 was stopped as asked; what it had begun (N1, N2, N4) is on `rescue/seat-1-vs-settings-people`, unfinished.

### 24-12-2026, seat 1: the screens stand; the whole suite and an empty database are asked for (18:35 UTC)

The six homes are on the page and in their journeys, and every check that needs no database has passed on this commit. **Taken in, once each:** `feat/vs-kit-rows` (`786c191b8`, later its review's mends, `86346fe80` and `19c033ca7`), `feat/vs-home` (its fix round, then its reported round, `22b032d6d`), and `feat/vs-visits` (`61116126e`), which was not named: it holds `main` up to #488 with the schedule and the projects already mended against it, so I did not mend them a second time. The areas' own migrations stand after it, 0477 to 0483. **Not taken in:** `feat/vs-people`, whose lane is still at work, and the end of `feat/vs-kit-rows` (`1ce98f083`): what is new there is #489 and `fu-small-ones`, which change the old dispatch page and the old visit form, and those are for `feat/vs-stock` and `feat/vs-visits` to carry over.

| Check | Result |
|---|---|
| Typecheck, whole lint, `format:check`, copy lint | passed |
| Unit tests | contracts 382, db 249, domain 4,663, ui 272, tokens 218, copy-lint 20, voice 51, voice-agent 72, field 591, tally-connector 151 (1 skipped); web 4,044 (1 skipped) and one failure, words nobody says that a merge had brought back, mended and that test run again |
| Build; `js-budget` | passed; `/home` 183.9 of 185 kB. Five others are over, by the areas meeting (the final report says whose) |
| On the slot's database before the last merges | `home-day` and `home-work` of the domain, 166 passed; of the web, 56 passed; the six journeys on the computer |

Next: `pnpm test:security` whole on an empty database (54332 holds the migrations under their old numbers), then the journeys on another.

### 25-12-2026, the lead: what GitHub's run says, and the order

Run `51644778669`, every suite on its own empty database: db and web passed; domain 4,232 of 4,233, the one being `several-company-reads.test.ts`: a read of rows a team decides is not in its list, or not read company by company. That one is yours or came with an area; name whose in the report and put it right here.

**The journeys** hold several areas that are not on `main` yet, so most of their pictures and texts belong to those. Yours to look at: `home.spec.ts` in three cases that fail at something else than a picture: the General Manager's "Goods from Sambhar Cables are late" (line 241), the Executive's "₹2,85,500" (340), and the table by company (374). If they fall because another area moved the seed, say which.

**The order from here:** this branch merges after Home, Visits, Projects, Stock, Buying, Money and People, whose lists and counts it opens. So do not chase the page sizes of others, nor their pictures. Mend what is yours, report `vs-home-work done` for the screens as they stand, and take the areas in once more when they are on `main`. The five pages over their size by some hundred bytes (kits, an order, two of Buying, Projects) are the areas'; `feat/vs-shell-panels` gives 2 to 4 kB back to several of them.

### 25-12-2026, the lead: Home is on `main`

#493 is merged. Take `main` in first: `homeReach()` in `screens/menu-access.ts` decides every link of Home (a page opens only where the grant is held in every company viewed), `ScreenLink` is the small part for it, and `links.test.ts` walks every address: your six homes join both. `Columns` in `home/page.tsx` has the forms `own`, `steers` and `lead`; use them, and add one only where none fits.

### 25-12-2026, seat 20 (lane 1099): done, the six homes looked at, mended and scored

`main` is in at `7044118d4` (`0094d87bc`). All six homes were looked at on the production build and stand at 9 or more. 666 journeys passed on the build of `8ba06fe6e`, the sign-ins counted, and one failed, the Project Manager's on a phone: three links too low for a finger, mended in `a398a90cf`. On the build of that commit the journeys of the six homes pass on all three projects.

**The scores,** mine, by the checklist of `visual-build.md`. Item 7 is held as far as `js-budget` goes: Lighthouse was not run. Item 8 is held but for the pictures, which are not made.

| Home | Score | What keeps it from 10 | Whose |
|---|---|---|---|
| Store Manager | 9.2 | On a phone the day line is a long list, nine things down the hours, before the goods | the kit's day line |
| Inventory Manager | 9.1 | Goods with no e-way number stand on two lanes and in *Needs you*, as drawn | this slice, if the lead wants one gone |
| Project Manager | 9.1 | The stages' bars say little where each has one project. On a phone each stage can now be pressed 44 px high, and the list keeps its even rows | this slice |
| Field Engineer | 9.3 | The customer's signature of the drawing is not there: Home has no read of it | this slice, later |
| Accounts | 9.0 | *Over 90 days, ₹0* is a bar of nothing. The chart is the one the General Manager and the Executive have | Home on `main` |
| HR | 9.2 | Somebody who does not sign in has *Does not sign in* where the role stands | People |

**How they were looked at:** at 1280, 820, 400 and 320 px, in light and dark, with the text at twice its size, and axe on each: no page is wider than its screen, axe found nothing and the browser's console had no error. The keyboard's way is walked by the journeys. A person with little waiting was looked at in another company of the seed, at 1280 and 400 px in light. The fullest day of a store was drawn from made-up lanes in the real page, since the seed has none. **One fault is on every page of the app and is the shell's:** at 820 px with text at twice its size the top bar is up to 86 px wider than the screen. At 320 px the words *Customers* and *Converting* touch in the bar at the foot, the shell's too.

**The Inventory Manager keeps `lead`.** On a phone *Needs you* is the first part, at 143 px. On a computer it begins at 495 px of 800 on the seed's day. `steers` would not raise it: the day stands first there too. What pushed it down was the day itself, to 726 px when every lane is full, so a store's lanes now take seven rows together at most (`rowsOfStore()`), and it begins at 546 px with three things in sight. The Store Manager's page has the same rule.

**What the look found, and is mended**
- Goods that were packed, and a visit under way, said *To come*. They say *Packed*, *On now*, or *Not marked done yet* once a visit's hours are over (`visitTone()`). The day line is shared, so the visits and the goods of the General Manager and the Executive say so too.
- Somebody away the whole day had a short mark at 09:00. It runs through the whole line now, for *On leave* too.
- *Month end* of HR in four companies was eight lines. A step that stands alike is one line with its companies (`alike()`), and its button opens the first of them.
- The stock count to go on with stands before the one that waits for its check, and one with nothing counted yet says *Not started yet*, not *0 of 0*.
- *0 items* on a dispatch, *Who to ask first* with nobody in it, and a customer's column with no names are left out.
- *6 days of it left* is *6 days left to take*; a paper that is not filed has the button *File*; tomorrow's visit has its state in a column, so the time stands level with its name on a phone.

**Beside the drawing:** *Open* and not *Call* on a customer's line, since the call is made on the lead's page; the claims of the team stand in *Needs you* and not beside the team; a clash names its two visits and never says who is free; nothing moves for 180 days and not 90; HR's corrections stand in one line with the check-ins. The rest is as drawn.

**The six homes, point by point.** Each is one file in `apps/web/src/components/home/`, with its lanes in `work-lanes.tsx`. Tests: *parts* is `work-parts.test.tsx` beside them, *reads* is `packages/domain/tests/queries/home-work.test.ts`, *page* is `apps/web/tests/home-work.test.ts`, *journey* is `apps/web/e2e/home-work.spec.ts` (not run since the merge).

| Point | What the home holds | File | Tests |
|---|---|---|---|
| 13 Store Manager | *Add a walk-in*; callbacks, a quote that ends and goods to collect; goods going out and coming in; running low; the stock count and how far it is. No Send, no value | `store-manager.tsx` | parts, reads, page, journey |
| 14 Inventory Manager | the count to pick and *Start picking* on the oldest; *Needs you* (e-way number, ready to leave, late and to approve, counts, claims); To pick; Running low; Not moving. A figure of nothing is left out | `inventory-manager.tsx` | parts, reads, page, journey |
| 15 Project Manager | visits and clashes, *Book a visit*; a lane an engineer, eight rows together at most; what waits; tomorrow; the subsidy by stage; the team | `project-manager.tsx` | parts, reads, `screens/home-work.test.ts`, journey |
| 16 Field Engineer | the visit of this hour, *Open this job*; what the job needs as facts; next visits; the month and own claims | `field-engineer.tsx` | parts, reads, page, journey |
| 17 Accounts | e-way number, records in Tally with no order, checks held, claims to check and to pay with their sums; who to ask first; money to come in; dealers over; month end. No way to record a payment | `accounts.tsx`, `month-end.tsx` | parts, reads, page, journey |
| 18 HR | each leave with its days, what is left and who else is away; corrections and check-ins; who is not in yet; month end. Never why somebody is away | `hr.tsx`, `month-end.tsx` | parts, reads, page, journey |
| 19 What Part B closes | the shortcuts and `home.hint.*` are gone for everyone (`OtherRoles`, `CardsHome` and `AccountsPart` with them) | `app/(bos)/home/page.tsx` | the journeys' `sound()` |

**The lead's word on links and columns.** Every link of the six asks `homeReach()`, through `ScreenLink`, or stands as words alone. `links.test.ts` walks eleven roles, alone and in all 110 ordered pairs over two companies. All six use the form `lead`; none was added. The walk found a real fault: a converter's "and n more" quotes opened an empty list, since the store counts the same kind; the link now says whose figure it is. `listCompany()` in `screens/home-work.ts` gives an area's list its company, or no link where no address shows just these companies. HR's *Decide* and a claim to check open the record's own page. *Book a visit* stands only where the person may book one.

**What the merge of `main` settled**
- *Home:* `main`'s frame with the six roles in it.
- *Dispatch* (#489): Stock's screens, with the mend of the cancelled challan as `feat/vs-stock` carries it (`challanOf()` in `components/dispatch/dispatch-words.ts`).
- *The visit form:* Visits' form; `main`'s mend, that a visit being moved shows its own person, is `visitAssignees()` in `screens/visit-form-reads.ts`. `visit-form.test.tsx` was rewritten for that form.
- *Read, then done* (#491): both sides kept in `actions/hr.ts`, `actions/result.ts` and `use-command.ts`.
- *Gone:* `components/schedule/schedule-screen.tsx`, which Visits replaced, and six pictures no journey asks for (`discom-packs-card`, `subsidy-tab`, on three projects).
- `en.json` was compared key by key: no key stands twice. `docs/data/` was made again from the schema.

**The areas' migrations here are placeholders.** Each goes when its area merges; this slice has none of its own.

| Here | Area |
|---|---|
| 0477 to 0479, `vs_projects_handed_in`, `_reads`, `_fix_round` | Projects |
| 0480 to 0482, `dealer_order_credit_rls`, `price_readers_rls`, `dealer_credit_positions_rls` | Prices |
| 0483 and 0484, `vs_buying_import_discard`, `_rls` | Buying |
| 0485 and 0486, `vs_stock_dispatch_find_rls`, `vs_stock_list_indexes` | Stock |

**Still missing on `main`,** by the lead's word: Visits, Projects, Stock, Buying and Sales. People merged with #492 (`f89d5d880`), after this slice took `main`, and is not taken in here: its attendance page is the one the three questions below are about.

**For the lane that takes the areas in:** `main` went to `dc077ccf3` (#494, with 0477 and 0478 of its own), which by the lead's word is not taken in here. A trial merge conflicts in `en.json`, `serial-dcr.tsx`, `serial-screen.tsx`, `data-dictionary.md`, `erd.md`, the journal with the 0477 and 0478 snapshots, `machines.test.ts` and `copy-lint.config.json`. **No placeholder redefines a function, policy, trigger or constraint that #494 redefines:** the names each side creates, replaces, adds or drops were compared and none is on both. One thing to read again then: `app.erase_privacy_projects` and `app.privacy_export_records` of #494 read `subsidy_gates`, whose guard `vs_projects_reads` replaces and which gains the column `handed_in_on`.

**What two branches said differently,** by branch, beside the four of the early check above, which stand
- `vs-stock` and `main` (#489): the cancelled challan, as above.
- `vs-visits` and `main` (#491): the person of a visit being moved, as above.
- `vs-buying` and `vs-home`: late purchase orders and those to approve open Buying's list, not the stock report.
- `vs-people` and `vs-home`: a leave and a claim open their own pages, as `vs-people` has it.

**`several-company-reads.test.ts`** was this slice's own: the reads of the six homes were missing from the list and `homeCredit` still stood in the web's. GitHub's run was on `04ee074e9`; `e907c7d26` put it right after it, and the case passes in the whole suite below.

**The three cases of `home.spec.ts`** were this slice's own too, and no area moved the seed: `e2e/setup/home-work.ts` put a second late purchase order and ₹60,000 more past its date into the journeys' company. `e907c7d26` makes that seed keep the day's own figures. **All three pass now, on the three projects.**

***Not in yet* beside `feat/vs-people`** (`9355895fd`, read, not merged): both name only who should have come by now, with nothing recorded and no day off, and count leave alike. Three differences stay, each a question for the lead, since one answer has to hold on both pages:
1. **Does a night shift belong to the day it began?** Home says yes, until the shift ends; the page judges each day by itself. I recommend yes on both: before the shift ends, a person who came at 22:00 is at work, not somebody who has not come in.
2. **Is somebody whose check-in waits for a decision at work?** Home counts them at work; the page counts them as waiting. I recommend at work on both, with the wait said beside it: they are there, and what waits is HR's answer, which has its own line.
3. **Is somebody who has gone home still counted as in?** Home counts them apart; the page has them in. I recommend apart on both: the question the number answers is who is here now.

**Checks**

| Check | On | Result |
|---|---|---|
| Typecheck, whole | `65c497f7f` | passed (web run anew; the other eleven unchanged since they passed on the merge) |
| Unit tests | `65c497f7f` | passed: contracts 392, db 249, domain 4,743, ui 275, tokens 218 (from the cache), copy-lint 20, voice 51, voice-agent 72, field 702, tally-connector 151 (1 skipped), web 4,362 (1 skipped) |
| `pnpm test:security`, whole, 54332 | `65c497f7f` | **green**, ended 05:18 UTC: db 4,000 passed (124 files); domain 4,257 (237); web 1,081, 3 skipped (88) |
| `pnpm lint`, whole | `65c497f7f` | two errors in two tests, mended in `0896f2dbf`; passed on the last code, below |
| Build | `65c497f7f` | passed |
| `js-budget` | `65c497f7f` | `/home` 183.9 of 185 kB. The command fails on five pages of the areas: an order 212.4 of 212, kits 195.5 of 195, `/projects` 193.0 of 192, a purchase order's edit 188.4 and its new page 188.2 of 188 |
| `format:check`; copy lint | `65c497f7f`; `0896f2dbf` | passed |
| `check-doc-links.py` | `0896f2dbf` | one, `fu-label-files.md`, known and not of this slice |
| `db:generate`, `db:docs`, `machines:docs` | `815f1dfe9` | nothing left to change |
| `home.spec.ts`, `home-work.spec.ts` (and `inventory-home.spec.ts`), light, dark and phone, pictures not compared | `8ba06fe6e` | 99 passed, **1 failed**: the Project Manager's on a phone, mended in `a398a90cf`, below |
| The 21 files that open Home beside them, the same way | `8ba06fe6e` | 567 passed, 31 skipped by their own rule for a project, none failed |
| **On the last code:** typecheck, whole lint, `format:check`, build; copy lint on its texts | `a398a90cf` | passed |
| `home-work.spec.ts`, light, dark and phone, pictures not compared | `a398a90cf` | 18 of 18 passed, with the 34 sign-ins before them |
| Unit tests of `web` | `a398a90cf` | 4,369 passed, 1 skipped |
| `js-budget` | `a398a90cf` | `/home` 183.9 of 185 kB; the same five pages of the areas over |

No file of the database, the domain or the contracts changed after `65c497f7f`, so the security suite was not run again.

**Not run:** Lighthouse; the other journeys on `a398a90cf`, whose only change since `8ba06fe6e` is the height of the three links; the pictures.

**Pictures to make** (none made here): `home-work.spec.ts` `home-store`, `home-inventory-manager`, `home-project-manager`, `home-field-engineer`, `home-accounts` and `home-hr`, on three projects. The five that stand on the computer in light are older than these screens. The words of a visit under way may change `home-converter` and `home-lead` of `home.spec.ts` on a phone.

### 25-12-2026, the lead: seat 2's review, ruled

**H1, M1 to M4 and L1 to L9, all before the merge,** each with its case. For H1 the rule goes into the read and not only into the condition: a hold the reader may not know is answered as "waits, ask Accounts", never as nothing; look for the same silence in every other read of the six homes. M1 and M2: whatever is cut says how many more, everywhere on Home.

Of the walk: `fix/fu-next-person` adds lines to these homes later (its cut 2); leave its place and build nothing of it here.

Then **take in `origin/join/two`** by one merge commit (this slice's migrations behind its last one; purchasing's, the settings' and People's new addresses are there, and `fix/fu-first-morning` writes on the Executive's Home beside you: the six work homes are yours alone), the whole checks, and `report: vs-home-work ready` with the six scored again. The lead reads the difference; no further review.

### 25-12-2026, seat 20 (lane 1151): the review's mends, and the join taken in

Opus 5.6 at high. H1, M1 to M4 and L1 to L9 are mended, each with its case. `origin/join/two` is in twice, on the lead's word: at `403475ef1` with Visits, Projects, Prices, Buying, the settings and People, and at `6333f82e7` with Stock in its final form. Of the areas only Sales is missing.

**The mends.** Paths are under `apps/web/src` unless they say otherwise. *parts* is `components/home/work-parts.test.tsx`, *day* `components/home/day.test.tsx`, *screens* `screens/home-work.test.ts`, *reads* `packages/domain/tests/queries/home-work.test.ts`, *page* `apps/web/tests/home-work.test.ts`, *journey* `apps/web/e2e/home-work.spec.ts`.

| # | The mend | Where | The case that fails without it |
|---|---|---|---|
| H1 | The read answers a payment or a loan the store may not know as `accounts_to_clear` (Stock's own read, `app.dispatch_waits_on_accounts()`), and Home says it in Stock's own words, *Cannot leave yet. Accounts sees to it.*: in *Goods going out*, and beside the goods a customer comes to collect, which had no hold at all. `homeDispatchesToCollect()` answers the first thing that holds each and how many are held | `components/home/store-manager.tsx`, `waiting.tsx`; `packages/domain/src/queries/home/goods.ts` | *parts* "never says that goods may leave which Accounts holds"; *reads* "are never told as free: whom to ask, and not what it is"; *journey* the store manager |
| M1 | Dealers by how far they are over, and what runs low by the order of Stock's list (`byNeed()`), over every company before the cut | `accounts.tsx`, `store-manager.tsx`, `screens/home-work.ts` | *parts* "has the dealers furthest over their limit first", "has the most pressing of every company first"; *screens* "puts what runs low in the order of Stock's own list" |
| M2 | One part, `Rest`, stands where a list is cut: the way to all of it with their number, or "and 7 more" in words where no page holds just these. *Needs you* names three clashes and says how many more there are | `components/home/rest.tsx` and the parts that use it, below | *parts* "names three clashes and says how many more", "says how many of tomorrow's visits it leaves out", "says how many more of two companies there are", "says how many visits come after those it names" |
| M3 | `currentVisit()` keeps the last visit that began, while nobody marked it done, until another begins or the day ends; the title and a line say *not marked done yet*, and *Open this job* stays. **The test that held the old way changed:** "is never one that is done or whose hours have passed" is now "is never one that is done, nor one before another that has begun" | `screens/home-work.ts`, `components/home/field-engineer.tsx`, `actions/home-work.ts` | *screens* "stays the one that runs over"; *parts* "keeps a job that runs over"; *page* "the engineer whose job runs over keeps it" |
| M4 | *Subsidy steps not started* is the first bar, with the projects' own words and address, and in the sentence's count | `screens/home-work.ts` (`addLanes`), `project-manager.tsx` | *parts* "has the projects whose steps nobody has started first"; *screens* "adds stages of the same key" |
| L1 | A line for each run of visits that touch: the read says which visits each clashes with, for that very person, so of a crew only who cannot go has the clash | `packages/domain/src/queries/home/project-manager.ts`, `screens/home-work.ts` (`clashesOf`) | *screens* "has a line for each run of visits that touch"; *reads* "has the visits and the clashes of the schedule" |
| L2 | A visit past its hour is *Not marked done yet*, and not red, to its engineer, the General Manager and the Executive as to the Project Manager | `components/home/day.tsx` | *day* "says of a visit past its hour what the schedule says" |
| L3 | "2 days over what they have." | `components/home/hr.tsx` | *parts* "has each leave with its days" |
| L4 | A role's heading goes with its parts when they have nothing to say; "No visit of yours is left today"; *Month end* names its company where others are viewed too | `app/(bos)/home/page.tsx`, `month-end.tsx`, `en.json` | `app/(bos)/home/links.test.ts` "has no heading over a role whose part has nothing to say"; *parts* "names its company in the title", "says when the next visit is" |
| L5 | *No one is on the staff list yet*; no incentives, sheet or month-end stock of a month before the company's first person or first stock (`homeHadStock()`) | `hr.tsx`, `month-end.tsx`, `actions/home-work.ts`, `packages/domain/src/queries/home/accounts.ts` | *parts* "says on a company's first day that nobody is on the staff"; *reads* "has a month-end stock to ask for once the company had stock" |
| L6 | *Not expected now*: who went home, starts later or has no shift, so the lines add up | `project-manager.tsx` | *parts* "says of everybody where they are" |
| L7 | HR's title counts only where both reads answered, else a plain *Today*; a day line without a lane whose read failed says that it could not be loaded | `waits.tsx`, `work-lanes.tsx`, `day.tsx` | *day* "counts what HR answers only where all of it was read", "never calls a day empty whose people could not be read" |
| L8 | The day line's *and n more* is underlined | `link.ts`, `day.tsx`, `work-lanes.tsx` | *day* "underlines the way to the rest" |
| L9 | The two sentences | `docs/03-roadmap-appendix/phase3.md`, `phase7.md` | |

**The same silence in the other reads.** Each read of the six homes was looked at with one question: what does it leave out for this person, and does the page take that for "none"?

| Read | What it leaves out | Answer |
|---|---|---|
| `homeDispatches` (the day) | nothing the store may not read; whether an e-way bill is needed is answered to every reader of the stock | says *Packed*, never that goods may leave: right |
| `homeDispatchesToSend` | nothing: only for who sends goods, who is told every hold | right |
| `homeDispatchesToCollect`, `listDispatchWork` | the payment and the loan | **H1, mended** |
| `listRunningLow` | the hubs a count hides from who counts | **the same fault, mended:** Home was silent, and with nothing else low the part was gone. It names the hub in Stock's words |
| `readInventoryHome` (not moving) | the shelves a count hides | **mended:** says so, as the overview does. Today no Inventory Manager is blind to a count |
| `listCountWork` | how far a count is, for who may not know | **mended:** *It is being counted.*, where it said *Not started yet* |
| `homeGoodsIn` | rates only, and says none | right |
| `homeJob` | everything, for an engineer who is not among the project's people or may not read its goods | **the same fault, mended:** Home said "No goods have left the store" and "This step has no checklist", or could not load the part at all. It says that these do not show for them and to ask the Project Manager; a visit of such a project has no link that answers "not found" |
| `homeOwnVisits` | visits beyond ten | **mended:** counted (`moreNext`) |
| `homeSchedule` | another company's visit, by whose time somebody is busy | **mended:** "away or busy then"; and a person who left or cannot sign in is said so (the schedule's new clashes) |
| `homeVisitsToBook`, `homeChecksToSign`, `homeApprovalsToSend`, `homePapersToFile` | what is not the reader's to do | the lines say "for you" or are left out; none says that there is nothing: right |
| `readProjectBoard` | projects whose steps have not begun | **M4, mended** |
| `homePurchaseOrdersToApprove` | why an approver cannot approve | **mended:** a draft that lacks its rates or whose supplier is archived said "An Executive or the Inventory Manager approves" to the Inventory Manager; each says its own reason |
| `homePurchaseOrdersLate`, `homeCountsToCheck`, `homeClaimsAtSupplier`, `homeCallbacks`, `homeQuotesToday` | nothing, or refused whole | right |
| `homeTallyUnmatched`, `homeMoneyWork` | the amount of a sale, a credit note and a purchase | the sum says "2 receipts of": right |
| `homeTallyHeld`, `homeClaimsToCheck`, `homeClaimsToPay`, `homeWhoToAsk`, `homePastDue`, `homeDealersOverLimit` | nothing for Accounts | right |
| `readTallyLastRead` | a company never read | says nothing of it, on purpose: right |
| `readTallyWorkCounts`, `listSalarySheets` | a step that is not theirs | the step is left out, not said to be done: right |
| `listIncentiveMonths` | the months, for who may not read them | **mended:** "is not worked out yet" was said for "not yours" too; the step is left out |
| `homeLeaveAsked`, `homeAttendanceToDecide` | the kind of a leave and its note, a correction's reason | never said, nor that there is none: right |
| `homePeople` | nothing for HR; the counts add up to all | L6 for the Project Manager |
| `homeRolesOf` | a role held in another company alone | **mended:** *No role in this company*, where it said *Does not sign in* |
| `readMyAttendanceMonth`, `getMyExpenses` | the person's own, or refused whole | the part is left out: right |
| All, where no company answers | everything | **mended:** the title "No visits today" and "No visit is left today" were said of a schedule nobody read |

**Where Home cuts a list,** and what it says now: *Goods going out*, *Goods coming in*, *Running low*, *Stock count*, *To pick*, *Tomorrow* and the clashes with their number, by link or in words; *Next visits* in words, since no page holds a person's visits; HR's leaves by the leave page, and by Home's own list where that page does not open; Converting's next steps in words where its page does not open; who has some records, on a line of the team lead's and the General Manager's, "and 2 more people". *Who to ask first*, *Dealers*, *Not in yet*, *Late projects* and the callers said it already. **Two that still stop, both of the areas:** the schedule's queue lists a hundred at most, so Home's own list of projects without a visit ends there over several companies; and what runs low is counted to a hundred (*100 or more run low*). On the Executive's own parts I found no list that is cut in silence.

**What the joins settled**
- *The areas* stand as `join/two` has them: Visits, Projects, Prices, Buying, the settings, People, the assistants, the field, and Stock with its counts, movements and stock health.
- *Migrations:* every placeholder of this branch is gone, the areas' and Stock's. **This branch adds nothing to the schema: no table, column, index, function or policy.** `git diff --stat origin/join/two...HEAD -- packages/db` names two files of the tests, `home-work-fixture.ts` and its line in `testing/index.ts`; `pnpm db:generate` finds nothing.
- *Home's page* keeps who left (`LeavingPart`), under what waits, for HR and the Executive.
- *The addresses* of a month's incentives, of what does not move (Stock, *All items*) and of a day of attendance are the areas' new ones; `links.test.ts` walks every one for the eleven roles, alone and in all 110 pairs.
- `en.json` was put together key by key: beyond `home.*` it is `join/two`'s own, and no key stands twice in one object.
- `inventory-home.spec.ts` and `targets.spec.ts` read the figures and the dealers where they are now, since the Inventory Manager's and Accounts' Home are days of their own.
- *Beyond the review,* found with Visits and Buying in: a visit whose person left or cannot sign in, and an order that lacks its rates (above).

**Held against the areas' lists once more** (*reads*): *Not in yet*, on leave, days off, due later and without a shift are now figure for figure what Attendance counts of the day (`readAttendanceDayCounts()`), and *At work* with who went home is its in, late and waiting together. Of the three questions of the last report the second and third stand so: both pages count a waiting check-in as there and somebody gone home as having come; Home tells the latter apart. The first stays: Home judges a night shift by the day it began until it ends, the page each day by itself.

<!--REST-->

### 25-12-2026, 19:38, the lead: joined

`feat/vs-home-work` (`fb9620a02`) is in `join/two`; four small clashes, and its suites and journeys run on GitHub there, so your own whole run is not needed. If yours shows something, mend it here and report `report: vs-home-work after the join`. Thank you, seat 20: `fix/fu-next-person` is what is left, and it takes `origin/join/two` in at its end.

### 25-12-2026, seat 20 (lane 1151): how it stood when the lane ended

Written by the seat's session from the logs, on `fb9620a02`, the commit that was joined.

- **The whole `pnpm test:security` passed** on a new empty database, one workspace after the other: db 4,066, domain 5,074, web 1,144 (3 skipped).
- **Nothing in it asked for a mend.** The two faults of the join met before (`receive-screen.test.tsx`, one lint error) were mended at `join/two`'s tip, which this commit holds.
- **Not done here:** the web unit tests and the whole lint once more on this commit; the build and the page weights on this commit (both passed on `045027a12`, 199 pages inside their limits); the journeys of Home in the three projects; **the look at the six homes and their new scores**, so the reviewer's 7.8 to 8.9 stand until somebody has looked; the pictures.

## Review

### 25-12-2026, seat 2 (lane 953)
Opus 5.6 at high, on `f4659423b` (code as of `a398a90cf`), with the production build of this worktree. **Verdict: not yet. No critical finding, 1 high, 4 medium, 9 low.** H1 blocks the merge, and its fix on Home is one condition. No cost, rate, margin, salary, phone number, paper or private reason reached somebody who may not have it. Paths are under `apps/web/src` unless they say otherwise. Every finding is confirmed: seen on the page, or with the numbers named.

| # | Severity | Where | What is wrong, and the case that shows it | Fix |
|---|---|---|---|---|
| H1 | high | `components/home/store-manager.tsx:118` | The Store Manager reads a green *Ready to leave* on goods held for a payment. Their read leaves out the holds they may not know, and the page takes "no hold told" for "nothing holds it". On the journeys' own day: the order Dinesh Pareek comes to collect is *Ready to leave* and *waits to be collected* for the store, while the Inventory Manager's answer for it is `payment_milestone_open`; six more in the two busy companies. The one at the counter is told that unpaid goods may go. Nothing can be recorded wrongly, since the sending itself is refused | On Home, *Ready to leave* only for who sends goods (`reach.may(entityId, ['inventory.dispatch.write', 'entity'])`), and for others the neutral *Packed* that the day line already says. **Stock's, the same fault:** the dispatch page tells the Store Manager "Everything is in place to leave. Nothing holds it."; the read should say when a hold was not told |
| M1 | medium | `components/home/accounts.tsx:142`, `store-manager.tsx:223` | With two companies the rows stand company after company and are cut to three. *Dealers over their limit* named the first company's, ₹15,000 to ₹29,000 over; the second's, ₹1,05,000 to ₹1,19,000 over, never show. *Running low* the same: three pumps of the first company, never the second's items at 1 of 20 | Sort over the companies before the cut: dealers by `overBy`, items by the list's own order |
| M2 | medium | `components/home/project-manager.tsx:61`, `:113` | A list stops and does not say so. The title says "7 clashes", *Needs you* names three, nothing speaks of the other four. With two companies *Tomorrow* shows 6 of 12 visits with no count and no link | "and 4 more clashes" with the way to the schedule; "and 6 more" under *Tomorrow*, as words where no address holds both companies |
| M3 | medium | `screens/home-work.ts:12` (`currentVisit`) | An engineer whose job runs over loses it. Once the visit's hour is past and it is not marked done, with none later that day, the title is "Today", the page says "No visit is left today" and *Open this job* is gone, while they are still at the site. It is written so on purpose and a test holds it, but the sentence is untrue and running over is an ordinary day | Keep the last visit not marked done until the next one begins or the day ends, with the words *Not marked done yet* |
| M4 | medium | `screens/home-work.ts:199` (`addLanes`) | Rooftop projects whose subsidy steps nobody has started are left out of *Subsidy, by stage* and of its sentence: 4 of one company, 2 of the other, beside "32 projects are under way". Where all are so, the part is gone. *All stages* opens a page that has a lane of them, *Subsidy steps not started*. The report does not name it | Show that lane first, with its own words and address, which the projects' list has already |
| L1 | low | `screens/home-work.ts:130` (`clashesOf`) | One engineer with two separate pairs of visits is one line: "has 4 visits that clash ... 2 more visits clash with them", though those two are three hours later and clash with each other alone | A line for each pair or run of visits that touch |
| L2 | low | `components/home/day.tsx:143` | The same visit past its hour is a red *Late* to its engineer and *Not marked done yet* to the Project Manager. `visitTone()` is asked only of a mark that is `to_come`, and the read has already made this one `late`, so what the report says of the shared line does not hold | Ask `visitTone()` for `late` visits too |
| L3 | low | `components/home/hr.tsx:54` | Somebody who has taken more than they had: "-2 days left to take." | "2 days over what they have", as the leave page says it |
| L4 | low | `app/(bos)/home/page.tsx:599` | Two roles at once. A Project Manager who is an engineer elsewhere: the heading *Your jobs* with nothing under it, and "No visit is left today" right below "14 visits today, 4 clashes". Accounts and HR: two parts *Month end*, neither naming its company | Heading only where its part has something; the engineer's sentence says *yours*; the company in *Month end* when several are viewed |
| L5 | low | `components/home/hr.tsx:150`, `month-end.tsx` | A company's first day: HR reads "Everybody whose shift has begun is in." with nobody on the staff, and is told that November is not worked out yet; Accounts gets *Record* for a month before the company began | *No one is on the staff list yet*, which the catalogue has; no month before the first record |
| L6 | low | `components/home/project-manager.tsx:237` | *People today* leaves out who went home, starts later or has no shift: "At work 24 of 36, Not in yet 8" leaves four unsaid | One line for the rest |
| L7 | low | `components/home/waits.tsx:498`, `work-lanes.tsx` | HR with the leave unreadable: the title still says "3 answers to give" (it was 6), and the day line "Nothing is set for an hour of today." because the people could not be read | A plain *Today* when a part of the count failed; no sentence of an empty day after a failed read |
| L8 | low | `components/home/link.ts:6` | axe, on a computer with text at twice its size: *and n more* in the day's list is told from the words around it by colour alone (`link-in-text-block`) | Underline it there |
| L9 | low | `docs/03-roadmap-appendix/phase3.md:290` | Still says that the Inventory home is the Inventory Manager's section of `/home`; and no design document has a Built record of the six homes | Two sentences, with the merge |

**The numbers,** by scripts of my own. Each line of the six homes was counted from the tables, by Home's read and by the list its link opens, walked to its end: in the journeys' company, two busy ones and an empty one, at 09:00, 11:00, 23:59:30 and 00:01 in India. 912 comparisons hold. Twelve did not, all of one line, the missing e-way numbers, where my own statement asked the database outside a person's request and got no answer; there Home and the list agree. For two companies the rows of every list on Home (`/home?list=`) are the number on its line. What is wrong above is what a part shows of a right number, not the number.

**What each may not see.** The whole answer the browser got, for 16 people, was searched for values I had put in: a transfer's cost, a purchase order's rates, a purchase in Tally, phone numbers, the reason of an absence, of a leave and of a correction, e-mail addresses. None is there. An order's total goes to the Inventory Manager alone, whose right it is. Every kind of list was asked for as each of the six: one that is not theirs says so and holds nothing.

**The pages**
- *Links:* every link in the page's body was opened for the six in one company, in two, and for four people with different roles in two companies: all 250 answer, on the record or the list they name. Whether an area's page shows the same rows was held by its read, above, and not counted on the page.
- *Looks:* 1,280, 400 and 320 px, dark at 1,280 and 400 px, text at twice its size at 1,280, 820, 400 and 320 px. No page is wider than its screen, but for the shell's top bar at 820 px with large text, known. Every target on a phone is 44 px or more. axe found L8 and nothing else.
- *Keyboard:* down the page on computer and phone, each stop with its ring and none covered.
- *A bad line* (100 kbit/s, 800 ms): title, main button and the engineer's job after 10 s, the whole page after 47 to 52 s.
- *No signal:* the page stands and says nothing of it; a pressed link leaves for the browser's own error page and does not come back. That is every page's, for the shell.
- *A table that does not answer:* the part says so after 10 s and the others stand, but for L7.
- *First thing on the page:* on a phone it is what needs the person, for all six. On a computer the day comes first and what waits begins between 300 and 560 px.

**The scores,** from my own look. I had read the report, the builder's scores in it, before I began

| Home | Mine | Builder's | What keeps it from more |
|---|---|---|---|
| Store Manager | 7.8 | 9.2 | H1, M1; the long day on a phone |
| Inventory Manager | 8.9 | 9.1 | M1 (*Running low*) |
| Project Manager | 8.0 | 9.1 | M2, M4, L1 |
| Field Engineer | 8.3 | 9.3 | M3, L2 |
| Accounts | 8.6 | 9.0 | M1 (*Dealers*) |
| HR | 8.9 | 9.2 | L3, L5 |

With H1 and M1 to M4 mended I would give each 9 or more. The looks, the words and the order beside the drawing are sound, and the differences the report names are fair; M4 is one it does not name.

**Run here:** `pnpm build`, passed; `js-budget`, `/home` 183.9 of 185 kB and the same five pages of the areas over; unit tests of the homes' parts, screens and `links.test.ts`, 268 passed; `home-work.test.ts` and `several-company-reads.test.ts` of the domain, 83 passed; `home-work.test.ts` of the web's suite, 32 passed.

**Not done**
- The journeys: `home-work.spec.ts`, `home.spec.ts` and the rest were read, not run, and no picture was made or compared. The browser part above is my own scripts on the local app, signed in through its own screens with made-up people.
- `test:security` as a whole, the whole lint and typecheck, Lighthouse, a load of many people at once, and plans at volume: the builder's figures stand unchecked.
- A quiet day of its own: I saw the busy days, the journeys' day and the first day.
- My busy days were written to the tables, as the journeys' seed does, not through the commands.
- The other areas' code was read only where a link of Home led to it.

**The slot's database (54331) holds my records** (two more companies, some forty people, two busy days): it needs to be made new before a suite or a journey is run on it.
