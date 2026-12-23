# Screens audit: finance and HR (`finance-hr`)

Audited on 22-12-2026 on `docs/audit-finance-hr` for the design proposal of [the brief](../../runs/phase7/ux-audit.md). It covers every `/finance` screen, `/tally-checks`, `/expenses` and every `/hr` screen: 23 screens. It changes no code.

## 1. Summary

The screens are plain, correct and share one kit; what is weak is finding them, acting on them and reading their figures. The worst five problems, in order:

1. **The menu hides this area.** It adds 18 entries to one unheaded list. In an 800 px window the open screen's own entry is off the bottom of the menu for the Executive, GM, Accounts and Sales Lead (findings 1 to 3).
2. **One press does large things.** "Confirm" on Tally checks marks every listed record removed, "Unlink" takes back a payment and "Remove" deletes a holiday, none with a question or an undo (4 to 6).
3. **The figures people come for are cut off.** At 1280 px the job costs list hides total cost, revenue and margin, and the salary check hides the money columns (7, 8).
4. **Lists stop short of the next step.** Payments due by age opens nothing, a person cannot reopen a claim they sent, and an approver's leave list is last on its page (9 to 12).
5. **Main actions sit in at least six places**, and "Show" is the loudest button on pages where nothing needs doing (13 to 16).

## 2. Screens and scores

Scores run from 1 to 10. "Weight" is the measured size and the limit in kB from `apps/web/js-budget.json`. In "Pictures", *repo* names the picture in all three projects (`desktop-light`, `desktop-dark`, `phone`), and *own* means taken for this audit in light, dark and at 400 px. "Weight" and "Pictures" aside, the columns follow the brief's points: layout, actions, menu, words with states and accessibility, and the critique. Unless a row says otherwise: the screen uses the kit's components and colour tokens; its empty state was seen or is in the code as one sentence with no action; its loading state is a general skeleton read in code, not seen; its error state is a red sentence above the list, read in code.

