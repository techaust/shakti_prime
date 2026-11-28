# J5 Scheduling board (Phase 4, wave 2)

| | |
|---|---|
| Branch | `feat/j5-scheduling` on GitHub, from `main` after J1 merged |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): schedules, conflicts and a drag-and-drop board |
| Usage | briefed 28-11-2026; built 28-11-2026 on Opus 5.5 at high effort (the seat's own account), early check and done |
| State | done |
| Next step | the review; the prep runs the journey and makes the Linux baselines |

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

## Review

## Integration
