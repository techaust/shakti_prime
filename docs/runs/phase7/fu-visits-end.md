# A visit ends with its project

| | |
|---|---|
| Branch | `fix/fu-visits-end` on GitHub, from `main` once fu-projects-truth is on it |
| Tier | A: a definer the workers call, and two AI agents' visits |
| Usage | drafted by seat 4 (lane 609), confirmed by the lead; both Opus 5.6 at high, 23-12-2026; early check built by seat 16 (lane 635) and the rest by the same seat (lane 661), Opus 5.6 at high, 23-12-2026; reviewed by seats 8 (lane 713) and 10 (lane 703); fixes by seat 16 (lane 728), Opus 5.6 at high, 23-12-2026 |
| State | the fix round is done; the full suite passed at `29c9b0880`, before #474 |
| Next step | integration: the full suite on the code with #474 |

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
Points 1, 3 and 4 are built with their tests; point 2 (the questions, the page and the journeys) is not started. Built by Opus 5.6 at high, in the cloud, on `fix/fu-files-guides` taken in by a merge commit. Pull requests 451 and 452 were both still open at the last look (12:51 UTC), so `main` itself (`fcae5097c`) is not taken in; the migration is 0422, after their 0421.

#### What is built
**Point 1: the end of a project cancels its visits still to come.**
- `packages/db/migrations/0422_fu_visits_end.sql` (one custom migration, no table change):
  - `app.cancel_visits_of_ended_project(company, project)`: the one definer for every way a project ends. For a person with `projects.write` for the company, or the platform (`projects.draft`) for a project cancelled with its order. It holds the project for update, refuses one still going on, on hold, outside the request or missing, and cancels the visits proposed or confirmed that start after the end and after now. It changes the state, its time, `cancel_reason` (`project_completed` or `project_cancelled`), the confirmation and `updated_by`, and answers each visit as it stood.
  - `app.hold_visit_project(company, project)`: holds the project for share while a visit is saved, for whoever schedules visits, the Orchestrator included. Two schedulers never wait for each other; the end of the project and a visit's save do.
  - `app.schedule_slots_guard()`, redefined from 0418: one branch added, which lets exactly that cancellation through; every other line is unchanged (diffed).
  - `app.visit_offer_choose()`, redefined from 0330: one statement added, which holds the project for share before the last look at it; every other line is unchanged (diffed).
- `packages/domain/src/projects/end-visits.ts` `cancelVisitsToCome()`, called by `projects.project.complete` and `.cancel`, `projects.subsidy.credit` and `.cancel`, and `projects.project.cancel_for_order`: each visit through the `schedule_slot` machine (new event `project_end`), its own audit row, and `projects.visit.cancelled` for a confirmed one only. No reversal is recorded.
- `projects.slot.propose`, `.confirm` and `.move` hold the project before they read its state (`schedule-shared.ts` `holdVisitProject()`, `lockSlotOfHeldProject()`). These take the project, then the visit, then the people; the end takes the project, then its visits. The Concierge's pick differs: `visit-propose.ts`' order of checks was not to be touched, so it holds the engineer and the offer first and the project last, for share. I found no circle: the end takes neither people nor offers, and holds for share do not wait for each other. That is by reading; the tests cover the pick against the end and against an approval, not all three at once.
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
| 1, each way a project ends, who is told, once | `packages/domain/tests/commands/project-end-visits.test.ts`, 9 of its 35 | Domain code before the change: all 9 failed, two of them (the second delivery; a project kept, or put on hold) only on a cast error of my own in the test. Corrected and run with the helper switched off, the second delivery fails for the right reason, and "kept, or put on hold" passes: it is a control |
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
| Full security suite on its own database (54340), `INTEGRATE_STEPS="security dbverify"` | The last run ended `INTEGRATION PARTIAL (security dbverify)`: db 112 files, 3,596 passed; domain 181 files, 2,835 passed; web 71 files, 794 passed and 3 skipped. The first run failed on three older tests (above), which were then changed; a second was stopped by me to change a test |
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
- The Concierge's offer asks the slot finder for at most 50 times (`visit-offer.ts`), sorted by the shortest trip and then the start. With more than 50 engineers free at one start and no trip known, all 50 are the same start and the customer is offered a single time. That is my reading of the code, not measured: on my aged test database (103 engineers in the company) a partial run of `visits.test.ts` was offered one time, where the whole file passes. It matters only for a company with that many engineers.
- The brief's review checklist asks that nobody is told twice: a visit cancelled by hand at the moment the project ends is told once (tested).

#### Not done
- Point 2 and the journeys. Until then the Cancel project questions still say that booked visits stay, which is no longer true, so this branch must not merge before that stage. The journeys that read those words or a visit after a project's end may need changing then.
- Skills: none loaded with the Skill tool (the brief names none); `.claude/skills/add-command/SKILL.md` was read as a file.