| # | Screen | Layout | Main action, and whether it is obvious | Menu | Words, states, accessibility | Weight | Pictures | Score | The one change that would raise it most |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `/finance/ageing` | Filter, grid, totals under the grid | None; "Show" is the primary button | Own entry; earned | Clear words; amounts on the left | 240.8 / 242 | repo `collections-ageing` (names hidden); own | 5 | Open the customer's unpaid orders from the row |
| 2 | `/finance/job-costs` (four views) | Five filters, wide grid, tiles | None; "Show" is primary | Own entry; earned | 25,168 px long on a phone; scrolls sideways on desktop | 242.5 / 243 | repo `job-costs-list`, `job-costs-by-engineer`; own | 4 | Put cost, revenue and margin beside the order |
| 3 | `/finance/job-costs/[orderId]` | Record page: 11 tiles, five sections | None; "Back" in the header | Inside Job costs; right | Headings in order; order number is not a link | 240.4 / 241 | repo `job-cost-sheet`; own | 6 | One summary line of budget, cost and margin |
| 4 | `/finance/expenses` | Buttons as tabs, grid | Open a claim, by the person's name | Own entry; earned | "Waiting for me" holds rows "Waiting for the manager" | 241.0 / 242 | repo `expense-claims-waiting`; own | 6 | Show how many wait, and approve from the row |
| 5 | `/finance/expenses/[id]` | Record page | Approve in the header, but after "Back" | Inside; right | Badge leaves its card on a phone | 236.0 / 237 | repo `expense-claim-waiting`; own | 6 | Show receipts beside the lines |
| 6 | `/finance/expenses/reimbursements` | Filter, list, grid | "Pay this month", under the list and as loud as "Show month" | Inside Expense claims; right | Asks before paying, good | 236.4 / 237 | repo `expense-payments`; own | 6 | Open on the month that is due |
| 7 | `/finance/reconciliation` | Two stacked grids | "Link", inside a cell | Own entry; belongs with Tally checks | Title is an accountant's word; no loading file | 240.3 / 241 | repo: two dialogs only; own | 5 | Ask before "Unlink"; give "Link" its own column |
| 8 | `/tally-checks` | One grid, details under it | "Confirm", primary, before the records are read | Own entry; belongs with Reconciliation | "connector", "Taken"; skeleton in code; error seen | 234.6 / 236 | repo `tally-checks-empty`; own, with one waiting | 4 | Confirm only from the opened list of records |
| 9 | `/finance/stock-valuation` | Month, form and list stacked | "Record check", under the form | Own entry; monthly, belongs with Tally work | Large difference has no warning | 245.6 / 247 | repo `stock-valuation-month`, `-record`; own | 5 | List first, form behind "Record a month" |
| 10 | `/expenses`, list | Section heading, grid | "New claim", clear | Own entry; daily for field staff, a guess | Two empty boxes when not on the staff list | 246.0 / 247 | none of the list; own | 5 | Let a person open any claim of theirs |
| 11 | `/expenses`, new claim | Form in place of the list | "Send for approval", clear | Inside; right | First problem only, focus stays on the button; no loading file | as above | repo `expenses-new-claim`; own | 6 | Its own address, and a warning before losing work |
| 12 | `/hr/people` | Search, grid | "Add a person", right of the filter | Own entry; earned for HR | Failed search keeps the old list; error seen | 241.0 / 242 | repo `hr-people`; own | 7 | Flag people with no shift or manager |
| 13 | `/hr/people/[id]` | Record page | Three equal buttons in the body | Inside; right | No way back but the menu | 246.0 / 247 | none; own | 5 | Link their attendance, claims and incentives |
| 14 | `/hr/leave` | Form, own leave, approvals | "Ask for leave", clear for staff only | Own entry; earned | Balance is under the form | 246.0 / 247 | repo `leave-approve-dialog`; own | 5 | Approvals first for people who approve |
| 15 | `/hr/attendance` | Filter, chips, grid, corrections | "Ask to correct" on every row | Own entry; earned | 8,210 px long on a phone | 245.8 / 247 | repo `attendance-ask-dialog`; own | 4 | Today first, with a short phone form |
| 16 | `/hr/attendance/team` | Four stacked grids | "Accept" on every row | Own entry; could join My attendance as a tab | Filter acts on grids far below it | 247.0 / 248 | repo `attendance-turn-down-dialog`; own | 5 | Split "to decide" from "days and month" |
| 17 | `/hr/shifts` | Check box, grid | "Add a shift", right of the filter | Own entry; a setting | Fine | 244.3 / 245 | repo `hr-shifts`; own, empty | 6 | One HR settings page with tabs |
| 18 | `/hr/holidays` | Year, grid | "Add a holiday", right | Own entry; a setting | Focus is lost after "Remove" | 244.9 / 246 | repo `holiday-add-dialog`; own | 6 | Ask before "Remove" |
| 19 | `/hr/leave-types` | Check box, grid | "Add a leave type", right | Own entry; a setting | Fine | 243.9 / 245 | repo `hr-leave-types`; own | 6 | One HR settings page with tabs |
| 20 | `/hr/offices` | Filter, button, grid | "Add an office", left, under "Show" | Own entry; a setting | Arrow outside its box; latitude typed | 244.4 / 245 | repo `attendance-office-dialog`; own, empty | 4 | Take the place from a map or the phone |
| 21 | `/hr/incentives` | Filter, grid or statement | "Confirm the month", secondary under a primary "Show" | Own entry; earned | "Slab", "Counted"; totals as a sentence | 248.4 / 249 | repo `incentive-statement-own`, `-hr`; own | 5 | Lead with earned, released and waiting |
| 22 | `/hr/incentive-rules` | Company, button, grid | "New rule", left | Own entry; a setting, listed with work | Select text cut in the dialog | 245.5 / 246 | repo `incentive-rule-publish`; own | 5 | Show the rule in force; keep old ones behind it |
| 23 | `/hr/salary-sheets` and `/hr/salary-sheets/[month]` | Grid of months; record page | "Make the sheet" beside "Check the month" | One entry; right | Months are links; the back link is a third form | 235.6 / 237 and 235.7 / 237 | repo `salary-sheet-months`, `-versions`, `-check-person`, `-make-dialog`; own | 5 | Fit the check on one screen, money first |

The two salary pages share row 23 and the two parts of `/expenses` have rows 10 and 11, so the table holds 23 rows for 23 page addresses. The average score is 5.3 of 10.

Weight: every screen passes its limit with 0.5 to 2 kB left. Job costs (0.5), Incentive rules (0.5) and Incentives (0.6) have the least room, so a new control there needs weight taken out first.

## 3. Findings

