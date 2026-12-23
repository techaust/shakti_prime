# Home of the eleven roles (vs-home)

| | |
|---|---|
| Branch | `feat/vs-home` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)), for each of its two parts: many new reads, every one inside one company at a time as the person acts there, and no new write. It becomes A if any read is made to cross companies in one statement (lead to confirm) |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 19 (lane 541), Opus 5.6 at high, 23-12-2026 |
| State | brief drafted |
| Next step | the lead reads and edits the brief, and makes the run file of Part B |

## Brief
Home stops repeating the menu. It opens on the day, then what waits for this person, then the few figures their work is measured by, as the owner approved on 23-12-2026. Read `visual-build.md` first (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`), the audit `home` in `docs/14-reviews/2026-12-ux-audit/`, and the drawing on the branch `origin/docs/design-proposal`: in the client packs' folder `design-proposal/pages`, `home.js` (cold caller, Executive), `homes.js` and `homes.css` (the nine others, `homequiet`, `homepartly`); with the report of the lane `homes` in that branch's run file `design-proposal.md`. Load the skills `vercel-react-best-practices` and `add-table` (for its index and plan steps).

**Needs:** `vs-kit` and `vs-shell` merged (the day line, the figure with its comparison, the list of things to do, the plain table, the charts, the failed and empty states; the page header with its actions). Also merged first, because Home reads or edits what they change: `fu-page-weight` (Home's limit goes from 201 to 185 kB), `fu-sales-truth` (it edits `components/home/sections.tsx` and `progress.tsx`, and adds `/orders?show=held` and the unpriced count), `fu-finance-speed` (`finance/ageing.ts`), `fu-stock-truth`, `fu-projects-truth`, `fu-hr-leave` and `fu-inbox-knowledge`. None was merged on 23-12-2026, and `vs-shell` was still an outline: check its brief for the header's exact parts before starting.

**How to read this brief.** Paths of queries are under `packages/domain/src/queries/`. Every `file:line` was read on `main` at `0bdb8d685`, unless a branch is named. Every cost here is **reasoned** from the query and its index; none was measured. "(lead to confirm)" marks a choice of the brief's writer. "**New**" marks a function of the drawing the product does not have. "Open" marks what was not settled.

### The split
Eleven homes with about 20 new reads are more than a day of building, so the slice is two (lead to confirm):

| Part | Holds | Points |
|---|---|---|
| **A, `vs-home`** | The frame, the day line's data, the waiting lines, and the homes of the cold caller, the Lead Converter, the Sales Team Lead, the General Manager and the Executive | 1 to 12 |
| **B, `vs-home-work`** | The homes of the Store Manager, the Inventory Manager, the Project Manager, the Field Engineer, Accounts and HR, on A's frame | 13 to 19 |

B branches from `main` after A has merged, with a run file of its own that the lead makes from points 13 to 19 and the shared rules. Until B merges, its six roles keep today's Home as it is, the menu's cards included. Each role has its own files, so nothing of A is edited by B but the one table that names the roles.

### Part A: the frame

1. **Home opens on the day, and the menu's copy goes.** Today the page is a greeting, sections and a card for each menu entry (`apps/web/src/app/(bos)/home/page.tsx:223-361`, cards `:328-358`; audit F1). Now the title is a sentence of the day made from counts ("14 calls to make today"), the line below gives the date and the companies viewed, the main action sits in the header's own place (vs-shell), then the day line, "Waits for you" and the figures. The cards and their `home.hint.*` sentences go once Part B has merged; in A they go for A's five roles only. A title whose count failed or is zero falls back to a plain one ("Today"), never a number that was not read.

2. **Each part arrives alone** (F27). Today each role's part awaits all its reads together (`home/page.tsx:66`, `:86`, `:107`, `:172`), nothing is wrapped in `Suspense`, and a failure offers no way to try again. Now one small wrapper, `components/home/home-part.tsx`, gives each part its own `Suspense` with the kit's loading shape, shows the kit's failed state in the part's place with "Try again" (it refreshes the page's data), and leaves the other parts as they are. The title and the day line are parts too: the header shows its plain title at once and the sentence when the count arrives.

3. **When little waits** (`homequiet`). A part with nothing in it is left out. When nothing waits, one sentence says so, says what comes next (the next callback, the next visit) and offers one button. A target nobody has set stays, and says who sets it. This ends F6, where the page said nothing waits above a list of late work.

4. **One way to say what waits.** The page's lines all come from one shape, `HomeWaitingDto` (new, `packages/contracts/src/dto/home-day.ts`): the kind, the company, the count, the oldest or the latest time, and up to three records with the words that name them. A kind has its sentence, its button's word and its address in one table, `apps/web/src/screens/home-waiting.ts`. Order: late first, then oldest first. A row has at most one button, and it is there only when the person may do the thing; otherwise the row opens the record and names who can act (F7).

5. **Each line opens exactly the records it counts** (F4, F5). One record opens its own page. Several open a list that shows those and no other, as the table "Where a line opens" says. Most lists have no such filter today, and the area slices that own them come after this one, so Home brings its own way for those kinds: `/home?list=<kind>` shows the same query's rows page by page, under the same part, with the way back to Home (lead to confirm). When an area slice gives its list the filter, the lead changes that one address in `home-waiting.ts`. A test proves for every kind that the count and the listed ids agree.

6. **The day line** (kit). It shows only what has a time that the product records, in the person's day in India. New shared shape `HomeDayDto`: lanes, each with marks of a start, an optional end, a label, a tone (done, to come, late) and an address. A lane shows at most 12 marks and then "and n more" (lead to confirm). What has a day and no hour is an all-day mark. It is the one bold thing on the page. On a phone it runs downward. *Asked of vs-kit:* an all-day mark, a mark that is a link, keyboard focus, and a spoken text that names each mark.

7. **A person with several roles** sees today the sections of each (`screens/home.ts:32-35`). Now: one title and one header action, from the first role held in the order of `HOME_SECTIONS`; one day line with the lanes of every role; one "Waits for you" with the lines of every role, each once; then each role's figures under its own heading (lead to confirm). Every read still runs in each company with the person's rights there (`inEach`, `apps/web/src/actions/home.ts:61`).

8. **What leaves the first page is not lost.** The drawing has no place for sales by business line, margins, the assistants' figures, the open pipeline by company and the service table (`home/page.tsx:171-214`, `:106-130`), and `/inventory` already shows the Inventory view. The Executive and the General Manager each keep what they see now, unchanged, on a second tab, "Figures" (`/home?view=figures`), beside "Today" and "Stock" (`?view=inventory`, as now), until `vs-insight` takes them into Reports (lead to confirm). This ends the wall of tables (F9) without taking anything from anyone, and those reads run only when the tab is opened.

### The five homes of Part A

9. **Cold caller** (`HOME.C` in `home.js`).
   - *Changes:* the title counts the calls to make; the main action is Start calling (`/calling`). The day line has Callbacks by the hour, with names, and New leads. "Next up" shows the late callback, the next one and the chats waiting, each with one button. "Your target today" keeps its meters.
   - *Kit:* day line, list of things to do, empty state. The meter is `ProgressMeter` of `components/home/progress.tsx`, which stays, since Targets uses it (`components/targets/targets-screen.tsx`).
   - *Reads:* E1, E2, E3; missing M1, M2.

10. **Lead Converter** (`HOME.L`): a home of their own; today they get the cold caller's (`screens/home.ts:18`, F3) and are sent to Calling.
    - *Changes:* the title counts the customers to move on; the main action opens the first of them in Converting. The day line has Callbacks, New leads and Quotes that lapse today. "Next up" follows Converting's own order. Then the month's target and the chats.
    - *Kit:* as for the cold caller, with the section's link to `/converting`.
    - *Reads:* E3, E4; missing M1, M2, M3. "An order waits for a payment" and "new leads handed over" are not rules of Converting today (`crm/next-best-action.ts`), so they come from M3 as lines of Home and Converting does not change.

11. **Sales Team Lead** (`HOME.T`).
    - *Changes:* the title counts the team's late calls; the main action opens the queue of the caller with the most late calls (`/calling?view=team&caller=`), and Set targets is the second. The day line has one lane a caller, their callbacks by the hour. "Needs you" names whose first calls and callbacks are late, the leads with no owner, and leave and claims to answer. "Callers" is one table; its headings sort and say so (F13), its period is a choice of day, week or month and not a row of buttons (F12). Then the team's target meters.
    - *Kit:* day line, list of things to do, plain table with its phone form. *Asked of vs-kit:* the choice of a period and the sort sign on a heading.
    - *Reads:* E3, E5, E6, E18, E19; missing M1, M4, M5. The "waiting" column joins E5 and E6 in the page, with no new query.

12. **General Manager and Executive** (`HOME.G`; `home.js`).
    - *General Manager:* "Past its limit" is one list from sales, stock and projects, oldest first. "Also waiting" has leads with no owner, held orders, goods with no e-way bill and leave asked. "This week so far" beside last week is **new** (M7). "Open leads" are bars by stage. "People today" counts at work, not in and on leave (M8). The day line has Visits, Left, To leave and Late. The main action is on the first row.
    - *Executive:* the day line has Visits, Dispatches and Late for all companies. "Waits for you" has orders held over the credit limit (Decide), purchase orders to approve (Review), a new price list with items without a price (Review) and the assistants' suggestions (Open inbox). "Orders confirmed" compares this month with last month to the same day, with a line chart of two lines; the comparison is **new** (M9). "Companies this month" is one table with a total. Then "Money to come in" and "Projects stuck".
    - *The morning card* of the Chief of Staff (`components/home/briefing-card.tsx`) becomes one short block under "Waits for you", its text as written, and its checks lose their links where a line above already says the same (lead to confirm). No file of the assistant changes.
    - *Rights:* of the two, only the Executive releases credit; the General Manager neither releases credit nor approves a purchase order nor records an e-way bill (`packages/db/seeds/role-permissions.ts`), so their rows open the record and say who can act.
    - *Kit:* day line, list of things to do, figure with its comparison, line chart, bar chart, plain table, page tabs.
    - *Reads:* E7, E10, E18; missing M4 to M13 and M18. E8, E9 and E11 are read only on the tab "Figures", with E7's company tables.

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

### The reads that exist
"How often" is the same for all: once each time a person with the role opens Home, once a company they hold the role in. The page is not cached and does not refresh itself (`home/page.tsx:56`).

| | Query | What it reads and returns | Cost |
|---|---|---|---|
| E1 | `homeCaller` `home/home.ts:59` | the caller's counts: waiting, due, late, and today's figures against targets | the caller's own rows; a small row out |
| E2 | `listCallQueue` `calls/call-queue.ts:206` | the first page of the queue with names and reason; leaves out callbacks later today | ranks all the caller's open leads, so read one small page only |
| E3 | `myProgress`, `teamProgress` `sales/targets.ts:196`, `:255` | targets and figures of a period | bounded by the period and the team |
| E4 | `loadConvertingBoard` `crm/converting-board.ts:31` | the customers in Converting's order, with the next action | seven statements, bounded by `CONVERTING_BOARD_LIMIT`; the heaviest read of the Lead Converter's Home |
| E5 | `listTeamQueues` `calls/call-queue.ts:529` | counts for each caller | grouped over the team's open leads |
| E6 | leaderboard of `teamProgress` | one row a caller | with E3 |
| E7 | `homePipeline` `home/home.ts:103` | open leads by stage | every open lead of the company, grouped |
| E8 | `homeResponseTimes` `home/home.ts:169` | two counts and whether a limit is set | one look at the calls of each open lead under a limit (`calls_opportunity_started_idx`) |
| E9 | `homeSales` `home/home.ts:213` | this month's quotes and orders | `sales_orders_entity_confirmed_idx` (`schema/sales-orders.ts:218`) |
| E10 | `homeBriefing`: `readBriefingCard` `agents/briefing-card.ts:18` | the morning card and its checks | bounded; one a company |
| E11 | `readAgeing` `finance/ageing.ts:41` | what is owed by customer in the four buckets | every payment due (`payment_milestones_open_due_idx`); 426 to 501 ms at the 95th before `fu-finance-speed`, by that slice's own report |
| E12 | `readInventoryHome` `inventory/home.ts:103` | the stock counts | one count a figure |
| E13 | `homeSlas` `home/home.ts:624`; `listDispatches` `inventory/dispatch.ts:172` (neither on Today: M13 takes their place) | seven counts with their oldest; dispatches by view | seven statements one after another; `dispatches_entity_state_idx` |
| E14 | `readPurchaseOrderReport` `inventory/reports.ts:829` | orders late, or waiting for approval | `purchase_orders_entity_state_idx` |
| E15 | `homeCredit` `home/home.ts:304`; `listDealerCredit` `sales/dealer-credit.ts:103` | counts of held orders and dealers over their limit | one function call a dealer |
| E16 | `scheduleBoard` `projects/schedule-board.ts:192`; `scheduleQueue` `:328` | a day's visits by engineer with clashes; steps with no visit | about nine reads, `schedule_slots_entity_starts_idx`; the queue is limited to 100 |
| E17 | `listSubsidyQueue` `projects/subsidy.ts:225` | projects by stage and what each waits for | one company's open subsidy projects |
| E18 | `getLeaveScreen` `hr/hr.ts:295`; `readTeamAttendanceDay` `hr/attendance.ts:289` | leave to answer; a day's attendance by page | `leave_requests_waiting_idx`; 50 people a page, no totals |
| E19 | `listExpenseClaims` `finance/expense-approval.ts:239` | claims to check | `expense_claims_state_idx` |
| E20 | `listDocumentQueue` `documents/queue.ts:89` | papers to file | `document_intakes_waiting_idx`; the count comes from `waitingDocumentCounts` of `fix/fu-projects-truth` |
| E21 | `readMyAttendanceMonth` `hr/attendance.ts:238` | the person's month | their own rows |
| E22 | `getMyExpenses` `finance/expenses.ts:14` | the person's own claims | `expense_claims_employee_idx`, limited |
| E23 | `vouchersWaitingSql` `home/home.ts:584` | count and oldest of Tally records with no order | the list `finance/reconciliation.ts:139` looks for candidates voucher by voucher: never on Home |
| E24 | `listHeldTallySnapshots` `tally/connector.ts:253` | Tally records held back | `tally_snapshots_held_idx` |
| E25 | `listCheckInsToReview`, `listRegularisations` `hr/attendance.ts:399`, `:481` | check-ins and corrections to answer | `attendance_events_review_queue_idx` for the first |
| E26 | `listSalarySheets` `hr/salary-sheets.ts:496`; `listIncentiveMonths` `hr/incentives.ts:61` | the months and their state | a few rows a company |

Two reads the audit names cannot serve Home, since only the platform may run them: `readDueReminders` (`finance/reminders.ts:28`) and `countStaleLeads` (`crm/stale-leads.ts:11`, which finds leads to anonymise).

### The reads that are missing
Each is a query in `packages/domain/src/queries/home/`, one file a role or theme, under the person's own rights and row security, in the companies of the request, with its denied, wrong-company and happy-path tests, and an `EXPLAIN (ANALYZE)` at volume in `packages/domain/tests/spike/home-explain.ts`. None is a definer function. Each returns a count and at most the rows named here, never the whole set. **Part A builds** M1 to M13 and M18 (M1, M3, M6, M8, M10, M11 and M13 serve Part B too); **Part B builds** the rest.

| | What is missing | For | What it reads, its index and its cost |
|---|---|---|---|
| M1 | Callbacks of today by the hour, with who and which village; later today too | C, L, S; T by caller | open callbacks due before the day ends, at most 50: own by `tasks_assignee_state_due_idx` (`schema/tasks.ts:57`), a company's by `tasks_open_calls_due_idx` (`:62`); names by key. Cheap |
| M2 | Chats waiting: how many and since when | C, L, T | `whatsapp_threads_waiting_idx`, own by `whatsapp_threads_assignee_idx`; one row. Cheap |
| M3 | For the Lead Converter: own orders with a payment past its date; leads handed over; quotes that lapse today, and sent quotes with no answer | L; S for the quotes | payments by `payment_milestones_open_due_idx`, quotes by `quotes_open_valid_until_idx`, at most 5 rows and a count each. No column says when a lead was handed over, only until when it is locked to its new owner (`locked_until`, `schema/opportunities.ts:62`, set by `crm/hand-over-lead.ts` among the commands), so the line counts own open leads still locked and not yet called, by `opportunities_entity_owner_idx` (lead to confirm) |
| M4 | Who holds the late first calls | T, G | E8's rule, grouped by owner, at most 20 leads by oldest; the same look at the calls of each open lead as E8, so it replaces E8 on this page |
| M5 | Leads with no owner, by name | T, G | the count is `unassignedLeadsSql` (`packages/domain/src/ai/chief/checks.ts:59`); at most 3 rows more by `opportunities_entity_owner_idx`. Cheap |
| M6 | Projects past their days, and how many days | G, E, P | the rule of `stepClock` (`packages/domain/src/projects/sla.ts:87`) with `stepSlaDays`, 7 (`ai/agent-defaults.ts:347`, read, never changed). First the projects in progress whose state changed more than 7 days ago (`projects_entity_state_updated_idx` finds those in progress), then their steps and booked visits in one statement each; at most 20 rows and a count. The dearest of the new ones on a company with many projects |
| M7 | **New.** This week beside last week to the same day: orders, first calls in time, visits done, dispatches delivered | G | four figures of two weeks: `sales_orders_entity_confirmed_idx`; leads by `opportunities_entity_owner_idx` or a plan of their own; `schedule_slots_entity_starts_idx`; dispatches need I1. One row a figure |
| M8 | How many are at work, not in yet and on leave, and who is not in | G, P, H | `loadAttendanceDays` (`packages/domain/src/hr/attendance-load.ts:135`) for the company's active people for one day: a handful of statements a company, whatever the number of people (leave is read 500 people at a time); counts and at most 20 names |
| M9 | **New.** Orders confirmed by day, this month and last | E | grouped by the day in India over `sales_orders_entity_confirmed_idx`; at most 62 rows a company. Replaces E9 on this page |
| M10 | Purchase orders waiting for approval: vendor, number, amount | E, I | `awaitingApproval` (`procurement/order-queries.ts:95`) by `purchase_orders_entity_state_idx`; at most 3 rows and a count. The amount only with `procurement.rate.read`, as the orders' own DTO does it |
| M11 | Money past its date, apart from money not yet due | E, A | E11's first bucket also holds payments not yet due, so it cannot be called past due; a sum and a count of customers with `due_on` before today, by `payment_milestones_open_due_idx`, in the buckets of `ageingBucketDays` (30, 60, 90). Added to `finance/ageing.ts`'s read as its own small query, after `fu-finance-speed` |
| M12 | Held orders by name with what is over the limit; late projects and money past its date for each company; price lists with items without a price | E | held orders: E15's rule (`HELD_FOR_CREDIT` `home/home.ts:277`), at most 3, with one credit function call each, and I2; the company table is M6 and M11 counted by company; prices: the unpriced count of `fix/fu-sales-truth`, once for each list not yet live |
| M13 | Dispatches of the day: left, packed and ready since, with or without an e-way bill, ready to be collected | S, I, G, E, A | on the road by `dispatches_in_transit_idx`, delivered by I1, ready by `dispatches_entity_state_idx`; `app.dispatch_needs_eway()` once for each ready one; at most 20 rows. Why one cannot leave comes from `readDispatchHolds` of `fix/fu-stock-truth` |
| M14 | Purchase orders expected today, soon or late, with what they bring | S, I | by `purchase_orders_entity_state_idx` over the open states, then the day; at most 10 rows. "Late" is `overdueAfterDays`, 7 days after the expected day (`workshop-defaults.ts:620`); before that it says "expected on", never "late" |
| M15 | The items lowest against their level, with both figures | S, I | `belowReorder` (`inventory/reports.ts:110`) sums the balances of each reorder rule; at most 3 rows and a count. Bounded by the rules, not the items |
| M16 | How far the open stock count is | S, I | counted lines of all lines for the counts not posted (`stock_counts_state_idx`); a counter must still not see the expected quantities, so only the two numbers |
| M17 | Quality checks waiting for a sign-off, for a company | P | only a project's own exist (`projects/qc-queries.ts:38`), and `qc_inspections` has no index by company (`schema/project-qc.ts:112-117`): I3; at most 3 rows and a count |
| M18 | Visits of the day: a person's own and the next ones; a company's for the day line | F; G, E | the engineer may read their visits (`schedule_slots_read`) but not the board, which needs `projects.schedule.write`. Own and crew visits by `schedule_slots_engineer_starts_idx` and `schedule_slots_crew_starts_idx`, the rule the field app's `schedule_slots` collection already has (`packages/domain/src/sync/collections.ts:470`), confirmed ones only; at most 10 rows. A company's by `schedule_slots_entity_starts_idx`, in one statement in place of the board's nine. The goods of the job come from `jobDispatchesSql` (`inventory/job-dispatches.ts`), which answers for the caller's own jobs without any value |
| M19 | Who to ask first | A | payments past their date, oldest first, with order, customer, days late and the last reminder: `payment_milestones_open_due_idx`, then `payment_reminders` by the payment's unique key; at most 5 rows |
| M20 | Reminders sent today | A | `payment_reminders` has no index by company and day (`schema/payment-reminders.ts:72-77`): I4; one count |
| M21 | The sums of claims to check, claims to pay and payments in Tally with no order | A | one sum beside each count E19 and E23 already make; claims by `expense_claims_state_idx`. A purchase's amount only with `procurement.rate.read`, so the sum is of receipts only |
| M22 | Dealers over their limit by name, limit and what they owe | A | E15 already works each one out and keeps only the count (`home/home.ts:304`): return at most 3 with it. No new cost |
| M23 | Who else is away on the days a leave asks for | H, and G and T on their leave rows | approved leave of the same company that overlaps the days, at most 3 names a request: `leave_requests_employee_idx` by the company's people. **Open:** whether an index by company and day is needed; the plan decides |

**Indexes** (one generated migration a part; no table, no policy). I1 `dispatches (entity_id, delivered_at)` where delivered. I2 `sales_orders (entity_id, credit_held_at)` where a draft is held (no fix branch adds one). Both are Part A's. I3 `qc_inspections (entity_id, submitted_at)` where submitted. I4 `payment_reminders (entity_id, reminded_on)`. Both are Part B's. Each is made only if its plan at volume shows it is needed.

**A limit for the page:** a part makes at most one transaction a company, and a home has at most six parts. The Executive's page makes seven such reads now, 28 transactions with four companies; "Today" makes five, 20 (counted from the code, not measured). `homeSlas` runs its seven statements one after another, so Home's Today does not call it.

### Where a line opens
| Kind | Address | Exact today? |
|---|---|---|
| Callbacks, new leads | `/calling`, `/calling?view=team&caller=&company=` | the queue leaves out callbacks later today: those open the lead |
| Held orders | `/orders?show=held` (`fix/fu-sales-truth`) | yes, all companies; for one company, one record or `?list=` |
| Purchase orders to approve, late, received | `/inventory/reports/purchase_orders?company=&view=` | yes |
| Dispatches to pick, ready | `/inventory/dispatch?company=&view=` | yes; ready **without an e-way bill** has no filter: `/home?list=eway` |
| Counts, warranty claims | `/inventory/counts?company=&state=`, `/inventory/warranty?company=&state=` | yes |
| Clashes, visits of a day | `/projects/schedule?company=&day=` | the day, with the clash marked |
| Projects with no visit | `/projects/schedule?company=&tab=queue` | yes |
| Leave, attendance | `/hr/leave`, `/hr/attendance/team?company=&date=` | leave: yes, what waits is on top; not in yet: `/home?list=` |
| Claims | `/finance/expenses?company=&view=waiting` | yes |
| Money past its date | `/finance/ageing?company=` | shows more than the past due until `vs-money`: `/home?list=past_due` |
| Tally records with no order | `/finance/reconciliation?company=` | yes |
| Suggestions, chats | `/inbox`, `/messages` | the inbox after `fix/fu-inbox-knowledge`; the chats list opens on those that wait |
| Leads with no owner or a late first call | none: the leads list has no such filter (`packages/contracts/src/dto/reads.ts:58`). The board's `?show=` is the lead's state only (`apps/web/src/screens/lead-board.ts:26`) | `/home?list=` until `vs-leads` |
| Quotes that lapse or have no answer | none: the quotes page has no filter | `/home?list=` until `vs-sales` |
| Projects past their days, checks to sign off | none on `/projects` | `/home?list=` until `vs-projects` |

`/dealer-credit` takes a company only (`apps/web/src/app/(bos)/dealer-credit/page.tsx:34`) and lists every dealer by name, so one dealer opens the customer's page and several open `/home?list=over_limit`. `/price-master` takes nothing from its address: a new price list opens that page, which is the one line that cannot be exact until `vs-sales` gives a list an address of its own.

### What the drawing shows and the product cannot do
| The drawing | Why not | Instead |
|---|---|---|
| A dispatch at an hour of the day ("Kotputli" at 12) | a dispatch keeps when it was packed, left and arrived, never a planned hour (`schema/dispatch.ts:60-61`) | what left and arrived at its hour; what is ready as "packed since" |
| A purchase order at an hour | `expected_at` is a day | an all-day mark, "expected today" |
| The customer who collects today | nothing records the day | goods ready to be collected, since when |
| "An engineer is free from 13:00" | the board names clashes; it proposes nobody | the two visits and the way to the schedule |
| How many points of a check are filled | the phone keeps the draft; the server has a check once it is sent | the check is sent or not yet |
| A first-call limit, a target, a dealer's limit, a cash floor that nobody set | each is a setting; the first-call limit is unset by default (`workshop-defaults.ts:679`) | the line says it is not set and who sets it: an Executive for the first-call limit (`crm.config.write`); an Executive, the General Manager or the Sales Team Lead for a target (`sales.targets.write`); an Executive or Accounts for a dealer's limit (`sales.credit.write`). The cash floor has no screen, so Home does not mention it |
| "Over 60 days" as the last bucket | the buckets are 30, 60 and 90 days (`workshop-defaults.ts:662`) | the four real buckets |
| "Past its limit" for a purchase order from the first late day | the product's own rule is 7 days | that rule, one place |

No figure, name, limit or rate of the drawing is copied into the app, its seeds or its tests as a client's fact.

### Shared rules
**Weight:** Home's limit is what `fu-page-weight` leaves (185 kB on its branch, 176.1 kB measured there); it does not rise. The page stays on the server; only the period choice, the sort and "Try again" are browser code, and the chart loads where it is shown. `components/home/margins.tsx`, `report-sections.tsx` and the Inventory view load only on their tab.

**Copy:** all in `en.json` under `home.*`, final plain English with plural forms, no role called by an internal name: "Tele-Caller (Lead Calling)" (F20) is `vs-settings`' or the lead's to rename, since every screen shows it.

**Journeys and pictures** (lead to confirm the number). One journey a role in `apps/web/e2e/home.spec.ts` (Part A) and `home-work.spec.ts` (Part B): it signs in, checks the title's count, follows every kind of waiting line and checks that the records there are those counted, and runs the accessibility check. Two more: a part that fails leaves the others and "Try again" brings it back; and a quiet day. Pictures of each home in light, dark and on a phone. Each journey makes its own records in its own company or person, and the page's clock is the journeys' test clock (`testNow()`, `apps/web/src/actions/support.ts:71`), or the day line never stands still; the home queries already take `now`. The specs that open Home today change with it: `targets`, `chief-briefing`, `inventory-home`, `margins`, `reports`, `converting`, `orchestrator` and `job-costs`; an assertion follows its block to the tab "Figures", and none is dropped.

**Tests:** `packages/domain/tests/queries/home-day.test.ts` (each new query: refused, another company's rows never seen, right counts, a limit not set), `reader-parity.test.ts` for each new read, unit tests for `home-waiting.ts` (every kind has a sentence and an address) and `screens/home.test.ts` for a person with several roles.

**Early check** (each part): the contracts `HomeDayDto` and `HomeWaitingDto`, the new queries with their tests and their plans at volume, the indexes, and the table of kinds with its addresses, before any screen. Part A shows with it the frame with one home, the cold caller's.

**Files owned.** Part A: `apps/web/src/app/(bos)/home/`, `apps/web/src/actions/home.ts` and new `actions/home-*.ts`, `apps/web/src/screens/home.ts` (all but the Targets form's helpers) and new `screens/home-waiting.ts`, `apps/web/src/components/home/` (new files `home-part.tsx`, `waiting.tsx`, `day.tsx` and one a role), `packages/domain/src/queries/home/`, `packages/contracts/src/dto/home.ts` and new `home-day.ts`, `apps/web/e2e/home.spec.ts` and `targets.spec.ts`' home pictures, the `home` keys of `en.json`, the `/home` entry of `js-budget.json` (never higher), one migration. Part B: one new file a role in `components/home/`, `actions/` and `queries/home/`, `e2e/home-work.spec.ts`, its own lines in the table of roles and of kinds, one migration. The other specs named above: only their lines about Home.

**Do not touch:** `packages/ui`, `packages/tokens` and the shell (what is missing is reported to the lead); any other screen or its list's filters (`vs-leads`, `vs-sales`, `vs-stock`, `vs-projects`, `vs-money`, `vs-insight`); `/inventory` and `components/inventory/` (`vs-stock`), which Home only shows; `components/targets/` and the form helpers in `screens/home.ts` (`vs-insight`); `components/calling/` (`vs-leads`); every file of an assistant, `ai/chief/` and `agent-defaults.ts` included; permissions, policies and definers; the queries of other modules, which Home calls as they are.

**Review checklist:** every line opens exactly the records it counts, for one company and for all; no person sees a button for what they may not do, a rate or cost without its permission, or a row of another company, also when they hold different roles in two companies; one failed part leaves the others; no menu copy; nothing invented, and what is not set says so and who sets it; each new read has its plan at volume and no more than one transaction a company; the day line by keyboard, by screen reader and on a phone at 320 px; right in light, dark and higher contrast; no page heavier; nothing of the old page lost without its new place named in the report; pictures beside the drawing with each difference named; the design critique at 9 of 10 or more.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-home <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-home blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