### 23-12-2026, seat 16 (lane 661): done
Point 2 and the journeys are built, so all four points are. Built by Opus 5.6 at high, in the cloud. `origin/fix/fu-imports-truth` (`a75669fcd`) is taken in by a merge commit; the migration moved from 0422 to 0425, after its last one (0424), and `pnpm db:generate` reports no changes.

**The two redefined functions against the queue's newest versions:** `app.schedule_slots_guard()` was last defined in 0418 and `app.visit_offer_choose()` in 0330; no migration of the queue redefines either after that. Compared by script: no line removed in either, 22 added in the first and 5 in the second, all of this slice. Nothing of the queue is dropped.

#### What is built
**The number in the questions is the one that will really be cancelled.**
- `visitsToCome()` (`packages/domain/src/queries/projects/project-visits.ts`) counts the visits still to come and how many of them are confirmed, with the same rule as `app.cancel_visits_of_ended_project()`. It is for a person who reads every project of the company (`projects.read` for the company), since row security would hide visits from anyone else and make the number wrong.
- The questions read it **when they open**, never from the page (`apps/web/src/components/projects/visits-to-come.tsx`): Cancel project and Complete project of a standard project, and Cancel project and Record the subsidy of a PM Surya Ghar one. Until it is read, the line says "Checking which visits are still to come." and the button waits.
- The number goes back with the command (`seenVisits`), and `cancelVisitsToCome()` compares it with what it has just cancelled, in the same transaction and with the project held. When either number differs, the end is refused with `project_visits_changed` and nothing is saved.
- **What the person sees when it changes before they press:** "The visits of this project changed while the question was open, so nothing was saved. Read what it says now, then try again." The question stays open, keeps the reason typed, and shows the new number, read again. A second press ends the project.
- If the number cannot be read, the reason is shown, the line says what happens without a number, and the project can still be ended.

**The words** (`projects.endVisits` in `en.json`): none, one or several visits, and who is told: all, some or none of them, since only the people of a confirmed visit are told. For example: "The 3 visits still to come are cancelled. One is confirmed, and its engineer or crew is told." The hold question says "The project keeps its visits while it is on hold."

**The page of an ended project** still names each visit left booked. Its last sentence now speaks of one or several: "This project has ended, but this visit is still on the visit schedule. Cancel it there if nobody is going."

**A visit's cancel reason is printed on no screen,** so there is nowhere to show "The project was cancelled": I searched `apps/web` and `apps/field`, and the only match for a visit is the label of the field a person types a reason into (`slot-dialog.tsx:238`). A cancelled visit is on no board and in no list. No sentence was added to the catalogue that nothing would show.

#### Tests, and what they did without the change
| Tests | Without the change |
|---|---|
| `packages/domain/tests/commands/project-end-visits.test.ts`, 11 new (46 in all): for each of the five ways a person ends a project, the question with none and with every kind of visit, then ended with that number; the end refused when a visit was confirmed or added meanwhile, with nothing saved, then going through on the new number; who may read the number | With the comparison switched off, the 5 refusals failed. With the count not looking at the start time, the 5 counts failed. Who may read it has no old code |
| `apps/web/src/components/projects/visits-to-come.test.tsx`, 10: each sentence, no number while it is read, and the sentence when it cannot be read | With the old `en.json`, all 10 failed |
| `schedule.test.tsx`, the ended project's page, with one and two visits | Failed with the old `en.json` |
| Journeys `project-visits`, `projects`, `subsidy` and `project-handover` | They look for the new sentences, which the old build does not have; not run against it |

**The journey of the brief** (`project-visits.spec.ts`): a visit booked with a crew for tomorrow; the question names it; a second visit is booked in another tab, so the answer is refused and the question says two; the project is cancelled; its page and tomorrow's board no longer show the visit; the crew's member signs in and finds two notices, "A visit of yours was cancelled". It uses the crew and not the Field Engineer, because booking someone puts them on the project, and that added a row to the picture of the engineer's project list. An engineer's own notice is covered on real Postgres.

#### Journeys, on 54331 before any suite, in the Linux image
Specs `orchestrator`, `projects`, `subsidy`, `schedule`, `visits`, `project-visits`, `project-handover` and `field-notices`, one project and one part at a time.
| Project | Result |
|---|---|
| desktop-dark | part 1: 20 passed; part 2: 42 passed |
| phone | part 1: 20 passed; part 2: 42 passed |
| desktop-light | part 1: 20 passed. Part 2, last run: 40 passed, 1 flaky, **1 failed** (`visits.spec.ts`) |