`P/` is `apps/web/src/components/`, `U/` is `packages/ui/src/`. Own pictures are in `pictures/`; "own, not kept" was taken for this audit and left out to stay within eight.

### Menu

| No. | Severity | Where | What a person would struggle with |
|---|---|---|---|
| 1 | High | [ageing with the menu](pictures/finance-hr-ageing-menu.png); measured at 1280 × 800 | A person cannot see where they are: the open screen's entry starts 1,178 px down for Accounts on Reconciliation, 1,348 px for the GM on Leave and 2,266 px for the Executive on Offices, and the menu does not scroll to it. |
| 2 | Medium | `apps/web/src/nav.ts:469` to `:783` | Finance and HR work is spread through one flat list with no Finance or HR heading. The Executive has 74 entries, 18 of them from this area; the GM 48 and 8; Accounts 38 and 11; the Sales Lead 28 and 8; HR 16 and 12. |
| 3 | Medium | `nav.ts:581`, `:697`, `:705`, `:713`, `:722` | Five HR settings that change a few times a year each hold an entry, and Incentive rules sits with daily work while the other four sit under Admin. |

### Doing the wrong thing by accident

| No. | Severity | Where | What a person would struggle with |
|---|---|---|---|
| 4 | High | [a check waiting](pictures/finance-hr-tally-check-waiting.png); `P/tally/tally-checks-screen.tsx:97` | "Confirm" is the brightest button and acts on one press, before the records are opened, although the page says to confirm only after checking Tally; it marks them all removed and undoes what they paid. |
| 5 | High | `P/finance/reconciliation-screen.tsx:212` | "Unlink" sits on every row and takes a payment back from an order on one press, with no question and no undo. |
| 6 | Medium | `P/hr/holidays-screen.tsx:100`, `P/hr/offices-screen.tsx:107` | "Remove" for a holiday and "Archive" for an office act on one press, and either changes how people's days count. |
| 53 | Medium | `P/hr/holidays-screen.tsx:243`; own, not kept | "Add a holiday" starts on "All companies", so HR can give a day off to all four companies by not looking. |

### Figures that cannot be read

| No. | Severity | Where | What a person would struggle with |
|---|---|---|---|
| 7 | High | repo `job-costs-list`; `P/finance/job-costs-screen.tsx:225` | The table is 1,555 px wide in a 990 px space, so total cost, revenue and margin are off the right edge with nothing to say so. |
| 8 | High | [salary check](pictures/finance-hr-salary-check.png); `P/hr/salary-sheet-month-screen.tsx:327` | The table is 1,567 px wide in 990 px, the name is squeezed to seven lines, and the incentives and claims HR must check before a sheet that never changes are out of sight. |
| 17 | Medium | `U/data-grid.tsx:125`; `P/finance/ageing-screen.tsx:91`, `P/finance/expense-claims-screen.tsx:76` | Rupee amounts line up on the left in ageing, claims, payments, reconciliation, incentives and salary, so a large and a small amount look alike; `numeric` sets the figures but not the side, against design system §6. |
| 18 | Medium | own, not kept (People, Reconciliation, a claim) | Dates break over two lines ("20-11-" above "2026") because a date cell may wrap. |
| 19 | Medium | `P/expenses/my-expenses-screen.tsx:138` | A claim started before 05:30 in India shows the day before, since the date is cut from the stored UTC time; that date is the claim's only name. |
| 20 | Medium | repo `expense-claim-waiting` (phone); own, not kept | The "over the limit" badge does not wrap and runs out of its card at 400 px. On desktop the live page fits; only the repo picture shows it over "Open receipt". |
| 21 | Low | own, not kept (stock check) | Shakti Prime's ₹0.00 against Tally's ₹5,00,000.00 is shown in plain text with no sign that it needs attention. |
| 22 | Low | repo `job-costs-list`, `incentive-statement-own` | Rows of two or more lines touch the lines above and below, so rows run together. |

### Lists that stop short

