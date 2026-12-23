# A visit ends with its project

| | |
|---|---|
| Branch | `fix/fu-visits-end` on GitHub, from `main` once fu-projects-truth is on it |
| Tier | A: a definer the workers call, and two AI agents' visits |
| Usage | drafted by seat 4 (lane 609), confirmed by the lead; both Opus 5.6 at high, 23-12-2026; early check built by seat 16 (lane 635), Opus 5.6 at high, 23-12-2026 |
| State | early check: points 1, 3 and 4 built, point 2 to come |
| Next step | the lead reads the early check, then point 2 and the journeys |

## Brief
**Paths:** `components/`, `screens/` and `workers/` are under `apps/web/src/`; `commands/`, `queries/`, `imports/`, `ai/` are under `packages/domain/src/`; `schema/` is `packages/db/src/schema/`.

Found by fu-projects-truth's second review and by fu-visits-race's reviews. Lines are those of `fix/fu-projects-truth` at `89a8a3144`, except point 3's (`main` `fc61968fd`).

1. **The end of a project cancels its visits still to come.** Today none of the three ways a project ends touches `schedule_slots`: `moveProject()` (`commands/projects/move-project.ts:141`, complete and cancel), `moveStage()` (`subsidy-flow.ts:234`, the PM Surya Ghar flow's end) and `app.cancel_order_project()` (called at `cancel-for-order.ts:63`, when the order is cancelled). The visit stays on the board and on the engineer's Today, nobody is told, and they drive to a customer who left.
   - In the transaction that ends the project, every visit of it that is `proposed` or `confirmed` and starts after now becomes `cancelled`, with a reason in the platform's own code, shown as a plain sentence ("The project was cancelled" or "The project was completed").
   - Each confirmed one sends `projects.visit.cancelled`, so its engineer or crew is told as for a visit cancelled by hand. A proposed one tells nobody.
   - Each visit has its own audit row. A visit whose time has passed stays as it is, so it can still be recorded done (the lead confirms it).
   - **One function for the three ways** (the lead confirms it). `app.schedule_slots_guard()` lets only a person change a visit, and only with `projects.schedule.write`, so the workers' way fails without a definer. The definer checks the company and that the project has ended, changes only these columns, and answers the visits it cancelled. If the guard must be redefined, start from fu-projects-truth's version.
   - A cancelled visit the Orchestrator proposed is not counted as a person's correction (`recordReversal()`, `schedule-slots.ts:297`): nobody turned it down.
   - **A visit booked or confirmed while the project ends** must not be left behind. `requireOpenStep()` reads the project without a lock; hold the project's row on both sides, always in the same order.
   - **A project put on hold keeps its visits** (the lead confirms it), since it goes on later; its question says so.
2. **The questions and the page say it.** The two Cancel project questions end "Visits already booked stay until you cancel them on the visit schedule." (`en.json:10013` and `:12430`), and Complete project says nothing of visits (`:10016`). Say instead that the visits still to come are cancelled and their engineers told, with their number when there are any. The page of an ended project keeps naming visits still to come, for projects ended before this slice.
3. **A refused pick leaves no thank-you.** When a customer picks a visit time and the pick is refused, `useVisitTool()` hands the chat to people but keeps the model's reply (`ai/concierge/run-concierge.ts:245` and `:293`), so a draft that thanks the customer for the time waits for approval, and a person in a hurry sends it.
   - With a refused pick the run records no reply. The chat goes to people, as today.
   - Read the same for an offer with no free time (`:264`) and with words that fail the check (`:268`): a reply that promises times goes too (the lead confirms it).
   - Check a second delivery of the same message: it judges the kept answer again, without the refusal, so a first delivery that stopped before the hand-over may leave the chat with nobody.
   - `run-concierge.ts` is on no eval path. The prompt is, and it does not change.
4. **An agent proposes no visit for a step that has one.** The Orchestrator looks for a live visit only when it makes the suggestion (`ai/orchestrator/candidates.ts:189`). `proposeSlot` (`schedule-slots.ts:73`) checks only that the step is open, so a suggestion approved after the customer picked a time books a second visit.
   - `projects.slot.propose` run by an agent takes `lockVisitPicks()` (`visit-shared.ts:80`) before its first check and refuses when a visit that is not cancelled stands for the step. The person who approves reads a plain sentence.
   - **A person may still book a second visit for a step,** as today: some work takes two days (the lead confirms it).
   - Check as whom an approved suggestion runs, and place the rule so that it holds there.

**Not here:** WhatsApp offers no visit times for PM Surya Ghar projects (`app.visit_projects()` and `visit_offers` work on steps). It is a new function, not a fault; it is left over, with no slice.

**Early check:** points 1, 3 and 4 with their migration and tests, before any sentence or screen. Then `report: fu-visits-end early check`, and stop.

### Tests, each seen to fail on the old code first
- Each way a project ends (cancel and complete of a standard project, cancel and the end of a PM Surya Ghar flow, the order cancelled by the worker): visits proposed, confirmed, done, cancelled, passed and of another project; what each becomes, who is told, once only, also when the event is delivered twice.
- A visit confirmed, moved or proposed at the same moment as the end, in both orders.
- The definer: each role, another company, a project still going on, a person without the right to end it, an agent, no context.
- The Concierge: a pick refused for each reason, no free time, the second delivery. No reply is recorded, and the chat is with people.
- The Orchestrator's suggestion approved after a pick, before one, and at the same moment; a person's second visit still goes through.
- Journeys: a project cancelled with a visit booked for tomorrow; the engineer's notice; the board without the visit. `EXPLAIN (ANALYZE)` of the look-up by project.

### Files owned
`packages/domain/src/commands/projects/` `move-project.ts`, `subsidy-flow.ts`, `cancel-for-order.ts`, `schedule-slots.ts`, `schedule-shared.ts`, `visit-shared.ts`; `ai/concierge/run-concierge.ts`, `ai/orchestrator/candidates.ts`; the schedule's contracts; one migration; the project page's end-of-project questions; their tests and the journeys `projects`, `subsidy`, `schedule`, `visits`; the `schedule_slots` lines of `docs/05-database.md`.

### Do not touch
Any prompt, `agent-defaults.ts`, an eval set or script; `visit-propose.ts`' order of checks (fu-visits-race); the schedule's look (`vs-projects`); `survey.ts` (slice 3); leave and time away (fu-hr-leave, fu-leave-cancel); `apps/field`.

### Review checklist
- No way of ending a project leaves a visit still to come, found by searching for every write of `projects.state`, not from this list.
- Nobody is told twice, and nobody who was not on a confirmed visit is told.
- The definer gives a worker nothing but this: no visit of a project still going on, no other column, no other company.
- No draft promises a customer a time that was not kept.
- The state machine, its document and the guard say the same.


## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: <slug> <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: <slug> blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.
## Report
### 23-12-2026, seat 16 (lane 635): early check
Points 1, 3 and 4 are built with their tests; point 2 (the questions, the page and the journeys) is not started. Built by Opus 5.6 at high, in the cloud, on `fix/fu-files-guides` taken in by a merge commit. Pull requests 451 and 452 were both still open at the last look (12:58 UTC), so `main` itself (`fcae5097c`) is not taken in; the migration is 0422, after their 0421.

#### What is built
**Point 1: the end of a project cancels its visits still to come.**
- `packages/db/migrations/0422_fu_visits_end.sql` (one custom migration, no table change):
  - `app.cancel_visits_of_ended_project(company, project)`: the one definer for every way a project ends. For a person with `projects.write` for the company, or the platform (`projects.draft`) for a project cancelled with its order. It holds the project for update, refuses one still going on, on hold, outside the request or missing, and cancels the visits proposed or confirmed that start after the end and after now. It changes the state, its time, `cancel_reason` (`project_completed` or `project_cancelled`), the confirmation and `updated_by`, and answers each visit as it stood.
  - `app.hold_visit_project(company, project)`: holds the project for share while a visit is saved, for whoever schedules visits, the Orchestrator included. Two schedulers never wait for each other; the end of the project and a visit's save do.
  - `app.schedule_slots_guard()`, redefined from 0418: one branch added, which lets exactly that cancellation through; every other line is unchanged (diffed).
  - `app.visit_offer_choose()`, redefined from 0330: one statement added, which holds the project for share before the last look at it; every other line is unchanged (diffed).
- `packages/domain/src/projects/end-visits.ts` `cancelVisitsToCome()`, called by `projects.project.complete` and `.cancel`, `projects.subsidy.credit` and `.cancel`, and `projects.project.cancel_for_order`: each visit through the `schedule_slot` machine (new event `project_end`), its own audit row, and `projects.visit.cancelled` for a confirmed one only. No reversal is recorded.
- `projects.slot.propose`, `.confirm` and `.move` hold the project before they read its state (`schedule-shared.ts` `holdVisitProject()`, `lockSlotOfHeldProject()`). Order on every path: the project, then the visit, then the people.
- Every write of `projects.state` was searched for: only `writeProject()` (through `moveProject()` and `moveStage()`) and `app.cancel_order_project()`.

**Point 3: a refused pick leaves no thank-you** (`ai/concierge/run-concierge.ts`; no prompt, no agent setting).
- With a refused pick, no free time, or offer words that fail the check, the run records no reply and the chat goes to people.
- A second delivery that finds no reply recorded hands the chat over, whether or not the model's kept answer can still be used, and does not try the pick again.

**Point 4: an agent proposes no visit for a step that has one** (`schedule-slots.ts`, `ai/action-types.ts`, `ProposeSlotInput`).
- An approved suggestion runs as the person who approves it, so the rule could not rest on who runs the command. The approval now names the agent's action (`agentActionId`, by the inbox's existing `actionIdKey`), and `projects.slot.propose` holds a named one, or an agent's own run, to the rule: refused with `slot_step_has_visit` while a visit not cancelled stands for the step.
- `lockVisitPicks()` is taken before the command's first check. A person's own second visit goes through.
- One sentence added to `en.json` (`errors.slot_step_has_visit`), which the approving person reads.