- **The failure on desktop-light comes from running again on one database:** that journey asks for exactly one confirmation in the customer's chat, and the chat keeps those of earlier runs (three after three runs, one from each, read in the table). It passed in the first run. The same goes for `orchestrator.spec.ts` "finds the late step's notice", which passed in the first run on dark and phone and failed when I ran it again to check the pictures, on finding the earlier run's notice too. Neither can be shown green a second time without emptying 54331, which I did not ask for.
- **Pictures:** `project-hold-dialog` is made again for the new sentence and `project-cancel-visits-dialog` is new, for the three projects. I looked at each, and each matched in a run that writes none.
- The whole set of journeys was not run, only these eight specs.

#### Checks
| Check | Result |
|---|---|
| Full security suite on its own database (54340) | The second run, unchanged code, ended `INTEGRATION PARTIAL (security dbverify)`: db 112 files, 3,602 passed; domain 183 files, 2,880 passed; web 71 files, 800 passed and 3 skipped. **The first run failed** on `tax.test.ts` alone, before its first test, so the web part did not run (see "Found on the way"). Vitest runs a file that failed first the next time, so the second pass does not show that the order fault is gone |
| Unit tests | domain 4,300, contracts 378, db 208, web 2,014 passed and 1 skipped, tally-connector 148 and 1 skipped, ui 122, tokens 146, voice 51, voice-agent 62, copy-lint 20 |
| `pnpm typecheck`, `pnpm lint` (whole repository), `format:check`, `copy-lint`, the document links | passed |
| `db:generate`, `db:docs`, `machines:docs` | no changes; nothing left to commit |
| `pnpm build`, `pnpm --filter web js-budget` | passed; every page within its budget (137) |

#### Plan
`visitsToCome()` as a Project Manager under the policies, on the project with the most visits (90; 38,120 visits in the table, `schedule-explain.ts`): `projects_pkey`, then a bitmap scan on `schedule_slots_project_idx`, 95 buffers, 0.15 ms.

