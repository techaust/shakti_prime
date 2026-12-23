# Projects: visits for every project, and safe endings

| | |
|---|---|
| Branch | `fix/fu-projects-truth` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the visit schedule and a project's end |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | built, reviewed (seat 7), its seven findings fixed, and prepped on `main` `abe37e9fa`, seat 11, Opus 5.6 at high |
| Next step | the lead takes in the `main` of the day (it has a 0415 of its own since this prep) and opens the pull request |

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

### Fixes, 23-12-2026, seat 11 (lane 563)
By Opus 5.6 at high, in the seat's cloud VM. **All seven findings are fixed. One needs the lead's yes: finding 3.** No migration, permission, event or package was added.

| Finding | Now | Seen failing before the fix |
|---|---|---|
| 1 | The visits' collection has the code `ss2`. A phone with visits of the old shape reads everything again | Yes, a new domain test |
| 2 | Both Cancel project questions end "Visits already booked stay until you cancel them on the visit schedule." The page of a completed or cancelled project names the visits still open and says they stay until cancelled | Yes: a component test, and two journeys in light on the old code (the PM Surya Ghar question, the ended project's page) |
| 3 | The phone gets a person's own visits and their crew's, and no others | Yes: a new test through the sync route, which held 3 visits in place of 1 |
| 4 | A visit whose time has passed is no longer called booked. The page says it is not recorded as done, or was never confirmed | Yes: a domain and a component test |
| 5 | The comment is back above `fileWaitingDocument` | A comment, no test |
| 6 | The guard's row in DATABASE lists "0286, 0415" | A document, no test |
| 7 | Mark done says a visit still booked for the step stays booked. On Installation it also says the customer is told on WhatsApp, if that message is set up | The first sentence, yes, by a journey. The Installation sentence, no: that journey stopped earlier on the old code |

**For the lead to confirm, finding 3: a project's manager no longer gets the project's visits on their phone.** Nor does anyone else on the project who is not on the visit. They still see every visit on the website.
- **What F3 says.** [Phase 4 §8.4](../../03-roadmap-appendix/phase4.md#84-f3-field-jobs-in-the-app) says only "the day's visits (`schedule_slots`)", not whose. F3's run file does say, in [its brief, point 2](../phase4/f3-field-jobs.md): "It holds the person's own visits (their engineer, their crew, or a project they are on, under `schedule_slots_read`)", marked "lead to confirm". So this fix takes back a choice F3 made and built.
- **Why this way.** The review gave two ways. Both phone screens treat every visit they hold as the person's own, and offer Mark visit done on it. A "yours" mark on the record would go out of date when a crew changes.
- **One sentence on the phone is now wrong in this case, and I left it.** A job whose only visits are a colleague's reads "No visits booked." (`jobs.noVisits` in `apps/field/messages/en.json`). If you keep the fix, I suggest "You have no visits booked for this job." It is copy, so it waits for your answer. If you want managers to see the visits, the mark is the other way, with both screens changed.
- **Documents:** API's sync section, DATABASE's index line and phase 4's F3 record now say whose visits the phone holds. SECURITY's rule on who may read a visit is unchanged and still true. F3's run file is a dated record, so I did not edit it.

**Files.** Domain: `sync/collections.ts`, `queries/projects/project-visits.ts`. Contracts: `projects/schedule.ts` (`ProjectVisitsDto.passed`). Web: the project page, `components/projects/project-visits.tsx` and `milestones-panel.tsx`, `actions/document-collection.ts`, the catalogue, the help page on projects.

**Untested.**
- The standard project's Cancel question: looked at in light, dark and phone, with no test on its new sentence.
- The Installation sentence of Mark done is asserted in `projects.spec.ts` and passes, but was never seen failing.

**Tests added: 6.** Domain 3 (`schedule.test.ts`), web suite 1 (`field-jobs.test.ts`), web unit 2 (`schedule.test.tsx`). `subsidy.test.ts` and the journeys `project-visits`, `projects` and `subsidy` gained steps. The domain test on an ended project's visits, and the extension in `subsidy.test.ts`, passed on the old code too: the query always returned those visits, and the page hid them.

**The security suite, on a new and empty database, once:** passed on `15e65d367`: db 3,555, domain 2,759, web 752 with 3 skipped. That is 3 more in domain and 1 more in web than before this round. Only documents changed after it.

**Journeys, on a used database.** `project-visits`, `projects`, `subsidy`, `qc-costs` and `field-jobs`: 73 passed in one run in light, dark and phone, sign-ins included, pictures not compared. They ran on a build of `819d6def1`. Since then only a comment in `sync/collections.ts` and documents have changed. They have not run on a fresh database: the prep lane does that with the whole set.

**Other checks,** all passed: `pnpm typecheck` (12 tasks), `pnpm test` (12 tasks; domain 4,252, web 1,755 with 1 skipped, field 152), `pnpm lint`, `pnpm format:check`, `pnpm copy-lint`, `pnpm build` and `js-budget` (137 pages, no limit raised). `check-doc-links.py` still exits 1 because no document links this run file; that list is the lead's.

**`EXPLAIN (ANALYZE)`** of the phone's visits (`sync-explain.ts`): 7 to 18 ms for a Field Engineer, 7 to 16 ms for a Project Manager.

**Looked at in the browser,** in light, dark and phone, with no axe finding: an ended project's page, the standard Cancel question, the Installation question, and a page with a passed visit. For the last I moved three journey visits back 20 days by hand in the old database, which is gone.

**For the prep lane.** `main` now has a 0414 of its own, so this slice's two migrations move. "0415" in the `app.schedule_slots_guard()` row of `docs/05-database.md` must take the guard's new number.

**Follow-up, for both kinds of project:** the end of a project should cancel its open visits, with the event that tells the engineer. Until then they stay booked. The Complete project question does not mention visits; only the two Cancel questions do.

**Also decided.** An ended project's page names the visits still to come, not a passed one nobody recorded.

### Prep not started, 23-12-2026, seat 11 (lane 564): one question for the lead
The lane's note says to stop if the review's fixes left something open. They left one thing, finding 3 (see *Fixes* above). `main` has not been taken in and no prep step has run.

**The question: may the phone hold only a person's own visits and their crew's?** The fix does that. It takes back F3's own choice, "or a project they are on", so a project's manager no longer has the project's visits on their phone.

| Answer | What it needs before prep |
|---|---|
| **Yes, keep it** (the seat's recommendation) | One line of copy in `apps/field/messages/en.json`: `jobs.noVisits`, "No visits booked.", becomes "You have no visits booked for this job.", because the job may have a colleague's visit. `today.noVisits` stays |
| **No, managers see the project's visits** | A fix lane: the record says whether a visit is the person's own, the collection takes that shape, and Today and Mark visit done keep to their own |

With a yes, the prep lane can make the copy change itself, if the answer says so.

**Seen in a trial merge** with `main` at `abe37e9fa`, nothing kept: the only conflicts are the migration journal, the 0414 snapshot and the two generated documents in `docs/data/`. `main` has a 0414 of its own, so this slice's two migrations become 0415 and 0416 today.

### 23-12-2026, the lead's answer to finding 3

**Yes, keep it.** The phone holds a person's own visits and their crew's, and no others: Today is a list of what this person does, and another person's visit on it is wrong work or a refused button. A project's manager sees every visit on the website. The prep makes the copy change: `jobs.noVisits` in `apps/field/messages/en.json` becomes "You have no visits booked for this job.", and corrects any other sentence of the app, its help file or a document that still promises the project's visits on the phone.

## Review

### Review, 23-12-2026, seat 7 (lane 524)
By Opus 5.6 at high, on `3caef3b49` (code as of `3a4ba50d7`). **No critical or high finding: nothing here blocks the merge.** Findings 1, 5 and 6 are one-line fixes and should go in before it.

| # | Severity | Where | What is wrong | What happens | Fix | Evidence |
|---|---|---|---|---|---|---|
| 1 | Medium | `packages/domain/src/sync/collections.ts:472` | The visit record gained `subsidyStage` and may have no step, but the collection keeps its code `ss1`. The rule is in the same file, lines 55 to 56: a new shape takes a new code, so every phone reads the collection again (`projects` became `pr2` for this) | A phone that has already synced keeps its saved visits without the field. Today compares it with `null` (`today-screen.tsx:22`), so each such visit reads `jobs.stageNames.undefined` in place of its step. No phone is in use today, so nobody is hit yet | `code: 'ss2'` | Confirmed by reading the pull, the phone's store and `t()` |
| 2 | Medium | `subsidy-flow.ts` (`moveStage`), `en.json` `subsidy.dialogs.cancelIntro`, project page `:483` | A visit already booked outlives its project. Cancel project does not cancel it, its question does not say so, and the page of a cancelled or completed project no longer shows visits. `requireOpenStep()` states the aim: an engineer is never sent to a project on hold, completed or cancelled | A survey is booked for tomorrow and the manager cancels the project today. The visit stays booked on the board and on the engineer's Today, with no sign the project ended. No `projects.visit.cancelled` is sent, so the engineer is not told, and they drive to a customer who left. Standard projects have had this since J5; PM Surya Ghar projects get it with this slice | Smallest: the question says booked visits stay and must be cancelled on the visit schedule, and the page of an ended project still names its open visits. Better, as a follow-up for both kinds: the end of a project cancels its open visits, with the event | Confirmed on the database: after `cancelSubsidy` the visit is `confirmed`, on the board and in the engineer's pull, and its only event is `projects.visit.booked` |
| 3 | Medium | `sync/collections.ts:498` to `500`, `apps/field/src/jobs/job-records.ts:141` | The review checklist asks that the phone show a visit to the right engineer only. It also goes to everyone on the project, and booking a visit adds its engineer to the project for good. Today lists every visit it holds as the person's own | Engineer A does the survey, B is booked for the installation. A's Today shows B's visit as A's, and Mark visit done on it is refused with `slot_missing`. The new pull test misses this, because its colleague is on no project. The rule is F3's, so standard projects have it too | Today and Mark visit done keep to the person's own visits, their crew's included (the record needs a "yours" mark, since the phone does not know its crews); or the third branch of the source goes. With 1, one new record shape does both | Confirmed on the database, with a second engineer on one PM Surya Ghar project |
| 4 | Medium | `queries/projects/project-visits.ts:123`, `components/projects/project-visits.tsx:29` | A visit whose time has passed and that nobody recorded as done still counts as booked | The page says "a visit is booked for 03-12-2026" on 23-12-2026, and does not say "No visit is booked." A proposed one says "It still needs to be confirmed", which is then refused as in the past | Read the open visits against now, and say a past one in its own sentence (its time has passed and it is not recorded as done) | Confirmed on the database, with a visit 20 days old |
| 5 | Low | `apps/web/src/actions/document-collection.ts:96` | The comment "Files a waiting document as the kind the person chooses." now sits above `loadWaitingDocumentCounts`, and `fileWaitingDocument` has none | A reader is told the wrong thing | Move the line back above `fileWaitingDocument` | Confirmed, read |
| 6 | Low | `docs/05-database.md`, the `app.schedule_slots_guard()` row | The row still gives only 0286 as its migration; a redefined function lists both (as "0286, 0287" and "0289, 0402" do) | The reader opens the old body | Add the guard's migration, with its number after the renumbering | Confirmed, read |
| 7 | Low | `en.json` `projects.milestones.doneIntro` | The question of Mark done names the step and says it cannot be opened again. On Installation it leaves out that the customer is then told on WhatsApp (`handleProjectInstalled`), where that message is on, and on any step that a visit still booked for it stays | A slip confirmed on Installation sends a message that cannot be taken back | One more sentence on that step, or a follow-up | Confirmed, read |

**The points I was asked to spend time on.**
- **From the queue to done, for the right engineer:** sound for booking, moving, confirming, recording and cancelling at each of the four stages. A stage passed and a project ended take no new visit. Open: 2 (after the end) and 3 (a second engineer).
- **The guard:** `main` moved while I read and is at `ae5d8a047`; its last migration is still 0413. `main`'s only version of `app.schedule_slots_guard()` is 0286, and this slice's differs from it only in the lines on the stage. No other function, check or foreign key is redefined. `subsidy_stage` is in no update grant, and changing it as `app_user` was refused.
- **What reads a visit's step:** on the migrated database 14 functions read visits. Only the three for WhatsApp offers read a step, and they start from steps. In the code, the board, the late-step clock, the Orchestrator's facts, the shadow comparison, job costs, the sync and the field app all take a visit with no step. Nothing else breaks.
- **Filing a paper:** Filed as starts empty, a mismatch is refused at that field before anything is saved, and the same refusal still reads well in the other filing form.
- **The questions:** Cancel project names the project and what ends, except 2. Remove time away names the person, the kind and the times. Mark done names the step, except 7.

**Also found sound.** The two checks and the guard refuse a visit with both, neither, a paper stage, or a project of another company. `projectVisits()`, `visitContact()` and the waiting counts read under row security, from tables and a function `app_reader` may use; the number needs both permissions and is refused to an agent. Every read goes through a named `executeQuery()`. The events and their payloads are unchanged. The two plans in the report cover the new reads; I read them and did not run them again.

**Checks I ran.**

| Check | Result |
|---|---|
| `pnpm test:security`, in full, on the new empty database | Passed: db 3,555, domain 2,756, web 751 with 3 skipped |
| Component and screen tests of the schedule and the document queue | 30 passed |
| `pnpm copy-lint` | Passed |
| Probes for 2, 3, 4 and the update grant | Five temporary tests, removed; nothing of them is committed |

**Not checked.**
- **No journey was run and no screen was opened:** this session cannot sign in. I read the changed specs: `project-visits`, `projects`, `schedule`, `visits`, `subsidy`, `document-collection`, `qc-costs` and `orchestrator`. Their assertions can fail and none was weakened. One wait in `project-visits`, up to 30 seconds, is there because a visit cannot start in the past.
- **Layout, axe, and light, dark and phone width:** not seen. The slice changes no baseline picture, so the prep lane's new ones are the first to look at, with the long project number on a phone that the report names.
- Whole-repository lint, typecheck, build and the page budgets: the builder's results, not repeated.

## Integration

### Integration prep, 23-12-2026, seat 11 (lane 564)
By Opus 5.6 at high, in the seat's cloud VM. **Prepped on `main` `abe37e9fa`, with every check and journey passed. `main` has moved since, so the two migrations must be renumbered once more.**

**What the lead does next.** `main` is now at `fc61968fd`, and fu-field-jobs has taken 0415. As the lane says, I did not take it in.
- **A trial merge with `fc61968fd`, nothing kept,** conflicts only in the migration journal, the 0415 snapshot, `docs/data/data-dictionary.md` and `docs/data/erd.md`. The two migrations then become 0416 and 0417.
- "0286, 0416" in the `app.schedule_slots_guard()` row of `docs/05-database.md` then becomes "0286, 0417". It is the one place that cites a number.
- fu-field-jobs also changed three files this slice changed: `today-screen.tsx`, `job-screens.test.tsx` and `fake-office.ts` in `apps/field/src`. They merge without a conflict, and I read the merged `today-screen.tsx`: it keeps both changes. The merged tree was not typechecked or tested.
- The branches of fu-hr-leave and fu-finance-speed also hold migrations numbered 0415 or 0416.

**The change of copy** (`5c1f29e7e`): `jobs.noVisits` reads "You have no visits booked for this job." No test asserted the old words. I searched the app, the help files and the documents: no other sentence promises a project's visits on the phone.

**The merge** (`3ffe70ca4`).
- **Migrations:** 0414 and 0415 became `0415_fu_subsidy_visits` and `0416_fu_subsidy_visits_guard`, with their SQL unchanged. `pnpm db:generate` reports no changes, and `pnpm db:docs` was run.
- **Conflicts:** the four generated files the trial merge named, all written again by the scripts.

**Checked beyond the conflicts.**

| What | Result |
|---|---|
| `app.schedule_slots_guard()` | `main`'s only definition is 0286. This one differs from it only in the lines on the stage |
| Checks on `schedule_slots` | Two new ones. No check of `main` is redefined |
| Foreign keys | None added or changed. `milestone_id` only becomes nullable |
| `visit-propose.ts` | Keeps `main`'s `lockVisitPicks()`, before the first check, and this slice's `subsidyStage: null` |
| Both `en.json` files | No key twice, none changed by both sides, and every change of both sides is there |
| `packages/domain/src/index.ts` | Both sides' exports are there |
| The schedule's contracts, the journeys' users and seed | `main` did not change them |

**`integrate.sh`, in four parts.** Each ended `INTEGRATION PARTIAL`, with every step at `rc=0`. Nothing had to be fixed. Only pictures and this file changed after them.

| Part | Verdict line | Counts |
|---|---|---|
| 1 | `INTEGRATION PARTIAL (install lint format copylint generated typecheck)` | |
| 2 | `INTEGRATION PARTIAL (unit)` | 12 tasks. domain 4,266; web 1,765 with 1 skipped; contracts 378; db 208; field 186; tally-connector 148 with 1 skipped; tokens 146; ui 110; voice-agent 62; voice 51; copy-lint 20 |
| 3 | `INTEGRATION PARTIAL (security dbverify)` | db 3,556; domain 2,763; web 781 with 3 skipped |
| 4 | `INTEGRATION PARTIAL (audit build jsbudget gitleaks)` | 137 pages within budget (project page 242.3 of 243 kB, schedule 229.7 of 231); 28 commits scanned, no leaks |

**Journeys and Linux baselines:** the whole set, one run a project, each on a fresh database, with `--update-snapshots=changed`. No journey failed or was flaky. **The comparing run was not made: it is CI's, on the pull request.**

| Project | Journeys | Pictures changed | New |
|---|---|---|---|
| desktop-light | 419 passed, 2 skipped | 15 | 0 |
| desktop-dark | 398 passed, 23 skipped | 15 | 0 |
| phone | 399 passed, 22 skipped | 15 | 0 |

**The same 15 pictures changed in each project.** I opened each beside its old one. All come from this slice, none from `main` or a menu entry.

| Pictures | Why |
|---|---|
| `project-page`, `project-page-engineer`, `project-handover-before`, `qc-waiting`, `qc-engineer`, `costs-tab`, `field-survey`, `field-signature` | The project's page now says "No visit is booked.", and the rest moves down |
| `subsidy-tab` | The same sentence, "Cancel project" in place of "Cancel subsidy steps", and the line that points to Approvals below |
| `project-hold-dialog`, `subsidy-return-dialog`, `schedule-visit-clash` | The reason's error is gone once a reason is typed. In the last two, the masks of the page behind also moved |
| `schedule-board-day` | The day in words, for example "Monday, 2 June 2098" |
| `visit-assistant-proposal` | The project's link and the customer's number, a fixed one from the seed |
| `visit-book-from-free-times` | Only the masks of the longer queue behind the form |

- **Expected and not changed:** `project-handover`, since a completed project's page shows only visits still open and this one has none; and `team-members`, which may have changed and did not.
- **One small thing in the phone's `qc-waiting`:** the Handover tab is drawn darker, as when the pointer is over it. The page moved down 46 pixels, and the pointer most likely rests there after Submit for sign-off. It is 85 pixels, under the 300 allowed, so the picture passes with it or without it.

**Still open:**
- `check-doc-links.py` exits 1, because no document links this run file. The list in `readme.md` is the lead's.
- The visit queue on a phone with a long project number, already reported for the visual build. No picture shows it.