#### Tests, and what they did on the old code
| Point | Tests | On the old code |
|---|---|---|
| 1, each way a project ends, who is told, once | `packages/domain/tests/commands/project-end-visits.test.ts`, 9 of its 35 | Domain code before the change: 8 of the 9 failed. The second delivery first failed on a cast error of my own in the test; corrected, it was run again with the helper switched off and failed for the right reason. "A project kept, or put on hold" is a control: it holds on both |
| 1, a visit proposed, booked, confirmed or moved at the same moment, three kinds of end, both orders | the other 26 | 22 of the 26 failed. The other four hold on both: "booked" with the end first (its confirmation already read the ended project) for each of the three ends, and two schedulers who do not wait for each other |
| 1, the Concierge's pick against the end | `visits.test.ts`, 2 | With 0330's function put back: "the end first" failed (the visit was left behind); with the helper switched off "the pick first" failed too |
| 1, the definers: every staff role, every agent, a voice session, the workers, another company, a project going on or on hold, no context, only the named columns | `packages/db/tests/security/project-end-visits.test.ts`, 8; both definers listed in `phase4-sweep.test.ts` | No old code: the definers are new |
| 1, the machine | `machines.test.ts`: the two new moves and two refusals | No old code |
| 3 | `visits.test.ts`, 14 new: six reasons for a refused pick, no free time, words that fail, a filtered reply beside a refused pick, a fault of the tool, the second delivery three ways, a repeat of a pick that stood | 13 failed. The last, a repeat of a pick that stood, is a control and passed |
| 4 | `visits.test.ts`, 6: approved after a pick (as it is and edited), before one, the two meeting in both orders, under Automatic, a person's second visit | Old `proposeSlot`: 4 failed; "before a pick" and "a person's second visit" are controls and passed |

