# My work and people (vs-people)

| | |
|---|---|
| Branch | `feat/vs-people` on GitHub, from `main` after `feat/vs-money` has merged |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): new reads inside one company, no new write |
| Usage | the brief drafted by seat 10 (lane 546) as part 2 of [vs-money](vs-money.md), Opus 5.6; moved here by seat 17 (lane 706) |
| State | points 12 to 17 complete, seat 19's A to D mended and `main` taken in up to #490 (seat 3, lane 988); 18 Staff, 19 Incentives and 20 Salary sheets not started |
| Next step | the lead: the run on GitHub, the Linux pictures, the merge; then whether points 18 to 20 are a lane of this slice or a slice of their own |

## Brief
This is part 2 of the brief of [vs-money](vs-money.md), moved here word for word; the points and the reads keep their numbers. What both parts share stays in that file and binds this slice too: the approval and what to read first, points 1, 2, 21 and 22, the rules of the reads, what the drawing shows that the product cannot do, the journeys and their weight, what not to touch, the files two slices want, the review checklist and how the slice runs. Its reports are `report: vs-people <stage>`, in this file. The marks **(lead to confirm)** are answered by [visual-borders §2](visual-borders.md#2-the-marked-choices), the rows `money`, which hold where this brief says otherwise.

### The split and the addresses
   - **Part 2, `vs-people`:** My work, Attendance, Leave to decide, Staff, Incentives, Salary sheets (points 12 to 20). It starts after part 1 merges, because My work shows a claim with part 1's receipt viewer. If it is still too long, cut before Staff: points 12 to 16, then 17 to 20.
   - Part 2 adds `/my-work` with `attendance`, `leave`, `leave/new`, `claims`, `claims/new`, `claims/[id]` and `incentives`; `/hr/attendance/team/[kind]/[id]`, `/hr/leave/[id]`, `/hr/people/new` and `/hr/people/[id]/edit`.
   - `/expenses` and `/hr/attendance` lead on to My work. `/hr/leave` stays Leave to decide and leads a person who decides none to `/my-work/leave`; `/hr/incentives` stays the company's and leads a person who reads only their own to `/my-work/incentives`.

### Part 2: people and My work
12. **My work** (`/my-work`; 34, 36, 49). A person's own, in one place, for all eleven roles. Tabs: Overview, Attendance, Leave, Claims, Incentives. Header: New claim as the main action, Ask for leave beside it.
    - Overview: came in today; things for you to do, one button a row (a day with no check-out, a claim turned down, a claim not sent); leave left; the month so far; money on its way to you. Each part loads alone, so one that fails leaves the others.
    - Incentives shows only to a person with a line in the incentive ledger (lead to confirm); the drawing's choice by role is its own guess.
    - Not on the staff list: one sentence that says so and whom to ask, on Overview, Attendance and Leave; Claims works as it does today.
    - More does not repeat Your details, Light or dark and Sign out: those are in the person's menu of vs-shell (lead to confirm).
13. **My attendance** (34, 52). One month as a calendar, the days to look at first, each with Correct the day, which asks for the times in 24 hours and the reason. Days to come are not listed as missing. On a phone it opens on today. The kit has no month calendar: it is one component in `components/hr/month-calendar.tsx`, from tokens, a table for a screen reader, used by point 14 too (lead to confirm: here, or in the kit).
14. **My leave and Ask for leave** (23, 37). Balances, then what was asked for; Take back asks first. **Ask for leave is a page** with the kind, the days picked on the calendar or typed, the note, and, before it is sent, the working days it takes and what is then left **(NEW, query 11)**. More than is left is said, not refused, as today. It builds on fu-hr-leave's `leave-request-form.tsx`, whose other use, HR asking for a person, keeps working.
15. **My claims** (10, 36, 45, 48). Who has each claim now, in words; New claim has its own address; each spend says what it still lacks, all at once; the total stands by Send for approval. A claim turned down gives the reason, with Copy into a new claim. fu-money-confirm builds the open claim, the copy with its receipts and the question before leaving; this slice gives them their pages and part 1's viewer.
16. **Attendance** (`/hr/attendance/team`; 24, 28, 31, 35). Tabs: To decide, Today, This month.
    - **To decide** is one queue, oldest first, of check-ins to look at and days to correct, with the reason in words. The button is Accept or Approve, which asks. Only who may decide sees it, never on their own row.
    - **One decision has its page (NEW):** how far from the place it was, drawn as a distance beside the allowed one; a check-in with no place says so (fu-field-jobs); the photo for HR and the Executive alone, opened by the action and the audit it has today; for a correction, the day before and after.
    - **Today:** came in, late, not yet, out of how many; then the people. **This month:** the totals a person. Each tab has its own day or month.
    - "Accept all" for a page of check-ins goes, as drawn: each decision is its own. That takes a function away (lead to confirm).
    - A Project Manager keeps Attendance and has no Leave, as now; the audit asks the owner about it.
17. **Leave to decide** (`/hr/leave`; 11, 23). First what waits: the person, the days with their weekday, working days, what is left after. The button is Approve, which asks; Turn down on the request's page, with its reason. **NEW: who else is away** on those days, as a sentence on the row and a two-week strip above the list.
    - A Sales Lead sees only the people they manage, by the rows' own rules. The strip says "of the people you see", never a claim about the whole company. It shows that a person is away, never the kind of leave or the note.
18. **Staff** (`/hr/people`, `[id]`; 12, 28, 43). Tabs: Something missing, Working here, Left; search at once.
    - Something missing (HR and the Executive): no shift, no manager, no leave given, each with the button that settles it.
    - A row: the name, office and manager; **NEW:** in today, late, away or not yet, for a person who reads attendance.
    - One person: the way back; what is missing; the month at work, leave left and incentives earned **(NEW)**, each only for who may read it and each a link to its own page; leave asked for; the details. Header: Change details. More: Change the leave left, Open the sign-in, Has left, which asks for the last day.
    - Adding and changing are pages, with manager and shift asked. **The office is chosen from the offices kept** and an older spelling stays until someone changes it (lead to confirm); the column stays text (`packages/db/src/schema/hr.ts`).
19. **Incentives** (`/hr/incentives`; 14, 15, 39). For HR and the Executive. The month and company are the filter row. The band says the month waits to be confirmed; Confirm the month is the main action in the header and asks, saying what is released. Figures: earned, with the month before beside it; released; waiting. Tabs: Staff, Referral partners. Incentive rules is under More.
    - A row says what it waits for: the month's confirmation, or how many orders still to be paid. One statement: how it was worked out, in a sentence, with the goal as a bar; what waits, with the order; a commission a credit note settled stands first, with Cancel this commission under More, which asks for the reason.
    - What a customer still owes on an order is shown only to who reads the order and its payments; HR reads neither, and sees the order's number and "waits for the customer's payment".
20. **Salary sheets** (`/hr/salary-sheets`; 8, 13, 28). The month due for the company, and its state; then the earlier months. Check the month opens on **To look at first**, by name where a person is meant, with the button that settles each: days not decided, no shift, corrections waiting, a payee not on the staff list. The table fits: person, incentives, claims paid, present, not in, beyond the shift; the rest under the person. Make the sheet is the main action and asks. Versions and their files stay.

### The reads that are missing
| # | Read | For | What it costs, as far as known |
|---|---|---|---|
| 11 | Working days of a request, and what is left after | 14, 17 | `countLeaveDays` (`packages/domain/src/hr/leave-days.ts`), the shift and the holidays, as `leave.ts` does. **Small** |
| 12 | Who is away between two days | 17 | By `leave_requests_employee_idx` over the people the caller reads; there is no index on days. **Medium** |
| 13 | One queue of check-ins and corrections with counts; one of them alone, with its place's allowed distance | 16 | Two lists with their own places (`packages/domain/src/queries/hr/attendance.ts:399`, `:481`) merged by day with one cursor; `attendance_events_review_queue_idx`, `regularisations_waiting_idx`. **Medium** |
| 14 | Today's totals for everyone the caller reads, not the page; today's state on the staff list | 16, 18 | `readTeamAttendanceDay` (`:289`) works out 50 people. The whole company in one statement and the pure classifier. **Medium** |
| 15 | Staff with something missing, by what; those who left | 18 | `employees_entity_name_idx`, and leave given per person. **Small** |
| 16 | Incentives: the month's totals and the month before's; people and partners apart, by name; what each waits for; whether a person has any line | 12, 19 | `incentive_accruals_month_idx`, `incentive_accruals_user_idx`. Today's page is in the order of the payees' ids (`packages/domain/src/queries/hr/incentives.ts:173`). **Medium** |
| 17 | The names behind the salary check's four warnings | 20 | `checkSalarySheetMonth` (`packages/domain/src/queries/hr/salary-sheets.ts:444`) knows them and gives counts. It took 817 ms for 2,000 people in HR4's record, so add no second pass. **Small in the same read** |

My work's Overview needs no read of its own: it uses the person's month, leave, claims and statement that exist, each in its own part.

### What the drawing shows that the product cannot do, or must not
| Drawn | Instead |
|---|---|
| The kind of leave beside who is away | Only that they are away |
| A leave approved and then cancelled | Shown as fu-leave-cancel built it: ended early with its reason, or Cancelled |
| Customers' names and what they owe, for HR on Incentives | The order's number |
| All four companies' salary sheets on one page | One company (point 21) |

### Journeys, early check and files
- **Part 2:** a new `my-work` (what waits, ask for leave with the days counted, copy a claim turned down), and `attendance`, `hr`, `expenses`, `incentives`, `salary-sheet` on their new pages. Each old address that leads on has a case.

**Early check, part 2:** reads 11 to 17, with: who is away never names a person outside the caller's own reading, and never the kind of leave; the days counted before sending equal what the command then stores; the joined queue misses and repeats none over its pages; a person's figures are absent, not nil, for a reader without the right.

**Files owned, part 2:** `app/(bos)/my-work`, `app/(bos)/expenses`, `app/(bos)/hr/{people,leave,attendance,incentives,salary-sheets}`, `hr/companies.ts` and `hr/layout.tsx`; the rest of `components/expenses`; in `components/hr`: `people-screen`, `person-screen`, `employee-form`, `leave-screen`, `leave-request-form`, `my-attendance-screen`, `team-attendance-screen`, `attendance-text`, `incentives-screen`, `salary-sheet*`; `screens/{attendance,incentives,salary-sheets}.ts`; what stands behind them; the `/my-work` line of `session-gate.ts`; its journeys.

## Report

### Early check, 24-12-2026, seat 20 (lane 815), a cloud VM shared with lane 807

Reads 11 to 17 are built with their tests and their plans at volume. **No screen, no journey, no migration, no index, no new permission and no wider policy.** Two screens that stand today answer more (`getLeaveScreen`, `checkSalarySheetMonth`) and draw the same as before.

#### The reads
Times are the middle of five runs in milliseconds, on 3,058 people, 2.46 million check-ins, 32,560 leave requests and 273,985 incentive lines ([hot-reads](../../04-architecture-appendix/hot-reads.md#the-people-reads-vs-people); every statement in [results/people-reads-2026-12-24.txt](../../04-architecture-appendix/results/people-reads-2026-12-24.txt)).

| # | Read and file (`packages/domain/src/queries/hr`) | Returns | Who reads it | ms |
|---|---|---|---|---|
| 11 | `readLeavePreview`, `leave-reads.ts`; `getLeaveScreen`, `hr.ts` | working days, days left now and after, days already waiting; on each waiting request what is left after it and who else is away | one's own; for others HR Admin and the Executive | person 12.3, HR 5.6; waiting requests HR 31.9, team lead 25.8 |
| 12 | `readLeaveAway`, `leave-reads.ts` | who is away between two days of one company (62 at most), how many on each day, and whether that is the whole company | `hr.leave.approve`: the Executive, HR and the GM the whole company, a team lead the people they manage and themselves | HR 7.8, team lead 9.8 |
| 13 | `listAttendanceToDecide`, `readAttendanceDecision`, `attendance-to-decide.ts` | one queue of check-ins and corrections, oldest first, with counts; one of them with the place's allowed distance and the days before and after | who may decide, never their own row nor a correction they asked for; the photo for HR and the Executive alone | HR 96.8, second page 97.2, GM 30.8, team lead 19.2; one 6.5, one correction 19.4 |
| 14 | `readAttendanceDayCounts`, `attendance.ts` | everybody the caller reads: in, late, not yet, away, off; `presence` on each row of the day | `hr.attendance.read` at team or above | HR 39.3, team lead 9.1 |
| 15 | `listStaff`, `readPersonFigures`, `staff.ts` | something missing, working here, left, with counts; where each is today; one person's month, incentives and what is missing | the staff each role reads; what is missing for HR and the Executive; each figure is absent without its right | HR 29.8, 27.9, a name 15.5; team lead 18.8; figures HR 14.6, the person 11.3 |
| 16 | `readIncentiveMonthSummary`, `listIncentivePayees`, `readOwnIncentiveLines`, `incentives.ts` | the month and the one before; people and partners by name; what each waits for, with the order's number and never its customer or what is owed; whether a person has a line | HR and the Executive; the last, everybody for themselves | 18.9, 24.0, 0.9 |
| 17 | `checkSalarySheetMonth`, `salary-sheets.ts` | the names behind the warnings, 50 at most of each | `hr.export`: the Executive, Accounts, HR | 182.6, the same six statements as before |

The contracts are in `packages/contracts/src/hr/people-reads.ts`, `screens.ts`, `attendance-review.ts` and `salary-sheets.ts`. One function gives one figure: `hr/leave-asking.ts` holds what `hr.leave.request` and the preview both check, `workingDaysOf()` counts for both and for cancelling, `attendancePresence()` and `checkInReviewCause()` name a state once, and `hr/attendance-people.ts` holds the roster helpers that stood inside `attendance.ts`.

#### The tests
All on the real Postgres as `app_user` or `app_reader` with the request's settings.

- `queries/leave-reads` 15, `queries/attendance-to-decide` 18, `queries/staff` 10, `queries/incentive-payees` 8; one case each in `commands/salary-sheets` and `commands/incentives`; the lists of `reader-parity` and `phase5-isolation`; unit cases for the two functions above.
- `security/people-reads-roles` 22: every read as each of the eleven roles, in their own company, another and both at once, on both pools.
- The four rules of the early check each have a case. I broke the code on purpose 22 times and a test failed each time; this was before `fu-leave-cancel` was taken in and was not repeated after it.
- Two files now remove their own rows before and after a run: their days are fixed, and a database used several times made them count earlier runs' leave.

#### The merges
- `origin/feat/vs-money` at `821b74f17` (its early check): one conflict, the button keys of `copy-lint.config.json`, both kept. `origin/main` at `4ca005c5c`: none.
- `origin/fix/fu-leave-cancel` at `354b3aa3e` (`report: fu-leave-cancel fixes`): five conflicts, in `phase5.md`, `screens.ts`, `testing/phase5.ts`, `commands/hr/leave.ts` and `queries/hr/hr.ts`. Both sides are kept: every line it added stands but the field list and the imports joined by hand. Of the two `workingDaysOf()` only its own is left. A new case follows leave cut short and then cancelled whole through reads 11 and 12. Its rule of who sees which leave dates is untouched.
- Since then it has two commits about a review under way (its run file alone), not taken in.

#### The checks
| Check | Result |
|---|---|
| Security suite, whole, after the last merge | passed: `db` 3,911 in 120 files, `domain` 3,477 in 210, `web` 863 and 3 skipped in 77 |
| Unit tests, every package | passed: `domain` 4,451, `web` 2,808 and 1 skipped, `contracts` 382, `db` 240 and the others |
| Typecheck, whole | passed; the first run failed on `leave-screen.test.tsx`, whose request lacked the two new fields, now added |
| Lint, whole; format; copy lint | passed |
| `pnpm db:generate`, `pnpm db:docs` | no change |
| Document links | one broken link, in `fu-label-files.md`, not of this slice |

**Not run:** the build, the page-weight check, any journey or screenshot (no screen here), the secret scan (it needs Docker), and the suite on a fresh database: it ran on this lane's own, used before.

#### What waits
- **For `fu-leave-cancel`:** whatever its review changes, taken in again before the screens.
- **For `vs-money`:** its screens are being built. A trial merge of its newest head clashes in `en.json` and `copy-lint.config.json`.
- **For the screens:** all of points 12 to 20; `/hr/leave/[id]` needs one request read alone, which is not in the table of reads. The brief's line "A leave approved and then cancelled: no such step" is no longer true.

#### Decisions taken
- Somebody who came in on a day off counts as in, on the day's numbers and on the staff list.
- Who is away is refused over 62 days, and names at most 50 people, with the full number beside them.
- "Waits for" counts an order that a credit note settled apart from those still to be paid.
- A running month shows only partners' commissions, and the answer says whether the month is closed.

#### Questions for the lead
1. The person at the top rightly has no manager, and always stands under "Something missing". Leave it, or let HR say "nobody"?
2. Accounts reads the salary check, so the names now show it who has a correction waiting. It knew only how many. Is that right?
3. The queue as HR grows with the years, about 40 ms for each 12,000 check-ins ever marked for a look. It is well inside the limit now. Leave it, or plan a change to how a decision is kept?

### 24-12-2026, the lead's answers to the early check

Approved: the reads and their four decisions stand. 1. Neither: whoever is an Executive needs no manager, so nothing is missing for them; no new field. 2. Right: Accounts makes the sheet and has to know whom to ask; the name and that something waits, never what it says. 3. Leave it, written down as the first thing to change if HR's queue is ever slow.
Go on with the screens. `/hr/leave/[id]` gets its read here, by the rule of who reads the request today.

### The screens, points 12 to 17, 24-12-2026, seat 20 (lane 846), a cloud VM shared with lane 807

**`report: vs-people blocked`: points 12 to 17 are complete; points 18 Staff, 19 Incentives (the company's) and 20 Salary sheets are not started.** Their reads (14 to 17) stand since the early check, and their pages are the ones of before. More than one lane could finish well, so this one stopped where the brief says to cut. **For the lead:** a lane for 18 to 20, or a slice of their own after this one.

#### What was built
| Point | Pages | Files |
|---|---|---|
| 12 Overview | `/my-work`: the day and the check-in, what waits (a day with no check-out, a claim turned down, a claim not sent), leave left, the month so far, money to come; each part waits for its own read | `app/(bos)/my-work`, `components/my-work/{my-work-page,overview,actions}.tsx`, `screens/my-work.ts` |
| 13 Attendance | `/my-work/attendance`: the month as a calendar walked with the arrow keys, the day chosen, the days to look at, the corrections, Correct the day | `attendance-month`, `correct-day*`, `corrections`, `take-back`; `components/hr/month-calendar.tsx`, `screens/calendar-days.ts` |
| 14 Leave | `/my-work/leave`, `/my-work/leave/new`: the days on the calendar or typed, the working days counted by the server and what then remains | `my-leave`, `ask-leave-form`; `components/hr/leave-days.tsx` |
| 15 Claims | `/my-work/claims`, `/new`, `/[id]`: who has each claim, a form with an address of its own, everything it lacks said at once, the receipts in the viewer of vs-money | `my-claims`, `components/expenses/*` |
| Incentives of one's own | `/my-work/incentives`, the tab only for a person with a line | `my-incentives` |
| 16 Attendance | `/hr/attendance/team` (To decide, Today, This month), `/hr/attendance/team/[kind]/[id]` | `components/hr/{attendance-to-decide,team-day,team-month,attendance-questions,where-phone-was}*` |
| 17 Leave to decide | `/hr/leave` with the two-week strip, `/hr/leave/[id]` | `components/hr/{leave-to-decide,away-strip,leave-questions}*`, `screens/leave.ts` |

- **Addresses of before:** `/expenses`, `/hr/attendance` (with its month), `/hr/leave` for a person who decides none and `/hr/incentives` for a person who reads only their own lead on; each has a case.
- **The three answers and the read of one request** are in, with tests by role and company: an Executive with no manager is not "missing" one; Accounts gets the name and that something waits, never what it says; HR's queue stays as it is.
- **HR's queue is the first thing to change if it is ever slow** (96.8 ms at 2.46 million check-ins, about 40 ms more for each 12,000 check-ins ever marked for a look).
- **A record of another company:** leave, a check-in, a correction and one's own claim now say whose they are after a change of company, as other records do (`shell/record-place.ts`, three new kinds in `RecordKind` and `recordIsHere`; row security answers, as before). These four files are shared; the change only adds.
- **What the journeys found, now mended:** a claim left while it was being saved kept the person on it, and then showed a list without it; a day of the calendar and "Correct the day" had a spoken name that did not hold the words seen; leave farther away than the calendar shows could not be typed.

#### Tests
- Unit, new or rewritten: `my-work/page.test.tsx` 28, `hr/people-pages.test.tsx` (attendance, one decision, the queue, one leave, the addresses of before), `components/expenses` 28, `screens/{leave,my-work,calendar-days,attendance}.test.ts`, `unsaved.test.ts` one more.
- Real Postgres: `attendance-review` one more case (where the first check-in was); those of the answers and of `readLeaveRequest` by role and company.
- Journeys: `my-work.spec.ts` new (4); `expenses` (6), `attendance` (4), `hr` (its leave parts), `expense-approval`, `incentives`, `salary-sheet`, `shell` on the new pages.
- Lists that must name every page and read: `testing/phase5.ts`, `several-company-reads.ts`, `record-place.test.ts`, `phase5-isolation.test.ts` (an address of before has a rule of its own there: it reads nothing and only leads on).
- Changed under `components/shell`: `staff-menu.test.ts`, a test only.

#### Plans
The lists of these pages are the reads 11 to 14 and 16, measured in the early check above; the read of one request takes its row by its key.

#### Pictures for the lead to make (none was made here)
- **New:** `my-work-overview`, `my-work-claims-empty`.
- **Changed:** `attendance-ask-dialog`, `attendance-turn-down-dialog`, `leave-approve-dialog`, `leave-asked-by-approver`, `expenses-new-claim`, `incentive-statement-own`, `expense-claim-turned-down`; each in the three projects.

#### Beside the drawing
Looked at in light, dark and on a phone, with much, little and nothing on them. What differs, and why:
- No read holds a person's job title, the time their shift starts, who decided leave, or how many days a year a kind of leave gives; so these are not shown.
- Today and This month have no search by person and no choice of place; the strip does not hatch Sundays and holidays; no line says how many working days have passed.
- "What each result pays" shows only the step reached, since the rules are read only with `hr.incentive.manage`.
- The buttons of a form are in its header, as `FormPage` puts them, and not at its foot.
- **For the kit:** on a phone `TodoItem` puts a button of two words under its text (about 6 px too wide), `PlainTable` draws cards where the drawing has flat rows with a full-width button, and `Figures` stands one under the other where the drawing has two in a row.

#### Scores on the ten points of `visual-build.md`, by my own eye
| Point | Overview | My attendance | Leave and its form | Claims and their form | Attendance, one decision | Leave to decide |
|---|---|---|---|---|---|---|
| 1 Tokens and parts | 10 | 9 | 10 | 10 | 10 | 9 |
| 2 The one layout | 10 | 10 | 10 | 10 | 10 | 10 |
| 3 One place for actions | 10 | 10 | 9 | 9 | 10 | 10 |
| 4 The way in and back | 10 | 10 | 10 | 10 | 10 | 10 |
| 5 Words and states | 10 | 10 | 10 | 10 | 9 | 9 |
| 6 Accessibility | 9 | 9 | 9 | 9 | 9 | 9 |
| 7 Weight | 9 | 9 | 9 | 9 | 9 | 9 |
| 8 Journeys and pictures | 8 | 8 | 8 | 8 | 8 | 8 |
| 9 The drawing | 9 | 9 | 9 | 9 | 8 | 8 |
| 10 The eye | 9 | 9 | 9 | 9 | 9 | 9 |
| **All in all** | **9.4** | **9.3** | **9.3** | **9.3** | **9.2** | **9.1** |

What keeps each from 10: the calendar and the strip are drawn here and not in the kit (1); the form's buttons at the top (3); on Attendance and Leave the company is chosen in a box of its own when all companies are shown (5); axe is clean, but no screen reader and no real phone was used (6); inside the limits, but Lighthouse was not run (7); the Linux pictures are not made (8); the differences above (9, 10).

#### Decisions taken
- Days off for the calendar of the form come from a read of their own, and the form goes without them if it fails.
- A claim turned down waits on the Overview for 30 days, and a day without a check-out is looked for 7 days back into the month before.
- "Accept all" is gone, as drawn. The tab To decide is not shown to who reads the company and decides nothing.
- Turning leave down asks for a reason on the screen; the command still takes it as optional.
- A saved receipt is a line with Replace; the one spend left on a claim has no Remove.
- The total in the claim form is the sum of what is typed, in the form, before anything is saved; every other figure comes from a read.
- The day of a team also says at which place each person came in, two more fields of the read, `placeName` and `atSite`.
- A person who leaves a form while it is being saved goes where they asked once the answer has come; React holds the move until then on every form of the app.

#### What points 18 to 20 need
- **Ready:** their reads, in the domain with tests by role and company and with plans: 14 today's state of each person for the staff list and 15 the staff list itself, with what is missing and those who left (`listStaff`); 16 the month's totals and its payees by name (`readIncentiveMonthSummary`, `listIncentivePayees`); 17 the names behind the salary check's warnings (`checkSalarySheetMonth`). The pages do not show what 14 to 17 add yet; the part of 16 that says whether a person has a line is in use for the tab.
- **To build:** 18 Staff (`/hr/people`, `/hr/people/new`, `/hr/people/[id]` and `/edit`), where `fu-leave-cancel`'s question before approved leave is cancelled must stay; 19 Incentives for HR (`/hr/incentives`); 20 Salary sheets. The pages of before work meanwhile, and their journeys pass.
- **Ready to use again:** `AwayStrip`, `MonthCalendar`, `LeaveDays`, the questions of leave and attendance, `use-still-shown.ts`.

#### Merges
- `fix/fu-leave-cancel` at `bc68560eb` (its fixes after the check: leave under way told from today on, and the clash named at the save), in `9e01bf932`. **An earlier merge of vs-money had dropped its lines and those of the reads from `phase5.md`** (§6.4, §7.3, §9.2, §9.3); they are back, one text with the new screens.
- `feat/vs-money` at `7c802e96b`, in `39869ca50`. Its migrations go up to 0460, so the four of the leave slice are 0461 to 0464, their SQL byte for byte as it was, their journal times after 0460's and their snapshots in one chain; `db:generate` finds no change, and `db:migrate` ran from empty. No function, policy or constraint of theirs is redefined by these four, nor the other way round. Of its line, `en.json` was compared key by key with both sides: nothing lost.
- `feat/vs-shell` at `db8f2abb4`, in `42644ca41`. `fix/fu-team-day` is not on their line.

#### Checks, all on `42644ca41` (the merged tree; only this report was written after it)
| Check | Result |
|---|---|
| Whole typecheck, lint, format, copy lint | passed |
| Unit tests, every package | passed: domain 4,466, web 3,417 and 1 skipped, contracts 382, ui 253, db 242, tokens 218, tally-connector 148 and 1 skipped, voice-agent 71, voice 51, copy-lint 20 |
| `pnpm build` and `js-budget` | passed, 153 pages inside their limits |
| Security suite, whole, on a new and empty database, before any journey's seed | passed: db 3,919; domain 3,652; web 892 and 3 skipped |
| Journeys (`my-work expenses attendance hr expense-approval incentives salary-sheet shell margins`), without pictures | light 110 passed and **1 failed**, dark 110 and **1**, phone 112 and **1**: the same one each time, below |
| `schedule.spec.ts`, for what `fu-leave-cancel` changed on the visit form | passed, light only |
| Document links | one broken, in `fu-label-files.md`, not of this slice |

- **The journey that fails here:** `incentives.spec.ts`, "reads the Lead Converter's statement", on this database only. The seed closes each month for everybody who can earn; the suites, run before it as asked, had left 53 more such people, so the person looked for is number 54 of 54 in each of the three months and the page shows 50, in the order of their ids. A copy of the journey that opens the next page first (not committed) passes to its end in the three projects, and the journey itself passed on `7b340aad0`. **It has not passed as written on `42644ca41`**; CI, where no suite runs before the journeys, is to show it. That HR finds nobody by name on that page is point 19's to mend.
- **The failures on the used database** (`7b340aad0`: 3 in db, 18 in domain, 3 in web) are gone on the new one, `leave-withdrawal` and `schedule` among them. They were not traced one by one: the database, and for leave the fixes of `fu-leave-cancel`, both changed between the two runs.
- **`settings-page`:** the line too many was `teams /admin/teams`, which came with the Teams page (`015328ad6`); vs-shell added it to the test in `53883b6ef`, which is in, and it passes. Nothing left to do.
- **Limits of `js-budget.json`:** ten new routes, and lower limits for `/expenses`, `/hr/attendance`, `/hr/leave` and `/hr/attendance/team`; none raised.
- **Not run:** Linux pictures, Lighthouse, a screen reader, a real phone, the journeys of other modules, the secret scan (it needs docker).

### 24-12-2026, the lead: points 12 to 17 are this slice

Well built, and rightly stopped where the brief says to cut. Points 18 to 20 go on as `feat/vs-people-hr` with another seat. This slice is points 12 to 17 and counts as done; it goes to its review now. The incentive journey that looks for a person on the first page of 50 is mended there, by finding people by name; CI has an empty database, where it holds.

### 24-12-2026, the lead: two for the fix round

From `feat/vs-settings-people`: `recordPlace.title.checkIn` fails `copy-lint` (more than 24 characters under a button's key), and `help/hr-people.md` says "leave types" where the page says *Kinds of leave*. The staff list opens on *people without a shift* by its address, so that Shifts can lead there (`feat/vs-people-hr` builds that list: tell it).

### 24-12-2026, the lead: the review of points 12 to 17

Read as the people who use it would, and the first finding is what every manager would have met on the first morning. **All fifteen are mended in one round,** 1 first, with the two small ones of the lead's last note:

1. **Finding 1:** on the day itself too, approved leave, a holiday and a day off come first; nobody who need not come is counted among those who have not. The red mark is for somebody who should be here. One rule for the Overview, the team's day, the staff list and Home (`feat/vs-home` counts *Not in yet* too: hold the two against each other in a test).
2. **Finding 2:** a second correction builds on what stands now, the accepted one included; the decider reads what goes and what comes.
3. **Finding 3:** the sentences and *Present x of n* count working days of the person's own shift, the same way as the leave page. What the salary sheet counts stays as it is: that question lies with the client's accountant (client actions, 7b).
4. **Finding 4:** the Overview reads every company the person works in, each named.
5. **Finding 6:** "Released", and where it goes from there: "It is paid with your salary."
6. **Finding 7:** the sentence comes into view and is read out, on every form of this slice.
7. **Finding 15:** yes: the newest day with neither a check-in nor leave stands under *For you to do*, with the number of the others.
8. **For the money area's claim:** a spend with a receipt says so ("Receipt", with its sign) wherever it is listed.

`feat/vs-people-hr` stands on this branch and takes the mends in. Then `report: vs-people fixes` with your scores and the list of pictures; the same reviewer looks again.

### 24-12-2026, the fix round: the fifteen findings, a cloud VM shared with another builder

All fifteen findings, the two small ones and the receipt's sign are mended on `feat/vs-people`, one commit after another from `305a08c9d`. No migration, no new package, no limit raised, nothing changed in `components/shell` or the kit. `origin/main` was **not** taken in: no check here needs it (see the end).

#### What was mended
| # | Now | Where |
|---|---|---|
| 1 | **One rule says where a person is on a day**, `attendancePresence(day)` in `packages/domain/src/hr/attendance-day.ts`: came in, then a check-in that waits, then leave, a holiday or a day off, then "starts later" and "no shift yet", and only what is left is *not in yet*. The day carries its day off from the start (`dayOff`), and whether the person is expected by now (`expected`). The Overview, the team's day with its count, and the staff list read that rule; the red mark is on *not in yet* alone. A day's status, the month's totals and the salary sheet do not change while the day is open; a test holds that. | `attendance-day.ts`, `queries/hr/{attendance,staff}.ts`, `my-work/overview.tsx`, `hr/team-day.tsx`, `hr/attendance-words.ts` |
| 2 | **Each time of a day is the newest accepted correction that gives it** (`standingTimes()`), so a second one changes only what it names. The person's form says "A time you leave empty stays as it is", and the decider reads "In place of 17:00, accepted before. 09:30, accepted before, stays." on the list and on the page. The mended day goes into the salary sheet. | `attendance-day.ts`, `attendance-load.ts`, `queries/hr/attendance-to-decide.ts`, `my-work/correct-day-dialog.tsx` |
| 3 | The month's sentence and *Present x of n* count the working days of the person's own shift, leave without the Sundays and holidays inside it (`workingDays`, `leaveDays` on the read). What the sheet counts stays. | `workingDaysIn()`, `queries/hr/attendance.ts`, `my-work/{overview,attendance-month}.tsx` |
| 4 | The Overview reads every company whose staff list has the person and names each one; "Your corrections" shows those of the company chosen and says which. | `my-work/page.tsx`, `overview.tsx`, `my-work/attendance/page.tsx` |
| 5 | "Who else is away" is words that wrap, in the warning colour, in place of the badge. | `hr/leave-to-decide.tsx` |
| 6 | "Released", with "It is paid with your salary." under it; the table and the help say the same. | `my-work/my-incentives.tsx`, `hr/incentive-lines.tsx`, `help/my-incentives.md` |
| 7 | `FormFailure` (`components/screens/form-failure.tsx`) is read out and comes to the middle of the screen at each try, on asking for leave, correcting a day, a claim, and cancelling leave. | the four forms |
| 8 | A receipt goes with its company: the box starts again when the company changes, and one still going up is let go. | `expenses/claim-editor.tsx` |
| 9 | "4 other days they asked for still wait for an answer." on the list and on the page. | `queries/hr/hr.ts`, `hr/leave/[id]/page.tsx` |
| 10 | The form says which leave has some of the days already, approved or asked for, and sends nothing. | `queries/hr/leave-reads.ts`, `my-work/ask-leave-form.tsx` |
| 11 | "9 more people are away." under the strip. | `hr/away-strip.tsx` |
| 12 | The Tab key stops at the day the arrow keys reached last. | `hr/month-calendar.tsx` |
| 13 | A square drops its second line, then its first, by its own width against the size of the text. | `hr/month-calendar.tsx` |
| 14 | Approved leave, holidays and days off to come stand on My attendance, and are not pale. | `hr/month-calendar.tsx`, `my-work/attendance-month.tsx` |
| 15 | The newest day with neither a check-in nor leave stands under *For you to do*, with the number of the others and the way to them. | `screens/my-work.ts`, `my-work/overview.tsx` |
| Receipt | A spend with a receipt says "Receipt", with its sign, on the person's claim and on the approver's. | `finance/claim-spends.tsx` |
| Two small ones | `copy-lint` is clean (the key had been renamed in `60341e1e2`); the help says "kinds of leave". | `help/hr-people.md` |

**Found while looking, and mended in this slice's own files:** with twice the text the Overview's three columns, the day beside the calendar, one person's leave and the strip's dates were squeezed into each other; they now go under one another by the room there is. The link to the other days in the Overview's line could not be told from the words beside it; it is underlined.

#### Home, which counts *Not in yet* itself
The test that holds the two against each other cannot live here, since `queries/home/people.ts` is only on `feat/vs-home`. A throwaway copy of its `whereabouts()` was run against the rule over 2,160 cases (shifts by day, by night and none; leave, holidays, Sundays, five hours of the day, six kinds of check-in, joined long ago and today). They agree in all but 14, all of one kind: **a check-out with no check-in**, which Home calls gone home and this rule *not in yet*. For Home:
- Read the days with `loadAttendanceDays(tx, people, yesterday, today, now)`, with the real `now` and not one three days on, and take `attendancePresence(day)` of `@shakti/domain`'s `hr/attendance-day`. *Not in yet* is exactly `not_in`; `away` is on leave, `day_off` the day off, `later` starts later, `no_shift` no shift yet, and `in`, `late` and `waiting` are at work or gone home by the last check.
- It keeps its own choice of yesterday's day while a night shift's window is open. The team's day, the staff list and the Overview look at today's date, so after midnight a person on a night shift "starts later" there and is at work on Home. That is the one difference left, and it is the question asked that differs, not the rule.
- The tests for `packages/domain/src/queries/home/people.test.ts`: the same grid, `where === 'notIn'` exactly when the presence is `not_in`; and on Postgres, for one company and one clock with somebody on leave, on a day off, later, with no shift, late and missing, Home's number equals `readAttendanceDayCounts().byPresence.not_in`.

#### For `feat/vs-people-hr`
- The presences `later` and `no_shift` are new and need their words in its `staff.presence.*`.
- `workingDaysIn()` takes the days now, not the totals. Its `hr/people/[id]/page.tsx` takes `attendance.workingDays` and `attendance.leaveDays` of `readPersonFigures` in their place, and `leaveDays` where it shows `totals.onLeave` in a sentence.
- The address for *people without a shift* is there already (`/hr/people?lacks=shift`), so nothing was done here.

#### Tests
- **Unit:** `attendance-day.test.ts` (41 cases; 10 fail on the code of before); `my-work/page.test.tsx` 33, `hr/people-pages.test.tsx` 23, `claim-editor.test.tsx` 20, `screens/{attendance,my-work}.test.ts`; new: `form-failure.test.tsx` 2, `ask-leave-form.test.tsx`, `month-calendar.test.tsx` 3.
- **Real Postgres:** corrections in both orders, accepted, turned down and waiting, and what the decider reads (`attendance-to-decide`); the count with the clock inside the day (`attendance-review`); days already taken and other days that wait (`leave-reads`); the staff list's state (`staff`); the day corrected twice in the sheet (`salary-sheets`).
- **Journeys:** `my-work.spec.ts` 5: new, her month stays inside its squares at 320 px and with twice the text; the Tab stop; the failure is in sight.
- **Seen to fail on the code of before** (`f01ab545f`, with the new tests): 10 unit cases of the domain, 12 on Postgres and 22 in `web`. Written after that run and not tried on the old code: the receipt's sign, the pale day to come. The wrapping name was tried only for its words. The strip and the columns at twice the text were judged by eye and have no test.

#### Checks
The suite ran on `8fd56bd2a`; after it only `web`'s layout and the help changed. Typecheck, unit tests, build and journeys ran on `afd5ffe01`; after it one line of a test changed.
| Check | Result |
|---|---|
| Typecheck, all; whole lint; format; copy lint | passed, lint and format on the last code of this round |
| Unit tests, every package | passed: domain 4,476; web 3,437 and 1 skipped; contracts 382; ui 253; field 250; db 242; tokens 218; tally-connector 148 and 1 skipped; voice-agent 71; voice 51; copy-lint 20 |
| `pnpm test:security`, whole, on a database no journey had touched | db 3,919 passed; domain 3,656 passed; **web 891 passed, 1 failed, 3 skipped** |
| `pnpm build`, `js-budget` | passed, 153 pages inside their limits (`/my-work` 181.3 of 190, attendance 191.1 of 201, a claim 200.0 of 209) |
| Journeys `my-work attendance hr expenses expense-approval incentives salary-sheet`, without pictures | 130 passed, none tried again |
| Document links | one broken, in `fu-label-files.md`, not of this slice |

- **The one failure:** `apps/web/tests/actions.test.ts`, "search the palette for a stock reader". It searches six letters drawn at random and expects no customer; two farms named Meera, left by other suites, came up. This round touches neither the search nor that test. The file alone, on another database that suites had used, passed whole (48). It can happen again to anybody; the likely cause is that names are also matched by their sound, which I did not trace. CI is to show it green.
- **The databases:** `pg_cron` can be made only in the database `postgres`, so that one was migrated and seeded first and copied for the work; the whole suite then ran on it, before any journey. The journeys ran on a copy emptied of every row of the suites and seeded again. The copies are dropped. `postgres` on 54332 now holds the suites' rows: pictures need a fresh one.
- **Not run:** Linux pictures, Lighthouse, a screen reader, a real phone, journeys of other modules, the secret scan (it needs docker).

#### Plans
`tests/spike/people-explain.ts`, 2,234 people, 2,456,163 check-ins, 32,432 spells of leave. The three statements that are new each go by an index:
| Statement | Index | ms |
|---|---|---|
| Leave that has the days already | `leave_requests_employee_idx` | 0.1 |
| Other days that wait, 100 people | bitmap scan of `leave_requests`, its rows by index | 0.6 |
| Times accepted before, a page of the queue | `regularisations_employee_idx` | under 0.1 |

The whole reads: a preview 9.6; Leave to decide 62.2 for HR of four companies and 25.4 for a team lead; the queue 108.9 for HR (96.8 in the early check) and 24.1 for a team lead; one correction 22.8; the day in numbers 50.4; the staff list 32.6; a person's figures 14.7.

#### Looked at
Every changed screen, on the built app, in six views (1280 light and dark, 400 light and dark, 320, 1280 with twice the text): the Overview in one and in two companies, My attendance in both, correcting a day, asking for leave over days already taken, a claim with no signal, a claim's spends, own incentives, the team's day, the queue, one correction, Leave to decide and its question, one leave, and the strip with more than fifty people. No page is wider than its screen, the long name included. The words agree with the drawing's (`money.js`), "Released" too.

| Point | Overview | My attendance | Leave and its form | Claims and their form | Attendance, one decision | Leave to decide |
|---|---|---|---|---|---|---|
| 1 Tokens and parts | 10 | 9 | 10 | 10 | 10 | 9 |
| 2 The one layout | 10 | 10 | 10 | 10 | 10 | 10 |
| 3 One place for actions | 10 | 10 | 9 | 9 | 10 | 10 |
| 4 The way in and back | 10 | 10 | 10 | 10 | 10 | 10 |
| 5 Words and states | 10 | 10 | 10 | 10 | 10 | 9 |
| 6 Accessibility | 9 | 9 | 9 | 9 | 9 | 9 |
| 7 Weight | 9 | 9 | 9 | 9 | 9 | 9 |
| 8 Journeys and pictures | 8 | 8 | 8 | 8 | 8 | 8 |
| 9 The drawing | 9 | 9 | 9 | 9 | 8 | 8 |
| 10 The eye | 9 | 9 | 9 | 9 | 9 | 9 |
| **All in all** | **9.4** | **9.3** | **9.3** | **9.3** | **9.3** | **9.1** |

What keeps each from 10: the calendar and the strip are drawn here and not in the kit (1); a form's buttons at the top (3); past fifty people the strip can name somebody for what waits and count them again in "more" for leave already approved (5); no screen reader and no real phone, and at 320 px a square has only its number and its colour to the eye, the words being in the day chosen and in Days to look at (6); Lighthouse not run (7); the Linux pictures (8); the strip does not mark Sundays and holidays, and the differences named in the first report (9); on a phone Correct the day stands under its text, and "Your days" goes to a line of its own beside a company's name (10).

#### Pictures to make on Linux, each in the three projects
- **New:** `my-work-overview`, `my-work-claims-empty`.
- **Changed by this round:** `attendance-ask-dialog` (its sentence), `incentive-statement-own` (Released), `expense-claim-waiting` and `expense-claim-turned-down` (the receipt's sign).
- **Still to make from the first report:** `attendance-turn-down-dialog`, `leave-approve-dialog`, `leave-asked-by-approver`, `expenses-new-claim`.

#### Decisions taken
- A person with no shift is "no shift yet" while the day is open and is not counted as missing; nor is a day of theirs put under *For you to do*, since none is known to be a working day. The Overview tells them plainly that they have not checked in.
- A time once accepted can be changed by a later correction, not taken away.
- Days already taken stop the form, as the command would; asking for more than is left still does not.
- One card stands for all missed days, over all companies together, newest first.

#### `origin/main`
It holds #485, #486 and #487 now. A trial merge conflicts in the pictures of `expense-approval`, `job-costs`, `stock-valuation` and `tally`, `e2e/{reconciliation,stock-valuation}.spec.ts`, `en.json`, `actions/result.test.ts`, `docs/data`, `copy-lint.config.json`, and the journal and snapshots of migrations 0461 to 0464, whose numbers `main` has used. That is the preparation's work: [slice-integration §5 and §10](../../runbooks/slice-integration.md). It also brings `fix/fu-team-day`, which touches `queries/hr/hr.ts`; look there again after the merge.

No skill was loaded: the brief names none for this round.

### 24-12-2026, the lead: the check, and the last mends

It may merge after four mends, each by the reviewer's smallest fix and with the reviewer's own case as its test. **A:** a day counts as absent only when the person came in, was on leave or had the day off in none of their companies. **B:** the flag, not the comment: a check-in that waits is said beside the day off, everywhere the day is told. **C:** the merged times are checked again when a correction is approved, and a day that would turn round is refused with the times said. **D:** the amount as it is written. The comparison with Home's own count is written by whichever of the two merges second; the night shift follows the team's day: before today's shift begins the person *starts later*. Then take `main` in, renumber nothing (the lead does), and give the list of pictures. `report: vs-people last mends`; no further look but the lead's.

### 24-12-2026, the last mends, seat 3 (lane 988), a cloud VM shared with the money lane

A to D of seat 19's check are mended on `feat/vs-people`, each with the reviewer's case as its test, and `main` is taken in at `50bb35da5` (#489) and, on the lead's word, again at `10c43f0cd` (#490). No migration of its own, no new package, no limit raised.

#### The four mends
| | Now | Where | Test, and how it was seen to fail on the code of before |
|---|---|---|---|
| A | To the person, a day counts as absent only when they came in, were on leave or had the day off in none of their companies; a check-in that waits is no absence either. Such a day (`elsewhere` of `readMyAttendanceMonth`) is not under *For you to do* nor *Days to look at*, reads "A day in another company" on the calendar and in the day chosen, and counts in none of the figures of the person's own month. It can still be corrected from the day chosen. | `5ff27ad73`: `queries/hr/attendance.ts`, `screens/my-work.ts`, `my-work/attendance-month.tsx` | Postgres, one person in two companies over a week (a check-in, leave, a check-in that waits, a day off, and a Tuesday with nothing in both): the second company told five absences and not one. `web`: the card said "counts as absent", the calendar "Absent" (3 cases). |
| B | The day carries `waiting`, and `attendancePresence()` reads it in place of the status. The Overview says "Today is your day off. Your check-in waits to be accepted."; the calendar and the day chosen say both; the team's day says "Day off" beside *Waits for a decision*, and its line counts it. **The status, the totals and the sheet stay:** two tests hold a weekly day off, a holiday and a day of leave with a check-in that waits equal to the same day with none, in the month's totals and in every figure of the sheet. | `cbbfd1576`: `hr/attendance-day.ts`, `my-work/{overview,attendance-month}.tsx`, `hr/team-day.tsx` | The rule said *day off*, the team's count `day_off: 2` and not `waiting: 1`, and the three screens the day off alone (2 cases of the rule, 1 on Postgres, 3 in `web`). The two that hold the status and the sheet cannot fail on it: nothing there changed. |
| C | `hr.regularisation.approve` works the day out again under the row's lock, with the correction on it, and refuses one that would end before it starts: "The day would then start at 15:00 and end at 12:00. Turn it down, and they can ask again with the right times." It stays waiting and is turned down like any other. | `02f5a57e1`: `commands/hr/regularisations.ts`, `actions/result.ts`, `hr/attendance-questions.tsx` | Two connections: the first approval is held open, the second correction is asked against 09:00 and waits on it, both go through; the second approval was taken and is now refused, the day stays 15:00 to 19:00. The question said nothing of the times. |
| D | The amount is looked for as it is written, `777.00`. | `117358734`: `incentive-payees.test.ts` | With an id that holds 777 the old search fails and the new one passes. |

**The night shift:** this branch says *starts later* until today's shift begins, at 11:00 of the morning after a night nobody came too; that hour is now in the test. Home is untouched.

#### For the lead
**The run on GitHub is the first of the journeys and of the whole security suite with `main`'s new rows** (#490: a table on a phone is compact rows, no cards). A journey of this slice that reads a phone's list may have to follow; I have not seen one fail, and have not run one.

#### For the lead or HR to settle: where such a day still counts as absent
The older rule stands, by company: **the team's month** (`/hr/attendance/team`, This month, for a manager, HR and the person's own row there), **the team's day** ("No check-in"), **the figures HR reads on a person's page** (`readPersonFigures`), and **the salary sheet**. So somebody in two companies reads "0 absent" on My work where the second company's sheet counts the days. The person's own figures were changed with the days, since a calendar with no absence under "20 absent" would contradict itself; if the lead wants them as the sheet has them, it is the line `const counted` in `readMyAttendanceMonth`.

#### `main` taken in (`cc0ac4721`), up to #489
Nothing was renumbered: **this slice has no migration of its own.** The four it carried, 0461 to 0464, are the leave cancellation's, on `main` as 0466 to 0469 without a letter changed, so `main`'s folder stands whole, and there is no function, check or key of this slice to compare.

| Conflict | Settled |
|---|---|
| 15 pictures of `expense-approval`, `job-costs`, `stock-valuation` and `tally` | `main`'s, all on the list below |
| `phone/…/reconciliation-find-order.png`, changed on `main`, gone here | gone: no journey takes it any more |
| The migrations' four files, their snapshots and the journal | `main`'s folder |
| `e2e/reconciliation.spec.ts` (money) | this branch's journey and pictures, with `main`'s `savedMessagesGone()` before the picture |
| `e2e/stock-valuation.spec.ts` (money) | the same: this branch's whole-page picture, `main`'s helper in place of its own line |
| `en.json` | key by key; no key was changed by both |
| `actions/result.ts`, `result.test.ts`, `use-command.ts` | both: `main` moved a case, this branch adds the day's times |
| `copy-lint.config.json` | both lists of button keys |
| `docs/data` | made again |

**Merged without a mark, but clashing:** `main` moved the days of `tests/queries/attendance-review.test.ts` to October 2020; the case of A and the slice's own of the first check-in's place follow. Nothing `main` added leads to an address this slice moved.

**The money files this branch only carries** were settled for this branch alone; `feat/vs-money` is not taken in and has its own mends of the same journeys and of `actions/result.ts`, `use-command.ts` and `use-asking.ts`, where this lane added a line each (`dayTimes`, `failure`).

**One thing seen while looking, not mended:** a day absent in both companies stands once, but "14 other days are like this" counts it once for each company. It is older than A.

#### `main` taken in again (`83014b896`), the shared rows (#490)
On the lead's word of 00:21. #490 brings no migration, and nothing was renumbered.

| Conflict | Settled |
|---|---|
| `expense-claims-waiting` (three projects), `job-costs-list` and `job-costs-by-engineer` (phone) | `main`'s pictures, on the list below |
| `reconciliation-waiting-receipt` (three projects), `collections-ageing` (phone), changed on `main`, gone here | gone: no journey takes them any more |
| `e2e/support/snap.ts` | `main`'s file whole: it measures the row's button, which this branch did in its own way |
| `en.json` | key by key; no key was changed by both |
| `actions/hr.ts` | both types; approving and turning down leave now answer without the approver's note, as on `main` |
| `components/hr/leave-screen.test.tsx`, changed on `main`, gone here | gone with its screen; this slice's own test says the same of leave that ended early |

**Not marked, but failing:** `main` now holds a date together in an element of its own, so five sentences with a date, in four test files of pages (`reconciliation`, `stock-valuation`, `people-pages`, `my-work`), are looked for with it, as `main` did in its own tests. The words on the screens are the same.

#### Checks
**After #490, on `83014b896`:**

| Check | Result |
|---|---|
| Typecheck, all 12, nothing from the cache | passed; the five sentences in tests were put right after it, and lint, the unit tests and the build came after them |
| Whole `pnpm lint`; `format:check`; copy lint | passed |
| Unit tests, every package, forced | passed: domain 4,511; web 3,829 and 1 skipped; field 591; contracts 382; ui 272; db 249; tokens 218; tally-connector 151 and 1 skipped; voice-agent 72; voice 51; copy-lint 20 |
| `db:generate`; `db:docs`, `machines:docs` | no change |
| `pnpm build`, `js-budget` | passed, 153 pages inside their limits (`/my-work` 181.3 of 190, attendance 191.7 of 201, a claim 200.6 of 209) |
| Six files on Postgres, on the database the journeys had used: `attendance-review` (queries and commands), `attendance-to-decide`, `incentive-payees`, `hr`, `leave-withdrawal` | 118 passed |
| Document links | one broken, in `fu-label-files.md`, not of this slice |

**Not run after #490: the full security suite and every journey.** Nothing was opened in a browser on this commit. The full suite did not run on either merged tree. Both are GitHub's.

**Before #490, on the tree of `03bad16ae` (`main` at #489), on a new, empty database:**

| Check | Result |
|---|---|
| Migrations on an empty database | all 477, `main`'s |
| Journeys `my-work attendance hr expenses expense-approval incentives salary-sheet`, with `reconciliation` and `stock-valuation`, `--ignore-snapshots` | **189 passed** (63 in each of the three projects), none tried again |
| `shell`, whose journey of My work this slice changed, afterwards on the same rows | 147 passed and 5 failed; those 5 passed on a second run (below) |

**The five failures of `shell` were made by my own trial, not by the slice.** To look at A on the screen I had put the Tele-Caller of the seed in a second company, by hand in the database. Two journeys of `main` count on her having one:
- "is one list, the daily screens first" (both desktops) looks for the name "Shakti Supreme" in the top bar; a person of two companies has the chooser there, "All companies".
- "says when it could not read or save, and changes nothing" (three projects) looks for the switch "Taking new leads"; with two companies `profile-menu.tsx` names each switch by its company, under that heading.

I took the second company out and changed nothing else in the app: both journeys passed in all three projects at the first try. The seed gives her one company, so GitHub does not meet this.

**Looked at** before #490 on the built app: on a desktop, in light, the Overview and a day in another company for a person of two companies, a check-in that waits on a holiday in the calendar and the day chosen, and the team's day; on a phone the calendar with the same holiday, and the team's day. The trial's file was never committed.

#### Pictures to make on Linux
None was made here and none compared; the list is from what changed. In the three projects (desktop-light, desktop-dark, phone) unless said otherwise.

| Pictures | Why |
|---|---|
| `my-work-overview`, `my-work-claims-empty` | new |
| `stock-valuation-record`, phone | there is none; money's page |
| `attendance-ask-dialog`, `attendance-turn-down-dialog`, `leave-approve-dialog`, `leave-asked-by-approver`, `expenses-new-claim`, `incentive-statement-hr`, `incentive-statement-own` | `main`'s file, of the screen before this slice |
| `expense-claims-waiting`, `expense-claim-waiting`, `expense-claim-turned-down`, `expense-payments`, `job-cost-sheet`, `stock-valuation-month`; `job-costs-list` and `job-costs-by-engineer` on phone | `main`'s file taken, of the page before; money's pages, and two show the receipt's sign too |
| May change, most of all on phone: `payments-due`, `payments-due-customer`, `job-costs-over-budget`, `tally-to-match`, `tally-find-order`, `tally-match-question`, `tally-daily-check`, `tally-checks-empty`, `tally-check-confirm`; `job-costs-list`, `job-costs-by-engineer` and `stock-valuation-record` on the desktops; `job-costs-tab` and `tally-connector-key` on phone | made on money's branch before `main`'s new rows, dates and header |
| May change: `tally-connector-card`, `leave-cancel-dialog` | `main`'s file; the card is as on `main`, and in the dialog only the place of a failure moved |

`feat/vs-money` makes money's pictures itself: whichever merges second takes the first's.

### 25-12-2026, the lead: GitHub in place of the fresh database

The whole suite and the journeys run on GitHub for this commit, each on an empty database of its own. Do not wait for one here. `main` has the shared rows since 00:21 (#490): take it in, then report `vs-people last mends` with what is built and the list of pictures; the lead writes what the run finds.

### 25-12-2026, the lead: what GitHub's run says

Run `51647492525`: db, domain and web passed whole, each on an empty database; build, lint and unit tests passed; the journeys failed on pictures alone (the claim approved by the manager fails only at its second try, after its picture at the first). So nothing is left to run here: report `vs-people last mends` with what stands, and the lead makes the pictures and opens the pull request at once.

### 25-12-2026, the lead: Money's last points, on this branch

Seat 16's second look at Money stands in [vs-money](vs-money.md) (its commit `37e0edcd0`, the run file alone: merge it in). **Here, on top of the joined code: N1 and N2, both by the reviewer's mends;** N1 with the fingerprint of the records and orders the page listed, by the helper that is on `main` (`markOf()` where it is too long to show: then the page is opened again). **N3 to N8 and N10 to N12** in the same round, each being words or a line; N9 is named in `finance.md`. With each its test. Then `report: vs-people money points`, with the pictures these change.

The full run of the joined code is `51655089494`; what it finds that is not a picture is written here by the lead.

## Review

### Review of points 12 to 17, 24-12-2026, seat 19 (lane 901)
Openness: this seat built `fix/fu-leave-cancel`, which is merged here; the reviewer did not work on it.

Reviewed at `279577540`. **One finding is high and blocks the merge (1);** 2 to 7 are medium and small enough for the same round; the rest can follow.

| # | Weight | Where | What is wrong, and when | Smallest mend | Proof |
|---|---|---|---|---|---|
| 1 | **High** | `packages/domain/src/hr/attendance-day.ts:201-208`, `attendancePresence()` `:244`; shown by `my-work/overview.tsx`, `hr/team-day.tsx` and the staff list's `today` | **On the day itself, leave, a holiday and a day off count as "not checked in yet".** An open day with no check-in is `not_due` before leave and days off are looked at, and `not_due` becomes `not_in`. A person on approved leave today reads "You have not checked in yet." and My attendance offers "Nothing to count yet" with Correct the day. Their manager reads "1 of 5 came in. 4 people have not checked in yet." with a red mark on two people whom Leave to decide draws as away on the same day. Every Sunday and holiday the whole company is red. The sentences "is on leave" and "has the day off" can never show for today; a day later the same day reads right. | Look at `dayOff` before the open-day rule once the day's window has begun, or give the open day its kind of day off and let `attendancePresence()` and the Overview's line read it. The totals of a month and the salary sheet must not change for the open day: give that a test, and one test of `readAttendanceDayCounts` with the clock inside the day (today's tests read only past days). | Confirmed, on Postgres and on screen. Tuesday 10-11-2026 at noon, one of three on leave: `away 0, not_in 3`; read a day later `away 1, not_in 2`. Sunday 08-11: `day_off 0, not_in 3`, later `day_off 2, away 1`. |
| 2 | Medium | `my-work/correct-day-dialog.tsx`; the rule in `attendance-day.ts` (`newest()`, older than this slice) | **A second correction of a day drops the first.** The first (came in 09:30) is accepted. The dialog then says "You came in at 09:30. Give the time you came in, the time you left, or both". Giving only the time left: with no check-in recorded it is refused, "There is no check-in on this day"; with one recorded at 11:00 it is taken, and once accepted the day goes back to 11:00 and late, 7 h in place of 8 h 30. The decider's page does show 11:00 under "If you accept", but no word that an accepted time goes. The day goes into the salary sheet. | When the day is `regularised` and one time is left empty, the dialog sends the time the day has now. | Confirmed on Postgres, both ways. |
| 3 | Medium | `workingDaysIn()`, `attendance-day.ts:270` | **"Working days" counts the Sundays and holidays inside a leave**, since leave stands above both. Leave from 26-10 to 10-11-2026, with a holiday and two Sundays, is 13 days on the leave page and 16 "On leave" over the two months; November to the 18th has 18 working days for that person and 15 for a colleague of the same shift. On screen: "14.5 of 22 working days present" on 24-12-2026, when only 21 days so far are not Sundays. That a leave's calendar days go on the sheet is an older rule; the sentence and "Present x of n" are this slice's. | Count the leave days that are not a day off or a holiday for these two figures (the classifier knows both); leave the sheet as it is. | Confirmed, on Postgres and on screen. |
| 4 | Medium | `my-work/page.tsx:46`, `readMyAttendanceMonth` `queries/hr/attendance.ts:156` | **On the staff of two companies, the Overview reads the first company only** for "came in today", the month so far and the days to correct, and does not say so, while "Leave left" beside it names each company. A forgotten check-out in the second company never shows under "For you to do", which says "Nothing waits for you." On My attendance, "Your corrections" lists both companies' rows under either company, with no name. | Read each record and name the company as Leave left does; at the least, look for days to correct in all of them and name the company in the heading. | Confirmed on screen for the month and the heading (18 absent shown, 20 in the second company not); the forgotten check-out and the corrections read in the code. |
| 5 | Medium | `hr/leave-to-decide.tsx:119` (`StatusBadge` does not wrap) | **On a phone, a name under "Who else is away" makes the page wider than the screen**, and with it the question: at 400 px "Approve 3 days of leave" opens with its text and buttons cut off on the right. With ordinary names, two of them ("Vikram Yadav and Deepak Meena too") widen the page by 10 px at 400 and 58 px at 320, and "Rakesh Choudhary and 2 more" by 17 px at 320; a name of 46 letters by 116 and 164 px. | Plain text in the warning colour, or let this one badge wrap. | Confirmed on screen; the cut question with the long name. |
| 6 | Medium | `my-work/my-incentives.tsx:23-29`, `en.json` `myWork.incentives.paidOut`, `apps/web/help/my-incentives.md` | **A person's own incentives say "Paid out" for what is only released.** The figure is `totals.released`: released to go with a month's salary, which is worked out outside the BOS and paid later. A Tele-Caller reads "Paid out ₹500.00, HR has not confirmed the month yet" and has not had the money. HR's page and the drawing say Released. | "Released", with where it goes, on the page, in the table and in the help. | Confirmed on screen; the meaning read in the code and in `phase5.md`. |
| 7 | Medium | `expenses/claim-editor.tsx:558` | **No signal, a claim saved from a phone: nothing seems to happen.** Save for later stays at the foot of the screen; the sentence "The answer did not arrive" stands under the last spend, at 1,933 px on a screen of 860, and the page does not move. Only "1 change not saved" is left to tell. Ask for leave has its sentence at the end of the form too. | A toast as well, or bring the sentence into view. | Confirmed on screen, two spends, 400 px. |
| 8 | Low | `expenses/claim-editor.tsx:362-368`, `:481` | Two companies: a receipt is added, then the company is changed. The receipt is rightly let go, but the box still says "Receipt added." in green; Send then shows "Add a photo or PDF of the bill" right above it, and Save for later says nothing of it. | The company in the uploader's `key`. | Confirmed on screen. |
| 9 | Low | `queries/hr/hr.ts:453` | Two waiting requests of one person each say what is left as if the other were not there: 5 left, "2 of 5" and "1 of 5", though both come to 7 days. The person's own form says "7 days you asked for earlier still wait"; the decider is told nothing. | The same sentence on the request's page. | Confirmed, on Postgres and on screen. |
| 10 | Low | `queries/hr/leave-reads.ts` (`readLeavePreview`) | Days that overlap leave already approved are counted and "You can still ask"; the refusal comes only on sending. | Say it in the preview, which already reads the person's requests. | Confirmed on Postgres. |
| 11 | Low | `hr/away-strip.tsx` | The strip draws at most 50 people and does not say that there are more, though the read gives the count. | One line, "and n more". | Read. |
| 12 | Low | `hr/month-calendar.tsx:170` | By keyboard: from the 24th, arrows to the 16th, Tab goes back to the 24th, not on. The one Tab stop does not follow the arrows. | Keep the focused day as the stop. | Confirmed in the app. |
| 13 | Low | `hr/month-calendar.tsx` | At 320 px "09:28" and "Leave" run a few px over their square into the next. With twice the text on a computer they are cut off ("09:2", "Leav") and the page is 41 px too wide; browser zoom, which gives the phone's layout, is not affected. | Hide the hour under a set width of the square, as the word already does for it on a phone; the day beside it has the time. | Confirmed on screen. |
| 14 | Low | My attendance | Approved leave to come is not on the calendar: the days are blank. | A word on the day, when next touched. | Confirmed on Postgres. |
| 15 | Low, for a decision | `my-work/overview.tsx` | "For you to do" is as the brief and the drawing have it: a day with no check-out. A day forgotten whole is not there: "Nothing waits for you." stands above "Absent 18 days". The day is found only under Attendance. | Add the newest absent day, or one line with their number and a link. | Confirmed on screen. |

**For `vs-money`:** on a phone a claim's spend opens its receipt when pressed (`finance/claim-spends.tsx`), and nothing on the page says so; the claimant sees no word of a receipt.

#### The cases asked for
- **The day forgotten:** corrected from Overview (no check-out) and from Attendance (absent); see 15. **Corrected twice:** see 2. A second request while one waits is refused.
- **Leave across a holiday and a month's end:** 28-12-2026 to 08-01-2027 is 11 working days in the form, the same in the row and at the decider; the figure is the server's. The month's page does not agree: 3.
- **Leave taken back while it is decided:** five times at the same moment on Postgres: one of the two wins each time, the loser gets a plain refusal, and days leave the balance only when approved. In the app, the lead's open question says "This leave has changed since you opened it", and on closing the page shows Taken back.
- **A correction decided by two:** the second is told so; the address then says "This has been decided already".
- **A claim half typed:** leaving asks first. Save for later wants an amount and what was bought, as before.
- **A receipt that will not load:** a sentence and Try again in its place; the rest of the claim stands.
- **No signal:** correcting a day, asking for leave and saving a claim keep what was typed and say that the answer did not arrive (7 for where).
- **Who reads what:** a colleague's request answers "not found" on Postgres; in the app Accounts and a Store Manager get "We couldn't find this screen" for another person's leave, check-in and claim, a Field Engineer for the team's attendance. The reason for leave is not in the answer of the list, only on the request's own page. Nobody decides their own leave; an Executive decides a lead's. The photo's id is in HR's answer and not in the team lead's (compared id by id).

#### My scores
| Point | Overview | My attendance | Leave and its form | Claims and their form | Attendance, one decision | Leave to decide |
|---|---|---|---|---|---|---|
| 1 Tokens and parts | 10 | 9 | 10 | 10 | 10 | 9 |
| 2 The one layout | 10 | 10 | 10 | 10 | 10 | 10 |
| 3 One place for actions | 10 | 10 | 9 | 9 | 10 | 10 |
| 4 The way in and back | 10 | 10 | 10 | 10 | 10 | 10 |
| 5 Words and states | 6 | 7 | 9 | 7 | 5 | 8 |
| 6 Accessibility | 9 | 8 | 9 | 9 | 9 | 7 |
| 7 Weight | 9 | 9 | 9 | 9 | 9 | 9 |
| 8 Journeys and pictures | 8 | 8 | 8 | 8 | 8 | 8 |
| 9 The drawing | 9 | 9 | 9 | 9 | 8 | 8 |
| 10 The eye | 9 | 9 | 9 | 8 | 9 | 8 |
| **All in all** | **9.0** | **8.9** | **9.2** | **8.9** | **8.8** | **8.7** |

Own incentives: 8.9, for the word of 6. Point 8 is the builder's own mark: the Linux pictures are not made and I did not run the journeys. With 1 to 7 mended I would give every screen 9 or more.

Beside the drawing I found the differences the builder names and no other of weight. The strip that does not show Sundays and holidays reads worse than it sounds: a leave over a Sunday looks like one more day away.

#### Found sound
- Every page reads through `executeQuery()`, writes through `executeCommand()` and has `screenAccess(navRequires())`; the queue leaves out one's own rows and the corrections one asked for oneself.
- "Money to you" and every balance are the server's; the only sum made in the browser is the claim form's, before it is saved.
- axe (WCAG 2.2 AA) is clean on 19 pages on the computer in light and dark and at 320 px in dark. No target under 44 px was found on a phone outside lists and sentences.
- Old addresses lead on. `js-budget`: these pages are inside their limits (`/my-work` 181.3 of 190, a claim 199.6 of 209).

#### What was run, and what not
Run on this slice's own database: migrations and the journeys' seed, one throwaway test on real Postgres, `pnpm build`, `js-budget`, and a throwaway Playwright script over the built app: 18 pages in six views (1280 light and dark, 400, 320 dark, twice the text at 1280 and 400), 24 pages more in other roles, own incentives, and the acts above. All of it is out of the tree again; only this section was changed.

Not run: the security suite, the unit tests, lint, typecheck, the repository's journeys, Linux pictures, Lighthouse, the secret scan. Not opened: a real phone, a screen reader, a stored photo or receipt that loads (the made-up files have no picture behind them).

The database on 54333 now holds the made-up people, leave and claims of these trials: journeys and pictures need a fresh one.

### Check of the fixes, 24-12-2026, seat 19 (lane 934)
**It may merge.** All fifteen findings are mended, and nothing critical or high is left or came with the fixes. One new finding is medium (A) and worth mending in this slice, since the fix for 4 and 15 brought it; the rest can follow.

Checked at `b500f7013`, against `312a3f13b` before the fixes.

#### The fifteen, each tried the way it was found
| # | Now | Where | How tried, and what came out |
|---|---|---|---|
| 1 | Mended here; its test against Home is open | `hr/attendance-day.ts:273` | Postgres, 16 people, a Tuesday at 11:00 and 07:00, a Sunday and a holiday at 11:00: the Overview's answer, the team's row, the staff list and the count agree for all 15 I followed. Leave, Sunday, holiday, a later shift and no shift are no longer *not in*. On screen: "1 of 7 came in. 3 people have not checked in yet. 2 are on leave. 1 has no shift yet." |
| 2 | Mended | `hr/attendance-day.ts:163` | (a) In 09:30 accepted, then only out 18:00: taken, 09:30 to 18:00, 510 minutes, present. (b) Recorded 11:00, corrected to 09:30, then only out 18:00: 510 minutes and not late; a third, out 17:00, gives 450. The decider reads "In place of 17:00, accepted before. 09:30, accepted before, stays." in the queue, on the page and in the question. |
| 3 | Mended | `hr/attendance-day.ts:311` | Leave 26-10 to 10-11-2026 over a holiday and two Sundays: 13 on the leave page and 6 + 7 in the two months; working days equal a colleague's (26 and 13). On screen 14.5 of 21. |
| 4 | Mended | `my-work/page.tsx:93`, `my-work/overview.tsx:63,295` | On screen, on leave in one company and at work in the other: "Shakti Supreme: You are on leave today. Shakti Motor Pumps: You came in at 09:31." The team's day and the staff list say the same for each. See A. |
| 5 | Mended | `hr/leave-to-decide.tsx:127` | Three people away, one with a name of 46 letters: page 400 at 400 px, 320 at 320 px; the question does not overflow either. |
| 6 | Mended | `my-work/my-incentives.tsx:26` | "Released ₹500.00, It is paid with your salary.", in the table too. |
| 7 | Mended | `screens/form-failure.tsx:20` | No signal at 400 px: claim, ask for leave and correct the day show the sentence at 612 to 633 px of 860, as an alert; a second try from the top of the page brings it back. Cancel leave: read in the code only (the same part). |
| 8 | Mended | `expenses/claim-editor.tsx:373` | "Receipt added." goes with the company, also when it is changed while the photo is still going up. |
| 9 | Mended | `queries/hr/hr.ts:475` | Two requests of 3 days: each says 3 other days wait; on the list and on the page. |
| 10 | Mended | `queries/hr/leave-reads.ts:52` | Asking over approved leave says which days, and the button sends nothing. |
| 11 | Mended | `hr/away-strip.tsx:58` | 54 people away: 50 named, 54 counted, so "4 more people". The sentence on screen: read in the code. |
| 12 | Mended | `hr/month-calendar.tsx:189` | Arrows from the 24th to the 16th, Tab, Shift and Tab: back on the 16th. |
| 13 | Mended | `hr/month-calendar.tsx:158` | 320 px and twice the text at 1280: nothing is cut that can be seen. |
| 14 | Mended | `screens/attendance.ts:46` | Approved leave to come stands on the calendar as Leave, not pale. |
| 15 | Mended | `my-work/overview.tsx:130` | The newest day with the number of the others; the link opens the right company. See A. |

#### New findings
| | Weight | Where | What is wrong | Smallest mend | Proof |
|---|---|---|---|---|---|
| A | Medium | `screens/my-work.ts:92`, `my-work/overview.tsx:130` | **Somebody on the staff of two companies is told every day that they were absent.** They check in in the one they work in that day, and the day counts as absent in the other. A lead who came in every day in Shakti Supreme reads "Wednesday 23-12-2026 counts as absent. Shakti Motor Pumps: There is no check-in and no leave. 19 other days are like this", with *Correct the day* beside it, which would write a time that never was. Leave in one company does the same in the other. The card never empties, so it hides a day that is truly missing. | In `daysToPutRight()` leave out an absent day on which another of the person's months has a check-in or leave. One test. **For the lead or HR:** the month ("1 of 21 days, absent 20") and the sheet of the second company count those days too. That rule is older than this slice; I would not change it here, but somebody should say what is meant. | On screen and on Postgres. |
| B | Low | `hr/attendance-day.ts:243-245,278` | **A check-in that waits on a Sunday, a holiday or a day of leave is said only in the queue.** Its status is the day off, so the team's day and the staff list say day off or on leave and the person reads "Today is your day off" after checking in. `phase5.md`, the comment at :267 and the report say a check-in to look at comes first. On a working day it does. Older than the fixes; the rule written down is new. | Give the classified day a `waiting` flag and let `attendancePresence()` read that in place of the status; the status, and so the sheet, stays. Or correct the sentence. | On Postgres; in the seed, Sunday 20-12-2026 of the Tele-Caller. |
| C | Low | `commands/hr/regularisations.ts:201,250` | **A correction asked in the moment the one before is accepted can turn the day round.** The merged day is checked when it is asked, not when it is accepted. Recorded 09:00; 15:00 to 19:00 waits; while it is accepted, out 12:00 is asked and passes against 09:00. Both accepted: 15:00 to 12:00, no minutes, half a day. Before the fixes the second took the place of the first, so this is new. It needs the same instant (1 of 8 tries made on purpose), the decider sees the times, and a further correction puts it right. | Run the check of the merged times on approving too, with `regularisation_times_backwards`. | On Postgres. |
| D | Low | `tests/queries/incentive-payees.test.ts:260` | **A test that fails by chance.** It looks for `777` in the whole answer, whose ids are random letters and digits and now and then hold it. Seat 17 had it fail once in a full run; I read the cause and did not make it fail. | Look for the amount as it is written (`777.00`), or take `withoutIds()` of `fix/fu-missing-papers` once it is on `main`. | Read. |

Not this slice's: `apps/web/tests/actions.test.ts:939` searches six random letters by likeness, so a name another test left can answer. Older; read only.

For the lead to know, no finding: the manager's month says 10 days on leave where the person reads 7 for the same November, since the team's month counts as the sheet does (`phase5.md` says so).

#### What was looked for in what the fixes brought
- **Month totals and the salary sheet.** The rule before and the rule now were run side by side on 60,000 made-up days: three shifts, leave, holidays, Sundays, joined and left, clocks before, in and after the day. On the 41,185 with no accepted correction or one, status, marks, times, minutes and every figure of the sheet are the same, the open day included. On days with two accepted corrections they differ, as the lead decided. No file of the sheet or of the incentives' amounts changed.
- **Home** (`feat/vs-home`, its `whereabouts()` copied into my trial). It agrees on leave, days off, later and no shift. It differs in three: a check-out with no check-in (gone home there, not in here); B's case (at work there); and a night shift, which Home judges by last night until its day ends, so at 11:00 somebody who did not come last night is *not in yet* on Home and *starts later* on the team's day. The first and third are the builder's own notes. The test the lead asked for can only be written once both branches are on `main`; it belongs to whichever merges second.
- **The correction and two people.** The form does not send the day's present times: an empty box stays empty and the server keeps what stands at that moment, which is the safer way. The person and HR asking at once: one is taken, the other hears that one waits. Two deciding at once: one goes through, the other reads "This correction was already decided or taken back."
- The merged day refuses a check-in after the time left that stands.

#### My scores
| | Overview | My attendance | Leave and form | Claims and form | Own incentives | Attendance and decision | Leave to decide |
|---|---|---|---|---|---|---|---|
| Before | 9.0 | 8.9 | 9.2 | 8.9 | 8.9 | 8.8 | 8.7 |
| Now | **9.1** | **9.3** | **9.4** | **9.3** | **9.3** | **9.2** | **9.2** |

The Overview would be 9.4 with A mended. Attendance loses its tenths to B. On point 8 of the ten I hold the builder's own mark, since the Linux pictures are still to be made.

#### What was run, and what not
Run on this slice's own database, all through the lock: migrations and the journeys' seed, one throwaway test on real Postgres, `pnpm build`, `js-budget` (every page of the slice inside its limit, `/my-work` 181.3 of 190), and a throwaway Playwright script: 12 pages in six views (4 of them in dark), axe on the computer in light and dark and at 320 px in dark (clean), and the acts above. All of it is out of the tree again; only this section was changed.

Not run: the security suite, the unit tests, lint, typecheck, the repository's journeys, Linux pictures, Lighthouse, the secret scan. Seat 17's result on `ab13793a8`, not mine: db 3,919 passed; domain 3,655 passed and 1 failed (D); web not yet run. Not opened: a real phone, a screen reader, Home itself.

The database on 54333 holds the made-up people, leave and claims of these trials: journeys and pictures need a fresh one.

### 25-12-2026, the lead: joined with `main` and the corrected Money

This branch stood on Money before its fixes. It now holds `origin/main` with #491 and `feat/vs-money` at its report (826aeb6b5), and the two go to `main` in one pull request after Money's last check. Where both had changed a sentence, Money's newer one stands; the questions of HR and My work go on through Money's hook, whose words their pages now carry. **Nothing more is merged here by the seat;** what is still to come goes on top of this commit.
