# My work and people (vs-people)

| | |
|---|---|
| Branch | `feat/vs-people` on GitHub, from `main` after `feat/vs-money` has merged |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): new reads inside one company, no new write |
| Usage | the brief drafted by seat 10 (lane 546) as part 2 of [vs-money](vs-money.md), Opus 5.6; moved here by seat 17 (lane 706) |
| State | early check reported 24-12-2026 (seat 20, lane 815): reads 11 to 17 with their tests and plans; no screen built |
| Next step | the lead reads the early check and answers its three questions; the screens wait for vs-money and vs-shell |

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

## Review
