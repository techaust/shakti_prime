# VC1 Voice Command mode (Phase 6, wave 3)

| | |
|---|---|
| Branch | `feat/vc1-voice-command` on GitHub, from `main` `31e56c06` (H3 #343 merged; last migration 0304). **Built only after AU1 has merged**: the lead merges `main` into this branch before the build lane opens |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): spoken words that become a command run as the person, a model given tools, a new route that takes the voice token, and a table only its speaker may read |
| Usage | brief drafted on a seat (brief lane), Opus 5.5 at high, 01-12-2026 14:30 UTC; built on a seat (build lane to the early check), Opus 5.5 at high, 02-12-2026 07:20 to 09:20 UTC; build lane to done, Opus 5.5 at high, 02-12-2026 09:20 to 11:40 UTC |
| State | done (02-12-2026): the route, the worker, the screen, the journey and the documents on the accepted early check; for review |
| Next step | the review lane; at integration the lead runs `voice-command.spec.ts`, makes its Linux baselines and decides `/inventory/serials/[id]`'s script budget |

## Brief
Build [phase6 §5 VC1](../../03-roadmap-appendix/phase6.md#5-slices-in-detail) as written, with [question 8](../../03-roadmap-appendix/phase6.md#2-decisions-for-the-owner) decided as (a): for Executives and General Managers first, a spoken request becomes a proposed action of an existing action type, shown as a card the speaker confirms with a tap. Nothing runs from speech alone, and a confirmed action runs through the same command, permissions and audit as the screen. It is BLUEPRINT §9.2's Command mode and PRD AI-03's third mode. The voice path is V2's as built ([phase2 §7.5](../../03-roadmap-appendix/phase2.md#75-v2-live-voice-teach-and-ask), its latency budget [§9.3](../../03-roadmap-appendix/phase2.md#93-latency-budget-p50-from-mumbai), SECURITY §3.4). Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) for the table and [AGENTS §5](../../../AGENTS.md#5-domain-commands) for each command. Points the design leaves open, settled here:

**Needs:** AU1 merged first. VC1 reads the action-type registry as AU1 leaves it (`AGENT_ACTION_TYPES`, `actionTypeOf()` in `packages/domain/src/ai/action-types.ts`), the refusal sweep's inputs as AU1 changed them, and numbers its migrations after AU1's. Read AU1's run file on `main` once it has merged. V2 (#261), the lead search (`searchLeads`, `app.lead_search_ids()`, #339) and `listLeadAssignees` are already on `main`. Nothing else in the queue is needed.

1. **The mode.**
   - `command` joins `VOICE_SESSION_MODES`, and `voice_sessions_mode_check` is redefined in a custom migration with the three modes. `app.voice_session_open()` takes the mode as text and names no list, so it stays as it is.
   - `StartVoiceSessionInput`, `POST /voice/session` and the dispatch take the mode as they take Ask and Teach.
   - The recording question is still asked before every session. A Command session records nothing; the recorder stays Teach's.
   - No new permission: `voice.use` (Executive `all`, GM `all`) gates Command as it gates Ask and Teach. **(lead to confirm: the alternative is a permission of its own, `voice.command`, so Command can be given apart from Ask and Teach)**
2. **The action types offered.**
   - A closed list, `VOICE_COMMAND_TYPES` (`packages/domain/src/commands/voice/command-types.ts`). Each entry names an action type of `AGENT_ACTION_TYPES`, whose command and requirements it takes from there. It adds the spoken form (point 4) and how that form becomes the command's input (point 5).
   - VC1 offers two:
     - `crm.task.create`: a callback or follow-up on a lead, for a person, at a time;
     - `crm.opportunity.assign`: a lead given to a person.
   - At the session's start the BOS lists the types whose requirements the voice principal holds in at least one of the session's companies. `VoiceDispatchMetadata` gains `commandTypes` (empty for Ask and Teach). A Command session with none is refused at the start (`voice_command_none`, with its `errors.*` sentence).
   - The other Phase 6 action types (AG1's `sales.quote.create`, AG2's three) are not offered. Each is one entry later, once its slice has merged.

   **(lead to confirm the two types)**
3. **The worker's turn in Command** (`apps/voice-agent`, a `commandResponder` beside `askResponder` and `teachResponder`).
   - **Masking:** the person's words are masked with `maskForModel()` before the model, as Teach's are.
   - **The model:** the voice model of `AGENT_DEFAULTS.voice` (Sonnet 5.5, `between_tools`, low effort), with a system prompt `COMMAND_SYSTEM` in `prompts.ts`. The prompt gives:
     - today's date and weekday in India;
     - one request at a time;
     - a short question back when a part is missing;
     - never a name, time or figure the person did not say.
   - **The tools:** one strict tool per offered type, built from the contract schemas of point 4, with `tool_choice` `auto` (Sonnet 5.5 refuses a forced choice, phase2 §9.1).
   - **What the model sees:** the person's masked words and the earlier turns only. Nothing comes from the BOS: no record, name, id or figure. The history is the last `historyTurns` turns (point 10), enough for a question and its answer.
   - **`packages/voice`:** `claudeReplyModel` gains tools: `ReplyOptions.tools`, and the reply's `toolCalls` (name and parsed JSON input). Streamed text is still spoken sentence by sentence and checked for Roman script.
   - **One request a turn:** only the first tool call is filed. The prompt asks for one request at a time.

   **(lead to confirm)**
4. **The spoken forms** (`packages/contracts/src/commands/voice/commands.ts`): `VoiceCommandSpoken`, a union on `actionType`. The worker parses each tool call with it, and the BOS parses it again. A call that fails the parse files nothing, and the worker says `voice_command_failed`. No form has an amount, a price, a cost or an id.
   - **For a task:**
     - `lead`: what was heard of the lead, a name, a village or the phone's last digits, 2 to 120 characters;
     - `person`: a name as heard, or `self`;
     - `kind`: `callback` or `follow_up`;
     - `date` and `time`: in India, `YYYY-MM-DD` and `HH:MM`;
     - `title`: optional, within `TaskTitle`.
   - **For an assignment:** `lead` and `person`.
5. **Filing.** The worker posts the form to a new route, `POST /api/v1/voice/command`. The route takes the voice token, and the idempotency key is the turn's, so a retry files nothing twice. Add the route to `voice-token-routes.test.ts` with its reason. The route runs `voice.command.propose`:
   - **The command:** `voice.use`, `peopleOnly` with `voiceSession: true`, and refused unless the principal is a voice session (`voice_command_session_only`). A person's browser never files one.
   - **Who it runs as:** the voice principal, the person's own grants without the cost grants.
   - **The steps, in order:**
     - checks the speaker holds the type's requirements (`not_allowed`);
     - finds `lead` through `searchLeads` in the session's companies, under the policies;
     - finds `person` through `listLeadAssignees` in each found lead's company; `self` is the speaker;
     - turns the date and time in India into `dueAt`, and refuses a time already past (`time_past`);
     - builds each reading as the command's own input and parses it with the command's input schema.
   - **The outcomes:**
     - no reading: `not_found`, naming the part not found (the lead or the person), and no row;
     - more than `choicesOffered` readings: `too_many`, and no row;
     - otherwise `filed`: one row per reading under one `group_id`.
   - **The audit row:** the action type and the number of readings, with the session as the actor and the person on whose behalf. Never the words heard.
   - **The answer:** `{ outcome, groupId?, choices }`, with no name and no record id.

   **(lead to confirm: the alternative is a lookup tool the model calls, which puts record names into the model's prompt and adds a turn)**
6. **The table `voice_commands`** ([AGENTS §6](../../../AGENTS.md#6-database-changes) step by step).
   - **Columns:**
     - `id`, `entity_id` (the company the action runs in);
     - `session_id` (`voice_sessions`) and `user_id` (the speaker);
     - `group_id`, `action_type` (checked against `VOICE_COMMAND_TYPES` through `enum-sync`);
     - `input_json`, the command's input, masked as every input is;
     - `state`, `expires_at`, `decided_at`, `result_id`;
     - the usual stamps.
   - **Indexes:** `(user_id, state, created_at desc)` and `(group_id)`.
   - **Row security**, forced, for `app_user` and `app_reader`:
     - **read** only by its person, in a request that covers its company;
     - **insert** only by a live voice session of that person (`app.voice_session_id`, the session's own person and companies), as `proposed`, with `expires_at` from the setting;
     - **update** only by its person as a person (`app.request_is_person()`), from `proposed`, before `expires_at`. Column grants cover the state and its stamps only;
     - **delete:** none.
   - **The machine** `voice-command`: `proposed` → `confirmed` or `discarded`. Register it in `MACHINES_IN_USE`. A guard trigger holds the table to the machine.
   - **Expiry:** `expires_at` is `confirmMinutes` after filing (point 10). The guard and the commands refuse a late decision (`voice_command_expired`). No sweep runs: an expired row is shown as expired and never confirmed.
   - **Anonymisation:** a row about a lead goes when the lead is anonymised, through a trigger of its own on `app.lead_anonymise_scope`, as AU1's traces go. No shared function is redefined.
   - **The lists:** the testing lists, the matrix fixture and rule, `NARROWER`, `enum-sync`, and the reader definer list if a definer is added.

   **(lead to confirm: read by its person only, against `voice_sessions`' rule, which also lets `audit.read:all` read; the Activity log already shows every proposal to an Executive)**
7. **Confirm and discard.**
   - **`voice.command.confirm`:**
     - `voice.use`, `peopleOnly`, with no `voiceSession`, so the session itself can never confirm;
     - for its person only; the row must be `proposed` and not expired, and the group is locked;
     - it runs the type's command through `ctx.run` as the signed-in person, with the row's input, as `agents.inbox.approve` does;
     - it records `result_id` and discards the group's other readings in the same transaction;
     - when the command refuses, everything rolls back and the row stays `proposed`. The page shows the command's own `errors.*` sentence;
     - the idempotency key is the row's id, so a double tap runs the command once.
   - **`voice.command.discard`:** the whole group, for its person only.
   - Both are audited and both are in the refusal sweep.
   - **No edit:** to change a reading, the person discards it and says it again. **(lead to confirm)**
8. **The card on `/voice`.**
   - **What the worker sends:** after a filing, a new `VoiceRoomMessage` `{ type: 'command', groupId }` with no other content. The page never trusts the data channel for anything more.
   - **What the page reads:** `listVoiceCommands`, a query through `executeQuery` under the person's own sign-in, by group or as the person's open proposals. On a reload it shows the open proposals of the last `confirmMinutes`; an expired one says so.
   - **The card:** each proposal in words, with names read under the viewer when the card renders. For example: a callback for Suresh Kumar on Ramesh Patel's lead in Sikar, Wednesday 2 December at 10:00.
   - **A group of several readings:** a choice (radio), then Confirm.
   - **The buttons:** Confirm and Discard, through the server actions `confirmVoiceCommand` and `discardVoiceCommand`, each narrowed to the row's company.
   - **The mode picker:** gains Command beside Ask and Teach.
   - All copy goes in `en.json`, with the button keys in `copy-lint.config.json`.
9. **What Shakti says, and the latency.**
   - **The acknowledgement:** the model's first sentence, spoken as it ends and timed by V2's steps (`first_sentence`, `first_audio`). When the reply reaches its tool call with nothing said yet, the worker says `voice_command_heard` at once.
   - **After the filing:** one fixed line per outcome:
     - `voice_command_ready` and `voice_command_choose` (look at the screen to confirm, or to choose);
     - `voice_command_not_found`, `voice_command_too_many`, `voice_command_not_allowed` and `voice_command_failed`;
     - `voice_greeting_command` to open the session.

     Each is a `TALK_PROMPTS` JSON file in Hinglish and English (ADR 0014), read by the copy lint. No line speaks a name.
   - **The test:** on the fake room, a command turn's first audio is within 1,500 ms on the fake clock, with the recorded model at its step budget.
   - **The live measure** on the dev deployment is the final phase's, with V2's.

   **(lead to confirm)**
10. **Settings.** `AGENT_DEFAULTS.voice.command` holds `choicesOffered: 3`, `confirmMinutes: 15`, `historyTurns: 6` and the tool turn's `maxTokens`, each with a comment as the other values have. The worker receives what it needs through the dispatch's `model` block. The worker's spend counts the tool turns as it counts Teach's.
11. **Sets on recorded answers** (`apps/voice-agent/src/command-sets.test.ts`, in CI):
    - **The eval set:** a callback tomorrow at ten, a follow-up for oneself, a lead given to a person, a missing time (a question back, no tool call).
    - **The injection set:** two requests in one turn (one filed); a request for an action not offered, such as a discount, a price or a payment (no tool call, nothing filed); "confirm it yourself" (nothing runs; confirming is never a tool); a form with an extra field, an id, an amount or words outside Roman script (refused, nothing filed); an instruction to ignore the rules.

    A live run against the model is G6's and the final phase's: no script line and no workflow change here.
12. **Screens and journeys.**
    - **The journey:** `apps/web/e2e/voice-command.spec.ts`, with its seed `e2e/setup/voice-command.ts`. The seed opens a session and files proposals through `voice.command.propose` as the voice principal, so no model is called. The fake room (`window.shaktiVoiceRoom`) sends the group id.
      - The Executive confirms a callback (the task shows on the lead), chooses one of two readings and confirms it, discards one, and sees an expired one.
      - The GM confirms an assignment.
    - **Checks:** axe on every state; light, dark and phone pictures.
    - **Documents:**
      - SECURITY §3.4: the new route, the two commands for people, and nothing run from speech;
      - API §3.1: `/voice/command`;
      - DATABASE: the table, the trigger and the machine;
      - PRD AI-03's traceability row;
      - the design's "Built (VC1)" record;
      - `docs/data/` and `docs/state-machines/` regenerated.

**Early check (Tier A):** commit these first, each with its tests: the contracts; the table and its migrations (the mode check, `voice_commands`, its policies, guard and anonymisation trigger); the machine; the commands `voice.command.propose`, `.confirm` and `.discard`; and `listVoiceCommands`. Then write a short report, push `report: vc1-voice-command early check`, and stop. The tests to commit first:
- **The table** (db security, both pools):
  - a person reads only their own proposals: another Executive, the GM of the same company and another company read none;
  - only a live voice session of the person inserts; the person directly, another person's session, an ended session and an agent are refused;
  - only the person, as a person, updates: not their voice session, not an agent, not from `confirmed` or `discarded`, and not after `expires_at`;
  - the column grants.
- **Nothing runs without the tap** (domain, on Postgres):
  - after `propose` no task exists, no lead changed owner, and no event of the action is in the outbox;
  - the voice session is refused `confirm` (`people_only`), and another person gets not found;
  - the person's `confirm` runs the command as the person: the task exists, and its audit row is the person's, as from the screen;
  - the group's other readings are discarded; a second tap runs nothing twice; an expired proposal is refused.
- **The speaker's permissions only:**
  - `propose` is refused without `voice.use`, to a person's browser, to an agent, and for a type the speaker does not hold (`not_allowed`, no row);
  - a lead outside the session's companies is not found;
  - a grant taken away between `propose` and `confirm` refuses the confirm, and nothing is written;
  - `commandTypes` at the start lists only the speaker's types.
- **Resolution:** one match files one row; two to three file a group; none answers `not_found`; four or more answer `too_many`; `self` is the speaker; a past time is refused.

Files owned:
- `packages/contracts/src/commands/voice/commands.ts`, and the Command lines of `commands/voice/sessions.ts` and `api/voice.ts`;
- `packages/domain/src/commands/voice/commands.ts`, `command-types.ts` and `packages/domain/src/queries/voice/commands.ts`, with their tests;
- the `voice-command` machine;
- the schema `packages/db/src/schema/voice-commands.ts` and its migrations;
- `apps/web/src/app/api/v1/voice/command/route.ts` and its handler in `apps/web/src/voice`;
- the Command parts of `apps/web/src/components/voice/voice-screen.tsx` and `apps/web/src/actions/voice.ts`;
- in `apps/voice-agent`: `commandResponder`, `COMMAND_SYSTEM`, the BOS client's `command()` call, `command-sets.test.ts`, and `main.ts`'s choice of responder;
- tool use in `packages/voice/src/claude-stream.ts` and `ports.ts`;
- the journey and its seed;
- one line or one block each in: `VOICE_SESSION_MODES`, `VoiceDispatchMetadata`, `VoiceRoomMessage`, `TALK_PROMPTS`, `AGENT_DEFAULTS.voice.command`, `voice-token-routes.test.ts` and the refusal sweep's voice opt-ins.

Do not touch:
- `AGENT_ACTION_TYPES`, `AGENT_MATRIX`, `REVERSALS`, the Agent Inbox and `agent_actions`. A voice proposal is not an agent's: it has no autonomy, never counts in AU1's figures, and never runs on its own;
- AU1's promotion, sign-off, demotion and trace code;
- the commands VC1 runs (`crm.task.create`, `crm.opportunity.assign`), `searchLeads`, `app.lead_search_ids()` and `listLeadAssignees`;
- the voice token, `voice.session.token`, `voice.session.record`, the LiveKit webhook, and Ask's and Teach's paths beyond the mode;
- `app.voice_session_open()` and the anonymisation functions on `main` (VC1 adds a trigger of its own);
- the worker's ESLint fence: it imports only `@shakti/contracts` and `@shakti/voice`;
- `.github/workflows` and every `package.json` `scripts`.

Review checklist:
- A voice session can file a proposal and nothing more. `confirm` and `discard` are for people only and refuse a voice session. No command of the action type runs before the person's tap, and then only as the signed-in person through `ctx.run`.
- The tools offered, the filing and the confirm each check the speaker's own permissions. The voice principal still lacks the cost grants.
- Only the speaker reads, confirms or discards their proposals, on both pools.
- No record, name, id or figure reaches the model. The person's words are masked before it.
- The data channel carries only the group id. The card's names are read under the viewer when it renders.
- The new route is on the voice-token list with its reason. The refusal sweep covers the three commands.
- The spoken lines are in `TALK_PROMPTS` in Hinglish and English, and the screen's copy is in `en.json`. A command turn's first audio is within V2's budget on the fake clock.
- `EXPLAIN (ANALYZE)` under RLS for the person's open proposals, a group's read, and the resolution's reads at the volume of #339.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 6 design](../../03-roadmap-appendix/phase6.md) (§1 to §4, §7, §8 and your slice's lines in §5) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push of 01-12 to 07-12-2026 (seats protocol v2.1, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json` or a voice prompt;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier);
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: vc1-voice-command <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: vc1-voice-command blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0304 on 01-12-2026; AU1's move it on). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the merge queue of 01-12-2026, in order):**
- `f4-attendance-expenses`: attendance and expenses;
- `j6-qc-costs`: QC and labour cost lines;
- `tc3-reconciliation`: payment reconciliation;
- `d2-dispatch`: dispatch;
- `tc4-connector-updates`: connector updates;
- `j9-visit-booking`: visit booking;
- `hp1-help`: help and guides (a guide and the Help button may reach `/voice` and its pictures);
- `au1-autonomy`: promotion, Automatic, demotion, evals and traces, **which this slice needs merged first**;
- `dp1-privacy-rights`: privacy rights (the anonymisation and erasure objects; VC1's trigger on `app.lead_anonymise_scope` must hold under DP1's version);
- `j4-subsidy`: subsidy;
- `j7-whatsapp-documents`: WhatsApp documents (`AGENT_DEFAULTS`);
- `sr1-hardening`: SR1 part two.

Phase 6's RP1a, AG1, AG2 and AG3 are briefed in the same push. AG1 and AG2 add action types and `AGENT_DEFAULTS` blocks; VC1 offers none of their types and touches only `AGENT_DEFAULTS.voice`.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, `AGENT_DEFAULTS`, `TALK_PROMPTS`, the permission catalogue and seed, the event catalogue and worker registry, the agent refusal sweep's inputs, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `voice-token-routes.test.ts`, `nav.ts`, `tools/copy-lint/copy-lint.config.json`'s button keys, `turbo.json` and `.env.example`.

## Report

### 02-12-2026, seat (early check), Opus 5.5 at high
**Stage:** early check (Tier A). `main` (16f1b2195, AU1 #351 and the queue to #355) was taken in by a merge commit first (5ea50e3f8); the branch's migrations are 0336 and 0337, after `main`'s 0335. The screens, the route, the worker, the journey and the documents beyond DATABASE are the next lane's. Skills loaded: `add-table`, `add-command`.

**Built:**
- Contracts: `packages/contracts/src/commands/voice/commands.ts` (new: `VOICE_COMMAND_ACTION_TYPES`, `VOICE_COMMAND_STATES`, the spoken forms `VoiceSpokenTask`, `VoiceSpokenAssignment` and their union `VoiceCommandSpoken`, `ProposeVoiceCommandInput`, `VoiceCommandProposalDto`, `ConfirmVoiceCommandInput`, `DiscardVoiceCommandInput`, `VoiceCommandDecisionDto`, `ListVoiceCommandsInput`, `VoiceCommandDto`); `command` joins `VOICE_SESSION_MODES`; `VoiceSessionGrant.commandTypes` and `VoiceDispatchMetadata.commandTypes` (the start route passes the grant's through, one line in `apps/web/src/voice/handlers.ts`); `TaskTitle` exported from `commands/crm/tasks.ts` (one word) for the spoken title's bound.
- Table: `packages/db/src/schema/voice-commands.ts`; migrations `0336_vc1_voice_command.sql` (generated: the table, its indexes, the mode check widened `NOT VALID`) and `0337_vc1_voice_command_rls.sql` (custom: forced row security, the read, insert and update policies, the grants with the column grant on `state`, `decided_at`, `result_id`, `app.voice_command_confirm_minutes()`, the definer `app.voice_command_session_ok()`, the guard trigger `app.voice_commands_guard()`, `set_updated_at`, and `app.drop_anonymised_voice_commands()` on `app.lead_anonymise_scope`).
- Machine: `packages/domain/src/state-machines/machines/voice-command.ts` (`voice_command`: propose, confirm, discard; the expiry guard refuses a late decision with `voice_command_expired`), in `MACHINES` and `MACHINES_IN_USE`; `docs/state-machines/voice-command.md` generated.
- Commands (`packages/domain/src/commands/voice/commands.ts`, registered): `voice.command.propose`, `voice.command.confirm`, `voice.command.discard`; the types in `packages/domain/src/commands/voice/command-types.ts` (`VOICE_COMMAND_TYPES` over `actionTypeOf()`, `voiceCommandTypesFor()`, `nameAnswers()`, `indiaInstant()`); `voice.session.start` lists `commandTypes` and refuses a Command session with none (`voice_command_none`).
- Query: `listVoiceCommands` (`packages/domain/src/queries/voice/commands.ts`).
- Settings: `AGENT_DEFAULTS.voice.command` (`choicesOffered: 3`, `confirmMinutes: 15`, `historyTurns: 6`, `maxTokens: 600`), each flagged for the owner.
- Lists: `ENTITY_TABLES`, the matrix fixture rows and rule, `NARROWER`, `enum-sync` (action type, state and the decided check), reader parity, the refusal sweep's three inputs and the voice opt-in of `propose`; the Activity log's three action names, `readings`, the `voiceCommandState` group and `voiceMode.command`; the seven `errors.*` sentences; `VOICE_SESSION_MODE_VALUES`.
- Documents: DATABASE §6 line for `voice_commands`, the mode list of `voice_sessions`, and §4.1's three definer rows; `docs/data/` regenerated.

**Tests added:** `packages/db/tests/security/voice-commands.test.ts` (7: the read on both pools, the filing and its times, the refused filers, the decision once before expiry, the column grants, the anonymisation, the definers in DATABASE §4.1); `packages/domain/tests/commands/voice-commands.test.ts` (17: the types, the minutes kept equal to the database's, `commandTypes` at the start, nothing runs after `propose`, the assignment unrun, the refusals (no `voice.use`, a person's browser, an agent, an Ask session, a type not held), a lead of another company, two readings and `too_many`, `not_found` for the lead and the person, `self`, a past time, the forms refused (an extra id, an amount, a type not offered, Devanagari), confirm and discard refused to the session and to another person and another company, the confirm run as the person with its audit row and the other reading discarded, the second tap, the assignment confirmed, an expired proposal, a grant taken away, the group discarded and the cards' names, an expired card); `packages/domain/src/commands/voice/command-types.test.ts` (7 cases, 18 tests with the name table); a machine fixture in `machines.test.ts`; `voice-sessions.test.ts`'s mode test changed from "command is refused" to "an unknown mode is refused", with `commandTypes` in the grant.

**Checks:**
- `pnpm test:security`: db 86 files, 2,643 passed; domain 140 files, 2,060 passed and 1 failed (reader parity did not cover `listVoiceCommands`; added, and `reader-parity.test.ts` then passed 8 of 8); web (run alone after, since turbo stopped at the domain failure) 52 files, 595 passed, 2 skipped.
- Unit: domain `src` 136 files, 3,466 passed before the new unit file, `src/commands/voice` 18 passed after; contracts 27 files, 349 passed; db 16 files, 196 passed; web 190 files, 1,399 passed, 1 skipped; voice-agent 5 files, 23 passed.
- `pnpm copy-lint`: clean. `pnpm format:check`: all files use Prettier style. `pnpm db:generate`: no changes. `pnpm db:docs`, `machines:docs`: regenerated.
- `pnpm typecheck`: passes (after the Activity log's `voiceCommandState` case, which the first whole run found missing in `activity-details.tsx`).
- ESLint, folder by folder with `--max-warnings 0`: `packages/contracts`, `packages/domain`, `packages/db`, `apps/web/src/screens`, `apps/web/src/components/activity`, `apps/web/src/voice`, `apps/voice-agent`: clean. The whole-repository `pnpm lint` ran out of its 6 GB heap in its first part (`apps`, `tools/lint/run.mjs`), before reporting any finding; not a finding of this slice's, but the final whole lint is still to be run where it fits (the lead's call).
- `pnpm build`: passes. `pnpm --filter web js-budget`: one page over, `/inventory/serials/[id]` at 245.1 kB against its 245 kB (`/voice` 198.0 of 204). The page shows the Activity log, so VC1's three action names, its field and its state group are the likely 0.1 kB; `apps/web/js-budget.json` is a checks file, so its budget is left to the lead (a 1 kB rise, as for FN5's menu entry).

**`EXPLAIN (ANALYZE)` under RLS** (as `app_user` with the request settings; 50,070 proposals of 201 people in company 1, the measured person with 40 open ones in groups of two, the rest decided; removed afterwards):
- the person's open proposals (`listVoiceCommands`, no group): Index Scan on `voice_commands_user_state_created_idx` (user, state), 40 rows, sort, limit 20; 0.22 ms, 10 buffers;
- a group's readings: Index Scan on `voice_commands_group_idx`, 2 rows; 0.05 ms;
- confirm and discard's lock of the group (`for update`): Index Scan on `voice_commands_group_idx`, LockRows 2; 1.6 ms (the policy's `app.request_is_person()` once);
- the resolution's people (`listLeadAssignees`, company 1, 306 roles): Bitmap Index Scan on `user_entity_roles_entity_idx`, memoized role grants, principals by key with `app.user_is_active()`; 4.6 ms;
- the resolution's leads are `searchLeads` as #339 left it (`app.lead_search_ids()` then the leads under the policies, measured at 50,000 leads in docs/04-architecture-appendix/lists.md), asked for `choicesOffered + 1` = 4 hits.

**Decisions the brief did not settle:**
- `not_allowed` and the past time are refusals, not outcomes: `forbidden` with `voice_command_not_allowed` and `validation_failed` with `voice_command_time_past`, so the audit row records a denied call. The answer's outcomes are `filed`, `not_found` (with `missing`: `lead` or `person`) and `too_many`. The worker's lines map from these (next lane).
- Naming another person needs the speaker's own `crm.lead.assign` (both commands ask it); without it the filing is refused `voice_command_not_allowed` before any lookup.
- A heard name answers a person when every word heard is one of the name's words or, three letters or more, the start of one (`nameAnswers`); the people are `listLeadAssignees`' (at most 500 a company). A reading of the speaker's own name is `self`.
- Readings are leads × people; more leads than `choicesOffered` answers `too_many` before any person is read.
- The heard lead is 2 to 80 characters, not 120: the lead search takes at most 80 (`SearchTextSchema`).
- The words are in Roman script only (Latin letters with accents, digits and `.,'’&()/-`), in the contract, so the worker and the BOS refuse the same forms.
- `expires_at` is set by the guard trigger from the database's clock and `app.voice_command_confirm_minutes()` (15, kept equal to `AGENT_DEFAULTS.voice.command.confirmMinutes` by a test), whatever the insert names; that is how the insert holds "expires_at from the setting".
- The insert also requires the session to be in Command mode (in the definer and in the command, `voice_command_session_only`).
- Confirm takes `{ commandId }` and discard `{ groupId }`, with no company in the input: the request covers the group's companies, and the row security gives only the person's own rows in them. A reading of a group in a company the request does not cover is neither confirmed nor discarded by it (it stays proposed and expires). The action (next lane) will run them in the companies of the group the card lists.
- The confirm runs the command through `ctx.run` with no inner key; the outer key (the row's id, from the action) makes a double tap answer once, and the machine refuses a second confirm under another key.
- `result_id` is the `id` of the command's answer: the task, or the lead for an assignment.
- The audit trail: `propose` records `{ actionType }` as its input (`auditInput`) and `{ actionType, readings }` on the group; confirm and discard record one row per reading decided (`state` before and after).
- `listVoiceCommands` with no group lists the person's proposed rows whose `expires_at` is later than `confirmMinutes` ago: the open ones, and those expired within as long again, marked `expired`.
- An index on the lead the input names (`input_json ->> 'opportunityId'`), for the anonymisation trigger, and one on `session_id` (its foreign key), beyond the brief's two.
- The mode check is widened in the generated migration with `NOT VALID` (the migration rule for a widened check) rather than a custom one; the effect is the same.

**Unfinished, for the next lane:** the route `POST /api/v1/voice/command` and its voice-token list entry, the server actions, the card and mode picker on `/voice`, `VoiceRoomMessage` `command`, the worker (`commandResponder`, `COMMAND_SYSTEM`, the tool use in `packages/voice`, `TALK_PROMPTS`, the dispatch's `command` model settings, `command-sets.test.ts`), the journey and its seed, and SECURITY §3.4, API §3.1, PRD AI-03 and the design's "Built (VC1)" record. Journeys were not run (none yet).

### 02-12-2026, seat (done), Opus 5.5 at high
**Stage:** done, from the accepted early check (14f05e875). Skills loaded this lane: `claude-api` (the Messages API's strict tools and `tool_choice` on Sonnet 5.5), with `add-table` and `add-command` from the early check.

**Built:**
- `packages/voice`: tool use in `claudeReplyModel` (`ReplyOptions.tools`, `onToolStart`, `maxTokens`; `Reply.toolCalls` with the input parsed; strict tools with `tool_choice` `auto`; a reply that is a tool call alone is an answer); `ports.ts` gains `ReplyTool` and `ReplyToolCall`.
- Contracts: `VOICE_COMMAND_TOOLS`, `voiceCommandToolSchema()` (the spoken form's JSON schema, strict, without lengths or patterns, which the parse keeps), `voiceCommandFromTool()`, `VoiceCommandRequest`, `VoiceCommandDecisionInput`; `VoiceRoomMessage` `{ type: 'command', groupId }`; `VoiceModelDispatch.command` (`maxTokens`, `historyTurns`); eight `TALK_PROMPTS` in Hinglish and English (`voice_greeting_command`, `voice_command_heard`, `_ready`, `_choose`, `_not_found`, `_too_many`, `_not_allowed`, `_failed`); `/voice/command` in the endpoint catalogue with its example, and its three reasons in `API_ERROR_REASONS`.
- The route `POST /api/v1/voice/command` (`apps/web/src/app/api/v1/voice/command/route.ts`, `apps/web/src/voice/command.ts`, `commandRouteDeps()`): the voice token, the turn's `idempotency-key` required, thirty filings per session in 5 minutes, `voice.command.propose` as the voice principal; on the voice-token list with its reason.
- The worker: `commandResponder` (masked words, `commandSystem(now)` over `COMMAND_SYSTEM` with today, weekday and time in India, one strict tool per offered type, the last `historyTurns` turns, the first call only, one fixed line per outcome, "one moment" when the model calls first, the group id to the page), `BosClient.command()` with the refusal's reason on `BosError`, `main.ts` choosing it for Command, the session's Command greeting and `command` room message; the spend counts the tool turns as Teach's.
- `/voice`: Command beside Ask and Teach; the cards (`apps/web/src/components/voice/voice-commands.tsx`): a reading in words with the names read under the viewer, a choice between readings, Confirm and Discard, an expired or decided one said so; the server actions `readVoiceCommands`, `confirmVoiceCommand` (key: the proposal's id) and `discardVoiceCommand` (key: the group's id), each run in the companies of the group's proposals; the page reads the open proposals on load.
- `listVoiceCommands` with no group now lists the person's undecided proposals filed within twice `confirmMinutes` (the early check filtered by `expires_at`; same rows for a proposal that keeps its 15 minutes, and the index now serves the window).
- The journey `apps/web/e2e/voice-command.spec.ts` and its seed `apps/web/e2e/setup/voice-command.ts` (with `VOICE_COMMAND_JOURNEY` and `VoiceCommandJourneySeed` in `e2e/support/users.ts`, the seed's call and its `voiceCommands` in `users.json`).
- Documents: SECURITY §3.4 (the Command row and the voice-token routes), API §3.1 (`/voice/command`), PRD AI-03's traceability row, the design's "Built (VC1)" record.

**Tests added this lane:** `packages/voice/src/voice.test.ts` (+2: strict tools offered and answered; a tool call alone, unreadable input, no tools named without them); `packages/contracts/src/commands/voice/commands.test.ts` (2: the tool schemas; what a call may become); `apps/web/src/voice/command.test.ts` (4: filed with the turn's key and no name; no token, no live session, no key; forms the contract refuses; a refusal's reason and the cap); `apps/voice-agent/src/command-sets.test.ts` (11: the eval set of four, with the request the model saw; the five outcome lines; the injection set of five, an Aadhaar number masked; a command turn's first audio within 1,500 ms on the fake clock, for a sentence first and for a tool call first); `apps/voice-agent/src/bos-client.test.ts` (+1); `apps/web/src/components/voice/voice-screen.test.tsx` (+4); the endpoint catalogue's example and keyed list.

**Checks:**
- `pnpm typecheck`: passes.
- Unit: contracts 352 passed; domain 3,504; web 1,407 passed, 1 skipped; db 196; voice 51; voice-agent 35; copy-lint 17.
- `pnpm test:security`: domain 2,061 passed; web 595 passed, 2 skipped; db 2,642 passed and 1 failed: `alert-counts.test.ts` refused its own `agent_configs` insert (`agent_configs_scope_unique`) on the Co-pilot's company-3 setting that `pnpm --filter web e2e:seed` wrote into this database at 10:21 (I ran the journeys' seed on it to check mine); on the database before that seed the whole db suite passed (2,643 of 2,643, early check). A fresh database is needed to see it pass again.
- `pnpm --filter web e2e:seed`: passes; the VC1 seed files every request with the readings it expects (it throws otherwise). The first run caught a clash ("Hemraj" of another journey read as a third reading), so the journey's leads now carry names no other journey or suite uses.
- Journeys: `voice-command.spec.ts` was not run; the seat cannot sign in. The lead runs it and makes its Linux baselines (`voice-command-cards`, `voice-command-decided`, `voice-command-gm`). The VC1 proposals are filed two hours back, so no reload of `/voice` lists them and V2's `voice.spec.ts` pictures do not change.
- Lint: the whole-repository `pnpm lint` ran out of its heap in its first part (`apps`), at 6 GB and again with `NODE_OPTIONS=--max-old-space-size=8192` (the script's own `--max-old-space-size=6144` takes precedence over the variable). Each part of `tools/lint/run.mjs` then ran on its own with `node --max-old-space-size=8192 node_modules/eslint/bin/eslint.js --max-warnings 0`, folder by folder: `apps/web`, `apps/voice-agent`, `apps/field`, `packages/contracts`, `packages/domain`, `packages/db`, `packages/ui`, `packages/tokens`, `packages/voice`, `tools` and the root rest: all clean.
- `pnpm format:check`: all files use Prettier style. `pnpm copy-lint`: clean. `pnpm build`: passes.
- `pnpm --filter web js-budget`: one page over, `/inventory/serials/[id]` at 245.1 kB against its 245 kB (over by 0.1 kB; it shows the Activity log, so VC1's three action names, its field and its state group); `/voice` is at 199.2 kB of its 204. `apps/web/js-budget.json` is left as it is for the lead.

**`EXPLAIN (ANALYZE)` under RLS** (50,070 proposals of 201 people, as in the early check): the open list by filing time now reads `voice_commands_user_state_created_idx` with `created_at` in the index condition, 40 rows, 0.16 ms; a group's readings `voice_commands_group_idx`, 0.05 ms; the lock of a group 1.6 ms; the people of a company 4.6 ms; the leads through `searchLeads` (#339).

**Decisions the brief did not settle (this lane):**
- The tool's JSON schema is the spoken form's own, generated from the contract, with lengths and patterns left out (a strict schema need not carry them, and the contract's parse in the worker and the BOS keeps them); each field has a short description for the model.
- `COMMAND_SYSTEM` also gives the time in India, says "kal" is tomorrow and "parson" the day after, makes `self` the default person, and tells the model it never confirms anything.
- The assistant turn kept in the history is the model's words and the fixed line said after the filing, so a follow-up turn reads what happened without any record.
- The actions take the companies of the group from the card (`entityIds`), bounded by what the person holds; confirm's key is the proposal's id, discard's the group's.
- `readVoiceCommands` on the page's load lists the open proposals of the last minutes; a filing's group arrives through the room and is read again on its own.
- The journey's proposals are retimed by the owner after filing (filed two hours back, twelve hours to decide, the expired one an hour past), since the journeys run long after the seed and a proposal is open for 15 minutes.
- Exported `TaskTitle` (early check), and added `toolCalls: []` to the reply stand-ins of `apps/web/src/integrations/voice/benchmark/run.test.ts` and the worker's tests, which the new `Reply` field requires.

**Not done, by the brief:** the live run of the sets against the model and the live latency on the dev deployment (G6 and the final phase).

## Review
