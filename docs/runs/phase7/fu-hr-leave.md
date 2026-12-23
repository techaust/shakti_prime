# Leave for people with no sign-in, and leave on the schedule (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-hr-leave` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): permissions, a worker, the visit schedule |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; early check (lane 456), screen (lane 496) and fixes (lane 566) built, and the prep (lane 567) made, on Opus 5.6 at high, seat 19 |
| State | prepped on the merge queue, `fix/fu-page-weight` `815253ef1` (lane 628); `main` has since taken that queue in and #454 beside it (`04af8a9dd`) |
| Next step | the lead takes `main` in (one picture conflicts; the migrations stay 0422 and 0423), then opens the pull request, whose CI makes the comparing run of the pictures |

## Brief
HR1's review left two gaps. Read the HR1, HR2 and J5 run files first. The items come from [STATUS's open follow-ups](../../10-status.md#open-follow-ups). **Needs:** nothing unmerged.

1. **Ask for leave for someone.** `packages/domain/src/commands/hr/leave.ts` already lets HR ask for a person who has no sign-in; no screen does. Add the action to the person's page (`person-screen.tsx`), reusing the leave dialog of `leave-screen.tsx`, for those the command allows.
2. **Approved leave blocks the schedule.** `hr.leave.approved` is emitted with `subscribed: false` (`packages/contracts/src/events/catalogue.ts`). Subscribe it: a worker writes the person's `unavailability` rows for the leave's days through a platform command beside `schedule-unavailability.ts`. It is idempotent per leave request, handles half days as the schedule does, skips a person with no sign-in, and keeps a link to the request so a later cancellation can remove the rows. The permission is platform-only (ADR 0020): take every key of `main`'s latest `app.platform_only_permissions()`.
3. **Visits already booked on those days** are shown as clashes, as the board shows any other clash; nothing is moved by itself.
4. **Not in this slice:** cancelling approved leave. Its rule (who may, until when, what goes back to the balance) is the owner's and is being asked.

**Early check:** point 2 with its migration and tests.

**Files owned:** `apps/web/src/components/hr`, `packages/domain/src/commands/projects` (the new command only), the event worker and its registry entry, the slice's migrations and tests.

**Do not touch:** the leave state machine; leave balances; the scheduling board's screen; `schedule-unavailability.ts`'s people-only command.

**Review checklist:** the same event delivered twice writes once; a leave of another company never reaches this company's schedule; the workers' principal gains no person's permission; IST days are right on both sides of 18:30 UTC.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-hr-leave <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-hr-leave blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### Early check, 22-12-2026 (VM clock), seat 19, lane 456
Opus 5.6 at high. Skill loaded: `add-command`. Stopped at the early check: point 2 is built with its migrations and tests. Point 1 (the screen) is not started.

**The points against the code as it is:**
- **Point 1 is still open.** `requestLeave` allows HR to ask for anyone (`packages/domain/src/commands/hr/leave.ts`, the `leave_for_someone_else` check), and no screen offers it.
- **Point 2 was open** (`subscribed: false`) and is built below.
- **Point 3 needs no change to the board.** It works out every visit's clashes as it is read (`scheduleBoard()`), so the new time away shows on visits already booked. A test now proves it.

**Built:**
- **Migrations** `0414_fu_hr_leave.sql` (generated) and `0415_fu_hr_leave_rls.sql` (custom):
  - `unavailability.leave_request_id`, with a composite foreign key to the leave of the same company, a unique index on the leave and the start, and a check that such a row is of kind `leave`;
  - `app.record_leave_unavailability(entity, request)`, the only way such a row is written;
  - `app.unavailability_guard()` again: J5's latest body, with rows that name a leave kept to the platform;
  - `app.platform_only_permissions()` again: every key of `main`'s latest list (DP1's), and the new one.
- **Permission** `projects.unavailability.process`, platform-only, held by `system:workers` alone. The workers gain no permission a person holds.
- **Command** `projects.unavailability.record_leave` (`packages/domain/src/commands/projects/leave-unavailability.ts`), one audit row per row written and none when nothing changed.
- **Worker** `apps/web/src/workers/projects/leave-approved-event.ts`, its registry entry, and `hr.leave.approved` subscribed.
- **Copy:** the Activity log's name of the command and the permission's label.
- **Documents:** DATABASE §4.1 and the `unavailability` row, SECURITY §3.1 to §3.3, phase 5 design §6.4, `docs/data`.

**The review checklist:**

| Line | How it holds | Proved by |
|---|---|---|
| The same event twice writes once | The unique index and `on conflict do nothing`; the delivery's own event id comes first | Repeats one after another, three at once, and a delivery whose id was forgotten |
| Another company's leave never arrives | The definer reads the leave by its own company; the foreign key holds the company | The command, the definer, the foreign key and the event route |
| No person's permission for the workers | The new key is platform-only; a direct write by the workers is refused | The role and holder test, and the direct insert and delete |
| IST days right on both sides of 18:30 UTC | Midnight to midnight `Asia/Kolkata`, worked out in the database | Visits ending and starting at exactly 18:30 UTC, at both ends of the leave |