The races use two transactions really open, ordered by `pg_blocking_pids()` (`packages/domain/tests/held-command.ts`, which replaces the helper `visits.test.ts` had of its own).

**Four existing tests changed,** each because it described what the brief changes (the last three failed in the first full suite run, which is how they were found):
- `orchestrator.test.ts` "under Automatic … files one over a conflict for approval" and `schedule.test.ts` "proposes a free time, never over a conflict …" made their clash on a step that already had a visit, which point 4 now refuses first. Each uses a project of its own and still expects `schedule_conflict`; the second also expects `slot_step_has_visit` for the same step.
- `schedule.test.ts` "a project that ended still names the visits left booked" now sets up a project that ended before this slice, with the same expectations; a new test beside it says a project ended now names none.
- `subsidy.test.ts` "its page books a visit for its stage …": its last line expected the cancelled project to name its two visits, and now expects none.

#### Checks
| Check | Result |
|---|---|
| Full security suite on its own database (54340), `INTEGRATE_STEPS="security dbverify"` | The last run ended `INTEGRATION PARTIAL (security dbverify)`: db 112 files, 3,596 passed; domain 181 files, 2,835 passed; web 71 files, 794 passed and 3 skipped. The first run failed on three older tests (below), which were then changed; a second was stopped by me to change a test |
| Unit tests | domain 4,280 passed on the final tree; contracts 378, db 208, web 1,885 passed and 1 skipped, run before the last edits, which touched only tests under `packages/domain/tests` and `packages/db/tests` and this file |
| `pnpm typecheck` | passed |
| Lint of `packages/contracts`, `packages/domain`, `packages/db` | passed |
| `format:check`, `copy-lint`, the document links | passed |
| `db:docs`, `machines:docs` | run; nothing left to commit |
| `pnpm build`, `pnpm --filter web js-budget` | passed; every page within its budget (137) |
| Journeys | not run: no screen is built yet |

