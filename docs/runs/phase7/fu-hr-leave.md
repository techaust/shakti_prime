# Leave for people with no sign-in, and leave on the schedule (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-hr-leave` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): permissions, a worker, the visit schedule |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; early check (lane 456) and screen (lane 496) built on Opus 5.6 at high, seat 19 |
| State | built; the full security suite waits for a fresh database |
| Next step | the lead replaces the slot's database; then `pnpm test:security` in full, and `done` |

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

### Screen built, 22-12-2026 (VM clock), seat 19, lane 496
Opus 5.6 at high. No skill loaded in this lane. Not `done` yet: the journeys ran first, as asked, and the rows they seed make three older security-suite cases fail. The suite needs a fresh database.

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
- **Journeys, pictures compared** (`hr.spec.ts`): 28 passed, 6 failed. The failures are `hr-people` and `hr-shifts` in the three projects. In `hr-people` only the letters' edges differ: this VM is not the Linux image the baselines come from. `hr-shifts` differs on its first try too, and each failed try left a shift behind, which made the later pictures longer.
- **Journeys, pictures not compared** (`--ignore-snapshots`; `hr`, `attendance`, `salary-sheet`, `help`): 75 passed, 4 skipped (`help`'s own per-project skips). This ran the steps after those pictures.
- **Security suite, on the database the journeys had seeded:** db 3557 passed, 1 failed; domain 2751 passed, 2 failed; web 752 passed, 3 skipped. This lane's own tests are among the passed.
  - `alert-counts.test.ts`: `agent_configs_scope_unique`. The journeys' seed holds a Co-pilot row for company 3, which the case inserts itself.
  - `attendance-review.test.ts`, two cases: 06-10-2026 is a holiday. The row is "Salary sheet journeys holiday" in company 2, from `e2e/setup/salary-sheet.ts`.
  - I read both rows in the database and removed nothing.
- `check-doc-links.py`: the one finding of the early check, this file's `ORPHAN`.
- `EXPLAIN (ANALYZE)`: none; no list or search was added.

**For the lead:**
- The new picture `leave-ask-for-person-dialog` has no baseline yet (three projects).
- The person who asks may also decide, when they hold `hr.leave.approve`: only a person's own leave is barred. So HR can ask for someone and approve it. It was so before; the button makes it easier.

## Review
