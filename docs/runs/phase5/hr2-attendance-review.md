# HR2 Attendance review and regularisation (Phase 5, wave 2)

| | |
|---|---|
| Branch | `feat/hr2-attendance-review` on GitHub, from `main` `31e56c06` (the brief only); the build starts after F4 merged, with `main` taken in by a merge commit first |
| Runs on | a seat (seats protocol v2.1) or the lead's session; the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): a new permission, row security on staff attendance, an approval that must never be one's own, and a state machine; no money and no cost figure |
| Usage | brief drafted 01-12-2026 14:20 UTC by a brief lane (Opus 5.5 at high); build lane 02-12-2026 from 07:20 UTC to the early check 08:40 UTC, and from 08:45 to done 10:40 UTC; fix round from 11:00 to 12:40 UTC (Opus 5.5 at high, seat's own account) |
| State | prepped (02-12-2026) against `main` `cbff63f3d`: every `integrate.sh` part, the journeys and the Linux baselines of the three projects; `main` has since moved (J7, RP1a), so a re-take moves the migrations to 0345 to 0348 |
| Next step | the build lane opens once F4 has merged and the cap allows; the builder takes main in by a merge commit first |

## Brief
Build [phase5 §7.4](../../03-roadmap-appendix/phase5.md#74-hr2-attendance-review-and-regularisation) as written, with PRD HR-01's criteria: a check-in outside the geofence is recorded with its distance and marked for review (F4's side), and a regularisation request changes attendance only once approved (this slice's). Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands).

**What this slice needs first.**
- **F4** is queued on `feat/f4-attendance-expenses` (run file `f4-attendance-expenses.md` of Phase 4 on that branch). None of these is on `main` yet:
  - `attendance_sites` and `attendance_events` (append-only, `needs_review`, `distance_m`, `within_geofence`, the index `attendance_events_employee_idx`);
  - the permission `hr.attendance.record` (own, every staff role);
  - the commands `hr.attendance.site.set` and `hr.attendance.check_in`;
  - the selfie's purpose `attendance_selfie` and `files_attendance_selfie_hr_read`;
  - `ownEmployee()` (`packages/domain/src/hr/own-employee.ts`) and `measureCheckIn()` (`packages/domain/src/hr/geofence.ts`);
  - `WORKSHOP_DEFAULTS.attendance`.
- Do not start before F4 has merged. Then take `main` into this branch by a merge commit (never a rebase) and build on F4's code as merged.
- **HR1** is merged and is the precedent for every decision rule here:
  - `employees.manager_id`, `shift_id`, `joined_on` and `left_on`;
  - `app.hr_manages()`, `assertApproverScope()` in `commands/hr/leave.ts`, and the `leave-request` machine;
  - `holidaysBetween()`, `isoWeekday()` and `datesBetween()`;
  - `WORKSHOP_DEFAULTS.hr` (`graceMinutes` 10, `halfDayUnderHours` 4).

Points the design leaves open, settled here:

1. **The permission `hr.attendance.read`** (phase5 §4: a team's attendance). It is new. Add it to:
   - the catalogue, with scopes `team`, `entity` and `all`;
   - the seed: Executive all, GM entity, HR all, Sales Lead team, Project Manager entity;
   - its description, the role editor's label, the SECURITY §3.2 row, and the role × company oracle's case.

   No agent holds it. The `roles` journey's pictures change with the new grants; the integration prep remakes them.
2. **Who decides** a regularisation or a check-in under review (phase5 §7.4: "`hr.attendance.manage` or the manager by team").
   - A holder of `hr.attendance.manage:all` (HR and the Executive) decides for anyone on the staff of a company in the request.
   - Anyone else decides only for the people whose manager is their own active employee record in that company, and only while holding `hr.attendance.read` at any scope. Holding `hr.attendance.read` at entity scope (the GM, the Project Manager) lets a person read the whole company, but they decide only for their own team (lead to confirm).
   - Nobody decides their own day or check-in, or a request they asked for themselves (the leave machine's `notOwnLeave` and `callerAsked`).
   - The team rule is HR1's `assertApproverScope()`. FN5's brief lifts it into one shared helper beside HR1's code and uses it from both leave and expenses.
     - If FN5 has merged first, use its helper.
     - If not, lift it the same way, keeping leave's behaviour unchanged.
     - Whichever of HR2 and FN5 merges second keeps one helper and the other's use of it (lead to confirm).
3. **The day: one pure classifier.** `classifyAttendanceDay()` in `packages/domain/src/hr/attendance-day.ts`, tested with properties as `countLeaveDays()` is. It is the only place a day's attendance is decided: the screens and HR4's sheet for the CA read it, never a copy.
   - **Inputs:**
     - the calendar day;
     - the person's shift: its start, end, lunch, grace and weekly days off;
     - their joining and leaving days;
     - whether the day is a holiday of their company or the group, or a day of approved leave;
     - the day's check-ins, each with its review state;
     - the day's approved regularisation, if any;
     - the time now.
   - **The day's window:** the shift's hours plus half its hours off on each side. For 09:30 to 18:00 that is 01:45 to 01:45 the next day (IST); a night shift's day ends the next afternoon. A check-in belongs to the day whose window holds it (lead to confirm).
   - **Uses the person's current shift for every day.** No shift history is kept (HR1). Say so in the report.
   - **Check-ins that count:**
     - a check-in that never needed review;
     - a check-in under review once it is accepted (point 4).

     One waiting for review does not count yet, and one rejected never counts. Office and site check-ins both count (field staff check in at the job, HR-01) (lead to confirm).
   - **Statuses, first that applies:**

     | Status | When |
     |---|---|
     | `not_due` | before joining, after leaving, a future day, or today before its window ends |
     | `on_leave` | a day of approved leave |
     | `holiday` | a holiday of the person's company or of the group |
     | `weekly_off` | one of the shift's weekly days off |
     | `waiting_review` | nothing counts yet, but a check-in waits for review |
     | `absent` | nothing counts |
     | `half_day` | worked time under `WORKSHOP_DEFAULTS.hr.halfDayUnderHours` |
     | `late` | the first check-in after the shift's start plus its grace (`shifts.grace_min`) |
     | `present` | otherwise |

     Today, with a counted check-in, takes the status its check-ins give so far (lead to confirm).
   - **Worked time:** from the first check-in counted to the last check-out counted. Lunch is not taken off (the half-day rule is HR-1's "under 4 hours" of presence) (lead to confirm). The minutes worked are returned. Overtime is HR4's, with no rule until HR-1 gives one.
   - **A check-in with no check-out:** add the named default `WORKSHOP_DEFAULTS.hr.missingCheckOut: 'half_day'` (HR-1's answer replaces it). Such a day is `half_day` with the mark `no_check_out` until a regularisation gives the time (lead to confirm).
   - **A person with no shift:** a day with check-ins counted is classified against `WORKSHOP_DEFAULTS.hr`'s working day. A day without them is `not_due`, never `absent`, because no days off are known (lead to confirm).
   - **Marks** beside the status: `late`, `no_check_out`, `regularised`, `outside_geofence`, `worked_on_day_off`.
   - **Month totals** per person: present (with late), late, half days, absent, leave, holidays, weekly off and waiting for review. A half day counts 0.5 in the days present. HR4 reads these totals.
4. **Check-ins under review.** F4 marks `needs_review` outside the geofence, with a fix less precise than the geofence, with no office set, or with the phone's clock ahead. HR2 records the decision beside the check-in, because `attendance_events` is append-only.
   - New table `attendance_event_reviews`, append-only:
     - `entity_id`;
     - `event_id`: a composite foreign key with the company, unique, and only on a check-in with `needs_review`;
     - `decision`: `accepted` or `rejected`;
     - `note`: 3 to 300 characters, required on `rejected`;
     - `decided_by` and `decided_at`.
   - A decision is final. A wrong one is corrected by regularising the day (lead to confirm).
   - The command takes up to 100 check-ins with one decision, so HR can accept a day's check-ins at once while no office is set (lead to confirm).
   - **Who sees the selfie:** only F4's readers, the person and holders of `hr.attendance.manage:all` (HR and the Executive). The app tells staff exactly that. A team lead reviews by the office, the distance and the time, never the photo. No policy on `files` changes.
5. **Regularisation.** New table `regularisations` (phase5 §5's name):
   - `entity_id` and `employee_id` (a composite foreign key);
   - `on_date`;
   - `check_in_at` and `check_out_at` (`timestamptz`, at least one, each inside the day's window, the check-in before the check-out);
   - `reason` (3 to 300 characters);
   - `state` (`requested`, `approved`, `rejected`, `cancelled`), with `requested_by`, `decided_by`, `decided_at` and `decision_note`;
   - the timestamps and actors.

   New machine `regularisation` (`MACHINES_IN_USE`), modelled on `leave-request`:
   - `request`, `approve`, `reject` (with a note) and `cancel` (the person who asked, while it waits).
   - `approve` and `reject` carry `hr.attendance.read` at team scope, with the guard of point 2.

   Rules:
   - A person asks for their own day with `hr.attendance.record:own`. HR (`hr.attendance.manage:all`) may ask for anyone on the staff, as HR1 lets HR ask leave for anyone (lead to confirm).
   - At most one waiting request per person and day (a partial unique index, mapped through `constraintReasons`). Each approved request replaces the times of the one before; the newest approved request counts.
   - Refused for:
     - a future day;
     - a day before joining or after leaving;
     - a day of approved leave, a holiday or a weekly day off, where there is nothing to correct (lead to confirm).
   - No limit on how far back until HR-1 gives one. HR4 decides what happens once a month's sheet exists (lead to confirm).
   - Once approved, the given times replace the day's first check-in or last check-out (or both) in point 3's classifier. The check-ins themselves are never changed.
   - A day that would still have no check-in time is refused at the request ("give the check-in time too").
6. **Database rules.** All of these are in HR2's custom migration, under comments naming HR2.
   - **Readers of `attendance_events`.** Add a new permissive policy, `attendance_events_team_read`, beside F4's `attendance_events_read`, which stays as it is. It covers:
     - holders of `hr.attendance.read:entity` for the company;
     - team-scope holders, for the people they manage, through a new definer `app.attendance_manages(p_employee uuid)`.
       - `search_path = ''`, and it answers only to holders of `hr.attendance.read:team`.
       - It returns whether that employee's manager is the caller's own active record.
       - Executable by `app_user` and `app_reader`.
   - **Do not redefine:**
     - `app.hr_manages()`, which answers only to `hr.leave.approve:team`;
     - `employees_read`, which carries the phone;
     - HR1's leave policies;
     - F4's policies and its append-only trigger.
   - **The roster.**
     - The Project Manager reads no `employees` row and no leave. Team views read people through one definer, `app.attendance_roster(p_entity, p_after_name, p_after_id, p_limit)`. It answers only the people the caller's `hr.attendance.read` covers (or `hr.attendance.manage`): `id`, `name`, `shift_id`, `joined_on`, `left_on` and `active`, never the phone.
     - A second definer, `app.attendance_leave_days(p_employee_ids uuid[], p_from date, p_to date)`, answers only the approved leave spans of those people: dates only, no type and no note (lead to confirm).
   - **Regularisations and reviews.**
     - Read by the person, `hr.attendance.read:entity`, team scope through `app.attendance_manages()`, and `hr.attendance.manage:all`, on both pools.
     - Inserted by the person for themselves or by HR, as point 5 says; reviews by a decider of point 2 only.
     - Updates are granted column by column (state, the decision's columns, `updated_*`).
     - A guard trigger, `app.regularisations_guard()`, holds every move for any write: the decider's scope, never one's own, never one's own request, cancel only by the asker while waiting, nothing after a final state, and each stamp only in its own step.
   - **Indexes:**
     - `regularisations (entity_id, state, on_date, id)` for the waiting list;
     - `regularisations (employee_id, on_date)`;
     - a partial index `attendance_events (entity_id, occurred_at, id) where needs_review` for the review queue, an anti-join on `attendance_event_reviews (event_id)`.
   - **The registration lists:** the testing lists (`ENTITY_TABLES`), the role × company fixture, `app_reader` grants, `NARROWER`, `enum-sync`, and DATABASE §6.8 rows for the two tables and the definers in §4.1.
   - No retention rule until FIN-2 gives the CA's periods.
7. **Commands.** Every command is people only and in the agent refusal sweep, with its denied, wrong-company and happy-path tests.
   - `hr.regularisation.request`, `.approve`, `.reject` and `.cancel`, audited with the person, the day, the times, the reason and the state, as HR1 audits leave with its note.
   - `hr.attendance.review` (accept or reject check-ins under review), audited with the check-ins' ids, the decision and the note, never a position or a distance.

   No event is emitted, since no worker consumes one. Add an ids-only event only if the lead wants the person notified of a decision (lead to confirm).
8. **Queries** in `packages/domain/src/queries/hr/` (new files only):
   - `readMyAttendanceMonth` (one person's days, each with status, marks, first in, last out, minutes worked, check-ins and any regularisation);
   - `readTeamAttendanceDay` and `readTeamAttendanceMonth` (a page of 50 people by name from the roster, each with the day's status, or the month's totals);
   - `listCheckInsToReview` (the company's check-ins waiting, oldest first, with the office or site, the distance and the time);
   - `listRegularisations` (waiting ones for a decider; one's own for the person).

   Each runs under the viewer's own permissions and is in the reader-parity sweep. Export one function for the month's totals, which HR4 will call.
9. **Screens** (web only; the field app is unchanged, and My attendance works on a phone's browser) (lead to confirm).
   - **My attendance, `/hr/attendance`.** A menu entry for `hr.attendance.record` at own scope.
     - The month by day: status, marks, first in, last out and time worked, with a month picker.
     - "Ask to correct" on a past working day: a dialog with the times and a reason.
     - The person's requests with their state, and Cancel while one waits.
   - **Team attendance, `/hr/attendance/team`.** A menu entry for `hr.attendance.read` at team scope.
     - A company picker and a day view: each person's status, first in, last out and marks.
     - The month's totals per person.
     - "To review": the check-ins waiting, with accept and reject.
     - "Requests": the regularisations waiting, with Approve and Reject (with a note in the dialog's field).
     - Every decision is shown only to someone who may take it, never on one's own row.
     - The selfie opens only for holders of `hr.attendance.manage`.
   - **HR › Offices, `/hr/offices`** (`hr.employee.write`, as HR1's settings). It lists, adds, edits and archives `attendance_sites` through F4's `hr.attendance.site.set`. Until an office is set, every office check-in waits for review, and F4 built no screen for it (lead to confirm; otherwise a follow-up).
   - The page helpers go in `apps/web/src/screens/attendance.ts`. Copy goes in `en.json` (`hr.attendance.*`), with new button keys in `copy-lint.config.json`.
   - The pages' budgets go in `js-budget.json` as measured. It is a checks file, so the pull request needs the owner's `checks-ok`. Drop any shared page's raise if the menu-rendering slice (`fix/shell-menu-budget`, DECISIONS 01-12-2026) has merged.
10. **Journeys** (`apps/web/e2e/attendance.spec.ts`, with axe and snapshots).
    - **The seed** is in `e2e/setup/attendance.ts`, written as the table owner. It extends HR1's `HR_JOURNEY` fixtures (the asker managed by the team lead), with past days of its own per project, so the three projects never decide the same row. It gives the asker, on recent past working days:
      - a late check-in;
      - an absent day;
      - a check-in outside the geofence waiting for review, with a selfie file row.
    - **The steps:**
      1. The asker opens My attendance, sees the late day, the absent day and the day waiting for review, and asks to correct the absent day with times and a reason.
      2. The team lead opens Team attendance, sees the request and approves it, and accepts the check-in under review. No selfie is offered. The lead's own row shows no decision.
      3. The asker sees the corrected day as present, marked "Corrected".
      4. HR rejects a second request with a note, and the asker sees the note.
      5. A Field Engineer has no Team attendance entry and gets not-found on `/hr/attendance/team`.
    - Mask every date in the snapshots.
11. **Measures.** Run `EXPLAIN (ANALYZE)` at volume, on 2,000 people of one company with 31 days of four check-ins each, 5 % of them under review, and 500 regularisations:
    - My attendance's month;
    - the team day and the team month for a page of 50, as the GM and as a team lead;
    - the review queue;
    - the waiting requests;
    - both roster definers.

    Extend F4's spike, `packages/domain/tests/spike/attendance-expenses-explain.ts`, or add an HR2 spike beside it.
12. **Documents.**
    - phase5 §7.4's "Built (HR2)" note.
    - DATABASE §6.8 and §4.1.
    - SECURITY §3.2's new row, and §8 if anything about the selfie changes (it should not).
    - PRD HR-01's test row.
    - `docs/data` and `docs/state-machines`, regenerated.

**Early check (Tier B):** once the permission, the two tables, the policies, the guard, the definers, the machine, `classifyAttendanceDay()` and the five commands are committed with their tests, write a short report and push `report: hr2-attendance-review early check`, then stop. The tests to commit first:
- **The day.** Unit and property tests of `classifyAttendanceDay()`:
  - on time, late by a minute past the grace, a half day, no check-out, absent;
  - leave, a holiday and a weekly day off over check-ins;
  - a night shift's day across midnight;
  - before joining and after leaving;
  - a waiting, an accepted and a rejected check-in;
  - an approved regularisation replacing the times, and the newest of two counting.
- **Only once approved.** On real Postgres, a waiting or rejected regularisation leaves the day as it was. An approved one changes it.
- **Never one's own.** Each of these is refused, both by the command and by a hand-written insert or update as `app_user`:
  - one's own request or check-in;
  - a request one asked for;
  - a team lead for someone they do not manage;
  - a GM or Project Manager for someone outside their team;
  - another company's decider.
- **Readers.** A person reads only their own days, requests and reviews, on both pools. A team lead reads only their team. The GM and the Project Manager read their company, and the Project Manager never through `employees` (no phone). Neither roster definer answers anyone outside the caller's scope.
- **The selfie.** It reaches no team lead, GM or Project Manager.

Files owned:
- The migrations for `regularisations`, `attendance_event_reviews`, the review-queue index, `attendance_events_team_read`, `app.attendance_manages()`, `app.attendance_roster()`, `app.attendance_leave_days()` and `app.regularisations_guard()`.
- `packages/domain/src/state-machines/machines/regularisation.ts`.
- `packages/domain/src/hr/attendance-day.ts`.
- `packages/domain/src/commands/hr/regularisations.ts` and `check-in-reviews.ts`, and their queries in `packages/domain/src/queries/hr/`.
- `packages/contracts/src/hr/attendance-review.ts`.
- `apps/web/src/app/(bos)/hr/attendance` and `hr/offices`, and their actions.

Do not touch:
- F4's capture:
  - `hr.attendance.check_in`, `hr.attendance.site.set`, `commands/hr/attendance.ts`, `queries/hr/attendance-selfies.ts`;
  - the two routes, the sync collections and `apps/field`;
  - `attendance_events`' existing policies, columns and trigger;
  - the selfie's purpose and its sweep.
- HR1's `employees` policies, `app.hr_manages()`, the leave policies and `app.leave_requests_guard()`.
- `app.file_purpose_grant()` and `files_purpose_check` (no new purpose).
- FN5's expense approval (only the shared team helper of point 2 is shared).
- HR4's sheet and `salary_sheets`.
- J5's `unavailability`.

Review checklist:
- A regularisation changes a day only once approved, on every path: the command, a hand-written write, either pool.
- Nobody decides their own day, check-in or request.
- A team lead decides only for the people they manage. The GM and the Project Manager read the company but decide only for their team.
- Every reader reads only what `hr.attendance.read` covers, on both pools, with no phone through the roster.
- The selfie reaches only the person, HR and the Executive.
- `classifyAttendanceDay()` is the only place a day is decided, and HR4 can call its totals.
- A check-in under review counts only once accepted.
- F4's policies, columns and trigger, and HR1's policies and definers, are unchanged.
- No agent takes any step.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 5 design](../../03-roadmap-appendix/phase5.md) (§1, §2, §3, §4, §5, §10, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push of 01-12 to 07-12-2026 (seats protocol v2.1, `seats/readme.md` on `ops/seats`), or the lead's session. Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier);
  - `pnpm build` and `pnpm --filter web js-budget`.

  Run your own journeys through the lock (`pnpm --filter web e2e:seed && pnpm --filter web exec playwright test e2e/attendance.spec.ts --ignore-snapshots`) and say in the report which ran. A seat's integration prep runs the whole journey set and makes the Linux baselines (DECISIONS, 28-11 and 01-12-2026), so make no baseline yourself.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>" (or "lead's session"). Commit it with the subject `report: hr2-attendance-review <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: hr2-attendance-review blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last at the time you take `main` in (0304 on 01-12-2026, before F4's three). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the queue of 01-12-2026, [STATUS](../../10-status.md#in-progress)):**
- `f4-attendance-expenses`: **needed first.** It owns `attendance_events`, `attendance_sites`, the check-in, the selfie and its 90 days. Wait for it to merge, then take `main` in.
- `j6-qc-costs`, `tc3-reconciliation`, `d2-dispatch`, `tc4-connector-updates`, `j9-visit-booking`, `hp1-help`, `au1-autonomy` (the agent refusal sweep and autonomy), `dp1-privacy-rights`, `j4-subsidy`, `j7-whatsapp-documents` and `sr1-hardening`: none shares an object with HR2 beyond the registration points below. AU1 and DP1 redefine `app.platform_only_permissions()` and `app.role_may_hold()`, which HR2 does not touch.
- `chore/chromium-158`: no shared file.
- Briefed and waiting beside you:
  - `fn5-expense-approval` also waits for F4, and also decides by the manager's team (point 2's shared helper).
  - `hr3-incentives` waits for TC3, and shares no object with HR2.
  - `rp1a-reports`.
  - `fix/shell-menu-budget`, the menu's budget.
- After you: HR4 (the CA's monthly sheet), which reads this slice's month totals and FN5's and HR3's runs.

Whichever of you merges second renumbers its migrations and keeps the other's lines in every function, check and list both redefine.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are:
- `en.json`, `nav.ts` and `copy-lint.config.json`;
- `WORKSHOP_DEFAULTS`;
- the permission catalogue and seed;
- the event catalogue and worker registry;
- `MACHINES_IN_USE`;
- the testing lists and the retention list;
- `turbo.json` and `.env.example`.

## Report

### 02-12-2026, seat (cloud VM, slot worktree `/home/user/shakti-wt/hr2-attendance-review`, Postgres 54332): early check
**Base.** `origin/main` 16f1b2195 (F4 #349, FN5 #355) taken in by a merge commit first; no conflicts. Migrations 0336 (generated) and 0337 (custom), after main's 0335. Skills loaded: `add-table`, `add-command`.

**Built (early-check layer).**
- Permission `hr.attendance.read` (team, entity, all): catalogue (`packages/contracts/src/permissions.ts`), seed and oracle (`packages/db/seeds/role-permissions.ts`: Executive all, GM entity, Sales Lead team, Project Manager entity, HR all; no agent), description, role editor label (`en.json`), SECURITY §3.2 row. The `roles` journey's pictures change with it (integration prep).
- Contracts `packages/contracts/src/hr/attendance-review.ts`: states, decisions, day statuses and marks, the inputs and DTOs of the five commands.
- Schema `packages/db/src/schema/attendance-review.ts`: `regularisations` and `attendance_event_reviews` (append-only); on F4's `attendance_events` (schema file, HR2 lines only): unique `(id, entity_id)` for the reviews' composite key and the partial review-queue index `(entity_id, occurred_at, id) where needs_review`. Migration 0336 is drizzle-kit's, with the unique key moved above the foreign key that needs it.
- Migration 0337 (row security, all under HR2's header): `app.attendance_manages()`, `attendance_events_team_read` (F4's policies, columns and trigger unchanged), `app.attendance_roster()`, `app.attendance_leave_days()`, `app.attendance_person()` (see decisions), the non-definer helper `app.attendance_covers()` (no request role may call it), the policies of both tables, `app.regularisations_guard()`, the reviews' needs-review trigger and append-only trigger, column grants. HR1's `employees` and leave policies, `app.hr_manages()` and the leave guard are untouched; no `files` policy changes.
- `packages/domain/src/hr/attendance-day.ts`: `classifyAttendanceDay()`, `attendanceDayWindow()`, `attendanceTotals()` (HR4's month totals), exported from the domain index. `packages/domain/src/hr/attendance-load.ts`: the one loader that reads a span of days for a set of people (check-ins with their decisions, approved requests, holidays, leave through the definer, shifts) and classifies them; the request command uses it, and the queries will.
- `WORKSHOP_DEFAULTS.hr.missingCheckOut: 'half_day'`.
- Machine `regularisation` (`MACHINES_IN_USE`), docs regenerated.
- Commands (people only, registered, in the agent sweep's people-only inputs): `hr.regularisation.request`, `.approve`, `.reject`, `.cancel` (`commands/hr/regularisations.ts`), `hr.attendance.review` (`commands/hr/check-in-reviews.ts`). Deciders go through FN5's shared `assertManagesEmployee()` with `hr.attendance.manage` (held only at `all`), so HR and the Executive decide for anyone and everyone else only for the people they manage. No event.
- Web (registration only): error sentences (`errors.regularisation_*`, `errors.check_in_*`), Activity log labels and values (`screens/audit.ts`, `activity-details.tsx`), the browser copies of the value lists (`screens/contract-values.ts`).
- Registration lists: `ENTITY_TABLES`, the role × company fixture (a request per own, managed and unmanaged record; a review of the managed check-in) and `ATTENDANCE_ROW` rule (also now `attendance_events`' rule), `NARROWER`, `enum-sync`, the `app_reader` definer list. DATABASE §6.8 (two rows, `attendance_events` row) and §4.1 (four definers); `docs/data` and `docs/state-machines` regenerated.

**Tests added.**
- `packages/domain/src/hr/attendance-day.test.ts`, 20 cases: the window (day, night, no shift); on time, late a minute past the grace, half day, no check-out, absent; leave, holiday and weekly off over check-ins; a night shift across midnight; before joining and after leaving; waiting, accepted and rejected check-ins; an approved request replacing the times, the newest of two counting; today so far; no shift; and five seeded property sweeps (windows tile, a rejected check-in never changes a day, a waiting one changes only a day with nothing counted, never absent without a shift or outside the staff days, a month adds up).
- `packages/db/tests/security/attendance-review.test.ts`, 16 cases on real Postgres: fail closed; own, team and company readers on both pools, the Project Manager never through `employees`; the selfie reaches no team lead, GM or Project Manager; the roster (scope, no phone column, paging), the leave definer (dates only, scope) and `attendance_person()`; hand-written writes as `app_user`: one's own day, one's own request, a team lead outside the team, a GM and a Project Manager outside their team, another company, cancel only by the asker, nothing after a final state, each stamp in its step, column grants, one waiting request per day; reviews: own, outside scope, another company, once only, a note on rejection, only a check-in under review, final.
- `packages/domain/tests/commands/attendance-review.test.ts`, 13 cases: request (own, HR for anyone, nobody else; another company; agent refused at the guard; future, outside staff days, day off, no check-in, time outside the day, times backwards; one waiting); a day changes only once approved (waiting and rejected leave it absent, approved makes it present and `regularised`), the newest approved counting, the audit; never one's own day or request, a team lead/GM/Project Manager/another company refused; cancel; review counts only once accepted, rejected stays absent, own/outside scope/another company/not for review/already decided refused; the review's audit holds no position or distance.
- Extended: machine fixture and three guard cases (`machines.test.ts`), workshop defaults, F4's security test (the GM now reads the company's check-ins through `hr.attendance.read`), contract-values copies.

**Checks.**
- `pnpm test:security` (54332): db `86 files, 2656 passed`; domain `140 files, 2057 passed`; web `52 files, 595 passed | 2 skipped`; `Tasks: 4 successful, 4 total`. (A first run failed `fail-closed.test.ts` on three stored agent principals my command test had made with `createTestPrincipal`; the test now uses `principalFor`, and I removed those three rows from my slot's database.)
- Unit: domain `3519 passed`; db `197 passed`; contracts `349 passed`; web `audit`, `catalogue`, `i18n`, `errors-catalogue`, `nav`, `contract-values`, `activity` green.
- `pnpm typecheck` whole repository once (web then failed on the activity lookup's two new groups, fixed), then `@shakti/domain`, `@shakti/db` and `web` typecheck clean.
- `pnpm exec eslint --max-warnings 0` on `packages/contracts`, `packages/db`, `packages/domain`, `apps/web/src/screens`, `apps/web/src/components/activity`: clean. Whole-repository `pnpm lint` not yet run (the final check).
- `pnpm copy-lint`: clean. `pnpm format:check`: clean. `pnpm db:generate`: no changes. `pnpm db:docs`, `machines:docs`: regenerated, their tests green.
- Not yet: build, `js-budget`, journeys (no screens yet), `EXPLAIN (ANALYZE)` (with the queries).

**Decisions the brief did not settle.**
1. **`app.attendance_person(employee)`**, a fourth definer: the commands need the person's sign-in and manager to apply the shared team rule and the never-one's-own guard, and the Project Manager reads no `employees` row. It answers the same cover as the leave definer (own record, `hr.attendance.manage`, `hr.attendance.read` for the company, or the people managed at team scope), never a phone.
2. **The roster takes a fifth argument**, `p_staff_from date default null` (people on the staff on or after that day), so a month's page leaves out people who left before it without short pages. It also answers the caller's own record with the people they manage, so a team lead's own row shows in Team attendance (the journey's "the lead's own row shows no decision").
3. **The leave definer answers the caller's own record too**, whatever their grant, so My attendance reads leave the same way as the team views.
4. **The update policy of `regularisations` does not filter on `requested`**: a move on a decided request reaches the guard and the machine (`regularisation_transition_not_allowed`), not a silent "not found". Commands read the request, check the machine and the scope, then lock it and check the machine again on the locked state.
5. **The machine's record is `{ state, employeeUserId, callerAsked }`**, as the leave machine's, so the fixtures can drive it; the command works `callerAsked` out from `requested_by`.
6. **Approve carries no note**; only a rejection's note is stored (`regularisations_rejected_check`), as "each stamp only in its own step".
7. **Today:** a day whose window is still open with a check-in counted or waiting takes the status it has so far (late or present while still at work, with no `no_check_out` mark until the window ends); with nothing recorded it is `not_due`. A waiting check-in today on a day off shows the day off.
8. **A person with no shift** and only a check-in waiting for review is `waiting_review` (not `not_due`).
9. **`outside_geofence`** marks a day with any of its check-ins outside the geofence, whatever their decision.
10. **A regularisation's times may not be ahead of now** (`regularisation_time_ahead`), besides being inside the day's window.
11. **Uses the person's current shift for every day** (no shift history in HR1), as the brief says.
12. **A check-in is reviewed with a trigger guard** (`app.attendance_event_reviews_check()`) refusing a check-in not marked for review for any writer, beside the insert policy, since no foreign key can say "only `needs_review`".

**For the lead.** The two migrations' numbers are as of main 0335. 0337 was edited once after it ran on my slot's database (the update policy above); I rolled my own 0337 back by hand as the migrator (dropped its objects and its `__drizzle_migrations` row) and re-applied it, and `db:verify` passes. Nothing else in the slot's database was changed except the three test principals named under Checks.

### 02-12-2026, seat (cloud VM, slot worktree `/home/user/shakti-wt/hr2-attendance-review`, Postgres 54332, app 3032): done
The early check was accepted with decisions 1 to 12. The branch continues from 3ebe023bf; `main` was not taken in again (it moved to ffba9af06, J6, with no shared file).

**Built (this lane).**
- Migration 0338 `app.attendance_people(employee_ids)` (decision 13): the people of the review queue and the waiting requests, by id, at most 500, under the same cover as `app.attendance_person()`, with their names and never a phone (a Project Manager reads no `employees` row). DATABASE §4.1 row; in the `app_reader` definer list.
- Contracts (`packages/contracts/src/hr/attendance-review.ts`): the inputs and DTOs of the six reads, `ATTENDANCE_PAGE_SIZE` 50.
- Queries (`packages/domain/src/queries/hr/attendance.ts`, exported, in the reader-parity sweep): `readMyAttendanceMonth`, `readTeamAttendanceDay`, `readTeamAttendanceMonth` (a page of 50 by name from the roster), `listCheckInsToReview` (oldest first, office or site, distance, accuracy, `canDecide`, the selfie's id only to `hr.attendance.manage`), `listRegularisations` (`waiting` for a company's deciders with `canDecide`, `mine` for the person with `askedByMe`), `listAttendanceSites`, and `attendanceMonthTotals()`, the one function HR4 calls. A reader at team scope names their people first (the roster), so the planner serves the lists by person.
- Actions `apps/web/src/actions/attendance.ts`; page helpers `apps/web/src/screens/attendance.ts`; components `components/hr/my-attendance-screen.tsx`, `team-attendance-screen.tsx`, `offices-screen.tsx`, `attendance-text.tsx`.
- Pages: My attendance `/hr/attendance` (menu `hr.attendance.record:own`; the month by day with totals, Ask to correct a past working day with the times and a reason, the person's corrections with Take back; the note that the photo is seen only by the person, HR and the Executive); Team attendance `/hr/attendance/team` (menu `hr.attendance.read:team`; company, day and month pickers; check-ins to review with Accept, Reject with a note and Accept all shown; corrections to decide with Approve and Turn down with a note; the day and the month's totals; each list a page of 50 at its own cursor; decisions only where `canDecide`, never on one's own row; See photo only for HR and the Executive); HR › Offices `/hr/offices` (`hr.employee.write:all`; list, add, edit, archive and use again through F4's `hr.attendance.site.set`).
- Copy `hr.attendance.*`, the three menu labels and hints in `en.json`; six button keys in `copy-lint.config.json`.
- Budgets (`apps/web/js-budget.json`, a checks file: the pull request needs the owner's `checks-ok`): the three new pages at their size plus 5 % (`/hr/attendance` 251, `/hr/attendance/team` 252, `/hr/offices` 250), and thirteen shared pages raised by 1 kB (`/inventory/serials/[id]` by 2) for the shell's three new menu entries; `fix/shell-menu-budget` has not merged, so the raises stay.
- Journeys `apps/web/e2e/attendance.spec.ts` (3 tests × 3 projects, axe on each screen, two snapshots with every date masked: `attendance-ask-dialog`, `attendance-turn-down-dialog`); seed `apps/web/e2e/setup/attendance.ts` with `e2e/support/attendance.ts` (decision 14), wired into `seed.ts` and `SeededUsers.attendance`.
- Spike `packages/domain/tests/spike/attendance-review-explain.ts`.
- Documents: phase5 §7.4 "Built (HR2)", DATABASE §4.1 (`app.attendance_people()`), SECURITY §8 (the F4 sentence names HR2's readers, never the selfie), PRD HR-01's test row; `docs/data` regenerated.

**Tests added (this lane).**
- `packages/domain/tests/queries/attendance-review.test.ts`, 11 cases on real Postgres: the person's month (statuses, marks, minutes, waiting request, totals), no record and another's record refused; the team lead's team with their own row marked; the GM and the Project Manager the whole company over pages of 50; a reader outside the grant and another company; the review queue (lead decides his team, never his own, no selfie; GM and Project Manager see the company but decide only for their team, the Project Manager for his engineer; HR decides for anyone and alone sees the selfie); the waiting requests and the person's own; the offices.
- `packages/db/tests/security/attendance-review.test.ts`: one more case (17), `app.attendance_people()`'s cover on both pools.
- Reader parity: the six queries added. Journeys: 3 tests, 9 runs.

**Checks.**
- `pnpm test:security` (54332), last run: db `86 files, 2657 passed`; domain `141 files, 2068 passed`; web `1 failed | 594 passed | 2 skipped` — `tests/sync.test.ts` "pages a round…" ("the pull never finished": a Project Manager's pull of company 2 at 3 a page needs more than 99 pages on this database after the journey seed's items and projects; it passed at the early check before any journey ran on it, and no HR2 code is on the sync path; my query test's office is now one fixed row, so it no longer adds one per run). An earlier run of the same suite failed `alert-counts.test.ts` on the journey seed's Co-pilot spend cap of company 3 (`agent_configs`); I removed that seed row from my slot's database, and the next run passed it. Both come from running the journeys on the suites' database; a fresh database for the integration prep clears them.
- `pnpm lint` (whole repository, through the lock): clean. `pnpm typecheck` per workspace (contracts, db, domain, web): clean. Unit: domain `137 files, 3519 passed`; web `190 files`, all but `nav.test.ts` green on the first run, which I fixed (the page's guard call on one line). `pnpm copy-lint`: clean. `pnpm format:check`: clean. `pnpm db:generate`: no changes. `db:docs`, `machines:docs`: regenerated.
- `pnpm build`: passes (the first run failed on the seed's transaction typing, fixed). `pnpm --filter web js-budget`: "Every page is within its budget (105 pages)".
- Journeys (through the lock, after `e2e:seed`): `playwright test e2e/attendance.spec.ts --ignore-snapshots` `28 passed` (setup and the three projects); the neighbours `hr.spec.ts`, `expense-approval.spec.ts`, `roles.spec.ts`, `access.spec.ts`, `expenses.spec.ts` `76 passed`. No baseline made (the integration prep makes them; `roles` changes with the new grants, and the two new attendance pictures are new).

**EXPLAIN (ANALYZE)** at volume (2,000 people of company 1, 248,237 check-ins over 31 days, 31,130 of them under review, 615 requests; `attendance-review-explain.ts`):

| Plan | Time | Served by |
|---|---|---|
| My attendance: a month of check-ins with their decisions | 1.0 ms | `attendance_events_employee_idx` (124 rows) |
| My attendance: the month's waiting requests | 0.09 ms | `regularisations_employee_idx` |
| Roster, a page of 50, as the GM / as the team lead | 1.1 / 0.8 ms | the definer; inner statement 0.1 ms on `employees_entity_name_idx` |
| Team day, a page of 50, as the GM | 1.1 ms | `attendance_events_employee_idx` |
| Team month, a page of 50, as the GM | 3.8 ms | `attendance_events_employee_idx` (6,200 rows) |
| Team month, the team lead's 11 people | 30.2 ms | `attendance_events_employee_idx` (1,364 rows); the time is `app.attendance_manages()` per row in `attendance_events_team_read` |
| Leave definer, a page of 50 | 2.0 ms | the definer |
| Review queue as HR | 0.3 ms | `attendance_events_review_queue_idx` (51 rows) |
| Review queue as the team lead | 7.3 ms | `attendance_events_employee_idx` on his people, then the anti-join |
| Waiting requests as the GM | 0.2 ms | `regularisations_waiting_idx` (51 rows) |
| The lists' people, a page of 50 | 1.5 ms | the definer |

The reviews' anti-join scans `attendance_event_reviews` sequentially in the spike because it holds 3 rows; with reviews, `attendance_event_reviews_event_unique` serves it.

**Decisions the brief did not settle (this lane).**
13. **`app.attendance_people(employee_ids)`** (0338), a fifth definer beside decision 1's: the review queue and the waiting requests name people the Project Manager cannot read in `employees`.
14. **The journeys' seed** puts the asker on a working pattern of its own (09:30 to 18:00, no day off) that is archived, so no list of shifts (and no `hr-shifts` picture) shows it, and the leave journeys count the same days as without a shift. Each project has three days of its own, 2 to 10 days back; every seed removes the check-ins it wrote before (by their selfies' keys, as the table owner), their decisions and the asker's corrections of those days, then writes them again. The team lead gets a check-in of his own waiting on each project's day, for "no decision on his own row".
15. **Ask to correct** is offered on a past or present working day with nothing waiting (absent, half day, late, present, waiting for review, and today); a check-out time earlier than the check-in time is read as the next morning.
16. **Approve** runs at once from the row; **Reject** and **Turn down** open a dialog with the note (3 to 300 characters) the person sees.
17. **The menu** puts My attendance and Team attendance under daily work, Offices under administration; the month pickers offer the last twelve months; Team attendance opens on today in India.
18. **The month's totals on My attendance** are shown as a line of counts, Days present with a half day as a half.

**Unfinished or uncertain.**
- `tests/sync.test.ts` fails on this slot's database for the reason above; I expect it green on the integration prep's fresh database.
- The team lead's month at 50 people of his own would cost about 4 times the 30 ms measured for 11, from the per-row team check in the check-ins' policy; teams are far smaller.
- The `roles` journey's pictures change with the new grants, and the two new attendance pictures have no baseline yet.

### 02-12-2026, seat (cloud VM, slot worktree `/home/user/shakti-wt/hr2-attendance-review`, Postgres 54332, app 3032): fixes
The one fix round, from `73ca42bfb`, on the lead's note: all eight findings as the review proposes. `main` was not taken in. Skills: none new (the recipes were loaded at the build).

**Fixed.**
1. **HR4's totals for any number of people** (`packages/domain/src/hr/attendance-load.ts`): `loadAttendanceDays()` reads leave through `app.attendance_leave_days()` a block of `LEAVE_DAYS_BLOCK` (500, exported) people at a time, so `attendanceMonthTotals()` counts every person's leave for a company of any size. The definer is unchanged (it still answers nothing past 500).
2. **The ask dialog's picture** masks the Reason box beside the heading (`e2e/attendance.spec.ts`).
3. **The seed in one transaction** (`e2e/setup/attendance.ts`): the days are worked out first, then everything (the shift, the triggers' disable, delete and enable, the check-ins) runs in one `m.begin()`, so a seed stopped halfway leaves no append-only trigger off and no day half written. The helpers take the transaction's type (`Tx`, from `Sql.begin`'s callback), which is what had failed the build before.
4. **The first journey is safe to retry**: on `testInfo.retry > 0` it reads the absent day as the first attempt left it (asked for, or already corrected) and her check-in (accepted or not), and goes on from there; the request and her correction are found by the day, not the run's word. The phone project's retry in the first run below passed this way.
5. **HR › Offices journey**: HR opens `/hr/offices?company=1`, axe, opens Add an office, axe and the picture `attendance-office-dialog` (the empty form, nothing that changes), adds the run's own office, sees it in use, archives it and sees Use again. The seed removes the journeys' offices (`Journey office ` and no check-in naming one) in its transaction. **Unit tests** `apps/web/src/screens/attendance.test.ts`, 12 cases: `canAskToCorrect()` (working days, days off and leave, today and days to come, a correction waiting), `instantOf()` (India time, a check-out on the next day across a month and a year, refused times), the three addresses with their cursors, `dateParam()`, `attendanceCursor()`, the twelve months and `hoursAndMinutes()`.
6. **A decision never ahead of the database clock**: a new custom migration, `0339_hr2_regularisation_decided_at.sql`, redefines `app.regularisations_guard()` as 0337 has it plus one rule: `decided_at` no later than `now()` and FN5's two minutes for the app's clock, for every move (approve, reject, cancel). A new migration rather than an edit of 0337, since 0337 has run on this slot's database and the migrator checks each applied file's hash. The lead may fold it into 0337 at the renumbering. DATABASE §6.8's row (and `docs/data`) and phase5 §7.4's Built note say so. The optional check of the window again at approve is not added: times are fixed after the request (column grants), and a shift change between request and approval is HR4's question with shift history.
7. **HR takes back a correction it asked for**: Team attendance's waiting list offers Take back on a row the caller asked for (`askedByMe`, still waiting), through `hr.regularisation.cancel`; copy `hr.attendance.team.takeBack`, `takeBackLabel`, `takenBack`.
8. **My attendance pages the person's corrections**: the page reads `?requestCursor=`, and the list shows Older corrections (`hr.attendance.mine.nextPage`) while there are more; `myAttendanceHref()` takes the cursor.

Found by the new Offices journey and fixed: on the phone, axe failed `label-content-name-mismatch` on an archived office's Use again button ("Use {name} again" did not hold the visible text); the label is now "Use again: {name}".

**Tests added (this round).**
- `packages/domain/tests/queries/attendance-review.test.ts`: one case (12), `attendanceMonthTotals()` for 501 people, the asker last, reads her two approved leave days (as for her alone).
- `packages/db/tests/security/attendance-review.test.ts`: one case (18), a decision stamped a day ahead and a cancel 10 minutes ahead refused, one a minute ahead accepted.
- `apps/web/src/screens/attendance.test.ts`: 12 cases (new file).
- Journeys: one more test (4 tests, 12 runs).

**Checks (each through the lock).**
- `pnpm test:security` (54332): db `86 files, 2658 passed`; domain `141 files, 2069 passed`; web `52 files, 595 passed | 2 skipped`; `Tasks: 4 successful, 4 total`. Neither earlier failure recurred: `tests/sync.test.ts` and `alert-counts.test.ts` passed (this suite ran before this round's journey seeds; the slot's database is still the aged one, so they may come back after more seeds there, as the done report says).
- Typecheck: `@shakti/domain`, `@shakti/db`, `web`: clean. ESLint `--max-warnings 0` on `packages/domain/src/hr`, `packages/domain/tests/queries`, `packages/db/tests/security`, `apps/web/e2e`, `apps/web/src/screens`, `apps/web/src/components/hr`, `apps/web/src/app/(bos)/hr`: clean; whole-repository `pnpm lint` (final): clean.
- Unit: web `191 files, 1411 passed | 1 skipped`; domain `137 files, 3519 passed`; db `16 files, 197 passed`.
- `pnpm copy-lint`: clean. `pnpm format:check`: "All matched files use Prettier code style". `pnpm db:docs`: regenerated (the 0339 snapshot and the §6.8 row).
- `pnpm build`: passes. `pnpm --filter web js-budget`: "Every page is within its budget (105 pages)"; `js-budget.json` unchanged.
- Journeys (`e2e:seed`, then `playwright test … --ignore-snapshots`): first run `e2e/attendance.spec.ts` 29 passed, 1 failed (the phone's Offices axe, above), 1 not run; after the fix, `e2e/attendance.spec.ts e2e/hr.spec.ts` `43 passed`. No baseline made: `attendance-office-dialog` is a new picture for the integration prep, beside the two attendance pictures and the `roles` pictures.

**Decisions (this round).**
19. Finding 6 is a new migration (0339), not an edit of 0337, for the reason under 6.
20. The journeys' offices are named `Journey office <run word>` and archived at once, so no check-in in company 1 is measured from them; the seed deletes them only when no check-in names one.
21. The restore button's label is "Use again: {name}", so the spoken name starts with the visible text.

**Unfinished or uncertain.**
- None of the round's findings is left. The aged-database failures of the done report did not recur in this round's suite run; they remain possible on this slot's database after more journey seeds, and the integration prep's fresh database clears them.
- The empty commit `358cf132f` marks the point where the round's checks were green; its changes are in `d8669e543` and `d2cc58b77`.

### Integration prep, 02-12-2026, prep lane (cloud VM, slot worktree `/home/user/shakti-wt/hr2-attendance-review`, Postgres 54331, app 3031; `integrate.sh` on 54340)
Opus 5.5 at high. `main` `cbff63f3d` (J6 #356, J4 #357, the lint in seven parts #358, Chromium 158 #342) was taken in by the merge commit `8e3cb23dc`, from the pre-merge commit `60d4b67e4` (saved in `../hr2-attendance-review-premerge.sha`), as [slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice) says. The lead's fix round `60d4b67e4` was not checked again.
- **Conflicts:** twelve. `en.json` went through `merge-json.py` (no key changed on both sides), the copy-lint config through `merge-copylint.py`, and the machine registry and `screens/contract-values.ts` through `merge-union.py` (three hunks, each read: HR2's `regularisation` machine beside J6's `qc_inspection` and J4's `project_surya_ghar` and `subsidy_gate`; HR2's and J6's contract types). The generated data documents and the migration meta took `main`'s side, then `renumber-migrations.mjs` and `db:docs` rewrote them.
- **`js-budget.json`:** three hunks, where HR2 and J6 or J4 had each raised `/admin/integrations`, `/price-master`, `/inventory/hubs` and `/inventory/serials/[id]` by 1 kB from the same base. `main`'s side was kept, then the merged build measured (below): `/inventory/hubs` 238.4 of 250 and `/inventory/serials/[id]` 234.6 of 246 kB hold `main`'s limits; the other two are raised. HR2's other raises merged without a conflict and stay.
- **Install:** `pnpm install --offline --frozen-lockfile` failed (`ERR_PNPM_NO_OFFLINE_META` for `@anthropic-ai/sdk`: the VM's store lacks its metadata), so `pnpm install --frozen-lockfile` ran, as `integrate.sh`'s install step does. The lockfile is `main`'s; only `@sparticuz/chromium` moved (153 to 158). The renumbering ran again after the install.
- **`.env`:** every key of the merged `.env.example` is present; every URL stays on 54331.

**Migrations:** `renumber-migrations.mjs origin/main 60d4b67e4` moved HR2's four after J4's 0340 (journal time 1796170586880), each SQL file as written (compared byte for byte):
- 0336_hr2_attendance_review → **0341** (1796196683911)
- 0337_hr2_attendance_review_rls → **0342** (1796196702058)
- 0338_hr2_attendance_people → **0343** (1796201249841)
- 0339_hr2_regularisation_decided_at → **0344** (1796209709731)

`pnpm db:generate`: "No schema changes, nothing to migrate". DATABASE's eight HR2 lines (§4.1's five definers, §6.8's `attendance_events`, `regularisations` and `attendance_event_reviews`) now cite 0341 to 0344; `db:docs` ran after that edit. The code cites no number.

**Redefinitions checked against `main`'s latest:**

| Object | `main`'s latest | Result |
|---|---|---|
| HR2's functions: `app.attendance_manages`, `attendance_covers`, `attendance_roster`, `attendance_leave_days`, `attendance_person` (0342), `attendance_people` (0343), `app.regularisations_guard` (0342, again in 0344), `app.attendance_event_reviews_check` (0342) | none | New names; no migration on `main` defines any of them. 0344 redefines only HR2's own guard. |
| `app.platform_only_permissions()` | J9's 0328 | Not redefined by HR2 (no platform-only key). |
| F4's attendance definers and policies (0317, 0318), FN5's expense guards (0335), HR1's `app.hr_manages()` and `app.leave_requests_guard()` | as on `main` | Not redefined. HR2 adds the policy `attendance_events_team_read` beside F4's and the key `attendance_events_id_entity_unique`; neither name is used on `main`. |
| `app.file_purpose_grant()`, `files_purpose_check` | J6's 0337 (`qc_photo`) | Not redefined by HR2; no `files` policy changes. |
| Check constraints | — | Only on HR2's own two tables (`regularisations_*`, `attendance_event_reviews_*`). |
| Foreign keys | — | Only on HR2's own two tables, to entities, principals, employees `(id, entity_id)` and attendance events `(id, entity_id)`; none on a customer or lead. J6's and J4's migrations (0336 to 0340) touch no HR table. |

**Shared lists, a key used twice:**
- **Fixed, the matrix fixture's offsets** (`e012d547d`): HR2's three regularisations and its review used `per(e, 0xd8)` to `0xdb`, which J4's project, application, gate and event use too. They are other tables, so nothing failed, but it is T1's clash: HR2's rows now use the free 0xcb to 0xce, with a comment.
- **Fixed, the typecheck right after the merge** (`e012d547d`): `nav.ts` imported `ClipboardCheck` twice (HR2's Team attendance and J6's Checklists, no conflict marker), `TS2300`. HR2's import was removed; both entries keep the icon (one in the work group, one in admin), which the lead may want to tell apart.
- None found in: `en.json`, the copy-lint config and `js-budget.json` (parsed for duplicate keys); the menu's ids and hrefs; the permission catalogue, its seed and the role grants (each key no more often than on either side); the command and machine registries; the testing lists; the audit labels and field kinds (`screens/audit.ts`: HR2's seven fields once each; `catalogue.pump_curve.set` twice is `main`'s, in two maps); the journey users (HR2 adds none; its seed's ids come from `newId()`).

**`integrate.sh` in parts** (through `heavy.sh`, each on a fresh Postgres on 54340, never the e2e step):
- **`install lint format copylint generated typecheck`** (on `e012d547d`): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- **`unit`:** `=== INTEGRATION PARTIAL (unit)`. contracts 27 files, 349; db 16 files, 198; domain 139 files, 3,575; web 194 files, 1,425 (1 skipped); tokens 146; ui 107; tally-connector 68 (1 skipped); voice 49; voice-agent 23; copy-lint 17; `@shakti/field` jest 15 suites, 68 tests.
- **`security dbverify`:** `=== INTEGRATION PARTIAL (security dbverify)`. db 88 files, 2,791 passed; domain 143 files, 2,100 passed; web 52 files, 595 passed, 2 skipped. `db:verify`: "every migration is applied as it is on disk".
- **`audit build jsbudget gitleaks`:** the first run ended `=== INTEGRATION FAILED`, on `jsbudget` alone: `/price-master` 254.2 of 254 kB and `/admin/integrations` 248.4 of 248 kB, the shared menu carrying HR2's three entries beside J6's Checklists and J4's Subsidy approvals. Both raised by 1 kB with the measure in the reason (`fbd506222`). Run again: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. The audit: "All found vulnerabilities were already reviewed" (5 moderate, ignored), nothing new. jsbudget: "Every page is within its budget (107 pages)"; closest to their budgets `/price-master` 254.2 of 255, `/admin/integrations` 248.4 of 249, `/leads` 251.8 of 252, `/converting` 213.8 of 214. gitleaks: 26 commits scanned, no leaks.

**Journeys and Linux baselines** (`e2e:snap -- --project=<project>`, through `heavy.sh`; each run on its own fresh database from `fresh-db.sh shakti-pg-hr2-attendance-review 54331`, the seed migrating and seeding it; the update run with `--update-snapshots=changed`, the verify run on a second fresh database; the build of `fbd506222`, which the later commits do not change):

| Project | Update | Verify | Commit |
|---|---|---|---|
| desktop-light | 314 passed, 1 failed, 1 skipped; 50 changed, 3 new | 315 passed, 1 skipped, nothing changed | `52a0e9c76` |
| desktop-dark | 299 passed, 17 skipped; 50 changed, 3 new | 299 passed, 17 skipped, nothing changed | `4bae0b240` |
| phone | 299 passed, 17 skipped; 9 changed, 3 new | 299 passed, 17 skipped, nothing changed | `8d573c9eb` |

- **Failed in desktop-light's update, broken by the merge, fixed:** `leads.spec.ts:66` (WEB-1), "/leads sends 50.3 kB of HTML (gzip), over its document budget of 50 kB", on both tries. J6 had raised it to 50 at 49.3 kB; HR2's attendance sentences and the tele-caller's My attendance entry beside J6's and J4's take it over. Raised by 1 kB with the measure in the reason (`1b8914adf`); the test takes no picture, and it passed in the verify run.
- **New (3 per project), HR2's own screens, each opened:** `attendance-ask-dialog` (the Reason box and the heading masked, so the review's finding 2 holds: it verified with nothing changed on all three projects), `attendance-turn-down-dialog` (the Note box and heading masked) and `attendance-office-dialog` (the empty form). Each is laid out cleanly in both themes and on the phone, where the buttons stack.
- **Changed on both desktop projects (50 each, the same files), measured against the old picture and opened where the change was not the menu's alone:**
  - **The menu (40 pictures):** only the menu's mask grows, by one entry for every staff role (My attendance; 7,582 pixels at 8,612 to 231,646 for a tele-caller), two for a team lead, the GM or the Project Manager (15,164 pixels) and three for the Executive and HR (My attendance, Team attendance and Offices; 22,746 pixels). `project-page` and `schedule-board-day` show the same at the menu's foot (2,230 and 1,115 pixels).
  - **The home pages (7):** `home-executive`, `home-general-manager`, `home-team-lead`, `home-accounts` and the three `home-caller-*` pictures gain HR2's cards under Where to go (My attendance; Team attendance; Offices for the Executive), so later cards move along and the page grows by a row (108 pixels) where the cards wrap.
  - **`notification-centre`:** the caller's home page behind the panel, with its new card.
  - **`roles`:** the permission counts rise by one for the roles HR2 grants `hr.attendance.read` (for example 83 to 84, 46 to 47).
  - **`project-page-engineer`:** the menu's mask, and J6's Quality checks tab beside Steps. `main`'s baseline lacked the tab (under the 1 % allowance); this full run on a fresh database is what CI's run shows.
- **Changed on the phone (9):** no menu shows, so only the seven home pages (one card per HR2 entry the role sees, about 110 pixels each), `notification-centre` (the caller's home behind it) and `roles` (the counts).
- The skips are as on `main`: one on desktop-light, and the desktop-light-only journeys on the other two projects.

**`main` has moved since** (fetched at the end of this lane): to `e8073244f`, with #360 (lint), J7 #359 (migrations **0341 to 0344**, which redefine `app.platform_only_permissions()` in 0342) and RP1a #361. HR2's four migrations share J7's numbers, so the lead's re-take moves them to 0345 to 0348 (`renumber-migrations.mjs origin/main 60d4b67e4`, which keeps each moved file's SQL) and DATABASE's eight HR2 lines with them. J7's and RP1a's migrations touch no attendance, regularisation or employee object, and HR2 still redefines nothing of `main`'s. They change `nav.ts`, `js-budget.json`, `en.json`, the matrix fixture, the command, machine and event-worker registries and 90 pictures, so the re-take needs the same checks for keys used twice and for budgets, and the baselines of every menu picture again.

**For the lead:**
- `js-budget.json` is a checks file: this branch raises `/price-master` (255), `/admin/integrations` (249) and the `/leads` document (51), each with the merged measure in its reason, so the pull request waits for the owner's `checks-ok`.
- HR2's Team attendance and J6's Checklists share the `ClipboardCheck` icon (in different menu groups).
- Nothing was found unstable between update and verify: the ask dialog's Reason box is masked (review finding 2, fixed in the fix round), and its picture verified unchanged on all three projects.

### Integration ahead-prep on the menu slice's head, 02-12-2026, prep lane (lead's cloud VM, scratch branch `prep/hr2-attendance-review`, slot worktree `/home/user/shakti-wt/hr2-attendance-review`, Postgres 54351, app 3051; `integrate.sh` on 54340)
Opus 5.5 at high. As [slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice) (Ahead-prep) says, from `feat/hr2-attendance-review` `05dd6fce4` (saved in `../hr2-attendance-review-premerge2.sha`), pushed as the new branch `prep/hr2-attendance-review`:
- **Merged:** `origin/main` `e8073244f` (J7 #359, #360, RP1a #361) by `b17044a6a`; then the menu slice's head `origin/fix/shell-menu-budget` `c0f389533` (#352) by `b70acecea`, with no conflict; then, at the lead's word, `origin/main` `650f41bb9` (#362, the expense list's cursor, and #352 itself, merged meanwhile) by `76c980e65`, which brought only #362's three domain files (`expense-approval.ts`, its test and its timing spike), with no conflict. The branch is now `main` plus HR2.
- **Conflicts in the first merge:** `en.json` through `merge-json.py` (no key changed on both sides), the copy-lint config through `merge-copylint.py`, `screens/contract-values.ts` and the machine registry through `merge-union.py` (two hunks, each read: RP1a's report types and J7's `documents_requested` purpose beside HR2's attendance types; J7's `document_filing` machine beside HR2's `regularisation`), `docs/02-prd.md` by hand (HR2's HR-01 row and HR-02 to HR-04, then RP1a's RPT-01 and RPT-02 rows), and `main`'s side for the generated data documents, the migration meta, 42 pictures (remade below) and `js-budget.json` (below).
- **Install:** `pnpm install --offline --frozen-lockfile`: the lockfile is `main`'s, nothing to do. The renumbering ran after it.
- **`.env`:** every key of the merged `.env.example` is present; every URL stays on 54351.

**Migrations:** `renumber-migrations.mjs origin/main 05dd6fce4` moved HR2's four after J7's 0344 (journal time 1796170590880), each SQL file as written (compared byte for byte), each journal time HR2's own and after `main`'s:
- 0341_hr2_attendance_review → **0345** (1796196683911)
- 0342_hr2_attendance_review_rls → **0346** (1796196702058)
- 0343_hr2_attendance_people → **0347** (1796201249841)
- 0344_hr2_regularisation_decided_at → **0348** (1796209709731)

`pnpm db:generate`: "No schema changes, nothing to migrate". DATABASE's eight HR2 lines (§4.1's five definers, §6.8's `attendance_events`, `regularisations` and `attendance_event_reviews`) now cite 0345 to 0348; J7's own 0341 lines are unchanged. `db:docs` and `machines:docs` ran after that edit. The code cites no number.

**Redefinitions checked against `main`'s latest:** HR2 redefines nothing of `main`'s.

| Object | `main`'s latest | Result |
|---|---|---|
| HR2's functions (`app.attendance_manages`, `attendance_covers`, `attendance_roster`, `attendance_leave_days`, `attendance_person`, `attendance_people`, `regularisations_guard`, `attendance_event_reviews_check`), its policies (`attendance_events_team_read`, `regularisations_*`, `attendance_event_reviews_*`), the key `attendance_events_id_entity_unique` and the index `attendance_events_review_queue_idx` | none | No migration on `main` names any of them. 0348 redefines only HR2's own guard. |
| `app.platform_only_permissions()` | J7's 0342 (J9's list plus `documents.classify`) | Not redefined by HR2 (no platform-only key). |
| F4's attendance definers and policies (0317, 0318), FN5's expense checks and guards (0335), AU1's notice checks (0322), HR1's `app.hr_manages()` and `app.leave_requests_guard()`, `app.file_purpose_grant()` and `files_purpose_check` | as on `main` | Not redefined; HR2's 0348 only names FN5's two-minute allowance in a comment. |
| J7's 0341 to 0344 | — | Touch only `document_*`, `whatsapp_templates_purpose_check`, a `files` read policy and `app.platform_only_permissions()`; no attendance, regularisation or employee object. RP1a and #362 have no migration. |
| Check constraints and foreign keys | — | Only on HR2's own two tables, as in the previous entry. |

**Shared lists, a key used twice:** none. The matrix fixture: HR2's rows keep 0xcb to 0xce, each used once; J7's rows take 0xd0 to 0xd4 (0xd0 and 0xd1 are also TC3's and J6's ids on other tables, `main`'s own). The menu's ids and hrefs, `en.json`, the copy-lint config and `js-budget.json` (parsed for duplicate keys), the permission catalogue, the command and machine registries and the testing lists: each key once. Typecheck right after the merges: clean. The menu slice draws every `NAV_ITEMS` entry from its server sprite, so HR2's three entries (My attendance, Team attendance, Offices) needed no change; its tests (`nav-entries.test.ts`, `nav.test.ts`) pass with them.

**`js-budget.json`** (`78773bb90`): taking `main`'s side of the conflicted file took the whole file, so HR2's earlier raises (on `/admin/activity`, `/admin/agents`, `/admin/integrations`, `/calling`, `/catalogue`, `/converting`, `/customers/[accountId]`, `/imports/[entityId]/[jobId]`, `/imports/new`, the stock card, `/price-master` and the `/leads` document) and its own three pages went with it. The first build on the menu slice's head measured every shared page within the menu slice's budget without HR2's raises (for example `/price-master` 246.7 of 254, `/catalogue` 245.3 of 253, `/admin/integrations` 241.0 of 248, the stock card 246.3 of 254, `/converting` 206.1 of 214), so none is raised again. HR2's own pages are set to their measure plus 5 %, with the measure in the reason: `/hr/attendance` 243 (231.0 kB), `/hr/attendance/team` 244 (231.7 kB), `/hr/offices` 242 (229.6 kB). The `/leads` document stays at `main`'s 51 kB, and `leads.spec.ts`'s document check passed in every journey run below.

**`integrate.sh` in parts** (through `heavy.sh`, each on a fresh Postgres on 54340, never the e2e step):
- **`audit build jsbudget gitleaks`**, first on `b70acecea` to measure: `=== INTEGRATION FAILED`, on `jsbudget` alone (HR2's three pages had no budget); then on `78773bb90`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, every step rc=0. The audit: "All found vulnerabilities were already reviewed" (5 moderate, ignored); the build 2 tasks, 0 cached; "Every page is within its budget (110 pages)"; gitleaks "no leaks found".
- **`install lint format copylint generated typecheck`** (on `78773bb90`): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0; typecheck 12 of 12 tasks.
- **`unit`:** `=== INTEGRATION PARTIAL (unit)`, rc=0, 12 of 12 tasks: contracts 349; db 200; domain 3,613; web 1,460 (1 skipped); tokens 146; ui 107; tally-connector 68 (1 skipped); voice 49; voice-agent 23; copy-lint 17; `@shakti/field` 68.
- **`security dbverify`:** `=== INTEGRATION PARTIAL (security dbverify)`, both rc=0: db 89 files, 2,812 passed; domain 147 files, 2,187 passed; web 52 files, 595 passed, 2 skipped. `db:verify`: "every migration is applied as it is on disk".
- **After #362** (on `76c980e65`), the parts it can touch: `typecheck unit security dbverify`. Typecheck 12 of 12 and the unit tests as above (domain 3,613). The security suite's first run failed one case of `main`'s, `fail-closed.test.ts` "pin_codes returns zero rows when the context has an empty entity scope" (`expected 0 to be greater than 0`): `pin_codes` has no seed rows, so the case counts rows that other files' fixtures (`tests/fixtures/crm.ts`, `pin-codes.test.ts`) insert and delete while it runs; no HR2 or #362 code touches it, and it passed in the run before. Run again with the same order (the failed file first): the same failure. Vitest had put `fail-closed.test.ts` first from its saved results (`packages/db/node_modules/.vite/vitest/…/results.json`), before every file that leaves pin codes behind; with that file removed, as on CI's fresh runner, the order went back (`crm-scope.test.ts` 13th, `fail-closed.test.ts` 84th) and `security dbverify` gave `=== INTEGRATION PARTIAL (security dbverify)`, both rc=0: db 89 files, 2,812 passed; domain 147 files, 2,188 passed (#362's new case); web 52 files, 595 passed, 2 skipped; `db:verify` as above.
- The build, `jsbudget`, lint and format were not run again for #362: it changes no page and no web file, and `lint` and `format` passed on it in its own CI run.

**Journeys and Linux baselines** (`e2e:snap -- --project=<project>`, through `heavy.sh`; each run on its own fresh database from `fresh-db.sh shakti-pg-hr2-attendance-review 54351`, the seed migrating and seeding it; the update run with `--update-snapshots=changed`, the verify run on a second fresh database; the build of `78773bb90`, which the later commits do not change but for #362's domain query, which no picture shows):

| Project | Update | Verify | Commit |
|---|---|---|---|
| desktop-light | 327 passed, 1 skipped; 26 changed | 327 passed, 1 skipped, nothing changed | `77c49f8d1` |
| desktop-dark | 311 passed, 17 skipped; 26 changed | 311 passed, 17 skipped, nothing changed (second run; see below) | `51caa629f` |
| phone | 311 passed, 17 skipped; 5 changed | 311 passed, 17 skipped, nothing changed | `bff15bde6` |

- **The pictures** were those the merge took from `main` (42 conflicted, HR2's earlier versions dropped) and those J7 and RP1a changed; each was measured against `main`'s picture, and the ones not changed only in the menu's mask were opened:
  - **The menu's mask only (15 on desktop-light, 17 on desktop-dark):** `design`, `admin-agents`, `integration-health`, `stock-hubs` and `hr-leave-types` (22,746 pixels: three entries), `imports-job` (15,164: two), the three `dispatch-*`, `finance-order-payments-accounts`, `procurement-vendors`, `project-page-engineer`, `qc-engineer` and `warranty-list` (7,582: one); `leads-new-teamLead` (15,164) on desktop-light; `settings-pipelines`, `imports-identity-left-out` and `projects-engineer` on desktop-dark.
  - **The home pages (4 per project):** `home-executive` (My attendance, Team attendance and Offices), `home-general-manager` and `home-team-lead` (My attendance and Team attendance) and `home-accounts` (My attendance) gain HR2's cards under Where to go; later cards move along, and the page grows by a row (108 pixels on desktop, about 110 a card on the phone).
  - **`roles`:** the permission counts rise by one for the roles HR2 grants `hr.attendance.read` (84 to 85, 47 to 48, 28 to 29, 25 to 26, 12 to 13).
  - **The menu's mask and rendering noise beside it, opened:** `documents-to-check` (126 and 132 pixels), `subsidy-tab` (69, 73) and `hr-shifts` (1, 4) on both; `imports-identity-left-out` (83), `settings-pipelines` (27) and `projects-engineer` (21) on desktop-light; `leads-new-teamLead` (7) on desktop-dark: the same text, anti-aliased differently, written because the menu's change failed the comparison.
- **desktop-dark's first verify run failed one picture, then passed:** `targets.spec.ts:301` `home-executive`, 333 pixels in the AI spending card (₹0.27 and its three agents' amounts in the baseline, ₹0.00 in the run). The run seeded at 18:29 UTC and read the page after 18:30 UTC, midnight in India, so the seed's spending fell on the day before. `main`'s spec, not HR2's; a second run on a fresh database passed with nothing changed. It is a time-of-day edge the journeys' test clock does not cover.
- The skips are as on `main`.

**For the lead:**
- Once HR2 is to be integrated, merge `main` into `feat/hr2-attendance-review`, take `git checkout prep/hr2-attendance-review -- .` and compare `git rev-parse HEAD^{tree}` with this branch's (`04a10eb76`, the code tree of `76c980e65`).
- `js-budget.json` is a checks file: the branch adds HR2's three pages and raises no shared page, so the pull request waits for the owner's `checks-ok`.
- Two of `main`'s tests are timing-sensitive, neither HR2's: `fail-closed.test.ts`'s `pin_codes` case (above) and `home-executive`'s AI spending card across midnight in India.
- HR2's Team attendance and J6's Checklists still share the `ClipboardCheck` icon (in different menu groups).

## Review

### 02-12-2026, cloud review lane (slice-reviewer, Opus 5.5 at high)
Reviewed `git diff origin/main...feat/hr2-attendance-review` at `cb7d6f888`. I checked the brief's review checklist and the lead's points first, then the reviewer's eleven checks. Verdict: **no critical or high finding; nothing blocks the merge.** Findings 1 and 2 are small and best taken in a fixes round before the integration prep (2 is one line). The rest are low follow-ups.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | medium | `packages/domain/src/hr/attendance-load.ts` lines 231-238, with `0337_hr2_attendance_review_rls.sql` lines 140-142; reached from `attendanceMonthTotals()` (`queries/hr/attendance.ts` lines 343-352), the function HR4 calls | `loadAttendanceDays()` passes every person's id to `app.attendance_leave_days()` in one call. The definer returns no rows at all when given more than 500 ids. `attendanceMonthTotals()` takes any number of people, and nothing documents or enforces the cap. | HR4 builds a company's monthly sheet for its 600 (or the spike's 2,000) people in one call. Every approved leave day comes back as not leave: `absent` on a working day with no check-in, or `present` if someone checked in. The CA's sheet silently under-counts leave and over-counts absence. Today's callers pass at most 50 people, so nothing is wrong yet. | Split the ids into blocks of at most 500 in `loadAttendanceDays()` (one definer call per block), or make the definer raise rather than return nothing. Add a test with 501 people. If it stays as it is, HR4's brief must say so. | confirmed (code path read end to end) |
| 2 | medium | `apps/web/e2e/attendance.spec.ts` lines 95-101 | The `attendance-ask-dialog` picture is taken after `askToCorrect()` has typed the reason `Forgot to check in, walk ${word}`, where `word` is the last 8 digits of `Date.now()`. Only the heading is masked. The Reason textarea is in no mask (`snap()` masks only `time`, `[data-dynamic]` and the shell). | The Linux baseline holds one run's 8 digits. Every later run draws other digits in the box. That is up to 8 glyphs against `maxDiffPixels: 300`, so the picture can fail in CI after the integration prep makes the baseline. | Add `dialog.getByLabel('Reason')` to the mask, or take the picture before the reason is typed (as `hr.spec.ts` does for the holiday dialog). | confirmed (unmasked text that changes each run); the CI failure is plausible |
| 3 | low | `apps/web/e2e/setup/attendance.ts` lines 89-99 | Commit `2a6375e53` took the seed out of `m.begin()`. It now disables `attendance_event_reviews_append_only` and `attendance_events_append_only` on a bare connection, outside a transaction (FN5's review, finding 3, was the same). | If a delete fails, or the seed is stopped, between `disable` and `enable`, the slot's database keeps F4's append-only trigger off. The append-only tests then fail on that database, or a later seed rewrites check-ins unnoticed. | Wrap each disable, delete and enable in its own `tx.begin()`, as `quotes.ts` and `stock.ts` do. | confirmed |
| 4 | low | `apps/web/e2e/attendance.spec.ts`, the first test | The first test is not safe to retry (`retries: 1`, serial mode). Once the lead has approved and accepted, the seeded absent day is Present and the waiting check-in is decided. | A flaky step after the approval makes the retry fail at once on `toContainText('Absent')`, so one flake becomes a hard failure. | On `testInfo.retry > 0`, read the days' current state rather than the seeded one, or skip the asserts that only hold before the decision. | plausible |
| 5 | low | `apps/web/src/app/(bos)/hr/offices/page.tsx`, `components/hr/offices-screen.tsx`, `apps/web/src/screens/attendance.ts` | HR › Offices has no journey step, no axe check and no screenshot. The page helpers have no unit test: `canAskToCorrect()`, and `instantOf()` with a check-out on the next day. Reviewer checks 6 and 8. | A layout or accessibility regression on Offices, or a wrong next-morning time in the Ask dialog, would pass CI. | Add an HR step that opens Offices and adds one office, with axe and a snapshot, and an `attendance.test.ts` for the two helpers. | confirmed |
| 6 | low | `0337_hr2_attendance_review_rls.sql` lines 254-257 (`app.regularisations_guard()`), and `classifyAttendanceDay()` lines 166-173 | The guard requires `decided_at` to be set, but not to be at or before the database's clock (FN5's guard does check this). "The newest approved request counts" is ordered by `decided_at`. A request's times are held to the day's window and "not ahead of now" only by the request command, at the request. The classifier applies an approved request's times without checking the window. | A hand-written decision as `app_user` with a future `decided_at` stays "newest" for good. If HR changes a person's shift between the request and its approval, the approved time can fall outside that day's new window and still count for the day. | In the guard, refuse `new.decided_at > now()`, as FN5 does. Optionally, check the window again at approve. | plausible |
| 7 | low | `components/hr/team-attendance-screen.tsx` line 235, with `queries/hr/attendance.ts` line 548 | When HR asks on someone's behalf, HR's own request can be taken back by HR alone (`callerAsked`). No screen offers it: My attendance lists only the caller's own days' requests, and Team attendance shows a row HR asked for with no action (`canDecide` is false when `askedByMe`). | HR asks with a wrong time and cannot withdraw it. It waits until another HR person or the Executive turns it down, and blocks a new request for that day (`regularisations_one_waiting`). | Offer Take back on the waiting list's row when `askedByMe`. | confirmed |
| 8 | low | `apps/web/src/app/(bos)/hr/attendance/page.tsx` line 45 | My attendance reads the person's corrections with `cursor: null` and shows no next page. | A person with more than 50 corrections cannot see the older ones. | Add the list's next-page link, as Team attendance has. | confirmed |

**The brief's checklist and the lead's points**
- **A regularisation changes a day only once approved, on every path.** `loadAttendanceDays()` reads only `state = 'approved'`. The request is checked through a `proposed` copy and never stored as approved. Hand-written inserts are held to `state = 'requested'` by `regularisations_insert` and to null decision columns by `regularisations_decided_check`. Column grants keep the person, day, times and reason fixed. Both pools read through the same policies. The domain test (waiting and rejected leave the day absent; approved makes it present and `regularised`) passes.
- **Nobody decides their own day, check-in or request.** Each path refuses it:
  - The machine (`notOwnDay`, on `employees.user_id` read through `app.attendance_person()`).
  - The review command (`check_in_own_review`).
  - The guard: its own-day check reads `employees` with invoker rights, and a person always reads their own row.
  - The review insert policy (`not exists` on the caller's own record).
  - The queries (`decides()` is false on one's own row and on one's own request). The journey asserts no button on the lead's own row.
- **A team approver decides only for the people they manage; the GM and the Project Manager read the company but decide only for their team.** Four layers agree:
  - The command uses FN5's shared `assertManagesEmployee()` with `hr.attendance.manage`, which is held only at `all`.
  - The update policy and the guard use `app.attendance_manages()`: the manager is the caller's own record, in post, in the request's companies, answered only to `hr.attendance.read:team` or wider.
  - The review insert policy applies the same rule.
  - Holding `read:entity` widens reading only, never deciding. The domain and db suites cover the lead, the GM, the Project Manager (who decides for his engineer) and another company's HR.
- **One classifier.** `classifyAttendanceDay()` is the only code that decides a status. I searched the slice for the half-day, grace and missing-check-out rules and found no second copy. The request command, My attendance, both team views and `attendanceMonthTotals()` all go through `loadAttendanceDays()`. Every reader's inputs are the same rows: `shifts` and `holidays` are readable by anyone acting in the company, and leave comes through the definer, so a team lead and HR see the same day.
- **No future time, inside the day's window.** `assertCorrectable()` refuses a day to come, a time at or after the window's end, a time before its start, and a time ahead of `ctx.now`. Times cannot change afterwards (column grants). The database does not hold the window itself, as DATABASE §6.8 says (finding 6).
- **The review guard refuses a check-in not marked for review.** Three places refuse it: the command (`check_in_not_for_review`), the insert policy (`ev.needs_review`) and the trigger `app.attendance_event_reviews_check()`, for any writer. The trigger runs before the policy's check. The db test passes. One decision per check-in: a unique index, `constraintReasons` and the append-only trigger.
- **Leave reads give dates only.** `app.attendance_leave_days()` returns `employee_id`, `from_date` and `to_date`, cut to the asked span, under `app.attendance_covers()`. It is the only way the slice reads leave. HR1's leave policies are unchanged.
- **The selfie stays behind its readers.** No `files` policy changed. `files_attendance_selfie_hr_read` still needs `hr.attendance.manage:all`. The new `attendance_events_team_read` exposes the `selfie_file_id` column to team and company readers, but no file-read path is keyed on the check-in row. `listCheckInsToReview()` returns the id only to `hr.attendance.manage:all`, and the db test confirms that no team lead, GM or Project Manager reads the file.
- **HR4's month totals** come from `attendanceTotals()` over classified days through `attendanceMonthTotals()`. That function is exported from the domain index. Its cap is finding 1.
- **F4 and HR1 unchanged.** 0336 and 0337 add only HR2's unique key and partial index on `attendance_events` (both allowed by the brief) and a new policy beside F4's. No F4 or HR1 policy, trigger, `app.hr_manages()` or `app.leave_requests_guard()` is redefined. F4's security test changed only where the GM now reads both check-ins, which is the new reader.
- **No agent takes any step.** All five commands are `peopleOnly` and in `PEOPLE_ONLY_INPUTS`. No agent role holds `hr.attendance.read`. The sweep passes.

**Also checked and sound**
- **Definers.** All five set `search_path = ''`, check the caller's grant or own record in their body, revoke `public` and `readonly_reporter`, are granted to `app_user` and `app_reader`, are in the grants list, and are in DATABASE §4.1. `app.attendance_covers()` is a non-definer helper revoked from every request role, and is called only from inside definers.
- **Tables.** Both have forced row security and are in `ENTITY_TABLES`, the matrix fixture and `ATTENDANCE_ROW`, in `NARROWER` (no table-wide update) and in `enum-sync`. The update grants are column by column. Reviews are append-only.
- **Policies.** They fail closed (the fail-closed sweep passes). The child reviews are scoped through their check-in. The guard holds each step's stamp, cancel by the asker alone, and no move after a final state.
- **Races.** `regularisations_one_waiting` and the reviews' unique index are mapped through `constraintReasons`. A decision locks the row `for update` and fires the machine again on the locked state.
- **Commands.** Each has denied, wrong-company and happy-path tests, and the tests assert the reason as well as the code. `auditFields` match the audited keys. There is one `ctx.audit()` per request and per reviewed check-in. No position or distance is audited, and no event is emitted, as the brief says. Money and cost permissions are untouched.
- **The web layer.**
  - Reads go through named `executeQuery()` calls and writes through `executeCommand()`, with idempotency keys from `useCommand`.
  - The three pages call `screenAccess(navRequires(...))`, and the queries return nothing to a caller outside the grant.
  - Client components import only types from `@shakti/contracts`.
  - Nothing opens a connection or reads a secret at import time.
- **Copy.** It is all in `en.json`, plain and final. `copy-lint` is clean. The six new button keys are registered.
- **Documents.** The phase5 §7.4 Built note, DATABASE §4.1 and §6.8, the SECURITY §3.2 row (its columns checked against the header) and the §8 sentence, and the PRD HR-01 row all match the code. `docs/data` and `docs/state-machines` are current: the `data-docs` test passed in the suite and the `render` test passed in the unit run.
- **Performance.** The `EXPLAIN (ANALYZE)` table covers every list and both roster definers at volume. The 30 ms team-lead month comes from the per-row `app.attendance_manages()` in the policy, which is acceptable for teams of this size.

**Runs (this lane, on the slot's own database, 127.0.0.1:54331, each through the lock)**
- `pnpm test:security`: db `86 files, 2657 passed`; domain `141 files, 2068 passed`; web `52 files, 595 passed, 2 skipped`; `Tasks: 4 successful`.
- Unit: `attendance-day.test.ts`, `machines.test.ts` and `workshop-defaults.test.ts` (1,745 passed); the state machines with `render` and the registry (1,830 passed); web `nav`, `errors-catalogue`, `audit`, `catalogue`, `contract-values` and `i18n` (89 passed).
- `pnpm copy-lint`: clean.

**Not checked by me**
- The journeys (`e2e/attendance.spec.ts`, 3 tests across 3 projects): I cannot sign in in this session, so I read the spec and its seed and ran neither.
- Layout: no screenshot of the new screens exists yet. The two attendance pictures and the `roles` pictures are made at the integration prep, so whoever makes them should look at them.
- I did not run the build, `js-budget`, the whole-repository lint or the typecheck again; the builder reports them clean.

**For the lead at the merge**
- `main` now holds 0336 to 0340 (J6 and J4), so HR2's three migrations move to 0341 to 0343, with journal times after J4's.
- `js-budget.json` will conflict with J4's `/price-master` raise. It is a checks file, so the pull request needs the owner's `checks-ok`.
- A design point for HR4, not a defect: as the brief orders, `on_leave` is decided before `holiday` and `weekly_off`. A Sunday or holiday inside an approved leave span therefore counts in the month's `onLeave`, while HR1's `countLeaveDays()` leaves it out of the balance.