#### Assumptions, for the lead
- **The end is refused when the number changed,** rather than ended with a corrected message after it: the person agrees to what really happens. A visit that starts while the question is open also changes the number.
- **Record the subsidy has the line too.** The brief names three questions, but this one completes the project and cancels its visits.
- **`seenVisits` may be left out,** and then nothing is compared, as for a caller who was shown no number.
- **Outside the owned list:** `apps/web/e2e/project-handover.spec.ts` (one line, the Complete question), the seed (the crews' people of this journey get a password), the ended project's sentence in `schedule.test.tsx`, and one line of `docs/03-roadmap-appendix/phase4.md` §7.2.

#### Found on the way, not built
- **Two tests of the queue make the full suite depend on the order of its files.** `dcr-loan-gates.test.ts:555` and `duplicates.test.ts:1204` give a quote whichever price list comes first (`select id from price_lists limit 1`) and leave the quote behind. When that is the shared fixture's list, `tax.test.ts` cannot make the fixture again (foreign key `quotes_price_list_id_price_lists_id_fk`) and fails before its first test. That is my reading of the tests and of the error: the database was gone before I could look at the quote itself. Both lines are still in the queue's newest state (`de20136b0`), where `94164a7a4` seems to mend the same fault for the sales lists; neither is on `main`, and neither file is this slice's, so I changed nothing. Each needs a price list of its own.
- **The queue has moved since I took it in** (`a75669fcd`; now `de20136b0`, with migrations up to 0429). I did not take it in a second time: this slice's migration moves again at its prep, and the two functions are to be compared once more then.

#### Not done
- Cancelling an order also cancels its project's visits, through the worker. The order's own question says nothing of the project or its visits, today as before; the brief does not name it.
- Skills: none loaded with the Skill tool (the brief names none).

### 23-12-2026, seat 16 (lane 728): fixes
In the cloud, on 54332 and 3032 (slot 2, a new database). No skill was loaded. Every finding the lead marked is applied. `main` was taken in three times: at `1d9eade01` as asked, at `809114a64` (#470, with its migrations at 0444 and 0445) and at `e5d2ea37d` (#472, with one at 0446), since both merged during the work; the lead then took in #474 (`24e87d782`). **The migration is therefore 0452, not 0444**, its journal time after 0451's; its text is the same in both, and no migration after 0418, 0330 and 0321 redefines a function it redefines. #472 changed the Agent Inbox beside this slice; the five overlaps keep both sides: a rejection asks `assertDecidable()` and then records what overtook the suggestion, a page of the inbox reads the customer's message and the ended visits, and the keys leave Approve and Edit out for a reply of an ended project.

#### What changed
| Finding | Fix |
|---|---|
| Seat 10's 1 | `ai/concierge/filter.ts` answers `visitUnkept` when the answer asked for a visit the run did not list, or left a pick aside because the chat goes to people, whatever form the reply names. `run-concierge.ts` then records no reply and hands the chat to people. A delivery that finds the reply recorded by an earlier one leaves the chat as it is, since that one's pick may stand. The sentence of `docs/07-security.md` is true now, and says so |
| Seat 10's 2, seat 8's 1 | The line in `help/projects-subsidy.md`, and one in `help/projects.md` |
| Seat 10's 3 | `messaging.reply.send` holds the project before the chat (`app.hold_visit_reply_project()`) and refuses the reply once the project has ended (`visit_reply_project_ended`), as drafted or edited. The offer was already bound to its reply; the thanks are now bound too (`visit_offers.thanks_action_id`, `projects.visit.bind` with the visit). The card in the Agent Inbox and the draft in the chat say why and leave only Reject, Dismiss or Discard |
| Seat 10's 4 and 6 | "Its order can get a new project, unless the order is cancelled too."; the resume part only for a project on hold (`slot_project_on_hold`) |
| Seat 10's 5 | The words count visits: "All are confirmed, and the people of those visits who can sign in are told." |
| Seat 10's 7 | A rejection is marked with what overtook the suggestion (`agent_actions.overtaken_by`: `step_visit` or `project_end`). The promotion report and sign-off, and the nightly demotion check, leave it out. Every other rejection counts |
| Seat 10's 8, seat 8's 4 | One sentence in the question before an order is cancelled |
| Seat 8's 2 and 3 | The comment in `enums.ts`; the line in `phase4.md` |

**The migration** gained two columns, three definers (`app.visit_pick_bind()`, `app.hold_visit_reply_project()`, `app.visit_replies_of_ended_projects()`) and `app.agent_demotion_check()` with one line more. Compared by script with the last version of each function on `main` (0418, 0330, 0321): no line removed, 22, 5 and 1 added.

#### Tests, and what they did without the change
The changes of findings 1, 3 and 7 were taken out of the code for one run, and put back:
- `visits.test.ts` (65, 18 of them new): 15 failed without the changes, 14 new ones and the one in Shadow below. They cover an offer lapsed and a time picked before the message, each with the `visit_pick` form and two greetings; the second delivery, with the pick refused and kept; the offer and the thanks refused as drafted, edited and in a meeting with the project's end; and the record without an overtaken suggestion. Four new cases passed on both, since they hold what must not change: the thanks an earlier delivery recorded, the approval first, a reply about anything else, an ordinary rejection.
- `promotion-path.test.ts`: the demotion check failed for its three action types on the old function.
- `project-end-visits.test.ts` (db, four new): the three definers for every role, agent and the workers, and another company. They have no old code to fail on.
- The filter's and the two cards' unit tests (three new) test what did not exist.
- **Changed expectations:** in Shadow, a pick of an offer that was never sent now hands the chat to people (`visits.test.ts`; it asserted no hand-over); a project on hold answers `slot_project_on_hold` (`schedule.test.ts`); the sentences.

#### Journeys, on the new database before any suite, once
In the Linux image, at `6c91ae099`, before `main` was taken in the second time. Parts 1 and 2 of `orchestrator`, `projects`, `subsidy`, `schedule`, `visits`, `project-visits`, `project-handover` and `field-notices`: desktop-light 20 and 44 passed, desktop-dark 20 and 44, phone 20 and 44, none failed.
- **`visits.spec.ts` in desktop-light passed**, both its journeys ("books a visit from the free times and confirms it…" and "holds the visit's confirmation once, and the assistant's offer with the customer's pick"). The earlier failure was the aged database's.
- `project-cancel-visits-dialog` was remade for the three, for the new sentence, and looked at. No other picture changed. The three projects ran one after another on the one database, not each on its own; the picture holds nothing that ages.
- **The Complete question at phone width** was looked at once, with a picture not kept: the visits' line stands above the papers' box, nothing cut off.

#### Checks
- At `a0d37492a`: `db:generate` without changes, typecheck 12 of 12, the whole lint, format, copy-lint, the unit suites (web 2,553 and 1 skipped, domain 4,311, contracts 382, db 240, ui 216, tokens 209, tally-connector 148 and 1 skipped, voice-agent 71, voice 51, copy-lint 20), build, and js-budget (137 pages within budget).
- **The first full security suite, also there, failed on two sweeps**, both for this slice's definers, and rightly. `main` had made `phase4-sweep` stricter with #470's line: a control must be answered a row or refused past its check, and three of the definers were only named. `right-deciders` had no line for `app.hold_visit_reply_project()`. db 116 files passed and 2 failed; domain and web did not run.
- **What changed because of it:**
  - The three have real controls: a cancelled project and the assistant's reply, in `sweep-records.ts`.
  - With them the sweep showed that `app.visit_replies_of_ended_projects()` told **a person's voice session** which replies were of ended projects. It refuses one now. No voice tool reads the inbox, so nothing loses an answer.
  - `app.hold_visit_project()` answers whether the company has the project; it answered nothing.
  - `right-deciders` lists `app.hold_visit_reply_project()` among those that refuse a caller they do not know.
- **Who in `packages/domain` relies on the new answers: nobody.** `holdVisitProject()` in `schedule-shared.ts` is the only caller of the hold and ignores the yes or no: `requireOpenStep()` reads the project next, as before. `repliesOfEndedVisits()` is the only caller of the other, for the inbox and the chat's draft, both a signed-in person's.
- **The slot's own database (54332) does not have this version.** It holds the migration as it stood for the journeys (0444 then) and none of `main`'s since, and its record of applied migrations no longer matches. How it got there: the migrator applied the first 0444; when that file changed before the journeys, its new statements were run there by hand with `psql`, in one transaction, and its recorded hash was updated. The later changes were not applied and nothing ran on it after the journeys, so it has to be made anew. Every later run used a throwaway database built from the migrations, or 54340, where the project's own migrator applied them.
- **On the merged code before #474** (`f15206917` to `29c9b0880`, the documents alone between them):
  - `db:generate`, typecheck 12 of 12, the whole lint, format, copy-lint, the unit suites, build, and js-budget (137 pages within budget): clean.
  - Journeys with their pictures compared, in the Linux image, each project on a throwaway database of its own: `projects`, `visits`, `project-visits`, `orchestrator`, `concierge` and `agents`: desktop-light 45 passed, desktop-dark and phone 43 passed and 2 skipped each. No picture needed remaking on #472's look. `subsidy`, `schedule`, `project-handover` and `field-notices` did not run again after the first journeys.
  - **The full security suite passed in one clean run at `29c9b0880`** (54340, `INTEGRATION PARTIAL (security dbverify)`): db 118 files, 3,859 passed; domain 195 files, 3,166 passed; web 75 files, 831 passed and 3 skipped; `db:verify` clean. A run before it was stopped by me in its first minutes, when `main` moved.
- **On the code with #474 in it, the full security suite, build, js-budget, the whole lint and the journeys did not run.** What ran there (`7b480ed12`, `0497c490f`):
  - `db:generate` without changes, typecheck 12 of 12, eslint on this slice's 71 files, format, copy-lint: clean. `db:docs` changed two lines of the data dictionary (the migration's number), committed.
  - The slice's own security files, on a throwaway database: db 6 files, 651 passed; domain 8 files, 233 passed; web 3 files, 16 passed; `db:verify` clean.
  - The unit suites: domain 4,408, web 2,775 and 1 skipped, contracts 382, ui 253, db 240, tokens 209, tally-connector 148 and 1 skipped, voice-agent 71, voice 51, copy-lint 20.
- **Document links: two of `main`'s are wrong**, both left alone. `docs/runs/phase7/vs-kit.md` was named by no document (naming it here is what quiets the check), and since #474 `fu-label-files.md` names a dated status file that is not in `docs`.

#### Plans
On 45,000 offers in a throwaway database, rolled back: the hold reads `visit_offers` by a bitmap of `visit_offers_action_idx` and `visit_offers_thanks_action_idx` (0.08 ms); a page of 50 cards the same way, then `projects_entity_state_updated_idx` (0.7 ms).

#### Assumptions, for the lead
- **A pick beside a handoff or low confidence** also leaves no reply: the pick is not recorded, so its thanks are the same promise.
- **An edited reply is refused too.** A person who wants to tell the customer that the project ended writes it as their own message.
- **"Whose project ended" covers every suggestion of the Orchestrator** about that project (a late step, a paper to ask for), not only a visit. A step counts as having a visit when one that is not cancelled stands, done ones included.
- **The question before an order is cancelled** says "If no step of its project is done", because a project with work recorded is kept.

#### Found on the way, not built
- A delivery that stops after the reply is recorded and before it is bound leaves the offer unbound for good (older than the slice): its times can be sent and never picked. The thanks share that gap.
- `errors.sla_project_not_active` also says "Resume the project first." for a project that ended.

## Review

### 23-12-2026, seat 8 (lane 713), of `6752770ac`
**Verdict: ready for its prep.** No critical or high finding. No way of ending a project leaves a visit still to come, in either order of any pair I made meet, and there was no deadlock. One medium point is one line of the in-app help and should be fixed on the way; the low ones do not hold the merge.

| # | Severity | Where | What is wrong | How it fails | Fix | Mark |
|---|---|---|---|---|---|---|
| 1 | Medium (one line, in the prep) | `apps/web/help/projects-subsidy.md:15` | The in-app help of Subsidy approvals still says of Cancel project: "Its booked visits stay until you cancel them on Visit schedule." `main` has the same line, so the merge does not mend it. | A Project Manager reads the help and cancels the project, expecting to deal with the visits afterwards. The visits are gone and the engineers told. The help contradicts the question it explains. | "Its visits still to come are cancelled, and the engineers and crews of the confirmed ones are told." | Confirmed |
| 2 | Low | `packages/contracts/src/projects/enums.ts:50` (comment); `packages/domain/src/projects/end-visits.ts` (the audit row) | The comment says the screens show each reason in words from the catalogue. No screen does and the catalogue has no such words (the builder says so). The visit's audit row, unlike the row of a cancel by hand, leaves `cancelReason` out. | Someone looking for the sentence does not find it. The Activity log still names the command that ended the project, so nothing is lost to its reader. | Correct the comment. The row needs no change. | Confirmed by reading |
| 3 | Low | `docs/03-roadmap-appendix/phase4.md:467` | It still names `projects.slot.cancel` as what emits `projects.visit.cancelled`; five more commands do now (the catalogue and `docs/data/events.md` are right). | The design and the code differ. | Add "and every command that ends a project". | Confirmed by reading |
| 4 | Low (follow-up) | `apps/web/messages/en.json:7915`, the question before an order is cancelled | It says what becomes of the commission and the lead, not that the project and its visits go too and the engineers are told. The brief does not name it; the builder left it over. | A person cancels an order to make it again and does not expect the engineer's visit of tomorrow to go. | One sentence in a slice of its own. | Confirmed by reading |

**Every way a project ends.** I searched every write of `projects`, in SQL and in the domain, here and on `main` (`454de48a4`). The state is written in two places only: `writeProject()`, from `moveProject()` (complete, cancel, hold, resume) and `moveStage()` (credited, cancelled), and `app.cancel_order_project()`. That is five commands, and each calls `cancelVisitsToCome()`. The other writes set the owner, the handover's time, or only the time of change. Nothing deletes a project.

**When they meet** (two real connections, the first transaction held open, the second seen waiting in `pg_blocking_pids()`):

| Tried | Result |
|---|---|
| Six ends (cancel; hold, then cancel; complete; the flow cancelled; the subsidy credited; the order cancelled) against seven moves (propose, book, confirm, move a proposed one, move a confirmed one, cancel by hand, record done), both orders: 84 | No visit still to come left. The visit first: the end waits and cancels it. The end first: the visit is refused (`slot_project_not_active`, `schedule_slot_transition_not_allowed`). Where the project or its step already takes no visit (on hold, every step done, the last stage), the move is refused before it meets the end. The people of a visit that was confirmed when it was cancelled are told once, nobody else |
| Five ends against the same seven, 30 rounds each at once, the start of each varied: 1,050 | Every end went through. 0 wrong ends, 0 deadlocks, 0 serialisation errors |
| The platform's cancel against a person's cancel or completion of the same project: 50 | One end each, one cancellation, one event |
| Two projects sharing two engineers, 10 to 11 commands on each from three schedulers with both ends among them: 80 rounds | 0 left behind, 0 told twice, one audit row per cancelled visit, 0 deadlocks |
| The customer's pick, the approval of a suggestion, a booking, a confirmation, a cancel by hand and the end, at once: 30 rounds | 0 left behind, 0 deadlocks |
| A confirmation holding the project and the engineer, the end waiting, then the pick (which holds the engineer first and the project last; the builder had only read this one) | No circle: the end cancels the visit, the pick is refused (`visit_project_missing`) |

The probes can fail: with the `for share` taken out of `app.hold_visit_project()`, 62 rounds went wrong with 42 deadlocks. With it taken out of `app.visit_offer_choose()`, the slice's own test of the pick fails.

**By data.** For each of the six ends, by the slice's own tests: visits proposed and confirmed are cancelled; done, cancelled, passed, under way and of another project are untouched. By my probe: a visit under way when the project ends can still be recorded done by its engineer, in both orders; a passed one moved to a later day at that moment is cancelled too.

**The definers**, called as every role, every agent, the workers and without a context:
- `cancel_visits_of_ended_project()` answers only an Executive, a General Manager and a Project Manager, and the workers only for a project cancelled with its cancelled order; a project active, on hold or of another company is refused, and so is a completed one for the workers.
- `hold_visit_project()` answers those three and the Orchestrator, gives nothing back, and holds nothing for a project of another company.
- Both have an empty `search_path` and can be run by `app_user` only (not `public`, `app_reader` or `readonly_reporter`).
- The guard's new branch gives nothing by a direct write: an engineer and the Orchestrator are refused, and the workers reach no row.

**The two functions redefined, against the line's latest text.** `fix/fu-money-confirm` is in `main` now. In both, the last definition of `app.schedule_slots_guard()` is 0418 and of `app.visit_offer_choose()` 0330. Compared by script: no line removed, 22 and 5 added, all this slice's. Nothing to carry over in either.

**For the prep**
- The migration moves after `main`'s last (0440), with a later journal time. `main` has another 0425 and its snapshot. The number stands in two rows of `docs/05-database.md`; `db:docs` is run again.
- Conflicts today: `project-actions.tsx`, `docs/05-database.md`, `docs/07-security.md`, `docs/data/data-dictionary.md`, `docs/data/erd.md`, `meta/0425_snapshot.json`.
- In `project-actions.tsx` the Complete question keeps **both** lines: `main`'s `<PaperGaps>` and this slice's `<VisitsToComeLine>`. No picture is taken of that question, so look at it once at phone width.
- `main` redefines `app.platform_only_permissions()` (0434); this slice does not touch it. The approved leave's time away (0434) locks neither projects nor visits.

**Read and sound**
- Point 2: the number is read when the question opens, compared in the ending transaction, and the end is rolled back when it differs. The number and the definer use one rule. Whoever may end a project may read the number, by the seeded roles.
- Point 3: a refused pick, no free time and words that fail the check record no reply; a second delivery hands the chat over and does not try the pick again. A repeat of a run that rightly said nothing now hands the chat to people too: the safe side, and only when a first answer was lost.
- Point 4: the approval names the agent's action, so the rule holds although a person runs it. No prompt, agent setting or eval path changed.
- The pictures (cancel and hold questions, light, dark and phone): nothing cut off, out of line or overlapping. The reviewer looked at four; the hold question in light and dark was looked at after the review, by the seat session.
- The four older tests that changed describe what the brief changes; none is weakened. The race tests wait on the lock, not on a timer.

**Full security suite** on a fresh database: db 112 files, 3,602 passed; domain 183 files, 2,880 passed; web 71 files, 800 passed and 3 skipped (as many as in the builder's run; not looked into). It ended with no failure.

**Not run:** the journeys (this session cannot sign in to them). I read `project-visits`, `projects`, `subsidy` and `project-handover`: they assert the new sentences, the refusal and the kept reason, the empty board and the crew's two notices. Nor the build, the page budget, lint, typecheck, the unit suites and the plans of the queries, which rest on the builder's report. My probes ran in a database of their own in the slot's Postgres (`pg_cron` stood in for), dropped at the end.

### 23-12-2026, seat 10 (lane 703): the second review
Reviewed at `8d2cac4ba` against `a75669fcd`, the queue's state the branch took in, by Opus 5.6 at high, in the cloud. This half: the assistants (points 3 and 4) and what people read (point 2). The other review was not read.

**Verdict: nothing critical or high. Two medium findings to put right before the merge: 2 is one line, and 1 is a gap in the brief's own point 3, small to close. The rest are follow-ups.**

#### Findings
| # | Severity | Where | What goes wrong | Evidence |
|---|---|---|---|---|
| 1 | Medium | `packages/domain/src/ai/concierge/filter.ts:454` (`visit()`), `run-concierge.ts:243` (`ask === null`) | **A pick of an offer that is no longer open when the run starts never reaches the visit tool, so the slice's rule does not hold for it.** The filter turns such a pick into "asked nothing", and the chat stays with the assistant. Details below | Confirmed: run on real Postgres with a scripted model. How often the model answers so is not known |
| 2 | Medium | `apps/web/help/projects-subsidy.md:15` | The in-app guide still says of Cancel project: "Its booked visits stay until you cancel them on Visit schedule." The slice cancels them, and the dialog says so. Someone who trusts the guide counts on a visit that is gone. Fix: "Its visits still to come are cancelled, and the engineers or crews of the confirmed ones are told." `apps/web/help/projects.md` says nothing of it for a standard project and could take the same line | Confirmed: read. A search of the guides, `en.json` and the documents found no other such sentence |
| 3 | Low | `commands/agents/inbox.ts` `approve()`; the reply's draft | **A draft that offers times outlives its project.** Times wait for approval, the project is cancelled, a person approves: the customer is sent three times for a cancelled project, and any pick is then refused. The same for the thanks for a pick whose proposed visit the end has just cancelled: it is sent, and nobody is told that the customer had picked a time. Older than the slice (the offer), but the brief's checklist says "No draft promises a customer a time that was not kept". Fix, as a follow-up: refuse to send a reply bound to an offer whose project no longer waits for the visit | Confirmed: run (both drafts were approved without a refusal; the times went out as `queued`) |
| 4 | Low | `en.json` `projects.dialogs.cancelIntro` | "Its order can get a new project." is false for a project kept because its order was cancelled after work was recorded, which is the project a Project Manager is told to close by hand. A new one is refused with `project_order_not_confirmed`. The sentence is older; the slice edited the line | Confirmed: run (order cancelled, project kept, cancelled by hand, new project refused) |
| 5 | Low | `en.json` `projects.endVisits`; `queries/projects/project-visits.ts:145` | "its engineer or crew is told" counts confirmed visits, not people. A visit whose engineer's sign-in is suspended counts as told (`told: 1`) and nobody is (`app.notice_recipient_ok()` leaves them out) | Confirmed: run (`seen {toCome: 1, told: 1}`, no recipient) |
| 6 | Low | `en.json` `errors.slot_project_not_active` | "Resume the project first." is read by whoever approves the Orchestrator's suggestion, or books, just after the project ended. An ended project cannot be resumed (`project_standard_transition_not_allowed`). Older sentence; this slice's "the end first" case leads to it. Fix: "Visits can only be booked for a project in progress." with the resume part only for one on hold | Confirmed: run |
| 7 | Low | `en.json` `errors.slot_step_has_visit`; `ai/promotion.ts` | The sentence tells the person to reject the suggestion, and a rejection counts against the Orchestrator's record towards Automatic, although the suggestion was right when made and the customer's pick only came first. For the lead to decide: the brief spares it a correction for a project's end, and does not name this | Read only |
| 8 | Low | `en.json` `orders.cancel.intro` | The question before an order is cancelled names the commission and the lead, but not that its project and the visits still to come go too. The builder noted it; the brief does not name it | Read only |

**Finding 1 in full.** An offer is open for 48 hours. The run lists only an open offer (`read-facts.ts`, `openOffer`), and the filter keeps only a pick of a listed place. So when the offer lapsed, or a time of it was already picked, before the customer's message arrived, `useVisitTool()` is never called. The slice's tests make each refusal happen while the model is answering, so none covers this ordinary order of events. What the runs gave:
- The model answers `{"pick": 1}` with the thanks in its `visit_pick` form: the reply is `filtered`, there is no hand-over and no draft, and the chat stays with the assistant. The customer waits until the third refused answer in a row. A customer who writes "No, 2 please" after a pick gets the same, and the draft shown is still the thanks for the first pick.
- The model calls the same words a `greeting`, or cites one of the rules (that one tried on the filter alone): the reply passes. As a greeting, "Thank you for choosing a time. Our team will see you then." and "Thank you, we have noted the time you picked." both waited as drafts for approval, with no visit and no hand-over. This is the promise point 3 is there to stop. The prompt forbids that form, but the filter is what must hold.
- **Delivered twice, the first stopped after the tool and before the reply was recorded:** the second delivery reads a chat whose offer has closed, asks the model anew (the prompt holds the minute, so the kept answer rarely matches) and ends the same way. With the pick refused, the chat is left with nobody. With the pick kept, the visit stands as proposed, the customer has no reply, and nobody is told of either.

Fix: let the filter say that the answer asked for a visit it could not name (a pick or an offer that the run did not list), and treat it in the run as a refused pick: no reply, and the chat to people. `filter.ts` is on no eval path and the prompt does not change. Tests: lapsed before the message, picked before the message, the `greeting` form, and the two second deliveries. Until then `docs/07-security.md` ("a refused pick, hands the chat to people and records no reply") says more than the code does.

#### What holds, and what was tried
- **A pick refused by the tool:** the reply goes and the chat is with people, for each reason the builder lists (his tests, run again). Any other fault of the tool leaves the reply step failed, which hands over too (read in `runtime.ts`).
- **The same event delivered twice at the same moment** (mine): a pick that stands leaves one visit and one draft; a refused one leaves no draft, no visit, and the chat with people.
- **The Orchestrator's suggestion:** approved after a pick, as it is or edited, it is refused; before one, the pick is refused; the two at once, in both orders, leave one visit; under Automatic it is refused and filed with its reason. Run again. Read: the approval fills in `agentActionId` after the person's changes, so an edit cannot take it out, and the stored suggestion never names one.
- **A person's own second visit** goes through, proposed or booked in one save. Run again.
- **The number at the press:** the count and the cancellation use the same rule; the command compares after it holds the project and its visits, and a difference rolls everything back. Tested by the builder for the five ways a person ends a project, run again. The question and the end ask for the same scope, so whoever may end a project of the company by their role's defaults may read the number; a role without the read still ends it, with the sentence that has no number.
- **The sentences**, for none, one and several visits, on a standard project (cancel, complete), a PM Surya Ghar one (cancel, record the subsidy) and one on hold: true but for 4 and 5. For a project kept after its order was cancelled the visits line is true. The ended project's page names only visits not yet over, so "Cancel it there if nobody is going" suits them.
- **Pictures:** all six (hold and cancel, light, dark, phone): nothing cut off, overlapping or out of line.
- **Documents:** the design, DATABASE, SECURITY and the machine's page match the code, but for finding 1's sentence.

#### What was run, and what was not
- Run on 54331, through the lock: throwaway probes of my own (13 cases, removed), `visits.test.ts` and `project-end-visits.test.ts` (in one run with two of the probes: 95 passed), `visits-to-come.test.tsx` and `schedule.test.tsx` (23 passed).
- **Not run:** the journeys (no sign-in here). I read the changes to `project-visits`, `projects`, `subsidy` and `project-handover`. The numbered line is in a journey for a PM Surya Ghar cancel only; the standard cancel and complete are read with no visits, and Record the subsidy not at all.
- Not repeated: the full security suite, the unit suites, lint, typecheck, build, the JavaScript budget and the plans. The builder's results are recorded above.
- Left to the other review: the definers' rights, the guard, and the locks between a visit's save and the end, which I only read.
