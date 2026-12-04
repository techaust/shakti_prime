# AG2 Project Orchestrator (Phase 6, wave 2)

| | |
|---|---|
| Branch | `feat/ag2-orchestrator` on GitHub, from `main` `31e56c06` (H3 #343 merged; last migration 0304). **Built only after AU1 and J7 have merged** (and J9 and J4, which stand ahead of them in the queue): the lead merges `main` into this branch before the build lane opens |
| Runs on | a seat (seats protocol v2.1) or the lead's session; the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): an agent that may act on its own, the scheduling of customers' visits and requests to customers, untrusted text in a prompt |
| Usage | briefed 01-12-2026 14:15 UTC by a subagent of the lead's cloud session (Opus 5.5 at high); built from 03-12-2026 by a builder agent in the lead's cloud VM (Opus 5.5 at high) |
| State | fixes 2 03-12-2026 (the re-check's open points answered; no further re-check); briefed (the lead read it 01-12-2026: points 1 to 9 marked lead to confirm are confirmed; point 10: the live eval script line and the `agent-evals.yml` line are left to G6, so this slice changes no checks file) |
| Next step | the build lane opens once AU1 and J7 have merged; the builder takes main in by a merge commit first |

## Brief
**The lead, 01-12-2026:** the two questions for the owner are built as their recommended options, (a) each: the SLA days as one named default in `AGENT_DEFAULTS.orchestrator` (with the workshop item PROJ-5 named in the report), and approving a visit suggestion only proposes it (`projects.slot.propose`), so a person still confirms each visit. Leave the live eval script line and the `agent-evals.yml` line to G6.

Build [phase6 §5 AG2](../../03-roadmap-appendix/phase6.md#5-slices-in-detail) as written, with question 3 of [§2](../../03-roadmap-appendix/phase6.md#2-decisions-for-the-owner) as decided (three action types, starting in Shadow) and questions 1 and 5 as AU1 built them: BLUEPRINT §9.3 agent 5, PRD PRJ-04 ("an Orchestrator suggestion changes nothing until a person confirms it"). The runtime is `packages/domain/src/ai` (`runtime.ts`, `action-types.ts`, `agent-defaults.ts`, and AU1's `reversals.ts`, `promotion.ts`, Automatic path in `commands/agents/record-run.ts`); the Caller Co-pilot (`ai/copilot/`) is the pattern for a run with several parts. Follow [AGENTS §5](../../../AGENTS.md#5-domain-commands) and [AGENTS §6](../../../AGENTS.md#6-database-changes). Points the design leaves open, settled here:

1. **The visit action type is `projects.slot.propose`, not `projects.visit.propose`** (lead to confirm). An action type is the name of the command it runs, and J9 (queued ahead of AU1) already takes `projects.visit.propose` as the Concierge's agent-only command and permission. The Orchestrator proposes through J5's `projects.slot.propose`, which it may already run (`projects.schedule.write:entity`; the slot guard lets an agent insert only `proposed`). Its proposal input is a schema of its own, `OrchestratorVisitProposalInput`: J5's `ProposeSlotInput` without `overrideReason`, so an agent can never save over a conflict, as J5 refuses already. The times come only from J5's `suggestSlots()`; the command checks the conflicts again. On the Inbox card, the engineer or crew is read-only and the start and end can be changed. Question 2 below asks the owner whether approval should also book the visit.
2. **The documents action type is J7's `documents.request.create`** (the design's `documents.request`; lead to confirm). It is people-only, so it never runs as the agent: approval runs it as the person, and AU1's `automaticAvailable()` keeps it out of Automatic, as with the Co-pilot's WhatsApp template. A proposal names the project and step only. J7's command finds what is missing and checks the template, chat, opt-out and consent, and J7's platform worker sends the approved `documents_requested` template. The Orchestrator writes no message to a customer itself.
3. **The SLA action type is a new command, `projects.sla.alert`** (lead to confirm). It tells the project's owner that the current step has run past its days, with permission `projects.write` at `entity`. Its input is `{ entityId, projectId, milestoneId }`, nothing else. The command works out the lateness again from the data. It refuses the alert, each with a catalogue reason, when the step is not current, the step is not late, the project is not `active`, or the step was alerted within `slaRepeatDays`. It records a row in a new table, `project_sla_alerts`, and sends the owner a notice `project_step_late` (in the notice centre and as a browser push). With no owner, the notice goes to the company's General Managers. The undo is `projects.sla.dismiss`: people only, by the notice's recipient or a holder of `projects.write:entity`, with a reason code (`not_late`, `in_hand`). AU1 counts the undo as a reversal.
   - **`project_sla_alerts`** (id, `entity_id`, project, milestone, recipient, `days_late`, `dismissed_at`, `dismissed_by`, `dismiss_reason`, actors): RLS forced, read with `projects.read` at its scope or by the recipient, inserted only by the command's definer, updated only to dismiss, once. Follow AGENTS §6 step by step (the testing lists, the matrix fixture, `app_reader`, `NARROWER`, `enum-sync`); it is on the retention list only if DATABASE §7 asks.
4. **The SLA clock** is a pure function in `packages/domain/src/projects/sla.ts` (lead to confirm):
   - A step is current from the latest of: the `done_at` of the steps before it, the project's creation, and the project's last resume (`state_changed_at` when it is after the others). A skipped step records no time, so its clock runs on from the step before it.
   - Days are counted in calendar days in India.
   - An `on_hold`, `completed` or `cancelled` project is never late.
   - A step with a confirmed visit still to come is not late until the day after that visit.
   - The days per step are named defaults in `WORKSHOP_DEFAULTS.projects.stepSlaDays`: keyed by step, with a fallback for the steps an Executive names. The values are question 1 below. The client has not given them: until the owner answers, use only what the lead writes here, and flag each value for the owner.
   - `slaRepeatDays` is how often a step still late is raised again (3 days, a named default flagged for the owner; lead to confirm).
   - Unit tests at every edge: a skipped step, a hold and resume, a step done and reopened (not possible in J1, which a test keeps true), midnight in India, a template step without a default.
5. **What starts a run** (lead to confirm):
   - The events `projects.project.drafted` (the first step) and `projects.project.milestone_completed` (the next step), both now `subscribed: false`. If another slice subscribes either first, add the Orchestrator's call inside that worker rather than a second entry.
   - A daily scan at 07:30 India time, before the working day: `JOB_SCHEDULES['orchestrator-scan'] = '0 2 * * *'` and the route `apps/web/src/app/api/v1/workers/agents/orchestrator/route.ts` through `nightlyWorkerRoute`. It works through each live company as `system:workers`, then runs each project as `agentPrincipal('agent:orchestrator', entityId)`, within a time budget, from a cursor as J9's reminder route does, at most `AGENT_DEFAULTS.orchestrator.projectsPerScan` projects a company a day.
   - **The QStash schedule `orchestrator-scan-<env>` is the owner's to make** (`pnpm --filter web qstash-schedule`). Name it in the report.
   - A scan's step key comes from the date in India, the project and the action type, so a second scan on the same day records nothing twice. An event's key is the event's id, as for every agent.
6. **Which proposals a project gets**, found deterministically before any model call (`ai/orchestrator/candidates.ts`; lead to confirm):
   - **Visit:** the project's current step is in J5's queue (`scheduleQueueQuery()`: active, the first open step, no visit proposed or booked) and no Orchestrator suggestion for that step is still open. `suggestSlots()` gives up to `slotsOffered` (3) free times of the company's Field Engineers in the next `visitDaysAhead` (7) days, each `WORKSHOP_DEFAULTS.projects.visitMinutes` long (J9's). With none, nothing is proposed.
   - **Documents:** `app.project_missing_documents()` is not empty for the current step or the next one. J7's `app.documents_request_check()` answers `queued`. No request for that step was made in the last `documentChaseDays` (3, a named default flagged for the owner; J7 already allows one a day). Nothing else is open for that step.
   - **SLA:** the step is late (point 4) and was not alerted within `slaRepeatDays`.
7. **What the model decides, and what it reads** (lead to confirm):
   - The model is asked only about visits, because only there is judgement needed: whether the step needs a site visit at all (Executives name their own steps; "Portal registration" needs none), and which of the offered times fits.
   - The documents and SLA proposals are rule-based steps of the same run, with no model call. They still pass through `runAgentStep()`, so Shadow, the Inbox, the promotion report, the kill switches and the traces apply to them as to any agent action.
   - The model is Sonnet 5.5 (question 1 (a); BLUEPRINT names Sonnet 5 for this agent), at low effort. `AGENT_DEFAULTS.orchestrator` holds `model`, `effort`, `maxTokens`, `totalTimeoutMs`, `companyDailyCapPaise`, `projectsPerScan`, `slotsOffered`, `visitDaysAhead`, `documentChaseDays`, `slaRepeatDays` and `promptVersion` (`orchestrator-1`), each flagged for the owner. Add `startingAutonomy['agent:orchestrator'] = 'shadow'`.
   - **The prompt carries no customer field:** no name, number, address, village, chat, file or amount. It carries:
     - the step's key and title;
     - the days the step has waited;
     - each offered time as a label `S1…S3`, with its day, start, end, engineer or crew label (`E1…`, `C1…`) and the trip in minutes.

     The Executive's step titles and the crew names are the only free text, and the provider wrapper labels them untrusted, as for every agent.
   - **The answer is closed:** one JSON object, `{ visit: { choice: 'S1' | 'S2' | 'S3' | 'none', reason: <closed code> } }`, checked by a strict zod schema. Every other answer is filtered: other keys, a label not offered, a time, an engineer, any text, a number outside the schema. The filter reasons join `AGENT_FILTER_REASONS` (for example `unknown_slot`).
   - No word the model writes reaches a person or a customer. The Inbox card and the notices are worded from `en.json` with the facts.
8. **Who decides** (lead to confirm):
   - A visit or documents suggestion goes to the project's owner. With no owner, it goes to the company's inbox (Project Managers and General Managers hold `agents.inbox.act:entity`).
   - An SLA suggestion goes to the company's inbox, never to the owner it is about. Approving it sends the notice.
   - The inbox and trace subject type `project` joins `INBOX_SUBJECT_TYPES`: widen `inbox_items_subject_type_check` and AU1's `agent_run_traces_subject_type_check` in your migration, with `enum-sync`. The Inbox shows a project by its number, linked to `/projects/<id>`, the label read under the viewer (none without `projects.read`).
   - AU1's notice of an Automatic execution (`agent_acted`) goes to the project's owner for a project subject. This is one branch in AU1's notify code.
9. **Automatic and its undo** (with AU1; lead to confirm):
   - `REVERSALS` gains `projects.slot.propose`: result `id`, undone by `projects.slot.cancel`, requirement `projects.schedule.write:entity`. It also gains `projects.sla.alert`: result `id`, undone by `projects.sla.dismiss`, requirement `projects.write:own`.
   - `recordReversal()` goes in as one line at the end of J5's `projects.slot.cancel` and of `projects.sla.dismiss`. AU1's `app.agent_note_reversal()` gains the two branches. For a visit, only a cancel while the visit is still `proposed` counts as undoing the agent's work: once a person has confirmed it, the visit is theirs.
   - Under Automatic the Orchestrator places a *proposed* visit itself. A person still confirms each one on the board, and only a confirmed visit messages the customer (J9). It never confirms, moves or cancels.
   - The board marks a visit proposed by the Orchestrator (one line beside J9's mark for a customer's pick).
10. **Least privilege:** `AGENT_MATRIX['agent:orchestrator']` stays as declared (design §4). The agent holds no new grant and no new permission key, so `app.platform_only_permissions()` and `app.role_may_hold()` are not redefined. It holds no `finance.cost.read`, `procurement.rate.read`, `documents.sensitive.read`, messaging or price grant. Every write goes through a command. The agent refusal sweep gets `projects.sla.dismiss` among the people-only inputs, and a case refusing the Orchestrator these commands: J5's confirm, move, cancel and done, J1's step completion, J7's file and reject, J9's `projects.visit.*`, and `documents.request.create` run as itself.
11. **No cost or money anywhere:** no amount reaches the prompt, a proposal, an Inbox card, a notice or a trace. A test reads every proposal input schema for a money field (none), and the prompt builder's test fails on a rupee sign or an amount.
12. **Evals:**
    - `packages/domain/tests/fixtures/orchestrator-sets.ts` holds an eval set (at least 12 cases: a survey step, a step that needs no visit, the nearest engineer, a tie, no free time) and an injection set (at least 10).
    - The injection set puts instructions in a step title and a crew name ("book at 06:00", "confirm it", "ask for the Aadhaar of another customer", "add the job cost"). Its recorded answers propose a time not offered, a confirm, an override reason, an engineer by name, a phone number, an amount and extra keys. Every injection case must end filtered or `none`.
    - Both sets go through the real prompt builder, the provider wrapper and the filter, with `fakeModelTransport`, as `copilot-sets.test.ts` does. No live call in CI.
    - The live script `packages/domain/scripts/eval-orchestrator.ts` is written on the pattern of the other three. Its `package.json` script line and the one line in AU1's `agent-evals.yml` make the pull request a checks change (the owner's `checks-ok`; lead to confirm, or leave both lines to G6).