The slot's own database (54331) had recorded the migration while its file was still empty, so I removed that one row of its migration journal and migrated again. The suite above ran on a fresh database.

#### Plans (`packages/domain/tests/spike/schedule-explain.ts`, 38,120 visits, 1,376 projects)
- The end's look-up, on the project with the most visits (90): bitmap scan on `schedule_slots_project_idx`, 92 buffers, 0.32 ms.
- Whether a step has a visit, as a Project Manager under the policies: `schedule_slots_milestone_idx` and `schedule_slots_project_idx`, 5 buffers.

#### Assumptions, for the lead
- **"Still to come" means it starts after the project ended.** A visit that began a minute earlier stays and can be recorded done.
- **The customer is told nothing** when a booked visit is cancelled by the end, as when a person cancels one today.
- **A double fault keeps no filter reason:** when a pick is refused and the filter refused the words too, the run is recorded as nothing to do, so a second delivery can tell. The refused-words count of the Concierge's report is lower by such runs.
- **A reply step that fails hands the chat to people** (a fault of the visit tool, for example). Before, nobody was told. It is a small step beyond the brief.
- **A repeat of a run whose answer held no reply, and asked for nobody, now hands the chat over,** since such a run cannot be told from a refused pick.
- **Under Automatic,** a proposal refused with `slot_step_has_visit` is filed in the inbox like any refused one, where a person can only reject it.
- **Documents outside the owned list:** single lines of `docs/03-roadmap-appendix/phase4.md` (§7.2, §8.2) and `docs/07-security.md`, which this change made untrue. One dead link in this brief is now plain words (the link check failed on it).
- **`ProposeSlotInput` takes `agentActionId` from any caller,** as the reply's `draftedByAgentActionId` does. A person who names one only holds themselves to the stricter rule.

#### Found on the way, not built
- The Concierge's offer asks the slot finder for at most 50 times (`visit-offer.ts`), sorted by the shortest trip and then the start. With more than 50 engineers free at one start and no trip known, all 50 are the same start and the customer is offered a single time. It happened on my aged test database (103 engineers in one company). It is no concern at the group's size, but it can make `visits.test.ts` fail when it is run in part on an old database.
- The brief's review checklist asks that nobody is told twice: a visit cancelled by hand at the moment the project ends is told once (tested).

#### Not done
- Point 2 and the journeys. Until then the Cancel project questions still say that booked visits stay, which is no longer true, so this branch must not merge before that stage. The journeys that read those words or a visit after a project's end may need changing then.
- Skills: none loaded with the Skill tool (the brief names none); `.claude/skills/add-command/SKILL.md` was read as a file.

## Review checklist
- No way of ending a project leaves a visit still to come, found by searching for every write of `projects.state`, not from this list.
- Nobody is told twice, and nobody who was not on a confirmed visit is told.
- The definer gives a worker nothing but this: no visit of a project still going on, no other column, no other company.
- No draft promises a customer a time that was not kept.
- The state machine, its document and the guard say the same.


## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: <slug> <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: <slug> blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.
## Report
### 23-12-2026, seat 16 (lane 635): early check, draft
Points 1, 3 and 4 are built with their tests; point 2 (the questions, the page and the journeys) is not started. Built by Opus 5.6 at high, in the cloud, on `fix/fu-files-guides` taken in by a merge commit. Pull requests 451 and 452 were both still open at 12:40 UTC, so `main` itself (`fcae5097c`) is not taken in; the migration is 0422, after their 0421.

