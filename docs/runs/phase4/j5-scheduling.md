# J5 Scheduling board (Phase 4, wave 2)

| | |
|---|---|
| Branch | `feat/j5-scheduling` on GitHub, from `main` after J1 merged |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): schedules, conflicts and a drag-and-drop board |
| Usage | briefed 28-11-2026; built 28-11-2026 on Opus 5.5 at high effort (the seat's own account): early check, done and the fix round |
| State | integrated after F2 and TC2; pull request open |
| Next step | the owner's `checks-ok`, then the merge; dev and staging through 0287 |

## Brief
Build [phase4 §7.2](../../03-roadmap-appendix/phase4.md#72-j5-scheduling-board) as written, with questions 6 (a) and 12 (the approved packages: `@dnd-kit/core` and `maplibre-gl` are in the lockfile; use only those). Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands). Points the design leaves to you, settled here:

1. **Tables:**
   - `crews` and `crew_members` (per company; a crew has a name, a lead and members who are staff principals).
   - `schedule_slots` with the columns of §7.2.
   - `unavailability` (a person, a start and an end, a reason kind, and who recorded it).
   - Row security: `projects.schedule.write` and `projects.read` per their scopes. A Field Engineer reads the slots they are on (`app.project_is_mine()` for the slot's project, or the slot's engineer or crew). Unavailability is read by the schedulers of the company and by the person themselves.
   - HR1's `hr.leave.approved` writes unavailability rows when HR1 merges; until then, record that hook as a named follow-up (HR1 assumption 10) and do not subscribe to an event that is not on `main`.
2. **Pure functions in `packages/domain/src/projects/schedule.ts`:**
   - `findScheduleConflicts(slot, existing, unavailability, travel)` names each conflict: double booking, unavailability, and too little travel time between consecutive visits. Travel is straight-line distance × the road factor ÷ the average speed (workshop PROJ-4, named defaults in `WORKSHOP_DEFAULTS.projects`). It never calls a routing API.
   - `suggestSlots(project, window, engineers, existing)` ranks free slots per engineer by travel from their previous visit, deterministic for equal scores.
   - Unit tests at every edge: back-to-back visits, a visit crossing midnight IST, an engineer with no previous visit, and equal scores.
3. **Commands:** `projects.slot.propose`, `.confirm`, `.move`, `.cancel` and `.done`; `projects.crew.save`; `projects.unavailability.record` and `.remove`.
   - Saving over a conflict needs a reason, which is audited with the conflicts named.
   - An agent may only propose (`proposed_by` an agent principal); confirming is people-only.
   - `projects.slot.done` is the person's record of the visit, not a milestone completion (J1's command stays the only one).
4. **Screens:** `/projects/schedule` as §7.2 says:
   - the day and week views per engineer or crew, with drag and drop through `@dnd-kit/core` and a keyboard path for every move;
   - the unassigned queue (milestones waiting for a visit);
   - the map of the day behind the `schedule_map` feature flag (F1's `feature_flags`), off by default. The tile URL comes from an environment variable listed in `turbo.json` and `.env.example`, with no key in the repository;
   - Unavailability.
   
   Journey: a Project Manager proposes and confirms a visit from the queue, sees a conflict named and saves over it with a reason, and marks a person unavailable. With axe and snapshots.
5. **Performance:** the board renders 30 engineers × 7 days within its JavaScript budget (lazy-load the map and the drag layer). The week query has `EXPLAIN (ANALYZE)` evidence at 30 engineers × 7 days × 6 slots.

**Early check (Tier B):** once the tables, the pure functions, the commands and their tests are committed, write a short report and push `report: j5-scheduling early check`, then stop.

Files owned: the four tables and their migrations; `packages/domain/src/projects/schedule.ts`; `packages/domain/src/commands/projects/schedule*.ts` and their queries; `/projects/schedule`.

Do not touch: the project page beyond one tab or link line (J1); visit booking and messages (J9); the field app (F3).

Review checklist: conflicts computed by the pure function only, before every save; saving over a conflict audited with a reason; an agent can only propose; the map off unless flagged, with no key in the repository; the board's keyboard path.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 4 design](../../03-roadmap-appendix/phase4.md) (§1, §3, §4, §5, §10, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the seven-day push (seats protocol v2, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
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

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: j5-scheduling <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: j5-scheduling blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0259 on 28-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (Phase 4 wave 2, from 28-11-2026):**
- `j5-scheduling`: crews, schedule slots, unavailability, the board;
- `j6-qc-costs`: checklists, QC inspections, project cost lines, the contractor vendor kind;
- `f2-sync`: the sync routes, the collections registry, the app's sync loop and Conflicts screen.

On `main` already: J1 (projects), J2 (loans), F1 (the field app and mobile sign-in). Being integrated beside you: J3, H2, U2, H3, R3, HR1, FN1, TC2.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 28-11-2026, seat (cloud VM, worktree `/home/user/shakti-wt/j5-scheduling`, Postgres 54332, app 3032): early check
Skills loaded: `add-table`, `add-command`. Opus 5.5 at high effort.

**Built (the layers below the screens):**
- **Contracts** (`packages/contracts/src/projects/schedule.ts`): `ScheduleSlotStateSchema`, `UnavailabilityKindSchema`, `ScheduleConflictKindSchema` and `ScheduleConflictDto`; the inputs `ProposeSlotInput`, `ConfirmSlotInput`, `MoveSlotInput`, `CancelSlotInput`, `DoneSlotInput`, `SaveCrewInput`, `RecordUnavailabilityInput`, `RemoveUnavailabilityInput`; the strict `ScheduleSlotDto` (with the conflicts a save went over), `CrewDto`, `UnavailabilityDto`. A visit is one engineer or one crew, ends after it starts and lasts at most 12 hours (it may cross midnight); time away lasts at most 90 days; a crew has 1 to 20 members, its lead among them.
- **Schema** (`packages/db/src/schema/schedule.ts`; migrations `0260_j5_schedule.sql` generated, `0261_j5_schedule_rls.sql` custom): `crews`, `crew_members`, `schedule_slots` (the columns of §7.2 plus `milestone_id`, `state_changed_at`, `confirmed_at/by`, `done_at/by/note`, `cancel_reason`, `override_reason`), `unavailability`; composite foreign keys to the project's and the crew's `(id, entity_id)`; checks for one assignee, the time span, and the state's own columns.
- **Row security, guards and definers** (0261), as SECURITY §3.2's new "scheduling board" paragraph says:
  - `crews` read by any holder of `projects.read` in the company or a scheduler; written by `projects.schedule.write:entity`; members read with the crew, added and removed only.
  - `schedule_slots` read with `projects.read:entity`, by a scheduler, or at `own` by its engineer, a member of its crew, or a person on its project (`app.project_is_mine()`); inserted only `proposed`, as the caller (`proposed_by = created_by = app.user_id()`), by `projects.schedule.write:entity` (the Orchestrator holds it); updated by a scheduler, or by its engineer or crew member with `projects.write:own`.
  - `app.schedule_slots_guard()`: any change after the proposal must be a person's (`app.request_is_person()`), so an agent never confirms; a confirmation names the confirming person; without `projects.schedule.write` the person on a confirmed visit only records it done as themselves and changes nothing else; the step must be of the visit's project, the engineer a person of its company, the crew not archived.
  - `unavailability` read by the company's schedulers and by the person; recorded and removed (never edited) by the schedulers, for a person of the company (`app.unavailability_guard()`); `app.crews_guard()` and `app.crew_members_guard()` hold a crew's people to its company.
  - `app.schedule_busy(people, from, to)`: the people's visits not cancelled (as engineer or crew member) and time away, in every company, for a caller with `projects.schedule.write` or `projects.read` for the company, about people of the request's companies only; another company's visit comes with its time and no site point; at most 15 days and 200 people.
  - `app.schedule_site_points(projects)`: the site's coordinates of the projects the caller reads.
- **Pure functions** (`packages/domain/src/projects/schedule.ts`): `findScheduleConflicts(slot, existing, unavailability, travel)` names `double_booking`, `unavailable` and `travel_time` (the visit just before and just after, needing the buffer plus the trip when both sites have coordinates, the buffer alone otherwise), per person on the visit, in a fixed order; `travelMinutes()` (haversine × road factor ÷ speed, rounded up); `travelFromPrevious()`; `suggestSlots(project, window, engineers, existing, options)` gives each engineer's earliest conflict-free start in each gap of the working day, ranked by the trip from their visit before on the same day (unknown trips last), then start, then engineer id; IST day helpers.
- **Workshop defaults**: `WORKSHOP_DEFAULTS.projects.schedule` = road factor 1.4, 30 km/h, 15-minute buffer, working day 09:30 to 18:00 IST (phase 4 §10, PROJ-4); named in the workshop pack under PROJ-4.
- **Machine** `schedule_slot` (`proposed`, `confirmed`, `done`, `cancelled`; `propose`, `confirm`, `move` keeping the state, `cancel` with a reason, `done` once started), in `MACHINES_IN_USE`; `docs/state-machines/schedule-slot.md` generated.
- **Commands** (`packages/domain/src/commands/projects/schedule-slots.ts`, `schedule-crews.ts`, `schedule-unavailability.ts`, shared helpers in `schedule-shared.ts`): `projects.slot.propose` (a scheduler or the Orchestrator), `.confirm`, `.move`, `.cancel` (people only), `.done` (`projects.write:own`, people only), `projects.crew.save`, `projects.unavailability.record` and `.remove` (people only). Propose, confirm and move hold each person on the visit with an advisory lock, read their busy times through `app.schedule_busy()`, and call `findScheduleConflicts()`; with a conflict they need `overrideReason` from a person (`schedule_conflict` otherwise, its details naming the conflicts), and the audit row records the reason and the conflicts. An agent's proposal over a conflict is refused whatever reason it gives. `projects.slot.done` completes no step.
- **Activity log and copy**: action, field and value names in `screens/audit.ts` and `activity-details.tsx`; `en.json` `activity.*` and seventeen `errors.*` sentences.
- **Documents**: DATABASE §6.6 rows Built and the §7 index line; SECURITY §3.2 paragraph; workshop pack PROJ-4; `pnpm db:docs` and `machines:docs` regenerated.

**Tests added:**
- `packages/domain/src/projects/schedule.test.ts`, 20 unit cases: travel (the formula, unknown places); conflicts (none, double booking skipping itself, back-to-back visits apart but short of travel, exactly enough versus a minute short, buffer only without coordinates, only the neighbouring visits, time away by person, a visit crossing midnight IST, a crew's members in order); `travelFromPrevious`; IST days; the finder (an engineer with no previous visit, ranking nearest first, equal scores by start then engineer and the same for any order of input, gaps too short and time away, a night visit as the previous visit of the next morning, `notBefore` and the limit, and never a conflicting suggestion).
- `packages/db/tests/security/schedule.test.ts`, 11 cases on both pools where they read: an engineer reads the visits they are on as engineer or crew member, and nothing of another company; a scheduler reads the company's visits, crews and time away; a person only their own time away; nothing without a context; a scheduler and the Orchestrator propose, neither inserts `confirmed`, an engineer proposes nothing; an agent's confirmation is refused (42501) and a person's allowed, naming only themselves; the person on a visit records it done and changes nothing else, and cannot touch another's; the four guard constraints; an engineer records no time away or crew; `app.schedule_busy()` answers another company's visit without its site, each crew member, nothing about a person outside the request's companies, and refuses an engineer (42501) and a window over 15 days (22023).
- The role × company matrix covers the four tables through new fixture rows and rules; `grants.test.ts` (`NARROWER` for the four tables, the reader's two definers), `enum-sync.test.ts` (five pairs).
- `packages/domain/tests/commands/schedule.test.ts`, 19 cases on real Postgres: propose (happy path with its audit row; refused to an engineer and in another company; a double booking named, refused without a reason and saved with one, the audit row keeping both; travel time between two sites named with 47 needed, and the trip of 32 minutes recorded; time away and another company's visit of the same person named; a time past, a closed step and a project on hold refused; an engineer outside the company and a visit with no assignee refused); the Orchestrator proposes, never over a conflict, and confirms, moves or cancels nothing, while a person confirms its proposal; confirm checks the conflicts again; move to another engineer and time keeps the state and drops the reason; cancel frees the time; confirm, move, cancel and remove refused to an engineer and in another company; done by the engineer once started with the step left open, refused before the start, to another engineer and in another company; crews made and changed, a crew visit checked for every member, an archived crew refused, and crew refusals (outside person, lead not a member, engineer, other company, `crew_name_taken`); time away recorded and removed, and refused to an engineer, outside the company, in another company and over 90 days.
- `machines.test.ts`: the `schedule_slot` fixture and four guard cases; `agent-refusals.test.ts`: the seven people-only inputs.

**Checks run (this seat, Postgres 54332):**
- `pnpm --filter @shakti/{contracts,db,domain} typecheck`, `pnpm --filter web typecheck`: clean.
- `pnpm --filter @shakti/domain exec vitest run` (unit): 114 files passed after the machine fixture and the refusal cases were added (`refusal-coverage` and `machines` failed until then).
- `pnpm --filter web exec vitest run src/screens/audit.test.ts src/errors-catalogue.test.ts src/i18n src/components/activity`: 6 files, 63 tests passed.
- `pnpm test:security`: `@shakti/db` 69 files, 2,042 tests passed; `@shakti/domain` failed only `agent-refusals.test.ts` (the seven new people-only inputs were missing), fixed and rerun alone: 60 passed. Then `@shakti/domain` test:security whole: 116 files, 1,616 tests passed; `web` test:security: 42 files, 500 tests passed.
- `pnpm exec eslint --max-warnings 0` over every folder and file touched (`packages/contracts/src/projects`, `packages/db/src/schema`, `packages/db/src/testing`, the four security test files, `packages/domain/src`, the two domain test files, `apps/web/src/screens`, `apps/web/src/components/activity`): clean after seven fixes.
- `pnpm copy-lint`: "catalogues and templates are clean". `pnpm format:check`: "All matched files use Prettier code style!".
- `pnpm build`: 2 tasks successful. `pnpm --filter web js-budget`: "Every page is within its budget (69 pages)" (no new page yet).
- Not run: the whole-repository `pnpm lint` (the final check, with the screens); journeys (none yet; they cannot sign in on a seat).

**Assumptions (decisions the brief left open):**
1. A visit belongs to one step (`milestone_id` not null); the unassigned queue will be the current open step of each project in progress with no visit not cancelled.
2. A confirmed visit moved by a person stays confirmed (J9 can tell the customer of the new time); a moved proposal stays proposed.
3. The buffer applies between every two visits of a person; the trip is added when both sites have coordinates.
4. A crew visit's `travel_min` is the longest trip any member makes from their own previous visit.
5. The conflict check reads a person's visits and time away in every company (`app.schedule_busy()`), since the four companies share one team; another company's visit shows only its time.
6. An agent may not save over a conflict, whatever reason it gives: the Orchestrator proposes free times only.
7. Propose, move and confirm refuse a start already past (one minute's grace); `done` needs the visit to have started.
8. `projects.slot.done` is open to the person on the visit with `projects.write:own` and to a scheduler.
9. Time away is removed rather than edited; the audit row keeps what was removed.
10. No event is emitted by the visit commands: J9 owns the customer's confirmation and reminder and adds the events it needs.
11. HR1's `hr.leave.approved` writing `unavailability` rows is a follow-up for when HR1 merges (HR1 assumption 10); nothing subscribes to it here.

**Next (after the lead's read):** the board's queries (week, queue, crews, time away, suggestions) with `EXPLAIN (ANALYZE)` at 30 engineers × 7 days × 6 visits; the server actions; `/projects/schedule` (day and week by engineer or crew with `@dnd-kit/core` and a keyboard path, the unassigned queue, the map behind `schedule_map` with the tile URL from an environment variable, Unavailability); the journey.

### 28-11-2026, seat (cloud VM, worktree `/home/user/shakti-wt/j5-scheduling`, Postgres 54332, app 3032): done
Skills loaded: `add-table`, `add-command` (the early check). Opus 5.5 at high effort. Built from the branch as pushed after the lead's read of the early check (assumptions 1 to 11 accepted), on the lead's `c0ff052c` with `@dnd-kit/core` 6.3.1 and `maplibre-gl` 6.18.0; no other package is used. The slot database was new and empty: migrated and seeded first.

**Built (after the early check):**
- **Reads** (`packages/domain/src/queries/projects/schedule-board.ts`, contracts in `packages/contracts/src/projects/schedule.ts`), each for `projects.schedule.write` in a company of the request:
  - `scheduleBoard()`: one day or a week by engineer (the company's Field Engineers and anyone with a visit then) or by crew; the visits not cancelled with project, step, customer, village and point; each visit's conflicts as they stand, from `findScheduleConflicts()` over `app.schedule_busy()`; the people's time away (another company's marked so); the names it mentions.
  - `scheduleQueue()`: each project in progress whose current step has no visit proposed or booked, longest unchanged first (100 at most).
  - `listCrews()`, `listUnavailability()` (time away not yet over).
  - `checkScheduleVisit()`: a planned visit's conflicts and travel, the same `assessVisit()` the commands call (the commands also hold each person with an advisory lock first; `checkVisit()` was split into `visitPeople()`, `assessVisit()` and the lock).
  - `suggestScheduleSlots()`: `suggestSlots()` for the company's Field Engineers over up to a week from now (the journeys' clock on a local runtime).
- **Server actions** (`apps/web/src/actions/schedule.ts`): the eight commands through `executeCommand()`, the six reads through `executeQuery()` with their names, and `scheduleMapOn()` (F1's `readFeatureFlags()`, the `schedule_map` flag).
- **`/projects/schedule`** (`apps/web/src/app/(bos)/projects/schedule/page.tsx`, `components/schedule/*`, helpers `screens/schedule.ts`), in the menu as Visit schedule for `projects.schedule.write:entity`; tabs Board, Waiting for a visit, Time away and Crews as links; each tab reads only what it shows.
  - Board: a day (hours 08:00 to 19:00) or a week (Monday first) by engineer or crew, previous, today and next. A visit is a button in its cell; dragging it (`@dnd-kit/core`, pointer only, six pixels before a drag starts) to another cell checks its conflicts and moves it at once when there are none, else opens the Move form with the clash named and a reason asked. Pressing a visit opens its details (project, step, customer, village, status, travel, the reason it was booked over a clash, its conflicts) with Confirm visit (conflicts checked again; a reason asked to book over them), Move (the visit form: the keyboard's way to every move a drag makes), Cancel visit (with a reason) and Record as done (a confirmed visit that has started, with a note). On a phone the grid gives way to a list per row (WEB-4).
  - Waiting for a visit: Book a visit opens the visit form (engineer or crew, day DD-MM-YYYY, start, length; Suggest free times fills it from the slot finder), which names any conflict before saving and asks a reason to book over it.
  - Time away: the list and Record time away (person, kind, first and last day and time, note), Remove.
  - Crews: New crew, Edit (name, lead, members, archive).
  - The map: behind the `schedule_map` flag (F1's `feature_flags`, off by default) and only with `SCHEDULE_MAP_TILE_URL` set (an https raster address with `{z}`, `{x}`, `{y}`; its key in the environment only); Show map of the day draws the day's visits with coordinates as markers (MapLibre), and lists those without by village. The tile address's origin joins the page's `connect-src` (`mapTileOrigins()` in `csp.ts`, from `proxy.ts`); MapLibre's worker is emitted by the build as a static file of the site (`new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url)`, checked in the build output) and set with `setWorkerUrl()`, so `worker-src` stays `'self'`.
  - The grid with its drag layer and the map are `next/dynamic` with `ssr: false`, so neither is in the page's first-load JavaScript.
- **Registration points** (one block each, under a J5 comment): `nav.ts` (the menu line and the `CalendarClock` icon), `en.json` (`nav.projectsSchedule`, `home.hint.projectsSchedule`, the `schedule` namespace), `client-namespaces.ts` (`schedule` in `/projects`), `contract-values.ts` (`UNAVAILABILITY_KINDS`), `copy-lint.config.json` (13 button keys), `turbo.json` (`SCHEDULE_MAP_TILE_URL` in `test:e2e`'s env, where `next start` reads it), `.env.example` (the variable, commented, with no value), `js-budget.json`; the journeys' seed (`e2e/setup/schedule.ts`, called from `seed.ts`) and data (`SCHEDULE_JOURNEY` in `e2e/support/users.ts`).
- **Checks files changed (for the owner's `checks-ok`):** `turbo.json` (one env name) and `apps/web/js-budget.json` (the new page's entry, and two budgets raised by 1 kB for the shell's new menu line, as J1 and H1 did: `/catalogue` 246 → 247, measured 246.3 kB; `/admin/integrations` 242 → 243, measured 242.3 kB).
- **Documents:** phase4 §7.2's Built record; DATABASE §4.1 rows for `app.schedule_busy()`, `app.schedule_site_points()` and the four guards; SECURITY §3.2 a line on the map; `db:docs` and `machines:docs` regenerated (no change since the early check).

**`EXPLAIN (ANALYZE, BUFFERS)`** (`packages/domain/tests/spike/schedule-explain.ts`, local database: 30 Field Engineers of company 1, 400 projects per company, 26 weeks of six one-hour visits a day each, 37,760 visits in all, 1,260 in the week measured; as a Project Manager under the policies, the definer's body as its owner):
- The board's visits of a week: Bitmap Index Scan on `schedule_slots_entity_starts_idx` (1,380 rows read for 1,260 kept), hash join to `projects`, `project_milestones_pkey` per visit; 4.97 ms, 7,637 buffers.
- The board's visits of a day: Index Scan on `schedule_slots_entity_starts_idx`, Incremental Sort on its presorted `starts_at`; 0.98 ms.
- The steps waiting for a visit: Index Scan on `projects_entity_state_updated_idx`, the first open step through `project_milestones_position_unique` (Limit 1 per project), Nested Loop Anti Join on `schedule_slots_milestone_idx`; 1.18 ms.
- `app.schedule_busy()` for the 30 engineers over 9 days: Bitmap Index Scan on `schedule_slots_engineer_starts_idx` per person (58 rows each), `schedule_slots_crew_starts_idx` for crews, `customer_sites_pkey` per visit, `unavailability` by person; 4.07 ms.
- The whole `scheduleBoard()` read for the week (34 rows, 1,260 visits each with its conflicts): 124, 96 and 74 ms over three runs.

**Tests added (after the early check):**
- `packages/domain/tests/commands/schedule.test.ts`: four more cases (23 in all): the week's board with each visit's conflicts, its point and the engineer's time away, and an empty later day; the queue lists a waiting step until a visit is proposed; a planned visit's travel conflict named before saving, and the slot finder's free time after the trip (11:17, 32 minutes); the board and queue refused to an engineer and in another company, crews and time away listed.
- `reader-parity.test.ts`: the six new reads on both pools for every caller.
- `apps/web/src/screens/schedule.test.ts`, 11 cases: weeks from Monday, the day's hour columns, days, tabs and addresses, a visit's column in either view (a night visit, early and late hours), its row, a drop in the week and the day view (same time of day or same minute, same length), a drop on its own cell, IST times, the map's points of a day.
- `apps/web/src/components/schedule/schedule.test.tsx`, 4 cases: the conflict sentences, the grid's visit button and its keyboard name, the empty board, the queue's Book a visit.
- `apps/web/src/csp.test.ts`: the map's tile origin (https only) in `connect-src`, `worker-src` kept `'self'`.
- `apps/web/e2e/schedule.spec.ts`, 2 journeys with axe and snapshots (`schedule-visit-clash`, `schedule-board-day`, `schedule-time-away`): the Project Manager books a visit from the queue at 10:30 over the seeded 10:00 visit, sees the clash named, is asked for a reason and books anyway; confirms it on the day's board, the clash named again, with a reason; sees the week view's keyboard help; records the Field Engineer away for training; and a Field Engineer is not offered the screen. **Not run on this seat** (journeys cannot sign in here): the seed ran (`pnpm --filter web e2e:seed`: "17 roles and 3 projects ready", the six schedule projects and three booked visits written); the prep runs the journey and makes the Linux baselines.

**Checks run (this seat, Postgres 54332):**
- `pnpm test:security`: `@shakti/db` 69 files, 2,042 tests: 2,041 passed and `alert-counts.test.ts` failed once on the journeys' seed rows (below; 8 of 8 passed alone after removing them); then `@shakti/domain` 116 files, 1,620 tests passed; `web` 42 files, 500 tests passed.
- `pnpm typecheck`: 12 tasks successful.
- `pnpm lint` (the whole repository, the final check): clean, `--max-warnings 0`.
- `pnpm format:check`: "All matched files use Prettier code style!". `pnpm copy-lint`: "catalogues and templates are clean".
- Unit tests: `@shakti/domain` 114 files, 2,892 tests passed; `web` 171 files, 1,295 passed (1 skipped, as on `main`); `@shakti/db` 12 files, 163 passed.
- `pnpm build`: 2 tasks successful. `pnpm --filter web js-budget`: "Every page is within its budget (70 pages)"; `/projects/schedule` 229.0 kB (budget 241), `/catalogue` 246.3 kB (247), `/admin/integrations` 242.3 kB (243).
- `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs`: no change.
- `pnpm --filter web e2e:seed`: ran, "17 roles and 3 projects ready". The journeys themselves: not run (no sign-in on a seat).

**Review checklist:**
- Conflicts by the pure function only, before every save: propose, confirm and move call `checkVisit()` → `findScheduleConflicts()`; the board, the drop and the visit form show what `assessVisit()` (the same function) names; the database holds no conflict rule.
- Saving over a conflict audited with a reason: the visit keeps `override_reason`; the audit row of propose, confirm and move records the reason and the conflicts named (domain test "names a double booking, saves over it only with a reason, and audits the reason with the conflict").
- An agent only proposes: confirm, move, cancel and done are people-only, `app.schedule_slots_guard()` refuses an agent's change in the database, and an agent's proposal over a conflict is refused whatever reason it gives.
- The map off unless flagged, no key in the repository: `scheduleMapOn()` reads `schedule_map` (off by default) and the page offers no map without `SCHEDULE_MAP_TILE_URL`; `.env.example` carries the name only.
- The board's keyboard path: every visit is a button opening its details, whose Move form changes engineer or crew, day, time and length; drag and drop is pointer only, and the grid's instructions say so.

**Assumptions (after the early check):**
12. The board's engineer rows are the company's people whose role there is Field Engineer (the role keys are fixed), plus anyone with a visit in the days shown; its crew rows the crews not archived, plus an archived one with a visit then.
13. The week view starts on Monday; the day view shows the hours 08:00 to 19:00 (the working day with an hour each side), a visit outside them in the first or last column.
14. A drop keeps the visit's length and time of day (week) or minute (day); a drop that clashes opens the Move form with the clash named, never saves on its own.
15. Drag and drop is pointer only; the keyboard moves a visit through its Move form, which every visit opens (dnd-kit's keyboard sensor would take Enter from the button).
16. The slot finder's engineers are the company's Field Engineers, for up to a week, ten times at most.
17. The map shows the chosen day's visits whose site has coordinates; with none it says so; raster tiles only, with no attribution text until the owner chooses the vendor (final phase).
18. Time away is entered as first and last day with times (00:00 and 23:59 by default).
19. The project page is not touched (no tab or link line); the menu entry is the way in.

**Not done or uncertain:**
- The journey and its three snapshots are not run on this seat; the Linux baselines are for the prep.
- The map is checked by the build (the worker file emitted, the chunk naming it) and by unit tests, not in a browser with real tiles (no tile address here). Turbopack also copies MapLibre's development builds and its main module to `/_next/static/media` (from MapLibre's own `new URL()` patterns); they are never loaded.
- In the whole security suite, `alert-counts.test.ts` failed once on this slot's database because the journeys' seed (run here first) had left `agent:copilot` settings for company 3; with those three seed rows removed it passed (8 of 8). It is not this slice's file, and a fresh database does not have them.
- HR1's approved leave writing time away stays the named follow-up (assumption 11).

### 28-11-2026, seat (cloud VM, worktree `/home/user/shakti-wt/j5-scheduling`, Postgres 54332): fixes
Opus 5.5 at high effort. The one fix round, from `c8091616`: all thirteen findings, as the lead's triage says. `main` is not taken in (the prep does that). The slot database was a new container: migrated and seeded first; no journey seed was run this round.

**Fixes:**
- **M1** (migration `0262_j5_review_fixes.sql`): the six write policies of `crews`, `crew_members` and `unavailability` now ask `(select app.request_is_person())`, and the three guards refuse a write from an agent or the platform in a request. That covers a removal too (`before insert or delete` on `crew_members` and `unavailability`) and every update of a crew (`before insert or update`). The guards keep 0261's people-of-the-company checks. A write with no request context, which is how the owner's fixtures run, is left to the policies. New security case: the Orchestrator's inserts, update and deletes are refused (42501 from the guard, the policy, or no row found), while the same deletes from a scheduler go through.
- **M2** (0262): `app.schedule_busy()` returns `away_kind` null for another company's time away. `AwayFact.kind`, `BoardAwayDto.kind` and the conflict's `unavailabilityKind` are null for it, so the audit row keeps no kind, and the clash reads "{person} is away at this time." SECURITY §3.2 and DATABASE §4.1 now say that another company's visit and time away come with their time and company only. Tests: a security case for the null kind beside company 1's `leave`, a domain case naming another company's leave without its kind, and a component case for the sentence.
- **M3**: `projects.crew.save` takes `overrideReason`. When people join, it locks every member (`lockPeople()`), checks the crew's visits that are not cancelled and not yet over (up to 200) with the new members through `assessVisit()`, and keeps the clashes of the people joining. It refuses with `crew_schedule_conflict` (its own catalogue sentence, since `schedule_conflict`'s speaks of "this visit") unless a person gives a reason. The reason and the conflicts go in the audit row (`auditFields` gains `overrideReason` and `conflicts`). The crew dialog shows a "Why add them anyway" field after that refusal. Domain test: the double booking is named, then saved with a reason and audited.
- **M4**: `requireOpenStep()` (in `schedule-shared.ts`) now serves propose, confirm and move: a project not in progress refuses with `slot_project_not_active`, a closed step with `slot_step_closed`. Cancel stays open. Domain test: confirm and move on a project on hold are refused, confirm on a done step is refused, and cancelling still works.
- **M5**: `DndContext` gets `announcements` from `schedule.board.announce.*`. They name the visit by its project number and the cell by its person or crew and its day or hour, never an id.
- **M6**:
  - The previous and next visits are now every visit tied at the latest end or the earliest start, so which one counts never depends on input order. `travelFromPrevious()` and `suggestSlots()` take the longest trip from the tied ones.
  - New seeded tests: `findScheduleConflicts()` against a pairwise oracle over 400 generated days, a moved visit included; `suggestSlots()` over 150 generated worlds never offers a time the oracle finds a clash in, nor one outside the working day; and a case of two visits ending together.
  - The keyboard path: the visit form's logic moved into tested helpers in `screens/schedule.ts` (`targetPlan`, `targetClashes`, `visitOf`, `planProblem`, `visitStep`, `checkInputOf`, `saveInputOf`). Tests cover the move's own place, the changed time, the check and the save with the visit's id; a drop's clashes carried into the form; a reason asked before saving over them; and a new visit's proposal.
  - The journey now focuses the booked visit, presses Enter, chooses Move, changes the time to 15:00 and saves with the keyboard, then finds the visit at 15:00.
  - Nothing here is a DOM-driven component test: `apps/web` has no DOM test library (jsdom or Testing Library), and adding one is a package change. The browser half is the journey's.
- **L1**: the map's points are memoised on the board and the day.
- **L2**: in the engineer view a crew's visit also shows in each member's row, read only and not draggable, labelled "with a crew". The board DTO carries `crewMembers`, and `slotInRow()` answers `own`, `member` or nothing, so its comment is now true.
- **L3**: the gating moved into `mapTileUrlFrom()` and `offeredMapTiles()`, which the page calls. Unit tests cover the https address with `{z}`, `{x}` and `{y}`, no tiles with the flag off, and none with no address. The journey asserts that no "Show map" button appears with the flag off.
- **L4**: SECURITY says the tile address, key included, reaches every scheduler's browser, so the vendor's key must be limited to the environment's origin.
- **L5**: `projects.unavailability.record` locks the person before the insert.
- **L6**: the board DTO's `truncated` is true at 2,000 visits or over 200 people, and the board then says so in a status line.
- **L7**: `J5_PERSON` now sits above `PEOPLE_ONLY_INPUTS`' comment.

**Follow-up for STATUS (M4):** J1's cancel and hold should cancel a project's open visits, or the board should mark them. Until then such a visit cannot be confirmed or moved, only cancelled.

**Test counts after the round:** `packages/domain/src/projects/schedule.test.ts` 23, `packages/domain/tests/commands/schedule.test.ts` 26, `packages/db/tests/security/schedule.test.ts` 13, `apps/web/src/screens/schedule.test.ts` 16, `apps/web/src/components/schedule/schedule.test.tsx` 6, `apps/web/e2e/schedule.spec.ts` 2 journeys (not run here: no sign-in on a seat; the prep runs them and makes the baselines).

**Checks run (this seat, Postgres 54332):**
- `pnpm test:security` (on the new database, migrated and seeded first): `@shakti/db` 69 files, 2,044 passed; `@shakti/domain` 116 files, 1,623 passed; `web` 42 files, 499 of 500. `tests/outbox-event-route.test.ts` ("the publisher delivers a subscribed event to its worker") failed once while another agent's journeys ran on the VM; it is not this slice's file, and alone it passed 25 of 25.
- `pnpm typecheck`: 12 tasks successful. `pnpm lint` (the whole repository): clean. `pnpm format:check`: "All matched files use Prettier code style!". `pnpm copy-lint`: clean.
- Unit tests: `@shakti/domain` 114 files, 2,895 passed; `web` 171 files, 1,302 passed (1 skipped, as on `main`); `@shakti/db` 12 files, 163 passed (the generated documents are current; `pnpm db:docs` was re-run for 0262).
- `pnpm build`: 2 tasks successful. `pnpm --filter web js-budget`: "Every page is within its budget (70 pages)"; `/projects/schedule` 229.4 kB of 241.
- Not run: the journeys (no sign-in on a seat), and the `EXPLAIN` spike again (the queries' plans are unchanged; `app.schedule_busy()` changed only in a selected column).

### 28-11-2026, seat (cloud VM, worktree `/home/user/shakti-wt/j5-scheduling`, Postgres 54332, app 3032): fixes 2
Opus 5.5 at high effort. The short second fix round, items 1 and 2 of the lead's triage of the blocked prep, from `cf08a91c`. `main` was not taken in again, and the migrations stay at 0269 to 0271. The slot database was a new container: migrated and seeded first. `.env` took F1's four keys, empty as in `.env.example`.

**Fixes:**
1. **The clash names the other visit's project wherever the check runs.**
   - `ScheduleConflictDto` gains `projectNo`. The pure `findScheduleConflicts()` leaves it null, since it knows no projects.
   - `nameConflictProjects()` (in `schedule-shared.ts`) fills it with one read of `schedule_slots` joined to `projects` under the caller's own policies. A visit of the request's companies the scheduler reads names its project; another company's visit stays null and is shown by its time alone, as M2 settled.
   - `assessVisit()` calls it, so propose, confirm, move, the crew save and the check the queue's form asks all carry it. The board names every clash in one read.
   - `ConflictList` now shows the server's `projectNo` and takes no project list from the board, so the queue tab, the board and the form show the same sentence. The `projectOf` props are gone from the screen, the form and the visit dialog.
   - Tests: a domain case (the same company's visit named by its project, in propose and in the check the queue asks; another company's visit unnamed) and a component case of the queue's clash text, named and unnamed.
2. **`/price-master` budget:** 249 kB, with the reason "Raised by 1 kB on 28-11-2026 for the shell's Visit schedule entry (J5) beside FN1's: measured 248.4 kB." `js-budget.json` is a checks file.

**Found by running the journey on this VM (sign-in works here now), and fixed:**
- **axe `label-content-name-mismatch` on the visit buttons** (the grid's, the crew chip's and the phone list's): their `aria-label` reordered the visible words. The buttons now take their name from what they show, with spaces between the parts: time, project number, village, status, and "with a crew" on a member's row. The crew chip also shows its status. The two label keys left `en.json`, and the journey's patterns follow the shown order.
- **The time-away row in the journey:** with three journey projects on one database, the Field Engineer has one row per project. The journey now takes the row of its own project's day.

**Journeys** (run after the security suite, `--ignore-snapshots`, `--retries=0`, after `pnpm build` and `pnpm --filter web e2e:seed`, `E2E_BASE_URL=http://localhost:3032`): `schedule.spec.ts` on desktop-light, desktop-dark and phone: **24 passed** (with the sign-in setups), including both journeys in each project. No picture was written or committed; the prep makes the baselines.

**Checks run (this seat, Postgres 54332):**
- `pnpm test:security`: `@shakti/db` 71 files, 2,102 passed; `@shakti/domain` 121 files, 1,688 passed; `web` 43 files, 506 passed.
- `pnpm typecheck`: 12 tasks successful. `pnpm lint` (whole repository): clean. `pnpm format:check`: "All matched files use Prettier code style!". `pnpm copy-lint`: clean.
- Unit tests: `@shakti/domain` 118 files, 3,040 passed; `web` 173 files, 1,317 passed (1 skipped); `@shakti/db` 12 files, 166 passed. After the label change: `web` schedule components and screens 271 passed, and the folder lint is clean.
- `pnpm build`: passed. `pnpm --filter web js-budget`: "Every page is within its budget (71 pages)"; `/price-master` 248.4 kB of 249, `/projects/schedule` 229.9 kB of 241.

## Review

### 28-11-2026, slice reviewer (cloud VM, worktree `/home/user/shakti-wt/j5-scheduling`, Postgres 54331): reviewed `f569a63c`
Opus 5.5 at high effort. No critical or high finding. Of the medium ones, M1, M2 and M5 are one-line fixes and are best made before the merge; the rest can be follow-ups.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| M1 | medium | `packages/db/migrations/0261_j5_schedule_rls.sql` lines 26, 31, 46, 53, 217, 222 (`crews_insert`, `crews_update`, `crew_members_insert`, `crew_members_delete`, `unavailability_insert`, `unavailability_delete`) | Only the commands stop an agent writing crews, crew members and time away (`peopleOnly`). No policy or guard checks `app.request_is_person()`, though the Orchestrator holds `projects.schedule.write:entity`. The visits are guarded at every level; these three tables are not. | Reproduced on the slot database: as `app_user` with the Orchestrator's settings (`app.role = agent:orchestrator`, `request_is_person()` false), an `insert into unavailability`, `insert into crews`, `insert into crew_members` and `delete from unavailability` each succeeded (rolled back). Any later agent tool or worker that writes these tables outside the command layer would succeed. | Add `and (select app.request_is_person())` to the six write policies, or a check at the top of the three guards with a `before delete` on `unavailability` and `crew_members`. Add an Orchestrator case to `tests/security/schedule.test.ts`. | confirmed |
| M2 | medium | `0261_j5_schedule_rls.sql` line 317 (`app.schedule_busy()`); reaches `BoardAwayDto.kind`, `ScheduleConflictDto.unavailabilityKind`, the audit row's `conflicts` and `conflict-list.tsx` ("is away at this time (Leave)") | `schedule_busy()` hides another company's site point but returns that company's `away_kind` (leave, training or other) unchanged. SECURITY §3.2 says another company's entry shows "by its time alone", and the lead's checklist asks for nothing beyond times. | A Project Manager of company 1 books a person who also works for company 2. The clash reads "is away at this time (Leave)", the board's away list carries `kind: 'leave'`, and the audit row in company 1 keeps it, even though company 1's schedulers cannot read company 2's `unavailability` rows. | Make it `case when u.entity_id = any (v_entities) then u.kind end`, and show another company's time away as "away" with no kind. Make SECURITY and DATABASE say the same thing; DATABASE says "time and company", and the company (`entity_id`) is returned too. | confirmed (code path read end to end) |
| M3 | medium | `packages/domain/src/commands/projects/schedule-crews.ts` lines 89-105 | `projects.crew.save` adds members to a crew without checking conflicts or locking the people. Every visit the crew already has then belongs to the new member, with no conflict named, no reason given and nothing audited. This breaks "conflicts named before every save, a reason to save over them". It also races `checkVisit()`, which locks the crew's members as it read them. | Crew C has a confirmed visit on Monday 10:00 to 14:00, and P has their own visit on Monday at 11:00. A scheduler adds P to C: the save goes through and P is double-booked. The clash shows only later on the board, with no reason in the activity log. If the save runs while someone proposes for P, neither transaction waits for the other. | In `crew.save`, lock the joining members with `lockPeople()`, run `assessVisit()` over the crew's visits that are not cancelled and not yet over, and refuse with `schedule_conflict` unless a person gives an `overrideReason`, auditing the conflicts. At minimum, lock the joining people and name the clashes. | confirmed (code read) |
| M4 | medium | `schedule-slots.ts` `confirmSlot` (lines 139-167) and `moveSlot` (lines 182-219) | Propose refuses a project that is not `active` and a step that is not `open`. Confirm and move check neither, and nothing cancels a visit when J1 puts its project on hold, cancels it or completes the step. | An order is cancelled, so J1 cancels its project. The visit proposed for it can still be confirmed or moved, and the engineer is sent to a cancelled job while its time stays blocked on the board. | Read the project and step state (as in propose) in confirm and move and refuse with `slot_project_not_active` or `slot_step_closed`. Record a follow-up for J1's cancel and hold to cancel open visits, or show such visits on the board. | confirmed (code read) |
| M5 | medium | `apps/web/src/components/schedule/board-grid.tsx` line 83 (`DndContext accessibility`) | Only `screenReaderInstructions` is overridden. dnd-kit's default `announcements` stay in force: English strings outside `en.json` that name internal ids ("Picked up draggable item 0199…", "was moved over droppable area" followed by a row's uuid and a cell key). | A screen reader user who drags with a pointer hears the visits' uuids and cell keys read aloud. This breaks the copy rule that no internal name or code reaches a user (`docs/08-design-system.md` §11). | Pass `announcements` built from `en.json` (`schedule.board.announce.*`), naming the visit by its project number and the cell by its person and time. | confirmed (dnd-kit 6.3.1 `defaultAnnouncements`, `core.esm.js` line 43) |
| M6 | medium | `packages/domain/src/projects/schedule.test.ts`; `apps/web/e2e/schedule.spec.ts` line 93; `components/schedule/schedule.test.tsx` | The design's J5 tests (phase4 §13: "Conflict detection on generated schedules; … drag and drop by keyboard") are not all there. Every conflict case is written by hand, with no generated schedule checked against a brute-force oracle. The keyboard path (Enter on a visit, then Move, then a new engineer or time, then saved, or a clash named and a reason asked) is never run: the journey only checks the help text, and the component tests only check the button's name. | A regression in the Move form, such as a wrong `slotId`, or losing the dropped conflicts on the way to `VisitForm`, passes every suite. So does an edge of `previousOf()` or `nextOf()` with equal end times that no hand-written case reaches. | Add a seeded generator of random visits and time away per person, checking `findScheduleConflicts()` against a pairwise oracle and checking that `suggestSlots()` never offers a conflicting time. Add a journey step or component test that opens a visit with the keyboard, chooses Move, changes the time and saves. | confirmed |
| L1 | low | `schedule-screen.tsx` line 174 | `points` is a new array on every render, and `DayMap`'s effect depends on it. Any state change in the screen (opening a visit, a drop check, a pending flag) destroys the MapLibre map and builds it again, fetching the tiles again. | With the map open, a scheduler opens a visit. The map flickers and the keyed vendor counts a fresh set of tile loads. | `useMemo(() => dayPoints(...), [board, state.day])`. | confirmed (code read) |
| L2 | low | `apps/web/src/screens/schedule.ts` lines 119-125 | `slotInRow()` puts a visit in an engineer row only when it is that engineer's own visit, despite its comment ("or a crew it is in"). In the engineer view, a crew member on a crew visit looks free. | A scheduler drags a visit onto a crew member's empty-looking cell. The check names a double booking that the board did not show. | Either show crew visits in their members' rows (read only) or correct the comment and the board's help. | confirmed |
| L3 | low | `apps/web/src/app/(bos)/projects/schedule/page.tsx`, `actions/schedule.ts` `scheduleMapOn()` | Nothing tests that the map stays off unless the flag is on and the tile address is set (a checklist item), and the absence is not checked in the journey. | A later change to the `tiles` condition ships the map, or its tile origin, unflagged without a test failing. | A test of the page's gating, or a journey assertion that no "Show map" button appears with the flag off. | confirmed |
| L4 | low | `docs/07-security.md` §3.2 (map line) | The tile address, key included, is sent to every scheduler's browser in the page's props, which is unavoidable for tiles the browser fetches. SECURITY says only that the key stays out of the repository. | The owner picks a vendor key that is not limited to the site's origin, and anyone who opens the board can copy it. | One sentence: the key is visible in the browser, so the vendor's key must be limited to the environment's origin. | confirmed |
| L5 | low | `schedule-unavailability.ts` `recordUnavailability` | Recording time away takes no lock on the person, so it can commit beside a proposal for the same person. The visit is then saved over the time away with no reason (the board shows the clash afterwards, as the command's comment accepts). | A scheduler records leave while a colleague proposes a visit for the same morning. Both succeed. | `lockPeople(ctx.tx, [input.personId])` before the insert. | plausible (race; not reproduced) |
| L6 | low | `schedule-board.ts` lines 48 and 232 | The board silently keeps the first 2,000 visits and checks conflicts for the first 200 people only. | A large week loses visits or clash marks from the board with no notice. | Say so on the board when a limit is reached, or page the rows. | confirmed |
| L7 | low | `packages/domain/tests/security/agent-refusals.test.ts` (J5 hunk) | `const J5_PERSON` was put between `PEOPLE_ONLY_INPUTS` and its doc comment, so that comment now documents `J5_PERSON`. | None at run time. | Move the constant above the comment. | confirmed |

**Checked and sound:**
- **Data isolation:** the four tables are in `ENTITY_TABLES` with fixture rows and matrix rules (`SCHEDULE_READ`; time away for schedulers). Every select policy names `app_reader`, and every policy reads the settings in a subselect and fails closed. `crew_members` is scoped through `crews`. Composite foreign keys hold a visit to its project's company and a crew to its company. Column-level update grants are used, with no delete on visits or crews. The reader grants for both definers are in `grants.test.ts`.
- **Definers and guards:** all six set `search_path = ''` and revoke execute from `public` and `readonly_reporter`. `schedule_busy()` and `schedule_site_points()` check their permission in the body, bound the window (15 days, 200 people) and are listed in DATABASE §4.1. The slice redefines no shared function. Against `origin/main` (`2cd02a14`, H2 merged): H2's 0259 to 0262 redefine none of J5's functions, and J5 redefines none of theirs (`platform_only_permissions`, `stock_move` and the rest are untouched). The migrations must move after main's 0262. A trial merge conflicts only at the registration points (`en.json`, `client-namespaces.ts`, the generated docs, the journal and snapshots, the machine registry and its test, `copy-lint.config.json`).
- **An agent only proposes visits, on every path:** `peopleOnly` on confirm, move, cancel and done; the seven inputs are in the people-only sweep; the guard refuses any update from an agent (tested, 42501); a confirmation must name the person confirming; the engineer's update path allows recording the visit done and nothing else; an agent's proposal over a conflict is refused whatever its reason (tested).
- **Conflicts:** named only by `findScheduleConflicts()`, through `assessVisit()`, for the commands, the board, the drop check and the form. Propose, confirm and move hold each person with a transaction advisory lock in sorted order before reading `schedule_busy()` (read committed, so the read after the lock sees committed rows). The override reason is kept on the visit and audited with the conflicts in propose, confirm and move.
- **The pure functions:** haversine × 1.4 ÷ 30 km/h plus a 15-minute buffer, rounding guarded. Back-to-back visits, midnight IST, no previous visit and equal scores are covered. Ties in the finder fall through `NaN || …` correctly for two unknown trips.
- **Web layer:** every read goes through `executeQuery()` with a name and every write through `executeCommand()`, in a request narrowed to the input's company. The page calls `screenAccess(navRequires('projects-schedule'))`. Client code imports only types from `@shakti/contracts`. The tile address is read at request time, not at import. The keys come from `useCommand`. The grid, the drag layer and the map are `next/dynamic` with `ssr: false`. The tile origin is https only in `connect-src`, and `worker-src` stays `'self'`. There is no key or vendor address anywhere in the diff, and `.env.example` names the variable only.
- **Performance:** the `EXPLAIN (ANALYZE)` evidence covers the week, the day, the queue and `schedule_busy()` at 30 × 7 × 6 under the policies. The indexes match the plans.
- **Copy:** `pnpm copy-lint` is clean, and the strings are plain.

**Runs on this slot's database (54331, migrated and seeded first), each through `heavy.sh`:**
- `@shakti/db` security, `schedule`, `role-entity-matrix`, `grants` and `enum-sync`: 4 files, 346 passed.
- `@shakti/domain` security, `commands/schedule`, `agent-refusals` and `reader-parity`: 3 files, 91 passed.
- `@shakti/domain` units, `projects/schedule`, `machines` and `workshop-defaults`: 3 files, 1,331 passed.
- `web` units, `screens/schedule`, `components/schedule`, `csp` and `contract-values`: 4 files, 26 passed.
- `@shakti/db` units (the generated documents are current): 12 files, 163 passed.
- The Orchestrator reproduction for M1: a test user was added and then removed, and the agent's writes were rolled back.

**Not checked:**
- The journeys (`schedule.spec.ts`, both tests) were not run, since a seat cannot sign in. No Linux baselines exist yet, so the layout check (item 7) of `schedule-visit-clash`, `schedule-board-day` and `schedule-time-away` waits for the prep.
- The map was not run in a browser with real tiles. Whether MapLibre's raster images need `blob:` in `img-src` on a browser without `createImageBitmap` is unverified.
- `pnpm build`, `js-budget`, the whole-repository lint and the full `test:security` were not re-run; the builder's figures stand.
- 30 engineers × 7 days was not rendered in a browser.

## Integration

**The lead's triage (28-11-2026 16:25 UTC): fix all thirteen in one round.** No finding is high, so there is no re-check; the lead reads the fix diff.
- **M1:** both, the six write policies with `and (select app.request_is_person())` and the guards (with a `before delete` on `unavailability` and `crew_members`), plus the Orchestrator case in `tests/security/schedule.test.ts`.
- **M2:** another company's time away carries no kind ("away"), from `app.schedule_busy()` through the DTOs, the audit row and the clash text. SECURITY §3.2 and DATABASE say the same, and name the company that is returned.
- **M3:** `projects.crew.save` locks the joining members with `lockPeople()`, runs `assessVisit()` over the crew's visits that are not cancelled and not yet over, and refuses with `schedule_conflict` unless a person gives `overrideReason`, auditing the conflicts. Test the double booking it names and the save with a reason.
- **M4:** confirm and move refuse a project that is not active (`slot_project_not_active`) and a closed step (`slot_step_closed`), as propose does. Add the follow-up "J1's cancel and hold cancel a project's open visits" to the Report's notes for STATUS.
- **M5:** `announcements` from `en.json` (`schedule.board.announce.*`), naming the visit by its project number and the cell by its person and time; never an id.
- **M6:** the seeded generator against a pairwise oracle for `findScheduleConflicts()` (and `suggestSlots()` never offering a conflicting time), and a component test of the keyboard path: open a visit, Move, change the time, save; and the clash named with a reason asked.
- **L1:** `useMemo` for the map's points. **L2:** show crew visits in their members' rows, read only (not draggable from there), and keep the comment true. **L3:** a test of the page's gating, and the journey asserting no "Show map" with the flag off. **L4:** SECURITY's sentence that the key is visible in the browser, so the vendor's key must be limited to the environment's origin. **L5:** `lockPeople()` before recording time away. **L6:** say on the board when a limit is reached. **L7:** move the constant above the comment.

**The lead read the fix round's diff and accepts it (28-11-2026 18:35 UTC).**

### Integration prep, 28-11-2026, cloud VM (worktree `/home/user/shakti-wt/j5-scheduling`, Postgres 54331, app 3031): blocked at the journeys
- **`main` taken in** at `055332d8` (H2 reservations #308 and FN1 proformas #309; HR1 is not on `main`, so its `hr.leave.approved` hook stays the named follow-up) by a merge commit, `3b77db9f`.
  - `merge-union.py` on `contract-values.ts` and its test, `role-entity-matrix.test.ts`, the state-machine registry and its test and the machines readme; `merge-json.py` on `en.json` (no key both sides changed); `merge-copylint.py`; `client-namespaces.ts` by hand (`/projects` keeps `schedule`, `/quotes` keeps H2's `holds`). Each hunk read.
  - `js-budget.json` by hand: both sides raised `/admin/integrations` (243) and `/catalogue` (247) by 1 kB for one menu entry each; the reason keeps FN1's sentence and adds J5's measure, the limits unchanged.
  - The migrations move to **0269** (`0269_j5_schedule`), **0270** (`0270_j5_schedule_rls`) and **0271** (`0271_j5_review_fixes`) after `main`'s 0268, with journal times after `main`'s last (`renumber-migrations.mjs` after `pnpm install`); `pnpm db:generate`: "No schema changes, nothing to migrate"; `pnpm db:docs` and `machines:docs` rewritten. DATABASE's J5 rows now cite 0269, 0270 and 0271.
  - `.env` took the four keys `.env.example` gained (`MOBILE_JWT_PRIVATE_KEY`, `MOBILE_JWT_PUBLIC_KEY`, `FIELD_MIN_APP_VERSION`, `FIELD_LATEST_APP_VERSION`), empty as there.
- **Redefinitions checked against `main`'s latest:**
  - J5 redefines no shared definer: its six functions (`app.crews_guard()`, `app.crew_members_guard()`, `app.unavailability_guard()`, `app.schedule_slots_guard()`, `app.schedule_busy()`, `app.schedule_site_points()`) exist nowhere on `main`; it does not touch `app.platform_only_permissions()` (H2 and FN1 redefine it; J5 adds no platform-only key).
  - The functions it calls (`app.entity_ids()`, `app.has_perm()`, `app.project_is_mine()`, `app.request_is_person()`, `app.set_updated_at()`, `app.user_id()`) are unchanged by H2 and FN1.
  - Its check constraints are all on its own four tables; its foreign keys point at `entities`, `principals`, `crews`, `project_milestones` and `projects (id, entity_id)`, none of which H2 or FN1 altered.
  - Shared lists: no key used twice in `en.json`, `copy-lint.config.json` or `js-budget.json` (parsed for duplicate keys), no new duplicate in the permissions, the event catalogue, the role grants or the command registry, no journey user or menu entry twice. The matrix fixture's J5 rows use offsets `0xa0` to `0xa3`, which FN1 also uses, but in other tables (ids are per table, as `0x90` already is for four tables); the security suite passed with both.
- **Typecheck right after the merge:** 12 of 12 tasks.
- **`integrate.sh` in four parts** (fresh Postgres on 54340):
  - install, lint, format, copy lint, generated, typecheck: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0.
  - unit: `=== INTEGRATION PARTIAL (unit)`; tokens 146, copy-lint 17, ui 107, voice 49, voice-agent 23, contracts 347, db 166, tally-connector 68 (1 skipped), field 31, domain 3,040, web 1,316 (1 skipped).
  - security and db verify: `=== INTEGRATION PARTIAL (security dbverify)`; db 2,102, domain 1,687, web 506, all passed; "db: every migration is applied as it is on disk".
  - audit, build, js-budget, gitleaks: `=== INTEGRATION FAILED`, only `jsbudget` rc=1 (audit, build with `.env` aside and gitleaks rc=0). `/price-master` measures **248.4 kB** against its 248: the shared staff menu with FN1's Payment terms and J5's Visit schedule entries together (FN1 measured 247.6 kB with its own entry). `js-budget.json` is a checks file and is left for the lead. The other menu pages pass: `/catalogue` 246.9 of 247, `/admin/integrations` 242.9 of 243, `/calling` 207.9 of 208; `/projects/schedule` 230.0 of 241.
- **Journeys, desktop-light** (fresh slot database, `e2e:snap -- --project=desktop-light --update-snapshots=changed`): 252 passed, **1 failed**, twice (with its retry): `schedule.spec.ts:29` "books a visit from the queue over a named clash, confirms it, and records time away", at line 58:
  ```
  Locator: getByRole('dialog', { name: 'Book a visit' }).getByText('Ravi Meena already has a visit for JRN/PRJ/2098-99/0051 at this time.')
  Expected: visible
  Error: element(s) not found
  ```
  The dialog shows "Ravi Meena already has a visit at this time." The clash list takes the other visit's project number only from the board's slots (`projectNos` in `schedule-screen.tsx`, from `board.slots`), and the page reads the board only on the Board tab, so a visit booked from the queue (`tab=queue`) never names the project. The conflict DTO carries `slotId` but no project number. The merge changed no schedule file (screen, page, journey, seed or queries); the journey was never run before this prep (the seat had no sign-in), so this is the slice's own failure. The second journey (time away) passed.
  - The run changed nine desktop-light baselines, all expected: seven pictures that show the menu (`design`, `admin-agents`, `imports-identity-left-out`, `imports-job`, `integration-health`, `settings-pipelines`, `project-page`) where the same 34 rows of the menu column turn from white to the mask (the Visit schedule entry), and the two home pages (`home-executive`, `home-general-manager`) with the new Visit schedule card. The schedule's own three pictures were never reached. They are not committed: unverified, and to be made again once the journey is fixed.
- **Not run:** the verifying desktop-light run, desktop-dark and phone, since the schedule journey stops before its pictures in every project.
- **For the lead:** a fix round for the queue's clash text (the check names the other visit's project, or the queue tab reads the project numbers it names), then the prep's journeys and baselines; and the `/price-master` budget with both menu entries (248.4 kB).

**The lead's triage of the blocked prep (28-11-2026 22:00 UTC): a short second fix round, then the prep again.** The prep's merge, renumbering (0269 to 0271), redefinitions and the parts stand; only these, in the slice's own files:
1. **The clash names the other visit's project wherever the check runs:** the conflict carries the other visit's project number from the server, for a visit of the request's companies only; another company's visit still answers by its time alone ("already has a visit at this time"), as M2 settled. The queue tab, the board and the form then show the same sentence, with no dependence on which tab read the board. Add a domain test (same company names it, another company does not) and a component test of the queue's clash text.
2. **`/price-master` budget:** 249 kB, "Raised by 1 kB on 28-11-2026 for the shell's Visit schedule entry (J5) beside FN1's: measured 248.4 kB." (`js-budget.json` is a checks file; the owner's `checks-ok` is due anyway.)
Do not take `main` in; the prep after this round does, and runs the journeys on all three projects.

### Integration prep after fixes 2, 29-11-2026, cloud VM (worktree `/home/user/shakti-wt/j5-scheduling`, Postgres 54331, app 3031)
- **`main` taken in again** at `680b67c1e` (HR1 people #310, with the catalogue's Last changed as a `<time>` element and its pictures) by a merge commit, `cdb621fb2`, from the second fix round's `32419ef43`.
  - `merge-union.py` on `contract-values.ts`, `role-entity-matrix.test.ts`, the state-machine registry and the machines readme; `merge-json.py` on `en.json` (no key both sides changed); `merge-copylint.py`. Each hunk read.
  - `js-budget.json` by hand: `main`'s limits and reasons (HR1's), each with J5's measured size added as a sentence; `/catalogue` takes `main`'s 248, `/price-master` stays at the 249 both sides set.
  - The migrations move to **0272** (`0272_j5_schedule`), **0273** (`0273_j5_schedule_rls`) and **0274** (`0274_j5_review_fixes`) after HR1's 0271, with journal times after `main`'s last; `pnpm db:generate`: "No schema changes, nothing to migrate"; `db:docs` and `machines:docs` rewritten. DATABASE's J5 rows cite 0272, 0273 and 0274; HR1's rows keep 0269 to 0271.
  - `.env` had lost the four keys `.env.example` has beyond it (`MOBILE_JWT_PRIVATE_KEY`, `MOBILE_JWT_PUBLIC_KEY`, `FIELD_MIN_APP_VERSION`, `FIELD_LATEST_APP_VERSION`); added again, empty.
- **Redefinitions checked against `main`'s latest, HR1's migrations included:**
  - J5 still redefines no shared definer: its six functions (`app.crews_guard()`, `app.crew_members_guard()`, `app.unavailability_guard()`, `app.schedule_slots_guard()`, `app.schedule_busy()`, `app.schedule_site_points()`) exist nowhere on `main`, and it does not touch `app.platform_only_permissions()`.
  - HR1 defines only its own functions (`app.leave_requests_guard()`, `app.hr_manages()`, `app.hr_own_manager_name()`) and uses `app.set_updated_at()` without redefining it; none of the functions J5 calls (`app.entity_ids()`, `app.has_perm()`, `app.project_is_mine()`, `app.request_is_person()`, `app.set_updated_at()`, `app.user_id()`) changed.
  - J5's check constraints are on its own four tables; HR1 alters none of the tables J5's foreign keys name (`entities`, `principals`, `projects`, `project_milestones`, `crews`) and touches neither `unavailability` nor `schedule_slots`.
  - Shared lists: no key twice in `en.json`, `copy-lint.config.json` or `js-budget.json`; no new duplicate in the permissions, the event catalogue, the role grants, the command registry, the menu, the client namespaces or the state-machine registry; no journey user twice. HR1's matrix rows use offsets `0xb0` to `0xb4` and group ids `0x07xx`, apart from J5's `0xa0` to `0xa3`.
- **HR1 is on `main`:** its `hr.leave.approved` hook into `unavailability` (an approved leave writing time away) is a follow-up, not built here.
- **Typecheck right after the merge:** 12 of 12 tasks.
- **`integrate.sh` in four parts** (fresh Postgres on 54340):
  - `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0.
  - `=== INTEGRATION PARTIAL (unit)`: tokens 146, copy-lint 17, ui 107, voice 49, voice-agent 23, contracts 347, db 167, tally-connector 68 (1 skipped), field 31, domain 3,075, web 1,318 (1 skipped).
  - `=== INTEGRATION PARTIAL (security dbverify)`: db 2,135, domain 1,722, web 506, all passed; "db: every migration is applied as it is on disk".
  - `=== INTEGRATION FAILED` for audit, build, js-budget and gitleaks: only `jsbudget` rc=1 (audit, the build with `.env` aside and gitleaks rc=0). Three pages are over by the shared staff menu alone, now with HR1's five entries, FN1's and J5's together: `/price-master` 249.2 kB of 249 (HR1 alone 248.6, J5 alone 248.4), `/admin/integrations` 243.5 of 243 (HR1 243.0), `/calling` 208.4 of 208 (HR1 207.9). `/catalogue` 247.7 of 248, `/projects/schedule` 230.8 of 241. `js-budget.json` is a checks file and is left for the lead.
- **Journeys and Linux baselines,** each project on a fresh slot database, updating (`--update-snapshots=changed`) and then verifying on another fresh database:

  | Project | Update run | Verify run |
  |---|---|---|
  | desktop-light | 258 passed | 258 passed, nothing changed |
  | desktop-dark | 244 passed, 14 skipped | 244 passed, 14 skipped, nothing changed |
  | phone | 244 passed, 14 skipped | 244 passed, 14 skipped, nothing changed |

  - **New, per project (9):** `schedule-visit-clash`, `schedule-board-day` and `schedule-time-away`, J5's own: the clash now names JRN/PRJ/2098-99/0051 (0052 dark, 0053 phone), the day's board with the booked and the proposed visit, the time-away form. Every date shown is the journey's own day in 2098; no picture shows today's date or a passing notice.
  - **Changed, desktop-light and desktop-dark (9 each):** `design`, `admin-agents`, `imports-identity-left-out`, `imports-job`, `integration-health`, `settings-pipelines` and `project-page`, where the same 34 rows of the menu column turn from white to the mask (7,582 pixels in each, the Visit schedule entry), and `home-executive` and `home-general-manager` with the Visit schedule card after Projects.
  - **Changed, phone (2):** `home-executive` and `home-general-manager`, 110 pixels longer for the same card.
  - Committed per project as "test(e2e): j5-scheduling's Linux baselines" (`9d2a272f3`, `b95d16340`, `74186689e`).
- **Seen in the pictures, for the lead (each is stable from run to run):**
  - In `schedule-visit-clash` the masks of the page behind the dialog (the queue's masked cells) are drawn over the dialog: at its right edge on desktop, and over parts of the clash heading, the reason box, the error line and the Cancel label on phone.
  - The same picture keeps the error "Give a reason to book over the clash, or change the visit." under a filled reason, since it is taken before the second Book anyway.
  - On the desktop day board a visit's text (the project number, the village) runs past its one-hour card.
- **Checks files changed by the slice:** `apps/web/js-budget.json` (the second fix round's `/price-master` limit on the lead's word, and this merge's reasons), so the pull request waits for the owner's `checks-ok`.

### Integration prep after U2, 29-11-2026, cloud VM (worktree `/home/user/shakti-wt/j5-scheduling`, Postgres 54331, app 3031)
- **`main` taken in** at `ea57a87fb` (U2 purchase orders #311, migrations 0272 to 0280) by a merge commit, `f2af5c80a`, from `c819777fe`. `main` moved during the journeys to `7986a1335` (#313, the documents of 29-11: `docs/` and CHANGELOG only, no J5 file); it is not taken in.
  - `merge-union.py` on `role-entity-matrix.test.ts`, the state-machine registry and the machines readme; `merge-json.py` on `en.json` (no key both sides changed); `merge-copylint.py`. The union dropped the closing `};` of J5's `SCHEDULE_READ` before U2's `ORDER_READ` in `role-entity-matrix.test.ts`; put back by hand. No doubled line in any merged file, and no conflict marker left.
  - `js-budget.json`: `main`'s entries and reasons kept whole, with J5's `/projects/schedule` added; the J5 sentences of the earlier preps are dropped with them.
  - The migrations move to **0281** (`0281_j5_schedule`), **0282** (`0282_j5_schedule_rls`) and **0283** (`0283_j5_review_fixes`) after U2's 0280, with journal times after `main`'s last; `pnpm db:generate`: "No schema changes, nothing to migrate"; `db:docs` and `machines:docs` rewritten. DATABASE's J5 rows cite 0281, 0282 and 0283; U2's keep 0272 onwards.
  - `.env` had lost the four keys `.env.example` has beyond it (`MOBILE_JWT_PRIVATE_KEY`, `MOBILE_JWT_PUBLIC_KEY`, `FIELD_MIN_APP_VERSION`, `FIELD_LATEST_APP_VERSION`); added again, empty.
- **Redefinitions checked against `main`'s latest:**
  - J5 redefines no shared definer and no shared check: not `app.platform_only_permissions()` (U2's 24 keys stand as 0273 wrote them), not the notification type checks, not `app.file_purpose_grant()` or `files_purpose_check` (FN1's `proforma_pdf` and U2's purchase order PDF stand). Its six functions exist nowhere on `main`.
  - U2 changes none of the functions J5 calls (it uses `app.set_updated_at()` in triggers only) and alters none of the tables J5's foreign keys name.
  - Shared lists: no key twice in `en.json`, `copy-lint.config.json` or `js-budget.json`; no new duplicate in the permissions, the event catalogue, the role grants, the command registry, the menu, the client namespaces, the workshop defaults or the testing lists; no journey user twice.
  - The matrix fixture: J5's rows (`0xa0` to `0xa3`) are in its own four tables; U2's `0x90` to `0x94` and `0xa0` (its purchase order PDF in `files`), HR1's `0xb0` to `0xbb` and `id(0x0701)` to `id(0x0703)` are in theirs, and J5's visit still names J1's project and step (`0x90`, `0x92`).
- **HR1 is on `main`:** its `hr.leave.approved` hook into `unavailability` stays a named follow-up.
- **Typecheck right after the merge:** 12 of 12 tasks.
- **`integrate.sh` in four parts** (fresh Postgres on 54340):
  - `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0.
  - `=== INTEGRATION PARTIAL (unit)`: tokens 146, copy-lint 17, ui 107, voice 49, voice-agent 23, contracts 347, db 170, tally-connector 68 (1 skipped), field 31, domain 3,195, web 1,336 (1 skipped).
  - `=== INTEGRATION PARTIAL (security dbverify)`: db 2,178, domain 1,761, web 515, all passed; "db: every migration is applied as it is on disk".
  - audit, build, js-budget, gitleaks: the first run ended `=== INTEGRATION FAILED` on `jsbudget` alone, four pages over by the shared menu with J5's Visit schedule entry beside HR1's and FN1's: `/price-master` 249.6 kB of 249, `/catalogue` 248.1 of 248, `/inventory/hubs` 246.2 of 246, `/admin/activity` 240.3 of 240. Each is raised by 1 kB in the file's pattern ("Raised by 1 kB on 29-11-2026 for the shell's Visit schedule menu entry (J5) beside HR1's and FN1's: measured … kB"), `e69dbc4bd`; the run again: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. `/projects/schedule` 231.1 of 241.
- **Journeys and Linux baselines,** each project on a fresh slot database, updating (`--update-snapshots=changed`) and then verifying on another fresh database:

  | Project | Update run | Verify run |
  |---|---|---|
  | desktop-light | 263 passed, nothing changed | 263 passed |
  | desktop-dark | 249 passed, 14 skipped, nothing changed | 249 passed, 14 skipped |
  | phone | 249 passed, 14 skipped, nothing changed | 249 passed, 14 skipped |

  - No picture changed: J5's own and its menu and home pictures were made in the last prep, and U2 adds no menu entry. U2's new and remade pictures that show the staff menu (the purchase orders list and sheet, the stock card, procurement, roles) show it masked down to the window's bottom edge, so the Visit schedule entry does not move what they show. No commit of pictures this time.
- **Checks files changed by the slice:** `apps/web/js-budget.json` (`/projects/schedule` and the four raises above), so the pull request waits for the owner's `checks-ok`.

### Integration after F2 and TC2, 29-11-2026, lead (cloud VM, worktree `/home/user/shakti-wt/j5-scheduling`)
- **`main` taken in** at `4a0309a3` (F2 #312, migrations 0281 and 0282; TC2 #314, 0283 and 0284) by a merge commit, `60031ea2`.
  - `merge-union.py`, `merge-json.py` and `merge-copylint.py` as before; the union dropped the closing `};` of `SCHEDULE_READ` before TC2's block in `role-entity-matrix.test.ts` again; put back by hand. No doubled line and no conflict marker left.
  - The migrations move to **0285** (`0285_j5_schedule`), **0286** (`0286_j5_schedule_rls`) and **0287** (`0287_j5_review_fixes`), with journal times after `main`'s last; `pnpm db:generate`: "No schema changes, nothing to migrate"; `db:docs` rewritten; DATABASE's J5 rows cite 0285 to 0287.
- **Redefinitions checked against `main`'s latest:** J5 redefines none of F2's or TC2's functions or checks (`app.platform_only_permissions()` stands as `main` wrote it), and neither F2 nor TC2 changes a function or table J5 uses.
- **`integrate.sh` in four parts:**
  - `install lint format copylint generated typecheck`: PARTIAL, every step rc=0.
  - `unit`: tokens 146, copy-lint 17, ui 107, voice 49, voice-agent 23, contracts 347, db 171, tally-connector 68 (1 skipped), domain 3,227, web 1,337 (1 skipped).
  - `security dbverify`: db 2,315, domain 1,784, web 550, all passed; "db: every migration is applied as it is on disk".
  - `audit build jsbudget gitleaks`: failed on `jsbudget` alone, `/price-master` 250.8 kB of 250 with J5's Visit schedule entry beside TC2's Tally entries; raised to 251 in the file's pattern, `d3eefe1a`; js-budget then passes (85 pages; `/projects/schedule` 231.7 of 241).
- **Journeys and Linux baselines,** each project on a fresh database, updating then verifying:

  | Project | Update run | Verify run |
  |---|---|---|
  | desktop-light | 266 passed, 1 flaky (`tally.spec.ts:15`, passed on retry), 1 failed | 267 passed, 1 failed |
  | desktop-dark | 252 passed, 15 skipped, 1 failed | 252 passed, 15 skipped, 1 failed |
  | phone | 252 passed, 15 skipped, 1 failed | 252 passed, 15 skipped, 1 failed |

  - The one failure in every run is `leads.spec.ts:66` (WEB-1): a tele-caller's `/leads` sends 45.2 kB of HTML against its document budget of 45 kB. J5's error sentences (1.9 kB raw in `errors`, which every staff page carries) push it over; the tele-caller's menu gains nothing (the entry needs `projects.schedule.write`). The document budget is raised to 46 kB with that reason.
  - Eleven pictures change: `home-executive` in all three projects (J5's Visit schedule tile among TC2's), and `admin.spec.ts/design`, `agents.spec.ts/admin-agents`, `integrations.spec.ts/integration-health` and `pipelines.spec.ts/settings-pipelines` on desktop-light and desktop-dark (the menu mask, one entry taller). Each was looked at.
- **Checks files changed by the slice:** `apps/web/js-budget.json` (`/projects/schedule`, the page raises and the `/leads` document budget), so the pull request waits for the owner's `checks-ok`.