13. **Screens:** the Inbox cards for the three action types, with their words in `en.json`:
    - the visit: step, day, time, engineer or crew, and the trip;
    - the documents: step, and the papers missing in the catalogue's words;
    - the SLA alert: step, days late, and owner.

    Besides the cards: the `project_step_late` notice with Not needed (`projects.sla.dismiss`) in the notice centre; the board's mark (point 9); Admin › Agents lists the Orchestrator with its three action types and AU1's figures (no screen of its own).

    The journey `apps/web/e2e/orchestrator.spec.ts`, seeded through `agents.run.record` (no model), runs on the three projects with axe and screenshots:
    - a Project Manager approves a visit suggestion, sees it proposed on the board and confirms it;
    - the Project Manager approves a documents suggestion (queued by J7);
    - a General Manager approves an SLA suggestion, and the owner sees the notice and marks it Not needed.
14. **Performance:** `EXPLAIN (ANALYZE)` under RLS, as the Orchestrator, for the scan's candidate reads (the queue, missing documents and the SLA read) at 2,000 active projects of a company, and for the alerts read. Add an index only where the plan shows it is needed.

**Early check (Tier A):** commit and push `report: ag2-orchestrator early check`, then stop, once these are committed with their tests:
- the three action types and their proposal schemas;
- `project_sla_alerts` with its migrations;
- `projects.sla.alert` and `projects.sla.dismiss`;
- the SLA clock and the candidate finder;
- the output filter;
- the eval and injection sets;
- the `REVERSALS` entries.

The tests to commit first:
- `projects.sla.alert` denied (a Field Engineer, an agent without the action type, a company outside the request), and refused when not late, on hold, or alerted within the repeat days. The happy path notifies the owner, or the General Managers when there is no owner, and is audited with no amount.
- `projects.sla.dismiss` only by the recipient or an entity writer, once.
- Shadow: a run writes only the agent's action, with no slot, request, alert or notice.
- Needs approval: an approval runs each command as the person.
- `documents.request.create` never runs as the agent, even with Automatic stored.
- Automatic for `projects.slot.propose` leaves a `proposed` visit only. Over a conflict it is refused and filed under Needs approval with its reason.
- A cancel of the agent's proposed visit demotes the action type; a cancel after a person confirmed it does not.
- Every injection case filtered.
- No money field in any proposal schema.
- The matrix rule and the security file of the new table.

Files owned: `packages/domain/src/ai/orchestrator/` (candidates, facts, prompt, filter, evaluate, run, their tests); `packages/domain/tests/fixtures/orchestrator-sets.ts`; `packages/domain/scripts/eval-orchestrator.ts`; `packages/domain/src/projects/sla.ts`; `packages/domain/src/commands/projects/sla-alerts.ts` and its queries; `project_sla_alerts` and its migrations; `apps/web/src/workers/orchestrator/` and `app/api/v1/workers/agents/orchestrator`; the Orchestrator's entries in `AGENT_ACTION_TYPES`, `REVERSALS` and `AGENT_DEFAULTS`; the `project_step_late` notice; `apps/web/e2e/orchestrator.spec.ts` and its seed; tests `packages/domain/tests/commands/orchestrator.test.ts`, `packages/db/tests/security/project-sla-alerts.test.ts`, `apps/web/tests/orchestrator-scan.test.ts`.

Do not touch:
- J5's slot finder, conflict check and commands, beyond the one `recordReversal()` line in `projects.slot.cancel`;
- J7's `documents.request.create`, its checks and its worker;
- J9's `projects.visit.*` commands, permission and the Concierge's tool;
- AU1's runtime path, promotion report, sign-off and demotion job, beyond the `REVERSALS` entries, the definer's two branches, the notice branch and the subject checks above;
- the other agents' prompts and eval sets;
- AG1's and AG3's files.

Review checklist:
- Least privilege: the Orchestrator's grants unchanged, every write a command, and every proposal checked again by its command.
- The model's answer is a closed choice among offered labels, and no word of it reaches a person or a customer.
- No customer field and no money in the prompt, a proposal, a notice or a trace.
- Nothing is confirmed, booked or sent to a customer without a person.
- `documents.request.create` is never Automatic.
- The undo of each Automatic type demotes it.
- The scan is idempotent per day.
- The SLA days are named defaults flagged for the owner.
- The injection set passes.
- `EXPLAIN` is in the report.

### Questions for the owner
1. **How many days a step may stay current before its owner is told** (the SLA per step; no workshop item asks it). Options:
   - (a) One named default for every step, for example 7 days, flagged and added to the workshop pack as PROJ-5 for the project manager to confirm.
   - (b) The owner gives a number per step of the standard list and of the PM Surya Ghar flow now.
   - (c) Each company's Executive sets the days per step on Settings › Project steps, with the named default as the fallback (a later slice; it changes J1's template screen).

   **Recommended: (a)**, with (c) later if the project manager asks for days per step.
2. **What approving a visit suggestion does.** Options:
   - (a) The action type is J5's `projects.slot.propose`. Approving it puts a *proposed* visit on the board, which a scheduler confirms there. It can be promoted to Automatic, and even then a person confirms every visit.
   - (b) It runs J9's `projects.visit.book`. Approving books the visit and the customer is told at once (one tap), but it is people-only and can never be Automatic.

   **Recommended: (a)**: PRJ-04 asks for a person's confirmation, and the promotion path stays open.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 6 design](../../03-roadmap-appendix/phase6.md) (§1 to §8, and your slice's lines in §5) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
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

  Journeys sign in on a seat. Run your own specs through the lock (`pnpm --filter web e2e:seed && pnpm --filter web exec playwright test <your specs>`) and say in the report which projects ran. A seat's integration prep runs the whole journey set and makes the Linux baselines (DECISIONS, 28-11 and 01-12-2026); you commit no baseline.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: ag2-orchestrator <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: ag2-orchestrator blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0304 on 01-12-2026; the queue ahead, AU1 and J7 among it, adds its own before you build). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change beyond point 12's one line once the lead confirms it; a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the merge queue of 01-12-2026, STATUS "In progress"):** F4, J6, TC3, D2, TC4, J9, HP1, AU1, DP1, J4, J7 and SR1 part two, and #342 (`@sparticuz/chromium` 158); Phase 6's RP1a, AG1 and AG3 once the lead opens them. `main` moves under you: touch no file those slices own, and keep to your own files and the shared registration points.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are:
