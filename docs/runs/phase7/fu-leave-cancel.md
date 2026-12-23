# Cancelling approved leave (follow-up)

| | |
|---|---|
| Branch | `fix/fu-leave-cancel` on GitHub, from `main` `5500b49a2`; the build starts by taking `main` in, once fu-hr-leave is on it |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): it changes a leave balance and the visit board |
| Usage | brief drafted on seat 9 (lane 589), Opus 5.6 at high, 23-12-2026 |
| State | briefed; the lead's choices confirmed and the owner's questions answered as recommended, 23-12-2026 |
| Next step | the build lane, once fu-hr-leave is on `main`: take `main` in first |

## Brief
Approved leave is final today. A person whose plans change stays "On leave" in attendance, on the salary sheet and on the visit board, and HR can only correct the number of days by hand. This slice lets HR cancel approved leave, whole or its days to come; lets HR take back a waiting request on screen; and moves the time away when a person's sign-in is linked late or corrected.

**Read first:** fu-hr-leave's run file (its Review, findings 1, 4 and 5, and "Fixes"); [phase 5's design §6.4](../../03-roadmap-appendix/phase5.md#64-hr1-employees-shifts-holidays-and-leave), [§7.4](../../03-roadmap-appendix/phase5.md#74-hr2-attendance-review-and-regularisation) and [§9.1](../../03-roadmap-appendix/phase5.md#91-hr4-the-monthly-export-for-the-ca); [PRD](../../02-prd.md) HR-02; [DATABASE](../../05-database.md) §4.1, §5 and §6.8; [SECURITY](../../07-security.md) §3.2 and §3.3; [ADR 0020](../../adr/0020-system-workers-treated-as-agent.md).

**How to read a point.** *Today* is the code at fu-hr-leave's tip `bfa8964db`; lines move at its merge, so go by the names. *Decided* is what a document already settles. Every choice of this draft is marked **(the lead confirms it)**. What only the owner or HR can decide is a numbered question at the end of the Brief.

**What waits for an answer:** points 1 to 4 (cancelling approved leave) are written for the recommended answers to questions 1 to 4, and are not built before the owner has answered them. Points 5 to 7 need no answer. If the answers are late, the lead can start the lane with points 5 to 7 only.

### What an approved leave has already touched

| Where | Today | What a cancellation does | Never rewritten |
|---|---|---|---|
| The request | `leave_requests`, state `approved`, with who approved it, when and their note | changes the state or the last day, and records who, when and why beside the approval | who approved it, when and their note |
| The balance | one `use` movement of minus the days, once per request (`leave_balances_use_unique`) | adds a movement that gives days back (point 2) | the `use` row: `leave_balances` is append-only |
| Attendance | nothing is stored. Each day is decided when it is read, leave first (`classifyAttendanceDay()`, `packages/domain/src/hr/attendance-day.ts:205`) | the days are decided afresh at the next read (point 3) | check-ins and corrections; they stay as recorded |
| A salary sheet | a version's lines are frozen (`salary_sheet_lines`); the month's check names people changed since that version (`packages/domain/src/queries/hr/salary-sheets.ts:456`) | nothing by itself. The check names the person, and HR makes the next version with a reason | every version, and its file |
| Pay | the BOS holds no "paid" state for salaries; the CA pays from the sheet | nothing; HR tells the CA through the next version | |
| Incentives | read neither leave nor attendance (searched: no use) | nothing | |
| The visit board | `unavailability` rows linked to the request, written by the worker after approval | the worker removes or shortens them (point 4) | |
| Visits | a visit on those days shows a clash, worked out at each read; one booked over leave keeps its `override_reason` | the clash goes. A visit moved because of the leave is **not** moved back: nothing records why it moved | the visits, and `override_reason` |
| Times offered to customers | `app.visit_offer_busy()` leaves out the days away | the days are offered again once the rows are gone | |
| Notices | none is sent for any step of leave | none (question 6) | |
| The audit trail | one row per step | new rows only | every earlier row |
| A person's copy of their data | `app.privacy_export_records()` gives the leave with its dates, days, state and notes, and the time away | also gives the cancellation's day and reason (point 1.6) | copies already made |

### 1. HR cancels approved leave
**Today:** `approved` is final in the machine (`packages/domain/src/state-machines/machines/leave-request.ts:47`), `cancel` leaves only `requested` (`:83`), and `app.leave_requests_guard()` refuses any change of state after a decision ("already decided"). No column grant lets the application change the last day or the days.

**Decided:** "cancel only while it waits" (design §6.4); HR1 recorded, as its own assumption, that approved leave is not cancelled and HR corrects the balance by hand. This slice changes that line. Nothing says who may cancel or until when: the question is open in the [push plan](push-plan.md) §4, question 1.

**After:**
1. **One new command, `hr.leave.withdraw`** (the lead confirms the name). People only, `hr.employee.write` at `all`: HR Admin and the Executive, as question 1 recommends. Input: the request, `lastDayKept` (a date, or null to cancel it all), `seenToDate` (the last day the screen showed) and a reason, which is required.
2. **Two machine events** (the lead confirms it): `withdraw`, `approved` to `cancelled`; and `shorten`, `approved` to `approved`, as a visit's move does. `approved` stops being final. The machine writes its time to `decided_at` today (`:48`); these two write the new column instead, so the approval's time stays. The generated `docs/state-machines/leave-request.md` and the counts in `docs/state-machines/readme.md` change; no other machine does.
3. **Never one's own leave** (the lead confirms it). It mirrors `leave_own_decision`: HR's own leave is cancelled by another HR Admin or the Executive. A company with one HR Admin always has the Executive. The limit is approval's own: a record with no sign-in is nobody's "own".
4. **Only from the end** (the lead confirms it). A leave is one unbroken span, so it is cancelled whole or after a last day kept. To free days in its middle or at its start, HR cancels it whole and asks again, and an approver decides; two approved parts from one request would need a second approval nobody gave.
5. **The approval stays as it was** (the lead confirms it). New columns on `leave_requests` hold who cancelled, when, why, and the last day as approved. Shortening moves `to_date` and `days`, so every reader (attendance, the salary sheet, the overlap rule, the board) is right without a change of its own. The alternative, a second "effective" last day, leaves every reader to remember it.
6. **The database holds the same rules** for any write: the guard is redefined from `main`'s latest body, and allows a change of the last day or the days only in `shorten`, only earlier, only by a holder of `hr.employee.write:all` and never on one's own leave; the new columns are set only with those two events. The new columns are also classified in `PRIVACY_COVERAGE` and added to the person's copy.
7. **The word on screen** (the lead confirms it): "Taken back" for a request that was never approved, "Cancelled" for approved leave. The stored state is `cancelled` for both; the new columns tell them apart.
8. **A person who has left** (the lead confirms it): HR may still cancel days, although `hr.leave.request` refuses such a person. Otherwise their time away stands on the board of every company they still work for. Marking a person as left cancels nothing by itself, as today; the end of employment is HR's step.

**Shown by:** a whole and a shortened leave with their rows before and after; a refusal for each other role, for one's own leave, for a rejected, waiting or already cancelled request, for a last day kept that is before the first day, or not earlier than the present last day; the same refusals by a direct write as `app_user`.

### 2. The balance
**Today:** `approveLeave` writes the `use` (`packages/domain/src/commands/hr/leave.ts:285`). `leave_balances` knows `grant`, `use` and `adjust`; only a `use` may name a request (`leave_balances_source_check`). HR can give days back only with `hr.leave.adjust`, which names no leave and checks nothing against it, so days can be given back twice.

**Decided:** a balance is the sum of its movements, never stored, and the movements are append-only (DATABASE §5 and §6.8); an approved leave reduces the balance (PRD HR-02); leave days are the working days by the person's shift and the holidays (design §6.4). Whether the days go back is question 3.

**After:**
1. **A fourth kind, `return`,** shown as "Days given back" (the lead confirms it): above zero, naming the request, with the reason. Several may stand for one request (shortened, then cancelled). The alternative is an `adjust` written by the command: no new kind, but the link to the leave is lost and the database cannot stop a second one.
2. **The database holds the sum** (the lead confirms it): after a `return`, the request's `use` and `return` rows add up to minus the days that still stand, and to 0 once it is cancelled. A row policy on `leave_balances` cannot read `leave_balances`, so this is an insert trigger with a narrow definer.
3. **How many days go back** (the lead confirms it). Whole: exactly what is still taken, never a new count, so a holiday added since approval cannot leave a day behind. Shortened: the working days after the last day kept, by `countLeaveDays()` with the shift and holidays as they stand now; the days that stay are the old number less these.
   - If that would leave nothing, it is refused with "cancel it all instead".
   - If only days off were cancelled, the leave gets shorter and no movement is written.
4. **No year is involved.** `days_per_year` and `carries_forward` are recorded, but nothing lapses or carries days yet (HR-2), so days given back in January for December's leave simply count.

**Shown by:** the balance before approval, after it, after a shortening and after the cancellation, equal at both ends; a holiday and a changed shift between approval and cancellation; a second `return` refused, by command and by direct write; the existing `grant`, `use` and `adjust` tests unchanged.

### 3. Attendance and the salary sheet
**Today:** the days on leave are read afresh from approved requests, through `app.attendance_leave_days()` (`packages/domain/src/hr/attendance-load.ts:242`), and for the sheet with whether the type is paid (`packages/domain/src/queries/hr/salary-sheets.ts:185`). A correction on a day of leave is refused (`packages/domain/src/commands/hr/regularisations.ts:156`).

**Decided:** a day is decided only by `classifyAttendanceDay()`, at each read, and approved leave comes before a holiday, a day off and check-ins, with the mark "worked on a day off" (§7.4). A sheet's version never changes, and a later one carries its reason (§9.1).

**After:** no code of attendance or of the sheet changes. A cancelled day that has passed becomes what its check-ins say: present, late, a half day, or absent with none. With the leave gone, a correction may be asked for that day, which is refused while it stands (`regularisation_day_off`); one approved before the leave counts again.
1. **A month whose sheet is made** (the lead confirms it, under question 2): HR may cancel, the question names each such month before HR confirms, and the answer links to it. The slice never makes a version by itself: the sheet goes to the CA, and `hr.export` is its own permission.
2. **A leave across two months** needs nothing more: each month's sheet counts its own days. Only the months with a cancelled day are named.
3. **A sheet made at the same moment** holds the days as they were when it was read. Its check then names the person, which is the existing way back; no lock is added.

**Shown by:** a past day with and without a check-in, before and after; a sheet's version read again byte for byte the same after a cancellation, its check naming the person, and the next version with the new days; paid and unpaid leave types; a leave across a month's end with one sheet made.

### 4. The time away on the visit board
**Today:** the worker's command (`packages/domain/src/commands/projects/leave-unavailability.ts:38`) calls `app.record_leave_unavailability()`, which only adds rows. `app.unavailability_guard()` refuses a person's removal of an approved leave's row (`unavailability_approved_leave`) and every removal by the platform. fu-hr-leave leaves that to this slice.

**Decided:** the board follows HR's record, nobody removes such a row by hand, and a visit is not moved for it (§6.4). Only the platform's `projects.unavailability.process` writes it (SECURITY §3.3, ADR 0020).

**After:**
1. **One definer that makes the rows equal the leave** (the lead confirms it), in place of the one that adds: it reads the request, the person's present sign-in and the days, and adds, removes or replaces rows so that they match, none when the leave is not approved. Run twice, or for events in the wrong order, it ends the same. It returns what it added and removed, for the audit row.
2. **A new event, `hr.leave.changed`** (the lead confirms it), with ids only, from `withdraw` and `shorten`. `hr.leave.approved` stays as it is; both workers call the one command. `projects.unavailability.record_leave` keeps its name, with its Activity log words widened to "Time away updated for leave".
3. **Its locks:** the request row, in a mode that two runs cannot share, then the people's schedules in the order `lockPeople()` takes them, so a visit booked at that moment is checked against one truth.
4. **The guard is widened by one case:** the platform, holding that permission, removes a row that names a leave. A person still cannot, and the platform still cannot remove a row recorded by hand.
5. **A visit is not moved back,** and the question HR confirms says so (the lead confirms it).

**Shown by:** rows after a whole cancellation, a shortening, a leave over 90 days shortened across a stretch, and days recorded by hand that stay; the cancellation's event delivered before the approval's; each delivered twice; the clash and the free times before and after; the booking race.

### 5. HR takes back a waiting request on screen (finding 5)
**Today:** HR asks for a person on `/hr/people/[id]`, whose list of requests has no action (`apps/web/src/components/hr/person-screen.tsx:139`). Take back exists only on `/hr/leave`, for the caller's own records (`leave-screen.tsx:106`, `getLeaveScreen()`). `hr.leave.cancel` lets only the person who asked, or whose leave it is, do so (`askedByCaller`).

**Decided:** nothing more than "cancel only while it waits".

**After:**
1. **Take back on the person's page,** on a waiting request the caller may take back. The read answers `canTakeBack` for each request, never who asked (the lead confirms it).
2. **Any HR Admin or Executive may take back a request HR made** for the person (asked by someone other than the person), not only the colleague who typed it (the lead confirms it). Otherwise a request typed by someone now away can only be turned down. The machine's guard and the database's both change. A request the person made stays theirs to take back, or an approver's to turn down.
3. **It asks first,** as taking back cannot be undone (the lead confirms it). `/hr/leave` stays as it is: vs-people adds the question there.

**Shown by:** the four callers (who asked; another HR Admin; an Executive; a Team Lead) on a request by HR and on one by the person; the button only where the command would pass; approve and take back at the same moment.

### 6. A sign-in linked late or corrected (finding 4)
**Today:** `hr.employee.update` changes `user_id` and emits nothing (`packages/domain/src/commands/hr/employees.ts:203`). Linked late: leave already approved never reaches the board. Corrected: the rows stay on the wrong person, even when the event is delivered again.

**Decided:** the time away is the person's, "for a person who signs in" (§6.4). The gap is a fault, not a choice.

**After:**
1. **`hr.employee.update` emits `hr.employee.sign_in_changed`,** with the employee's id only, when the sign-in changes and not otherwise (the lead confirms it). A worker runs point 4's definer for each approved leave of that record, through a second one that takes the employee.
2. **Past leave too** (the lead confirms it): the rows are another person's data on the wrong record, and one rule with no date is the simplest to prove. Taking a sign-in away removes the rows.
3. **Not covered** (the lead confirms it): a role in the company given or taken later, as sign-ins are already checked for one when they are linked.

**Shown by:** linked late; corrected from one person to another (rows leave the first and reach the second, both boards read); taken away; an update of another field emits nothing; approval and link at the same moment, in both orders.

### 6a. Two more decisions of the owner, 23-12-2026
1. **The visit board shows the leave only of people who go on visits.** Point 4's definer writes rows for a person only when the visit schedule may give them a visit, by the rule the board itself uses to list engineers and crews, and takes them away when that ends; the rows of everybody else are removed by the same definer, in this slice's migration or its first run. A scheduler reads no leave date of an Accounts person, by any read: a test for each role.
2. **Leave that HR asks for on behalf of someone is approved by a second person.** Whoever typed the request cannot approve it, in the machine, the command and the database; any other person who may approve it can, and the Executive where there is no other. The refusal says who can. An Executive who typed it needs another approver too, unless they are the only person in the company who may approve: then they may, and the audit row says so.

**Shown by:** each role with leave in each company; a Field Engineer who changes role; HR's request approved by the same person, another HR Admin, a Team Lead, the General Manager, the Executive.

### 7. The screens
- On the person's page, an approved leave the caller may cancel offers **Cancel leave**; a waiting one, **Take back**. HR sees both only with `hr.employee.write:all`.
- The dialog asks "All of it" or "The days after" a date, and a reason. Before HR confirms, it says the days given back and the balance after, the months with a salary sheet, and that visits moved for this leave stay where they are. The figures come from a read that uses the command's own function.
- The page has 0.9 kB of its budget left (246.1 of 247 kB) until fu-page-weight merges, so each dialog is a lazy module and no limit is raised.
- Words: `apps/web/messages/en.json`, with a sentence for each new reason; the help pages `hr-people`, `hr-leave`, `projects-schedule` and `hr-salary-sheets`, one line each.

### Races and edges

| Case | What happens | Held by |
|---|---|---|
| Two people cancel at once | the second is told the leave has changed | the row's lock, then the machine; `seenToDate` for two shortenings |
| The same press twice | one cancellation, one movement | the idempotency key |
| The person takes back while an approver approves | one wins, the other is told it is decided | the row's lock |
| The person's own cancel beside HR's | theirs works only on a waiting request, so they never compete on an approved one | the machine |
| Cancelled on its own day | today's leave ends or stays, as `lastDayKept` says; question 4 | the command's day in India, tested at 23:59 and 00:00 |
| Half taken | the days taken stay leave and the rest is cancelled | `shorten` |
| New leave asked for on days being cancelled | refused until the cancellation commits, then allowed | `leave_requests_no_overlap` |
| A person who moved between companies | they have a record in each. Leave stays with the company that approved it, and HR cancels it there | the company of the request |
| The wrong company | "not found", with nothing said about the leave | `lockRequest()`: `leave_request_missing`, `config_company_scope` |
| An assistant, the workers or a voice session | refused | `peopleOnly`, and the guard |

### Early check: commit these first, with their tests, and stop
1. Schema and migrations: the new columns, the `return` kind and its trigger, the guard of requests, the guard and definer of the time away, the person's copy of their data.
2. The machine; `hr.leave.withdraw`; the wider `hr.leave.cancel`; the two events, their workers, and `hr.employee.update`'s event.
3. These tests before the rest: the balance equal at both ends; a direct write refused for each rule; a sheet's version unchanged; the time away after each order of events; the two-connection races above.

Then `report: fu-leave-cancel early check`. No screen before the lead's answer.

### Tests
| Kind | File |
|---|---|
| Machine and count | `packages/domain/src/state-machines/machines.test.ts`; a unit test beside the new pure function |
| Commands | `packages/domain/tests/commands/hr.test.ts`, `packages/domain/tests/commands/leave-unavailability.test.ts`, `packages/domain/tests/commands/salary-sheets.test.ts`, `packages/domain/tests/commands/attendance-review.test.ts` |
| Reads | `packages/domain/tests/queries/hr.test.ts`, `packages/domain/tests/queries/reader-parity.test.ts` |
| Database | `packages/db/tests/security/hr.test.ts`, `packages/db/tests/security/schedule.test.ts`, `enum-sync.test.ts`, `grants.test.ts` and `privacy-coverage.test.ts` beside them |
| Web | `apps/web/tests/leave-approved-event.test.ts` and one for the new events (new); `apps/web/src/components/hr/person-screen.test.tsx` |
| Journey | `apps/web/e2e/hr.spec.ts`: HR shortens an approved leave and the balance shows it; HR takes back a request made for a person |

### Files owned
- **Database:** `packages/db/src/schema/hr.ts` (`leave_requests`, `leave_balances`), new migrations, `packages/db/src/testing/phase5.ts`, `packages/db/src/testing/privacy-subjects.ts`.
- **Contracts:** `packages/contracts/src/hr/leave.ts`, `packages/contracts/src/hr/enums.ts`, `packages/contracts/src/hr/screens.ts`; lines in `packages/contracts/src/events/catalogue.ts` and `packages/contracts/src/privacy/coverage.ts`.
- **Domain:** `packages/domain/src/commands/hr/leave.ts`, `packages/domain/src/commands/hr/employees.ts` (the event only), `packages/domain/src/commands/projects/leave-unavailability.ts`, `packages/domain/src/state-machines/machines/leave-request.ts`, `packages/domain/src/queries/hr/hr.ts` (`requestRows()` and the new read), `packages/domain/src/hr/rows.ts`, `packages/domain/src/hr/leave-days.ts`, `packages/domain/src/privacy/export.ts` (the leave columns), the registry's line.
- **Web:** `apps/web/src/actions/hr.ts`, `apps/web/src/workers/projects/leave-approved-event.ts`, new workers beside it, `apps/web/src/workers/events/registry.ts` (lines), `apps/web/src/components/hr/person-screen.tsx` (the actions column), new `apps/web/src/components/hr/cancel-leave-dialog.tsx` and `apps/web/src/components/hr/take-back-dialog.tsx`, lines in `apps/web/src/screens/audit.ts`, `apps/web/src/screens/contract-values.ts` and `apps/web/src/components/activity/activity-details.tsx`, the four help pages.
- **Documents:** design §6.4's lines, DATABASE §4.1, §6.6 and §6.8, SECURITY §3.2, §3.3 and the scheduling board paragraph; `docs/data/` and `docs/state-machines/`, generated.

### Do not touch
- `classifyAttendanceDay()`, `loadAttendanceDays()` and the salary sheet's code, definers and versions: this slice only tests them.
- `approveLeave`, `rejectLeave` and who may approve; `hr.leave.adjust`; how days are counted.
- Any visit, its clash rules, `lockPeople()`, `removeUnavailability` and the board's or away list's look.
- Any grant of a permission to a role; `app.platform_only_permissions()` (no new permission is needed).
- Half days, comp-off, carry-over, loss of pay, notices: HR-1 and HR-2 have not answered.
- Any AI agent's files.

### Files two slices want, for the lead to give to one

| File | Also wanted by | Proposed (the lead confirms it) |
|---|---|---|
| `components/hr/person-screen.tsx` | vs-people (part 2 of vs-money's brief), which redraws it | this slice first, with its dialogs in new files that vs-people keeps. If vs-people builds first, points 5 and 7 follow it |
| `components/hr/hr-text.ts` ("Cancelled" beside "Taken back") | vs-settings-people owns it | one added function, by agreement; else put it in `person-screen.tsx` |
| `queries/hr/hr.ts`, `contracts/src/hr/screens.ts`, `actions/hr.ts` | vs-people ("what stands behind them") | this slice adds; vs-people takes them in |
| `help/projects-schedule.md` | vs-visits, fu-projects-truth | one line, by whichever merges second |
| `components/screens/confirm-dialog.tsx` | fu-money-confirm and fu-settings-safety each create it | used here for Take back if one is on `main`; never a third |
| `e2e/hr.spec.ts` | fu-ci-journeys, fu-money-confirm | added cases only |
| `screens/contract-values.ts` | fu-page-weight moves the leave values to a file by area | follow it if it has merged |

#- **17:31 UTC:** the full security suite is running on `ce33e6a64`, on a fresh database: db 3611 passed; domain is running, then web.

## Review checklist
- For each row of "What an approved leave has already touched": before and after, by data, and nothing in its last column has changed.
- Add the balance up by hand for a leave shortened twice, then cancelled. Try to give one day back too many, by command and by SQL.
- Every role, both companies, one's own leave, a person with no sign-in, a person who has left.
- The redefined guards and `app.privacy_export_records()` start from `main`'s latest bodies; each earlier refusal still refuses.
- The definers: `search_path`, the permission check first, the company, execute revoked from `public` and `readonly_reporter`; nothing about the leave comes from the caller.
- Two connections for each race; no deadlock between a sync, a booking and an update of the employee.
- The day in India at midnight; a leave across a month and a year.
- The dialog says only what is true: the days, the balance, the sheets, the visits. The answer's figures match the preview's or say what changed.
- The reason a person reads in their copy, and what the audit row keeps of it.

### Questions for the owner or HR
**Answered by the owner, 23-12-2026: 1 (a), 2 (b), 3 (a), 4 (a).** 5 and 6 stay as written.

1. **Who may cancel approved leave?** (push plan §4, question 1)
   - (a) HR Admin and the Executive. **Recommended:** the lane's own scope, and one place to ask. Cost: a manager or the person must ask HR.
   - (b) Also the approver (the General Manager, or a Team Lead for their people). Cost: they can take back leave they granted, and cause changes to a salary sheet they cannot see.
   - (c) Also the person, for days still to come. Cost: days come back to the balance with nobody checking; a screen of its own on My leave.
2. **Until when?**
   - (a) Only days still to come. Simplest, and no salary sheet can change. Cost: a person who came to work during approved leave stays "On leave", and HR corrects the balance by hand while attendance stays wrong.
   - (b) Any day, in a month with a sheet too; HR then makes the sheet's next version for the CA. **Recommended:** nothing stays wrong. Cost: if the salary is already paid, HR and the CA settle the difference themselves, as the product does not know what was paid.
   - (c) Any day, but not in a month with a sheet. Cost: a mistake found after the sheet needs a correction outside the product.
3. **Do the days go back to the balance?**
   - (a) Yes, every cancelled working day. **Recommended.**
   - (b) Only when cancelled before the day; a later cancellation keeps the days taken. Cost: a person who worked that day loses it, unless HR adds it by hand.
4. **Cancelled on its own day: is today leave or a working day?**
   - (a) HR chooses the last day kept, today or yesterday. **Recommended:** HR knows whether the person came in. Cost: one choice more; a person who did not come in then shows as absent today.
   - (b) Today always stays leave. Cost: a person who came in after all loses the day.
5. **Someone worked part of a day of leave.** The product has no half day of leave (HR-2). Until HR decides, the day is wholly leave or wholly cancelled. Nothing is built for this.
6. **Is the person told?** No step of leave tells anyone today. Telling them of this one alone would be odd. The choice is a notice for every leave decision, a slice of its own, or none. Until then HR tells them.

### Questions for the lead
1. Start points 5 to 7 without the owner's answers, or keep the slice whole? Whole is one review and one redefinition of the guard; split brings findings 4 and 5 sooner.
2. Is this slice's screen built before vs-people (table above)? The push plan gives screens the visual build redraws no layout work before it; these are two buttons and two dialogs.
3. HR may ask for leave and approve it alone (open from fu-hr-leave). With this slice the same person can also cancel it. The audit trail names them each time; nothing here changes the rule.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-leave-cancel <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-leave-cancel blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Built beside you
**Must be on `main` first:** `fix/fu-hr-leave`. It brings the link between a leave and its time away, the guard and the definer this slice changes, the dialog where HR asks for leave, and findings 1, 4 and 5.

**Edits the same files; take each in when it merges:**

| Slice | Where you meet |
|---|---|
| `fix/fu-projects-truth` | `packages/db/src/schema/schedule.ts`, `schedule-shared.ts`, the schedule's suites and help page, the away list |
| `fix/fu-field-jobs` | `attendance-day.ts`, `attendance-load.ts`, `queries/hr/salary-sheets.ts`: you only test them, so run point 3's tests again after it |
| `fix/fu-money-confirm`, `fix/fu-settings-safety` | the shared question before a strong step; `hr.spec.ts`, `testing/phase5.ts`, the phase 5 design |
| `fix/fu-page-weight` | the leave contract values, `audit.ts`, the page budgets |
| `fix/fu-ci-journeys` | `hr.spec.ts` |
| `fix/fu-papers`, `fix/fu-voice-fallbacks`, `fix/fu-joined-customers` | the event catalogue, the event registry, the privacy lists, `testing/phase5.ts` |

No other open branch redefined `app.leave_requests_guard()`, `app.unavailability_guard()` or `app.privacy_export_records()` on 23-12-2026; look again when you start.

**Comes after:** vs-people and vs-visits build on this slice's reads and words. vs-money's brief says of approved leave being cancelled "No such step": the lead changes that line once this merges.

## Report

### State, 23-12-2026, seat 19, lane 680 (not the early check yet)
Points 1 to 6a below the screens are built. No screen has been changed. The code is as at `aa7164fed`; `2cda7bbf7` changes one test and one document. **It waits for a fresh database**, for one full security run on the present commit.

- **The full security suite ran on `aa7164fed`**, on a fresh database, every package, and **failed**: db 3611 passed; web 818 passed, 3 skipped; domain 2900 passed, 1 failed (`salary-sheets.test.ts`, "leave cancelled after the month's sheet was made": 3 paid leave days, 2 expected).
- **Its cause, a fault of the test:** the file works in a random year. That run's was 1983, whose 31 January is a Monday, so the leave from the last two working days of January ran Saturday, Sunday, Monday. A day off inside a leave is a day of leave on the sheet (design §7.4), so 3 is right, and the test had 2 fixed. It would have failed in the 12 years of its 43 in which 31 January is a Sunday or a Monday.
- **Proof:** the test as it was fails in 1955 (31 January a Monday) and passes in 1956 (a Tuesday). It now expects exactly the calendar days the leave has in the month, and passes for a 31 January on each of the seven weekdays (1946 to 1951 and 1954).
- **Seen on the way:** in the last two of those seven runs an older case of the file, "marks the person changed once a correction lands", failed. Each run adds its people to company 3, and from the sixth year on its person is past the first page of 50 that the case reads. One run on a fresh database has 7 people there. The case is unchanged.
- **The unit suites on `aa7164fed` failed too:** db's `permission-matrix.test.ts` could not read SECURITY §3.2, where an edit of mine had overwritten the grants row of `projects.unavailability.process` with the text meant for §3.3. Both rows are right in `2cda7bbf7`, and db's unit suite passes (209). Every other package passed: domain 4314, web 2077 with 1 skipped.
- **Passed on `aa7164fed`:** the whole repository's typecheck (12 of 12) and lint, format check, copy-lint, `pnpm build` and the page budgets (137 pages).

## Review checklist
- For each row of "What an approved leave has already touched": before and after, by data, and nothing in its last column has changed.
- Add the balance up by hand for a leave shortened twice, then cancelled. Try to give one day back too many, by command and by SQL.
- Every role, both companies, one's own leave, a person with no sign-in, a person who has left.
- The redefined guards and `app.privacy_export_records()` start from `main`'s latest bodies; each earlier refusal still refuses.
- The definers: `search_path`, the permission check first, the company, execute revoked from `public` and `readonly_reporter`; nothing about the leave comes from the caller.
- Two connections for each race; no deadlock between a sync, a booking and an update of the employee.
- The day in India at midnight; a leave across a month and a year.
- The dialog says only what is true: the days, the balance, the sheets, the visits. The answer's figures match the preview's or say what changed.
- The reason a person reads in their copy, and what the audit row keeps of it.

### Questions for the owner or HR
**Answered by the owner, 23-12-2026: 1 (a), 2 (b), 3 (a), 4 (a).** 5 and 6 stay as written.

1. **Who may cancel approved leave?** (push plan §4, question 1)
   - (a) HR Admin and the Executive. **Recommended:** the lane's own scope, and one place to ask. Cost: a manager or the person must ask HR.
   - (b) Also the approver (the General Manager, or a Team Lead for their people). Cost: they can take back leave they granted, and cause changes to a salary sheet they cannot see.
   - (c) Also the person, for days still to come. Cost: days come back to the balance with nobody checking; a screen of its own on My leave.
2. **Until when?**
   - (a) Only days still to come. Simplest, and no salary sheet can change. Cost: a person who came to work during approved leave stays "On leave", and HR corrects the balance by hand while attendance stays wrong.
   - (b) Any day, in a month with a sheet too; HR then makes the sheet's next version for the CA. **Recommended:** nothing stays wrong. Cost: if the salary is already paid, HR and the CA settle the difference themselves, as the product does not know what was paid.
   - (c) Any day, but not in a month with a sheet. Cost: a mistake found after the sheet needs a correction outside the product.
3. **Do the days go back to the balance?**
   - (a) Yes, every cancelled working day. **Recommended.**
   - (b) Only when cancelled before the day; a later cancellation keeps the days taken. Cost: a person who worked that day loses it, unless HR adds it by hand.
4. **Cancelled on its own day: is today leave or a working day?**
   - (a) HR chooses the last day kept, today or yesterday. **Recommended:** HR knows whether the person came in. Cost: one choice more; a person who did not come in then shows as absent today.
   - (b) Today always stays leave. Cost: a person who came in after all loses the day.
5. **Someone worked part of a day of leave.** The product has no half day of leave (HR-2). Until HR decides, the day is wholly leave or wholly cancelled. Nothing is built for this.
6. **Is the person told?** No step of leave tells anyone today. Telling them of this one alone would be odd. The choice is a notice for every leave decision, a slice of its own, or none. Until then HR tells them.

### Questions for the lead
1. Start points 5 to 7 without the owner's answers, or keep the slice whole? Whole is one review and one redefinition of the guard; split brings findings 4 and 5 sooner.
2. Is this slice's screen built before vs-people (table above)? The push plan gives screens the visual build redraws no layout work before it; these are two buttons and two dialogs.
3. HR may ask for leave and approve it alone (open from fu-hr-leave). With this slice the same person can also cancel it. The audit trail names them each time; nothing here changes the rule.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-leave-cancel <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-leave-cancel blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Built beside you
**Must be on `main` first:** `fix/fu-hr-leave`. It brings the link between a leave and its time away, the guard and the definer this slice changes, the dialog where HR asks for leave, and findings 1, 4 and 5.

**Edits the same files; take each in when it merges:**

| Slice | Where you meet |
|---|---|
| `fix/fu-projects-truth` | `packages/db/src/schema/schedule.ts`, `schedule-shared.ts`, the schedule's suites and help page, the away list |
| `fix/fu-field-jobs` | `attendance-day.ts`, `attendance-load.ts`, `queries/hr/salary-sheets.ts`: you only test them, so run point 3's tests again after it |
| `fix/fu-money-confirm`, `fix/fu-settings-safety` | the shared question before a strong step; `hr.spec.ts`, `testing/phase5.ts`, the phase 5 design |
| `fix/fu-page-weight` | the leave contract values, `audit.ts`, the page budgets |
| `fix/fu-ci-journeys` | `hr.spec.ts` |
| `fix/fu-papers`, `fix/fu-voice-fallbacks`, `fix/fu-joined-customers` | the event catalogue, the event registry, the privacy lists, `testing/phase5.ts` |

No other open branch redefined `app.leave_requests_guard()`, `app.unavailability_guard()` or `app.privacy_export_records()` on 23-12-2026; look again when you start.

**Comes after:** vs-people and vs-visits build on this slice's reads and words. vs-money's brief says of approved leave being cancelled "No such step": the lead changes that line once this merges.

## Report

### State, 23-12-2026, seat 19, lane 680 (not the early check yet)
Points 1 to 6a below the screens are built and pushed at `aa7164fed`. No screen has been changed.

- **The full security suite ran on `aa7164fed`**, on a fresh database, every package, and **failed**: db 3611 passed; web 818 passed, 3 skipped; domain 2900 passed, 1 failed.
- **The failure:** `packages/domain/tests/commands/salary-sheets.test.ts`, "leave cancelled after the month's sheet was made", 3 paid leave days where the test expects 2. Probable cause, still to be proven: the file works in a random year, and my test counts on no Sunday lying between the last two working days of January. A Sunday inside a leave is a day of leave on the sheet (design §7.4: leave comes before a day off), so the sheet would be right and the fixed number in the test wrong.
- **Running on `aa7164fed`:** the whole repository's typecheck, lint, format check, copy-lint and unit suites. The test is not touched until they end.
- **Then:** prove the cause for each weekday the month can end on, correct the test without loosening it, and ask for a fresh database for a full run on the corrected commit.

## Review
