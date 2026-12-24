# Audit of the home pages, reports and Targets

Area `home` of [the visual audit](../../runs/phase7/ux-audit.md): the home page of each role, the briefing card, the report library, every report, and Targets. Seen on 23-12-2026 (IST) at commit `56ffe5287`, on a local build with the journeys' seeded records, as each role. Nothing in the code was changed.

**Contents:** [Summary](#1-summary) · [Screens](#2-screens-and-scores) · [Findings](#3-findings) · [Actions](#4-actions) · [Roles](#5-what-each-role-comes-to-do) · [Not seen](#6-what-was-not-seen-and-why) · [Pictures opened](#7-pictures-opened)

## 1. Summary
1. **Home repeats the whole side menu.** "Where to go" is a card for every menu entry: 73 for an Executive, 47 for a General Manager, 17 for a cold caller. On a phone it is 73 % of the General Manager's page, and it never says which entry matters today (F1).
2. **Four of the eleven roles have no work on their home page.** The Store Manager, Project Manager, Field Engineer and HR Admin see only the copy of the menu, though their queues already have queries. Accounts sees one of the three things the blueprint asks for (F2, F8).
3. **The Lead Converter is sent to the wrong workspace.** Their home is the cold caller's, and its one button opens Calling, not Converting (F3).
4. **Home says what waits but does not take a person to it.** "3 orders are held for credit" opens all orders, the General Manager's seven figures open nothing, and one line can say nothing is waiting above a figure that is (F4, F5, F6).
5. **The Executive's page is a wall of equal tables.** With all companies it is 8,905 px on a desktop and 22,046 px on a phone, mostly zeros, with no chart, no comparison with last month and no clear first thing (F9).

## 2. Screens and scores
Points 1 to 9 are the brief's. **Every screen here** uses semantic tokens with no hard-coded colour, scrolls in one direction only at 400 px (and at 320 px, checked on six of them as the Executive), and has one `h1` and a working "Skip to main content" link. "Pictures" says what the repository holds (light, dark and phone) before this audit. Sizes are `apps/web/js-budget.json`'s limit and last measured size.

| Screen | 1 Components | 2 Layout | 3 Actions | 4 Menu | 5 Words and states | 6 Accessibility | 7 Weight | 8 Pictures | 9 Score, and the one change that would raise it most |
|---|---|---|---|---|---|---|---|---|---|
| Home, Executive | Four ways to draw a figure (F24) | Dashboard, one column of blocks, per company then group (F9) | 3 kinds of link, no main one | First entry; right | Empty seen; error not seen; loading not seen | Inventory view jumps from `h1` to `h3` (F26) | 201 / 200.2 kB | One company: all three. All companies: none | **4.** One group figure per subject, with companies one step away |
| Home, General Manager | As above | Dashboard; what waits comes last (F6) | Figures do nothing (F5) | Right | Contradicts itself (F6); points to a closed screen (F7) | As above | same page | All three | **4.** Put what waits first, each figure a link to exactly those records |
| Home, Sales Team Lead | Period choice looks like an action (F12) | Dashboard | "Set targets" and one "Open queue" for each caller | Right | Empty seen; tells a person where to go without a link (F22) | Ranking headings 17 px high, no sort sign (F13) | same page | All three (two companies) | **6.** Lead with callers who are late, not the ranking |
| Home, cold caller | Good, consistent | Dashboard, short | One secondary button (F11) | Right | Empty seen (no target) | Good | same page | All three | **6.** Make the next call the page's main action |
| Home, Lead Converter | As cold caller | Built for another role (F3) | Opens Calling | Right | Names the role "Lead Calling" (F20) | Good | same page | None | **3.** Show Converting's next best actions |
| Home, Accounts | Good | One block, then the menu copy | One secondary button | Right | Empty not seen | Good | same page | All three | **4.** Add claims to approve, payments due and Tally entries to match |
| Home, Inventory Manager | `HomeTile`, another figure card (F24) | Dashboard | Every figure is a link: the best home of the eleven | Repeats the menu's *Inventory overview* (F16) | Zeros shown in full; loading written, not seen | Good headings here | same page | One section only | **6.** Bring figures that need action above those that are zero |
| Home, Store Manager | n/a | Menu copy only (F2) | 27 cards | Right | No figure at all | Good | same page | None | **2.** Show the store's day |
| Home, Project Manager | n/a | Menu copy only (F2) | 31 cards | Right | as above | Good | same page | None | **2.** Show visits today, stuck projects and papers to check |
| Home, Field Engineer | n/a | Menu copy only (F2) | 11 cards | Right | as above | Good | same page | None | **2.** Show today's visits |
| Home, HR Admin | n/a | Menu copy only (F2) | 15 cards | Right | as above | Good | same page | None | **2.** Show leave and attendance waiting for a decision |
| Briefing card ("This morning") | Its own list style | A block at the top of two homes; right place | Links open whole lists (F4) | Part of Home; right | "No lowest amount is set" (F7); no-summary and nothing-waiting states seen | Links 22 px high on a phone, against the system's 44 px | in Home | All three, list masked | **5.** Each line opens exactly the records it counts |
| Report library `/reports` | Cards that differ from Home's (no icon) | List drawn as cards; no groups (F15) | One link per card | Second library at `/inventory/reports`, four entries that are menu entries (F15, F16) | Empty seen, a dead end (F14) | Good | 199 / 198.0 kB | All three (Executive) | **5.** One library, grouped, holding every report a person can open |
| Leads by source, campaign and caller | Shared report screen | Report | Three places for actions (F10) | Inside Reports; right | Empty, date errors and read failure seen (F17) | Focus stays on the button after an error (F25) | 258 / 257.1 kB | All three | **5.** Filters on one line that apply at once, with ready-made periods |
| Results by source and campaign | same | same | same | Near-twin of the one above (F15) | Seen with data | same | same | None | **4.** Fold it into the report above |
| Quotes to orders | same | same | Download drops to the left (F10) | Right | Empty seen; no next step | same | same | None | **5.** As the first report |
| Time to deliver orders | same | same; six total cards for one row | same | Right | "Usual days (median)" (F19) | same | same | None | **5.** Name the orders still open, not only their number |
| Days per project step | same | Two tables with no headings between them | Download drops to the left | Right | Steps out of order, one name twice (F18) | same | same | None | **4.** Show steps in the order a project takes them, once each |
| Customer loans by status | same | same | same | Right | Empty seen; with data not seen | same | same | None | **5.** As the first report |
| Subsidy applications by stage | same | same | same | Right | Seen with data | same | same | All three, filter form and rows | **5.** Link each stage to its applications |
| Job costs against budget | A copy of the report screen (F24) | 16-column table; 47,088 px on a phone (F21) | Download drops to the left | Beside *Job costs*, a menu entry of its own (F16) | Blank cells where the budget is missing | Order links 19 px high on a phone | 260 / 258.9 kB | All three, filter form and top | **3.** Show the jobs over budget first, a few columns, and a pager |
| Stock value, Payments due by age, Incentive statements | — | Open other areas' screens; audited in `inventory` and `finance-hr` | — | Each is also a menu entry (F16) | "Stock value" opens "Stock valuation" (F16) | — | — | — | not scored here |
| Targets | Two near-identical tables | Form above two lists; form wider than the 720 px limit | Save sits inside the last field (F23) | Three roles; could belong to the team's screen | Empty and missing-choice error seen | Focus stays on the button after an error (F25) | 209 / 207.9 kB | All three (one company) | **5.** One grid of people by measure, edited in place |

The average of the 22 scored rows is 4.2. How long home takes to open was between 0.7 and 1.2 seconds on this machine, for every role.

## 3. Findings
Paths are from the repository's root, shortened: `home/…` is `apps/web/src/components/home/…`, `page.tsx` alone is `apps/web/src/app/(bos)/home/page.tsx`, `en.json` is `apps/web/messages/en.json`. Pictures are this audit's own (linked) or the repository's under `apps/web/e2e/__screenshots__/<project>/`.

### High
| # | Evidence | What a person would struggle with |
|---|---|---|
| F1 | `page.tsx:239`, `page.tsx:328-358`; `targets.spec.ts/home-executive.png`; the measures below | The page a person opens first shows every entry of the side menu a second time, in the menu's order, so their real work is lost among 11 to 73 equal cards (*Design preview* is offered to everyone, and Agent Inbox comes before Calling for a caller). |
| F2 | [Store Manager's home](pictures/home-store-manager.png); `apps/web/src/screens/home.ts:16-35` | A Store Manager, Project Manager, Field Engineer or HR Admin learns nothing from their home page: no visit, delivery, claim or leave that waits for them, only the menu again. |
| F3 | [Lead Converter's home](pictures/home-lead-converter.png); `apps/web/src/screens/home.ts:18`; `home/sections.tsx:49-51` | A Lead Converter's page counts calls and its only button opens Calling, while their work (callbacks, quotes about to lapse, orders held, sizing missing) is on Converting and is not mentioned. |
| F4 | `page.tsx:151-157`; `apps/web/src/app/(bos)/leads/page.tsx:21-25`; `apps/web/src/app/(bos)/inventory/dispatch/page.tsx:46`; followed in the browser | "1 lead has no owner" opens every lead, and that list has no way to show only leads without an owner; "3 orders are held for credit" and "3 quotes run out within a day" open every order and quote of every company; the e-way bill line opens *to pick*, not the dispatches on the road that it counts. |
| F5 | `home/report-sections.tsx:302-304`; `targets.spec.ts/home-general-manager.png` | The General Manager sees "Tally entries waiting to be matched: 3" or "Purchase orders more than 7 days late: 1" and cannot press it, though the same kind of card on the Inventory view is a link. |
| F6 | `targets.spec.ts/home-general-manager.png`; `en.json:1436`; `home/briefing-card.tsx:76-77` | The page says "Nothing is waiting on your team this morning." and lower down shows a purchase order more than 7 days late, because the card checks five things and the block below checks seven; a manager who trusts the first line stops reading. |
| F7 | `en.json:1337`, `en.json:1442`, `en.json:1451`; `packages/db/seeds/role-permissions.ts:65`; `/settings/pipelines` opened as General Manager | A General Manager is told to set the first-call limit "on Pipelines in Settings", a screen only an Executive can open (they get "We couldn't find this screen"); "No time limit is set" and "No lowest amount is set" repeat on every card and nobody is told who can set them, or where. |
| F14 | [Inventory Manager's Reports](pictures/home-reports-inventory-manager.png); `packages/db/seeds/role-permissions.ts:362`; `apps/web/src/screens/reports.ts:55-121` | An Inventory Manager has a Reports entry in the menu that opens an empty page telling them to ask an Executive, while their stock reports exist on another page that is not mentioned. |

Home's length, and how much of it is the copied menu:

| Role | Cards | Desktop height | Starts at | Phone height | Starts at | Share of the phone page |
|---|---|---|---|---|---|---|
| Executive, all four companies | 73 | 8,905 px | 5,857 px | 22,046 px | 14,028 px | 36 % |
| General Manager | 47 | 3,167 px | 1,211 px | 7,126 px | 1,928 px | 73 % |
| Accounts | 37 | 1,922 px | 330 px | 4,636 px | 538 px | 88 % |
| Project Manager | 31 | 1,508 px | 172 px | 3,634 px | 176 px | 95 % |
| Sales Team Lead | 27 | 2,166 px | 1,026 px | 6,250 px | 3,212 px | 49 % |
| Store Manager | 27 | 1,292 px | 172 px | 3,194 px | 176 px | 94 % |
| Inventory Manager | 22 | 1,954 px | 962 px | 4,612 px | 2,124 px | 54 % |
| Lead Converter | 20 | 1,394 px | 510 px | 2,872 px | 624 px | 78 % |
| Cold caller | 17 | 1,186 px | 410 px | 2,442 px | 544 px | 78 % |
| HR Admin | 15 | 800 px | 172 px | 1,794 px | 176 px | 90 % |
| Field Engineer | 11 | 800 px | 172 px | 1,454 px | 176 px | 88 % |

### Medium
| # | Evidence | What a person would struggle with |
|---|---|---|
| F8 | `targets.spec.ts/home-accounts.png`; `docs/01-blueprint.md:419` | Accounts sees dealer credit only; the blueprint also asks for collections and expenses awaiting approval, so a claim or a payment past due is found only by opening each screen. |
| F9 | [Executive, all companies](pictures/home-executive-all-companies.png); `home/report-sections.tsx:36-45`, `:98-101`; `home/margins.tsx:169-208` | The Executive reads each subject five times (four companies, then the group) before the next begins; the group figure comes last, empty companies take as much room as busy ones, the agents' table (14 rows of ₹0.00 to ₹0.72) stands above the margins, and nothing says better or worse than last month. |
| F10 | [The Download button in two places](pictures/home-report-buttons-move.png); `apps/web/src/components/shell/page.tsx:34-41`; `apps/web/src/components/reports/report-screen.tsx:174-176` | *Download file* is at the top right on some reports and under the title on the left on others, only because the sentence beside it is longer; *Show report* stands alone on a third line, so the two actions are never in one place. |
| F11 | `home/sections.tsx:49`, `:385`; measured on every home | No home page has a main action: the caller's "Open your calls" has the same quiet look as every other button, so the page never says "start here". |
| F12 | `targets.spec.ts/home-team-lead.png`; `home/sections.tsx:106-122` | The chosen period ("Today") and "Set targets" are identical bordered buttons side by side, so a choice looks like an action and the action looks like a choice; the company buttons on Targets do the same (`apps/web/src/app/(bos)/targets/page.tsx:49`). |
| F13 | `home/sections.tsx:246-252` | A team lead can rank callers by another measure by pressing a column heading, but nothing on a desktop shows this or which measure is in use: there is no arrow, and the design system asks for one (`docs/08-design-system.md:127`). |
| F15 | `reports.spec.ts/reports-library.png`; `en.json:12079-12127`; `apps/web/src/screens/reports.ts:55-121` | Eleven reports stand in one flat list with no groups; "Leads by source, campaign and caller" and "Results by source and campaign" are hard to tell apart; stock reports are in a second library at `/inventory/reports` that this one never names. |
| F16 | `apps/web/src/nav.ts:331`, `:455`, `:468`, `:478`, `:568`; `en.json:12108`, `en.json:9359` | *Stock value*, *Payments due by age*, *Job costs* and *Incentive statements* are both reports and menu entries, and *Inventory overview* is both a menu entry and a home page, so the menu is longer and a person wonders which is the right one; "Stock value" opens a page called "Stock valuation"; HR Admin's library holds one card, already in their menu. |
| F17 | [A report that cannot be read](pictures/home-report-failed.png); `apps/web/src/app/(bos)/reports/[report]/page.tsx:81-91` | When a report cannot be read (seen with an address whose period is over a year) the filters vanish with the figures, so the page says "Choose a shorter period" and offers nothing to choose it with, no *Try again* and no way back to the library. |
| F18 | [Days per project step](pictures/home-report-project-steps.png); `packages/domain/src/queries/reports/project-cycle.ts:70-72` | The steps are not in the order of a job: "Installation" and "Installation check" come before "Site survey", "Handover" before "Commissioning", and "Installation" appears twice with different numbers. The seeded projects follow more than one list of steps; so will real ones once a company changes its list. |
| F19 | `en.json:12189-12190`; `en.json:12143` | "Usual days (median)", "Days for 9 in 10 orders" and "Days the oldest open order has waited, all" are statistics, not plain words. |
| F21 | [Job costs on a phone](pictures/home-job-costs-phone.png); measured | With 87 jobs, job costs against budget is 47,088 px long on a phone (15 lines a job, most ₹0.00 or blank), on a desktop most columns are past the right edge, and nothing brings the jobs over budget to the top. |
| F22 | `en.json:1327`; `home/sections.tsx:138`; `en.json:12140`; `apps/web/src/components/reports/report-screen.tsx:193` | Empty blocks say what is missing without a way to fix it: "Set one on the Targets page" is not a link, "Nothing to show for this period." offers no other period; the design system asks for one sentence and one action (`docs/08-design-system.md:138`). |
| F23 | `targets.spec.ts/targets.png`; `apps/web/src/components/targets/targets-screen.tsx:170-182`; `en.json:8041` | To give ten callers four targets a team lead fills the same five fields forty times; a target cannot be changed or removed from its row (one types 0 in the form), last month's cannot be copied, and progress is on another page. |
| F25 | `apps/web/src/components/reports/report-screen.tsx:76-86`; `apps/web/src/components/targets/targets-screen.tsx:61-68`; tried in the browser | After *Show report* or *Save target* finds a mistake, the keyboard stays on the button; a person using a keyboard or a screen reader must search backwards for the field at fault. |
| F27 | `page.tsx:65-69`, `:112-114`, `:179-181`; `apps/web/src/app/(bos)/home/loading.tsx` | Home appears only when every block is ready, behind grey list rows that look like no home page, and when a block fails there is a sentence with no *Try again*; one failed read of two or three takes the good ones with it. |
| F28 | `apps/web/src/components/reports/report-screen.tsx:42-48`; `packages/ui/src/data-grid.tsx:125`, `:424` | Report figures are left-aligned while Home's tables align the same figures right, so amounts of different length are hard to compare; the design system asks for right-aligned amounts (`docs/08-design-system.md:127`). |
| F29 | `apps/web/src/components/reports/report-screen.tsx:111-177`; `reports.spec.ts/reports-funnel.png` | Asking for "last month" means typing two dates and pressing a button; there are no ready-made periods, and on a phone the filters fill a whole screen before the first figure. |

### Low
| # | Evidence | What a person would struggle with |
|---|---|---|
| F20 | `en.json:1542-1543` | "Tele-Caller (Lead Calling)" and "Lead Converter" name the same role on different screens. |
| F24 | `home/progress.tsx:100`; `apps/web/src/components/inventory/home-tile.tsx:16-17`; `apps/web/src/components/reports/report-screen.tsx:200-210`; `home/sections.tsx:26`, `home/report-sections.tsx:22`; `job-cost-variance-screen.tsx` beside `report-screen.tsx` | A figure is drawn with its name above or below it, large or medium, pressable or not, depending on the page; behind this are separate cards, two copies of the company heading and two copies of the report screen. |
| F26 | `page.tsx:253`, `:320-321`; headings listed in the browser | On the Inventory view a screen reader goes from the page's heading straight to third-level company headings, with no second level. |
| F30 | `home/sections.tsx:67-75`, `:126-130` | With two companies, "Your targets" and the team block repeat the company name and then the team's name as headings of the same size. |
| F31 | `en.json:1248`, `:1245`, `:1291`, `:1264`, `:1298` | The lines under the cards promise what the role may not do ("confirm, release or cancel" orders to a caller, "for HR everyone's" to a Field Engineer), and some end with a full stop and some do not. |
| F32 | `page.tsx:296-309` | The first lines of every home give the person's own name, role and company; the company is already in the bar above, and no line gives the day's date. |
| F33 | `apps/web/src/components/calling/team-queues.tsx:84` | The team's queue table is the one wide table of Home that a keyboard cannot scroll when it is wider than its box (the others use `home/scroll-table.tsx`). |
| F34 | `home/briefing-card.tsx:88-93`; `apps/web/src/components/inventory/home-tabs.tsx:27-33`; `apps/web/src/components/inventory/home.tsx:106-111` | On a phone the briefing's links are 22 px high, the two views 40 px and "Stock reports" 19 px, under the system's own 44 px (`docs/08-design-system.md:23`); they pass WCAG 2.2's 24 px rule only because they stand apart. |
| F35 | `reports.spec.ts/reports-library.png` (phone); `targets.spec.ts/home-team-lead.png` (phone) | With "All companies" at 400 px the company switcher's arrows sit on top of the search icon; this belongs to `shell` and is noted only. |

## 4. Actions
Every action of the area. "Everyone" is every role that opens the screen.

| Action | Where it sits today | Variant | Opens or does | Roles that see it |
|---|---|---|---|---|
| Overview, Inventory | Under the greeting, left | Underlined views | The two views of Home | Executive, General Manager |
| A line of the briefing (leads with no owner, quotes, orders, e-way bills, Tally entries) | In the card's text | Text link | The whole list (F4) | Executive: all five; General Manager: four (Tally entries is plain text, no such screen in their menu) |
| Open reports | Right of "Sales by business line this month" | Secondary | The library | Executive |
| Open payments due | Right of "Money to come in" | Secondary | Payments due by age | Executive |
| See each job | Right of each company's name in "Project budgets", once a company | Secondary | Job costs against budget | Executive |
| Today, This week, This month | Right of "Your team" | Secondary when chosen, ghost when not | Changes the page | Sales Team Lead |
| Set targets | Beside the periods (below them on a phone) | Secondary | Targets | Sales Team Lead |
| Calls, Leads qualified, Orders confirmed, kW sold | The ranking's column headings; a row of links on a phone | Plain text; accent links on a phone | Ranks by it | Sales Team Lead |
| Open queue | End of each caller's row | Secondary, small | That caller's queue | Sales Team Lead |
| Open your calls | Right of "Your calls" | Secondary | Calling | Cold caller, Lead Converter |
| Open dealer credit | Right of "Dealer credit" | Secondary | Dealer credit | Accounts |
| 17 stock figures (dispatch, purchasing, counts, warranty, stock health), a set for each company | The cards themselves | Card link | The list each counts, already filtered | Inventory Manager; Executive and General Manager on the Inventory view |
| Stock reports | Under each company's figures | Text link | `/inventory/reports` | as above |
| "Where to go" cards | Foot of Home | Card link | Every menu entry | Everyone: 11 to 73 |
| A report | The library | Card link | The report | Executive 11, Accounts 10, General Manager 8, Project Manager 7, Sales Team Lead 5, HR Admin 1, Inventory Manager 0 |
| Show report | Under the filters, left, on its own line | Primary | Reads again | Everyone |
| Download file | Top right, or under the title on the left (F10) | Secondary | A CSV file, kept in the activity log | Everyone who reads reports (`reports.export` is held by the same roles) |
| An order number | First column of job costs | Text link | The job's costs | Executive, Accounts |
| A company's name | Right of "Targets", or under it when they do not fit | Secondary when chosen, ghost when not | That company's targets | Executive, Sales Team Lead and General Manager with more than one company |
| Save target | Inside the *Target* field, middle of the second row | Primary | Saves one target | Executive, General Manager, Sales Team Lead |

## 5. What each role comes to do
Most frequent first. The evidence is `packages/db/seeds/role-permissions.ts` (grants), the PRD's roles table and requirement numbers (`docs/02-prd.md`), blueprint §8.10, the role guides in `apps/web/help/guides` and, where there is one, the acceptance script in `docs/13-client-packs/uat`. **No use of the product has been measured, so every order below is read from documents; an order marked (guess) has no document behind it.** "Has a query" names what `packages/domain/src/queries` already answers and home does not show.

| Role | Home shows today | Must see and act on first | Has a query already |
|---|---|---|---|
| Cold caller | Calls today, due, late, waiting; own targets; menu copy | 1 the next call; 2 callbacks due and late first calls; 3 their target today; 4 WhatsApp chats waiting (guess) (TEL-01, TEL-06; the cold caller's script opens Home, then Calling) | `homeCaller`, `myProgress` (shown); `listMyTasks`, `listWaitingThreads` |
| Lead Converter | The cold caller's page | 1 callbacks due and quotes about to lapse; 2 orders held, sizing missing; 3 new leads handed over; 4 targets (TEL-02, TEL-03; the sales guide opens Converting) | `loadConvertingBoard` holds the next best actions; `listWaitingThreads`, `listMyTasks` |
| Sales Team Lead | Team targets, ranking, queues | 1 callers with late calls; 2 progress against today's target; 3 leads with no owner; 4 leave, claims to approve (guess); 5 set targets (TEL-06; the lead's script: Home, Targets, Leads, Calling) | `teamProgress`, `listTeamQueues` (shown); `countLeads`, `countStaleLeads`, `listExpenseClaims`, `getLeaveScreen` |
| General Manager | Briefing, first calls, leads by stage, seven waiting figures | 1 what is past its limit, across sales, stock and projects; 2 leads with no owner; 3 orders held; 4 projects stuck; 5 the week against last week (guess) (blueprint: operations and SLAs; the guide: late first calls, then orders and projects) | `homeSlas`, `homeResponseTimes`, `runChiefChecks` (shown, not linked); `listProjects`, `listSubsidyQueue`, `readTeamAttendanceDay` |
| Executive | Briefing, quotes and orders, stages, sales by line, money, agents, margins, budgets | 1 what needs their decision: suggestions, held orders, purchase orders and price lists; 2 money in and overdue; 3 sales against last month (guess); 4 margins; 5 agents' work and spending (blueprint; RPT-01; the guide: Home, Agent Inbox, held orders) | Everything shown has one; also `countInbox`, `readDueReminders`. **No query** gives last month beside this month, or profit and loss: `homeMargins` is the margin on jobs and says so |
| Accounts | Dealer credit | 1 payments past due and reminders; 2 expense claims to verify and pay; 3 Tally entries to match and held checks; 4 dealer credit; 5 month end: stock value checks, salary sheet (blueprint; the roles table: payments, reconciliation, job costing, expenses) | `readAgeing`, `readDueReminders`, `listExpenseClaims`, `listExpenseReimbursements`, `listReconQueue`, `listHeldTallySnapshots`, `listStockValuationChecks`; `homeCash` where they hold `finance.read` |
| Store Manager | Nothing | 1 the customer at the counter (walk-in, CRM-01); 2 goods to pick and send; 3 goods arriving; 4 their own quotes and callbacks (the store script: Walk-in, Customers, Converting, Orders) | `readInventoryHome` (they hold `inventory.stock.read`), `listDispatches`, `loadConvertingBoard` |
| Inventory Manager | 17 stock figures | 1 dispatches to pick, and e-way bills; 2 stock below its reorder level; 3 purchase orders late or arriving; 4 counts and warranty claims (blueprint: stock health and open warranty claims) | `readInventoryHome` (shown); the home lacks only an order of urgency |
| Project Manager | Nothing | 1 visits today and clashes; 2 projects stuck on a step; 3 subsidy approvals waiting; 4 papers and quality checks to look at; 5 the team's attendance and claims (the project guide; the roles table) | `scheduleBoard`, `scheduleQueue`, `listProjects`, `listSubsidyQueue`, `listDocumentQueue`, `listCmcRegister`, `listExpenseClaims`, `readTeamAttendanceDay` |
| Field Engineer | Nothing | 1 today's visits; 2 what each needs; 3 attendance; 4 their claims (the roles table puts this work in the Android app, so the web home is seldom used: guess) | `listProjects`, `readMyAttendanceMonth`, `getMyExpenses` |
| HR Admin | Nothing | 1 leave to decide; 2 attendance to correct and check-ins to review; 3 month end: incentives and the salary sheet; 4 new and leaving staff (guess) (the roles table) | `getLeaveScreen`, `listRegularisations`, `listCheckInsToReview`, `readTeamAttendanceDay`, `listIncentiveMonths`, `listSalarySheets` |

These queries answer their own screens; whether each is quick enough for a home page, and whether a count is enough, was not measured.

Reports: an Executive, Accounts and a General Manager read them by period (RPT-02), most likely at a month's end (guess). Targets: a Sales Team Lead sets them for a month or a week, a General Manager and an Executive check them (TEL-06; the scripts of all three roles).

Unasked but seen: the blueprint's "ad ROI" report cannot show a return, since advert spending is not kept, and the page says so (`en.json`, `noSpend`).

## 6. What was not seen, and why
- **Loading states:** written for all four screens (`loading.tsx`) and read in the code; the local pages opened too fast, and an attempt to hold one back did not catch it.
- **Failed blocks of Home:** no safe way to make one read fail on the built app; read in the code.
- **Customer loans with rows,** and job costs, stock and money figures at a real size: the seeded records have no loans in a period, and the journeys' orders are nearly all ₹0.00, so how the tables hold large amounts is not judged.
- **A Store, Inventory or Project Manager or a Field Engineer in more than one company,** and a person with two roles: no seeded person signed in with has either.
- **First-call figures of the General Manager:** the seeded pipelines have no limit, so only the sentence of F7 shows.
- **The downloaded file:** not opened.
- **A real phone, a screen reader and an enlarged browser text size:** not available; keyboard order, heading levels, target sizes and 320 px were checked in Chromium.
- **The outside rules of the `web-design-guidelines` skill:** its page is outside the sites this session may reach, so it was not read; the design system, WCAG 2.2 and general knowledge of such rules were used.
- **Stock value, Payments due by age, Incentive statements and `/inventory/reports`:** the `inventory` and `finance-hr` audits cover them.

## 7. Pictures opened
In `desktop-light`, `desktop-dark` and `phone` of `apps/web/e2e/__screenshots__/`:
- `targets.spec.ts/`: `home-accounts`, `home-caller-no-target`, `home-caller-progress`, `home-caller-with-target`, `home-executive`, `home-general-manager`, `home-team-lead`, `targets`
- `reports.spec.ts/`: `reports-library`, `reports-funnel`, `reports-subsidy`
- `margins.spec.ts/`: `job-cost-variance`
- `chief-briefing.spec.ts/`: `chief-briefing-card`
- `inventory-home.spec.ts/`: `inventory-home-section`, `inventory-home-gm-view` (its lower part not enlarged)

Taken for this audit in light, dark and at 400 px, seeded records only: Home for all eleven roles (the Executive with all companies, and the Inventory view), the seven period reports, job costs in its three views (with data in light and at 400 px only), the library for the Executive (light and 400 px), Inventory Manager and HR Admin, and Targets for its three roles. All were measured. Looked at: every light one; in dark, the Executive's and General Manager's homes, one report, job costs and Targets; at 400 px, the Executive's, General Manager's, Sales Team Lead's, Accounts', Store Manager's and Inventory Manager's homes, three reports, job costs and Targets. The eight in `pictures/` are the ones no picture in the repository shows.
