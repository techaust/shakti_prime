# Projects: visits for every project, and safe endings

| | |
|---|---|
| Branch | `fix/fu-projects-truth` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the visit schedule and a project's end |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | built and reported (points 1 to 7), seat 11, Opus 5.6 at high |
| Next step | review |

## Brief
A PM Surya Ghar project cannot be given a visit, and several steps cannot be taken back. The points come from the visual audit of 23-12-2026; the codes in brackets are its findings. Read them first: `git show origin/docs/audit-projects:docs/14-reviews/2026-12-ux-audit/projects.md`. **Needs:** nothing unmerged.

**Looks are not this slice's.** The owner approves the design proposal before any of it is built, so change what a screen does, says or offers, with the parts it already uses. Move nothing, restyle nothing, and add no new kind of component. A point that cannot be fixed without a new layout is reported and left to the visual build.

1. **A PM Surya Ghar project can be given a visit** (P1, high). A visit asks for an open step, and these projects have none. Read phase 4's design (J2, J5), the subsidy machine and `schedule-board.ts`, and take the smallest way that lets its survey, installation and inspection visits be booked, shown on the board, seen in the field app and recorded as done. State the way in the early check with what it changes in the schema and the events. If the design settles it otherwise, follow the design and say so.
2. **Book a visit opens with that project chosen** (P2), and the page says whether one is booked, with whom and when (P3).
3. **Filing a paper starts empty** (D1, high): Filed as has no choice made for the person, and a mismatch names the fields, with the catalogue's own sentence. **The queue names the other companies that have papers waiting** (D3), and the choice stays in the address.
4. **An action says what it ends** (A1, high): "Cancel subsidy steps" cancels the project, so its name and its question say so.
5. **Mark done and Remove (time away) ask first** (A5, A6). **The reason's error goes once a reason is typed** (A7).
6. **The day view says its day** (V2, high), in words with the date.
7. **The subsidy tab points the right way** (T4), and a visit's details lead to its project and the customer's number, for those who may see it (V8).

**Tests:** each point gets a test that fails before the fix.

**Early check:** point 1, with its migration and tests.

**Files owned:** `apps/web/src/components/projects` except `steps-screen.tsx` and `checklists-screen.tsx` (fu-settings-safety), `components/schedule`, `components/documents/document-queue.tsx` and `project-documents.tsx`, `app/(bos)/projects`; `packages/domain/src/queries/projects`, `commands/projects` (visits only); migrations and tests.

**Do not touch:** the leave rows of the schedule and `leave-unavailability.ts` (fu-hr-leave; append after it in `contracts/src/projects/schedule.ts`); the subsidy stages themselves; the Orchestrator's prompt, tools and eval set; `documents.requirement.set` (fu-settings-safety).

**Review checklist:** a visit never books a person twice; the field app shows the new visits to the right engineer only; no project of another company; the events of a visit reach the same workers.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-projects-truth <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-projects-truth blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### Early check, 22-12-2026, seat 11 (lanes 467 and 507)
Built by Opus 5.6 at high. No skill is named by the brief and none was loaded. Points 2 to 7 are not started.

**The way taken for point 1.** A PM Surya Ghar project keeps its stages and gets no steps, so a visit now names what it is for in one of two ways: a step (`milestone_id`), or a stage of the subsidy flow (`subsidy_stage`). J4 settled that such a project has stages in place of steps; giving it steps as well would keep its progress in two places and bring in the step clock and "Mark done". The design says nothing on how its visits are booked.
- **Checked first:** the fault was real. The queue read open steps only (`schedule-board.ts`), `projects.slot.propose` asked for one, and these projects are made with none.
- **Stages a visit can be for:** survey, installation, quality check and net meter. The rest are papers and approvals.
- **Which stage is open:** the current one or a later one, as a step's visit may be for any open step. A stage already passed answers `slot_step_closed`; an ended or held project answers `slot_project_not_active`.
- **The queue** also lists each PM Surya Ghar project whose current stage is one of the four and has no visit. It waits since the day it reached the stage.
- **Schema:** `schedule_slots.milestone_id` may be null; new `subsidy_stage`; two checks (exactly one of the two; the four stages). `app.schedule_slots_guard()` is redefined: a stage only on a project with a subsidy flow, and the person on a visit cannot change it. No new table, index, grant or policy. The update grant leaves the stage out, so it never changes.
- **Events:** none added or changed. `projects.visit.booked` and `.cancelled` carry the same payload, and no worker or database function that handles a visit reads its step.
- **Unchanged and shared:** the conflict check, the person's lock, move, confirm, cancel and done, and putting the visit's people on the project.