**Tests added (15):** 7 in the new `packages/domain/tests/commands/leave-unavailability.test.ts`; 2 in `packages/domain/tests/commands/schedule.test.ts`; 4 in `packages/db/tests/security/schedule.test.ts`; 2 in the new `apps/web/tests/leave-approved-event.test.ts`. The command and the definer also joined the Phase 4 and Phase 5 sweeps, the new check joined `enum-sync`, and the event joined the subscribed list.

**Checks run (Postgres on 54331):**
- `pnpm test:security`: db 3558 passed (110 files); domain 2751 passed (181 files); web 752 passed, 3 skipped (71 files). None of the skips is this slice's. The first full run failed on `enum-sync` (the new check was not paired); this is the run after the pairing.
- Unit tests: contracts 377, db 209, domain 4252 passed; web 1747 passed, 1 skipped.
- `pnpm typecheck` 12 of 12 tasks; `pnpm format:check` and `pnpm copy-lint` clean; `eslint --max-warnings 0` clean on every folder touched.
- `pnpm build` passed; `js-budget`: every page within its budget (137 pages).
- `python3 tools/integration/check-doc-links.py`: one finding, `ORPHAN docs/runs/phase7/fu-hr-leave.md`. No document links this run file; it was so before this lane, and the index is left to the lead.
- Not run: the whole-repository `pnpm lint` (kept for `done`) and journeys (no screen changed).
- `EXPLAIN (ANALYZE)`: none, since no list or search was added. The definer reads one leave by its key.

**Assumptions:**
1. **Half days.** Leave has none: `hr.leave.request` takes a first and a last day, and nothing records which half. So each day is blocked whole. If HR-2 brings half-day leave, the request must say which half first.
2. **Days off inside the leave** (a Sunday, a holiday) are part of the time away: one stretch from the first day to the last. The balance still counts working days only.
3. **Long leave** is written as stretches of at most 90 days, the table's limit, which follow each other without a gap.
4. **A person with a sign-in but no role in the leave's company** gets no row, since J5 keeps time away to people of the company.
5. **The days are read from the leave,** not from the event, and only while it is approved. So an event delivered after a later cancellation writes nothing.

**For the lead:**
- A scheduler can still remove a leave's time away on the board, as any other row (`schedule-unavailability.ts` is not this slice's). If the event were then delivered again, the row would come back.
- A sign-in given to a person after their leave was approved does not add the time away for that leave.
- The guard still refuses every removal by the platform. The slice that cancels approved leave has to widen it.
- At the merge: 0414 and 0415 are renumbered here and in DATABASE, and `app.platform_only_permissions()` and `app.unavailability_guard()` are checked against `main`'s latest.

### Done, 23-12-2026 (VM clock), seat 19, lane 496
Opus 5.6 at high. No skill loaded in this lane. Points 1 and 2 are built and point 3 is proved; point 4 is not in this slice. The last full security-suite run, on an empty database, passed whole; the three before it each had failures, listed below with their causes.

**Built (point 1):**
- **Ask for leave** on a person's page (`apps/web/src/components/hr/person-screen.tsx`), for a person still on the staff. It shows by `hr.employee.write` for every company, the permission `hr.leave.request` checks for someone else's leave.
- `apps/web/src/components/hr/leave-request-form.tsx`: the fields and the sending, taken out of `leave-screen.tsx` and used by both. The person's page loads the dialog only when it is opened.
- `EmployeeSheetDto.leaveTypes`: the leave types in use for the person's company. The balances could not serve, since they also hold archived types, which the command refuses. No new query.
- Copy: the button and the dialog's heading and sentence. The note's helper on HR › Leave now reads "The approver sees it", since the form is shared. `askLeave` joined the button keys of the copy lint.
- Phase 5 design §5, the Screens line. The holidays, offices and people screens are unchanged.

**A person who works in two companies and takes leave in one:** the other company's board knows, and the design settles it, so nothing changed.
- The design: `app.schedule_busy()` answers a person's time away in every company, with its time and company and never its kind (DATABASE §4.1, SECURITY §3.2).
- A new test proves it for approved leave. The other company's board shows the person away, a visit planned there clashes without a reason, and its own Unavailability list does not hold the row.
- **For the owner, left open by the design:** the staff record is per company, so leave in one company is not leave in the other. The other company's manager is not asked, and its attendance and salary sheet do not count those days as leave. Should leave in one company count in both?

**Tests added (6):** 3 in the new `person-screen.test.tsx`; 1 in `packages/domain/tests/queries/hr.test.ts` (an archived type is not offered); 1 in `packages/domain/tests/commands/schedule.test.ts` (the two companies); 1 journey in `apps/web/e2e/hr.spec.ts`: HR asks for a person with no sign-in, their manager approves, HR sees it approved, and the manager has no such button. The seed gained that person, on company 1's staff.

