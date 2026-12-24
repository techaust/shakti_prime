# Money, people and My work (vs-money)

| | |
|---|---|
| Branch | `feat/vs-money` on GitHub, from `main`; the second half on a branch of its own, `feat/vs-people` (point 1) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): new reads inside one company, no new write. It becomes A if the lead keeps a read across companies (point 21) (lead to confirm). The marks (lead to confirm) are answered by [visual-borders §2](visual-borders.md#2-the-marked-choices), the rows `money` |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted by seat 10 (lane 546), Opus 5.6; built by seat 17 (lane 706), Opus 5.6 at high |
| State | early check approved; the screens are built; the pictures and the last journeys are being made |
| Next step | the builder runs each project's journeys on a fresh database, then reports `done` |

## Brief
The owner approved the design on 23-12-2026. This slice builds the drawing's lane `money`, and Staff and Incentives of its lane `rest`. Read first: `visual-build.md` (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`); the drawing's `money.js`, `rest.js` (Staff, Incentives) and their reports (`git show origin/docs/design-proposal:docs/runs/phase7/design-proposal.md`, "money" and "rest"); the audit [finance-hr](../../14-reviews/2026-12-ux-audit/finance-hr.md), whose numbers stand in brackets below; [phase 5's design](../../03-roadmap-appendix/phase5.md) §4 to §8 for what each figure means.

Every choice this draft made is marked **(lead to confirm)**. A function the product does not have today is marked **NEW**. Paths are from `apps/web/src` unless they begin with `packages`; lines are those of `main` at 0bdb8d685.

**Needs, all merged first:** vs-kit (the parts), vs-shell (menu, page header, tabs, filter row, person's menu), fu-money-confirm, fu-finance-speed; part 2 also fu-hr-leave, fu-field-jobs and part 1. fu-page-weight lowers the limits of these pages and is needed by vs-shell already. A seat that starts before one of these is on `main` stops and reports.

### The split and the addresses
1. **Two slices, not one (lead to confirm).** Together they are about twenty screens and seventeen reads, over about a day of building.
   - **Part 1, `vs-money`:** Payments due, what one customer owes, Expense claims, one claim, Pay a month, Tally work, Job costs (points 3 to 11).
   - **Part 2, `vs-people`:** points 12 to 20, reads 11 to 17 and their addresses, in [its own run file](vs-people.md).
   - The lead makes the second branch and run file from this one's points; the seat never makes them itself.
2. **Addresses stay; My work is the one new root (lead to confirm).** Saved links, help pages, reports and Home point at today's addresses (`components/home/report-sections.tsx:108`, `screens/reports.ts:102`, `screens/privacy.ts:37`).
   - Part 1 adds `/finance/ageing/[accountId]`, `/finance/reconciliation/[voucherId]`, `/tally-checks/[snapshotId]` and `/finance/stock-valuation/new`.
   - `/my-work` goes into `BOS_PREFIXES` (`session-gate.ts:21`) and gets its scope in `i18n/client-namespaces.ts`. Every new page has a loading shape, and the three pages without one get it (51).
   - The menu is vs-shell's. It must hold: Payments due, Expense claims, Tally work (to `/finance/reconciliation`), Job costs, Attendance, Leave to decide, Staff, Incentives, Salary sheets; and My work in the person's menu. If vs-shell merged without one of them, report it.

### Part 1: money
3. **Payments due** (`/finance/ageing`; 9, 13 to 18, 22, 28). The person chasing money sees who is late, how late and what was sent, and rings from the row.
   - Header: Download the list. Under the title: the total past its day and from how many customers.
   - Kit: page tabs with counts, the bar chart by age with its table, the filter row (search; customers or dealers; order), the table with its phone form, one button a row.
   - Tabs: Past 30 days, 1 to 30 days, All. **The four age groups stay** 30, 60 and 90 days from `WORKSHOP_DEFAULTS.finance.ageingBucketDays` (`packages/domain/src/workshop-defaults.ts:662`); the drawing's three are not copied (lead to confirm).
   - A row: the customer, with place and kind under the name; days late, with the order's number under it, or how many orders; the last reminder; what is owed, at the right. The name opens point 4. The button is Call.
   - The list opens on the oldest first, 50 rows and Load more, in place of up to 1,000 rows at once (`packages/contracts/src/finance/collections.ts:140`). The totals and the bars always cover everything the person may read, whatever the search.
   - The drawing's band "payments in Tally may already cover" says instead how many receipts wait to be matched, with Open Tally work, and only to a holder of `finance.recon.write` (lead to confirm; see "What the drawing shows").
4. **What one customer owes — NEW** (`/finance/ageing/[accountId]`; 9). Reached from point 3, with the way back.
   - Header: Call as the main action, Message beside it, More: Open the customer, and each order. The band says the last reminder and that none is sent more than seven days after the day (from `reminderDays`, `packages/domain/src/workshop-defaults.ts:661`), or that a person must call now.
   - Then the orders with their payments due, the reminders sent, and the facts: owed, oldest, who sold it, the company.
   - Call is a `tel:` link, as on the customer's page (`components/customers/account-screen.tsx:368`); the app's own dialling works from a lead. Message opens the customer's chat by `screens/messaging/links.ts:7` when they have one the person may read. Without a number or a chat the button is not shown.
   - A Lead Converter and a Sales Lead see only the orders they read today. The page is for the customer's debts in **one** company.
5. **Expense claims** (`/finance/expenses`; 14, 17, 25, 30, 38, 40). Tabs: Waits for you, With others, To be paid; the paid and the turned down under the state filter (lead to confirm).
   - A row says the person, what the claim is for, the days waited, whose turn it is and the sum. Its button is Approve (or Check, for Accounts) when every spend has a limit and is within it, and asks first; else Open. **No limit is set today** (`packages/domain/src/workshop-defaults.ts:933`, waiting for the client's answer HR-3), and a spend without one is never "over" (`packages/domain/src/commands/finance/expense-limits.ts`), so until then every row says Open, and "no limit set" is said on the claim. The other choice is Approve from the row whenever nothing is over, which answers 25 now but lets a claim pass with its receipts unread (lead to confirm).
   - "Whose turn" and the words Turned down and Paid come from fu-money-confirm; reuse them.
   - Header: Pay a month, for a holder of `finance.payment.write`.
6. **One claim, beside its receipts** (`/finance/expenses/[id]`; 20, 29).
   - Header: Approve with the sum as the main action, Turn down beside it, which asks for the reason. The band says whose turn it is. No button stands in the band.
   - The spends are a list at the left. The chosen one's receipt stands beside it, with "Receipt n of m" and See it larger; on a phone it opens under the spend. A spend over its limit says by how much, on its own line.
   - **NEW:** the receipt viewer, in `components/expenses/receipt-viewer.tsx`, for both parts. It opens the file by the action that exists (`actions/files.ts:106`), asks for a new address when the short-lived one has ended, never keeps one, and gives a PDF an Open receipt button. The picture's text for a screen reader is the spend, its day and its sum.
   - **It needs a change of the content policy (lead to confirm).** The hosted file store's address is another origin, and `csp.ts:49` allows pictures only from the site itself. `fileOrigins`, which the same function already gives to sound (`csp.ts:50`), goes into `img-src`, with a case in the policy's test and the line of [SECURITY](../../07-security.md) that states it. Locally files come from the app itself, so **no journey shows this fault**: the unit test is the check. Without the lead's yes, the receipt keeps opening in its own window and the rest stands.
7. **Pay a month** (`/finance/expenses/reimbursements`; 13, 29). Opens on the month due, with who is paid what. Header: Pay with the sum as the main action, which asks, naming the month, the people and the sum; Download the list beside it. Below: the month still running, and the months paid with their files.
8. **Tally work, in one place** (2, 13, 17, 18, 39). Four tabs with counts over the four screens that exist: To match (`/finance/reconciliation`), Daily check (`/tally-checks`), Month-end stock (`/finance/stock-valuation`), Matched (the linked list). Each tab is a link, so no address changes (lead to confirm). A tab a person may not open is not shown. Under the title: nothing here changes Tally, and when it was last read (query 7).
   - **To match:** each record says the party, day, kind and sum, and the order it seems to pay. The button is Match, which asks and says what is then paid on the order; Find the order when nothing seems to fit. A purchase record a person may not see says so, as now.
   - **Find the order — NEW as a page** (`/finance/reconciliation/[voucherId]`): the record at the top, a search by customer, order or proforma, and the orders that owe this sum. Today only a whole number finds one (`packages/domain/src/queries/finance/reconciliation.ts:262`).
   - **Matched:** Undo is under the row's More and asks, naming the payment and the order (fu-money-confirm builds the question).
   - The words "reconciliation", "voucher", "link" and "snapshot" leave these screens (39).
9. **The daily check** (`/tally-checks/[snapshotId]`; 4). The list says how many records are gone from Tally; one check's page lists them, and only then offers Mark as removed in the header, which asks with the number of records and of payments undone. fu-money-confirm makes the button wait and counts the payments; keep both rules on the new page.
   - **NEW:** each record says which order it changes. The sum taken back is not shown unless the lead agrees: the read gives no sums on purpose (`packages/domain/src/queries/tally/connector.ts:303`) (lead to confirm).
10. **Month-end stock** (21, 26). The band names the month still to record, with Record the month, which opens a form page: the difference is worked out as Tally's value is typed, and a reason is asked for when there is one, as the command allows today (not required). The list says Matches, or the difference, or No reason noted. A difference has its own sign and word, not only a colour.
    - The product's own value is worked out when the check is recorded (`packages/domain/src/commands/finance/stock-valuation.ts:94`). The form reads it first (query 8); the command still works it out again and stores its own.
11. **Job costs** (`/finance/job-costs`, `[orderId]`; 7, 27, 28, 35). Tabs: Over budget, All jobs, By business line, By engineer. The table fits: job and customer; material against its budget, as a bar with words; cost; billed; margin beside the name. Period and filters are one row and apply at once.
    - One job: three figures (margin, cost, material against budget), the costs by kind, every cost with where it came from, the budget once, what was billed, the engineer. Header: Open the order as the main action; Open the project beside it.
    - A job without a budget says so and is never counted as over. A job without a bill shows no margin.
    - The project's Costs tab keeps its look: `job-figures.tsx` is shared with `job-costs-tab-summary.tsx`, and only the sheet's use of it changes.

Part 2, points 12 to 20, is [vs-people](vs-people.md).

### For both
21. **One company at a time (lead to confirm).** The money screens and Salary sheets read the company of the top bar; a second list of companies on the page goes where the top bar has one (16). With "All companies" chosen, the page asks which one, as today. The drawing's salary sheets by company would read across companies: not built, or built as Tier A.
22. **The language on every screen:** one main action in the header or the foot bar; a question before each serious action, naming what happens; sums at the right; no date broken over two lines; no empty label on a phone card; Load more; an empty state with its next step; a failed read keeps the page, with Try again; headings in the kit's roles. That answers 13 to 18, 22, 29 to 31, 35, 44 to 48, 50 to 52.

### The reads that are missing
Each is a query of `packages/domain/src/queries` under the caller's own rights, with a whitelisted DTO, its denied, wrong-company and narrower-scope tests, the reader-parity entry and an `EXPLAIN (ANALYZE)` at the volume of `packages/domain/tests/spike`. **No `EXPLAIN` was run for this draft:** the costs are read from the indexes and the measures named, and the early check replaces them with figures. The target is 300 ms at p95. No migration is expected; an index is added only when a plan asks for one.

| # | Read | For | What it costs, as far as known |
|---|---|---|---|
| 1 | Payments due by page: search, order, view, counts, oldest day, order numbers, last reminder, place | 3 | On fu-finance-speed's one statement (p95 43 to 107 ms at 30,000 orders, its [finance record](../../04-architecture-appendix/finance.md) on that branch). The extras are looked up for the 50 rows alone. **Medium** |
| 2 | One customer's orders, payments due and reminders | 4 | `sales_orders_account_idx` and `payment_reminders_account_day_unique`; a few rows. **Small** |
| 3 | The phone to ring, and the chat to open | 3, 4 | The customer's own contacts for the page's rows, under their policy; the last four digits are not enough for a call, so a person who may not read the number gets no Call. **Small** |
| 4 | Claims: counts of the three tabs; "with others" as one list; what a claim is for; whether one is over a limit | 5 | `expense_claims_state_idx`, `expense_lines_claim_idx`. A team lead's narrowing is by function, so measure as one. **Small** |
| 5 | Tally work's four counts | 8 | The count of waiting records exists (`packages/domain/src/queries/home/home.ts:584`); held checks and months not recorded are small tables. **Small** |
| 6 | Orders by customer, and orders that owe about a sum | 8 | The number has a trigram index, a customer's name is searched as the customers list does; the sum has none, so it is limited to open payments of the company (`payment_milestones_open_due_idx`). **Medium** |
| 7 | When Tally was last read | 8 | Known to the connector's health, which today needs `admin.integrations.write`. A read of the one time for a holder of `finance.recon.write`; if row security refuses it, leave the line out and report, never widen a policy. **Small** |
| 8 | The product's stock value at a month's end, before recording | 10 | `readStockValuation` (`packages/domain/src/queries/inventory/stock.ts:334`) as the command calls it; its cost at volume is not known to this draft. **Measure** |
| 9 | Which order each record gone from Tally changes | 9 | `reconciliation_links` for the page's records. fu-money-confirm's report gives p95 167 ms for the first page of a check of 7,000 records, 126 ms of it the count of payments: join only the page's records, and leave the count as it is. **Medium** |
| 10 | Jobs over budget: the list and its count | 11 | **The dear one.** The roll-up is worked out in the application; the Executive's summary already misses 300 ms: p95 311 to 324 ms in runs of 100 on a fresh database (the second review of fu-finance-speed, whose fix round may lower it). Ask it once, for the material sums alone, in the period, on its own tab; never beside the summary. If it misses, the tab has no count, then no tab. **Large** |

### What the drawing shows that the product cannot do, or must not
| Drawn | Instead |
|---|---|
| "Next reminder on" a day | The last one sent, and the rule. A reminder may not go: no chat, opted out, a loan waited for (`packages/contracts/src/finance/collections.ts:32`) |
| Payments in Tally "may already cover" a sum | How many wait to be matched. What each may pay is asked record by record, so it is not a total |
| "Each person is told" when a month is paid, or a claim or leave is decided | Not said: no such notice exists (`screens/notices.ts:39`). A notice is a new write and event: a follow-up for the lead, not this slice |
| Limits for a spend, incentive rates, the allowed distance, holidays | What is set: each place's own distance, the published rules; "not set" where nobody has. No spend limit exists yet. None is copied |
| Shifts, holidays, kinds of leave, offices, incentive rules | vs-settings |

### Journeys and pictures
Each journey does the screen's main work, with axe, and takes its pictures in light, dark and phone; each is opened and looked at. Figures come from the seed or the journey, never from the drawing.
- **Part 1,** in the specs that exist: `collections` (find a late customer, open what they owe, the way back; a Lead Converter sees their own), `expense-approval` (open a claim, read its receipt beside it, approve it; turn one down; pay a month; a claim over its limit in a unit test while none is set), `reconciliation` (match; find by customer; undo), `tally` (open a check, then mark as removed), `stock-valuation` (record a month on its page), `job-costs` (over budget to the job's sheet).
- Role cases stay and gain: Field Engineer (My work only), Project Manager (Attendance, no Leave), Sales Lead (own team), Accounts, HR, Executive.
- Baselines are the prep's, in Linux. `finance.spec.ts` (an order's payments) must pass with no picture changed.

**Weight:** every new page needs its own line in `js-budget.json`, since a page with none fails. No limit rises. The file is one of the checks files, so **the pull request waits for the owner's `checks-ok`** in both parts. The receipt viewer, the calendar, the charts and the questions load where they are used.

**Early check, part 1.** Committed with their tests, before any screen: reads 1, 2, 4, 6 and 10 with their `EXPLAIN` figures at volume, then 3, 5, 7, 8 and 9. The tests to commit first:
- a Lead Converter's customer page holds their own orders alone, and a colleague's customer answers as not found;
- the totals and tab counts equal the rows that follow, page after page, under a search and without one;
- a team lead's "with others" never holds a claim of someone they do not manage;
- "owes about" never names an order of another company;
- a job with no budget is in neither the list nor the count of those over;
- the policy's `img-src` holds the file store and nothing else new.

**Files owned, part 1:** `app/(bos)/finance/{ageing,expenses,reconciliation,stock-valuation,job-costs}` and `finance/layout.tsx`, `app/(bos)/tally-checks`; in `components/finance`: `ageing-screen`, `expense-*`, `reconciliation-screen`, `stock-valuation-screen`, `job-costs-screen`, `job-cost-sheet`, `job-figures`; `components/tally/tally-checks-screen.tsx` and `confirm-check-dialog.tsx`; `components/expenses/receipt-viewer.tsx`; `screens/{collections,expense-approval,reconciliation,stock-valuation,job-costs}.ts`; the actions, contracts, queries and tests behind them; `csp.ts` and its test; the journeys named above.

**Do not touch:**
- vs-kit and vs-shell: `packages/ui`, `packages/tokens`, the shell, `nav.ts`, the person's menu.
- vs-sales: the order's page and `components/finance/{order-payments-panel,order-reminders-panel,payment-dialogs,rows-table}.tsx`; dealer credit.
- vs-projects: a project's Costs tab and `job-costs-tab-summary.tsx`; the schedule.
- vs-settings: `app/(bos)/hr/{shifts,holidays,leave-types,offices,incentive-rules}` and their screens, `payment-terms-screen.tsx`, `terms-editor.tsx`, the Tally connectors and releases. `components/hr/{hr-text,iso-day}` are used by both: read, and change only by agreement.
- vs-home: `report-sections.tsx`; vs-insight: `screens/reports.ts`, imports and talking to Shakti; vs-leads: the customer's page and Messages; vs-print: the payment file's and the salary sheet's papers; vs-field: the field app's attendance and expenses.
- Commands, policies, state machines and what a figure means. The API's contracts, which the field app reads.

**Files two slices want, for the lead to give to one:**
| File | Also wanted by | Proposed (lead to confirm) |
|---|---|---|
| `csp.ts` | vs-projects (a paper beside its decision); perhaps vs-stock | whichever builds first; here if none has |
| `job-figures.tsx` | vs-projects | here, its use on the project's tab unchanged |
| `components/hr/hr-text`, `iso-day` | vs-settings | vs-settings; part 2 reads them |
| `rows-table.tsx` (used only by the order's panels and payment terms) | vs-sales, vs-settings | vs-sales |
| a month calendar | vs-projects (the schedule), vs-settings (holidays) | the kit if either wants it, else part 2 |
| `en.json`, `i18n/client-namespaces.ts`, `js-budget.json`, the reader-parity list | all | each adds its own lines |

**Review checklist:**
- Each role of the grants file sees what it saw before and no more: phone numbers, customers' names, sums, costs, photos, a colleague's leave. No DTO carries what its reader may not have, even unshown.
- A count, a total and the list it opens agree, under each scope.
- Nothing serious on one press, on a row or from a phone; a double press acts once; the question names what happens, and promises nothing the product does not do.
- A receipt's address is never stored, logged or left in the page after its end; the content policy gained the file store for pictures and nothing else.
- Every `EXPLAIN` is there, at volume, for the widest and the narrowest reader; job costs asked once a page.
- Every old address still answers; the way back returns to the list as it was.
- The ten points of `visual-build.md` for each screen, in light, dark and on a phone, with the differences from the drawing named.

**Built beside you (the queued slices).** Read on 23-12-2026 at the commits given; they move, so read them again when you start.
- **Outlines only:** vs-shell 1f79d14c6, vs-home 39ab34e98, vs-leads 1ad0697af, vs-sales 690ff895d, vs-stock 52340544e, vs-projects 3f3cd818f, vs-insight 041791906, vs-settings 196c87658, vs-print 72fa32c52, vs-public 760768bdf, vs-field 4b0523648. Their files above are read from one paragraph each: compare them with their briefs once written.
- **vs-kit** 8c91ec6bd: briefed and being built; its tokens are committed, its parts were not yet. It promises no month calendar, no strip of days, no picture viewer and no foot bar for a page's actions.
- **fu-money-confirm** 707f47971 (`components/expenses`, the claims, Tally check and matching screens): two of its nine points are built. The rest change this slice's screens again.
- **fu-hr-leave** c28dc97c6 (`leave-screen`, `person-screen`, `leave-request-form`): built. **fu-finance-speed** bb8696849 (ageing, job costs, row rules of payments): built and measured. **fu-field-jobs** 2ed907573 (a check-in with no place, `team-attendance-screen`).
- **fu-page-weight** 50d2c25fa (limits, how menus load, `screens/contract-values-by-area`), **fu-papers** 374b704da (the order's payments panel, the salary file), **fu-settings-safety** f717f0a2f (payment terms), **fu-shell-search** 5d1181c0b, **fu-ci-journeys** f6674c2e5 (`hr.spec.ts`, the journeys' support).

**Not checked in this draft:** no page was opened in a browser, neither the app nor the drawing (its code and reports were read); no `EXPLAIN` was run; whether row security lets Accounts read the connector's last time (read 7); whether each role that reads Payments due also reads the customer's number (read 3); the other area slices' final files.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-money <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-money blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 23-12-2026, seat 17 (lane 706), in the cloud: early check
The ten reads of part 1, with their contracts, tests and figures. **No screen, no command, no policy, no migration and no index.** Part 2 moved whole to [vs-people](vs-people.md). `feat/vs-shared` and `main` (1d9eade01) are merged in.

**For the lead first**
1. **"Over budget" (read 10) is a meaning I had to fix in code.** A job is over when it has a budget with every item costed and its material cost is more than that budget. A job with no budget, or with an item not costed, is never over. It is what this brief and vs-insight's both say, and it is one rule, `overBudget()` in `packages/domain/src/finance/job-cost.ts`, for vs-insight to use too.
2. **A month's stock value (read 8) will miss 300 ms on a large ledger.** It took 183 ms at p95 at 100,000 movements; the same valuation took 2,169 ms at two million ([stock](../../04-architecture-appendix/stock.md)). It is asked once, before a person records a month. I left it as the command works it out.
3. **A claim shows "within its limits" only when every spend has a limit.** No limit is set today, so the field is false for every claim until the client sets them.

**The reads** (`packages/domain/src/queries`, contracts in `packages/contracts/src/finance`)

| # | Read | Where | p95 at volume, worst of the pools and roles measured |
|---|---|---|---|
| 1 | `listPaymentsDue` | `finance/payments-due.ts` | 104 ms; a name searched 224 ms; a phone 168 ms |
| 2 | `readCustomerDues` | the same | 23 ms |
| 3 | `readCustomerReach` | the same | 16 ms for 50 customers |
| 4 | `countExpenseClaims`; `listExpenseClaims` with `others`, `categories`, `withinLimits` | `finance/expense-approval.ts` | 17 ms; 16 ms |
| 5 | `readTallyWorkCounts` | `finance/tally-work.ts` | 9 ms |
| 6 | `readReconVoucher`; `searchReconOrders` | `finance/reconciliation.ts` | 83 ms; 172 ms |
| 7 | `readTallyLastRead` | `finance/tally-work.ts` | 3 ms |
| 8 | `readMonthStockValue` | `finance/stock-valuation.ts` | 183 ms at 100,000 movements |
| 9 | `listHeldTallyVouchers`, each record with its order | `tally/connector.ts` | 65 ms |
| 10 | `listJobsOverBudget` | `finance/job-costs.ts` | 81 ms for a month; 157 ms for a year of 30,000 jobs |

The method, the data and the full table are in [finance](../../04-architecture-appendix/finance.md#the-money-screens-reads-vs-money). Two reads were slower at first and were changed: Tally work's counts (243 ms) and the search by digits (295 ms). **The figures are of the code before `main` was last merged in**, and were not taken again after it. The volume rows were made and removed by a script outside the repository, and a count found none of them left.

What counts as owed is now one rule, `OPEN_PAYMENT` (`finance/open-payments.ts`), used by the ageing view too; its answers are unchanged.

**Tests added:** `tests/queries/payments-due.test.ts` (16), `tests/queries/jobs-over-budget.test.ts` (5); in `tests/commands`: expense-approval 4, reconciliation 6, stock-valuation 5; unit tests of `overBudget()` 3. Each read has its denied and wrong-company case and its entry in the reader parity and the Phase 5 DTO sweep. Reads 1 to 4 have a narrower-scope case; reads 5 to 10 ask permissions held only for a whole company, so there is none narrower to test. The held records' order is asserted in the tests that were there.

**Checks**

| Check | Commit | Result |
|---|---|---|
| Typecheck of contracts, db, domain, web | a048917e5; domain again on ca1536cae | passed |
| Unit tests | a048917e5 (its code) | contracts 382, db 209, domain 4,390, copy lint 20, web 2,452 passed and 1 skipped |
| `pnpm lint`, whole repository | a048917e5; the one file changed since again on ca1536cae | passed |
| `pnpm copy-lint`, `pnpm format:check` | a048917e5 (its code) | passed |
| `pnpm test:security`, first full run | a048917e5 | db 3,652 and domain 2,971 passed; web 813 passed, **2 failed**, 3 skipped |
| The two failing files after the fix | ca1536cae's change | reconciliation 36, jobs-check 12 passed |
| `pnpm test:security`, second full run | ca1536cae | **stopped in db:** 3,630 passed, 22 not run, 1 file failed |
| Domain and web suites, run by hand after it | ca1536cae | domain 2,969 passed, **2 failed**; web 813 passed, **2 failed**, 3 skipped |
| `check-doc-links.py` | the report's commit | one orphan, `vs-kit.md`, there before this slice |

**The whole security suite has not passed in one run on the final code (ca1536cae). It needs one run on a fresh database, in the lead's hands or CI's.**

**Settled by the seat (24-12-2026, seat 17):** one whole `pnpm test:security` on `47093bb64` (code as at `ca1536cae`), on a fresh database, exit 0: db 3,652, domain 2,971 and web 815 passed, 3 skipped.
- **The first run's two failures were this slice's fault, and are fixed.** The new last-read test left its Tally book marked as gone back, so the hourly check in the web suite raised one alert more. The test now puts the book back as it found it. That test file is the only change between the two commits. The two rows my earlier runs had left were set back by hand in this slot's database.
- **The later failures come from the database's age, not from the code.** Each of these files passed in the first run, and I deleted no rows to make them pass:
  - `lead-anonymise` (db) could not delete its price list: `duplicates.test.ts` and `dcr-loan-gates.test.ts` take any price list (`limit 1`), and had put quotes on it.
  - `collections` (domain), 2 tests: the reminder list stops at 200, and four runs of the reconciliation tests had filled it. This slice's tests add about a dozen orders to that company in each run.
  - `orchestrator-scan` (web) stopped at its own project of the run before.
  - `sync` (web) gives up after 300 records; the active items had grown from 219 to 402.
- For a later slice: those tests cannot run twice on one database. I left them, as they are not this slice's.
- The volume rows were in the database before the first run and were taken out before it; no failure traced to them.
- `main` has moved by 88 commits and `feat/vs-shared` by 8 since they were merged in here.

**Assumptions**
- **Payments due:** the tabs go by a customer's oldest payment: more than 30 days, 1 to 30, all. A payment due today is not late. The totals by age ignore the search and the filters. The search looks only among customers who owe; digits are looked for in phones and order numbers, not in names. The last reminder is of payments still owed.
- **One customer:** "sold by" is who confirmed the order. A customer who has paid everything stays readable, owing nothing; one none of whose payments the viewer reads is not found.
- **Call and message:** the owner contact's main number, and none when they asked not to be called. The chat needs `messaging.send`, which Accounts do not hold, so they get no Message. Agents are refused.
- **With others:** every undecided claim the caller may read and cannot decide now, their own included.
- **Tally work:** all four counts need `finance.recon.write`; the months need `finance.cost.read` too. The months still to record are the closed ones missing since the first recorded, or the last closed month when none was ever recorded.
- **Orders near a sum:** the five nearest, with no tolerance, by the order's sum due now or one of its due payments; only orders a record may be linked to. None is offered for a purchase or a record gone from Tally.
- **Last read:** the later of the connector's last healthy report and its last records received, over the company's books.
- **A month's value:** it asks for `inventory.stock.read`, as the command does. The check that the month is over is written again in the query, since commands are outside this slice.

**Not done:** the screens, journeys and pictures (they wait for vs-shell); `pnpm build` and the page-weight check, since `apps/web` changed only in one test's data. No skill was loaded: the brief names none for the reads.

### 24-12-2026, in the cloud: the security suite on the screens
**Two checks are red, and both come from vs-shell, not from this slice.**
1. **`apps/web/tests/settings-page.test.ts`** ("executive gets the lines its grants open") expects 21 lines and finds 22: the Teams line that came with `fix/fu-customers-across`. This slice changes neither the test nor the settings list, so vs-shell has to mend it.
2. **`margins.spec.ts`, picture `job-cost-variance`.** It fails the same way on `feat/vs-shell` alone (bfd94f74e, built and run here): 991 px wide in place of 992 on a computer, 392 px high in place of 384 on a phone. The other 24 cases pass in each project.
   - The width moved in 2dd35309b (the frame): a menu of 232 px in place of 240, and other margins and a line beside the page.
   - The height moved in 718991e7c (the drawing's type sizes): the body line on a phone is 22 px in place of 20, and the form has four labels.
   - Both causes are worked out from the code; the two commits were not built one by one. This slice changes no file of that form. The baseline is left as it was.

**`pnpm test:security` has not passed in one run.** It was started on an empty database at 61e43b91d and stopped at the first failing workspace. The rest was run by hand on the same database.

| Part | Commit | Result |
|---|---|---|
| db | 61e43b91d | 3,906 passed |
| domain | 61e43b91d | 3,481 passed, **1 failed** |
| the failing file after its fix | 4b5baec1d | 24 passed |
| web | 4b5baec1d | 880 passed, **2 failed**, 3 skipped |
| the two failing files after the fix | 5a502f072 | 47 passed, **1 failed** (point 1 above) |

- **Two of the three failures were this slice's own, and are mended.** The test of a record's place ordered `tally_vouchers` by a column it does not have; it now goes by `received_at`. The four new pages were missing from the list of the phase's pages (`packages/db/src/testing/phase5.ts`); each stands there with its own guard. Neither was a fault of the product.
- `pnpm build` and `js-budget` on 5a502f072: every page inside its limit.
- The loading and the failed states of Payments due, Tally work and Expense claims were looked at on a computer and a phone, light, with their tables locked: the title, the tabs and the filters stay, and Try again stands under a plain sentence.

## Review
