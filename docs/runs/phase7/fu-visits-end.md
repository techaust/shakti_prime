# A visit ends with its project

| | |
|---|---|
| Branch | `fix/fu-visits-end` on GitHub, from `main` once fu-projects-truth is on it |
| Tier | A: a definer the workers call, and two AI agents' visits |
| Usage | drafted by seat 4 (lane 609), confirmed by the lead; both Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane: take `main` in first |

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

**Not here:** WhatsApp offers no visit times for PM Surya Ghar projects (`app.visit_projects()` and `visit_offers` work on steps). It is a new function, not a fault; see [left over](#left-over-no-slice).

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

## Review