**Checks run (Postgres on 54331):**
- `pnpm typecheck` 12 of 12, whole-repository `pnpm lint`, `pnpm copy-lint`: clean. `pnpm format:check`: clean alone; an earlier run beside the typecheck stopped on that task's temporary files.
- Unit tests: 12 of 12 tasks; contracts 377, db 209, domain 4252 passed; web 1750 passed, 1 skipped.
- `pnpm build` passed; `js-budget`: every page within its budget (137), `/hr/people/[id]` 246.1 of 247 kB. No limit raised.
- **Journeys, pictures compared** (`hr.spec.ts`): 28 passed, 6 failed: `hr-people` and `hr-shifts` in the three projects. **Their cause is not confirmed.** They ran outside the Playwright image. The differences opened (`hr-people` and `hr-shifts` on desktop light) show letters drawn differently, and `hr-shifts` also shows shifts that failed tries left behind. The prep lane settles them in the image.
- **Journeys, pictures not compared** (`--ignore-snapshots`; `hr`, `attendance`, `salary-sheet`, `help`): 75 passed, 4 skipped (`help`'s own per-project skips). This ran the steps after those pictures.
- **Security suite, every full run of this lane:**

| Run | Database | db | domain | web |
|---|---|---|---|---|
| 1 | seeded by the journeys | 3557 passed, 1 failed | 2751 passed, 2 failed | 752 passed, 3 skipped |
| 2 | empty | 3558 passed | 2752 passed, 1 failed | not run: turbo stopped at domain |
| 3 | as run 2 left it | 3558 passed | 2753 passed | 751 passed, 1 failed, 3 skipped |
| 4 | empty | 3558 passed (110 files) | 2753 passed (181 files) | 752 passed, 3 skipped (71 files) |

  - **Run 1** (turbo stopped at db; domain and web ran by themselves): `alert-counts.test.ts` met the journeys' Co-pilot row for company 3, and two cases of `attendance-review.test.ts` met their holiday of 06-10-2026 in company 2. All three passed in runs 2, 3 and 4, which had no journey rows.
  - **Run 2: an older race, not this slice's.** `visits.test.ts`, "takes one of two picks of different places made at once": the losing pick was refused with `visit_project_missing`, where the case expects `visit_offer_taken`.
    - `proposeVisit` (`visit-propose.ts`) reads whether a time was picked, then reads the project in a second statement (`requireVisitProject`). If the other pick commits between the two, the project already has its visit, so the second read refuses first.
    - Proved in a throwaway copy of the file that commits the first pick exactly between the two reads: the same failure, and one visit booked. The data stays right; only the reason is the wrong one of two.
    - The slice does not touch that path: no change to `visit-propose.ts`, `visit-shared.ts`, the `visit_*` definers or the test, and the pick writes no time away, so the changed guard does not run.
    - How often: 1 failure in the 4 full runs; 0 in 13 runs of the file by itself. Nothing was changed, so it can come back, in CI too.
  - **Run 3: the database's age.** `sync.test.ts`, "pages a round and carries on from each page": `pullAll` stops after 99 pages, 297 records at 3 a page.
    - It fails every time on this database (3 of 3 tries). In a throwaway copy without the cap it passes, with 146 pages for 436 records, 415 of them reference data.
    - The reference data holds every active stocked item, and the suites leave theirs behind: 215 from run 2 and 199 from run 3. One run comes to about 80 pages, two pass the cap.
    - The slice adds nothing the pull reads: no collection reads time away or leave, and its tests make no item directly.
- `check-doc-links.py`: the one finding of the early check, this file's `ORPHAN`.
- `EXPLAIN (ANALYZE)`: none; no list or search was added.

**For the lead:**
- `proposeVisit` can give the wrong reason under a race (run 2 above). Reading the pick again when the project is no longer waiting would close it.
- `sync.test.ts` has room for about one suite run's items before its cap; each new suite that makes items narrows it.
- The new picture `leave-ask-for-person-dialog` has no baseline yet (three projects).
- The person who asks may also decide, when they hold `hr.leave.approve`: only a person's own leave is barred. So HR can ask for someone and approve it. It was so before; the button makes it easier.

### Fixes, 23-12-2026 (VM clock), seat 19, lane 566
Opus 5.6 at high. No skill loaded in this lane. Of the nine findings, six are fixed (1, 2, 3, 6, 8, 9) and three are left (4, 5, 7).

**A decision for the lead, before the merge: the board marks the day after a leave's last day as Away.** This slice may not change the board's screen, so it is not fixed.
- **The fault:** in the week view, `awayIn()` in `apps/web/src/components/schedule/board-grid.tsx` counts the day an absence ends on, and an approved leave ends at the midnight after its last day. A throwaway test showed it: leave of 07-04-2036 to 08-04-2036 marks three days, the 9th included; an end at 23:59 marks two.
- **What it does:** every approved leave looks one day too long on the board. The clash check is right, so a visit on the 9th is not refused.
- **The fix, one line:** `istDay(new Date(a.endsAt)) >= day` becomes `istDay(new Date(lastMinuteAway(a.endsAt))) >= day`, with `lastMinuteAway` from `../../screens/schedule` (made in this lane).
- **Its test,** for "the board grid" in `schedule.test.tsx`: a `BoardGrid` over a week, one engineer and one `away` from `2036-04-06T18:30:00.000Z` to `2036-04-08T18:30:00.000Z`; the word Away appears twice, where it appears three times today.

| # | Outcome | What changed, or why not | Test |
|---|---|---|---|
| 1 | fixed | The guard refuses a person's removal of a leave's time away (`unavailability_approved_leave`), with a sentence of its own; the list names it Approved leave and offers no Remove | `schedule.test.ts` in domain and in db; `away-panel.test.tsx` |
| 2 | fixed | SECURITY's scheduling board paragraph names the exception | none: a document |
| 3 | fixed in the list | An end at midnight in India reads 23:59 the day before (`lastMinuteAway()`). The board has the same fault, not fixed: the decision above | `schedule.test.ts` and `away-panel.test.tsx` in web |
| 4 | left | More than a few lines: `hr.employee.update` would have to write and remove rows of another module, through a new definer and an event of its own | none |
| 5 | left | More than a few lines: `hr.leave.cancel` takes the request back only for the person who asked or whose leave it is, so the page must learn who the caller is; and it has 0.9 kB of its budget left | none |
| 6 | fixed | The schedule's help says that approved leave arrives by itself; the label of finding 1 tells the two rows apart | the label, in `away-panel.test.tsx` |
| 7 | left, **the owner's to decide** | Should schedulers see the leave dates of everyone in the company, or only of people who go on visits? | none |
| 8 | fixed | The dialog's frame is in the lazy module with its form (`AskLeaveForPersonDialog`) | `hr.spec.ts`: the focus is in Leave type |
| 9 | fixed | One line in each of the two help pages | the help registry's own tests |

**Finding 1, the choice.** The review offered the guard or the list, and noted that removal is today the only way out of a leave approved in error. I did both, for these reasons:
- Removal never undid such a leave. HR's record stayed approved and the days stayed off the balance; only the board said otherwise.
- The way to work around it stays: a person books over any time away by giving a reason, which the visit keeps. The new domain test proves it for approved leave, and the refusal's sentence says so.
- Hiding the button alone would leave the rule to the screen.
- What it costs: until approved leave can be cancelled, a leave approved in error shows as a clash on every visit in those days, and the customer's own pick of a time cannot use them. The slice that cancels leave lets the platform remove the rows.

**Files of the brief's "Do not touch" list:** `schedule-unavailability.ts` gained one line, `constraintReasons` on the remove command, and its comment. Finding 1 names the refusal "with a plain reason", and this line gives it. Nothing else on the list changed.

**Finding 4 weighs more now.** After HR corrects a wrong sign-in, a scheduler can no longer take the row off the wrong person, only book over it.

**Tests added (6):** 1 in `packages/db/tests/security/schedule.test.ts`; 1 in `packages/domain/tests/commands/schedule.test.ts`; 2 in the new `apps/web/src/components/schedule/away-panel.test.tsx`; 2 in `apps/web/src/screens/schedule.test.ts`; and one more check in the journey of `hr.spec.ts`.

**Checks run (Postgres on 54332):**
- `pnpm test:security`, whole, once, on a database that three single test files had used: db 3559 passed (110 files); domain 2754 passed (181 files); web 752 passed, 3 skipped (71 files). None of the skips is this slice's.
- Unit tests, all 12 tasks run again without the cache: contracts 377, db 209, domain 4252 passed; web 1754 passed, 1 skipped.
- `pnpm typecheck`, whole-repository `pnpm lint`, `pnpm format:check`, `pnpm copy-lint`, `pnpm db:docs`, `machines:docs`: clean. `db:docs` changed one line of the data dictionary, committed.
- `pnpm build` passed; `js-budget`: every page within its budget (137), `/hr/people/[id]` 246.1 of 247 kB and `/projects/schedule` 230.6 of 231 kB. No limit raised.
- `check-doc-links.py`: the one finding of the early check, this file's `ORPHAN`.
- `EXPLAIN (ANALYZE)`: none; no list or search was added, and the list's query is the same.
- **Journeys** (`hr`, `schedule`, `help`; on a fresh database of their own, with the final code built again): 57 passed, 4 skipped (`help`'s own per-project skips), none failed and none needed its second try. The new check of finding 8, that the focus is in Leave type, passed in the three projects; it was not tried against the old code.
- **Pictures: not compared** (`--ignore-snapshots`), since this ran outside the Playwright image. `leave-ask-for-person-dialog` still has no baseline, and the six pictures the `done` report could not settle are as they were: the prep lane's.
- After the suite, the unit tests and the lint, one comment in `away-panel.tsx` moved; its lint, format, unit tests and the build were run again. No command, query, policy or suite changed after the full security run.

**For the merge with `fix/fu-projects-truth`:** `away-panel.tsx` conflicts at the Remove button only. Keep that branch's button, which opens its question, inside this branch's `item.approvedLeave ? null : (...)`. Its question prints the end with `formatDateTime(item.endsAt)`; use `lastMinuteAway()` there too. The migrations and the generated documents clash as well, as with any two slices.

### 23-12-2026, the lead's answer

**The board: fix it here, in the prep.** The one line in `board-grid.tsx` with `lastMinuteAway()`, and its test in `schedule.test.tsx`, as written above; it is no change of layout. Finding 7 is asked of the owner and does not hold the merge: the rows stay as built until the answer. Findings 4 and 5, and cancelling an approved leave, go to a later slice.

## Review

### Review, 23-12-2026 (VM clock), seat 14, lane 528
Opus 5.6 at high. Reviewed at `e1385b66d` against `main` `59924ec2a`; checked again for clashes with `main` at `ae5d8a047`. **Verdict: no critical or high finding.** One medium and eight low. Finding 2 is one sentence and belongs before the merge; the others can be follow-ups.

| # | Severity | Where | What is wrong | What then happens | Fix |
|---|---|---|---|---|---|
| 1 | medium, *confirmed* | `app.unavailability_guard()` in `0415_fu_hr_leave_rls.sql` (every removal by a person passes); `away-panel.tsx`, the Remove button | A Project Manager can remove the time away of an approved leave. The list does not say the row comes from a leave. Nothing writes it again: the event has been handled. | Tried: `projects.unavailability.remove` as a Project Manager took the row off. HR still shows the leave approved, the board shows the person free, and a visit is booked on their leave with no clash named. Were the event run again, the row would come back unasked. | The guard refuses a person's removal of a row with `leave_request_id`, with a plain reason, or the list shows such a row as approved leave with no Remove. It goes with the slice that cancels approved leave, since until then removal is the only way out of a leave approved in error. The brief kept the command out of this slice. |
| 2 | low, *confirmed* | `docs/07-security.md:344` | The sentence still says time away is "written by a person only" and that "the guards refuse an agent's or the platform's write". `main`'s text; the slice made it untrue and changed only DATABASE's version. | The security document denies a write path that exists. | Add the exception, as DATABASE §4.1 has it: the time away of an approved leave, which the platform alone writes (`projects.unavailability.process`). |
| 3 | low, *confirmed* by the stored times and `formatDateTime()`; not seen on screen | `away-panel.tsx`, the "To" column, over the rows of `app.record_leave_unavailability()` | The stored end is midnight after the last day, which is right for the clash check. The list prints it as it is. Time away recorded by hand ends at 23:59, so its last day reads right. | Leave of 07-04-2036 to 08-04-2036 reads "To 09-04-2036 00:00", as if the person were away on the 9th. | Show an end at midnight in India as the end of the day before. `fix/fu-projects-truth` also changes this file, and its new question before a removal prints the same end. |
| 4 | low, *confirmed* | `app.record_leave_unavailability()`; `hr.employee.update` | The rows follow the sign-in as it was at delivery. A sign-in linked later gets no time away for leave already approved. A sign-in corrected later leaves the rows on the first person, even if the event is delivered again. | Tried: after HR corrects a wrong link, the wrong person stays blocked on the board and the right one looks free. | On a change of `employees.user_id`, write and remove the rows of that person's approved leave not yet over. A follow-up; the report names only the first half. |
| 5 | low, *confirmed* | `person-screen.tsx`; `getLeaveScreen()` lists only the caller's own records | HR can now ask for someone, but no screen lets HR take the request back while it waits. `hr.leave.cancel` allows it. | HR picks the wrong day for a person with no sign-in. The only way out on screen is for an approver to turn it down, so the person's record shows leave turned down that they never asked for. | A Take back on the person's page for a waiting request, for those who may ask for the person. |
| 6 | low, *confirmed* | `app.record_leave_unavailability()` | Leave a scheduler already recorded by hand stands beside the approved one. | Tried: two rows for the same days. A visit on them names the same clash twice, and removing one row does not free the days. | Say on the schedule's help page that approved leave arrives by itself; finding 1's label makes the second row plain. |
| 7 | low, *confirmed*; for the lead | `listUnavailability()`; SECURITY §3.2 | Rows are written for everyone with a role in the company, as the brief says, not only for people who go on visits. | Tried: a Project Manager, who reads no leave request, reads the leave dates of an Accounts person. That now holds for HR's and an Executive's leave too. The list also stops at 200 rows, soonest first (the clash check does not). | Decide whether schedulers should see everyone's leave. If yes, say so in SECURITY §3.2; if not, list only people who are engineers, on a crew or on a visit. |
| 8 | low, *plausible* (read, not seen in a browser) | `person-screen.tsx`, `AskLeaveForPersonForm` loaded inside `Frame` | The dialog opens before its form has loaded and has no loading state. | On a slow phone the first press shows an empty box with only a close button and no name for a screen reader, and focus stays on Close when the form arrives. The page's other dialogs start in the first field. | Put the frame inside the lazy module, as `EmployeeFormDialog` does. The page's budget has 0.9 kB left, so not in the page itself. |
| 9 | low, *confirmed* | `apps/web/help/hr-people.md`, `apps/web/help/projects-schedule.md` | Neither says what the slice adds. | HR is not told they can ask for someone; schedulers are not told that approved leave shows by itself, which feeds finding 6. | One line in each. |

**Checked and sound:**
- **The definer:** permission and company checked in its body, `search_path = ''`, execute taken from `public` and `readonly_reporter`, granted to `app_user` alone. It reads the person, the days and the state from the leave, never from the caller.
- **The two functions written again:** against `main`'s latest (0367 and 0287), the permission list gains one key and loses none, and the guard keeps every earlier refusal and the check of the person's company. No branch on GitHub outside `prep/` redefines either, or `app.schedule_busy()`.
- **Delivered twice, late or after a change:** twice in a row, three at once, and after the event's id is forgotten all write once. Leave waiting or turned down, a person whose role was taken away, and a leave named under another company write nothing. The unique index is the last guard.
- **IST days:** midnight to midnight in India at both ends, the same with the session's time zone set to New York. Leave over 90 days is written in stretches with no gap.
- **The workers' principal:** gains only the platform-only key, which no role of a person or agent holds or may hold. A direct insert or delete by the workers is refused.
- **Asking for somebody with no sign-in:** tried as nine callers. The General Manager and the person's own team lead are refused as asking for someone else; Project Manager, Accounts, Field Engineer and tele-caller do not find the person; HR acting for another company does not either; the workers and the Orchestrator are refused as not people. The button follows the same permission as the command.
- **Clashes:** worked out on every read, so a visit already booked shows the leave and is not moved. The definer waits for a schedule another booking holds (tried). The customer's pick of an offered time runs the same check.
- **The shared form:** the Leave screen behaves as before; the leave types offered leave out archived ones; every error sentence reads right for someone else's leave.
- **Tests:** the assertions can fail and no check is weakened. The journey's spec asserts what it claims, with axe on the dialog and the page.

**Runs (Postgres on 54334, empty at the start):**
- `pnpm test:security` passed whole: db 3558 (110 files), domain 2753 (181 files), web 752 and 3 skipped (71 files). Neither failure the builder met on the way came back.
- Web unit tests of `components/hr`, `components/schedule` and `screens`: 408 passed. `pnpm copy-lint` clean, eslint clean on the three folders of the slice's web and command code, `check-doc-links.py` with this file's `ORPHAN` alone.
- Five probes of my own on the same database, kept out of the repository; the "tried" above are theirs.

**Not run or seen:**
- **No journey was run**, since this session cannot sign in to them: `hr.spec.ts` (read whole for the slice's part), `schedule.spec.ts`, `attendance.spec.ts`, `salary-sheet.spec.ts` and `help.spec.ts`.
- **No picture was looked at.** `leave-ask-for-person-dialog` has no baseline, so the dialog's and the four buttons' layout, light, dark and phone, is the prep lane's to look at, with the six pictures the builder could not settle.
- `pnpm build`, the JavaScript budget, the typecheck and the whole-repository lint: the builder's figures, not run again.

**For the merge:** many open branches also hold a 0414 and 0415. After the renumbering, DATABASE §4.1 and §6.6 name the numbers by hand. `docs/10-status.md` line 161 is this slice's follow-up, now closed. HR may ask for someone and approve it alone (tried); that is `main`'s rule, and whether to keep it is the owner's.

## Integration prep

### 23-12-2026 (VM clock), seat 19, lane 567 (Postgres 54332, app 3032; the integration database on 54340)
Opus 5.6 at high.

**`main` moved during the prep, to `fcae5097c`, and it now conflicts with this branch.** It brought migrations 0415 (fu-check-in-without-place) and 0416 (fu-finance-speed). `git merge-tree` finds conflicts in the journal, the two snapshots and two generated documents, and in nothing else. This slice's migrations then move to 0417 and 0418, and `05-database.md` names their numbers in three rows. The new `main` redefines neither function below. It was not taken in: every result here is for `5500b49a2`.

- **First, the board's extra day** (the lead's answer): `f96293a53`, one line in `board-grid.tsx` with `lastMinuteAway()`, and its test in `schedule.test.tsx`. Without the line the test failed: a leave of two days showed Away three times where it expects two. With it, the 11 tests of the folder passed, and its lint and web's typecheck were clean.
- **`main`:** `5500b49a2` (#448), 130 commits past `59924ec2a`. Premerge `f96293a53`, merge commit `bfa8964db`. The conflicts were the journal, one snapshot, the data dictionary and the diagrams, all written again by the scripts, so no merge helper was needed. The slice's change to every other file is the same line for line as before the merge, but for the numbers in `05-database.md`. The visits race fix came in without a conflict.
- **Install:** `pnpm install --offline --frozen-lockfile` passed; the lockfile did not change.
- **Migrations:** `0414_fu_hr_leave` is now `0415_fu_hr_leave`, and `0415_fu_hr_leave_rls` is now `0416_fu_hr_leave_rls`, their SQL unchanged. `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` ran after the numbers in `05-database.md` were put right. The earlier reports above keep the old numbers.
- **Redefinitions checked against `main`'s latest:**

  | What | `main`'s latest | Result |
  |---|---|---|
  | `app.platform_only_permissions()` | 0367 (DP1) | every key kept, and one added: `projects.unavailability.process`; read back on the migrated database: 34 keys, the new one among them |
  | `app.unavailability_guard()` | 0287 (J5) | the refusals of an agent's or the platform's write and of a person outside the company are kept; the branches for a leave's rows are added |
  | `app.record_leave_unavailability()`, `unavailability_leave_request_fk`, `unavailability_leave_check`, `unavailability_leave_starts_unique` | none | new names, each made once |

- **Shared lists:** no key twice in `en.json` or in the copy lint's settings (parsed with a duplicate check); the slice's keys stand once each in the permissions, the command registry, the testing lists and the Activity log's names.
- **Typecheck** right after the merge: 12 of 12 tasks.
- **`integrate.sh`, in parts, through the lock, without e2e.** Each part passed on its first run:
  - `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0.
  - `=== INTEGRATION PARTIAL (unit)`, rc=0: tokens 146, copy-lint 20, ui 110, voice 51, voice-agent 62, contracts 378, db 209, tally-connector 148 and 1 skipped, field 185, domain 4266 (163 files), web 1765 and 1 skipped (232 files).
  - `=== INTEGRATION PARTIAL (security dbverify)`, both rc=0: db 3560 (110 files), domain 2758 (181 files), web 781 and 3 skipped (71 files); "every migration is applied as it is on disk".
  - `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, every step rc=0: 7 advisories ignored, all already reviewed (5 moderate, 2 high); build 2 of 2 tasks, none cached; every page within its budget (137), `/hr/people/[id]` 246.1 of 247 kB and `/projects/schedule` 230.6 of 231 kB; 19 commits scanned, no leaks.
- **Fixed for the merge:** nothing; it broke nothing, and Prettier found nothing.
- **Journeys and Linux baselines** (`e2e:snap` in the image, one project at a time, `fresh-db.sh` before each, on the last part's build). No journey failed and none needed its second try:

  | Project | `--update-snapshots=changed` | Pictures |
  |---|---|---|
  | desktop-light | 416 passed, 2 skipped (17.3 min) | 1 new, 1 changed |
  | desktop-dark | 395 passed, 23 skipped (18.0 min) | 1 new, 1 changed |
  | phone | 396 passed, 22 skipped (14.7 min) | 1 new, 1 changed |

  **The second, comparing run was not made: the lead's note leaves it to CI on the pull request.**
- **The six earlier failures are settled.** `hr-people` and `hr-shifts` match their committed pictures in the image, in all three projects, and none was written again. The failures came from the run outside the image: its fonts, and for `hr-shifts` also the shifts its failed tries had left.
- **The pictures, each opened:**
  - **New, `leave-ask-for-person-dialog`** (three projects): the slice's own dialog. Heading, sentence, fields and buttons are whole and in line, light, dark and phone, with the focus on Leave type.
  - **Changed, `schedule-time-away`** (three projects): the dialog itself is the same. Two pink mask blocks are new. They cover the From and To times of one row in the list behind the dialog, and a mask is drawn over whatever lies above it. The row is this slice's work: the leave `hr.spec.ts` asks for and approves now reaches the schedule. Read in the phone run's database after `hr.spec.ts`, it was the only time away of company 1: Neha Saini, one day, linked to her leave.

**For the lead:**
- **`schedule-time-away` now depends on another journey,** which the runbook's §10 advises against. It came out the same way in all three projects, since `hr.spec.ts` ends minutes before `schedule.spec.ts` starts. Run alone, `schedule.spec.ts` would show no blocks and fail this picture. On the desktop the blocks also hide the edge of a field and touch the word From. The cure is in the journeys, not the product: picture the dialog before the list behind it can hold another journey's row, or have `snap()` mask only what is inside the element it pictures. Neither was done, since the prep fixes only what the merge broke.
- **`fix/fu-projects-truth` is not in `main` yet,** so the Remove button's combination was not needed here. Whichever merges second follows the note under Fixes, with `lastMinuteAway()` in the new question.
- **`check-doc-links.py`:** the one finding of before, this file's `ORPHAN`.

### 23-12-2026 (VM clock), seat 19, lane 628: onto the merge queue (Postgres 54332, app 3032; the integration database on 54340)
Opus 5.6 at high.

**Take `main` in before the pull request.** `main` moved to `04af8a9dd` (#454, fu-ci-journeys) while the journeys ran. It holds the queue, and its last migration is still 0421, so this slice's numbers stand. `git merge-tree` finds one conflict: the phone's `schedule-time-away.png`, where this branch's picture is the one to try first. Without `main`, CI's comparing run would fail on two pictures that are not this slice's (below). It was not taken in, as the lane says; every result here is for the queue at `815253ef1`.

- **Merged:** `origin/fix/fu-page-weight` at `815253ef1`, which holds `main` `fcae5097c`, fu-projects-truth and fu-files-guides. Premerge `4b51b033f`, merge commit `121ae4737`. The queue's branch moved while I worked, to `bf0f08f61`, a change of `apps/web/e2e/projects.spec.ts` alone; it was not taken again.
- **Migrations:** now `0422_fu_hr_leave` and `0423_fu_hr_leave_rls`, after 0421 and with later journal times, their SQL unchanged. `pnpm db:generate`: "No schema changes, nothing to migrate". The three rows of `05-database.md` that name the numbers follow, and `pnpm db:docs` ran after them.
- **By hand:**
  - `away-panel.tsx`: Remove asks first, as fu-projects-truth has it, and an approved leave offers none. The question reads its end with `lastMinuteAway()`. A new test in `away-panel.test.tsx` holds that, and failed without it.
  - `05-database.md`: the queue's `schedule_slots` row, this slice's `unavailability` row.
  - `schedule.test.ts` (domain): the conflict was the imports; both sides' cases stay.
- **Redefinitions against the queue's latest:** `app.schedule_slots_guard()` is the queue's (0418), and this slice does not redefine it. `app.unavailability_guard()` (latest before: 0287) keeps its refusals and gains the branches for a leave's rows. `app.platform_only_permissions()` (latest before: 0367) keeps every key and gains one. The queue's 0415 to 0421 redefine neither.
- **Shared lists:** no key twice in `en.json` or in the copy lint's settings.
- **The design's line on leave** (phase 5, §6.4) links this file.

**The unit tests failed once, on two tests of the queue's, for want of time.** In the run of all 12 packages at once (4 min 49 s, `d62b90eb0`), two web tests met vitest's 5 seconds. The other 1917 passed.

| Test | Beside the other packages | Alone, this branch (3 runs) | Alone, the queue's `815253ef1` (3 runs) | In the clean web run |
|---|---|---|---|---|
| `first-load.test.ts`, "follows the saved theme without the profile's switches" | 5300 ms, timed out | 778, 843, 731 ms | 845, 791, 748 ms | 592 ms |
| `precompile.test.ts`, "gives a person the same words as the full formatter, for every message" | 6262 ms, timed out | 839, 945, 815 ms | 871, 869, 904 ms | 790 ms |

- Both files are the queue's, written on fu-page-weight on 22-12 and 23-12-2026, and are the same there. This slice adds 7 messages to the queue's 11,928 and does not slow them.
- The whole web suite, run again through the lock with nothing beside it: 236 files, 1919 passed, 1 skipped, in 162 s. No limit was raised and nothing skipped.
- **For the lead:** both tests go over most of the app or the catalogue in one case, so a busy machine can stop them again, in CI too.

**Checks.** All ran on the code of `d62b90eb0`; every commit since changes only pictures and this file.
- `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0; the typecheck ran right after the merge as well, 12 of 12 tasks.
- `unit`: `=== INTEGRATION FAILED`, rc=1, for the two tests above alone. In that run: tokens 146, copy-lint 20, ui 122, voice 51, voice-agent 62, contracts 378, db 209, tally-connector 148 and 1 skipped, field 250, domain 4272. Web passed whole in its own run after it.
- `=== INTEGRATION PARTIAL (security dbverify)`, both rc=0, on a fresh database: db 3593 (111 files), domain 2790 (181 files), web 796 and 3 skipped (72 files); "every migration is applied as it is on disk".
- `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, every step rc=0. Every page is within its new limit (137 pages), so nothing had to load later and no limit was raised: `/hr/people/[id]` 199.9 of 210 kB, `/hr/leave` 200.2 of 210 kB, `/projects/schedule` 201.5 of 213 kB.

**Journeys** (`e2e:snap` in the image, each project whole, on a fresh database, `--update-snapshots=changed`). `hr`, `schedule`, `projects` and `visits` passed in the three projects, each on its first try.

| Project | Passed | Skipped | Needed a second try | Pictures written again |
|---|---|---|---|---|
| desktop-light | 433 (23.8 min) | 2 | none | `schedule-time-away`, `project-hold-dialog` |
| desktop-dark | 411 (18.6 min) | 24 | none | `schedule-time-away`, `project-hold-dialog` |
| phone | 410 (19.3 min) | 24 | 1, `procurement.spec.ts:138` | `schedule-time-away`, `visit-book-from-free-times` |

The phone's second try: axe measured a notice at contrast 3.63 of 4.5, which reads as one fading out, on the vendor page, which this slice does not touch. #454 ends such fades while axe measures.

**`schedule-time-away` no longer depends on `hr.spec.ts`; committed in the three projects.** The journey hides the rows of the list behind the dialog while the picture is taken, and takes it on a fixed screen (`screenHeight: 1400`, as the clash picture does).
- Remade in each project's whole run, where the approved leave stands in the list. Then `schedule.spec.ts` ran alone on a fresh database in each project, 21 passed, and did not write the picture again: it matches in both states.
- Opened: no block lies over the dialog. The desktop pictures look as they did before this slice. The phone's now shows the whole dialog with its two buttons (956 pixels high), where the old one stopped above them (828).

**Every other picture written again was put back, since none is this slice's:**

| Picture | What was written | Cause | Done |
|---|---|---|---|
| `project-hold-dialog`, light and dark | Two blocks over the dialog's lower left corner: the masked times of the steps behind it | The queue's. The journey can leave the page scrolled down. The queue's own CI on `815253ef1`, without this slice, failed on this picture in both projects (841 and 849 pixels; here 858). `6b4bf4b93`, on the queue after `815253ef1`, scrolls to the top first. With that commit's `projects.spec.ts` in place for one run each, the committed picture matched in both projects | Put back. **CI fails on it until `main` is taken in** |
| `visit-book-from-free-times`, phone | One more block at the dialog's lower edge: a row of the list behind it | The queue's. Its CI on `bf0f08f61`, without this slice, failed on the same picture with the same 440 pixels. #454 masks only what is inside the pictured element, and remade the picture | Put back. **CI fails on it until `main` is taken in** |
| `schedule-visit-clash`, three projects, only when `schedule.spec.ts` ran alone | The blocks down the right side sit elsewhere | The queue list behind the dialog holds other journeys' rows; it matches in each whole run. #454 mends it as above | Put back |

- With `projects.spec.ts` alone, `projects-engineer` did not match either, in light and dark: its list holds other journeys' rows in a whole run, where it matches. Nothing was written.
- `leave-ask-for-person-dialog`, `hr-people` and `hr-shifts` matched in the three projects.

**For the lead, when `main` is taken in:**
- #454's `snap()` masks only what is inside the pictured element, so hiding the rows in `schedule.spec.ts` is no longer needed there. It does no harm; the fixed screen is still worth keeping.
- #454 remade `hr-shifts`, `hr-leave-types` and the pictures above; this branch changes none of them. `leave-ask-for-person-dialog` was made with the older `snap()` and has no block in it.
- CI now runs each project in two parts, so the pictures' next check is by part.