| No. | Severity | Where | What a person would struggle with |
|---|---|---|---|
| 9 | High | [ageing](pictures/finance-hr-ageing-menu.png); `P/finance/ageing-screen.tsx:84` | A person chasing money sees who owes but cannot open the customer, the orders behind the sum or a reminder, nor sort by the oldest or search a name. |
| 10 | High | [claims sent](pictures/finance-hr-my-expenses-sent.png); `P/expenses/my-expenses-screen.tsx:172` | Once a claim is sent its owner cannot open it, so they cannot check a spend or receipt, and a claim turned down has to be typed again. |
| 11 | Medium | [leave for a Sales Lead](pictures/finance-hr-leave-approver.png); `P/hr/leave-screen.tsx:238` | People who approve leave pass an empty form and their own leave to reach what waits for them. |
| 12 | Medium | [a person](pictures/finance-hr-person.png); `P/hr/person-screen.tsx:177` | HR cannot get from a person to their attendance, claims or incentives, nor back to the list except by the menu. |
| 23 | Medium | `P/hr/leave-screen.tsx:373`; repo `leave-approve-dialog` | Nobody sees how many working days a request takes before sending it, and an approver does not see who else is away. |
| 24 | Medium | `P/hr/team-attendance-screen.tsx:295`; own, not kept | One filter at the top changes only the third and fourth of four grids, so pressing "Show" seems to do nothing. |
| 25 | Medium | `P/finance/expense-claims-screen.tsx:128`; own, not kept | An approver sees no count of waiting claims and must open each small claim to approve it. |
| 26 | Medium | `P/finance/stock-valuation-screen.tsx:272`; own, not kept | After opening a month, the form to record another month sits between its figures and the list of months. |
| 27 | Low | `P/finance/job-cost-sheet.tsx:101`; repo `job-cost-sheet` | The order number is the title and the subtitle but does not open the order, and the budget appears twice. |
| 28 | Low | `P/finance/ageing-screen.tsx:152` and the other grids | No grid here can be sorted, and only People can be searched. |

### Actions and filters

| No. | Severity | Where | What a person would struggle with |
|---|---|---|---|
| 13 | Medium | repo `hr-people`, `incentive-rule-publish`; [offices](pictures/finance-hr-offices-arrow.png) | The main action moves: right of the filter (People, Shifts, Holidays, Leave types), left under it (Offices, Incentive rules), beside a section heading (My expenses), under a list (Monthly payments), under a form (Leave, Stock check) or in the header (a claim). |
| 14 | Medium | `P/finance/ageing-screen.tsx:131`, `P/finance/job-costs-screen.tsx:158`, `P/hr/incentives-screen.tsx:131` | "Show" takes the primary colour, so on Incentives it outshines "Confirm the month", the step that releases money. |
| 15 | Medium | the three above; `P/hr/my-attendance-screen.tsx:187`; `P/finance/reconciliation-screen.tsx:253`; `P/hr/people-screen.tsx:159` | Filters work four ways: a primary "Show", a plain "Show", at once on change, or while typing. |
| 16 | Medium | [offices](pictures/finance-hr-offices-arrow.png) | Most screens add a Company list although the top bar already has one, so a page can show Shakti Supreme under "All companies". |
| 29 | Medium | `P/finance/expense-claim-screen.tsx:142`, `P/hr/salary-sheet-month-screen.tsx`, `P/finance/expense-reimbursements-screen.tsx:161` | The way back is a header button placed before Approve, a button beside "Show month", a text link or absent. |
| 30 | Low | `P/finance/expense-claims-screen.tsx:128` | The chosen view looks like the main button and the tabs take three lines on a phone. |
| 31 | Low | People, Reconciliation; Claims, Job costs; Incentives, Salary sheets | More rows come by "Load more", by "Next page" buttons or by text links; design system §6 names "Load more". |

### Forms, words and phones