#### What is built
**Point 1: the end of a project cancels its visits still to come.**
- `packages/db/migrations/0422_fu_visits_end.sql` (one custom migration, no table change):
  - `app.cancel_visits_of_ended_project(company, project)`: the one definer for every way a project ends. For a person with `projects.write` for the company, or the platform (`projects.draft`) for a project cancelled with its order. It holds the project for update, refuses one still going on, on hold, outside the request or missing, and cancels the visits proposed or confirmed that start after the end and after now. It changes the state, its time, `cancel_reason` (`project_completed` or `project_cancelled`), the confirmation and `updated_by`, and answers each visit as it stood.
  - `app.hold_visit_project(company, project)`: holds the project for share while a visit is saved, for whoever schedules visits, the Orchestrator included. Two schedulers never wait for each other; the end of the project and a visit's save do.
  - `app.schedule_slots_guard()`, redefined from 0418: one branch added, which lets exactly that cancellation through; every other line is unchanged (diffed).
  - `app.visit_offer_choose()`, redefined from 0330: one statement added, which holds the project for share before the last look at it; every other line is unchanged (diffed).
- `packages/domain/src/projects/end-visits.ts` `cancelVisitsToCome()`, called by `projects.project.complete` and `.cancel`, `projects.subsidy.credit` and `.cancel`, and `projects.project.cancel_for_order`: each visit through the `schedule_slot` machine (new event `project_end`), its own audit row, and `projects.visit.cancelled` for a confirmed one only. No reversal is recorded.
- `projects.slot.propose`, `.confirm` and `.move` hold the project before they read its state (`schedule-shared.ts` `holdVisitProject()`, `lockSlotOfHeldProject()`). Order on every path: the project, then the visit, then the people.
- Every write of `projects.state` was searched for: only `writeProject()` (through `moveProject()` and `moveStage()`) and `app.cancel_order_project()`.

**Point 3: a refused pick leaves no thank-you** (`ai/concierge/run-concierge.ts`; no prompt, no agent setting).
- With a refused pick, no free time, or offer words that fail the check, the run records no reply and the chat goes to people.
- A second delivery that finds no reply recorded hands the chat over, whether or not the model's kept answer can still be used, and does not try the pick again.

**Point 4: an agent proposes no visit for a step that has one** (`schedule-slots.ts`, `ai/action-types.ts`, `ProposeSlotInput`).
- An approved suggestion runs as the person who approves it, so the rule could not rest on who runs the command. The approval now names the agent's action (`agentActionId`, by the inbox's existing `actionIdKey`), and `projects.slot.propose` holds a named one, or an agent's own run, to the rule: refused with `slot_step_has_visit` while a visit not cancelled stands for the step.
- `lockVisitPicks()` is taken before the command's first check. A person's own second visit goes through.
- One sentence added to `en.json` (`errors.slot_step_has_visit`), which the approving person reads.

#### Tests, and what they did on the old code
| Point | Tests | On the old code |
|---|---|---|
| 1, each way a project ends, who is told, once | `packages/domain/tests/commands/project-end-visits.test.ts`, 9 of its 35 | Domain code before the change: 8 of the 9 failed. The second delivery first failed on a cast error of my own in the test; corrected, it was run again with the helper switched off and failed for the right reason. "A project kept, or put on hold" is a control: it holds on both |
| 1, a visit proposed, booked, confirmed or moved at the same moment, three kinds of end, both orders | the other 26 | 22 of the 26 failed. The other four hold on both: "booked" with the end first (its confirmation already read the ended project) for each of the three ends, and two schedulers who do not wait for each other |
| 1, the Concierge's pick against the end | `visits.test.ts`, 2 | With 0330's function put back: "the end first" failed (the visit was left behind); with the helper switched off "the pick first" failed too |
| 1, the definers: every staff role, every agent, a voice session, the workers, another company, a project going on or on hold, no context, only the named columns | `packages/db/tests/security/project-end-visits.test.ts`, 8; both definers listed in `phase4-sweep.test.ts` | No old code: the definers are new |
| 1, the machine | `machines.test.ts`: the two new moves and two refusals | No old code |
| 3 | `visits.test.ts`, 14 new: six reasons for a refused pick, no free time, words that fail, a filtered reply beside a refused pick, a fault of the tool, the second delivery three ways, a repeat of a pick that stood | 13 failed. The last, a repeat of a pick that stood, is a control and passed |
| 4 | `visits.test.ts`, 6: approved after a pick (as it is and edited), before one, the two meeting in both orders, under Automatic, a person's second visit | Old `proposeSlot`: 4 failed; "before a pick" and "a person's second visit" are controls and passed |

The races use two transactions really open, ordered by `pg_blocking_pids()` (`packages/domain/tests/held-command.ts`, which replaces the helper `visits.test.ts` had of its own).

