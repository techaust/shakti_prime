# Home of the six roles whose work is stock, visits, money and people (vs-home-work)

| | |
|---|---|
| Branch | `feat/vs-home-work` on GitHub, from `main` after `vs-home` has merged |
| Runs on | a seat of the push from 23-12-2026 |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): reads inside one company at a time, and no new write. It becomes A if any read is made to cross companies in one statement |
| Usage | moved whole out of [vs-home](vs-home.md) on 23-12-2026, Opus 5.6 at high; the early check on seat 1 (lane 881), Opus 5.6 at high, 24-12-2026 |
| State | the early check is being built: the reads, no screen |
| Next step | waits for `vs-home`, `stock`, `buying`, `money`, `projects`, `prices` and `people` ([visual-borders §4](visual-borders.md#4-order)) |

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

### 24-12-2026, seat 1: early check (being written)
Opus 5.6 at high. Reads, counts and their tests only: no screen.

**Each line of the six homes, its read and the list it opens.** Written before any merge, from the code of the area branches as they stood at 07:07 UTC on 24-12-2026. *Same* says whether the line and the list count the same rows by the same rule for the same person. `co` is `company=<id>`. Reads of `queries/home/` are on `feat/vs-home`; **new** is built here.

Every home

| Line | Read | Opens | Same? |
|---|---|---|---|
| Left, To leave (S, I) | `homeDispatches` | the dispatch of each mark; To leave: `/inventory/dispatch?co&view=to_do&kind=ready` | yes, state *ready* on both. Left is a day's, *On the road* is not: only the marks open |
| Callbacks (S) | `homeCallbacks` | the lead of each mark | no list |

Store Manager

| Line | Read | Opens | Same? |
|---|---|---|---|
| Coming in, on the line; Goods coming in, the table | **M14** by B1's rule (`purchaseWorkRows('due')`, `feat/vs-buying`) | `/procurement/orders?co&view=due` | by the one rule |
| A late callback; a quote that ends today | `homeLateCallbacks`, `homeQuotesToday` | `/home?list=` | yes, one read |
| Goods ready to be collected | `homeDispatchesToCollect` | `/home?list=dispatches_to_collect` | the area's list has no such filter |
| Goods going out, the table | `listDispatchWork` (`to_do`, `ready`; `feat/vs-stock`) | `/inventory/dispatch?co&view=to_do&kind=ready` | the list itself |
| Running low | M15: `listRunningLow` (`feat/vs-stock`) | `/inventory/stock?co&view=low` | the list itself |
| The open stock count | M16: `listCountWork` (`feat/vs-stock`) | the count, or `/inventory/counts?co&view=open` | the list itself |

Inventory Manager

| Line | Read | Opens | Same? |
|---|---|---|---|
| Title and To pick | `listDispatchWork` (`to_do`, `to_pick`), the count by the same state | `/inventory/dispatch?co&view=to_do&kind=to_pick` | to prove |
| E-way bills; the number is missing | `homeDispatchesWithoutEway` | `/home?list=dispatches_without_eway` | the area's list has no such filter |
| Ready to leave (Send) | **new**: ready with nothing that holds it (`dispatchHoldsOf`) | `/home?list=` | `kind=ready` also holds those that cannot leave |
| Coming in | M14 | as above | as above |
| Late purchase orders | `homePurchaseOrdersLate` | `/procurement/orders?co&view=attention&only=late` | to prove |
| Purchase orders to approve | `homePurchaseOrdersToApprove` | `/procurement/orders?co&view=attention&only=approve` | to prove |
| A count to check | the counts in review, by `listCountWork`'s rule | `/inventory/counts?co&view=open&state=review` | to prove |
| Warranty claims at the supplier | `readInventoryHome` (`supplierClaims`) | `/inventory/warranty?co&state=rma_raised` | one predicate |
| Not moving | `readInventoryHome` (`noMovement`) | `/inventory/reports/ageing?co&noMovement=1` | one predicate |

Project Manager

| Line | Read | Opens | Same? |
|---|---|---|---|
| Title, the lanes, the clashes, tomorrow | `scheduleBoard` (`feat/vs-visits`) | `/projects/schedule?co&tab=day&day=` | the list itself; `homeVisits` leaves out the times kept and not confirmed, which the schedule shows |
| Projects past their days | `homeLateProjects` | `/home?list=projects_late` | *Needs attention* of the area also holds those not late |
| Projects with no visit | `scheduleCounts` (`feat/vs-visits`) | `/projects/schedule?co&tab=queue` | the list stops at 100 |
| Quality checks to sign off | **M17** by the queue's rule (`readApprovalsQueue`, group `check`) | `/projects/approvals?co&kind=check` | the list itself |
| Papers ready to send | the same, group `approval` | `/projects/approvals?co&kind=approval` | the group also holds those sent back |
| Papers not filed | the same, group `paper` | `/projects/approvals?co&kind=paper` | the list itself |
| Subsidy by stage | `readProjectBoard` lanes (`feat/vs-projects`) | `/projects?co&view=going&flow=surya_ghar&step=` | to prove |
| The team; claims | `homePeople`; `homeClaimsToCheck` | `/hr/attendance/team?co&view=day`; `/finance/expenses?co&view=waiting` | to prove |

Field Engineer

| Line | Read | Opens | Same? |
|---|---|---|---|
| Title, Visits, Next visits | `homeOwnVisits` | the project of each | no list |
| At work, the month | `readMyAttendanceMonth` | `/my-work/attendance` | the list itself |
| What this job needs | the goods by `readJobDispatches`, the checks by `getProjectQc` | nothing | no button |
| Own claims | `getMyExpenses` | `/my-work/claims` | the list itself |

Accounts

| Line | Read | Opens | Same? |
|---|---|---|---|
| E-way bills; the number is missing | `homeDispatchesWithoutEway` | `/home?list=dispatches_without_eway` | as above |
| Reminders | **M20** | nothing | no list of a day's reminders |
| Tally, the last read | `readTallyLastRead` (`feat/vs-money`) | nothing | a time, no count |
| Tally records with no order; held back | `readTallyWorkCounts` (`feat/vs-money`) | `/finance/reconciliation?co`; `/tally-checks?co` | one predicate |
| Claims to check, claims to pay | M21: `countExpenseClaims` (`feat/vs-money`) | `/finance/expenses?co&view=waiting`, `&view=approved` | one predicate |
| Who to ask first | **M19**, the first five of `listPaymentsDue` (`feat/vs-money`) | the customer's page, `/finance/ageing?co&view=all` | *All* also holds money not yet due |
| Money to come in | `homePastDue` | `/home?list=customers_past_due` | to prove against the page's own sum |
| Dealers over their limit | M22: the positions of `feat/vs-prices` | `/dealer-credit/<company>/<customer>`; `/home?list=` | *Needs attention* also holds those late, held or without a limit |
| Month end | `readTallyWorkCounts` (months), `listSalarySheets` | `/finance/stock-valuation?co`, the salary sheets | the list itself |

HR

| Line | Read | Opens | Same? |
|---|---|---|---|
| Title | the sum of the lines below | | |
| At work, Not in yet, On leave | `homePeople` | `/hr/attendance/team?co&view=day&date=`; `/home?list=people_not_in` | to prove |
| Leave to decide, days left, who else is away | `homeLeaveToDecide` with M23, `approvedAway` (`feat/vs-people`) | `/hr/leave` | to prove |
| Corrections, check-ins away from a site | `listAttendanceToDecide` (`feat/vs-people`) | `/hr/attendance/team?co&view=decide` | the list holds both kinds together |
| Month end | `listIncentiveMonths`, `listSalarySheets` | the month's page | the list itself |

**The branches this needs:** `feat/vs-people` (it holds the reads of `feat/vs-money`, whose later commits are tests alone), `feat/vs-projects`, `feat/vs-visits`, `feat/vs-prices`, `feat/vs-buying` and `feat/vs-stock`.


## Review