| No. | Severity | Where | What a person would struggle with |
|---|---|---|---|
| 32 | Medium | [offices](pictures/finance-hr-offices-arrow.png); `P/hr/offices-screen.tsx:154`, `U/input.tsx:40` | The Company list's arrow floats at the far right, outside its box, on desktop and phone, so the list looks broken. |
| 33 | High | repo `attendance-office-dialog`; `P/hr/offices-screen.tsx:306` | HR must type an office's latitude and longitude, which most people cannot do, and a wrong digit sends every check-in to review. |
| 34 | Medium | [my attendance on a phone](pictures/finance-hr-my-attendance-phone.png); `U/data-grid.tsx:471` | At 400 px the page is 8,210 px long: each absent day prints four empty labels and a button, the month runs from the 1st, and days still to come are listed as "Not due", so today is 22 cards down. |
| 35 | Medium | repo `salary-sheet-months`, `job-costs-list` (phone); own, not kept | Phone cards print labels with no value elsewhere too (Progress, Made by, File, Slabs), and 50 job costs take 25,168 px. |
| 36 | Medium | `P/expenses/my-expenses-screen.tsx:568` | "Back to your claims" drops unsaved spends without a word, and the browser's Back leaves the screen, since the form has no address. |
| 37 | Medium | `U/date-input.tsx`; `P/hr/leave-screen.tsx`; own, not kept | Every date is typed as DD-MM-YYYY with no calendar, against design system §6; planning leave needs the weekday. |
| 38 | Medium | `apps/web/messages/en.json`, `finance.expenses.states` and `expenses.states` | An approver "rejects" a claim its owner sees as "Turned down", and "Paid" is "Paid back", so the two describe one claim differently. |
| 39 | Medium | Reconciliation, Tally checks, Incentives | "Reconciliation", "connector", "Slab", "Counted" and "Taken" are not words non-technical staff use. |
| 40 | Medium | own, not kept; `P/finance/expense-claims-screen.tsx` | Under "Waiting for me" every row says "Waiting for the manager", so Accounts cannot tell whose turn it is. |
| 41 | Medium | own, not kept; `P/hr/people-screen.tsx` | When a search fails, the message appears but the full list stays under it, as if everyone matched, with no "Try again". |
| 42 | Medium | repo `incentive-rule-publish` | "How slabs pay" and "Released" cut their chosen words, so HR publishes a pay rule without reading it whole. |
| 43 | Medium | own, not kept (Add a person) | "Office" is typed freely although Offices keeps a list, so one office can gain several spellings. |
| 44 | Medium | `P/hr/holidays-screen.tsx:107`, `P/expenses/my-expenses-screen.tsx:200` | After "Remove" on Holidays, and after "New claim" on My expenses, keyboard focus falls to the top of the page, so a keyboard or screen reader user starts again (WCAG 2.4.3). |
| 45 | Low | `P/expenses/my-expenses-screen.tsx`; `P/hr/leave-screen.tsx` | Sending an incomplete form marks only the first problem and leaves focus on the button. |
| 46 | Low | `P/finance/reconciliation-screen.tsx:253`, `P/finance/stock-valuation-screen.tsx:153`, `P/hr/incentive-rules-screen.tsx:158` | Choosing a company with the arrow keys can change the page at once (WCAG 3.2.2). |
| 47 | Low | `U/data-grid.tsx:128`; People, Shifts, Leave types | The check box is 16 px, and names in phone cards are 19 px high; their spacing passes WCAG 2.5.8, not the house's 44 px. |
| 48 | Low | all grids | Empty states say what is missing and give no button, although the kit's `EmptyState` takes one. |
| 49 | Low | own, not kept (My expenses for a field engineer) | Someone not on the staff list gets two boxes, the second saying they have made no claim yet. |
| 50 | Low | `P/hr/leave-screen.tsx:192`, `P/finance/reconciliation-screen.tsx:267` | Section headings come in two sizes, `text-lg` in HR and expenses and `text-h2` in the rest of finance, so sister pages look unlike. |
| 51 | Low | `apps/web/src/app/(bos)/finance/reconciliation`, `/tally-checks`, `/expenses` | These three have no loading file, so a slow connection shows no sign that the press worked. |
| 52 | Low | own, not kept (My attendance, Correct a day) | The time boxes ask for morning or afternoon while the helper says HH:MM; the house uses the 24-hour clock. |

For the `shell` area: on a phone the search icon touches the company name, and covers its arrow for people with the Agent Inbox icon.

What is good and worth keeping: no page scrolls sideways at 400 px; dialogs take focus and stack their buttons on a phone; row buttons carry full names for screen readers; making a salary sheet, paying a month and confirming incentives ask first; dark mode has no broken screen. Nothing in the area is dragged.

## 4. Actions

"Header" is the page's title row. Roles come from `packages/db/seeds/role-permissions.ts`. "All staff" is each role that may ask for leave.