**Four existing tests changed,** each because it described what the brief changes (the last three failed in the first full suite run, which is how they were found):
- `orchestrator.test.ts` "under Automatic … files one over a conflict for approval" and `schedule.test.ts` "proposes a free time, never over a conflict …" made their clash on a step that already had a visit, which point 4 now refuses first. Each uses a project of its own and still expects `schedule_conflict`; the second also expects `slot_step_has_visit` for the same step.
- `schedule.test.ts` "a project that ended still names the visits left booked" now sets up a project that ended before this slice, with the same expectations; a new test beside it says a project ended now names none.
- `subsidy.test.ts` "its page books a visit for its stage …": its last line expected the cancelled project to name its two visits, and now expects none.

#### Checks
| Check | Result |
|---|---|
| Full security suite on its own database (54340), `INTEGRATE_STEPS="security dbverify"` | The last run ended `INTEGRATION PARTIAL (security dbverify)`: db 112 files, 3,596 passed; domain 181 files, 2,835 passed; web 71 files, 794 passed and 3 skipped. The first run failed on three older tests (below), which were then changed; a second was stopped by me to change a test |
| Unit tests, before the last test-only edits | contracts 378, domain 4,280, db 208, web 1,885 passed and 1 skipped |
| `pnpm build` | passed |
| `pnpm --filter web js-budget` | still running at this draft |
| Final `pnpm typecheck` and lint of `packages/contracts` | passed |
| Final lint of `packages/domain` and `packages/db`, `format:check`, `copy-lint`, domain unit tests, `db:docs`, `machines:docs`, the document links | still running at this draft; each passed earlier today, but for one lint error in `packages/db`, since fixed |
| Journeys | not run: no screen is built yet |

#### Plans (`packages/domain/tests/spike/schedule-explain.ts`, 38,120 visits, 1,376 projects)
- The end's look-up, on the project with the most visits (90): bitmap scan on `schedule_slots_project_idx`, 92 buffers, 0.32 ms.
- Whether a step has a visit, as a Project Manager under the policies: `schedule_slots_milestone_idx` and `schedule_slots_project_idx`, 5 buffers.

#### Assumptions, for the lead
- **"Still to come" means it starts after the project ended.** A visit that began a minute earlier stays and can be recorded done.
- **The customer is told nothing** when a booked visit is cancelled by the end, as when a person cancels one today.
- **A double fault keeps no filter reason:** when a pick is refused and the filter refused the words too, the run is recorded as nothing to do, so a second delivery can tell. The refused-words count of the Concierge's report is lower by such runs.
- **A reply step that fails hands the chat to people** (a fault of the visit tool, for example). Before, nobody was told. It is a small step beyond the brief.
- **A repeat of a run whose answer held no reply, and asked for nobody, now hands the chat over,** since such a run cannot be told from a refused pick.
- **Under Automatic,** a proposal refused with `slot_step_has_visit` is filed in the inbox like any refused one, where a person can only reject it.
- **Documents outside the owned list:** single lines of `docs/03-roadmap-appendix/phase4.md` (§7.2, §8.2) and `docs/07-security.md`, which this change made untrue. One dead link in this brief is now plain words (the link check failed on it).
- **`ProposeSlotInput` takes `agentActionId` from any caller,** as the reply's `draftedByAgentActionId` does. A person who names one only holds themselves to the stricter rule.

#### Found on the way, not built
- The Concierge's offer asks the slot finder for at most 50 times (`visit-offer.ts`), sorted by the shortest trip and then the start. With more than 50 engineers free at one start and no trip known, all 50 are the same start and the customer is offered a single time. It happened on my aged test database (103 engineers in one company). It is no concern at the group's size, but it can make `visits.test.ts` fail when it is run in part on an old database.
- The brief's review checklist asks that nobody is told twice: a visit cancelled by hand at the moment the project ends is told once (tested).

#### Not done
- Point 2 and the journeys. Until then the Cancel project questions still say that booked visits stay, which is no longer true, so this branch must not merge before that stage.
- Skills: none loaded with the Skill tool (the brief names none); `.claude/skills/add-command/SKILL.md` was read as a file.

## Review checklist
- No way of ending a project leaves a visit still to come, found by searching for every write of `projects.state`, not from this list.
- Nobody is told twice, and nobody who was not on a confirmed visit is told.
- The definer gives a worker nothing but this: no visit of a project still going on, no other column, no other company.
- No draft promises a customer a time that was not kept.
- The state machine, its document and the guard say the same.


## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: <slug> <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: <slug> blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.
## Report

## Review