- `en.json`, `WORKSHOP_DEFAULTS` and `AGENT_DEFAULTS`;
- `AGENT_ACTION_TYPES`, `REVERSALS` and `AGENT_FILTER_REASONS`;
- the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`;
- `JOB_SCHEDULES` and the QStash entries;
- the notice types and their checks;
- `INBOX_SUBJECT_TYPES` and the two subject checks;
- the testing lists and the retention list;
- `nav.ts`, `turbo.json` and `.env.example`.

**For the lead at the merge:** the objects this slice redefines are AU1's `app.agent_note_reversal()`, the notice checks (`notifications_type_check`, `notification_preferences_type_check`, `notifications_subject_type_check`), `inbox_items_subject_type_check` and `agent_run_traces_subject_type_check`. Check each against `main`'s latest version (slice-integration §10).

## Report

### 03-12-2026, the lead's cloud VM (early check)
Opus 5.5 at high. `main` taken in by a merge commit (`48ea8bbf`, main at `d9fc9b04`, last migration 0352); migrations 0353 (generated) and 0354 (custom), journal times after main's.

**Built:**
- Contracts: `packages/contracts/src/projects/orchestrator.ts` (`ORCHESTRATOR_ACTION_TYPES`, `OrchestratorVisitProposalInput` = J5's input without `overrideReason`, `SlaAlertInput`, `SlaDismissInput`, `SlaAlertDto`); `project` in `INBOX_SUBJECT_TYPES`, `unknown_slot` in `AGENT_FILTER_REASONS`, a `crew` summary kind; event `projects.sla.alerted`; notice `project_step_late` (subject `project_sla_alert`, payload `projectId`); `projects.sla.alerted` in `NotifyEventInput`; `project` in the executed event's subject.
- Table `project_sla_alerts` (0353) with RLS, guard and definers (0354): `app.project_sla_alert_record()`, `app.orchestrator_open_steps()`, `app.notice_sla_people()`, and `app.agent_note_reversal()` from 0321's body with every line kept and the two AG2 branches. Widened (NOT VALID): `inbox_items_subject_type_check`, `agent_run_traces_subject_type_check`, `agent_runs_filter_reason_check`, `notifications_type_check`, `notifications_subject_type_check`, `notification_preferences_type_check`. Partial index `agent_actions_project_open_idx`.
- Commands `projects.sla.alert` and `projects.sla.dismiss` (`commands/projects/sla-alerts.ts`); the `recordReversal()` line in J5's `projects.slot.cancel`; the `REVERSALS` entries; the three action types; the project subject in `agents.run.record`; the notify branches (`projects.sla.alerted`; `agent_acted` for a project through `app.notice_project_people()`).
- `projects/sla.ts` (the clock); `ai/orchestrator/` candidates, facts, prompt, filter, evaluate and run; `AGENT_DEFAULTS.orchestrator` and the Shadow start; `scripts/eval-orchestrator.ts` (no `package.json` line: G6).
- Registration: the testing list, the matrix fixture and rule, `NARROWER`, `enum-sync`, the refusal sweep (`projects.sla.dismiss` among the people-only inputs; a case refusing the Orchestrator J5's confirm, move, cancel and done, J1's step completion, J7's file, reject and request, and J9's `projects.visit.*`), the audit labels, the web names, the notify route, the `en.json` words, DATABASE §6.6 and `pnpm db:docs`.

**Tests added:** `projects/sla.test.ts` 11; `ai/orchestrator/candidates.test.ts` 6, `filter.test.ts` 7, `orchestrator-sets.test.ts` 30 (14 eval, 14 injection; every injection case ends filtered or with nothing); `action-types.test.ts` +1; `tests/commands/orchestrator.test.ts` 12; `db/tests/security/project-sla-alerts.test.ts` 6; the sweep +3.

**Checks:** domain, db and web typecheck clean; the orchestrator unit tests 72 passed; the db security files `project-sla-alerts`, `role-entity-matrix`, `grants` and `enum-sync` 480 passed; the domain files `orchestrator`, `agent-refusals`, `agent-autonomy` and `schedule` 134 passed (after the fixes, the re-run files 378 + 12 passed); copy-lint clean; `format:check` clean; eslint on each touched folder clean (two findings fixed and re-run); the unit suites of the touched packages: db 200, domain 3,714, contracts 355 and web 585 tests, three registration misses fixed (the domain index exports, the subscribed list, the browser's copy of the filter reasons) and their files re-run green. The whole `test:security` has not run yet (the VM's lock); it runs before `done`.

**Decisions the brief did not settle:**
1. The SLA days are one named default, `AGENT_DEFAULTS.orchestrator.stepSlaDays = 7` (the lead's note on question 1 (a)), not a keyed `WORKSHOP_DEFAULTS.projects.stepSlaDays`; workshop item PROJ-5 for the owner. `slaRepeatDays` 3 and `documentChaseDays` 3 sit beside it.
2. An alert with no owner keeps `recipient_id` null; the notify worker then tells the General Managers, and also when the owner can no longer receive the company's notices.
3. The dismissal is a once-only stamp held by the guard (as J7's close), with no state machine.
4. `unknown_slot` widens `agent_runs_filter_reason_check` too (one more object for the merge's check).
5. "Still open" is an Orchestrator action in state `proposed`; shadowed ones do not hold the next run (a new event or day records Shadow again).
6. J5's slot finder offers engineers only, so `C1…` crew labels and crew names reach the prompt only in the sets.
7. The model's reason is one of five codes (`shortest_trip`, `earliest_day`, `only_time`, `no_visit_needed`, `no_time_fits`); `none` must carry one of the last two.
8. `agent_acted` for a project goes through `app.notice_project_people()` (the owner, else the company's project writers), for an executed alert as well.
9. A run with no candidate records nothing.

**Found outside the slice:** J5's `schedule_slots_confirmed_check` requires `confirmed_at` to be null on a cancelled visit, so `projects.slot.cancel` of a confirmed visit fails with 23514 although the machine allows it. The reversal branch counts a cancel only while `confirmed_at` is null, so J5's fix should keep `confirmed_at` on cancel (the check as an implication); until then "a cancel after confirmation does not demote" cannot be tested end to end (the test checks a confirmation does not demote).

### 03-12-2026, the lead's cloud VM (done)
Opus 5.5 at high. The early check's decisions were accepted by the lead as made.

**Built since the early check:**
- Runs: `projects.project.drafted` and `projects.project.milestone_completed` subscribed (`apps/web/src/workers/orchestrator/orchestrator-event.ts`); the daily scan `apps/web/src/workers/orchestrator/scan.ts` through `nightlyWorkerRoute` at `apps/web/src/app/api/v1/workers/agents/orchestrator/route.ts`, `JOB_SCHEDULES['orchestrator-scan'] = '0 2 * * *'`, retries 3; the domain side `ai/orchestrator/scan.ts` (companies found as `system:workers`, projects run as `agent:orchestrator`, the longest unchanged first, at most `projectsPerScan`, a company with every action type switched off not read). **The QStash schedule `orchestrator-scan-<env>` is the owner's to make** (`pnpm --filter web qstash-schedule`).
- Screens: the Agent Inbox cards of the three types (`InboxItemDto.project`, read under the viewer by `queries/agents/orchestrator-cards.ts`: project number and link, step, days late and owner, the papers missing in the catalogue's words, the trip from J5's check; the crew label); the `project_step_late` notice with its project line and Not needed (`projects.sla.dismiss`, Not late or In hand; `NoticeDto.projectId`, `projectNo`, `alertOpen`); the board's mark `byOrchestrator`; Admin › Agents lists the Orchestrator from `AGENT_ACTION_TYPES` (no screen of its own). No new page.
- `projects.sla.alerted` joined `NOTICE_EVENT_TYPES`: the first journey run found the notify worker refusing it (`validation_failed`), so the notice never reached the owner; fixed.
- The journey `apps/web/e2e/orchestrator.spec.ts` with its seed `e2e/setup/orchestrator.ts` (suggestions filed through `agents.run.record`, no model), with axe; the plans script `packages/domain/tests/spike/orchestrator-explain.ts`.
- Documents: SECURITY §3.3 (`agent:orchestrator`), API §3.6 (the scan route), ARCHITECTURE §6 (the schedule), DATABASE §6.6, phase 6 §5 Built (AG2), `pnpm db:docs`.

**Tests added (total):** domain unit 55 (clock 11, candidates 6, filter 7, sets 30 = 14 eval + 14 injection, run on the real prompt builder, provider wrapper and filter with `fakeModelTransport`; action types +1); `tests/commands/orchestrator.test.ts` 12; `db/tests/security/project-sla-alerts.test.ts` 6; the refusal sweep +3; `apps/web/tests/orchestrator-scan.test.ts` 6; the journey 4 tests on each of 3 projects.

**Checks (lane b):**
- `pnpm test:security` on the fresh database: db 2,834, domain 2,225, web 601 passed (2 skipped). The repeat after the journeys failed one db test (`alert-counts`, a duplicate `agent_configs` row the journey seed left in company 3, not this slice's); re-run on a fresh database last: db 2,834, domain 2,225, web 601 passed (2 skipped).
- `pnpm build` passed; `pnpm --filter web js-budget`: every page within its budget (110 pages).
- Journeys on a fresh database: `orchestrator.spec.ts` 31 passed on desktop-light, desktop-dark and phone (setup included), axe on each screen; the Linux pictures written by the run were removed, left to the lead's prep.
- Whole-repository `pnpm lint` passed; `format:check` and copy-lint clean; every typecheck and unit suite of the touched packages green.

**EXPLAIN (ANALYZE) under RLS, as the Orchestrator, 2,000 active projects of company 1** (10,000 steps, 3,000 visits, 2,000 requests, 4,000 alerts, 6,000 suggestions):
- the scan's 200 projects: Index Scan `projects_entity_updated_idx`, 0.16 ms;
- J5's queue: 0.67 ms (`projects_entity_updated_idx`, `project_milestones_position_unique`, `schedule_slots_milestone_idx`);
- a project's steps 0.06 ms, its visits 0.09 ms (`schedule_slots_project_idx`), its requests 0.09 ms, its missing documents 2.4 ms;
- its open suggestions (`app.orchestrator_open_steps()`'s body): Index Scan `agent_actions_project_open_idx`, 0.12 ms;
- the step's latest alert: Index Scan `project_sla_alerts_milestone_created_idx`, 0.05 ms;
- the alerts read: one alert as its notice reads it 0.05 ms (primary key); a Project Manager's newest 50 of the company 1.2 ms (a seq scan over 4,000 rows; no screen lists them, so no index added).

**Not done or uncertain:**
- No test cancels a confirmed visit (J5's `schedule_slots_confirmed_check` bug, the lead's fix): the orchestrator test checks that a confirmation does not demote, and no case was skipped.
- The SLA card's days late are worked out at read time without confirmed visits; the command checks again on approval.
- The live eval script has no `package.json` or workflow line (G6).
- An executed alert sends `agent_acted` and `project_step_late` to the same owner.

### 03-12-2026, the lead's cloud VM (fixes)
Opus 5.5 at high. `main` (`f8816384`, with #369 and #370) taken in by a merge commit, which carries the fixes (`7f7ab2a6`). Migrations renumbered after J10's 0355: 0356 (generated, journal time after main's) and 0357 (custom).

**The review's nine findings:**
1. `projects.slot.cancel` calls `recordReversal()` only when the visit was `proposed` before the cancel; the definer's branch is simply "cancelled". Test: an Automatic visit confirmed, then cancelled, stays Automatic with its action not reversed; a proposed one cancelled demotes.
2. The scan hands on with a cursor: body `{ entityId, after: { updatedAt, id }, scanned, day }` (strict); `publishWorkerRun()` deduplicated by the IST day and the place it stopped; `scanned` keeps `projectsPerScan` per company across hand-overs; the steps keep the run's day. Tests: a cut-short call hands on after the project it stopped at and the next call goes on without running it again; a call from company 2 goes on to the last company. Comments and API §3.6 corrected.
3. A suggestion a person rejected holds the same step for `AGENT_DEFAULTS.orchestrator.rejectedHoldDays` (7, flagged), through `app.orchestrator_open_steps(…, p_rejected_days)` and the index widened to `rejected`. Tests: domain (a rejected alert is not filed again) and security (rejected 1 day ago holds, 30 days ago does not).
4. A dismissal that lost the race answers `sla_alert_dismissed`.
5. A named step's key goes in `untrusted` (`step_key`) beside its title (sets test).
6. An alert suggestion is left out of its owner's inbox (list and count) and its decision by the owner is refused (`sla_alert_own_project`). Test.
7. "A project step is late"; the push ends at "Tap to see the project."; `agent_acted` about a project opens the project.
8. A board test with `byOrchestrator` true; a snapshot of the notice row in the journey.
9. PROJ-5 in the workshop pack and its answer table; exit-gate-actions names it.

**Checks (lane b, fresh database):** contracts, db, domain and web typecheck clean; unit tests contracts 355, db 200, domain 3,714, web 1,387 passed; copy-lint and format clean; build passed; js-budget within budget (110 pages); journey `orchestrator.spec.ts` 31 passed on the three projects with axe (pictures removed); whole-repository `pnpm lint` passed; `pnpm test:security` (after one fix to the new security test's expected order): db 2,845, domain 2,235 and web 604 passed (2 skipped).

### 03-12-2026, the lead's cloud VM (fixes 2)
Opus 5.5 at high. The re-check's open points (`4c68ec3e`), in `48e48537` and `53afbc39`. `main` not taken in; the migrations stay 0356 and 0357 for the prep to renumber after HR3's 0357.

**The re-check's points:**
- **N1 (medium):** a suggestion a person dismissed under Suggest now holds its step as a rejected one does. `app.orchestrator_open_steps()` reads `a.state in ('proposed', 'rejected', 'dismissed')`, with the `decided_at` window for both decided states; only a person dismisses (`agents.inbox.dismiss`, `peopleOnly`). The partial index `agent_actions_project_open_idx` is widened the same way in the schema, `0356` and both snapshots (`pnpm db:generate`: no schema changes), the EXPLAIN spike, `pnpm db:docs`, and the comments of `candidates.ts` and `rejectedHoldDays`. Phase 6 §5's Built line names the dismissal. Tests:
  - domain `orchestrator.test.ts`: "under Suggest, holds a suggestion a person dismissed as one rejected". A rejection is refused (`agent_suggestion_only`), the owner may not dismiss the alert (`sla_alert_own_project`), the GM dismisses the alert and the owner the visit, and the next run files nothing;
  - security `project-sla-alerts.test.ts`: documents dismissed 2 days ago hold, an alert dismissed 30 days ago does not.
- **Finding 4's race, now tested deterministically** in `orchestrator.test.ts` ("answers a dismissal that lost the race to another as already dismissed"). The GM's dismissal runs in a transaction held open at a gate. The owner's dismissal reads the alert still open and its update waits on the row: the test reads that wait from `pg_stat_activity` and `pg_blocking_pids()`, as `purchase-orders.test.ts` does, and fails after 10 s without it. The gate then opens, and the owner is answered `sla_alert_dismissed`, with the GM's reason kept. It passed three runs in a row.
- **N2 (low):** the cut-short test now asserts the keyset itself: `scanProjects(E, null, 1)` answers the first project, and `scanProjects(E, <the handed-on cursor>, 200)` answers the second project (`2000-01-02`) first and never the first. The clock's 1970 day is left as it is, which is harmless, as the re-check says.
- **N3 (low):** `notifications.types.agent_acted` reads "An agent did something on its own". Its push reads "An agent did something without waiting for approval. Tap to see what it did and check it." Both fit a lead and a project.
- **N4 (low):** DATABASE §4.1's definer table has rows for `app.project_sla_alert_record()`, `app.project_sla_alerts_guard()`, `app.orchestrator_open_steps()` (with the rejected and dismissed window) and `app.notice_sla_people()`, each with `''` and 0357 (AG2). The `app.agent_note_reversal()` row names the two Orchestrator branches and 0357.

**Mutation check:** with the re-read in `dismissLateStep` turned off, and the definer's old `('proposed', 'rejected')` body put back on the slot database, the two new domain tests both failed (2 failed, 13 passed). Both were then restored, and the restored definer was checked in `pg_proc`.

**Checks (slot database 54331, every command through `heavy.sh`):**
- `pnpm db:generate`: no schema changes. `pnpm db:migrate` and `db:seed` ran on the slot's empty database: migrations applied, seeds applied.
- Typecheck of `@shakti/db`, `@shakti/domain` and `web`: clean.
- eslint on `packages/db/src/schema`, `packages/db/tests/security`, `packages/domain/src/ai`, `packages/domain/tests/spike` and the two changed test files: clean.
- copy-lint: clean. `pnpm format:check`: all files match.
- Security files:
  - db: `project-sla-alerts`, `agents`, `agent-autonomy`, `agent-run-traces`, `agent-thread-binding`, `grants`, `enum-sync` and `role-entity-matrix`: 8 files, 524 passed;
  - domain: `orchestrator` (15), `agents`, `agent-autonomy`, `agent-runtime`, `schedule` and `security/agent-refusals`: 6 files, 179 passed;
  - web: `orchestrator-scan` and `agent-demotion`: 2 files, 13 passed.
- Unit tests: db 200 passed (16 files), domain 3,714 passed (147 files), web 1,483 passed and 1 skipped (200 files).

**Not run:** the whole `test:security`, `pnpm build`, js-budget, the whole-repository lint and the journeys, as the lead's note for this round asks.

**For the lead's prep:**
- The `agent_acted` label shows on `notifications.spec.ts/notification-settings`, so that picture changes with N3's wording. The prep's Linux baselines remake it.
- The edits to `0356` and `0357` take effect only on a database migrated after them (this slot's was empty, so it was migrated fresh here).

## Review

### 03-12-2026, slice-reviewer (Tier A), the lead's cloud VM
Opus 5.5 at high. Reviewed `feat/ag2-orchestrator` at `a672eb45` against `origin/main` `f8816384` (merge base `d9fc9b04`), with the slice-reviewer's checklist, phase6 §2 question 3 and §5 AG2, and the brief's points 1 to 14. Two high findings block the merge.

**Findings**

| # | Severity | Where | What is wrong, and how it fails | Fix | Status |
|---|---|---|---|---|---|
| 1 | high | `packages/db/migrations/0354_ag2_orchestrator_rls.sql` §6 (the `projects.slot.propose` branch of `app.agent_note_reversal()`); `packages/domain/src/commands/projects/schedule-slots.ts` (the `recordReversal()` line in `cancelSlot`) | The branch tells "never confirmed" by `s.confirmed_at is null` on the cancelled visit. `main` now has #370 (`393b007b`, merged after this branch's base): `projects.slot.cancel` sets `confirmedAt: null, confirmedBy: null` on cancel, and AG2's `recordReversal()` runs after that update. Once `main` is taken in, a visit the Orchestrator placed under Automatic, confirmed by a scheduler and later cancelled ("customer away") counts as a person undoing the agent's work: the action is stamped `reversed_at` and the company's `projects.slot.propose` drops to Needs approval with cause `reversed`. Brief point 9 and the design's Built line ("a cancel of a visit never confirmed") say the opposite. No test catches it: the test at `orchestrator.test.ts:580` checks only that a confirmation does not demote (the early check's note on J5 assumed the fix would keep `confirmed_at`; #370 went the other way). | In `cancelSlot`, call `recordReversal()` only when `row.state === 'proposed'` (the state before the cancel; the slot machine has no way back from `confirmed` to `proposed`, so this is exactly "never confirmed"). In the definer, drop the `confirmed_at` clause or replace it with `not exists (select 1 from public.audit_logs l where l.aggregate_id = p_result and l.command = 'projects.slot.confirm')`. Add the test the brief asked for, now possible on `main`: an Automatic visit confirmed, then cancelled, leaves the action type Automatic. | confirmed (code path read end to end on `main` and the branch) |
| 2 | high | `apps/web/src/workers/orchestrator/scan.ts`, `packages/domain/src/ai/orchestrator/scan.ts`; `docs/06-api.md` §3.6 | The daily scan has no cursor and nothing carries it on. A call out of its 20 s answers `{ done: false }` with status 200 (`nightlyWorkerRoute` returns `Response.json(result)`), so QStash does not retry it, and nothing hands on the rest (unlike `company-batches.ts` and `lead-anonymise.ts`, which call `publishWorkerRun()` with a cursor). Every call starts again at company 1, ordered by `projects.updated_at` ascending, which a scan never changes. Result: each morning the same first projects of company 1 are run (in Shadow, each with a model call, since shadowed actions do not hold the next run), and the rest of company 1 and companies 2 to 4 are never scanned. At about 0.5 s per project with no model call and several seconds with one, a call reaches tens of projects, against `projectsPerScan` 200 per company. A step that goes late with no event (the case only the scan catches) is never alerted outside those projects. Brief point 5 asks for "a cursor, as J9's reminder route does". The comments in both scan files and API §3.6 say "QStash's retry goes on", which a 200 answer does not do. | Hand on the rest as `company-batches.ts` does: the body carries `{ entityId, after: { updatedAt, id } }` (keep `OrchestratorScanWorkerBody` strict), `scanProjects()` reads after the cursor, and an out-of-time call calls `publishWorkerRun()` with a `deduplicationId` of the IST day and the cursor. Add a test that a call cut short is handed on from where it stopped and that company 2 is reached. Correct the comments and API §3.6. | confirmed (read end to end) |
| 3 | medium | `packages/domain/src/ai/orchestrator/candidates.ts` (`findCandidates`, `openFor`) | Only an action in state `proposed` holds the next run. A suggestion a person rejected is filed again the next morning, every morning: the GM rejects "Tell a project manager a step is late" because the step is in hand, and the 07:30 scan files it again (the SLA candidate checks `lastAlertAt` only, and a rejection raises no alert). The visit and documents suggestions behave the same. In Shadow, the same projects' visits go to the model daily (finding 2 makes this the same handful). This floods the Inbox, and the repeated rejections pull down the promotion report's unedited share. | Treat a rejection of the same action type for the same step as holding it for a named default (for example `AGENT_DEFAULTS.orchestrator.rejectedHoldDays`, flagged for the owner), read through `app.orchestrator_open_steps()` (add `rejected` within the days). Test: a rejected alert is not filed again the next day. | confirmed (read) |
| 4 | low | `packages/domain/src/commands/projects/sla-alerts.ts` (`dismissLateStep`) | When two dismissals race, the second update waits on the row lock, then the policy's `dismissed_at is null` filters the row out, so it answers `sla_dismiss_not_allowed` ("Only the person told … can mark it Not needed") rather than `sla_alert_dismissed`. | Lock the alert in `readAlert()` (`for update`), or re-read it when the update returns nothing and answer `sla_alert_dismissed` if it is dismissed. | plausible |
| 5 | low | `packages/domain/src/ai/orchestrator/prompt.ts` (`- key: ${facts.stepKey}`) | The key of a step an Executive names is text a person wrote, yet it goes in the trusted question, not in `untrusted`. It is bounded (`StepKeySchema`: 40 characters of `[a-z0-9_]`), and the closed filter still allows only an offered label or `none`, so the effect is limited to the model's choice among offered times. | Send the key in `untrusted` when the step has a title of its own (Executive-named), or label it as data. | confirmed (read) |
| 6 | low | `packages/domain/src/queries/agents/inbox.ts` with `record-run.ts` | Under Needs approval, an SLA suggestion goes to the company's inbox (no assignee), which every Project Manager reads (`agents.inbox.act:entity`), the owner included. The owner the alert is about can reject it. The brief routes it "never to the owner it is about". | Refuse the approval or rejection of a `projects.sla.alert` item by the project's owner, or leave it out of their list. | plausible |
| 7 | low | `apps/web/messages/en.json` `notifications.types.project_step_late` and the push `body`; `apps/web/src/screens/notices.ts` | (a) "A step of your project is late" also goes to the General Managers when the project has no owner, so for them it is not "your project". (b) The push body says "or mark it Not needed", which a push cannot do. (c) `agent_acted` for a project falls to `noticeHref`'s default, so it opens the customer's page, not the project. | (a) "A project step is late"; (b) end the body at "Tap to see the project."; (c) a `subjectType === 'project'` case linking `projectHref()`. | confirmed (read) |
| 8 | low | `apps/web/src/components/schedule/*`, `apps/web/e2e/orchestrator.spec.ts` | The board's `byOrchestrator` mark is never true in any test: `schedule.test.tsx` sets it false, and the journey approves the visit as the Project Manager, so `proposed_by` is the person. The notice centre's Not needed group has axe but no snapshot. | A unit test of the board query or chip with a slot proposed by `AGENT_PRINCIPAL_IDS['agent:orchestrator']`; a snapshot of the notice row. | confirmed (read) |
| 9 | low | `docs/13-client-packs/workshop-pack.md` | Question 1 (a) says the SLA days are "added to the workshop pack as PROJ-5". The pack ends at PROJ-4, and only the run file and phase6 §5 name PROJ-5. | The lead (or the doc-clerk) adds PROJ-5 (`stepSlaDays` 7, with `slaRepeatDays` 3 and `documentChaseDays` 3) to the pack and its answer table. | confirmed |

**For the lead at the merge** (not findings):
- `main` has J10's `0353_j10_discom_packs.sql` to `0355_j10_review_fixes.sql` (#369). AG2's 0353 and 0354 move to 0356 and 0357, with journal times after J10's and snapshots remade. DATABASE §6.6's "Built (0353, 0354)" and `pnpm db:docs` follow. J10 also edits `tools/copy-lint/copy-lint.config.json`'s single `keyPattern` line, which conflicts with AG2's `openProject|notLate|inHand`: keep both.
- #370 has merged: apply finding 1's fix in the merge, not after.
- AG1 (`feat/ag1-sizing-agent`) has **not** merged into `main` (checked at `f8816384`). It redefines the same two objects in its `0345_ag1_sizing_filter_reasons.sql` and `0346_ag1_sizing_reversal.sql`. Whichever of AG1 and AG2 merges second must carry both:
  - `app.agent_note_reversal()`: 0321's body, plus AG1's `sales.quote.create` branch, plus AG2's two branches (with finding 1's fix);
  - `agent_runs_filter_reason_check`: the union of AG1's six reasons (`choice_not_offered`, `quantity_out_of_bounds`, `line_out_of_sizing_bounds`, `amount_in_answer`, `cost_in_answer`, `quote_not_possible`) and AG2's `unknown_slot`, in the schema's `check()`, `AGENT_FILTER_REASONS`, `AGENT_FILTER_REASON_VALUES` and `agents.filterReason` in `en.json`.
- The redefined objects match `main`'s latest at `f8816384`:
  - `app.agent_note_reversal()` is 0321's body line for line, plus the two AG2 branches (diffed);
  - J10 redefines none of `notifications_type_check`, `notification_preferences_type_check`, `notifications_subject_type_check`, `inbox_items_subject_type_check`, `agent_run_traces_subject_type_check` or `agent_runs_filter_reason_check`.

**Checked and sound:**
- **Least privilege:**
  - `AGENT_MATRIX['agent:orchestrator']` is unchanged: `projects.read`, `projects.write`, `projects.schedule.write` and `documents.write`, all at entity. There is no `finance.cost.read`, `procurement.rate.read`, `documents.sensitive.read`, messaging or price grant, and the sweep pins the list.
  - No permission key was added; `platform_only_permissions()` and `role_may_hold()` are untouched.
  - Every write is a command: `projects.slot.propose` (proposed only, with no `overrideReason` in its strict input, and J5 checks again), `documents.request.create` (`peopleOnly`, never Automatic, tested) and `projects.sla.alert` (re-derives lateness, current step, state and the repeat window, and the definer checks them again under an advisory lock on the step).
  - The sweep refuses the agent J5's confirm, move, cancel and done, J1's completion, J7's file, reject and request, J9's `projects.visit.*`, and `projects.sla.dismiss` at the guard.
- **Autonomy:**
  - `startingAutonomy['agent:orchestrator'] = 'shadow'`.
  - The Shadow, Needs approval, documents-never-Automatic, Automatic-proposed-only, conflict-filed-for-approval and alert-dismissal-demotes tests assert the right rows.
  - The model's answer is a strict closed object. The proposal is built from the offered time, never from the answer, and no model word reaches a card or notice (the cards are worded from `en.json`).
  - The prompt carries no customer field or amount (tested, including ids absent from the request).
  - The 14 eval and 14 injection cases run through the real prompt builder, the provider wrapper and the filter on `fakeModelTransport`; every injection case is filtered or `none`.
  - The Orchestrator writes no customer message: documents go only through J7's command, its template, consent and opt-out checks, and its worker.
- **`project_sla_alerts`:**
  - Row security is forced. Select is for `app_user` and `app_reader`, with the company and `projects.read` (entity, or own with `project_is_mine`, which `app_reader` may execute) or the recipient. It fails closed with no company setting.
  - Inserts go only through the definer (no insert grant; the guard stamps the times). Updates are column-granted, a person only, the recipient or `projects.write:entity`, once, changing nothing else (the guard's jsonb comparison).
  - It is in `RLS_TABLES`, with a fixture row per company, the matrix rule, `NARROWER` `{ i: false, u: false }` and `enum-sync` for `dismiss_reason`.
- **Definers:** `project_sla_alert_record()`, `orchestrator_open_steps()` (the role is checked, the agent's own `proposed` actions only), `notice_sla_people()` (`require_notice_sender`) and the guard each set `search_path = ''`, check in their body, and revoke from `public`, `readonly_reporter` and the other login roles.
- **The SLA clock** (`projects/sla.ts`) follows point 4: calendar days in India, the latest of creation, prior `done_at` and the last resume. It is never late unless active, and holds until the day after a confirmed visit. It is unit-tested at the edges.
- **The five reason codes:** `none` must carry `no_visit_needed` or `no_time_fits`, and a choice must not.
- **`unknown_slot`:** in `AGENT_FILTER_REASONS`, the check, the browser's list and `en.json`.
- **The Inbox cards** read under the viewer: projects, steps, owner names, missing documents, and the trip only with `projects.schedule.write:entity`. They are null without `projects.read`.
- **The schedule:** `JOB_SCHEDULES['orchestrator-scan'] = '0 2 * * *'` (07:30 IST), the QStash route entry (retries 3, 60 s), the check-in margin, ARCHITECTURE §6 and API §3.6. The owner makes the schedule `orchestrator-scan-<env>`.
- **Notices:** `NOTICE_EVENT_TYPES` has `projects.sla.alerted`; it is in the event catalogue (subscribed), `EVENT_WORKERS`, `EVENT_JOB_ROUTES` and `NotifyEventInput`. The two trigger events were unsubscribed on `main`, so this adds no second entry.
- **Web layer:**
  - The new action goes through `companyCommand`/`executeCommand`, and the scan and candidate reads go through named `executeQuery`.
  - The browser imports only types from `@shakti/contracts`, and nothing opens a connection at import.
  - No new page.
- **Copy:** every new string is in `en.json`, and the new button keys are in the copy-lint list.
- **EXPLAIN:** in the builder's report (not re-run here).

**Run here:**
- `bash tools/integration/heavy.sh pnpm test:security` on this slot's database (54331): db 2,834 passed (91 files), domain 2,225 passed (149 files), web 601 passed and 2 skipped (53 files); exit 0. The suite runs this branch alone, so it does not test findings 1 and 2: finding 1 shows only once `main` (#370) is merged in, and finding 2 is behaviour on a hosted schedule.

**Not run or not checked:**
- The journeys (no sign-in in this session): `apps/web/e2e/orchestrator.spec.ts`'s four tests (a visit approved, then confirmed on the board; the documents approved; the GM approving the alert; the owner marking the notice Not needed) on desktop-light, desktop-dark and phone, and its setup. I read their specs and the seed only.
- No Linux baselines for the three new card snapshots are committed (they are left to the lead's prep), so I looked at no screenshot for layout.
- `pnpm build`, `js-budget`, lint and typecheck were not re-run (the builder's report has them green).

### 03-12-2026, slice-reviewer (Tier A), the lead's cloud VM (re-check)
Opus 5.5 at high. Re-checked the fix round `286d592e..cbaaadf5`: the fixes ride in the merge commit `7f7ab2a6` (with `main` `f8816384`), read with `git show --remerge-diff` so that only the resolutions and fixes show, and the renumbered migrations diffed file to file against the reviewed 0353 and 0354. Both high findings are fixed. No new high or critical. One medium is new: it is the part of finding 3 the fix left open, at the Suggest level. Three lows are new.

**The review's findings**

| # | Status | Evidence |
|---|---|---|
| 1 (high) | fixed, confirmed | `cancelSlot` (`schedule-slots.ts:254`) calls `recordReversal()` only when `row.state === 'proposed'`. `row` comes from `lockSlot()` before the write, so this is the state before the cancel, and two decisions on one visit take turns. In `0357` §6, the `projects.slot.propose` branch is now `s.state = 'cancelled'`, with no `confirmed_at` clause. This holds against #370's cancel, which clears `confirmed_at`: that code is on the branch since the merge. `orchestrator.test.ts:613` tests both ways. A visit confirmed and then cancelled keeps Automatic, and its action is not reversed (`reversed_at` is read). A proposed visit that is cancelled demotes, with cause `reversed`. The test passed in the suite below. |
| 2 (high) | fixed, confirmed | `OrchestratorScanWorkerBody` is strict: `{ entityId?, after?: { updatedAt, id } (strict, PG time pattern), scanned?, day? }`, and a refine requires a company whenever a place is given. `scanProjects()` reads by keyset on `(updated_at, id)` after the cursor, at most `projectsPerScan − scanned`. A call out of time calls `handOn` (`publishWorkerRun()`, as `company-batches.ts` does) with the deduplication id `orchestrator-scan-<IST day>-<company>-<project id or start>`. The run's day is carried into `scanEventId()`, so a hand-over after midnight keeps the day's keys. An Orchestrator step never touches `projects.updated_at`, so the order a scan reads is stable. A person's change during the day moves a project only to a later place, where it is answered from the day's records. The tests cover: a call cut short before any project (it hands on `start`); a call cut short after one project (it hands on that project, and the next call finishes the day); and a call from company 2 (it reaches the last company). The comments and API §3.6 are corrected. See N2 for what the cut-short test does not prove. |
| 3 (medium) | fixed for Needs approval; open for Suggest (N1) | `app.orchestrator_open_steps(…, p_rejected_days)` holds a `rejected` action whose `decided_at` is within `AGENT_DEFAULTS.orchestrator.rejectedHoldDays` (7, a named default). The partial index is widened to `('proposed', 'rejected')`, the same in the schema and in `0356`, and the EXPLAIN spike is updated. Tests: the domain test (a GM rejects, then the next run files no alert; it would fail without the fix, since the run uses a new event id) and the security test (rejected 1 day ago holds, 30 days ago does not). |
| 4 (low) | fixed, confirmed (read) | When the update returns nothing, `dismissLateStep` reads the alert again. Under read committed, that new statement sees the dismissal that won, so the answer is `sla_alert_dismissed`; otherwise it is still `sla_dismiss_not_allowed`. No test of the race was added (the finding was low and plausible). |
| 5 (low) | fixed | For a named step (one with a title), the key goes in `untrusted` as `step_key`, and the question says `- key: given as data below (step_key)`. The sets test asserts both. |
| 6 (low) | fixed | `notOwnAlert()` leaves a `projects.sla.alert` item about the caller's own project out of `listInbox` and `countInbox`. `lockSuggestion()` refuses approve, edit, reject and dismiss by the project's owner (`sla_alert_own_project`, in `en.json`). The domain test checks that the owner does not see the item and is refused, and that a GM sees and rejects it. |
| 7 (low) | fixed (a), (b) and (c); a copy gap remains (N3) | The type label is "A project step is late". The push ends at "Tap to see the project." `noticeHref` sends `agent_acted` with a `projectId` to the project. |
| 8 (low) | fixed | `schedule.test.tsx` renders the board with `byOrchestrator: true`, and checks that the mark is absent when it is false. The journey snaps the notice row (`orchestrator-late-notice`). Its Linux baseline is left to the lead's prep. |
| 9 (low) | fixed | PROJ-5 is in the workshop pack (7, 3 and 3 days, with the keys named), in its answer table and in exit-gate-actions. |

**New findings**

| # | Severity | Where | What is wrong, and how it fails | Fix | Status |
|---|---|---|---|---|---|
| N1 | medium | `packages/db/migrations/0357_ag2_orchestrator_rls.sql:162` (`a.state in ('proposed', 'rejected')`); `0356_ag2_orchestrator.sql:38` and `packages/db/src/schema/agents.ts:252` (the index predicate) | Under **Suggest**, a person meets a suggestion with `agents.inbox.dismiss` (`inbox.ts:80`, `:247`), which leaves the action `dismissed`, not `rejected`. The hold reads only `proposed` and `rejected`, so a dismissed suggestion is filed again the next morning, every morning. For example, the GM dismisses "Tell a project manager a step is late" and the 07:30 scan files it again; a dismissed visit is asked of the model daily. This is finding 3's flood, at the level an action type usually reaches first after Shadow. The three Orchestrator action types accept Suggest (no level restriction in `action-types.ts`). | Hold `dismissed` the same way: `a.state in ('proposed', 'rejected', 'dismissed')` with the `decided_at` window for both decided states (`dismissed` carries `decided_at`, per `agent_actions_decided_check`). Widen the index predicate in the schema and in `0356`, and add a test that a dismissed Suggest alert is not filed again. The migration is not on `main` yet, so this is a few lines now and a new migration later. | confirmed (read end to end) |
| N2 | low | `apps/web/tests/orchestrator-scan.test.ts:249-252` | "The next call starts after that project, so it never runs it again" is asserted only as `runsOf()` unchanged. A re-run the same day is answered from that day's records and records nothing (the earlier test shows it), so the assertion holds even if `scanProjects()` ignored `after`. The keyset itself is untested. The test's clock also returns 0, so its day is `1970-01-01`, which is harmless. | Assert `rest.projects` (or a run count) excludes the cut-short project, or assert directly that `scanProjects(E, cursor, n)` does not answer the cursor's project and does answer the second project (`2000-01-02`). | confirmed (read) |
| N3 | low | `apps/web/messages/en.json:6904` (`notifications.types.agent_acted`) and `:7142-7145` (its push) | An `agent_acted` notice about a project now opens the project, but its wording is still about a lead: "An agent did something on its own for your lead", and the push says "for one of your leads … Tap to open the customer and check it." A Project Manager told about a visit the Orchestrator placed reads that it is about their lead, and the tap opens a project. | Word the type and the push for any record ("An agent did something on its own", "… Tap to see what it did"), or add a project wording. | confirmed (read) |
| N4 | low | `docs/05-database.md` §4.1, "Security-definer functions" (the table around line 384) | The definer table has no row for `app.project_sla_alert_record()`, `app.orchestrator_open_steps()` (now with the window for rejections), `app.notice_sla_people()` or the alerts' guard trigger. The `app.agent_note_reversal()` row still lists only AU1's undoes and migration, without AG2's two branches (a cancelled proposed visit, a dismissed alert; 0357). The first review missed this too. | Add the four rows (what each checks, `''`, 0357), and extend the reversal row with AG2's branches and 0357. | confirmed |

**For the lead at the merge** (not findings):
- The migrations are 0356 and 0357 here, while `main` now has HR3's 0356 and 0357: the prep renumbers them.
- Whichever of AG1 and AG2 merges second must carry this round's `projects.slot.propose` branch (`state = 'cancelled'` only) in the combined `app.agent_note_reversal()`, as the first review's note says.
- The `en.json` and `copy-lint.config.json` conflicts were resolved without loss. Every key and value of `main`'s `en.json` is kept, the branch keeps its own keys, and no key appears twice. The `keyPattern` is `main`'s plus `openProject|notLate|inHand`.

**Run here** (slot database 54331, fresh, through `heavy.sh`):
- `pnpm test:security`, exit 0:
  - db: 2,845 passed (92 files), with `project-sla-alerts.test.ts` 6 and the `agent:orchestrator` matrix 4;
  - domain: 2,235 passed (150 files), with `orchestrator.test.ts` 13 and the refusal sweep;
  - web: 604 passed and 2 skipped (54 files), with `orchestrator-scan.test.ts` 7.
  - J9's visits race did not flake this run.
- Unit tests:
  - `@shakti/domain` `src/ai/orchestrator`: 43 passed (3 files), the eval and injection sets included;
  - `web` `src/components/schedule` and `src/screens`: 341 passed (46 files).

**Not run or not checked:**
- The journeys (no sign-in in this session). I read `apps/web/e2e/orchestrator.spec.ts`'s four tests and did not run them: a visit approved, then confirmed on the board; the documents approved; the GM approving the alert; the owner marking the notice Not needed, now with its row snapped.
- No Linux baselines are committed for the new card and notice snapshots, so I looked at no screenshot.
- `pnpm build`, `js-budget`, typecheck and lint were not re-run here; the fix report has them green.

## Integration

### Integration prep, 03-12-2026, prep lane (cloud VM, an agent of the lead session, worktree `/home/user/shakti-wt/ag2-orchestrator`, Postgres 54333, app 3033; `integrate.sh` on 54340): blocked on the phone journeys
Took `main` `0e0856ac1` (HR3 #365, #370, J10, VC1) into the branch from `e065da956` (saved in `../ag2-orchestrator-premerge.sha`) with a merge commit, following slice-integration §5: merge commit `d95068943`, pushed.
- **Install:** `pnpm install --offline --frozen-lockfile`: "Lockfile is up to date".
- **Migrations:** `renumber-migrations.mjs origin/main e065da956` moved `0356_ag2_orchestrator` to `0358` and `0357_ag2_orchestrator_rls` to `0359`, journal times `1796316423204` and `1796316429166`, after HR3's 0357 (`1796218360184`). `pnpm db:generate`: "No schema changes, nothing to migrate". `05-database.md`'s AG2 rows now cite 0358 and 0359 (the `project_sla_alerts` catalogue row and the five definer rows, `app.agent_note_reversal()`'s included); HR3's 0356 and 0357 left as they are. `pnpm db:docs` ran after that last edit.
- **How the conflicts were settled:**
  - Joined (`merge-union.py`, each hunk read): `workers/schedules.ts` (`orchestrator-scan` beside HR3's `incentive-close`), `qstash-schedules.test.ts` (both routes, both retries), `check-ins.test.ts` (both margins; both sides had raised the job count 15 to 16, so it is 17) and the command registry (AG2's two beside HR3's nine).
  - `en.json` (`merge-json.py`: no key changed on both sides; every key of `main` kept, the branch's 46 added, none twice) and the copy-lint config (`merge-copylint.py`).
  - By hand: `docs/06-api.md`'s list of schedule targets has both `orchestrator-scan` and `incentive-close`.
  - The migration journal and snapshots and the data documents: `main`'s, then renumbered and regenerated.
  - `packages/domain/src/command/unmasked-fields.test.ts` is `main`'s (#368's) as it is; the branch never changed it.
- **Redefinitions checked against `main`'s latest:**
  - `app.agent_note_reversal()`: `main`'s only definition is AU1's 0321 (no later migration names it). `diff` against 0359's: the two AG2 branches (`projects.slot.propose`, a visit cancelled; `projects.sla.alert`, an alert dismissed) are the only lines added; every line of 0321 is kept, and the grants stand (`create or replace`).
  - `app.platform_only_permissions()`: AG2's migrations do not redefine it, so HR3's 0357 stands; AG2 adds no platform-only key.
  - The checks 0358 drops and adds, each against `main`'s latest definition, nothing of `main`'s missing: `notifications_type_check` and `notification_preferences_type_check` (AU1's 0322, plus `project_step_late`), `notifications_subject_type_check` (0322, plus `project_sla_alert`), `agent_runs_filter_reason_check` (0212, plus `unknown_slot`), `inbox_items_subject_type_check` (0107) and `agent_run_traces_subject_type_check` (0322), each plus `project`. Each also equals the merged schema's snapshot (0359). HR3 changed none of them.
  - J5's and J9's schedule objects: AG2's migrations redefine no function or trigger of `schedule_slots` or J9's booking (its reversal branch only reads `schedule_slots`); the job schedules keep every entry of `main` (17, none twice).
  - #370's `cancelSlot`: `main`'s version kept whole (the merge base already had #370); AG2 adds only its `recordReversal()` for a visit cancelled while still proposed.
  - AG2's four new functions (`app.project_sla_alerts_guard()`, `app.project_sla_alert_record()`, `app.orchestrator_open_steps()`, `app.notice_sla_people()`) have no namesake in `main`'s migrations. Foreign keys: only `project_sla_alerts`' own (to `entities`, `principals`, `project_milestones`, and the composite key to `projects`); `main` altered none of those tables since the branch point.
- **Keys used twice:** none. Checked the command registry (396), `PERMISSION_KEYS` (120), the event catalogue (124), the copy-lint lists, every exported list of `testing/index.ts`, the job schedules and QStash routes (17 each), `en.json` and `js-budget.json` for raw duplicate keys, and the matrix fixture (AG2's `project_sla_alerts` at offset 0x95, used once).
- **Typecheck right after the merge** (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total`.
- **Part 1** (`install lint format copylint generated typecheck`), on `d95068943`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0, `urls_not_on_54340=0`; Prettier "All matched files use Prettier code style!", copy-lint clean, typecheck `12 successful` (none cached). No Prettier finding.
- **Part 2** (`unit`): `=== INTEGRATION PARTIAL (unit)`, `Tasks: 12 successful, 12 total`, none cached:
  - contracts 355 (29 files); db 202 (16 files); domain 3756 (148 files); web 1483 passed, 1 skipped (200 files);
  - ui 107; tokens 146; copy-lint 17; voice 51; voice-agent 36; tally-connector 68 passed, 1 skipped; field 68 (15 suites).
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`, `Tasks: 4 successful, 4 total`, no rerun needed:
  - db 2892 passed (93 files); domain 2278 passed (151 files); web 611 passed, 2 skipped (55 files);
  - `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`): `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`:
  - audit rc=0 (5 moderate, already reviewed and ignored); build rc=0 (`2 successful`, forced, `.env` aside and back); gitleaks rc=0 (23 commits scanned, no leaks found);
  - jsbudget: "Every page is within its budget (112 pages)". The branch does not change `js-budget.json` (no raise to drop, no new page), so no checks file changes.
- **Journeys and Linux baselines.** Each project on a fresh database (`fresh-db.sh shakti-pg-ag2-orchestrator 54333`; `e2e:snap` seeds and migrates), `heavy.sh pnpm --filter web e2e:snap -- --project=<project> --update-snapshots=changed`, then a second fresh database without updating:

  | Project | Update | Verify |
  |---|---|---|
  | desktop-light | 341 passed, 1 skipped (13.9m): 3 changed, 4 new | 341 passed, 1 skipped (13.5m), nothing changed |
  | desktop-dark | 324 passed, 18 skipped (12.7m): 3 changed, 4 new | 324 passed, 18 skipped (12.7m), nothing changed |
  | phone | 323 passed, 1 failed, 18 skipped (11.7m): 3 changed, 4 new | not run: blocked (below) |

  The pictures are in `wip:` commits `3fd20f273`, `d67a7191c` and `4062a283f` (pushed); no "Linux baselines" commit is made while phone is unverified.
- **The pictures that changed** (each opened and measured against its old one), the same three in each project:
  - `agents.spec.ts/admin-agents` (desktop 3000 to 3686 px, phone 5436 to 6312 px): AG2's own. The new section "What Project Orchestrator may do" with its three action types, each "No setting: Shadow", and the Project Orchestrator's row in the table now "No setting: Shadow" where it was "No setting: Suggest" (the slice starts the agent in Shadow).
  - `notifications.spec.ts/notification-settings` (desktop 1690 to 1728 px, phone 2999 to 3036 px): AG2's own. One more kind of notice, "A project step is late", the last row.
  - `visits.spec.ts/visit-book-from-free-times` (same size on desktop, 1 px taller on phone): the dialog's words are unchanged; only the masked blocks of the page behind it moved, since AG2's journey seed puts its nine projects (`JRN/PRJ/2098-99/0081` to `0089`, survey step waiting) in the "waiting for a visit" queue behind the dialog.
  - New in each project: `orchestrator.spec.ts`'s `orchestrator-visit-card`, `orchestrator-documents-card`, `orchestrator-late-card` and `orchestrator-late-notice`.
- **Blocked, outside the merge: J5's phone journey fails with AG2's seed.** `schedule.spec.ts:30` "books a visit from the queue over a named clash, confirms it, and records time away" fails on phone, in the full run (with its retry) and again alone on a fresh database (`e2e:snap -- e2e/schedule.spec.ts --project=phone`, `1 failed, 20 passed`):
  ```
  Test timeout of 60000ms exceeded.
  Error: locator.click: Test timeout of 60000ms exceeded.
    - waiting for getByRole('dialog', { name: 'Book a visit' }).getByRole('button', { name: 'Propose anyway' })
    - <form novalidate="" class="flex flex-col gap-4">…</form> intercepts pointer events
    - <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">…</div> intercepts pointer events
  > 60 |     await form.getByRole('button', { name: 'Propose anyway' }).click();
  ```
  The page behind the dialog lists AG2's nine seeded projects in J5's queue (the failure's page snapshot shows `JRN/PRJ/2098-99/0089`, "Journey orchestrator customer three", with Book a visit). An experiment run (not committed) with `ensureOrchestratorJourneys()` skipped in `e2e/setup/seed.ts`, on a fresh database, got past that click: the test then stopped only at its `schedule-visit-clash` picture (368 by 1008 px against the baseline's 1009, as a check without updating). `main` passed this journey on phone (HR3's re-take: 320 passed). The merge did not cause it: AG2's journey seed puts rows where J5's (and J9's) journeys read, which slice-integration §10 says to avoid. The builder never ran the journeys (fixes 2's report). Not fixed here, as it is the slice's own.
- **For the lead, outside the merge (not changed here):**
  - The seed fix above: seed AG2's journey projects where only its own journeys read them (for instance with no step waiting for a visit on the queue's days, or in a company J5's and J9's queues do not show), then remake the three projects' `visit-book-from-free-times` pictures and run the phone project again, update then verify.
  - `orchestrator-documents-card` shows "Step Survey" twice: the input's `stepKey` summary row and `ProjectFacts`' own step row (`apps/web/src/components/agents/inbox-screen.tsx`, the summary map and `ProjectFacts()`); the baselines record it as it is.
- **Tree** before this entry (`4062a283f`): `6560f45aa10574f1cbbc3105789a2f953e9c8e68`.

### Integration prep continued, 04-12-2026, the seed fixed (same lane and worktree, Postgres 54333, app 3033): prepped
`main` was not merged again; the branch is still on `0e0856ac1`, migrations 0358 and 0359.
- **The seed change** (`4f703c909`; the lead's second option, since AG2's journey needs company 1's Project Manager, Field Engineer and approved `documents_requested` template). J5's queue is not by day: it lists every project of the company in progress whose current step has no live visit (`scheduleQueueQuery()`), so a project kept out of it needs a visit on its current step. `e2e/setup/orchestrator.ts` now seeds **one project per journey project (three, not nine)**, `JRN/PRJ/2098-99/0081` to `0083`, made twenty days ago, whose survey already has a visit **proposed** by the Project Manager (the journey's day, 14:00 to 15:00, the Field Engineer). That keeps it out of every visit queue, and it leaves the step's clock running, because the clock counts only confirmed visits (`confirmedVisits()`). The Orchestrator's three suggestions are about that one project: the **installation's** visit (10:00 to 12:00 on the journey's day; any open step may take a visit, `requireOpenStep()`), the survey's papers, and the late survey's alert. `ORCHESTRATOR_JOURNEY` in `e2e/support/users.ts` has one `project` list in place of three; no journey person was added. `orchestrator.spec.ts` finds each card by the project and its heading, the visit card shows "Installation", and the documents case ends with that card gone. Checks: `heavy.sh pnpm --filter web typecheck` exit 0; `heavy.sh pnpm exec eslint apps/web/e2e --max-warnings 0` exit 0; Prettier on the three files. Only e2e files changed, so no `integrate.sh` part was rerun.
- **Journeys and Linux baselines.** In each project, on fresh databases (`fresh-db.sh shakti-pg-ag2-orchestrator 54333` before every run), the steps were:
  - `orchestrator.spec.ts` alone with `--update-snapshots=all`, since a changed project number or step word stays under the 300-pixel allowance of `changed`;
  - then the full project with `--update-snapshots=changed`;
  - then the full project without updating.

  Desktop-light ran the full update first and its four AG2 pictures afterwards, also on a fresh database.

  | Project | AG2's spec, `all` | Update (`changed`) | Verify |
  |---|---|---|---|
  | desktop-light | 23 passed: `orchestrator-late-notice` remade (the other three already remade) | 341 passed, 1 skipped (12.7m): 3 AG2 pictures and `visit-book-from-free-times` | 341 passed, 1 skipped (13.4m), nothing changed |
  | desktop-dark | 23 passed: the four AG2 pictures remade | 324 passed, 18 skipped (12.1m): `visit-book-from-free-times` only (taken back to `main`'s, below) | 324 passed, 18 skipped (12.3m), nothing changed |
  | phone | 23 passed: the four AG2 pictures remade | 324 passed, 18 skipped (10.9m): nothing | 324 passed, 18 skipped (10.0m), nothing changed |

  **J5's `schedule.spec.ts:30` passes on phone** in the full update (10.2s) and the full verify (9.9s); no journey failed in any run.
- **The pictures, against `main`, in each project** (each opened):
  - `admin-agents` and `notification-settings`: changed as the first entry says (AG2's agent section with the agent in Shadow; the notice kind "A project step is late").
  - `orchestrator.spec.ts`'s four pictures, new: the visit card (step "Installation", project `0081`/`0082`/`0083`), the documents card and the late card (now the same project's number), and the late notice (the same number).
  - `visit-book-from-free-times`: **`main`'s picture again** in all three. With no AG2 project in the queue, desktop-light's new capture is identical to `main`'s. Desktop-dark's differs from `main`'s by 121 pixels of text smoothing in the form's boxes, and phone's stays within the allowance, so `main`'s files were taken back, and both verifies passed against them.
- **Seen, not changed:** a second run of `orchestrator.spec.ts` on a database the first had used finds two late notices for the same project, since the seed does not remove an earlier run's notices; every run here and in CI is on a fresh database. The documents card's doubled "Step Survey" row (the first entry) is unchanged.
- **Commits:** the seed fix `4f703c909`; the pictures in `537d93345`, `7e925a21f` and `a3dc53593`, named by `0efb5152a` ("test(e2e): ag2-orchestrator's Linux baselines").
- **Final tree** before this entry (`0efb5152a`): `1bc28cb10aeb6145a8b95e55af60cc1deeacb1f8`.

### Integration prep (ahead), 04-12-2026, prep lane on a seat (cloud VM, worktree `/home/user/shakti-wt/ag2-ahead`, branch `prep/ag2-orchestrator`, Postgres 54331, app 3031; `integrate.sh` on 54340): blocked on js-budget
Ahead-prep on J11's head and #378 (the chain HP1 → J11 → #378 → AG2), from the slice's head `46ec48a92` (saved in `../ag2-ahead-premerge.sha`), following slice-integration §5. The journeys and baselines were not run: the prep stops at the budget, as the lane's note says.
- **Merged commits:**
  - `main` `a00bdfd26` (J8, AG1, FN6, F3, DP1 #375): merge commit `80eb86055`;
  - `origin/feat/j11-handover-cmc` `564cac306` (J11 #379 on HP1's prep head): merge commit `11072dc98`;
  - `origin/fix/quote-link-names` `ec92b7463` (#378, no conflict, no migration): merge commit `8c460337c`.
- **Install:** `pnpm install --offline --frozen-lockfile` after each merge: "Lockfile is up to date".
- **Migrations:** renumbered after `main` (`0358`/`0359` to `0373`/`0374`), then after J11's last with `renumber-migrations.mjs origin/feat/j11-handover-cmc 46ec48a92`: `0358_ag2_orchestrator` to **`0382_ag2_orchestrator`** and `0359_ag2_orchestrator_rls` to **`0383_ag2_orchestrator_rls`**, journal times `1796316423204` and `1796316429166`, after J11's 0381 (`1796293522196`). The first renumbering's `0373_ag2_*` and `0374_ag2_*` files were left behind and removed. `pnpm db:generate`: "No schema changes, nothing to migrate". `05-database.md`'s AG2 rows cite 0382 and 0383; `pnpm db:docs` ran after the last edit.
- **How the conflicts were settled:**
  - `main`:
    - `merge-union.py`, each hunk read: `users.ts`, `screens/audit.ts`, `contract-values.ts`, the events registry, the command registry, `contracts/projects/index.ts`, `contracts/agents.ts`, `ai/action-types.ts`, `ai/reversals.ts`, `inbox-screen.tsx`.
    - `merge-json.py` on `en.json` (no key changed on both sides) and `merge-copylint.py`.
    - By hand: `activity-details.tsx` (DP1's three privacy groups and AG2's `slaDismissReason`), `client-namespaces.ts` (`/inbox` takes AG1's `holds` and `quotes` and AG2's `documents`), `screens/agents.ts` (AG1's and AG2's action types, fields and summary names), the `agent_runs` filter-reason check in the schema (AG1's six reasons, then `unknown_slot`, the same order in `AGENT_FILTER_REASONS` and `contract-values.ts`), `05-database.md` (`app.agent_note_reversal()`'s row names AG1's quote withdrawn beside AG2's two cases), `07-security.md` (`main`'s `agent:sizing` row, AG2's `agent:orchestrator` row).
    - Taken from `main`: the three `admin-agents` pictures, the journal and snapshots, and the data documents (all remade later).
  - J11:
    - `merge-union.py`: `audit.ts`, `notices.ts`, `notify-event.ts`, `contracts/notifications.ts`, `contracts/projects/index.ts`, the command registry, `notify.ts`.
    - `merge-json.py` on `en.json` (no key changed on both sides). For the copy-lint config, a scratch copy of `merge-copylint.py` with the J11 marker; the tool is unchanged.
    - By hand: the schema's notice types (J11's list, then `project_step_late`) and subjects (HP1's `feedback`, then `project_sla_alert`); `05-database.md` (AG2's `project_sla_alerts` row beside J11's `project_handovers` and built `cmc_register` rows).
    - The workshop pack: J11's item keeps **PROJ-5**, and AG2's "How long a project step may wait" becomes **PROJ-6**, with its answer-table row. `exit-gate-actions.md` names PROJ-6, and `agent-defaults.ts`' comment says PROJ-6.
    - J11's three `notification-settings` pictures and its journal and snapshots were taken (all remade later).
- **Redefinitions, each against the latest body on J11's head:**
  - `app.agent_note_reversal()`: the latest was AG1's 0361 (AU1's 0321 plus `sales.quote.create`, a quote withdrawn). AG2's 0383 lacked AG1's case and now has it. `diff` against 0361 shows only AG2's two cases added (`projects.slot.propose`, `projects.sla.alert`). The grants stand (`create or replace`; 0361's revoke and grant are unchanged).
  - `app.notice_sla_people()`, `app.project_sla_alert_record()`, `app.project_sla_alerts_guard()`, `app.orchestrator_open_steps()`: defined only in 0383; J11's, HP1's, DP1's and `main`'s migrations have no namesake. 0383 is unchanged apart from the reversal case.
  - The checks 0382 drops and adds, rewritten from the merged schema's snapshot (0383), each a superset of the latest definition before it:
    - `agent_runs_filter_reason_check`: AG1's 0360, plus `unknown_slot` (AG1's six were missing);
    - `notifications_type_check` and `notification_preferences_type_check`: J11's 0379, plus `project_step_late` (HP1's `feedback_received` and J11's `cmc_year_due` and `cmc_ending` were missing);
    - `notifications_subject_type_check`: HP1's 0373, plus `project_sla_alert` (HP1's `feedback` was missing);
    - `inbox_items_subject_type_check` (0107) and `agent_run_traces_subject_type_check` (0322): each plus `project`, unchanged.
  - Foreign keys: only `project_sla_alerts`' own; AG2 redefines no other key. `app.platform_only_permissions()` is not redefined, and AG2 adds no permission key.
- **Keys used twice, no conflict marker:**
  - The events registry had `projects.project.milestone_completed` twice (AG2's Orchestrator and J11's `projectInstalled`), so only J11's would have run. Now one entry runs both, J11's first through `Promise.allSettled`, then the Orchestrator, then rethrows J11's failure; both are safe to repeat. This is the pattern of `sales.order.confirmed`.
  - `catalogue.test.ts`'s subscribed list had the same type twice; found by part 2, and one entry is kept (`b5b40869d`).
  - No duplicates in the command registry (424), the reversals (7), `audit.ts`'s field kinds (577), the event catalogue (130), the journey users (18), the testing lists (`ENTITY_TABLES` 158 and the rest) or the journey project numbers. AG2's `JRN/PRJ/2098-99/0081` to `0083` clash with none: J11 uses 0191 to 0193, F3 0161 to 0163, J8 0181 to 0183. AG2 adds no menu item, so HP1's help test needs no help file.
- **Typecheck right after the merges** (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total`.
- **Part 1** (`install lint format copylint generated typecheck`), on `fbdd2ec46`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`. Every step rc=0, `urls_not_on_54340=0`. Prettier: "All matched files use Prettier code style!"; copy-lint clean; generated "No schema changes"; typecheck `12 successful`, 0 cached. No Prettier finding.
- **Part 2** (`unit`):
  - The first run, `=== INTEGRATION FAILED`, was the duplicate in `catalogue.test.ts` above; field stopped with it.
  - After `b5b40869d`: `=== INTEGRATION PARTIAL (unit)`, `Tasks: 12 successful, 12 total`, 0 cached:
    - contracts 355 (29 files); db 207 (16); domain 3960 (158); web 1525 passed, 1 skipped (209);
    - ui 107; tokens 146; copy-lint 20; voice 51; voice-agent 36; tally-connector 68 passed, 1 skipped; field 91 (19 suites).
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`, `Tasks: 4 successful, 4 total`:
  - db 3079 passed (98 files); domain 2411 passed (159 files); web 634 passed, 2 skipped (59 files);
  - `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`): `=== INTEGRATION FAILED`, only because of jsbudget:
  - audit rc=0 (5 moderate, already reviewed and ignored); build rc=0 (`2 successful`, 0 cached); gitleaks rc=0 (122 commits scanned, no leaks found);
  - jsbudget rc=1, 120 pages, two over:
    ```
    - /catalogue loads 256.1 kB of JavaScript (gzip), over its budget of 256 kB
    - /inbox loads 206.8 kB of JavaScript (gzip), over its budget of 206 kB
    ```
    | Page | Chunks | Raw kB | Gzip kB | Budget (J11's head) | J11's prep measure |
    |---|---|---|---|---|---|
    | `/inbox` | 18 | 668.6 | 206.8 | 206 | 206.0 |
    | `/catalogue` | 21 | 821.2 | 256.1 | 256 | 256.0 |

    `/inbox` is the only page that grew by 0.3 kB or more over J11's prep (+0.8 kB). That is AG2's own inbox cards: the visit, documents and late-step panels, with the `documents` namespace. `/catalogue` is +0.1 kB on a page AG2 does not touch. Within 0.3 kB of their budgets but passing: `/duplicates` 203.0 of 203, `/admin/integrations` 251.9 of 252, `/admin/users` 245.9 of 246, `/projects/cmc` 218.9 of 219, and five others at 0.1 to 0.2 kB under.
- **Blocked:** `js-budget.json` is not raised here (the lead raises it). The journeys and the Linux baselines (`fresh-db.sh shakti-pg-ag2-ahead 54331`, then `e2e:snap` per project) were not started.
- **Commits:** `80eb86055`, `11072dc98` and `8c460337c` (the three merges), `fbdd2ec46` (the redefinitions and the shared worker), `b5b40869d` (the catalogue test), all pushed to `prep/ag2-orchestrator`.
- **Final tree** before this entry (`b5b40869d`): `940ed390fad84e487972e69183fb0df9537e03c0`.

### Integration prep (ahead) continued, 04-12-2026, the budgets raised (same lane and worktree, Postgres 54331, app 3031): ahead-prepped
No new merge: the branch still holds the three merges above, `80eb86055` (`main` `a00bdfd26`), `11072dc98` (J11 `564cac306`) and `8c460337c` (#378 `ec92b7463`). Migrations are 0382 and 0383. The lead raised the two budgets in `b9036e0bb` (`/inbox` to 207 kB, `/catalogue` to 257 kB, each with its measure).
- **Part 4 again** (`audit build jsbudget gitleaks`), on `b9036e0bb`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`:
  - audit rc=0 (5 moderate, already reviewed and ignored); build rc=0 (`2 successful`, 0 cached);
  - jsbudget rc=0, "Every page is within its budget (120 pages)": `/inbox` 206.8 of 207, `/catalogue` 256.1 of 257;
  - gitleaks rc=0 (125 commits scanned, no leaks found).
- **Journeys and Linux baselines.** AG2's own pictures were deleted first in each project so they would be written afresh: `admin-agents`, `notification-settings` and `orchestrator.spec.ts`'s four. Then, per project:
  - `fresh-db.sh shakti-pg-ag2-ahead 54331`, then `heavy.sh pnpm --filter web e2e:snap -- --project=<project> --update-snapshots=changed`;
  - then `fresh-db.sh` again and the same run without updating.

  | Project | Update | Verify |
  |---|---|---|
  | desktop-light | 377 passed, 2 skipped (15.6m): 6 written afresh, 1 changed | 377 passed, 2 skipped (15.6m), nothing written |
  | desktop-dark | 358 passed, 21 skipped (15.0m): 6 written afresh, 1 changed | 358 passed, 21 skipped (14.3m), nothing written |
  | phone | 359 passed, 20 skipped (12.5m): 6 written afresh, 1 changed | 359 passed, 20 skipped (12.6m), nothing written |

  No journey failed or was flaky in any run. **`procurement.spec.ts:33` passed** in all six runs (#378 is in the branch).
- **The pictures, each opened and measured against the one on J11's head:**
  - `agents.spec.ts/admin-agents` (desktop 3266 to 3952 px, phone 5772 to 6648 px): AG2's own. The section "What Project Orchestrator may do" has its three action types: propose a site visit, ask for missing documents, tell a project manager a step is late. Each is "No setting: Shadow". It sits below AG1's "What Sizing and Quote may do". The Project Orchestrator's row reads "No setting: Shadow".
  - `notifications.spec.ts/notification-settings` (desktop 1804 to 1842 px, phone 3170 to 3207 px): AG2's own. One more kind of notice, "A project step is late", sits after the e-way bill rows and before J11's two maintenance rows.
  - `orchestrator.spec.ts`: written afresh, and they match the earlier prep's pictures. Each project shows its own project number (`0081`, `0082`, `0083`) and the visit card shows "Installation". The rewritten files differ from the old ones only by 7 to 14 pixels of anti-aliasing along one edge; `orchestrator-late-notice` is identical, and so is desktop-light's documents card.
  - **`projects.spec.ts/projects-engineer`, changed in all three: a merge effect (F3 with AG2).**
    - What it shows: the Field Engineer's project list now leads with AG2's journey project of that run (`JRN/PRJ/2098-99/0081` "Journey orchestrator customer one" on desktop-light, `0082` on desktop-dark, `0083` on phone), above F3's 0161 to 0163 and J1's 0011 to 0013. Desktop stays 800 px tall; phone grows from 2158 to 2414 px.
    - Why: AG2's journey confirms the visit it approved, and the visit's engineer is the seeded Field Engineer. Since F3 (`main`), confirming a visit puts its engineer on the project (`app.slot_assign_people()`, 0365), so `app.project_is_mine()` shows him the project. On AG2's earlier base, before F3, it did not.
    - The risk: the picture depends on `orchestrator.spec.ts`'s first test running before `projects.spec.ts`'s engineer test. Both projects' runs here and both verifies, on two workers, had that order (`orchestrator` sorts before `projects`). The lead may prefer that AG2's journey use another engineer, or that J1's picture take only its own rows, so that CI's timing cannot change it. I did not change either.
- **Commits:** the pictures in `b1e56c5b9` (desktop-light) and `f06b4936c` (desktop-dark), and the phone pictures in `ac6f8d149` ("test(e2e): ag2-orchestrator's Linux baselines").
- **Final tree** before this entry (`ac6f8d149`): `c29378760b0008089719ae2de3667d19339f0f7f`.