| Screen | Action | Where it sits today | Look | Roles |
|---|---|---|---|---|
| Payments due by age | Show | Under the filter | Primary | Executive, GM, Sales Lead, Lead Converter, Accounts |
| | Download file | Beside Show | Secondary | Those of them who may export reports |
| Job costs | Show; open a job; Next page | Under the filter; row; under the grid | Primary; link; secondary | Executive, Accounts |
| Job cost sheet | Back to job costs; open a project | Header; last section | Secondary; link | Executive, Accounts |
| Expense claims | Choose a view; open a claim | Tabs; row | Primary when chosen; link | Executive, GM, Sales Lead, Project Manager, Accounts |
| | Monthly payments | Above the tabs, left | Secondary | Executive, Accounts |
| Expense claim | Back to claims | Header, first | Secondary | As Expense claims |
| | Approve | Header, second | Primary, one press | The approver whose turn it is |
| | Reject | Header, last | Secondary, asks why | As Approve |
| | Open receipt | Row | Ghost | As Expense claims |
| Monthly expense payments | Show month; Back to claims | Under the filter | Primary; secondary | Executive, Accounts |
| | Pay this month | Under the list of claims | Primary, asks first | Executive, Accounts |
| | Download file | Row of a month paid | Ghost | Executive, Accounts |
| Reconciliation | Link | Inside the "Could belong to" cell | Secondary, one press | Executive, Accounts |
| | Find the order; Unlink | Row end | Ghost, opens a search; secondary, one press | Executive, Accounts |
| Tally checks | See records; Confirm | Row | Secondary; primary, one press | Executive, Accounts |
| Month-end stock check | Record check | Under the form | Primary | Executive, Accounts |
| | Correct figures | Under the month's figures | Secondary, opens a form | Executive, Accounts |
| My expenses | New claim | Right of "Your claims" | Primary | All staff on the staff list |
| | Open | Row, drafts only | Ghost | The claim's owner |
| | Add a spend; Remove | Under the spends; in the spend | Secondary; ghost | The owner |
| | Send for approval; Save for later; Back to your claims | Foot of the form | Primary; secondary; ghost | The owner |
| People | Add a person | Right of the search | Primary | Executive, HR |
| | Open a person | Row | Link | Executive, GM, Sales Lead, HR |
| A person | Change details; Change leave balance; Mark as left | Under the title, left | Secondary; secondary; ghost, asks first | Executive, HR |
| Leave | Ask for leave | Under the form | Primary | All staff on the staff list |
| | Take back | Row of own leave | Ghost, one press | The person |
| | Approve; Turn down | Row, last section | Both open a dialog | Executive, GM, Sales Lead, HR |
| My attendance | Show; Ask to correct; Take back | Under the filter; row; row of corrections | Secondary; secondary, opens a form; ghost | All staff |
| Team attendance | Show | Under the filter | Secondary | Executive, GM, Sales Lead, Project Manager, HR |
| | Accept all shown | Above the first grid | Secondary, one press | Those who may decide the rows |
| | Accept; Reject | Row | Primary, one press; secondary, asks why | As above |
| | See photo | Row | Ghost | Executive, HR |
| | Approve or turn down a correction | Row, second grid | Primary; secondary | As Accept |
| Shifts; Leave types | Add; Change | Right of the check box; row | Primary; secondary | Executive, HR |
| Holidays | Add a holiday; Rename; Remove | Right of the year; row; row | Primary; secondary; ghost, one press | Executive, HR |
| Offices | Show; Add an office | Under the filter; under Show, left | Secondary; primary | Executive, HR |
| | Change; Archive or bring back | Row | Ghost; ghost, one press | Executive, HR |
| Incentives | Download file | Header | Secondary | Executive, HR |
| | Show | Under the filter | Primary | All who see Incentives |
| | Confirm the month | In a line of text under the filter | Secondary, asks first | Executive, HR |
| | Cancel an amount | Row of a statement | Secondary, asks why | Executive, HR |
| Incentive rules | New rule; Stop | Under the filter, left; row | Primary; secondary, asks first | Executive, HR |
| Salary sheets | Show; Make the sheet | Under the filter; row | Primary; ghost, asks first | Executive, Accounts, HR |
| A month's sheet | All months | Under the title | Text link | Executive, Accounts, HR |
| | Check the month; Make the sheet | Second section | Secondary; primary, asks first | Executive, Accounts, HR |
| | Download; make the file again | Row of a version | Ghost; secondary | Executive, Accounts, HR |

## 5. What each role comes here to do

Most frequent first. The tasks come from the role's permissions and [the PRD](../../02-prd.md) (FIN-02 to FIN-07, HR-01 to HR-04). No use is measured, so **every order and frequency below is a guess**.