**Files.**
- Database: `packages/db/src/schema/schedule.ts`, migrations `fu_subsidy_visits` and `fu_subsidy_visits_guard` (after `main`'s last).
- Contracts: `projects/schedule.ts`, `projects/subsidy.ts` (`SUBSIDY_VISIT_STAGES`), `api/sync-records.ts`.
- Domain: `commands/projects/schedule-shared.ts`, `schedule-slots.ts`, `visit-propose.ts`, `queries/projects/schedule-board.ts`, `sync/collections.ts`, `projects/sla.ts`, the slot machine's summary.
- Web: `components/schedule/use-visit-step-name.ts` (new), `queue-panel.tsx`, `schedule-screen.tsx`, `slot-dialog.tsx`, `screens/schedule.ts`, one error sentence, one help line.
- Field app: `jobs/today-screen.tsx` names the stage; four words in its catalogue.
- Documents: DATABASE, API, phase 4's J5 record, the generated data and machine documents.

**Tests added: 11.**

| Where | Tests | What they hold |
|---|---|---|
| `packages/domain/tests/commands/subsidy.test.ts` | 7 | Waits, is booked, shows on the board and leaves the queue; the same event, the engineer's notice and the customer's reminder; no person booked twice without a reason; the four stages wait and the others do not; propose, move, confirm, done and cancel; the refusals; an engineer and another company refused |
| `packages/db/tests/security/schedule.test.ts` | 1 | One purpose per visit, only on a subsidy project of the company |
| `apps/web/tests/field-jobs.test.ts` | 1 | The visit reaches the engineer on it only, by its stage, and is recorded done from the phone |
| `apps/web/src/components/schedule/schedule.test.tsx` | 1 | The queue names the stage |
| `apps/field/src/jobs/job-screens.test.tsx` | 1 | Today names the stage |

`enum-sync.test.ts` and `screens/schedule.test.ts` gained a line each. The new tests use a stage the code before had no field for; I did not run them against the old code.

**Checks.**

| Check | Result |
|---|---|
| `pnpm test:security` in full | Passed on `7b520f2cc`: db 3,555, domain 2,749, web 751 with 3 skipped. Not run again after it: `db0d72bfb` rewraps two comments and makes one field app function private |
| `pnpm test` | Passed on `7b520f2cc`: 12 tasks; domain 4,252, web 1,748 with 1 skipped, field 152. The field app's job tests again on `db0d72bfb`: 26 passed |
| `pnpm typecheck`, `pnpm format:check` | Passed on `db0d72bfb` |
| `eslint --max-warnings 0` | Passed on `7b520f2cc` for `packages/contracts`, `packages/db`, `packages/domain`, `apps/web`, `apps/field`; the three folders changed later again on `db0d72bfb` |
| `pnpm build`, `js-budget` | Passed on `db0d72bfb` |
| `pnpm copy-lint` | Passed on `7b520f2cc`; no words changed after it |
| `pnpm db:docs`, `machines:docs` | Regenerated |
| `check-doc-links.py` | One finding, and it exits 1: this run file is linked from no document. The list in `readme.md` is the lead's |

**`EXPLAIN (ANALYZE)`,** as a Project Manager under row security, `tests/spike/schedule-explain.ts` with 400 PM Surya Ghar projects added (37,840 visits, 1,200 projects):
- **The queue:** 3.2 ms. The new half takes 0.6 ms of it, by `subsidy_applications_entity_state_idx`, then `schedule_slots_project_idx`.
- **The board, whose join to steps became a left join:** a week (1,260 visits) 6.8 ms, a day 0.9 ms.

**Not done.**
- No journey was written or run, and I have not looked at the screens in a browser. The journey for point 1 goes with the screens' lane.
- PM Surya Ghar projects of the journeys' seed now join the queue. `visit-book-from-free-times` and `schedule-visit-clash` may show it behind their dialogs, so their baselines may change.

**Assumptions, for the lead to confirm.**
1. "Inspection" covers both the quality check and the net meter with its joint inspection.
2. A stage leaves the queue once one visit for it is booked or done, as a step does. A second installation visit cannot be started from the queue; point 2 is where that can be opened.
3. The WhatsApp assistant still offers no times for these projects: `app.visit_projects()` and `visit_offers` stay on steps. The Orchestrator proposes nothing for them either.
4. A visit done moves no stage, as it completes no step.

**One line outside the owned files, in the Orchestrator's folder:** `ai/orchestrator/candidates.ts` skips a visit with no step when it lists the steps that have one, because the column can now be null. No prompt, tool or eval set changed, and the file is not one of `EVAL_PATHS`. `projects/sla.ts`, `sync/collections.ts` and the field app are also outside the list, and point 1 needs them.

### Done, 23-12-2026, seat 11 (lane 508)
Built by Opus 5.6 at high, in the seat's cloud VM. Points 2 to 7 and the journeys are built; point 1 stands as in the early check. The brief names no skill and none was loaded.

**What each point does now.**

| Point | Now |
|---|---|
| 2 (P2, P3) | A project's page says each visit proposed or booked, with whom and when, or that none is, with the last one done. Its link opens Book a visit for that project's current step or stage, one already visited too. Closing the form takes the project out of the address |
| 3 (D1, D3) | Filed as starts empty and must be chosen. A paper of the wrong kind is refused at Filed as, with the catalogue's sentence. The queue names the person's other companies with papers waiting, with how many, and the company is in the address |
| 4 (A1) | The button, its question, its notice, the tab's line and the audit label say the project is cancelled |
| 5 (A5, A6, A7) | Mark done and Remove time away ask first. A missing reason's error goes once a reason is typed: hold, cancel, return, and the same field on a visit |
| 6 (V2) | The day view says its day in words, for example "Monday, 2 June 2098" |
| 7 (T4, V8) | The subsidy tab points to "Approvals below". A visit's details link to its project and show the customer's number to a scheduler who may read the customer; a number that must not be called is shown without a link |

**Files.**
- Domain: `queries/projects/project-visits.ts` (new: `projectVisits()`, `visitContact()`), `queries/documents/queue.ts` (`waitingDocumentCounts()`), `commands/documents/queue.ts` and `documents.ts` (the kind checked before the database does).
- Contracts: `projects/schedule.ts` (added at its end), `documents/collection.ts`.
- Web: the project, schedule and documents pages; `components/projects/project-visits.tsx` (new), `milestones-panel.tsx`, `project-actions.tsx`, `subsidy-panel.tsx`; `components/schedule/` (`schedule-screen`, `slot-dialog`, `visit-form`, `away-panel`); `components/documents/` (`document-queue`, `project-documents`); `actions/schedule.ts`, `actions/document-collection.ts`; `screens/schedule.ts`, `screens/projects.ts`; the catalogue; four help pages.
- Documents: phase 4's J5 and J7 records, SECURITY's scheduling board.
- No migration, permission, event or package was added after point 1.
- **Outside the owned list:** `commands/documents/`, `queries/documents/queue.ts`, `contracts/src/documents/collection.ts` and `actions/document-collection.ts`, which point 3 needs, and the journeys `qc-costs.spec.ts` and `orchestrator.spec.ts` (below). `commands/projects` was not touched for points 2 to 7. No file of the Orchestrator's prompt, tools or eval set changed.

**Tests added for points 2 to 7: 16.** Domain 7 (`schedule.test.ts` 4, `document-collection.test.ts` 2, `subsidy.test.ts` 1), web unit 5 (`schedule.test.tsx` 2, `document-queue.test.tsx` 2, `screens/schedule.test.ts` 1), journeys 4 (`project-visits.spec.ts` 3, one from the queue to done; `document-collection.spec.ts` 1). The journeys `projects`, `schedule`, `visits`, `subsidy` and `document-collection` gained steps.

**Seen to fail before the fix** (journeys in light only).

| Point | How it was shown |
|---|---|
| 1 | The old source put back for the run, on the migrated database: all 7 domain tests, the field app's pull test, the queue's component test and the field app's Today test failed |
| 2, 3 (D3), 6, 7 (T4) | The new journeys on a build of point 1's code |
| 2 (the form opens), 4, 5 (A5, A7 on hold and cancel), 7 (project link) | A temporary journey on that build, not committed |
| 3 (D1), 5 (A6), 7 (number) | The same build, in a second run; D1's domain test also failed with its check taken out |

**Not shown failing, and why.**
- Point 1's database test and the line in `enum-sync.test.ts`: they need the schema before the migration, and the database was already migrated.
- The tests of `projectVisits()`, `visitContact()`, `waitingDocumentCounts()`, `dayInWords()`, `bookVisitHref()` and the two components' new parts: those did not exist before. What a person sees of them was shown by the journeys above.
- A7 on the subsidy return: on the old build its journey stopped at an earlier step.
- A7 on a visit's own reason (cancel, book over a clash) has no test. It is the same change in `slot-dialog.tsx` and `visit-form.tsx`.

**The security suite, on a new and empty database, once:** passed on `3a4ba50d7`, the last commit with code: db 3,555, domain 2,756, web 751 with 3 skipped.

**Three failures before it, on the database the journeys had used.** Rows of the journeys' seed were in the way, and I read each row there:

| Test | Row |
|---|---|
| `alert-counts.test.ts`, 1 | An `agent:copilot` settings row of company 3 (`agent_configs_scope_unique`) |
| `attendance-review.test.ts`, 2 | "Salary sheet journeys holiday", 06-10-2026, company 2 (`e2e/setup/salary-sheet.ts`) |

**Journeys: every one this slice touches has passed in light, dark and phone, but not all in one run.** Run on this VM with pictures not compared; the counts include the sign-ins.
- **First run,** the six specs of this slice: 75 passed, 1 failed. `visits.spec.ts` in light found two booking messages: this journey had already run on that database, on the old build.
- **Second run,** the specs that open the same screens, with `projects` and `project-visits` again: 105 passed, 3 failed. Two were `orchestrator.spec.ts`, one the phone fault below.
- **Third run,** `orchestrator` and `project-visits`: 38 passed, 2 failed. One was the phone fault; the other was a second late-step notice, left by the run before.
- **Fourth run,** `project-visits` on the phone: 22 passed, after I put the leftover projects on hold (below).
- **Two journeys changed because of this slice:** `qc-costs.spec.ts` answers the new question of Mark done, and `orchestrator.spec.ts` waits for a visit's details, which now load when opened.

**Finding for the visual build: a long project number breaks the visit queue on a phone.** The queue's table grows with the number, the page grows wider than the screen, and Book a visit then sits partly off it, with Cancel out of reach. Projects the suites left behind have such numbers. To find the cause I put 15 leftover projects on hold by hand in the old database, and the journey passed; that database is gone. This slice did not change the table's layout, and I did not run the old build with those numbers.

**For the prep lane.**
- Journeys and baselines need a fresh database of their own. The suite leaves rows that break the phone journey, and the journeys leave rows that break the suite.
- **Baselines I expect to change:** `project-page`, `project-page-engineer`, `project-hold-dialog`, `subsidy-tab`, `subsidy-return-dialog`, `schedule-board-day`, `visit-assistant-proposal`, and the pictures of a whole project page: `project-handover`, `project-handover-before`, `qc-waiting`, `qc-engineer`, `costs-tab`, `field-survey`, `field-signature`.
- **May change:** `team-members`, since the seed adds three crew leads; `schedule-visit-clash` and `visit-book-from-free-times`, since the queue behind them is longer. None was remade.

**Looked at in the browser,** in light, in dark and at phone width: the project page, Mark done, Book a visit opened from the page, the day view, a visit's details, Remove time away, the subsidy tab, Cancel project, File this document empty and refused, and the queue naming two other companies. The words and errors read as written, and axe found nothing on any of them. On the phone, Book a visit was already 9 pixels wider than the screen over the queue, the same fault as above in small. The Mark done question was split into a part of its own afterwards, with the same words; I did not look at it again.

**Other checks.**

| Check | Result |
|---|---|
| `pnpm typecheck` | Passed, 12 tasks. `web` again after its last change |
| `pnpm test` | Passed, 12 tasks; domain 4,252, web 1,753 with 1 skipped, field 152 |
| `pnpm lint` | Passed. `components/projects` and `apps/web/e2e` were linted again after a later change; the last line, in `orchestrator.spec.ts`, was linted alone and passed |
| `pnpm format:check` | Passed |
| `pnpm build`, `js-budget` | Passed, 137 pages, no limit raised. The project page measured 242.2 of 243 kB and the schedule 229.7 of 231 before the last change to Mark done |
| `pnpm copy-lint` | Passed |
| `check-doc-links.py` | Exits 1 on one finding: this run file is linked from no document. The list in `readme.md` is the lead's |

**`EXPLAIN (ANALYZE)`,** under row security:
- **A project's visits** (`schedule-explain.ts`, the project with the most visits, as a Project Manager): 0.6 ms.
- **Documents waiting per company** (`document-queue-explain.ts`, 2,549 waiting, as an Executive of four companies): 2.1 ms, by `document_intakes_waiting_idx`.

**Left out, as the lead asked to have named: the WhatsApp assistant offers no visit times for PM Surya Ghar projects.** `app.visit_projects()` and `visit_offers` still work on steps, so such a customer is booked by a person only. The Orchestrator proposes no visit for them either.

**Decisions the brief did not settle.**
1. The page's link books the first open step, or the first stage still open that has work at the site. When none is left, or the project is on hold, there is no link.
2. The number shown is the owner contact's main number, else the first contact's, by the rules of Account 360. It needs `crm.account.read` beside the scheduler's permission, and an agent is refused.
3. The kind of paper is still suggested. Only Filed as starts empty, as the brief says.
4. A visit's details, and only they, now load when opened, to stay within the schedule page's budget.
5. The audit list's label for this action changed with it: "Project cancelled, with its subsidy".

## Review

### Review, 23-12-2026, seat 7 (lane 524), in progress
Opus 5.6 at high. The security suite is running on a fresh database; the findings follow.
