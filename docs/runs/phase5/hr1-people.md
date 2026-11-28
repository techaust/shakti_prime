# HR1 Employees, shifts, holidays and leave (Phase 5, wave 1)

| | |
|---|---|
| Branch | `feat/hr1-people` on GitHub, from `main` after the approved design (#296) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): permissions, approvals, a state machine |
| Usage | briefed 27-11-2026; early check and done built on Opus 5.5 at high (the lead's cloud VM; seat 2 added three wip commits between) |
| State | fixes |
| Next step | the lead integrates (Linux baselines, and checks-ok for `apps/web/js-budget.json`) |

## Brief
Build [phase5 §5](../../03-roadmap-appendix/phase5.md#5-the-money-model) (its HR group, except attendance, incentives and salary sheets) as the employee directory, shifts, holidays and leave of HR-01 and HR-02. Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands). Points settled here:

1. **Tables:** `employees` (optional `user_id` for staff with no sign-in, name, phone, company, manager, shift, office, joining date, active; one per person per company), `shifts` (start, end, `grace_min`, `weekly_off_days`, lunch minutes), `holidays` (company, date, name; feeds the existing `business_calendar` where it is read), `leave_types` (company, name, days a year, carry over, paid), `leave_balances` (append-only movements: grant, use, adjust), `leave_requests` with a new machine `leave-request` (`requested`, `approved`, `rejected`, `cancelled`). Row security by `hr.*` scopes; a person reads their own employee row, balances and requests.
2. **Approval:** `hr.leave.approve` per scope (the manager's team, GM entity, HR all); never one's own; an approval deducts the balance once. Approved leave writes `unavailability` rows (J5, Phase 4) when J5 is on `main`; if not, expose the hook and name it for the lead.
3. **Commands:** `hr.employee.create`, `.update`, `.deactivate`; `hr.shift.set`; `hr.holiday.set`; `hr.leave_type.set`; `hr.leave.request`, `.approve`, `.reject`, `.cancel`; `hr.leave.adjust` (HR, with a reason). Each audited with no phone digits in values.
4. **Defaults:** HR-1's answer of 02-11-2026 in `WORKSHOP_DEFAULTS.hr` (09:30 to 18:00, 30 minutes for lunch, 26 working days a month, 10 minutes' grace, half day under 4 hours); leave types and holidays empty until HR-2.
5. **Screens:** `/hr/people` (directory), a person's page (shift, manager, balances), `/hr/leave` (my requests; to approve), Settings › Shifts, Holidays, Leave types (HR). The menu HR for holders of `hr.*`. Journeys: a person requests leave, the manager approves, the balance falls; an HR person sets a holiday. With axe and snapshots.

**Early check (Tier B):** once the tables, the machine, the commands and their tests are committed, report `report: hr1-people early check` and stop.

Files owned: the HR tables above and their migrations; the `leave-request` machine; `packages/domain/src/commands/hr/` (new) and queries; `/hr` pages and the HR settings.

Do not touch: attendance (F4, HR2); incentives (HR3); the salary export (HR4); `unavailability` beyond writing rows (J5).

Review checklist: never approving one's own leave; balances by movements only; scopes per role; no invented leave rules.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 5 design](../../03-roadmap-appendix/phase5.md) (§1, §3, §4, §5, §10, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the seven-day push (seats protocol v2, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: hr1-people <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: hr1-people blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0239 on 27-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (Phase 5 wave 1, from 28-11-2026):**
- `fn1-proformas`: proformas and payment milestones;
- `tc1-tally-connector`: `apps/tally-connector`;
- `tc2-tally-ingest`: the connector's routes and the `tally_*` tables;
- `hr1-people`: employees, shifts, holidays and leave.

Phase 3's waves 2 and 3 and Phase 4's waves 1 and 2 run at the same time.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### Early check, 27-11-2026, the lead's cloud VM (moved from seat 4)
Opus 5.5 at high. Skills loaded: `add-table`, `add-command`. Stopped at the early check (Tier B): the tables, row security, the `leave-request` machine, the eleven commands and their tests are committed; no query, action, screen or journey yet.

**Built (files):**
- Contracts: `packages/contracts/src/hr/{enums,people,leave}.ts` (inputs and strict DTOs), the event `hr.leave.approved` in `events/catalogue.ts`, the new permission `hr.leave.request` (own) in `permissions.ts`.
- Schema and migrations: `packages/db/src/schema/hr.ts` (`employees`, `shifts`, `holidays`, `leave_types`, `leave_requests`, `leave_balances`); `0240_hr1_people.sql` (generated) and `0241_hr1_people_rls.sql` (row security forced on all six, policies for `app_user` and `app_reader`, column-level update grants, the definer `app.hr_manages()`, the trigger `app.leave_requests_guard()`, the append-only trigger on `leave_balances`, the exclusion constraint `leave_requests_no_overlap`). The numbers follow main's 0239; the lead renumbers them, and `docs/05-database.md` cites 0240/0241 to be renumbered with them.
- Seeds: `hr.leave.request` for every staff role at own scope (`seeds/permissions.ts`, `seeds/role-permissions.ts`), its SECURITY §3.2 row and its role-editor label.
- Domain: `state-machines/machines/leave-request.ts` (registered, in `MACHINES_IN_USE`, `docs/state-machines/leave-request.md`); `hr/leave-days.ts` (pure working-day count), `hr/calendar.ts` (`holidaysBetween()`), `hr/rows.ts` (DTO mappers); `commands/hr/employees.ts` (`hr.employee.create`, `.update`, `.deactivate`), `commands/hr/settings.ts` (`hr.shift.set`, `hr.holiday.set`, `hr.leave_type.set`), `commands/hr/leave.ts` (`hr.leave.request`, `.approve`, `.reject`, `.cancel`, `hr.leave.adjust`); registry and index; `WORKSHOP_DEFAULTS.hr` (HR-1's answer: 09:30 to 18:00, 30 minutes' lunch, 26 working days, 10 minutes' grace, half day under 4 hours; leave types and holidays empty).
- Web (what the commands need now): audit actions, the event name and every audit field's label in `apps/web/src/screens/audit.ts` and `components/activity/activity-details.tsx` (code groups `leaveState`, `leaveMovementKind`, `weekday`), `contract-values.ts` values with their equality test, and every error reason's sentence in `en.json`.
- Documents: `docs/05-database.md` §4.1 (`app.hr_manages()`), §5 (`leave_balances` append-only), §6.1 (`business_calendar` stays planned, with where the days off are read meanwhile) and §6.8 (the six tables); `docs/07-security.md` §3.2 row; `pnpm db:docs` and `machines:docs` regenerated.

**Tests added:** `packages/domain/tests/commands/hr.test.ts` 19 cases (denied, another company and the happy path of all eleven commands; own approval refused; team scope; balance falls once; overlap; no working days; the event; no phone digits in the audit row); `packages/db/tests/security/hr.test.ts` 9 cases (fail closed; reads by person, team lead, GM, HR; a manager who left; writes refused outside `hr.employee.write`; own approval and out-of-scope decisions refused by the trigger; cancel by the asker only; `use` only by the approver, for its days, once; append-only; group settings only covering every company); `packages/domain/src/hr/leave-days.test.ts` 5 cases; the machine's fixture in `machines.test.ts`; six tables in the role × company matrix (fixture rows own, managed and unmanaged per company, plus group rows), `ENTITY_TABLES`, `NARROWER`, the reader-definer list and `enum-sync`; the eleven commands in the people-only refusal sweep.

**Checks run (on the worktree's Postgres, 54335, migrated and seeded fresh after the VM restart):**
- `pnpm test:security`: db 63 files, 1818 passed; domain 111 files, 1538 passed; web 39 files, 461 passed (4 of 4 tasks successful).
- `pnpm typecheck`: 10 of 10 tasks successful.
- `pnpm exec eslint --max-warnings 0` on `packages/contracts/src`, `packages/db/{src,tests,seeds}`, `packages/domain/{src,tests}`, `apps/web/src/screens`, `apps/web/src/components/activity`: clean.
- Unit tests: contracts 340, db 162, domain 2841 passed; web 1158 passed, 1 skipped (run before the last domain-only changes; web untouched since).
- `pnpm copy-lint`: clean.
- Not yet run: `pnpm build`, `js-budget`, the whole-repository `pnpm lint`, journeys and `EXPLAIN (ANALYZE)` (no list or search exists until the screens).

**Assumptions (calls the brief did not settle):**
1. **A new permission `hr.leave.request`** (own, every staff role), as `finance.expense.submit` is: the catalogue had no permission for asking for leave. SECURITY §3.2 has its row.
2. **"The manager's team"** for `hr.leave.approve` at team scope is the people whose `manager_id` is the approver's own employee record, still on the staff (`app.hr_manages()`), not the sales team of `user_entity_roles`.
3. **Who reads an employee:** the person, HR and the Executive (`hr.employee.write`), the GM (`hr.leave.approve` for the company), a team lead for the people they manage. Requests and balance movements are read with their employee. Shifts, holidays and leave types are read by every principal acting in some company.
4. **Leave days** are the working days of the span: every day that is neither one of the person's shift's weekly days off nor a holiday of their company or the group; whole days only (no half-day request). A person with no shift counts every day but holidays. This is the plain count, not a leave rule; HR-2 may change it.
5. **No balance check on approval:** an approval is not refused for want of balance (that would be a leave rule); the approver will see the balance on screen. An approval writes one `use` movement of the request's days.
6. **Cancel** is only from `requested`, by the person who asked or whose leave it is. An approved leave is not cancelled; HR corrects with `hr.leave.adjust` (grant or adjust, always with a reason), so the brief's three movement kinds stay the only ones.
7. **HR may ask for leave for anyone** on the staff (staff with no sign-in need it); a person asks only for themselves.
8. **Office** is a plain name on the employee (`office`, up to 80 characters): no office table exists on main (F4's `attendance_sites` is not merged). F4 or HR2 may link it later.
9. **Shifts, holidays and leave types** may be of one company or of the whole group (DATABASE's `entity_id null`); a group row is changed only in a request acting for every company (`assertConfigScope`, reused from CRM). None is seeded; the Shifts screen will start a new shift from `WORKSHOP_DEFAULTS.hr`.
10. **J5's unavailability is not on main:** the hook is the event `hr.leave.approved` (the request, the employee and the first and last day), emitted by `hr.leave.approve` (`subscribed: false`). When J5 merges, the lead either writes the `unavailability` row in `approveLeave` right after the `use` movement (`packages/domain/src/commands/hr/leave.ts`), or subscribes a worker to the event.
11. **`business_calendar`** stays planned: `holidays` holds the days off, read through `holidaysBetween()`.
12. **A request spans at most 366 days** (`LEAVE_REQUEST_MAX_DAYS`), a bound against a typing slip, not a leave rule.

**Changes to shared tests:** `data-docs.test.ts` named `employees` as an example of a planned table; it now names `salary_sheets`. The people-only sweep compared a `localeCompare` order with a plain sort, which `hr.leave_type.set` breaks; both lists now sort with `localeCompare`.

**Uncertain or for the lead:** the migrations' numbers and the 0240/0241 cited in DATABASE move at the merge. During the first run, four stray agent principals from an earlier version of `hr.test.ts` broke `fail-closed.test.ts` on the old database; the test now uses the seeded agent's id, and the database has since been recreated.

### Done, 28-11-2026, the lead's cloud VM
Opus 5.5 at high. Built on the early check, which the lead accepted with assumptions 1 to 12, and on seat 2's commits 94179dbe, 953508a0 and 073eaefd. Those commits added the query tests, the definer `app.hr_own_manager_name()` (migration 0242, so a person's own page shows their manager), the employee form's people read from `principals`, and the journeys with their seed. My uncommitted edits from before the stop were already in them.

**Built since the early check (files):**
- Contracts: `packages/contracts/src/hr/screens.ts` (the inputs and DTOs of the reads).
- Queries: `packages/domain/src/queries/hr/hr.ts`: `listEmployees` (keyset by name), `getEmployee` (a person's page: record, manager, shift, balance of each type offered, newest 50 requests and movements), `getHrChoices`, `getLeaveScreen` (own records, types, balances, requests; what waits for an approver, never their own, with the balance), `listShifts`, `listLeaveTypes`, `listHolidays`.
- Actions: `apps/web/src/actions/hr.ts` (eleven commands, seven queries, each `executeQuery` named).
- Screens:
  - `apps/web/src/app/(bos)/hr/`: `people`, `people/[id]`, `leave`, `shifts`, `holidays`, `leave-types`, each with its loading state, plus `layout.tsx` and `companies.ts`.
  - `apps/web/src/components/hr/`: `people-screen`, `employee-form`, `person-screen`, `leave-screen`, `shifts-screen`, `holidays-screen`, `leave-types-screen`, `hr-text`, `iso-day`.
- Menu (`apps/web/src/nav.ts`):
  - People (`hr.leave.approve` at team scope: HR, the Executive, the GM and team leads);
  - Leave (`hr.leave.request` at own scope: every staff role);
  - Shifts, Holidays and Leave types (`hr.employee.write` for every company).
  - `/hr` is in `BOS_PREFIXES`, and its client scope is `common` and `hr`.
- Copy: the `hr` namespace, the five menu labels and home hints in `en.json`; six new button keys in `tools/copy-lint/copy-lint.config.json`.
- Documents: the HR1 Built record in `docs/03-roadmap-appendix/phase5.md` §6.4; `pnpm db:docs` regenerated.
- Tests: the seven queries in the reader parity sweep.

**Tests (whole slice):**
- Command tests: 19.
- Query tests (`packages/domain/tests/queries/hr.test.ts`): 12.
- Row security tests: 9.
- Leave-day unit tests: 5.
- The six tables in the role × company matrix.
- The commands in the people-only sweep; the queries in the reader parity sweep.
- Journeys (`apps/web/e2e/hr.spec.ts`): 3, each with axe.
  - A tele-caller asks for a day of leave, her team lead approves it and her balance falls by that day.
  - HR sets a holiday for RCREF, sees it in its year and takes it off again.
  - The snapshot Executive reads the staff list and opens a person's page.

**Checks run (local Postgres on 54331, migrated and seeded fresh):**
- `pnpm test:security`: db 1818 passed, domain 1550 passed, web 461 passed (4 of 4 tasks).
- Unit tests: contracts 340, db 162, domain 2841 passed; web 1159 passed, 1 skipped.
- `pnpm typecheck`: 10 of 10 tasks.
- `pnpm copy-lint`: clean.
- `pnpm build`: passed.
- `pnpm --filter web js-budget`: every page is within its budget (71 pages).
- Journeys: `pnpm --filter web e2e:seed` and `playwright test e2e/hr.spec.ts` ran here and signed in. 25 passed across three projects: the setup sign-ins and the three journeys on desktop-light, desktop-dark and phone.
- Screenshots: the three `snap()` pictures this run wrote outside the Linux Playwright image were removed, not committed. The lead makes the Linux baselines (`hr-people`, `leave-approve-dialog`, `holiday-add-dialog`).
- Final check: the whole-repository `pnpm lint` passed. It was run before the last `db:docs` refresh, which changed only `docs/data/*.md`.

**`EXPLAIN (ANALYZE)` under row security** (`app_user`; 3,000 staff in company 1, 500 of them managed by one lead, 6,000 requests of which 111 wait, 6,000 movements; the rows were removed afterwards; full output in my scratchpad `hr1/explain.out`):
1. HR › People, first page (HR): Seq Scan on `employees` (3,001 rows), manager by `employees_pkey` (memoized), sort on `lower(name), id`: 4.97 ms.
2. People searched by part of a name: Seq Scan with the `ilike` filter, 111 rows: 3.82 ms.
3. People for a team lead, through `app.hr_manages()`: 501 rows read: 10.59 ms.
4. Leave waiting, for the team lead: Bitmap on `leave_requests_waiting_idx` AND `leave_requests_type_idx`, employees by `employees_pkey`: 3.19 ms.
5. Leave waiting, for HR: the same plan: 0.67 ms.
6. A person's page: requests by `leave_requests_employee_idx` (0.45 ms); balances by `leave_balances_employee_idx` (0.42 ms).

The staff list scans and sorts in memory, because the policy's `entity_id = any(...)` and the sort on `lower(name)` do not meet the `(entity_id, lower(name), id)` index across companies. At a few thousand staff this is under 11 ms. If the staff list ever runs to tens of thousands, a `(lower(name), id)` index would serve it.

**Checks file changed (needs the owner's `checks-ok`):** `apps/web/js-budget.json`.
- Budgets for the six HR pages, each at its size plus 5 %.
- `/price-master`, `/catalogue`, `/admin/integrations` and `/calling` raised by 1 kB for the shell's five HR menu entries, as H1 did for its three. Their measured sizes are in the reasons.
- Swapping the new menu icons for icons the shell already ships made no measurable difference (within 0.1 kB), so the menu keeps its own icons.

**Decisions taken beyond the brief:**
1. The HR settings live at `/hr/shifts`, `/hr/holidays` and `/hr/leave-types` (the menu's admin group), under the HR scope, not under `/settings`. This keeps the `hr` messages out of every settings page.
2. A person's page uses the Leave screen's guard (`hr.leave.request`), so everyone can open their own from Leave ("Your details"). Row security shows the not-found screen for anyone else's.
3. The approver's dialog shows the person's balance and the days asked. Nothing refuses an approval for want of balance (assumption 5).

**Not done or uncertain:**
- The migrations' numbers (0240, 0241, 0242), and the numbers DATABASE cites, move at the merge.
- J5's `unavailability` is still not on main. The seam is the event `hr.leave.approved` (assumption 10).

### Fixes, 28-11-2026, the lead's cloud VM
Opus 5.5 at high. This round applies findings 1 to 6, as the lead's triage asked. Finding 7 stays a follow-up for HR-2. `main` was not taken in.

1. **An edit keeps a shift since archived and a manager who has left.**
   - The employee form adds the saved shift and manager to its options when the company's choices no longer list them: "{name} (archived)", "{name} (has left)". The person's page passes their names.
   - `hr.employee.update` checks the manager only when it changes.
   - Test: an edit that keeps an archived shift and a departed manager keeps both, and a departed manager is still refused as a new choice.
2. **The phone is for HR alone.**
   - `getEmployee` returns `phone` only to a holder of `hr.employee.write:all`, and the new `phoneShown` says so. The person's page shows the phone row only then.
   - Test: HR reads the number; a team lead and the GM get null.
3. **The settings and balance journey.** A new journey in `apps/web/e2e/hr.spec.ts`: HR adds a shift with two days off and archives it, adds a leave type for the snapshot company, gives the snapshot helper two days of it on her page, and archives the type again. Each step runs axe, with `snap()` pictures `hr-shifts` and `hr-leave-types`; the run's own names are masked.
4. **Nobody changes the sign-in on their own record.** `hr.employee.update` refuses with `employee_own_sign_in`, which has its sentence in the error catalogue. Test: HR is refused on their own record, and the Executive may change it.
5. **No phone digits in the audit input.** `hr.employee.create` and `.update` have an `auditInput` that records `phoneOnRecord` in place of `phone`. The audit test now checks `input_json` too.
6. **Manager changes are serialised per company.** A transaction-scoped advisory lock (`hr.employee.manager:<company>`) is taken before the loop check, in create and in an update that changes the manager. No concurrency test was added.

**Checks (Postgres on 54331, migrated and seeded fresh):**
- `pnpm test:security`: db 1818 passed, domain 1553 passed, web 461 passed.
- Unit tests: contracts 340, db 162, domain 2841 passed; web 1159 passed, 1 skipped.
- `pnpm typecheck` and `pnpm copy-lint`: clean.
- `pnpm build`: passed. `js-budget`: every page within budget (71 pages).
- `pnpm format:check`: clean.
- The whole-repository `pnpm lint` passed; the one later change, to `hr.spec.ts`, was linted on its own.
- Journeys: `e2e:seed` then `hr.spec.ts` passed 28 of 28 (the sign-ins and four journeys on three projects).
  - The first run failed: `getByLabel('For')` also matched "Minutes allowed before late", so the spec now uses `exact`.
  - A rerun without a fresh seed hit the day an earlier run had taken; the run after a fresh seed passed clean.
- Screenshots: the pictures these runs wrote outside the Linux image were removed. The lead makes the Linux baselines, now five: `hr-people`, `leave-approve-dialog`, `holiday-add-dialog`, `hr-shifts`, `hr-leave-types`.

**Checks files:** none changed in this round. `apps/web/js-budget.json` from the done stage still needs the owner's `checks-ok`.

## Review
Reviewed in the lead's cloud VM (Tier B lane, 28-11-2026) on `89862d6d`, against `origin/main` at `5f5ea1e7`. No critical or high finding: nothing blocks the merge. Medium findings 1 to 3 should be fixed before the merge if the lead takes the one-round option, since each is small.

| # | Severity | Finding | State |
|---|---|---|---|
| 1 | Medium | HR's edit form silently wipes a person's archived shift or departed manager. `getHrChoices` offers only shifts in use (`packages/domain/src/queries/hr/hr.ts:259`) and managers still on the staff (`:265`). The edit form's selects (`apps/web/src/components/hr/employee-form.tsx:196-221`) use the saved id as `defaultValue`, so when that id is not among the options the browser shows the first option, "No shift" or "No manager", and the save sends `null`. Scenario: HR archives the shift "Six-day week" (Sunday off), which the design says a person keeps until HR moves them. HR then corrects a person's phone number, and the person loses their shift without being told. From then on `countLeaveDays()` counts every Sunday as a leave day, so a week of leave takes 7 days off the balance, not 6. The manager case: once a team lead leaves, any edit to the people they managed clears the manager, and the team lead's successor never sees their leave. `updateEmployee` also checks an unchanged manager again (`packages/domain/src/commands/hr/employees.ts:203`), unlike `userId` and `shiftId`, which it checks only when they change. So even a form that kept the manager would be refused with `employee_manager_missing`. Fix: add the saved shift and manager to the options when they are missing (labelled as archived or left, as `currentSignIn` is done for the sign-in), and call `checkManager` only when `input.managerId !== before.managerId`. *Confirmed* (code path read end to end). | open |
| 2 | Medium | The employee form tells HR "Only HR can see the phone number." (`apps/web/messages/en.json:7011`, `hr.form.intro`). That is not true. The `employees` read policy gives the whole row to the GM (`hr.leave.approve:entity`) and to a team lead for the people they manage. `getEmployee` returns `EmployeeDto` with `phone`, and the person's page shows it to anyone who can open it (`apps/web/src/components/hr/person-screen.tsx:99`). Scenario: a team lead opens a tele-caller's page from Leave › Waiting and sees her mobile number, which HR was told only HR could see. Fix: either remove `phone` from what `getEmployee` returns unless the caller holds `hr.employee.write:all` (and hide the row on screen), or change the sentence to say who sees the number. *Confirmed*. | open |
| 3 | Medium | Two of the six new screens have no journey, no axe check and no screenshot: HR › Shifts (`/hr/shifts`) and HR › Leave types (`/hr/leave-types`). HR's Add a person and Change details form, and the person page's Change leave balance and Mark as left dialogs, are not tested in any journey either. `apps/web/e2e/hr.spec.ts` covers Leave, Holidays, People and a person's page (AGENTS §10: "New or changed screens: an end-to-end journey with axe"). Scenario: an accessibility fault in the weekday checkboxes of the shift form, or in the balance dialog, reaches `main` without any check catching it. Fix: one HR journey that adds a shift (or archives one), adds a leave type and gives a balance, each step with `expectNoAxeViolations`, plus `snap()` pictures of the Shifts and Leave types lists. *Confirmed*. | open |
| 4 | Low | A holder of `hr.employee.write` (HR, the Executive) can approve their own leave in two steps. First they remove the sign-in from their own staff record (`hr.employee.update` with `userId: null`; nothing refuses changing the link on one's own record, `employees.ts:209`). Then, as "staff with no sign-in", they ask for leave and approve it themselves. `notOwnLeave` and `app.leave_requests_guard()` compare only `employees.user_id`. The audit trail records the unlink, which limits the harm. Fix: in `hr.employee.update`, refuse to change `userId` on a record whose current `userId` is the caller, under a new reason. *Confirmed* (path read; not run). | open |
| 5 | Low | The brief asks that each command be "audited with no phone digits in values". `after_json` holds only `phoneOnRecord`, but the runner's `input_json` keeps the phone's last four digits. Read back here: `audit_logs.input_json->>'phone'` = `********3210` for `hr.employee.create`. The test (`packages/domain/tests/commands/hr.test.ts:182-195`) checks only `after_json`. This is the codebase's general rule for phones, so whether to tighten it is the lead's call. Fix, if wanted: give `hr.employee.create` and `.update` an `auditInput` that puts `phoneOnRecord` in place of `phone`, and make the test check `input_json` too. *Confirmed*. | open |
| 6 | Low | The check against a manager loop (`checkManager`, `employees.ts:101-129`) reads the chain without locking it. Scenario: two HR people at once set A's manager to B and B's manager to A. Each check passes, and A and B now manage each other. Nothing reads the chain recursively today, but every later manager change below them is refused with `employee_manager_cycle`. Fix: lock each manager row read in the walk (`for update`), or take a per-company advisory lock in the employee commands. *Plausible* (needs two writes at the same moment). | open |
| 7 | Low | Two paths the commands support are missing from the screens, both under accepted assumptions. HR cannot ask for leave for a person with no sign-in from any screen (assumption 7; `hr.leave.request` accepts it). An approved leave can never be taken back (assumption 6). Because of `leave_requests_no_overlap`, a leave approved by mistake also blocks those days from any new request, and once J5 subscribes it will keep the person unavailable. Fix: a follow-up for HR-2 (an "Ask for leave for this person" action on a person's page, and a decision on cancelling approved leave). *Confirmed*. | open |

Checked and sound:
- **Data isolation:**
  - Each of the six tables enables and forces row security. Each is in `ENTITY_TABLES`, has fixture rows per company (own, managed and unmanaged, plus group rows for the settings) and has a matrix rule (`HR_ROW`).
  - Every read policy names `app_user` and `app_reader`, and denies when `app.entity_ids` is empty or null. Requests and balance movements are scoped through their employee.
  - Updates are granted column by column. `entity_id`, `employee_id` and `created_by` cannot be updated, and the test checks that moving a record to another company is refused.
  - `leave_balances` has only select and insert grants, plus the append-only trigger, and DATABASE §5 lists it.
  - A `use` movement can be inserted only by the approver of an approved request, for minus its days and once (the partial unique index). Grants and adjustments need `hr.employee.write:all` and a reason.
- **Definers:**
  - `app.hr_manages()` checks `hr.leave.approve:team` in its body.
  - `app.hr_own_manager_name()` answers only for the caller's own record in a company of the request, and is listed in DATABASE §4.1 as "any caller".
  - Both set `search_path = ''`, revoke execute from `public` and `readonly_reporter`, and grant it to `app_user` and `app_reader`. Both are in the grants test's list of reader definers.
  - `app.leave_requests_guard()` is an invoker trigger with an empty search path. It refuses deciding one's own leave, deciding outside one's scope, changing a decided request, decision fields changed without a state change, a decision recorded under someone else's id, and a cancel by anyone other than the person who asked or the person whose leave it is.
- **Commands:**
  - All eleven are `peopleOnly` and in the people-only refusal sweep. Each has denied, other-company and happy-path tests on real Postgres.
  - `auditFields` are labelled, and `ctx.audit()` runs once per changed aggregate (the request and the `use` movement on an approval).
  - `hr.leave.approved` is in the catalogue with a strict payload of ids and dates, `subscribed: false`.
  - Overlap, the second approval and the two unique names map through `constraintReasons`. Every form sends an idempotency key through `commandOptions`.
  - Approval locks the request (`for update`), so of two approvals at once the second meets the machine's `leave_request_transition_not_allowed`.
  - No cost permission is touched, and no money is involved.
- **Brief checklist:**
  - Nobody approves their own leave: the machine, the command and the trigger all refuse it, apart from finding 4.
  - Balances move only by movements and are never stored.
  - Scopes per role match SECURITY §3.2 and the seed. The new `hr.leave.request` is own scope for all eleven staff roles and is held by no agent.
  - No leave rule is invented: no balance check, no yearly grant, no half days, and no leave type or holiday is seeded.
  - `WORKSHOP_DEFAULTS.hr` matches design §10.
- **Web:**
  - Reads go through `executeQuery()`, each named, and writes through `executeCommand()`.
  - Each menu page calls `screenAccess(navRequires(...))`. The person's page uses Leave's guard, and row security shows anyone else the not-found screen.
  - Browser components import only types from `@shakti/contracts`, and nothing reads a secret at import time.
  - `/hr` is in `BOS_PREFIXES` and `CLIENT_SCOPES`.
  - `getHrChoices` has no permission check, but it shows a caller nothing they could not already read: principals' names, role rows of their own companies, and employee rows filtered by row security. `app_reader` has select on `user_entity_roles`; checked in the database.
- **Shared functions:** the migrations redefine none of `app.platform_only_permissions()`, `app.file_purpose_grant()`, `files_purpose_check`, the notification type checks or `app.next_document_no()`. `btree_gist`, which the exclusion constraint needs, comes from 0006.
- **Documents:** DATABASE §4.1, §5, §6.1 and §6.8, the SECURITY §3.2 row and the design's §6.4 Built record match the code. `docs/data` and `docs/state-machines` are current (`data-docs` and machine tests pass).
- **Checks re-run here** (slot Postgres 54331, freshly migrated and seeded):
  - The whole db security suite: 63 files, 1818 passed.
  - Domain security: `commands/hr`, `queries/hr`, `reader-parity` and `agent-refusals`, 99 passed.
  - db `src/docs`: 23 passed. Domain units (`state-machines`, `hr`, `workshop-defaults`, `command`): 1551 passed.
  - Web units (`audit`, `contract-values`, `nav`, `query-names`, `errors-catalogue`, `lint-fences`, `i18n`): 92 passed.
  - On its own, `fail-closed.test.ts` failed once on `pin_codes`: an empty table on a new database, not this slice. It passed in the full run.

Not checked:
- **Journeys:** not run, since this session cannot sign in. Read but not run in `apps/web/e2e/hr.spec.ts`:
  - the tele-caller asks for a day of leave, her team lead approves it and her balance falls (axe, `leave-approve-dialog`);
  - HR sets and removes an RCREF holiday (axe, `holiday-add-dialog`);
  - the snapshot Executive's staff list and a person's page (axe, `hr-people`).
- **Screenshots:** no Linux baselines are committed, so the layout check (item 7) is still to do. At integration the lead should check the approve dialog's description line and the person page's details list at phone width.
- **Not re-run:** `pnpm typecheck`, the whole-repository lint, `pnpm build`, `js-budget`, `copy-lint`, the domain and web security suites in full, and the `EXPLAIN (ANALYZE)` timings, which are taken from the report.
- **For the lead at the merge:**
  - `main` now holds 0240 to 0246, so this slice's 0240 to 0242 move to 0247 to 0249, with journal times after J2's. The three numbers DATABASE cites move with them.
  - A trial `git merge-tree` against `main` conflicts in 28 files, all shared registration points or generated files (`en.json`, `js-budget.json`, the registries, the testing lists, `docs/data`, the snapshots and the journal).
  - `apps/web/js-budget.json` needs the owner's `checks-ok`.

### 28-11-2026, the lead's triage
- **Fix in the one fix round:**
  - **1:** as written. The saved shift and manager join the options when they are missing, labelled as archived or left. `checkManager` runs only when the manager changes. Add a test that an edit keeping an archived shift and a departed manager keeps both.
  - **2:** the DTO route. `getEmployee` (and any list) returns `phone` only to a caller holding `hr.employee.write:all`. The person's page hides the row otherwise, and the sentence stays true. Add a test that a team lead and the GM get no phone.
  - **3:** as written. One HR journey adds and archives a shift, adds a leave type and gives a balance, with axe at each step and `snap()` of the Shifts and Leave types lists.
  - **4:** as written, with a new reason and a catalogue sentence, and a test.
  - **5:** yes. Add an `auditInput` with `phoneOnRecord`, and a test that checks `input_json` too.
  - **6:** a per-company transaction-scoped advisory lock in the employee commands that change a manager.
- **Follow-up, not fixed here:** **7** (HR asking for leave for a person with no sign-in, and cancelling an approved leave) waits for the client's HR-2 answers, and is recorded in STATUS.
- Run `pnpm format:check` before the `report: hr1-people fixes` commit.

## Integration

### 28-11-2026, Integration prep (cloud, worktree `hr1-people`)
- **Main taken in:** `origin/main` at `994631ae` (#305, the calling-hours fix; with X4, Q1, J2, TC1, the IST demo day and the axe title wait), by the merge commit `20ba8854` over the slice's `40b1a3c9`.
  - 28 files conflicted. The lists went through `merge-union.py` and were then read by hand: the registries, the testing lists, the fixtures, `audit.ts`, `contract-values`, `activity-details.tsx`, the e2e seed, the events catalogue, the workshop defaults, `reader-parity` and `agent-refusals`. `en.json` went through `merge-json.py`, with no key changed on both sides. `copy-lint.config.json` went through `merge-copylint.py`. `docs/data` and `docs/state-machines` were taken from `main` and generated again.
  - Two hunks needed hand fixes after the union. In `workshop-defaults.ts`, the `hr` block's closing brace went back, in the type and in the value. In the matrix fixture, the HR loop's closing brace went back too.
  - `js-budget.json`'s `/catalogue` reason kept J2's sentence and added HR1's.
  - `pnpm install --offline --frozen-lockfile` failed on a metadata file the cache lacked (`@datastructures-js/deque`, TC1's). `pnpm install --frozen-lockfile` then found everything already installed.
  - `renumber-migrations.mjs` was run again after the install.
- **Migrations:** `0240_hr1_people`, `0241_hr1_people_rls` and `0242_hr1_people_manager_name` are now `0247_hr1_people`, `0248_hr1_people_rls` and `0249_hr1_people_manager_name`.
  - Their journal times come after J2's `0246` (`1795792882017`): 0247 is at `…883017`, 0248 at `…884017` and 0249 at `1795830857500`.
  - Snapshots 0240 to 0246 are `main`'s, and 0247 to 0249 chain from 0246's id.
  - `pnpm db:generate`: "No schema changes, nothing to migrate".
  - `pnpm db:docs` and `machines:docs` were run again.
  - DATABASE now cites 0247 for the six HR tables, 0248 for `app.hr_manages()` and 0249 for `app.hr_own_manager_name()`.
- **Redefinitions (§10, Merging with main):** HR1's migrations redefine no shared object.
  - Its functions are `app.hr_manages()`, `app.leave_requests_guard()` and `app.hr_own_manager_name()`. None of them appears in any of `main`'s migrations.
  - It does not touch `app.platform_only_permissions()`, `app.stock_move()` or its reason registry, any check constraint of an existing table, or the `activities` type check.
  - Every constraint, foreign key, policy and trigger it adds is on its own six tables. Its foreign keys point to `users`, `principals` and `entities` with `no action`, as all four of `main`'s keys to `users` do. None points to `accounts` or `leads`, so a customer merge does not reach them.
  - The `leave_requests_no_overlap` exclusion constraint needs `btree_gist`, which `main` already creates in 0006.
- **Shared lists, checked for a key used twice:** none was found in any list the merge touched.
  - The lists checked: the command registry, the events catalogue, the permission seeds, the testing lists, the matrix fixture's maps, the grants and enum-sync maps, the state-machine registry, the nav entries, `reader-parity`, `audit.ts`'s action map, field kinds and code groups, `en.json`, and the copy-lint button keys.
  - The duplicate keys in `agent-refusals.test.ts`, and `audit.ts`'s `catalogue.pump_curve.set`, sit in separate maps and are the same on `main`.
  - **One clash with no marker:** the matrix fixture's per-company offsets. J2's lender and loan took `0x90` and `0x91`, which HR1 also used, so HR1's twelve rows move to `0xa0` to `0xab`. Nothing outside the fixture reads those offsets.
- **Typecheck right after the merge:** `pnpm typecheck` through the lock gave `Tasks: 11 successful, 11 total`.
- **integrate.sh in parts:** each part ran on a fresh Postgres on 54340, with `urls_not_on_54340=0`, and the e2e step was not run.
  - `install lint format copylint generated typecheck`: every step `rc=0`, `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
  - `unit`: `rc=0`, 11 of 11 tasks, 0 cached, `=== INTEGRATION PARTIAL (unit)`. Counts:
    - tokens 146, copy-lint 17, ui 107, voice 49, voice-agent 23, contracts 344 and db 162 passed;
    - tally-connector 68 passed and 1 skipped (69);
    - domain 2,857 passed;
    - web 1,275 passed and 1 skipped (1,276).
  - `security dbverify`: `rc=0`, `=== INTEGRATION PARTIAL (security dbverify)`.
    - Counts: db 1,926 (66 files), domain 1,593 (114 files), web 466 (40 files), all passed.
    - `db:verify` printed "every migration is applied as it is on disk".
  - `audit build jsbudget gitleaks`, first run: `=== INTEGRATION FAILED` on `jsbudget` (`rc=1`). `/price-master` measured 248.3 kB against 248, and `/catalogue` 246.2 kB against 246.
    - The merge caused this: each slice measured its 1 kB raise without the other's menu entries (J2's Lenders, HR1's five).
    - Fix in `783814ef`: `/catalogue` goes to 247 and `/price-master` to 249, each with its reason.
  - `audit build jsbudget gitleaks`, after the fix: every step `rc=0`, `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`.
    - Audit: 3 moderate, already reviewed and ignored.
    - Build: 2 of 2 tasks, 0 cached.
    - Budget: "Every page is within its budget (72 pages)".
    - Gitleaks: 21 commits scanned, no leaks found.
- **Fixes:** only the matrix fixture's offsets, the two lost closing braces and the two budgets. The merge broke each of them, and nothing else changed.
- **For the lead:**
  - `apps/web/js-budget.json` still needs the owner's `checks-ok`.
  - The Linux baselines are still to make. The five HR menu entries and J2's Lenders entry change every desktop staff picture that shows the menu.
  - F1, J1 and TC2 also wait with migrations from 0247. Whichever of them merges after HR1 renumbers again.

### 28-11-2026, Integration prep after J1 (cloud, worktree `hr1-people`)
- **Main taken in:** `origin/main` at `eb0f3017` (#307 J1 projects, after #306 F1 field app foundation), by the merge commit `0e9bba9d` over the slice's `e678dedd`.
  - 29 files conflicted. The lists went through `merge-union.py` and were then read by hand: the e2e seed and users, `audit.ts`, `contract-values` and its test, `session-gate.ts`, the schema index, the testing lists, the matrix fixture, `enum-sync`, `grants`, the command and state-machine registries, the domain index, the workshop defaults and their test, `reader-parity` and `agent-refusals`. `en.json` went through `merge-json.py`, with no key changed on both sides. `copy-lint.config.json` went through `merge-copylint.py`. `docs/data` and `docs/state-machines` were taken from `main` and generated again.
  - Four hunks lost a closing brace under the union, and each went back: the `hrAdmin` journey user, the `hr` block of `WORKSHOP_DEFAULTS` in its type and in its value, and `agent-refusals`' `hr.leave.adjust` input.
  - No conflict marker showed one clash: `nav.ts` imported `ListChecks` twice, once for HR1's Leave types and once for J1's Project steps. The typecheck right after the merge failed on it (`TS2300: Duplicate identifier 'ListChecks'`), and HR1's import went. Both admin entries now show the same icon; whether one should change is the lead's call.
  - `pnpm install --offline --frozen-lockfile`: done in 1.1 s.
  - `.env` took F1's four new keys (`MOBILE_JWT_PRIVATE_KEY`, `MOBILE_JWT_PUBLIC_KEY`, `FIELD_MIN_APP_VERSION`, `FIELD_LATEST_APP_VERSION`), empty as `.env.example` has them.
- **Migrations:** `0247_hr1_people`, `0248_hr1_people_rls` and `0249_hr1_people_manager_name` are now `0260_hr1_people`, `0261_hr1_people_rls` and `0262_hr1_people_manager_name`.
  - Their journal times come after J1's `0259` (`1795808159502`): 0260 is at `1795808160502`, 0261 at `1795808161502` and 0262 at `1795830857500`.
  - Snapshots 0247 to 0259 are `main`'s (F1's and J1's), and 0260 to 0262 chain from 0259's id.
  - `pnpm db:generate`: "No schema changes, nothing to migrate".
  - `pnpm db:docs` and `machines:docs` were run again.
  - DATABASE now cites 0260 for the six HR tables, 0261 for `app.hr_manages()` and 0262 for `app.hr_own_manager_name()`; F1's `mobile_devices` and `feature_flags` keep 0247.
- **Redefinitions (§10, Merging with main):** HR1's migrations still redefine no shared object, confirmed against `main` at `eb0f3017`.
  - Its functions are `app.hr_manages()`, `app.leave_requests_guard()` and `app.hr_own_manager_name()`. None of them, and none of its six tables, appears in any of `main`'s migrations 0000 to 0259.
  - J1 redefines `app.platform_only_permissions()`, `app.next_document_no()`, `app.projects_guard()` and `app.status_summary()`, and F1 redefines no function; HR1 touches none of them.
  - The shared helpers HR1 calls (`app.has_perm()`, `app.request_covers_group()`, `app.user_id()`, `app.raise_append_only()`, `app.set_updated_at()`) are not redefined in 0247 to 0259.
  - Every check constraint, foreign key, policy and trigger HR1 adds is on its own six tables. Its foreign keys point to `entities`, `principals`, `users` and its own tables, all with `no action`; none to `accounts` or `leads`.
- **Shared lists, checked for a key used twice:** none.
  - Each merged list was compared with `main`'s and with the slice's own for keys that appear twice. The keys found (`employees` and the other HR tables in the matrix fixture, `executive` in the e2e seed, `company` and `lead` in the journey users, `hr.leave.request` in `permissions.ts`, `employeeId` and `leaveTypeId` in `agent-refusals`) each sit in two separate maps or calls, as J1's own tables do.
  - `en.json` has no key twice in any object, and the copy-lint lists none twice.
  - The matrix fixture's offsets: HR1's `0xa0` to `0xab` are used by no other slice.
- **Typecheck right after the merge:** `pnpm typecheck` through the lock first failed in `web` on the double `ListChecks` (11 of 12 tasks); after the fix, `pnpm --filter web typecheck` passed.
- **integrate.sh in parts:** each part ran on a fresh Postgres on 54340, with `urls_not_on_54340=0`, and the e2e step was not run.
  - `install lint format copylint generated typecheck`: every step `rc=0`, `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
  - `unit`: `rc=0`, 12 of 12 tasks, 0 cached, `=== INTEGRATION PARTIAL (unit)`. Counts:
    - tokens 146, copy-lint 17, ui 107, voice 49, voice-agent 23, contracts 344, db 164 and field 31 passed;
    - tally-connector 68 passed and 1 skipped (69);
    - domain 2,864 passed;
    - web 1,280 passed and 1 skipped (1,281).
  - `security dbverify`: `rc=0`, `=== INTEGRATION PARTIAL (security dbverify)`.
    - Counts: db 2,048 (69 files), domain 1,631 (117 files), web 500 (42 files), all passed.
    - `db:verify` printed "every migration is applied as it is on disk".
  - `audit build jsbudget gitleaks`, first run: `=== INTEGRATION FAILED` on `jsbudget` (`rc=1`): `/admin/integrations` measured 242.2 kB against 242.
    - The merge caused it: HR1 and J1 each raised the page by 1 kB for their own menu entries, measured without the other's.
    - Fix in `e9b961e1`: `/admin/integrations` goes to 243. The other three pages whose budgets conflicted keep the higher side, each reason naming all three slices' entries with the merged measurement: `/catalogue` 247 (246.5 kB), `/price-master` 249 (248.0 kB) and `/calling` 208 (207.6 kB).
  - `audit build jsbudget gitleaks`, after the fix: every step `rc=0`, `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`.
    - Audit: 3 moderate, already reviewed and ignored.
    - Build: 2 of 2 tasks, 0 cached.
    - Budget: "Every page is within its budget (75 pages)".
    - Gitleaks: 23 commits scanned, no leaks found.
- **Linux baselines, one project at a time:** each step ran on its own fresh slot database (`fresh-db.sh shakti-pg-hr1-people 54331`, then `pnpm db:migrate` and `pnpm db:seed`), with the build the last integrate part made.
  - A container restart stopped the first desktop-light run, and its 48 half-made pictures were committed as `243b5459`. They were set back to `e9b961e1`'s before the remake, and no picture of that commit was kept unchecked.
  - Each project ran `e2e:snap -- --project=<project> --update-snapshots=changed` through the lock, then on a fresh database again the same run without updating. Every verify run left every picture byte for byte as the update wrote it.
  - desktop-light: update 249 passed; verify 249 passed. 5 new pictures and 43 changed (`34655c90`).
  - desktop-dark: update 235 passed, 1 flaky and 13 skipped; verify 236 passed and 13 skipped. 5 new pictures and 43 changed (`5cb6ea23`). The flaky case is `procurement.spec.ts`'s vendor journey: axe found `label-content-name-mismatch` on the vendor link once and passed on the retry. HR1 changes nothing on that screen.
  - phone: update 236 passed and 13 skipped; verify 236 passed and 13 skipped. 5 new pictures and 11 changed (`32ad9ead`).
- **Every new or changed picture, looked at against its old one:**
  - New in each project: HR1's own `hr-people`, `hr-shifts`, `hr-leave-types`, `holiday-add-dialog` and `leave-approve-dialog`.
  - Desktop, 32 pictures: only the menu's mask grows by HR1's entries. One row (Leave) for a role that only asks for leave, two rows (People and Leave) for the team lead and Executive screens, and five rows on the admin screens that show HR's settings too.
  - Team members and its Phones screen (all three projects): HR1's journey user Kavita Rawat, HR Admin, is the list's first row.
  - Roles (all three projects): every role's count shows one more permission (`hr.leave.request`).
  - The home pages of the Executive, the GM, the team lead, Accounts and the three caller pictures, and the notification centre over the home page (all three projects): HR1's cards (People, Leave, and for the Executive Shifts, Holidays and Leave types) join the grid, and the pages grow.
  - Targets: two menu rows, as above.
- **Fixes:** only the double `ListChecks` import, the four lost closing braces and the `/admin/integrations` budget. The merge broke each of them, and nothing else changed.
- **For the lead (outside the merge, not changed):**
  - `hr.spec.ts` takes `hr-shifts` and `hr-leave-types` while the "Shift saved." and "Leave type saved." notices still show. §10 says such a picture waits for the notice to close first, or CI's faster runners can catch it gone.
  - On phone those two masks miss. They target the table's first cell, but phone draws cards, so the run's word ("Journey shift 73260425", "Journey leave type 73260425") is in both phone pictures. They pass only because eight digits are under the 1 % allowance.
  - Leave types (HR1) and Project steps (J1) both use the `ListChecks` icon in the admin menu.
  - `apps/web/js-budget.json` changes the checks, so the pull request waits for the owner's `checks-ok`.
  - TC2 and the slices that wait with migrations from 0247 renumber after 0262 if HR1 merges first.

### 28-11-2026, Integration prep after H2 and FN1 (cloud, worktree `hr1-people`)
- **Main taken in, twice:** first `origin/main` at `2cd02a14` (#308 H2 reservations) by the merge commit `2a70cc72` over the slice's `407a2c8f`; then, on the lead's word once FN1 merged, `origin/main` at `055332d8` (#309 FN1 proformas and payment milestones) by the merge commit `f97ed54c`. Every check below ran on the second tree.
  - H2's merge: 39 files conflicted. The pictures, `docs/data`, `docs/state-machines` and the migrations' `meta` were taken from `main`. `en.json` went through `merge-json.py` (no key changed on both sides) and `copy-lint.config.json` through `merge-copylint.py`. The rest went through `merge-union.py` and were read by hand. Four hunks needed hand fixes after the union:
    - the events catalogue's `hr.leave.approved` lost its closing `}).strict(), },`;
    - `client-namespaces.ts` had `/inventory` twice: H2's line (with `holds`) stays, with HR1's `/hr` after it;
    - `workshop-defaults.test.ts` had `stock` twice: H2's line (with the two reservation days) stays;
    - `data-docs.test.ts` checks tables that are planned and not yet built: `reservations` and `employees` are both built now, so it checks `surplus_pool` and `salary_sheets`.
  - FN1's merge: 35 files conflicted, settled the same way. Three hunks needed hand fixes after the union:
    - `machines.test.ts`'s leave request entry and `agent-refusals`' `hr.leave.adjust` input each lost a closing brace;
    - `js-budget.json`: `/hr/leave-types` lost its closing brace, and the four pages that both slices raised (`/admin/integrations`, `/calling`, `/catalogue`, `/price-master`) keep the higher budget and FN1's reason, with HR1's sentence after it.
  - `pnpm install --offline --frozen-lockfile`: done in under 0.1 s after each merge.
  - `.env` lacked F1's four keys (`MOBILE_JWT_PRIVATE_KEY`, `MOBILE_JWT_PUBLIC_KEY`, `FIELD_MIN_APP_VERSION`, `FIELD_LATEST_APP_VERSION`). They were added empty, as `.env.example` has them.
- **Migrations:** `0260_hr1_people`, `0261_hr1_people_rls` and `0262_hr1_people_manager_name` went to 0263 to 0265 after H2. After FN1 they are `0269_hr1_people`, `0270_hr1_people_rls` and `0271_hr1_people_manager_name`.
  - Their journal times come after FN1's `0268` (`1795821394220`): 0269 is at `1795821395220`, 0270 at `1795821396220` and 0271 at `1795830857500`.
  - Snapshots 0260 to 0268 are `main`'s (H2's and FN1's), and 0269 to 0271 chain from 0268's id (`5cf55199…`).
  - `pnpm db:generate`: "No schema changes, nothing to migrate", after each renumbering.
  - `pnpm db:docs` and `machines:docs` (25 files) were run again.
  - DATABASE now cites 0269 for the six HR tables, 0270 for `app.hr_manages()` and 0271 for `app.hr_own_manager_name()`. H2's and FN1's citations of 0260 to 0268 are unchanged.
- **Redefinitions (§10, Merging with main):** HR1's migrations still redefine no shared object, confirmed against `main` at `055332d8`.
  - HR1 defines `app.hr_manages()`, `app.leave_requests_guard()` and `app.hr_own_manager_name()`. None of them, and none of its six tables, appears in any of `main`'s migrations 0000 to 0268.
  - H2 redefines `app.platform_only_permissions()`, `app.stock_move()`, `app.sales_order_lines_append_only()` and the notification type checks. FN1 redefines `app.platform_only_permissions()` (with `finance.milestones.process`), `app.file_purpose_grant()`, the notification type checks (with `payments_not_planned`) and `files_purpose_check`, and adds `sales_orders_payment_plan_failure_check`. HR1's migrations name none of them; they hold no `platform_only`, notification, file purpose or `activities` text.
  - The shared helpers HR1 calls (`app.entity_ids()`, `app.has_perm()`, `app.request_covers_group()`, `app.user_id()`, `app.raise_append_only()`, `app.set_updated_at()`) are not redefined in 0260 to 0268. H2's `set_updated_at` lines only attach the trigger to its own tables.
  - Every check, foreign key, policy and trigger HR1 adds is on its own six tables. Its foreign keys point to `entities`, `principals`, `users` and its own tables, all with `no action`.
- **Shared lists, checked for a key used twice:** every merged `.ts` and `.json` file was compared with `main`'s and the slice's own. No key appears twice that neither side already had.
  - `en.json` has no key twice in any one object (`paid` is in two separate objects), and the copy-lint lists have no entry twice.
  - **One clash with no marker:** the matrix fixture's per-company offsets. FN1's proforma rows took `0xa0` to `0xa4`, which HR1 also used. HR1's twelve rows moved to `0xb0` to `0xbb`, which no other row uses. Nothing outside the fixture reads those offsets.
- **Typecheck right after each merge:** `pnpm typecheck` through the lock gave `Tasks: 12 successful, 12 total` both times.
- **integrate.sh in parts:** each part ran on a fresh Postgres on 54340, with `urls_not_on_54340=0`, and the e2e step was not run.
  - Superseded runs: part 1 passed on H2's tree. Part 2 was running there when FN1 merged, and the FN1 merge was made under it, so its `INTEGRATION FAILED` is void. Every part below ran again on FN1's tree.
  - `install lint format copylint generated typecheck`: every step `rc=0`, `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
  - `unit`: `rc=0`, 12 of 12 tasks, 0 cached, `=== INTEGRATION PARTIAL (unit)`. Counts:
    - tokens 146, copy-lint 17, ui 107, voice 49, voice-agent 23, contracts 347, db 167 and field 31 passed;
    - tally-connector 68 passed and 1 skipped (69);
    - domain 3,009 passed;
    - web 1,294 passed and 1 skipped (1,295).
  - `security dbverify`: `rc=0`, `=== INTEGRATION PARTIAL (security dbverify)`. H2's PIN-hub reservation test passed on the first run (FN1 fixed it), so nothing was run twice.
    - Counts: db 2,106 (71 files), domain 1,695 (122 files), web 506 (43 files), all passed.
    - `db:verify` printed "every migration is applied as it is on disk".
  - `audit build jsbudget gitleaks`, first run: `=== INTEGRATION FAILED` on `jsbudget` (`rc=1`): `/catalogue` measured 247.1 kB against 247.
    - The merge caused this: HR1's five menu entries and FN1's Payment terms entry were each measured without the other.
    - Fix in `afa03149`, as the lead allowed: `/catalogue` goes to 260, its measured size plus 5 % rounded up, with the date and the reason. The other three shared pages pass with both slices' entries, and their reasons now give the merged measurement: `/admin/integrations` 243.0 kB (243), `/calling` 207.9 kB (208) and `/price-master` 248.6 kB (249). `js-budget.json` is a checks file.
  - `audit build jsbudget gitleaks`, after the fix: every step `rc=0`, `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`.
    - Audit: 3 moderate, already reviewed and ignored.
    - Build: 2 of 2 tasks, 0 cached.
    - Budget: "Every page is within its budget (76 pages)".
    - Gitleaks: 27 commits scanned, no leaks found.
- **Linux baselines, one project at a time:** each run had its own fresh slot database (`fresh-db.sh shakti-pg-hr1-people 54332`, then `pnpm db:migrate` and `pnpm db:seed`), and used the build the last integrate part made. Each project ran `e2e:snap -- --project=<project> --update-snapshots=changed` through the lock. On a fresh database again, the same run without updating then passed and left every picture as the update wrote it.
  - desktop-light: update 256 passed; verify 256 passed. 13 pictures changed (`426c04f1`).
  - desktop-dark: update 242 passed and 14 skipped; verify 242 passed and 14 skipped. 13 pictures changed (`e834bcbd`).
  - phone: a first update (242 passed and 14 skipped) showed the run's word in HR1's two pictures, so its pictures were set back, the masks fixed, and the project run again. Update 242 passed and 14 skipped; verify 242 passed and 14 skipped. 4 pictures changed (`ddf736bd`).
  - After the mask fix, `hr.spec.ts` alone ran again on desktop-light and on desktop-dark, each on a fresh database and without updating: 23 passed in each, with no picture changed.
- **Every changed picture, measured against its old one** (all of them came from `main` without HR1's entries, or are HR1's own):
  - Desktop, in both themes, the menu's mask grows by HR1's rows:
    - by five rows (170 px) on the Executive's admin screens: design, agents, integration health and pipelines;
    - by one row (34 px, Leave) on the screens of a role that only asks for leave: the read-only catalogue and notification settings (a caller), the converting board and quote, and FN1's order payments for the converter (the converter), and the one-company tax rates and FN1's order payments for Accounts (Accounts).
    - The two dark pictures FN1 and pipelines also differ by 29 and 102 pixels of anti-aliasing (one level of colour), right of the content.
  - Roles (all three projects): every role's count shows one more permission (`hr.leave.request`).
  - The Executive's home (all three projects): HR1's cards (People, Leave, Shifts, Holidays and Leave types) join the grid, and the page grows: 2,274 to 2,402 px on desktop, 5,260 to 5,750 px on phone.
  - Phone, HR1's `hr-shifts` and `hr-leave-types`: the run's word is now masked (below).
  - Every other picture `main` changed since HR1's last prep keeps `main`'s version: a full-height menu mask (744 px of 800, or the page's whole height) that more entries cannot change, or no menu at all (H2's reservations, FN1's proforma print, every phone picture).
- **Dates and times in the pictures:** none of HR1's pictures shows a date or time that changes from day to day. The People list's joining days are the seed's fixed dates, and the leave approval dialog masks its sentence with the dates.
  - On phone, `hr-shifts` and `hr-leave-types` showed the run's word (the last eight digits of `Date.now()`) in the card's title, because the mask aims at the table's first cell, which phone does not draw.
  - Fix in `ef123549` (`hr.spec.ts`): each mask also takes the name's own text. On desktop that sits inside the cell already masked, so the desktop pictures do not change.
  - **Outside HR1, not changed:** the read-only catalogue picture (`catalogue-read-only`) shows "Last changed 28-11-2026" on the journey items that the seed makes each run, unmasked. It passes today, but a run on another day draws other digits; whether that stays under the 1 % allowance was not measured.
- **Fixes:** the matrix fixture's offsets, the seven hunks the union left broken, the `/catalogue` budget, and the phone masks. Nothing else changed.
- **For the lead (outside the merge, not changed):**
  - `hr.spec.ts` still takes `hr-shifts` and `hr-leave-types` while the "Shift saved." and "Leave type saved." notices show (§10 says wait for them to close).
  - Leave types (HR1) and Project steps (J1) both use the `ListChecks` icon in the admin menu.
  - The catalogue's "Last changed" date, above.
  - `apps/web/js-budget.json` changes the checks, so the pull request waits for the owner's `checks-ok`.
  - TC2 and the other slices waiting with migrations renumber after 0271 if HR1 merges first.

### 28-11-2026, the lead (cloud VM, worktree `hr1-people`, Postgres 54332): #310's first CI run
- `d5f46776`: `/catalogue`'s budget is 248 kB (one more than FN1's, the pattern of each menu entry), not the measure plus 5 % (260).
- The phone run failed on `catalogue-items` and `catalogue-read-only` (330 pixels each): the items and kits grids printed the seeded journey items' Last changed date as text, and India's day turned at 18:30 UTC. `348f2481` renders it as a `<time>` element, which the pictures mask. The catalogue's component tests passed (2), typecheck and ESLint clean. Build again, then `catalogue.spec.ts` per project on fresh databases, update then verify: 28 passed each in desktop-light, desktop-dark and phone; `catalogue-items`, `catalogue-read-only` and `catalogue-item-stock` remade in each (the last shows the masked date of the grid behind the item's panel).
- Desktop-dark's run had one flaky journey, `click-to-dial.spec.ts:92` (the workspace's search found no lead on the first try, passed on retry): not HR1's; recorded as a follow-up.
