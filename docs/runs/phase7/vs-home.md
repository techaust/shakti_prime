# Home of the eleven roles (vs-home)

| | |
|---|---|
| Branch | `feat/vs-home` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)), for this part and for [vs-home-work](vs-home-work.md): many new reads, every one inside one company at a time as the person acts there, and no new write. It becomes A if any read is made to cross companies in one statement (lead to confirm) |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 19 (lane 541), Opus 5.6 at high, 23-12-2026 |
| Line | `fix/fu-phone-signout` at `b71ceea69` taken in by merge commit `4ce119690` on 23-12-2026 (`main` at `809114a64`, with calling, stock, the Inbox and the phone; migrations to 0446) |
| State | Built; the round of 25-12-2026 has N1 to N7, N9, N10 and the rest of H1 of seat 20's check, in every link of Home |
| Next step | seat 20 looks at that round; the prep makes the three `home-converter` pictures again; then the merge. The choices marked (lead to confirm) are answered by [visual-borders §2](visual-borders.md#2-the-marked-choices), the rows home |

## Brief
Home stops repeating the menu. It opens on the day, then what waits for this person, then the few figures their work is measured by, as the owner approved on 23-12-2026. Read `visual-build.md` first (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`), the audit `home` in `docs/14-reviews/2026-12-ux-audit/`, and the drawing on the branch `origin/docs/design-proposal`: in the client packs' folder `design-proposal/pages`, `home.js` (cold caller, Executive), `homes.js` and `homes.css` (the nine others, `homequiet`, `homepartly`); with the report of the lane `homes` in that branch's run file `design-proposal.md`. Load the skills `vercel-react-best-practices` and `add-table` (for its index and plan steps).

**Needs:** `vs-kit` and `vs-shell` merged (the day line, the figure with its comparison, the list of things to do, the plain table, the charts, the failed and empty states; the page header with its actions). Also merged first, because Home reads or edits what they change: `fu-page-weight` (Home's limit goes from 201 to 185 kB), `fu-sales-truth` (it edits `components/home/sections.tsx` and `progress.tsx`, and adds `/orders?show=held` and the unpriced count), `fu-finance-speed` (`finance/ageing.ts`), `fu-stock-truth`, `fu-projects-truth`, `fu-hr-leave` and `fu-inbox-knowledge`. None was merged on 23-12-2026, and `vs-shell` was still an outline: check its brief for the header's exact parts before starting.

**How to read this brief.** Paths of queries are under `packages/domain/src/queries/`. Every `file:line` was read on `main` at `0bdb8d685`, unless a branch is named. Every cost here is **reasoned** from the query and its index; none was measured. "(lead to confirm)" marks a choice of the brief's writer. "**New**" marks a function of the drawing the product does not have. "Open" marks what was not settled.

### The split
Eleven homes with about 20 new reads are more than a day of building, so the slice is two (lead to confirm):

| Part | Holds | Points |
|---|---|---|
| **A, `vs-home`** | The frame, the day line's data, the waiting lines, and the homes of the cold caller, the Lead Converter, the Sales Team Lead, the General Manager and the Executive | 1 to 12 |
| **B, [`vs-home-work`](vs-home-work.md)** | The homes of the Store Manager, the Inventory Manager, the Project Manager, the Field Engineer, Accounts and HR, on A's frame | 13 to 19, in that run file |

B branches from `main` after A has merged, with its own run file, [vs-home-work](vs-home-work.md), which holds points 13 to 19 and the shared rules. Until B merges, its six roles keep today's Home as it is, the menu's cards included. Each role has its own files, so nothing of A is edited by B but the one table that names the roles.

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
| E11 | `readAgeing` `finance/ageing.ts:43` | what is owed by customer in the four buckets | every payment due (`payment_milestones_open_due_idx`); 426 to 501 ms at the 95th before `fu-finance-speed`, by that slice's own report |
| E12 | `readInventoryHome` `inventory/home.ts:103` | the stock counts | one count a figure |
| E13 | `homeSlas` `home/home.ts:624`; `listDispatches` `inventory/dispatch.ts:172` (neither on Today: M13 takes their place) | seven counts with their oldest; dispatches by view | seven statements one after another; `dispatches_entity_state_idx` |
| E14 | `readPurchaseOrderReport` `inventory/reports.ts:829` | orders late, or waiting for approval | `purchase_orders_entity_state_idx` |
| E15 | `homeCredit` `home/home.ts:304`; `listDealerCredit` `sales/dealer-credit.ts:103` | counts of held orders and dealers over their limit | one function call a dealer |
| E16 | `scheduleBoard` `projects/schedule-board.ts:196`; `scheduleQueue` `:328` | a day's visits by engineer with clashes; steps with no visit | about nine reads, `schedule_slots_entity_starts_idx`; the queue is limited to 100 |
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
Each is a query in `packages/domain/src/queries/home/`, one file a role or theme, under the person's own rights and row security, in the companies of the request, with its denied, wrong-company and happy-path tests, and an `EXPLAIN (ANALYZE)` at volume in `packages/domain/tests/spike/home-explain.ts`. None is a definer function. Each returns a count and at most the rows named here, never the whole set. **This slice builds** M1 to M13 and M18 (M1, M3, M6, M8, M10, M11, M13 and M18 serve Part B too); M14 to M17 and M19 to M23 are in [vs-home-work](vs-home-work.md).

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
| M10 | Purchase orders waiting for approval: vendor, number, amount | E, I | `awaitingApproval` (`procurement/order-queries.ts:97`) by `purchase_orders_entity_state_idx`; at most 3 rows and a count. The amount only with `procurement.rate.read`, as the orders' own DTO does it |
| M11 | Money past its date, apart from money not yet due | E, A | E11's first bucket also holds payments not yet due, so it cannot be called past due; a sum and a count of customers with `due_on` before today, by `payment_milestones_open_due_idx`, in the buckets of `ageingBucketDays` (30, 60, 90). Added to `finance/ageing.ts`'s read as its own small query, after `fu-finance-speed` |
| M12 | Held orders by name with what is over the limit; late projects and money past its date for each company; price lists with items without a price | E | held orders: E15's rule (`HELD_FOR_CREDIT` `home/home.ts:277`), at most 3, with one credit function call each, and I2; the company table is M6 and M11 counted by company; prices: the unpriced count of `fix/fu-sales-truth`, once for each list not yet live |
| M13 | Dispatches of the day: left, packed and ready since, with or without an e-way bill, ready to be collected | S, I, G, E, A | on the road by `dispatches_in_transit_idx`, delivered by I1, ready by `dispatches_entity_state_idx`; `app.dispatch_needs_eway()` once for each ready one; at most 20 rows. Why one cannot leave comes from `readDispatchHolds` of `fix/fu-stock-truth` |
| M18 | Visits of the day: a person's own and the next ones; a company's for the day line | F; G, E | the engineer may read their visits (`schedule_slots_read`) but not the board, which needs `projects.schedule.write`. Own and crew visits by `schedule_slots_engineer_starts_idx` and `schedule_slots_crew_starts_idx`, the rule the field app's `schedule_slots` collection already has (`packages/domain/src/sync/collections.ts:470`), confirmed ones only; at most 10 rows. A company's by `schedule_slots_entity_starts_idx`, in one statement in place of the board's nine. The goods of the job come from `jobDispatchesSql` (`inventory/job-dispatches.ts`), which answers for the caller's own jobs without any value |

**Indexes** (one generated migration; no table, no policy). I1 `dispatches (entity_id, delivered_at)` where delivered. I2 `sales_orders (entity_id, credit_held_at)` where a draft is held (no fix branch adds one). Each is made only if its plan at volume shows it is needed. I3 and I4 are Part B's.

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
| A first-call limit, a target, a dealer's limit, a cash floor that nobody set | each is a setting; the first-call limit is unset by default (`workshop-defaults.ts:685`) | the line says it is not set and who sets it: an Executive for the first-call limit (`crm.config.write`); an Executive, the General Manager or the Sales Team Lead for a target (`sales.targets.write`); an Executive or Accounts for a dealer's limit (`sales.credit.write`). The cash floor has no screen, so Home does not mention it |
| "Over 60 days" as the last bucket | the buckets are 30, 60 and 90 days (`workshop-defaults.ts:668`) | the four real buckets |
| "Past its limit" for a purchase order from the first late day | the product's own rule is 7 days | that rule, one place |

No figure, name, limit or rate of the drawing is copied into the app, its seeds or its tests as a client's fact.

### Shared rules
**Weight:** Home's limit is what `fu-page-weight` leaves (185 kB on its branch, 176.1 kB measured there); it does not rise. The page stays on the server; only the period choice, the sort and "Try again" are browser code, and the chart loads where it is shown. `components/home/margins.tsx`, `report-sections.tsx` and the Inventory view load only on their tab.

**Copy:** all in `en.json` under `home.*`, final plain English with plural forms, no role called by an internal name: "Tele-Caller (Lead Calling)" (F20) is `vs-settings`' or the lead's to rename, since every screen shows it.

**Journeys and pictures** (lead to confirm the number). One journey a role in `apps/web/e2e/home.spec.ts` (Part A) and `home-work.spec.ts` (Part B): it signs in, checks the title's count, follows every kind of waiting line and checks that the records there are those counted, and runs the accessibility check. Two more: a part that fails leaves the others and "Try again" brings it back; and a quiet day. Pictures of each home in light, dark and on a phone. Each journey makes its own records in its own company or person, and the page's clock is the journeys' test clock (`testNow()`, `apps/web/src/actions/support.ts:71`), or the day line never stands still; the home queries already take `now`. The specs that open Home today change with it: `targets`, `chief-briefing`, `inventory-home`, `margins`, `reports`, `converting`, `orchestrator` and `job-costs`; an assertion follows its block to the tab "Figures", and none is dropped.

**Tests:** `packages/domain/tests/queries/home-day.test.ts` (each new query: refused, another company's rows never seen, right counts, a limit not set), `reader-parity.test.ts` for each new read, unit tests for `home-waiting.ts` (every kind has a sentence and an address) and `screens/home.test.ts` for a person with several roles.

**Early check** (each part): the contracts `HomeDayDto` and `HomeWaitingDto`, the new queries with their tests and their plans at volume, the indexes, and the table of kinds with its addresses, before any screen. Part A shows with it the frame with one home, the cold caller's.

**Files owned.** Part A: `apps/web/src/app/(bos)/home/`, `apps/web/src/actions/home.ts` and new `actions/home-*.ts`, `apps/web/src/screens/home.ts` (all but the Targets form's helpers) and new `screens/home-waiting.ts`, `apps/web/src/components/home/` (new files `home-part.tsx`, `waiting.tsx`, `day.tsx` and one a role), `packages/domain/src/queries/home/`, `packages/contracts/src/dto/home.ts` and new `home-day.ts`, `apps/web/e2e/home.spec.ts` and `targets.spec.ts`' home pictures, the `home` keys of `en.json`, the `/home` entry of `js-budget.json` (never higher), one migration. Part B's are in its run file. The other specs named above: only their lines about Home.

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

### 23-12-2026, seat 14: early check
Opus 5.6 at high. Reads, counts and their tests only: no screen, no message, no command, no table, no policy, no definer, no migration. The slice stays Tier B: every read refuses a request over more than one company (`oneCompany()`), so none can cross companies in one statement.

**Built** (22 reads, all exported from `@shakti/domain`; the contracts in `packages/contracts/src/dto/home-day.ts`; the reads in `packages/domain/src/queries/home/`)

| File | Reads | Points |
|---|---|---|
| `calls.ts` | `homeCallbacks`, `homeTeamCallbacks`, `homeChatsWaiting`, `homeLateFirstCalls`, `homeLeadsWithoutOwner` | M1, M2, M4, M5 |
| `converter.ts` | `homeLeadsHandedOver`, `homeQuotesToday`, `homeQuotesUnanswered`, `homeOrdersPaymentLate` | M3 |
| `projects.ts` | `homeLateProjects`, `homeVisits`, `homeOwnVisits` | M6, M18 |
| `week.ts`, `people.ts` | `homeWeek`; `homePeople` | M7; M8 |
| `orders.ts` | `homeHeldOrders`, `homeOrdersByDay`, `homeUnpricedLists` | M12, M9 |
| `past-due.ts` | `homePastDue` | M11 |
| `goods.ts` | `homeDispatches`, `homeDispatchesWithoutEway`, `homeDispatchesToCollect`, `homePurchaseOrdersToApprove` | M13, M10 |
| `waiting.ts`, `lanes.ts` | what they share: the one company, the day in India, a waiting line and a lane | |

- **A waiting line** takes its count, its first time and its rows from one set in one statement, so the number on Home is the number of rows its list opens on. Three rows by default, or pages of up to 50 with a cursor, for `/home?list=`.
- **A lane** carries at most twelve marks and says how many more there are; what is still to do is kept before what is done.
- **Behind their permissions:** a purchase order's amount and whether the reader may approve it, only with `procurement.rate.read` (without it the rates are not read); how far a held order goes over the limit, only with `sales.credit.write`; no dispatch's value for anyone, since a transfer's is a cost; why a person is on leave is never read.

**Tests**
- `tests/queries/home-day.test.ts`, 72 tests, **seen to fail first**: 72 of 72 failed against unbuilt reads. For that run alone the set-up was loosened, uncommitted, because it calls three of the reads itself. Then 72 of 72 passed; the assertions were not changed in between. The fixture gained the `project_assignments` rows that confirming a visit writes in the product.
- By role: each of the 22 reads over all 11 staff roles (answered or refused as listed), an assistant and the workers. By company: each refuses two companies at once and a company the person has no role in; the same fixture in a second company is never seen; one person who is a Lead Converter in one company and the General Manager of the other gets each company's answer by the role held there.
- `src/queries/home/people.test.ts`, 6 unit tests (night shift, check-in under review or rejected, corrections, leave). Written after its code, so not seen to fail.
- `reader-parity.test.ts`: the 22 reads added; its 8 tests pass.

**Plans at volume** (`packages/domain/tests/spike/home-explain.ts --indexes --plans`, 23-12-2026, on the slot's Postgres, everything in memory: no block read from disk)
- **Rows:** made up, set-based, the same for each of the four companies: 50,000 leads over two years (5,700 open), 94,000 calls, 53,000 callbacks, 10,000 quotes, 8,000 orders with 15,500 payments, 4,000 projects (300 in progress) with nine steps, 10,000 visits, 8,000 dispatches, 2,000 purchase orders, 10,000 chats, 250 people with 60 days of check-ins; 5,000 items. Statistics were taken, and each read ran as `app_user` through `withRequestContext()`, for one company.
- **The rows were committed and then taken away,** not held in a transaction: the migrator may not take `app_user`'s role on this image, so rows not committed cannot be read under row security. The first full suite ran before any volume row was committed (one earlier attempt was a single transaction that failed and was rolled back), and the script counts 28 tables before and after: "every volume row is gone".

| Read | Reader | p50, 7 runs | The dearest statement |
|---|---|---|---|
| `homeCallbacks` | cold caller | 17.8 ms | 175 callbacks by `tasks_assignee_state_due_idx` |
| `homeTeamCallbacks` | team lead; GM | 14.0; 12.9 ms | 276 by `tasks_open_calls_due_idx` |
| `homeChatsWaiting` | cold caller; GM | 11.6; 22.7 ms | 172 waiting chats by `whatsapp_threads_waiting_idx` |
| `homeLateFirstCalls` | GM; team lead | 37.8; 33.6 ms | 26.9 ms: 5,764 open leads by `opportunities_open_created_idx`, a look at the calls of each |
| `homeLeadsWithoutOwner` | GM | 8.6 ms | `opportunities_entity_owner_idx` |
| `homeLeadsHandedOver` | Lead Converter | 9.4 ms | their 3,000 leads by `opportunities_entity_owner_idx` |
| `homeQuotesToday`, `homeQuotesUnanswered` | Lead Converter | 10.6, 9.5 ms | `quotes_open_valid_until_idx` |
| `homeOrdersPaymentLate` | Lead Converter | 16.7 ms | 433 by `payment_milestones_open_due_idx` |
| `homePastDue` | Executive; Lead Converter | 13.3; 10.7 ms | the same 433 |
| `homeHeldOrders` | Executive | 18.4 ms | 2.4 ms: 8,024 orders of the company for 60 held |
| `homeOrdersByDay` | Executive | 7.8 ms | 602 by `sales_orders_entity_confirmed_idx` |
| `homeUnpricedLists` | Executive | 28.2 ms | 16 statements for 5 lists, three a list |
| `homeLateProjects` | GM | 17.1 ms | 2,331 steps of the projects that can be late |
| `homeVisits`, `homeOwnVisits` | GM, engineer | 7.3, 10.7 ms | `schedule_slots_entity_starts_idx`, `_engineer_starts_idx` |
| `homeDispatches` | GM | 39.2 ms | about 25 ms of it planning the policies; 7,913 delivered read twice, 1.9 and 1.4 ms |
| `homeDispatchesWithoutEway`, `homeDispatchesToCollect` | Accounts, GM | 20.1, 11.8 ms | 40 ready by `dispatches_entity_state_idx` |
| `homePurchaseOrdersToApprove` | Executive | 5.6 ms | `purchase_orders_entity_state_idx` |
| `homeWeek` | GM | 36.0 ms | 20.7 ms: the company's 50,697 leads read once for both weeks. It was 51.3 ms while each week had a scan of its own |
| `homePeople` | HR Admin | 34.5 ms | 5.3 ms, leave of 250 people |

**The indexes: none made (lead to confirm).** With I1 the dispatch statements fall from 1.9, 1.4 and 1.7 ms to 0.4 ms each, with I2 the held orders from 2.4 to 0.5 ms; the reads themselves go from 39.2 to 36.7 ms (`homeDispatches`), 36.0 to 34.7 ms (`homeWeek`) and 18.4 to 16.4 ms (`homeHeldOrders`). By the brief's rule the plans do not show a need at two years of rows. Without them these three statements read all of a company's delivered dispatches or orders, so their cost grows with its history; `--indexes` measures them again.

**Checks.** The suites ran on a new, empty database with no volume row in it; every other check ran on the same code (`23169d072`; only documents changed after it).

| Check | Result |
|---|---|
| `pnpm test:security` | **not green: 1 failed.** db 3,847 passed (117 files); domain 3,111 passed, 1 failed (193 files); the failure stops the chain before web |
| `pnpm --filter web test:security`, straight after it | 862 passed, 3 skipped (75 files) |
| `home-day` and `reader-parity` alone | 80 passed |
| `pnpm typecheck`; `pnpm lint`, whole repository; `pnpm format:check` | passed |
| Unit tests of contracts and domain | 382 and 4,317 passed |
| `check-doc-links.py` | before this report 1 problem, `docs/runs/phase7/vs-kit.md` linked from nowhere, which came with the line; naming it here hides that |

**The one failure comes from the line, not from this slice.** `packages/domain/tests/security/shared-writes.test.ts`: `agents.inbox.dismiss` and `agents.inbox.reject` were missing from `shared-write-commands.ts` in the line this branch started from (`b71ceea69`). `fix/fu-phone-signout` has filed both since (`cf4c09d00`), and that is the only difference between its `tests/security` folder and this branch's. So nobody needs to file them again: the domain suite stays red here until this branch takes the line. That it is then green is expected, not run.

**Two failures that only a used database shows.** Two earlier full runs on one database had them, the clean run did not. They will catch any slice that runs the suites twice without a new database:
1. `packages/domain/tests/queries/admin-lists.test.ts`, "says of each whether every company they work in is in the request": it never removes its people and lists whoever sorts after its own random tag, so it meets an earlier run's person or not by the luck of the tag.
2. `apps/web/tests/sync.test.ts`, "pages a round and carries on from each page": it pages every active stocked item three at a time and gives up after 99 pages, about 297 records. The suites leave their items: 177 after one full run, 338 after two, and 183 after the clean one, so a single run has room for about 110 more.

**Not run:** `pnpm test:security` with this branch on today's line; the build, the page weight, `copy-lint`, the journeys and pictures (nothing in `apps/web` changed); `pnpm db:docs` (no schema change); the reads with several people at once.

**Assumptions**
- *Handed over* means an open lead of one's own whose lock still runs and that its owner never called; nothing records when it was handed over.
- *Quotes that lapse today* are drafts and sent quotes that still hold and end before midnight in India; those are left out of *no answer*.
- *This week* starts on Monday; last week is counted to the end of the same weekday. A first call not yet due is left out of the week's share. Orders by day compare to the same day of the month.
- *Not in yet* starts at the shift's start, without its grace minutes. Who has no shift is counted apart, since nobody can say whether they are due. A night shift is judged by the day it began.
- The Lead Converter's lines are the person's own, whatever wider rights they hold.
- A group price list answers in every company, so the page shows it once by its id.
- M11 is a file of its own in `queries/home/`, not in `finance/ageing.ts`: `fu-finance-speed` changes that file, and the test holds both to the same open payments.
- The brief's `file:line` were checked on this line; five had moved and are corrected above.

**For the merge:** the line has moved by 99 commits since `b71ceea69`; both sides change `packages/domain/src/index.ts` and `reader-parity.test.ts`. No skill was loaded: the brief's reads needed none of this session's.

**Left for the screens:** the table of kinds with their sentences and addresses (`screens/home-waiting.ts`; the brief puts it in the early check, the lane's note leaves out everything of a screen), the actions that ask company by company, `/home?list=`, the frame with the cold caller's home, the copy, why a dispatch cannot leave (`readDispatchHolds`), the journeys and the pictures.

### 24-12-2026, seat 6: done
**GitHub's run 51548976912 on `f4764f414` is finished and red.** What it found that was this branch's is mended and pushed (`3df7f8b09`, `11ce940f1`); neither commit changes the app, only the seed of Home's day, one journey's word and a test's list. No whole suite has run since those two commits.

| What failed on GitHub | Cause | Now |
|---|---|---|
| Domain suite, 1 of 3,543: `several-company-reads.test.ts` | the nine reads of Home's day were not in its list | listed as "always one company", which each is (`inEach`); 10 of 10 here |
| `visits.spec`, its two tests, in every project | the seed's unreadable chat, made so for "a part that does not answer", broke the Messages page of every Executive of the company | the chat is unreadable to Home alone; passes here on desktop-dark and phone |
| Picture `hr-shifts` | the seed's shift stood in the company's list of shifts | the shift and the leave type are archived; `hr.spec` passes here, the picture is not compared |
| Pictures `procurement-vendors`, and on the phone `procurement-vendor-sheet-no-rates` | the seed's supplier answered that journey's search | it has another name; `procurement.spec` passes here, the pictures are not compared |
| Pictures of Home, `chief-briefing-card`, `inventory-home-gm-view`, `notification-centre` | Home is new, and stands behind the notifications | for the prep, below |
| `dispatch`, `dispatch-gates`, `expense-approval`, `orchestrator`, `returns`, `salary-sheet`, `stock-counts`, `schedule`, and the other pictures | they fail on `feat/vs-shell`'s own runs too, by name, and all pictures but `notification-centre` by nearly the same count of points | the line's |

The db suite, the web suite, Lighthouse, the load harness, the build, the unit tests, lint and typecheck passed there. The pictures GitHub made could not be opened from this session (their host is not allowed), so the causes above were found by reading, and by repeating `visits.spec` here.

Opus 5.6 at high. The seats before built the reads (above) and most of the screens (23 and 24-12-2026, `7f7fa922b` to `9c2bba84f`); this seat took the frame in, found why the journeys failed, held every figure against its list, looked at every screen beside the drawing and mended what follows. Skill loaded: `vercel-react-best-practices`.

**What stands**

| Part | Files in `apps/web/src` |
|---|---|
| The page: the title of the day, the header's actions, the tabs *Today*, *Figures*, *Stock*, and `/home?list=` | `app/(bos)/home/page.tsx`, `components/home/home-part.tsx`, `part-failed.tsx`, `list.tsx`, `reads.ts`, `words.ts` |
| The day line | `components/home/day.tsx`, `screens/home-day.ts` |
| What waits, and the table of kinds with each sentence, button and address | `components/home/waits.tsx`, `waiting.tsx`, `screens/home-waiting.ts` |
| The five roles' figures | `components/home/targets.tsx`, `lead.tsx`, `manager.tsx`, `executive.tsx`, `period-choice.tsx`, `briefing-card.tsx` (short) |
| What Home showed before, on the tab *Figures* | `components/home/figures.tsx`, `sections.tsx` |
| The actions, one transaction a company | `actions/home-day.ts`, `actions/home-support.ts`, `actions/home.ts` |
| Four lines more than the early check: new leads, late purchase orders, leave, claims | `packages/domain/src/queries/home/answers.ts`, `calls.ts`, `goods.ts`, `kinds.ts` |

No table, policy, definer, command or migration. **The branch stands on `feat/vs-shell` at `5935aa194` and `main` at `bbf2ef661`**, by merge commits; the migrations that came are theirs.

**Mended by this seat**
- A person in no team is told so on their target, and a caller's queue is called late where its time has passed, as the drawing says ("5 late calls in your team").
- Converting's steps each have a sign of their own; new leads stand under the callbacks; the count beside the Executive's "Waits for you"; "See who owes" as a button; a late or waiting purchase order names its supplier first.
- "Everything else on this page is up to date" was untrue when two parts failed. It now says "What you can see on this page is up to date."
- The seed of Home's day gives the quiet person a team, and its teams ids of their own, so that a second seed does not stop.

**Why the journeys failed.** The Sales Team Lead's looked for a role the kit's choice does not have (`radiogroup`; it is a `group`). The Executive's expected a village beside a customer past due, which that read never gives, because it adds up all of a customer's sites. The four of `inventory-home` pass on the merged branch in all three projects; their earlier cause was not found again.

**Every figure and its list**

| Figure | Opens | Held by |
|---|---|---|
| Each line of what waits | its area's list where that shows the same rows, else `/home?list=` | `home-day.test.ts`: every kind of every role, by its ids; one company and two |
| Held orders, chats | `/orders?show=held`, `/messages` | the same rows as the area's own read; a person of two companies |
| Past due, late projects, not in yet | `/home?list=`, one company or all | count and ids; one company and two |
| "Calls to make now" | `/calling` | the queue's length |
| A caller's late and waiting calls | that caller's queue | the queue's length, its due and its late first calls; one company only |
| Purchase orders late, to approve | their report | the report's rows; one company only |
| Leave, claims | their screens | the screens' rows; one company only |
| Orders this month, this week's figures, open leads, at work, on leave | orders, reports, the leads board, attendance | **not exact:** those pages have no such filter in their address; the link opens the area |

**A part that does not answer, tried for real.** A second session held `tasks`, then `dispatches`, locked while Home opened. The page came at once with grey shapes in the parts concerned; the others were there within 3 seconds. After 10.7 seconds (the roles' lock limit) each part concerned said it could not be loaded, with a reference and "Try again"; the rest stood. After the lock was freed one press brought all of them back. What waits is read in one transaction a company, so one unreadable kind takes the whole list, not its line. A read that is slow for another reason than a lock may take 30 seconds.

**Pictures.** Taken from the built app with this VM's Chromium, looked at and not committed: the five roles, an Executive of four companies, the quiet day and the failed part, in light and dark on the computer and the phone; the five roles at 320 px; the General Manager at higher contrast and in forced colours; the list and the tab *Figures*. After the last mends of words and signs, the converter, the team lead, both Executives and the failed part were looked at again, dark and at 390 px. No page slides sideways. By keyboard the order is that of the page and nothing focused is covered.

**Beside the drawing**

| The drawing | Home | Why |
|---|---|---|
| The day line slides sideways on the phone | a list down the hours | the brief, point 6, and the kit |
| Callers on the phone in one line each | a card each, with every figure | the kit's plain table; it is the longest page (3,060 px) |
| "Start with Lalita D." | "Open Converting" | Converting has no address for one lead |
| Call, Size pump, Give out | Open | the line opens the record; there it is done |
| Chats in a block of their own | in the one list | one list of what waits |
| Title "Nobody waits for you right now" | "Today", with that sentence as the list's heading | the title counts one thing, and others may wait |
| Three ages of money | four | the product's own (30, 60, 90 days) |
| "Late" lane of first calls | only once a time limit is set | nobody has set one; the page says so |
| Figures in lakh | whole rupees | exact, and as the list shows them |
| No morning summary, no tabs | both | they were on Home and have no other place |

**The checklist, by screen** (points 1 to 9 of [visual-build](visual-build.md); 10 by the audit's nine questions, since the critique skill is not in this session)

| | Caller | Converter | Team lead | GM | Executive | List |
|---|---|---|---|---|---|---|
| 1 to 6, 9 | yes | yes | yes | yes | yes | yes |
| 7 weight | 183.3 of 185 kB; Lighthouse passed on GitHub | same | same | same | same | same |
| 8 journey and pictures | yes; Linux pictures to make | same | same | same | same | same |
| 10 critique | 9 | 9 | 8 | 9 | 9 | 9 |

What keeps each from 10: the **caller** and the **converter**, on the phone the day stands before the first thing to do, which is near the foot of the first screen; the converter's button does not start with the first customer. The **team lead**, a card of six figures for each caller makes the phone page long, and three buttons to sort stand above it: below the 9 the checklist asks, and the kit's to mend (below). The **General Manager**, the week's figures open the reports, not their rows. The **Executive**, the same for the month's orders, and with four companies the morning summary is long. The **list**, it says "Late" and not how late for a callback.

**Missing in the kit and the shell (not touched)**
1. `PlainTable`: a one-line form for the phone (a name, one figure, the rest in small words), as the drawing has the callers. This is what holds the team lead at 8.
2. `DayLine`: the hour beside "Now" is left out (12:00 at 11:00).
3. The main button has no edge in forced colours, so it reads as plain words.
4. `BarChart`: the figure stands under its bar; the drawing has it at the end.

**For the prep, on Linux, each project on a fresh database**
- New: `home.spec.ts` `home-caller`, `home-list`, `home-converter`, `home-lead`, `home-quiet`.
- To make again: `targets.spec.ts` `home-team-lead`, `home-caller-with-target`, `home-caller-no-target`, `home-caller-progress`, `home-accounts`, `home-general-manager`, `home-executive`; `chief-briefing.spec.ts` `chief-briefing-card`; `inventory-home.spec.ts` `inventory-home`, `inventory-home-section`, `inventory-home-gm-view`; `notifications.spec.ts` `notification-centre`; `teams.spec.ts` `teams`, since the seed adds two teams in RCREF.
- Not to make again for this branch: `hr-shifts`, `procurement-vendors`, and on the phone `procurement-vendor-sheet-no-rates` (on the computer it fails on `feat/vs-shell` too). If one still differs, the seed is at fault.

**Plans of the lines added after the early check**
`home-explain.ts --plans`, 24-12-2026, the same rows as before with 40 late purchase orders, 30 requests for leave and 2,000 claims a company more; as `app_user`, one company, all from memory; every volume row taken away after.

| Read | Reader | p50, 7 runs | The dearest statement |
|---|---|---|---|
| `homeNewLeads` | cold caller | 11.9 ms | 7.6 ms: their 3,000 leads by `opportunities_entity_owner_idx` (it counted none: the made-up leads have calls) |
| `homeLateCallbacks` | cold caller | 10.3 ms | 1.5 ms: 175 by `tasks_assignee_state_due_idx` |
| `homePurchaseOrdersLate` | GM | 3.9 ms | 0.2 ms: `purchase_orders_entity_state_idx` |
| `homeLeaveToDecide` | GM | 2.9 ms | 0.3 ms: `leave_requests_waiting_idx` |
| `homeClaimsToCheck` | GM; Accounts | 5.9; 5.4 ms | 0.2 ms: `expense_claims_state_idx` |

The 22 reads of before are within a few milliseconds of their earlier times, but `homeDispatches` (54.2 against 39.2 ms) and `homeDispatchesWithoutEway` (28.4 against 20.1 ms); another builder was using the machine.

**Checks**
On `bc16c5719`, unless said otherwise. The line taken in after it (`5935aa194`) changes the field app and the phone's sign-in in `web` and `contracts`, with pictures and documents; only `web`'s typecheck was run again on it.

| Check | Result |
|---|---|
| `pnpm typecheck`, whole repository | passed |
| `pnpm lint`, whole repository; `pnpm format:check` | passed |
| `pnpm copy-lint` | passed on `08c855950`; since then only two unused keys taken out and the order of keys |
| `pnpm --filter web test` | 3,252 passed, 1 skipped (337 files) |
| `pnpm test`, the other packages, on `08c855950` | all passed (domain 4,443, contracts 382, ui 253, db 242) |
| `apps/web/tests/home-day.test.ts` on Postgres | 21 passed, on `32bb1bd55`; not again since the reads were wrapped anew in `bc16c5719` |
| `pnpm build`; `js-budget` | passed; `/home` 183.3 of 185 kB, `/leads` 189.8 of 194 kB, no limit raised |
| `home.spec.ts` with `inventory-home.spec.ts`, pictures not compared | 40 of 40 in each of the three projects, on `3ff3913fe` |
| `home`, `inventory-home`, `targets`, `teams`, `margins`, `converting`, `job-costs`, `chief-briefing`, `orchestrator`: the build of `f4764f414`, an empty database seeded once, pictures not compared | 84 of 84 in each of desktop-light, desktop-dark and phone, the 26 of the sign-in set-up included; no retry |
| `home`, `hr`, `inventory-home` on `3df7f8b09`; `home`, `visits`, `messages`, `procurement` on `11ce940f1`; the same database seeded again, pictures not compared | 45 of 45 on desktop-light and phone; 56 of 56 on desktop-dark and phone |
| `web` and `@shakti/domain` typecheck, lint of the files changed, on those two commits | passed |
| `pnpm test:security` in full | **not run here.** GitHub on `f4764f414`: db and web passed; domain 3,542 of 3,543, the one mended since |

**The journeys that failed earlier in the day,** `chief-briefing`'s notice and `orchestrator`'s visit to approve, did so on a database that several runs had used. The code between that run and this one differs only by the line's field app and phone sign-in, so the used database is the cause: the visit's suggestion can be approved once, and the notice gives way to newer ones.

**Assumptions**
- "Late" for a team lead's caller is a callback whose hour has passed or a first call past its limit, though Calling's own column says "Calls due" for the first.
- The team lead's *late* and *waiting* figures are opened by the caller's name in the same row.
- A caller's queue opened from a line shows all their waiting leads, the late ones first.
- The leave screen shows at most 100 rows, so a longer list is cut there.

**Not done**
- The full security suite on the last two commits, and every journey together: the line's own failures hide what comes after them in the same test, so the next run on GitHub is to be read again.
- A person of two companies was not held against the lists marked "one company only".
- `check-doc-links.py` names one broken link, in `fu-label-files.md`, which came with the line.

### 24-12-2026, the lead: GitHub runs it, and the page is as good as done

GitHub's run on `f4764f414` has started: every suite and journey has an empty database of its own there. Report `done` now, with what stands; the seat session empties 54331 by `fresh-db.sh` when nothing of its own runs on it, and what GitHub finds comes back here. The review by seat 17 opens on your report. Good work on every figure and its list; the ones marked *not exact* open their area until that area has the filter.

### 24-12-2026, the lead: the review of Home

This is the page everybody sees every morning, so **all nineteen are mended, L11 included,** in one round, H1 to H3 first:

1. **H1:** every period with a target shows, the role's own first. "No target" is said only when no period has one.
2. **H2:** the page asks only the companies whose section names the kind, for the lists and for the lists behind the figures; the test walks what the page asks, with a person of two roles in two companies.
3. **H3:** the day line of a team lead never pushes *Needs you* off the first screen, on a phone neither. **On a phone the order is: Needs you, then the team's day.** On the computer the day line has at most six people, whoever has something late first and then what comes next, at most three marks each, "and n more" to the queue; a lane of its own for each caller stands on the queue, not on Home.
4. **M1, M2, M3, M5, L2 and L3** as the reviewer says. For M3 the figure leads to `/leads` with its filter. For M5 the briefing keeps only what no line above says.
5. **M4:** by the room there is, in rem, for every column of Home.
6. **L5:** "Cannot leave", in both places.
7. The callers' short form on a phone comes with `feat/vs-kit-rows`, which merges first; take it in when it is reported.

GitHub's run showed nothing else but pictures. Then `report: vs-home fixes` with your scores; the same reviewer looks again. **The bar for this page is 9 or more on every one of the five homes.**

### 24-12-2026, the lead: one more for this round, from the homes of the work

`homeVisits()` counts visits confirmed and done, while the schedule it opens also shows the times kept and not confirmed, so the General Manager's and the Executive's line says fewer than the page. It counts what the schedule shows (`homeSchedule()` on `feat/vs-home-work` is the read). And Home's two lines of purchase orders open Buying's list (`/procurement/orders?view=attention&only=late`, `&only=approve`) once `feat/vs-buying` is on `main`.

### 24-12-2026, the fix round (seat of lane 922, in the cloud)

All nineteen findings of the review and the lead's point about the visits are in. Each mend was undone for a moment to see its test fail, but for those the last column names.

| # | What was done | Test |
|---|---|---|
| H1 | Every period with a target shows, the role's own first; "No target" only when no period has one | `home.test.ts`; `home.spec.ts` (the caller has a target of the day and of the month) |
| H2 | The page and the lists ask only the companies whose section names the kind (`homeList()`, `companiesOf()`) | `tests/home-day.test.ts` walks every link of the page for people of two roles in two companies; `home-waiting.test.ts` |
| H3 | At most six callers, the most late first, then whose call comes next. A caller's late calls are one mark, with at most two calls to come beside it, the second only where it fits. "and n more" opens the queue. On a phone *Needs you* stands before the day | `home-day.test.ts`, the domain's `home-day.test.ts`, `home.spec.ts` (the order on each screen) |
| M1 | A price list of the whole group is counted and listed once (`shared` in the answer) | `home-waiting.test.ts`, the domain's |
| M2 | A new read, `homeTeamCallsLate`: late callbacks at any stage and late first calls, by person, so the converters' are told too. A caller's line opens the queue only where the queue shows as many, else a list of its own | the domain's `home-day.test.ts`, `home.spec.ts` |
| M3 | "Open all leads" leads to `/leads` | `home.spec.ts` |
| M4 | Every column of Home goes by the room its container has, in rem | `home.spec.ts` with the text at twice its size, GM and quiet; not undone |
| M5 | The morning card's checks keep only what no line above says, and each opens the right list | `home-briefing.test.ts`, `home.spec.ts` |
| L1 | Nobody is told their own name | `home.spec.ts`; not undone |
| L2 | The main button opens the caller with the most late calls of both kinds | `home-waiting.test.ts` |
| L3 | Late first, then oldest first | `home-waiting.test.ts`, `home.spec.ts` |
| L4 | "More than n next steps" where Converting did not read every lead | `home-day.test.ts` |
| L5 | "Cannot leave" on the day line and in the list | `home.spec.ts`; not undone |
| L6 | Links of the parts are 44 px high on a phone | `home.spec.ts` (GM); not undone |
| L7 | The number beside a title counts things, not lines | `home-waiting.test.ts`, `home.spec.ts` |
| L8 | A list that is not the person's says so, with a way to Home and no "Try again" | `home.spec.ts`; not undone |
| L9 | The button of a quiet Home wraps | `home.spec.ts`; not undone |
| L10 | No chart of two flat lines, no "0 of 0", "nothing waits" once | `home-day.test.ts` for "0 of 0"; the chart and the sentence were looked at only |
| L11 | [phase1](../../03-roadmap-appendix/phase1.md) tells today's Home | |
| The lead's point | `homeVisits()` counts what `scheduleBoard()` shows of the day: every visit not cancelled that touches it. A time not confirmed says "Not confirmed yet" on the line | the domain's `home-day.test.ts`, held against the schedule's own read |

**H3, measured** (top of *Needs you* in px, screen 1360 × 900 and 390 × 844; page in kB)

| Day | Computer, before | now | Phone, before | now | Page, before | now |
|---|---|---|---|---|---|---|
| The journeys' day | 495 | 371 | | 143 | 201 | 189 |
| One company, 8 callers more | 1,871 | 603 | 7,561 | 143 | | 278 |
| Four companies, 8 each | 6,281 | 603 | 24,121 | 143 | 1,600 | 494 |

"Before" is the reviewer's figure, but the first row, which is this round's first mend. The highest line it can draw (six callers, two of them on two rows) would put it at about 680 px, reckoned and not measured.

**M4, measured** with the browser's own text at twice its size: at 1,280 px every part of the GM's, the Executive's and the team lead's Home is 703 px wide in one column and the GM's page is 4,852 px high (28,080 before). At 400 px a quiet Home does not scroll sideways (93 px too wide before).

**Differences from the drawing, and choices of mine**
- Late callbacks of one's own are one line ("3 callbacks are late") where the drawing names the next customer; the day line above names them.
- The lead's "at most three marks" is one mark for all late calls and two for what comes next, since marks side by side in one hour took a row each and were most of the height.
- On a phone the reading order of a screen reader stays the computer's (the day, then *Needs you*); only what is seen changes place.
- `/leads` takes no filter from its address, so "31 open leads" opens all leads, not exactly those. The filter is the leads screen's to add.
- The morning's written summary is the assistant's text of 08:00 and can name what a line says too; only its checks are filtered.
- `ProgressMeter` had no user left and is gone, as [vs-kit-more](vs-kit-more.md) leaves to Home.

**`feat/vs-kit-rows` is taken in** (`1df338be3`, reported done, with `main` up to #487 and the cancelled visit), by a merge commit; the branch adds no migration. What that asked of Home:
- **The callers on a phone** are the kit's rows: the name, the measure they stand in order of at the right, and late calls and waiting in the line under it. The other three measures are left out there; the buttons above change which one shows. The page of one company with 8 more callers is 3,983 px high, 5,626 before.
- **Who came and who left** (`fu-team-day`, from `main`): the callers' table names everybody who worked in the team in the period, the day they joined or left, why one of the team has no target, and the note that figures are for their time in it. One who left shows no late calls and no queue. The tests that came with it now hold my table: `sections.test.tsx` and the journey of `targets.spec.ts`. The caption is "Work done in your team", since one who left is no caller of it.
- The journeys' people are in their team since long before (`setup/home.ts`), or their calls would count for no team.
- Git had dropped `print.stockCount.empty` from the catalogue without a conflict. It is back, and every other key was compared with both sides.

**Not in this round**
- **The two purchase-order lines to Buying's list:** `feat/vs-buying` is not on `main`. Two addresses in `home-waiting.ts` change once it is.
- **`main`** after #490: #491 came while the checks ran. It merges without a conflict and is left to the pull request.

**Plans at volume** (`home-explain.ts --plans`, on the slot's Postgres before the merge, one company, as `app_user`, 200,000 leads; every volume row taken away after)

| Read | Reader | p50, 7 runs | The dearest statement |
|---|---|---|---|
| `homeTeamCallbacks` | team lead; GM | 18.4; 13.7 ms | 2.9 ms: `tasks_open_calls_due_idx`, 269 rows |
| `homeTeamCallsLate` (new) | team lead; GM | 103.9; 92.6 ms | 92 ms, 2,796 late calls: `tasks_open_calls_due_idx`, `opportunities_open_created_idx`. About 35 ms of it is the row rule of `tasks`, which reads the visible leads in one pass over `opportunities` |
| `homeUnpricedLists` | Executive | 23.9 ms | 0.1 ms |
| `homeVisits` | GM | 10.3 ms | 0.3 ms: `schedule_slots_entity_starts_idx` |

The new read is Home's dearest for a team lead. It runs in its own part of the page and once a company.

**Checks**

| Check | Result |
|---|---|
| `pnpm lint`, whole, on `d43f67a62` | passed; it had named three faults in `screens/home-day.ts` and two in `queries/home/calls.ts`, all mended |
| `format:check`; `copy-lint` | passed |
| `pnpm typecheck`, whole, on `d43f67a62` | passed |
| `pnpm test`, every package, on `d43f67a62` | passed: web 3,530 (1 skipped), domain 4,472, contracts 382, ui 271, db 249 and the rest |
| On Postgres: `home-day`, `reader-parity`, `several-company-reads`; web's `home-day` | 112 passed; 24 passed (the second before the merge) |
| `pnpm build`; `js-budget` | passed; `/home` 183.6 of 185 kB |
| Journeys `home`, `inventory-home`, `targets`, `teams`, pictures not compared, after the merge | 60 of 60 in each of desktop-light, phone and desktop-dark |
| Journeys `margins`, `converting`, `job-costs`, `chief-briefing`, `orchestrator`, `reports`, before the merge | passed in each of the three projects |
| `check-doc-links.py` | the one known finding, `fu-label-files.md` |
| `pnpm test:security`, whole, on an empty database, on `e88e387e9` | db 3,964 and domain 3,751 passed; web 996 passed, 3 skipped, 1 failed, the same as in GitHub's run 51622027675. **The one:** the clean-up of "the late calls of a team lead are those of the queue each line opens" left its caller in the record of who was in which team, which came with `main`. It clears that record by `clearTeamChanges()` now; what it checks is unchanged, and the file passes again, 24 of 24. It has not run whole since |
| Journeys `home`, `inventory-home`, `targets` on `d43f67a62`, on the database the security suite had used | 54 of 56 in each project. The two that failed, the General Manager's and the group Executive's, count late projects: the suites had left the company 61, and a list shows 50 a page. On an empty database they passed on GitHub |

**GitHub's run 51622027675** (`a5ebc5d62`), read journey by journey: every first try that failed did so on a picture, but one (`dispatch-gates.spec.ts` on the phone, which passed on its second try). Of its other three findings the class table's was settled in the page and not in the kit: the phone's order is written `[order:2]`, a form the table knows, so `cn-classes.ts` is untouched and its test passes.

**On the merged tree** (25-12-2026, 01:40 IST). `main` is taken in at `10c43f0cd` (#490, with #489) by one merge commit, `2720907dc`: no conflict, no migration of this branch, and no difference from `main` in the kit, the tokens, the shell or the budgets. Every message key was compared with both sides, and none was lost.

| Check | Result |
|---|---|
| `pnpm typecheck`, whole; `pnpm lint`, whole; `format:check`; `copy-lint` | passed |
| `pnpm db:generate`; `pnpm db:docs` | no change; no difference |
| `pnpm test`, every package | passed: web 3,676 (1 skipped), domain 4,491, contracts 382, ui 272 (the class table with it), db 249 and the rest |
| `pnpm build`; `js-budget` | passed; `/home` 183.6 of 185 kB, no limit changed |
| On Postgres, domain: `home-day`, `reader-parity`, `several-company-reads` | 113 passed |
| On Postgres, domain: `home`, `home-reports` | 21 passed |
| On Postgres, web: `home-day` | 24 passed |
| Journeys `home`, `inventory-home`, `targets`, pictures not compared, phone and desktop-light, on the used database | 54 of 56 in each. The two are the same as above, for the same cause: 61 late projects left by the suites, 50 on a page |

**Left to GitHub**, on empty databases: the whole security suite, every journey, and the pictures.

**Pictures for the prep, on Linux:** `home-caller` (now with a month's target), `home-list`, `home-converter`, `home-lead`, `home-quiet`, `home-team-changed` (`targets.spec.ts`, whose page is new), and all the pictures of Home the report of `done` names, since the parts and links moved.

**My scores** (the checklist's points 1 to 9 are met on each, but the Linux pictures)

| | Caller | Converter | Team lead | GM | Executive | List | Quiet | Part failed |
|---|---|---|---|---|---|---|---|---|
| 10 critique | 9 | 9 | 9 | 9 | 9 | 9 | 9 | 9 |

What keeps each from 10: the **caller** and the **converter**, on a phone the day still stands before the first thing to do. The **team lead**, on a phone three buttons to sort stand above the callers, and a row with a late call is taller than its neighbours (the kit's). The **GM**, the week's figures open the reports, not their rows. The **Executive**, the same for the month's orders, and four companies make a long morning card. The **list** says "Late" for a callback, not how late. The **quiet** Home and the **failed part** are plain, with one more button than they need.

### 24-12-2026, the lead: the clean database

Not blocked: the seat's own session makes it (`fresh-db.sh` on this slot's database, `seats/readme.md`) and starts the agent again. Beside that a run on GitHub is started for this commit, where every suite and every journey has an empty database of its own; its pictures differ for now and say nothing. Whichever is there first counts; then the done report.

### 24-12-2026, the lead: what GitHub's run of Home says

Run `51622027675`, every suite and journey on its own empty database. **Three things are Home's:**

1. *Unit tests,* `packages/ui/src/cn-classes.test.ts`, two cases: `order-2` (and what stands beside it) has no kind in `cn-classes.ts`; add it.
2. *Lint:* line 266, columns 29 and 44 of one file: "Default value is useless because the property is not optional" (`@typescript-eslint/no-useless-default-assignment`), two errors. `pnpm lint` names the file.
3. *Security suite, web,* `tests/home-day.test.ts` "the late calls of a team lead are those of the queue each line opens": its clean-up deletes a user whom `team_membership_changes` still names. On an empty database it always fails.

The db and domain suites have not failed. **The journeys:** all others are pictures that are new or drawn on the old frame, and the second tries that follow from them (a journey in order finds what its first try left). The lead makes Home's pictures on GitHub once `main` is in: #489 is merged and #490 (the shared rows) follows, so take `main` in when #490 is there, mend the three, and report `vs-home fixes`. No database is needed for that.

### 25-12-2026, the lead: #490 is on `main`

The shared rows, with their review's mends, are on `main` (`feat/vs-kit-rows` is gone). Take `origin/main` in now, mend the three points of GitHub's run, and report `vs-home fixes` with the list of pictures. No database is needed for it: the lead runs everything on GitHub once the report stands.

### 25-12-2026, the lead: the check's four points, before Home merges

4,412 figures and not one differs. **N1 to N4 and the rest of H1 now, and nothing else but what the browser part still finds;** Home merges tonight or in the morning without a label, and Prices waits for its pictures.

- **N1 and N2, in one place.** `homeReach()` takes the grants held in every company viewed (`principal.permissions`) as a fourth argument, and `opens()` is true only where the company's own grants **and** those open the screen, as `screenAccess()` will ask. **Every** link of Home goes through it, the ones written as a plain address too (`/calling`, `/converting`, `/reports`, `/orders`, `/leads`, `/targets`, `/inbox`, a caller's queue, a project, the team's attendance): one small part for a link that may not open, which then leaves the words without it. What Home can show by itself stays a link: its own lists (`?list=`), whose rows have a button only where it opens. `lateCallsHref()` leads to the queue only where `calling` opens, else to Home's list.
- **What the person is told:** when viewing several companies takes away screens their role opens in one of them, one line under the day says so: "Some pages open for one company at a time. Choose the company at the top to open them." Not when nothing is taken away.
- **A test that walks:** for each of the 20 pairs of day roles, every address on Home's page answers a page and not "not found" (the unit of the links by `visibleNav()`, and one journey with a person of two roles).
- **N3.** The steps of several companies in Converting's own order (`next-best-action.ts`), then by time; one function of the domain says the order, for both pages.
- **N4.** "and n more" of the callbacks has no link, but for a converter, where it leads to Converting.
- **H1.** A team's target of the month shows as the persons' do: every period with a target, the role's own first; "No target" only when no period has one.

The pictures are in (8a7834f2a); name those that change. `report: vs-home ready`. Seat 20 looks at N1 to N4 alone.

### 25-12-2026, the lead: what the browser part adds, into the same round

- **N1b, with N1.** A screen's name is not enough: `opens()` is true only where the scope held in every company viewed is as wide as the one held in that company, for each grant the screen asks. Then a record read at *team* or *all* in one company is no dead link behind an *own* of the other. The walk over the 20 pairs follows the rows of Home's lists too, all 506 links.
- **N5.** For a General Manager and an Executive *Needs you* stands before the day, on a computer too, and a lane of the day draws three rows at most, then "and n more" (a link where the area's list opens). What waits then begins on the first screen with four companies.
- **N10.** The page itself holds the parts in the order they are read: the keyboard never goes back up. What stands elsewhere on a computer is moved by the layout there.
- **N6** here too: the figure is a link only where its list holds just these. **N7:** the quote's number and amount. **N9:** the place first. **N8** goes with N4. **N11** is the kit's, for `feat/vs-shell-panels`.

### 25-12-2026, the round before the merge (lane 1063, in the cloud)

| # | Mended | Where |
|---|---|---|
| N1, N2 | `homeReach()` takes the grants held in every company viewed. Every link of Home goes through it, the plain addresses too; `ScreenLink` is the one small part for words whose page may not open. Words that only name the way ("Open orders", "Open all leads", "See who", "All 10 in Converting") are left out there, names and counts stay as words | `screens/menu-access.ts`, `components/home/` |
| N1b | `opens()` also asks, for each grant the screen's menu item names, that the scope held everywhere is as wide as in that company. This holds for all screens, not only the four of the check. `/hr/leave` asks `hr.leave.approve` beside its menu grant, since its list of requests goes by that | `homeReach()`, `KindRule.reads` |
| The sentence | Under the day, on each view and list, only when several companies are viewed and that takes a page away or narrows it | `home.day.oneAtATime` |
| N3 | `stepsOf()` gives the leads of all companies to `nextBestActions()`, the function Converting itself uses | `screens/home-day.ts` |
| N4, N8 | "and n more" of the callbacks: to Converting for a converter, words alone for everybody else. A link in the lane and the one beside it look the same | `components/home/day.tsx` |
| N5 | *Needs you* before the day for these two, on a computer too. A lane draws three rows at most, what is late first, then what is to come. "and n more" opens the day's schedule or the packed dispatches when the lane is of one company; it is words alone over several (both pages show one company) and for what has left (no page holds just those) | `inThreeRows()`, `restHref()` |
| N6 | The held orders of Accounts are a link only while that one company is viewed, since the orders page holds every company viewed | `components/home/sections.tsx` |
| N7, N9 | "Quote HM/Q/102, ₹1,98,000, ends at 18:00."; "Phulera, Installation" | `en.json` |
| N10 | The page holds the parts in the order they are read. Only the team lead's day stands elsewhere on a computer, above *Needs you*; the grid moves it, and `reading-flow` (Chrome and Edge) takes the keyboard the same way. In a browser without it, the Tab key goes to *Needs you* first and once back up to the day | `Columns` in `home/page.tsx` |
| H1 | Every period with a target shows, the page's own first; "No target" only with none in any | `TeamTargets` |

**Where what waits begins**, measured on the journeys' data: the General Manager of one company at 210 px on a computer (1360 × 900) and 208 on a phone (390 × 844 and 320 × 640); the Executive of four companies at about 210 px on the computer by the picture. It was 597 to 1,145 and up to 2,858. Not measured with four full companies of the check's own world, but nothing that grows stands above it now.

**Tests.** `app/(bos)/home/links.test.ts`, 36: the whole page drawn for each of the 20 pairs, with one and with several of everything, on all three views and every list with its rows, and each address held against the menu and against the scope its record is read at. Without the reach 25 of the tests fail, with the screen's name alone (N1b) 20. Also the steps' order, three rows, the team's targets, the late calls' address, the sentence; those of N3, N4 and H1 were seen to fail without their mend. One journey with a new person, General Manager of company 4 and Lead Converter of company 2 (`homeTwoRoles`): each address of Home and of its lists is opened, none is "not found"; with one company chosen the sentence is gone and the links are back. The journeys of the team lead and the General Manager press Tab through the page. The team lead's journey no longer expects a heading "Team target this month" after "This month": that team has a target of the day alone, and H1 now keeps that one in view.

**Choices of mine.**
- A person of several roles gets the layout of the longest day among them, so a caller who is a General Manager elsewhere sees *Needs you* first.
- The Stock tab is offered only where the stock screens open for every company viewed: its figures are refused otherwise.
- Because N1b counts every grant a screen asks, some pages that would open with less in them lose their link as well: a General Manager who is a team lead elsewhere has no "Open reports" until they choose a company. The sentence tells them.
- `inThreeRows()` repeats the kit's least width of a mark (14 %), which the kit does not export. If the kit changes it, the rows are counted wrongly, not the marks.

**Checks**

| Check | Result |
|---|---|
| Typecheck of web; `format:check`; `copy-lint` | passed |
| `pnpm lint`, whole repository | passed |
| Unit tests of web | 3,738 passed, 1 skipped |
| On Postgres, web: `home-day` | 24 passed |
| Build and `js-budget` | passed, `/home` 183.6 of 185 kB as before |
| Journeys, pictures not compared: `home` and `converting` | desktop-light 51 passed, phone 50 of 51. The one was the new keyboard check counting a choice inside a part as a part; mended, and `home` alone run again: 44 passed on each |

No command, query, migration or file of `packages/` changed, so the domain's tests were not run again. `desktop-dark`, `inventory-home`, `targets`, the whole suites and every other journey are GitHub's.

**Pictures of 8a7834f2a that change:** `home-converter`, in all three projects (the quotes' lines). The others show the same: `home-lead` looks as before, by eye against the committed one, and no picture is of the General Manager's or the Executive's day.

### 25-12-2026, the lead: the last look

Read whole from `8a7834f2a` to `22ee3070f`: the rule of the links (`homeReach()`), the order of the parts, the steps, the three rows, the tests. Nothing to mend. The choices are right, the longest day's layout and the sentence for a person of several roles with them. GitHub's run 51694875300 brings the pictures; then the pull request, which needs no label.

## Review

### 24-12-2026, seat 17
Opus 5.6 at high, on `832dac995` (code as of `11ce940f1`), with the production build of this worktree. **Verdict: not yet. No critical finding, 3 high, 5 medium, 11 low.** No row, rate, cost or button was seen by a role that must not have it. Paths are under `apps/web/src` unless they say otherwise.

| # | Severity | Where | What is wrong, and how it shows | Fix | State |
|---|---|---|---|---|---|
| H1 | high | `components/home/targets.tsx:66`; `app/(bos)/home/page.tsx:207`, `:217` | A caller sees only a target of the day, a converter only one of the month. With a target for the week or month alone, the caller's Home says "No target is set for you yet. An Executive, the General Manager or your team lead sets it.", which is untrue; the converter's says the same when only a day's is set. TEL-06 of the PRD asks for progress "against each target", and the old Home showed all three periods. The loss is not named in the report | Show every period that has a target, the role's own first; say "none" only when no period has one | confirmed in the browser |
| H2 | high | `components/home/list.tsx:22`; `tests/home-day.test.ts:158` | A line counts the companies whose role names its kind; its list asks every company of any day role. An Executive of one company who is General Manager of another saw "3 projects are late" open 6, "2 leads have no owner" open 3, "Not in yet 3" open 4, "From 15 customers" open 18. The extra rows are ones the person may read, so nothing leaks, but the brief's own check names this case. The test cannot see it: it walks `line.asked`, not the companies the page asks | Ask only the companies whose section names the kind (and, for the figures' lists, the section the figure stands in); make the test go through the page's own choice of companies | confirmed in the browser |
| H3 | high | `components/home/day.tsx`; `HOME_TEAM_LANES_MAX`, `HOME_LANE_MARKS_MAX` in `packages/contracts/src/dto/home-day.ts:13` | Up to 12 lanes of 12 marks a company stand above the team lead's "Needs you". At the brief's volume, one company with 8 callers on the line: it starts at 1,871 px on the computer and 7,561 px on a phone, about nine screens down; with four companies at 6,281 and 24,121 px, and the page is 1.6 MB. The title and the main button stay in sight; what else to do does not | A few marks a person on a team's line (late first, then the next), then "and n more" to the queue; fewer still on a phone | confirmed in the browser |
| M1 | medium | `screens/home-waiting.ts:288`; `packages/domain/src/queries/home/orders.ts:172` | A price list of the whole group answers in each company and is added up: one list reads "4 new price lists are not complete, Retail price and 3 more" for an Executive of four companies, and its list shows it four times. The early check says the page shows it once by its id | Count and list a record once by its id | confirmed |
| M2 | medium | `components/home/waits.tsx:135`, `:375` | A team lead's late calls come from the calling queue, which leaves out qualified leads. A Lead Converter of the team has a late callback, red on the day line, while the table says 0 late, "Needs you" does not name them and the title leaves it out. With a first-call limit set, two leads of theirs without a first call were told to the General Manager and not to their own lead | Count late callbacks and first calls of everyone in the team, by the reads that already exist (`homeTeamCallbacks`, `homeLateFirstCalls`) | confirmed |
| M3 | medium | `components/home/manager.tsx:77` | "31 open leads", then "Open the board" opens a board with "0 leads" at each stage, because the board starts on one business line and company (194 and 0 with four companies). Of the figures marked *not exact*, this one misleads | Link to `/leads`, or to the board of a line and company that has leads | confirmed |
| M4 | medium | `app/(bos)/home/page.tsx:118` | With the browser's text at twice its size on a 1,280 px screen, the side column keeps 20rem and what waits shrinks to a strip one word wide; the General Manager's page grows to 28,080 px. Page zoom at 200 % is right | Go to one column by the room there is (a container query in rem), not by a px width | confirmed with the browser's own setting |
| M5 | medium | `app/(bos)/home/page.tsx`, `checkLinks`; `components/home/briefing-card.tsx` | "This morning" repeats the lines above it word for word, with links, though its comment says such a check has none. "2 quotes run out within a day" opens all 6 quotes, and the e-way bill check opens the goods to pick: finding F4 of the audit, still there and not among the figures marked *not exact* | Leave out a check whose line stands above; no link where the page cannot show those records | confirmed (the e-way bill link by reading) |
| L1 | low | `components/home/waiting.tsx:79` | A person's own late callback says "Meera Sharma has it." to Meera Sharma | One line: leave the name out for the reader's own | confirmed |
| L2 | low | `screens/home-day.ts:248` | The team lead's main button opens the caller with most late *first* calls: one with 1 came before one with 3 late calls. The brief and the function's own user say "the most late calls" | One line: sort by `late + due` first | confirmed |
| L3 | low | `screens/home-waiting.ts:285` | The brief's order is late first, then oldest first; the code keeps the table's order, so goods 9 days late stand above a project 529 days late. Not named as a difference | Sort by `at`, or name it | confirmed |
| L4 | low | `components/home/reads.ts:19` | The converter's title counts the steps of the 200 leads a company's board holds and drops `truncated`: "290 next steps" of 2,046 open leads, beside a Converting that says it shows 200 | Say "more than" when cut | confirmed at volume |
| L5 | low | `packages/domain/src/queries/home/goods.ts:154` | Goods packed at 10:10 without an e-way bill number are a red "Late" on the day line and an ordinary line below | One word for both, such as "Cannot leave" | confirmed |
| L6 | low | `components/home/briefing-card.tsx`, `manager.tsx:139`, `lead.tsx`, `executive.tsx` | On a phone these links are 19 to 22 px high, and "Not in yet 3" is 9 px wide; the design asks for 44 px | Padding, or the whole row as the link | confirmed |
| L7 | low | `components/home/waits.tsx` | "Past its limit 2" counts lines, not things: it stands over one purchase order and three projects | Count the things, or leave it out | confirmed |
| L8 | low | `components/home/list.tsx` | `/home?list=` of a kind the person may not read says it could not be loaded and offers "Try again", which never helps | Say it is not for them, or open Home | confirmed |
| L9 | low | `components/home/waits.tsx`, `Quiet` | At 400 px with the text doubled, "See the 1 quote with no answer" pushes the page 93 px sideways | Let that button wrap | confirmed |
| L10 | low | `components/home/executive.tsx`, `manager.tsx` | On the first day of all the Executive gets a chart of two flat lines from ₹0 to ₹1, the General Manager "First calls in time 0 of 0", and both read twice that nothing waits | Leave out a chart and a share of nothing | confirmed |
| L11 | low | `docs/03-roadmap-appendix/phase1.md:469` | The Built record still tells the old Home (three periods, a ranked leaderboard, sections above the shortcuts) | Change it with H1 | confirmed |

**Figures against their lists, by a script of my own** (every link of the page followed, the rows counted; the sums worked out again in plain SQL). For one company, and for four with one role: every line of what waits, past due by age, late projects, people not in, held orders, claims, leave, the calls to make and each caller's queue agree, except M1, M3 and M5. Orders of this month and last, the week, open leads by stage and past due agree with the SQL. "Open orders" and "Open reports" are links of the section and promise no number, so they do not mislead; "People today" has no such link when several companies are viewed. Calling and Converting do not follow the journeys' clock, so I compared those at the real time.

**Sound**
- *Rights:* 20 kinds of list as each of the five roles; the six other roles get their old Home whatever the address says. The General Manager sees no amount of a purchase order and no "Decide" on credit; no cost or margin. An unknown kind, a company not theirs and a broken cursor are harmless.
- *The other six roles:* the same page as before, menu cards included; nothing broken.
- *A part that does not answer:* with the purchase orders locked, the rest of the page stood within 0.7 s and the list alone said it could not be loaded, by 13 s. One unreadable kind still takes the whole list, as the builder says.
- *First day and quiet day:* true sentences and a next step, but for L10.
- *Looks:* no page slides at 400 or 320 px or at 200 % zoom; light, dark and forced colours are right, but for the main button's edge the builder names. Axe finds no WCAG A or AA fault on 9 pages in three forms (one best-practice note, a landmark of the shell). By keyboard the order is the page's, nothing focused is covered, every stop shows its ring.

**Speed at the spike's volume** (200,000 leads, 376,000 calls, 32,000 orders over the four companies; the whole page over HTTP from the production build, 25 runs each, holding the heavy lock; another builder's database was up and idle)

| Reader | Companies | Whole page p50 | p90 |
|---|---|---|---|
| Cold caller; Lead Converter; team lead | 4 | 111; 151; 151 ms | 122; 162; 171 ms |
| General Manager | 1; 4 | 119; 304 ms | 127; 326 ms |
| Executive | 1; 4 | 103; 247 ms | 117; 261 ms |
| Executive, tab Figures (8 runs) | 4 | 469 ms | 472 ms |

The one-company readers sit in a company with the same volume, but own few of its rows. The first byte comes in 22 to 28 ms, and a list of Home takes 54 to 88 ms. An Executive of four companies costs 34 transactions a page, the shell's included. With 24 people at once the p50 was 2.6 to 2.9 s and with 48 it was 4.3 to 4.5 s, nothing failing; another builder's security suite ran at that moment, so this is a note, not a finding.

**Checks run here**

| Check | Result |
|---|---|
| `pnpm build`; `js-budget`; `copy-lint` | passed; `/home` 183.3 of 185 kB; clean |
| `pnpm test:security`, whole, on a new database | passed: db 121, domain 211, web 81 files. `several-company-reads`, red in GitHub's run 51548976912, is green since `3df7f8b09` |
| Journeys `home`, `inventory-home`, `targets`, `teams`, `margins`, `converting`, `job-costs`, `chief-briefing`, `orchestrator`, `reports`, pictures not compared | 93 of 93 in each of desktop-light, desktop-dark and phone, the 26 of the sign-in set-up included; no retry |

**The checklist, my own scores**

| | Caller | Converter | Team lead | GM | Executive | List | Quiet | Part failed |
|---|---|---|---|---|---|---|---|---|
| 1 tokens, 2 layout, 3 actions | yes | yes | yes | yes | yes | yes | yes | yes |
| 4 to 6 | no: H1, L1 | no: H1 | no: H3, M2 | no: M3, M4 | no: M1, M4 | no: H2 | yes, but L9 | yes |
| 7 weight | yes | yes | yes | yes | yes | yes | yes | yes |
| 8 journey; pictures | yes; Linux pictures to make | same | same | same | same | same | same | same |
| 9 differences named | no: H1 | no: H1 | no: M2 | no: L3 | no: M5 | yes | yes | yes |
| 10 critique | 8 | 8 | 6 | 8 | 8 | 7 | 9 | 9 |

Beside the drawing, also not named by the builder: late callbacks are one line ("3 callbacks are late") where the drawing names the next customer to call. After H1 to H3 and the medium ones I would give the five homes 9, the team lead 8 until the kit has the callers' short form.

**Not checked:** Lighthouse; a real screen reader (names and roles only, by axe and by reading); the Linux pictures; the whole-repository lint, typecheck and unit tests, which I did not run again; query plans, taken from the builder's report, since the pages' times gave no cause to doubt them. Roles for four companies, mixed roles, the first day, a first-call limit, the group's price list and the weekly targets were set by hand in copies of the database, all dropped since.

### 24-12-2026, seat 20 (lane 1057): the check after the fix round
Opus 5.6 at high, on the code of `9a8c88322` (`acfa13d01` after it changes journeys and pictures alone). **Verdict: no, not to integration yet. N1 with its remainder N1b blocks it** (buttons of Home that end in "not found" for people of two roles). Lane 1063 is mending N1 to N4 and the rest of H1; with N1b in the same rule nothing high is left. The lead's bar of 9 is met by the caller alone: the converter and the team lead reach it with N3, N4 and H1's rest, the General Manager and the Executive only with N5. **Judged is the code of `2cce0f467`;** of lane 1063's commits I read `cf922a51f` and ran none.

**What it ran on.** The production build of this worktree (`/home` 183.6 of 185 kB), on a database with a world of my own beside the journeys': 94 people, among them all 20 pairs of two different day roles in two companies; four companies with 8 callers and 2 converters each.

**Figures.** By the queries, every read for every person against plain SQL of my own: 4,232 comparisons agree and none differs, at 11:00, at 23:59:30 and 00:00:30 in India around 26-12-2026 and around 01-01-2027; with a first-call limit set, 4,412 agree and none differs. Over HTTP, every link of 66 people's Home followed and the rows counted: every list holds as many as its line says, for one role in one company, for one role in four, and for each pair. The day's visits are the schedule's (6, 6, 8), one over midnight and those not confirmed among them.

**New findings**

| # | Severity | Where | What goes wrong, for whom | How confirmed | On `main` | Smallest fix |
|---|---|---|---|---|---|---|
| N1 | high | `screens/menu-access.ts`, `homeReach().opens`; used by `components/home/waiting.tsx`, `day.tsx`, `executive.tsx`, `manager.tsx`, `screens/home-briefing.ts` | A person with two different roles in two companies, viewing both, gets "not found" behind most buttons of Home: 19 of the 20 pairs of day roles have dead links, 26 to 34 of them for a General Manager or an Executive who is a caller, converter or team lead elsewhere (projects, dispatches, orders, purchase orders, people not in, reports). A caller who is a converter elsewhere: "All 17 in Converting". A team lead who is Accounts elsewhere: the main button and every queue. `opens` asks each company's own grants; the pages' `screenAccess()` asks what is held in every company viewed. With one company chosen above, no link is dead | run, every link | no, but for a team lead's queue and targets links | `opens` also asks `visibleNav(principal.permissions)`; the line then keeps its list on Home, and says which company to choose for more |
| N2 | medium | `components/home/waits.tsx:195`; `actions/agents.ts`, `inboxCount` | An Executive who is HR Admin or Field Engineer in another company reads "We couldn’t load the assistants’ suggestions" at every load; "Try again" never helps | run | no | the same `opens` as N1 |
| N3 | medium | `screens/home-day.ts:197`, `stepsOf` | A converter of several companies: the boards are put one after another, so the first five steps are the first company's. With two callbacks late since 20-12 and 24-12 in other companies, *Next up* shows "Needs a sizing" of the first company and names neither; Converting itself starts with those two | run, beside `/converting` | no | order the steps by Converting's rule, then by time, over the companies |
| N4 | medium | `components/home/day.tsx`, `LANES.callbacks` | "and 2 more" of a caller's callbacks opens the queue, which holds only calls due now: none of the two is there. For a converter it opens `/calling`: "and 13 more" leads to "No leads to call", and none of their 19 later callbacks is there | run | no | words without a link, or `/converting` for a converter |
| N1b | high | `screens/menu-access.ts`, `homeReach().opens`, as `cf922a51f` has it | The rule "own grants and those held in every company viewed" leaves dead links to records. The menu asks `customers`, `orders` and `projects` at the scope *own*, so `opens()` stays true, while the record is read at the narrower scope of the two companies. Of 506 links of the 20 pairs, the rows of Home's lists among them, 194 are dead, and that rule still offers 94 of them, for 16 pairs: a late call's customer for a team lead who is a caller or converter elsewhere; an unowned lead, a held order, a customer past due, a late project for a General Manager or an Executive who is a caller, converter or team lead elsewhere | the 506 links run on `2cce0f467`; the rule worked out over the same links by a script, not run in the app | no | for `customers`, `orders`, `projects` and `quotes`, `opens()` also asks, for each grant of the company whose key stands in that menu item's `requires` or `anyOf`, `hasGrant(held, key, scope === 'all' ? 'entity' : scope)`. By the same script: no dead link offered, no living one taken away. The test that walks must follow the lists' rows too |
| N5 | medium | `components/home/day.tsx`, lanes `left` and `to_leave`; `app/(bos)/home/page.tsx:359`, `waitsFirst` | H3 for the General Manager and the Executive: what waits begins, with four companies, at 1,145 px on a computer of 1360 × 900, below the first screen, and at 2,858 px on a phone; with one company at 597 to 681 px and 1,314 to 1,684 px. Their one main button is in it. The day draws every dispatch by itself, up to 12 a lane | seen, measured | no | one mark for what has left and one for what is packed, as drawn ("2 dispatches", "3 are packed"), those that cannot leave as one red mark; `waitsFirst` for these two roles too |
| N6 | medium | `components/home/sections.tsx:145` | Somebody who is Accounts in one company and has another role elsewhere, viewing both: "Orders held for credit 7" opens a list of none (team lead elsewhere), "1" opens 8 (General Manager elsewhere). The figure is of the companies where they are Accounts, the list of all viewed | run | **yes**, the same code; not this slice's, a follow-up | the link only when the figure's companies are all those viewed |
| N7 | low | `components/home/waits.tsx`, the converter's lines | A quote's line says when it ends, not its number or amount, as drawn; not named among the differences. One customer can stand on three lines | seen | no | the number and the amount in the second line |
| N8 | low | `components/home/day.tsx` | "and 2 more" on the day line looks like plain text though it is a link; "and 6 more callers" beside it is coloured | seen | no | the same style (moot where N4 takes the link away) |
| N9 | low | `components/home/day.tsx` | At 1280 px a visit reads "Installation, C…": the place, which tells visits apart, is cut off. The whole text is in the title and for screen readers | seen | no | the place first |
| N10 | low | `app/(bos)/home/page.tsx`, `waitsFirst` | In one column (a phone, or a computer at 200 %) the Tab key goes through the team's day, at 589 px and below, and then back up to *Needs you* at 198 px. The builder names it as a difference | run | no | put *Needs you* first in the page itself and move the day up on the computer |
| N11 | low | the kit: `ActionBar`, `PlainTable` | On a phone with the text doubled "Set targets" runs 3 px past its button; a caller's row with a late call is taller; the sort icons stand away from headings of two lines | seen | the kit's | with the kit |

**The nineteen, each by the way it was found**

| # | Now | What I saw |
|---|---|---|
| H1 | **partly** | The caller and the converter see every period with a target, the role's own first. A team with a target of the month alone still reads "Team target today. No target is set for the team yet." (`components/home/lead.tsx`, `TeamTargets`). In lane 1063 |
| H2 | mended | 21 kinds by 11 roles, companies of others and unknown kinds in the address: only the companies whose section names the kind |
| H3 | mended for the team lead | 8 callers: *Needs you* begins at 603 px on the computer (1360 × 900) and at 143 px on a phone of 390, 400 and 320 px, with four companies too. The page is 2,132 px high, 4,319 on a phone (four companies 6,444 and 12,726). For two other roles see N5 |
| M1 | mended | Lists counted once each |
| M2 | mended | "Kiran Joshi has 1 late call" for a converter of the team, in the title, on the line and in the table. With a first-call limit of 30 minutes: "3 late calls, 2 of them first calls", and a caller with a first call alone is named too |
| M3 | mended | Opens `/leads` |
| M4 | mended | Text doubled at 1280: one column, nothing sideways, no part narrower than half the page |
| M5 | mended | No line repeated |
| L1 | mended | No "has it" to oneself |
| L2 | mended | The caller with 3 late calls and no first call stands before the one with 2, of which 1 is a first call |
| L3 | mended | Projects 529 days late stand above purchase orders 254 days late |
| L4 | read only | not run at the volume of 2,046 leads |
| L5 | mended | "Cannot leave" in both places |
| L6 | mended | No link or button under 43.5 px on any phone page of the sweep |
| L7 | mended | 27 is 17 projects and 10 purchase orders |
| L8 | mended | Says it is not for them |
| L9 | mended | The button wraps, nothing sideways |
| L10 | mended | "No order has been confirmed this month or last.", no "0 of 0" |
| L11 | read only | the Built record tells the new Home |

**Scores** (beside the drawings of the General Manager, team lead, converter and quiet day at 1280 and 400, of the Executive at 1280; the caller without its drawing)

| | Caller | Converter | Team lead | GM | Executive | List | Quiet | Part failed |
|---|---|---|---|---|---|---|---|---|
| At `2cce0f467` | 9 | 8 | 8 | 8 | 8 | 9 | 9 | 9 |
| What brings it to 9 | | N3, N4 | the rest of H1 | N5 | N5 | | | |

N1 is not in the scores: it is a fault of rights, in every home of somebody with two roles.

**Sound.** The rights: no figure, list or line of a company or role that is not the person's; the other six homes keep their cards. The two purchase-order lines: one company opens the report with that company and view, several open Home's list, and the counts agree; both follow Buying once it is on `main`. A part whose table is locked says so after about 10 seconds and the others stand. Twenty pages in seven forms (1280 and 400 light and dark, 320, text doubled at 1280 and 400): nothing sideways, and axe finds nothing in the main part. Each "Open" is named with its line; every stop of the Tab key on the team lead's and the Executive's page shows a ring. Speed over 25 runs in this small world: the slowest 309 ms (p50) for a General Manager of four companies, 199 for a team lead of four; the heaviest page 784 kB unpacked, 54 packed.

**Not checked.** The volume of the speed spike (L4 with it), Lighthouse, a real screen reader, the whole suites and journeys (GitHub's), lane 1063's code by running it. N1's fix was not built: its trial was stopped before the build began and taken out. The Linux pictures of `8a7834f2a` I looked at for the team lead (computer, phone), the converter (dark), the list and the quiet day (phone); there is none of the General Manager or the Executive in `home.spec.ts`, so N5 would not show there.

**For the last look (lane 1064).** On this machine the scripts are in `/tmp/claude-0/s/287815129794/scratchpad/vs-home/`, and the people are in the database on 54331 as long as nobody makes it anew. Build, then from that folder, with `JSD` naming the jsdom folder under `node_modules/.pnpm`: `serve.sh` (port 3031); `pairs.mjs <people> <file>` follows every link of Home and of its lists' rows for the 20 pairs and counts the dead (`2cce0f467`: 194 of 506; wanted: 0, and no living one gone); `show.mjs <person> <page> <clock>` prints a page: `LALL` for N3 and N4, `T1` for H1, `PXH` for N2; `figures2.ts` the figures; `h3.mjs` the heights. If it is gone: in each of four companies one team of 8 callers, 2 converters and a team lead, a General Manager and an Executive, and one person for each ordered pair of the five day roles, the first role in company 1, the second in company 2; in each company late and coming callbacks, leads without owner, held orders, late projects and purchase orders, packed and sent dispatches and visits; a session row and its signed cookie for each; the clock by the journeys' own cookie.