| Role | Comes to | Evidence |
|---|---|---|
| Tele-Caller, Lead Converter, Store Manager, Inventory Manager, Field Engineer and other staff | 1. see or correct attendance; 2. claim an expense (first for field staff); 3. ask for leave; 4. see incentives | `hr.attendance.record`, `finance.expense.submit`, `hr.leave.request`, `hr.incentive.read` at own scope; HR-01, FIN-07, HR-02, HR-03. The Lead Converter also has ageing for own customers (FIN-04) |
| Sales Lead | 1. who came in, check-ins and corrections; 2. the team's leave; 3. the team's claims; 4. payments due | `hr.attendance.read`, `hr.leave.approve`, `finance.expense.approve`, `finance.read` at team scope |
| Project Manager | 1. engineers' check-ins; 2. their claims | `hr.attendance.read`, `finance.expense.approve` at company scope. The role reviews attendance and claims but may not approve leave, and has no People entry: worth asking the owner |
| Accounts | 1. link Tally records; 2. approve claims; 3. payments due; 4. Tally checks, when one waits; 5. pay the month's claims; 6. month-end stock check; 7. salary sheet; 8. job costs | `finance.recon.write`, `finance.expense.verify`, `finance.payment.write`, `finance.cost.read`, `hr.export`; FIN-02 to FIN-07, HR-04. The month-end tasks are monthly by their requirement |
| HR | 1. attendance to decide; 2. leave; 3. people joining, changing or leaving; 4. confirm incentives and make the salary sheet, monthly; 5. holidays, shifts, leave types, offices and rules, rarely | `hr.employee.write`, `hr.attendance.manage`, `hr.incentive.manage`, `hr.export`; HR-01 to HR-04 |
| GM | 1. claims and leave waiting; 2. payments due; 3. who came in | `finance.expense.approve`, `hr.leave.approve`, `finance.read`, `hr.attendance.read` at company scope |
| Executive | 1. payments due and job margins; 2. what waits for a decision; 3. anything else, seldom | Holds every permission of the area; FIN-04, FIN-05 |

Approvals (leave, claims, check-ins, corrections) are the shared job of five roles and sit on three screens, with no count on any of them.

## 6. What was not seen, and how it was looked at

**Opened from the repository, each in `desktop-light`, `desktop-dark` and `phone` (84 pictures):** `collections-ageing`, `expense-claims-waiting`, `expense-claim-waiting`, `expense-payments`, `expenses-new-claim`, `hr-people`, `hr-shifts`, `hr-leave-types`, `holiday-add-dialog`, `leave-approve-dialog`, `job-costs-list`, `job-costs-by-engineer`, `job-cost-sheet`, `incentive-statement-own`, `incentive-statement-hr`, `incentive-rule-publish`, `attendance-ask-dialog`, `attendance-office-dialog`, `attendance-turn-down-dialog`, `reconciliation-find-order`, `reconciliation-waiting-receipt`, `salary-sheet-check-person`, `salary-sheet-make-dialog`, `salary-sheet-months`, `salary-sheet-versions`, `stock-valuation-month`, `stock-valuation-record`, `tally-checks-empty`. In `reconciliation-find-order` the masks of the page behind are drawn over the dialog, so it proves little.

**Taken for this audit:** 51 views on the seeded local database and the production build, each in light, dark and at 400 px, as Accounts, Executive, GM, HR, Sales Lead, Lead Converter, Tele-Caller and Field Engineer.

**Not seen:**
- Loading states: read in code only; the local server answers too fast.
- Error states, but for a failed search on People, a refused Tally "Confirm" and the "could not find this screen" page. The rest were read in code.
- Tally checks with a real check: no seed makes one, so one row was written by hand in the local database. "Confirm" was refused as no longer waiting, so its success message was not seen; what it does was read in `packages/domain/src/commands/tally/ingest.ts:608`.
- A list of offices or shifts with rows, live: the seed has none, so they were seen in the repository's pictures or read in code.
- A claim turned down, a statement with an amount cancelled, and a person marked as left: read in code.
- The Project Manager, Store Manager and Inventory Manager signed in: their entries and actions come from the permissions.
- A screen reader and a real phone: names, headings and focus were read from the page, and the phone is a 400 px browser window.
- The published web interface guidelines: a session may not reach that site, so accessibility was judged against WCAG 2.2 AA and the design system.
