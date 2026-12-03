# VC1 Voice Command mode (Phase 6, wave 3)

| | |
|---|---|
| Branch | `feat/vc1-voice-command` on GitHub, from `main` `31e56c06` (H3 #343 merged; last migration 0304). **Built only after AU1 has merged**: the lead merges `main` into this branch before the build lane opens |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): spoken words that become a command run as the person, a model given tools, a new route that takes the voice token, and a table only its speaker may read |
| Usage | brief drafted on a seat (brief lane), Opus 5.5 at high, 01-12-2026 14:30 UTC; built on a seat (build lane to the early check), Opus 5.5 at high, 02-12-2026 07:20 to 09:20 UTC; build lane to done, Opus 5.5 at high, 02-12-2026 09:20 to 11:40 UTC; fix round, Opus 5.5 at high, 02-12-2026 12:35 to 13:30 UTC |
| State | fixes (02-12-2026): the review's M1, L1, L2, L3, L4 and L6 fixed; M2 and L5 are the lead's at the merge, L7 a follow-up |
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

### 02-12-2026, seat 4 (fixes), Opus 5.5 at high
**Stage:** fixes, from the review of `101fb5b9d` (branch tip `ee296dc0b`). `main` was not taken in. Skills: none loaded this round (`add-table` and `add-command` from the early check cover the index and the definer).

**Fixed:**
- **M1** (one confirmed reading per group, across every company):
  - the partial unique index `voice_commands_group_confirmed_idx` on `voice_commands (group_id) where state = 'confirmed'` (`packages/db/src/schema/voice-commands.ts`, generated as `0338_vc1_voice_command_one_confirmed.sql`), with `voice.command.confirm`'s `constraintReasons` mapping it to `voice_command_transition_not_allowed`;
  - the definer `app.voice_command_group_lock(group_id)` (custom `0339_vc1_voice_command_group_lock.sql`): for the person as themselves only (`app.request_is_person()`), it locks in id order every reading of the person's own group in every company and answers how many there are (none to anyone else; `app_user` alone may run it). `lockGroup` calls it before its own read, so `confirm` and `discard` (and so `discardOthers`) no longer rely on the request's companies: a group not seen whole is refused with `voice_command_group_hidden` (`forbidden`; the `errors.*` sentence tells the person to choose All companies). A request covering no reading still answers `voice_command_missing`.
  - The migrations are new ones after the slice's last, not edits to 0336 or 0337: those are applied on this slot's database (and any the lead or the reviewer ran), and AGENTS §6 and slice-integration §10 say never to edit an applied migration; the lead's renumbering moves all four (0336 to 0339) at the merge.
  - DATABASE §4.1's definer row and §6's `voice_commands` line; SECURITY §3.4's Command row ("one request is one action"); `docs/data/` regenerated.
- **L1:** `HONORIFICS` (ji, sahab, bhai, sir, madam) dropped in `nameAnswers`' `words()` (`command-types.ts`); `COMMAND_SYSTEM` and the `person` field's description tell the model to leave them out.
- **L2:** the `voice_command_time_past` line in `TALK_PROMPTS` (Hinglish and English, `voice-command-time-past.json`), and the worker's `refusalLine()` maps the BOS's reason to it (`responders.ts`); an ended session and any other refusal are still said as failed.
- **L3:** `voice_command_ready`'s Hinglish now opens "Screen par aa gaya hai. Dekh kar Confirm dabaiye."
- **L4:** SECURITY §3.4 names Command in both sentences: `ANTHROPIC_API_KEY` is for Teach's interview and Command's turns, and the worker masks each Command turn too.
- **L6:** `VoiceDispatchMetadata.commandTypes` is `.default([])` and `VoiceModelDispatch.command` `.optional()` for one release, each with a comment to make it required again; `main.ts` answers no Command turn when the settings are missing. This lets a worker deployed before its BOS read the older BOS's dispatch; an older worker already deployed still refuses the new keys (its strict parse is in production code), so the worker deploys first.

**Left, as the lead marked them:** M2 (`js-budget.json`) and L5 (renumbering, DATABASE's "Built (0336)") are the lead's at the merge; L7 (a retention purge) is a follow-up.

**Tests added or changed:**
- `packages/db/tests/security/voice-commands.test.ts` (7 to 8): one group in companies 1 and 2; the lock counts the whole group for the person in a request covering one company, none for their voice session, another Executive or an agent, refused to the reader pool; a second confirmed reading refused by the index from a request narrowed to the other company, and still discardable; the new definer in the DATABASE §4.1 list.
- `packages/domain/tests/commands/voice-commands.test.ts` (17 to 19): a group spanning two companies, refused (`voice_command_group_hidden`) to confirm and discard from either company alone with no task written, then confirmed covering both with the other company's reading discarded; a second confirmed reading (one confirmed past the guard by the owner) refused by the index as `voice_command_transition_not_allowed`, nothing run.
- `packages/domain/src/commands/voice/command-types.test.ts`: 8 more name cases (honorifics on either side, an honorific alone, "Bhaiya" still a prefix of "Bhaiyalal").
- `apps/voice-agent/src/command-sets.test.ts` (11 to 12): the eval case "Suresh ji" (filed as "Suresh", the rule in the prompt and the tool); the outcome lines with the time-past, an ended session and a failure.
- `packages/contracts/src/api/voice-dispatch.test.ts` (new, 3): an older dispatch parses with no types and no Command settings; this release's as sent; an unknown key still refused.

**Checks** (each through `heavy.sh`, slot database on 54331):
- `pnpm test:security`: db 86 files, 2,644 passed; domain 140 files, 2,063 passed; web 52 files, 595 passed, 2 skipped. `alert-counts.test.ts` passed this time, so no seed row was deleted.
- Unit: contracts 29 files, 355 passed (after the dispatch test's token was given the BOS's ES256 shape); voice-agent 6 files, 36 passed; domain `src/commands/voice` and `src/state-machines` 1,840 passed; db 16 files, 196 passed (after `pnpm db:docs`); web `src/voice`, `src/components/voice`, `errors-catalogue` and `lint-fences` 66 passed.
- `pnpm typecheck`: 12 of 12 tasks. ESLint `--max-warnings 0` on `apps/voice-agent`, `packages/contracts`, `packages/domain`, `packages/db`: clean. `pnpm copy-lint`: clean. `pnpm format:check`: all files use Prettier style. `pnpm db:generate`: no changes.
- Not re-run this round: `pnpm build`, `js-budget` (M2), the whole-repository `pnpm lint` (out of heap twice in the done lane), the journeys (the seat cannot sign in).

**`EXPLAIN (ANALYZE)`:** not re-measured. The lock adds one call reading the group through `voice_commands_group_idx` (the group's 1 to 3 rows); the new partial index is checked only when a reading is confirmed.

**Decisions this round:**
- M1 refuses a group not seen whole rather than discarding the readings in companies the request does not cover: a decision writes (and audits) only in the request's companies, as everywhere else. The card does not yet say beforehand that a group spans a company not chosen; the refusal's sentence says it on the tap.
- The definer answers a count, never the rows, and only to the person as themselves; it is executable by `app_user` only, since it locks.
- The honorific list is the review's five words, exact words only (so "Bhaiyalal" and "Sirohi" are untouched).

## Review

### 02-12-2026, slice reviewer (Tier A), Opus 5.5 at high
Reviewed `feat/vc1-voice-command` at `101fb5b9d` against `origin/main` `c23c630e4` (merge base `16f1b2195`), with the brief, phase6 §2 point 8 and §5 VC1, and the reviewer's checklist. No critical or high finding: nothing runs from speech alone, and every point of the lead's note holds. Two medium findings and six low ones follow. M1's fix is about two lines (an index and its `constraintReasons` entry), so it is worth taking before the merge.

**Findings**

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| M1 | medium | `packages/domain/src/commands/voice/commands.ts:222` (`lockGroup`), `:325` and `:349` (`discardOthers`); `packages/db/migrations/0337_vc1_voice_command_rls.sql` (no index for "one confirmed per group"); `apps/web/src/actions/voice.ts:73` | "One request, one action" holds only within the request's companies. `lockGroup` reads the group under row security, so readings in a company the request does not cover are neither locked nor discarded. Nothing in the database stops a second reading of the same group from being confirmed. | An Executive in All companies starts a Command session over companies 1 and 2 and says "Ramesh ko kal das baje callback". A Ramesh lead in each company gives one group of two readings. The Executive switches the company picker to company 1 and reloads `/voice`: the card shows one reading, already chosen (`voice-commands.tsx:136`), and they confirm it. Within the 15 minutes they switch to company 2 and see the other reading as a separate single card. Confirming it makes a second callback from one spoken request, against the brief's point 7 ("discards the group's other readings in the same transaction"). A hand-made action call with a narrower `entityIds` does the same. | `create unique index voice_commands_group_confirmed_idx on voice_commands (group_id) where state = 'confirmed'`, with a `constraintReasons` entry that maps it to `voice_command_transition_not_allowed` (one migration line and one command line). Also record the group's size or companies on each row, so confirm refuses, and the card says so, when the request does not see the whole group. | confirmed (code path read end to end); fixed in the fix round |
| M2 | medium | `apps/web/js-budget.json` (checks file); `/inventory/serials/[id]` | The builder measured the page at 245.1 kB against its 245 kB budget. The extra 0.1 kB is likely VC1's three Activity log action names, its field and its state group in the client catalogue. Because `js-budget` is a CI check, the pull request will not go green as it is. | CI fails on `js-budget` once the pull request opens. | The lead's decision: raise the page's budget by 1 kB in `js-budget.json` (a checks file, so the owner's `checks-ok` is needed), as was done for FN5's menu entry. | plausible (the builder's measure; I did not run the build); the lead's, at the merge |
| L1 | low | `packages/domain/src/commands/voice/command-types.ts:121-126` (`nameAnswers`); `packages/contracts/src/commands/voice/commands.ts:120` (the `person` field's description) | A heard person's name must match word for word, and only words of 3 or more letters may match as a prefix. An honorific therefore makes a person not found: `nameAnswers('Suresh ji', 'Suresh Kumar')` is false. The tool description says "by name as said", and the Command greeting itself models "Ramesh ji". Lead search tolerates the honorific (word similarity 0.7 against the 0.6 threshold); the person match does not. | "Suresh ji ko Ramesh ki lead de do" answers `voice_command_not_found` whenever the model passes `person: 'Suresh ji'`. | Drop honorifics (ji, sahab, bhai, sir, madam) in `nameAnswers`' `words()`, and tell the model in `COMMAND_SYSTEM` and the field description to leave them out. Add one eval case. | confirmed for `nameAnswers`; plausible for what the live model passes; fixed in the fix round |
| L2 | low | `apps/voice-agent/src/responders.ts:189-191` | Only `voice_command_not_allowed` has a line of its own. A refused past time (`voice_command_time_past`, which the BOS returns with its reason) and an ended session are both spoken as `voice_command_failed`. | "Aaj subah nau baje callback" at 11:00 hears "it could not be done, say it again". Saying it again fails the same way, and the person is never told the time has passed. | Add a `voice_command_time_past` line in `TALK_PROMPTS` (Hinglish and English) and map the reason to it. | confirmed; fixed in the fix round |
| L3 | low | `packages/contracts/src/templates/voice/voice-command-ready.json:3` | The Hinglish line opens "Ho gaya" ("it is done") before "Screen par dekh kar Confirm dabaiye". The English, "It is ready", is accurate. | A person stops listening after "Ho gaya" and walks away believing the callback is set, when nothing runs without the tap. The proposal expires unconfirmed. | Open with "Taiyaar hai" or "Screen par aa gaya hai" in place of "Ho gaya". | confirmed (copy); fixed in the fix round |
| L4 | low | `docs/07-security.md:429` and `:431` | §3.4's worker rows still say `ANTHROPIC_API_KEY` is for "Teach's interview", and that the worker masks "each Teach turn and the drafting transcript". Command turns now also call the model and are masked (`responders.ts`, `maskForModel`). | A reader of SECURITY believes Command turns are not masked. | Name Command in both sentences. | confirmed; fixed in the fix round |
| L5 | low | `packages/db/migrations/0336_vc1_voice_command.sql`, `0337_vc1_voice_command_rls.sql`; `docs/05-database.md:808` "Built (0336)" | `main` now has `0336_j6_qc_costs`, `0337_j6_qc_costs_rls`, `0338_j6_cost_write`, `0339_j4_subsidy` and `0340_j4_subsidy_rls`, so VC1's numbers and journal times clash. DATABASE cites 0336. | The migrator skips or misorders the migrations if they are not moved. | At the merge with `main`, move them to 0341 and 0342 with journal times after `main`'s, and update DATABASE §6's "Built" number. Check `entity-matrix-fixture.ts`, `testing/index.ts`, `role-entity-matrix.test.ts`, `agent-refusals.test.ts`, `en.json` and `copy-lint.config.json`, which `main` also changed. | confirmed (integration item); the lead's, at the merge |
| L6 | low | `packages/contracts/src/api/voice.ts` (`VoiceDispatchMetadata.commandTypes`, `VoiceModelDispatch.command`, both required in `.strict()` objects); `apps/voice-agent/src/main.ts:27` | The worker parses the dispatch strictly, so a worker and a BOS of different versions refuse each other's metadata. That stops every voice session, Ask and Teach included, until both are deployed. | On dev or staging, the BOS deploys before the LiveKit worker is redeployed, and every session start fails in the worker. Voice is off on production until the final phase, so the risk is limited to dev and staging. | Deploy the worker and the BOS together, as the runbook does for V2. Or make the two fields `.default([])` and `.optional()` for one release. | plausible; fixed in the fix round |
| L7 | low | `voice_commands` (no retention) | Decided and expired proposals are kept forever. Their `input_json` may hold a spoken `title` with a customer's name. Only lead anonymisation removes rows; Ask's messages, by contrast, go after 90 days. | The table grows with every spoken request, and free text stays past any need for it. | A follow-up: a purge of rows decided or expired more than N days ago, with N an owner's setting, as `ask-conversations-purge` does. | confirmed (follow-up, outside the brief); a follow-up |

**Checked and found sound**
- **Nothing runs from speech alone.**
  - `voice.command.propose` is the only command with the voice-session opt-in. It refuses a non-voice principal, an ended session and an Ask or Teach session (`voice_command_session_only`).
  - `confirm` and `discard` are `peopleOnly` with no `voiceSession` flag, so the runner's `checkPerson` refuses the session and agents.
  - The update policy also requires `app.request_is_person()`, which is false when `app.voice_session_id` is set.
  - The domain test asserts after `propose` that no task exists, the owner is unchanged and no outbox event was added. Confirm runs the type's command through `ctx.run` as the signed-in person, and its audit rows are the person's (`actor_kind = user`).
  - No confirm tool exists. The injection set checks that "confirm it yourself" files nothing.
- **The speaker's own types only, through a closed schema.**
  - `voiceCommandTypesFor` drops the cost grants. `commandTypes` is computed at the start (`voice_command_none` when empty), and the worker offers one strict tool per type with `tool_choice` `auto`.
  - Tool input is parsed with the `.strict()` spoken form, Roman script only, with no id, amount or price, in the worker (`voiceCommandFromTool`), in the route (`VoiceCommandRequest`) and in the command. Only the first call is filed.
  - The propose step checks the type's requirements on the voice principal, and needs `crm.lead.assign` to name another person.
  - The lead and the person are found under the speaker's policies, within the session's companies (`searchLeads` and `listLeadAssignees` run as the voice principal).
  - Each reading is parsed by the action command's own input schema before insert, and parsed again at confirm by `ctx.run`.
- **The proposal is owned by the speaker.**
  - Read policy: `user_id = app.user_id()` and the company is in the request, for both pools.
  - Insert: only through `app.voice_command_session_ok()`, which requires the request's own session, created by the person, in Command mode, live, over the company.
  - Update: column grants on `state`, `decided_at` and `result_id` only. The guard trigger sets `created_at` and `expires_at` from the database clock, refuses a late or second decision, and refuses any other column change. There is no delete grant.
  - The matrix rule (own row CONTEXT, another's NEVER), the testing lists, `NARROWER`, `enum-sync`, grants and reader parity are all present.
  - The definers set `search_path = ''`, are revoked from `public`, `readonly_reporter` and the other login roles, and are listed in DATABASE §4.1 with the reason they check no permission.
  - The anonymisation trigger is a trigger of its own on `app.lead_anonymise_scope`, whose subjects include the leads (0207). No shared function is redefined.
- **The transcript is treated as untrusted.** `maskForModel()` runs before the model, and the model sees only the masked words and earlier turns, with no BOS record. The room message is `{ type: 'command', groupId }` only, and the page re-reads the group under the person's own sign-in (`listVoiceCommands`, names read under the viewer, null when no longer visible).
- **Latency.** The ack line `voice_command_heard` is spoken at `content_block_start` of the first `tool_use` when nothing was said yet. The fake-clock test holds first audio within 1,500 ms for both a sentence first and a tool call first.
- **The route.**
  - The voice token, the turn's `idempotency-key` required, a 2 KB body cap, and 30 calls per session in 5 minutes.
  - It is on the voice-token route list with its reason, and the refusal reasons are in `API_ERROR_REASONS` and the endpoint catalogue.
  - Refusal audit rows use `auditInput` (only `actionType`), so the words heard never reach the audit trail.
- **Races.** Confirm and discard lock the visible group `FOR UPDATE` in id order. A double tap with the proposal's id as the key answers once, and another key is refused by the machine. A refused inner command rolls everything back, and the row stays `proposed`. M1 is the gap across companies.
- **Web.**
  - Reads go through `executeQuery` with a name, and writes through `executeCommand`.
  - The browser component imports only types from `@shakti/contracts`. `/voice` keeps `screenAccess(navRequires('voice'))`.
  - The server actions bound `entityIds` by the principal (`withRequestContext` refuses wider).
  - Nothing opens a connection or reads a secret at import time.
  - All copy is in `en.json` and `TALK_PROMPTS`, with `confirmCommand` in the button keys. `pnpm copy-lint` is clean.
- **No money, price, discount, tax or cost path is touched.** `AGENT_ACTION_TYPES`, the Agent Inbox and AU1's code are untouched, as the brief requires.
- **My runs**, on this slot's database (54331), through the lock:
  - `pnpm test:security`: db 86 files, 2,643 passed; domain 140 files, 2,061 passed; web 52 files, 595 passed and 2 skipped. All green, `voice-commands.test.ts` (7) included.
  - Unit tests: contracts 352, voice 51, voice-agent 35; web `src/voice`, `src/components/voice` and `src/screens` 341; domain `src/commands/voice` and `src/state-machines` 1,832. All passed.
  - `pnpm copy-lint`: clean.

**Not checked**
- **Journeys.** I could not sign in in this session, so `apps/web/e2e/voice-command.spec.ts` was not run: neither "as an Executive" (confirm, choose one of two, discard, expired; snaps `voice-command-cards` and `voice-command-decided`) nor "as a General Manager" (assignment; snap `voice-command-gm`). I read the spec and its seed (`e2e/setup/voice-command.ts`). They use axe on each state, real confirms, and a retime done by the owner with the guard turned off inside one transaction. The lead runs the spec at integration.
- **Layout (check 7).** There are no screenshots yet: the Linux baselines are the lead's to make.
- **Not re-run.** `pnpm build`, `js-budget` (see M2), the whole-repository `pnpm lint`, `pnpm format:check` and the `EXPLAIN (ANALYZE)` figures, which I accepted from the builder's report.
- **The live model.** A run of the sets against the model and the live latency belong to G6 and the final phase, by the brief.

## Integration

### Integration prep against `main` `30060024c`, 02-12-2026, prep lane (cloud VM, an agent of the lead session, worktree `/home/user/shakti-wt/vc1-voice-command`, Postgres 54331, app 3031; `integrate.sh` on 54340): blocked at the slice's own journey
- **Merged:** `90471cbba` takes `origin/main` `30060024c` (J7 #359 merged; `main` had not moved at the end of this lane) into the branch tip `d0e43b1a5` (saved in `../vc1-voice-command-premerge.sha`) by a merge commit.
- **Install:** `pnpm install --offline --frozen-lockfile` stopped (`ERR_PNPM_NO_OFFLINE_META` for `@anthropic-ai/sdk`, not in the VM's metadata cache), so `pnpm install --frozen-lockfile` from the registry, as `setup-worktree.sh` and `integrate.sh` fall back; the lockfile is `main`'s, unchanged by the install.
- **Migrations:** `renumber-migrations.mjs origin/main d0e43b1a5` moved `0336_vc1_voice_command` to `0345`, `0337_vc1_voice_command_rls` to `0346`, `0338_vc1_voice_command_one_confirmed` to `0347` and `0339_vc1_voice_command_group_lock` to `0348`, after J7's 0344, with journal times after it (`1796196690665` and on, against 0344's `1796170590880`). Each moved SQL file is byte for byte the slice's own; no stale `03xx_vc1_*` file is left; the journal has no repeated tag and rises in time; the snapshots chain (0345's `prevId` is 0344's `id`), and 0336 to 0344's snapshots are `main`'s. `pnpm db:generate`: "No schema changes, nothing to migrate". DATABASE §6's `voice_commands` row now says "Built (0345)" (review L5); `pnpm db:docs` and `machines:docs` ran after it (the data dictionary says "created in 0345"). The earlier reports' 0336 to 0339 are left as written.
- **Conflicts:** `en.json` (`merge-json.py`: no key both sides changed; every key of both sides present with its own value); the copy-lint config (`merge-copylint.py`; every button name of both sides kept, `confirmCommand` with J4's and J7's); the machine registry (`merge-union.py`: VC1's `voice_command`, then J7's `document_filing` and J4's `project_surya_ghar`, `subsidy_gate`); the journal, the four clashing snapshots, `erd.md` and `data-dictionary.md` taken from `main`, then renumbered and regenerated. Everything else merged with no marker.
- **Redefinitions checked against `main`'s latest:**
  - `voice_sessions_mode_check` (0345): `main`'s only definition is V2's 0189, `('teach', 'ask')`; 0345 keeps both and adds `command`. Nothing lost.
  - `app.platform_only_permissions()`: not touched by VC1's migrations (no line names it).
  - The lead anonymisation: `app.lead_anonymise_scope` is still 0142's table on `main`; VC1's trigger `lead_anonymise_scope_drop_voice_commands` and its function `app.drop_anonymised_voice_commands()` are its own, beside AU1's `lead_anonymise_scope_drop_traces` (0323); no shared function is redefined.
  - Every other name VC1 defines (`app.voice_command_confirm_minutes()`, `app.voice_command_session_ok()`, `app.voice_commands_guard()`, `app.voice_command_group_lock()`, `voice_commands_group_confirmed_idx`, the table and its policies) appears nowhere on `main`. Its foreign keys go to `entities`, `voice_sessions` and `principals`, which the merge does not change.
  - `VOICE_SESSION_MODES` is `main`'s `['teach', 'ask']` plus `'command'`; the agent refusal sweep keeps every entry of `main` and adds VC1's three inputs and `voice.command.propose` to the voice session's list.
- **Keys used twice:** none the merge made. `en.json` read raw for a key repeated in one object (none); the registry, the machine list, `testing/index.ts`, `grants.test.ts`, `enum-sync.test.ts` (none); `role-entity-matrix.test.ts` and `agent-refusals.test.ts` (the same repeats as `main`, none new). The matrix fixture: VC1's `0xa9` and `0xaa` are used once each; `0x70` and `0x71` are `main`'s voice sessions, which VC1's rows name on purpose.
- **Typecheck right after the merge** (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total`.
- **Part 1** (`install lint format copylint generated typecheck`): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0, `urls_not_on_54340=0`; lint 7m44s with no heap error; no Prettier finding.
- **Part 2** (`unit`): `=== INTEGRATION PARTIAL (unit)`, `Tasks: 12 successful, 12 total`:
  - contracts 355 (29 files); db 198 (16 files); domain 3606 (142 files); web 1423 passed, 1 skipped (195 files);
  - ui 107; tokens 146; copy-lint 17; voice 51; voice-agent 36; tally-connector 68 passed, 1 skipped.
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`:
  - db 2798 passed (89 files); domain 2129 passed (143 files); web 595 passed, 2 skipped (52 files);
  - `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`): `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`: audit rc=0 (5 moderate, already reviewed and ignored); build rc=0; jsbudget "Every page is within its budget (105 pages)"; gitleaks rc=0 (25 commits scanned, no leaks found); `.env` back in place.
- **Review M2:** `/inventory/serials/[id]` measures 233.7 kB after the merge against its budget of 246 kB (`main` had already raised it), so it is not raised and the branch changes no checks file.
- **Journeys, desktop-light** (fresh database, `heavy.sh pnpm --filter web e2e:snap -- --project=desktop-light --update-snapshots=changed`): 314 passed, 2 failed, 1 skipped (12.3m). Both failures are the slice's own journey code, not the merge, so the prep stops here: desktop-dark and phone were not run, no verify ran, and no picture is committed (the run's pictures were put back).
  1. **`voice-command.spec.ts:91` "as an Executive › confirms a callback, chooses one of two readings, discards one and sees one expired"** (the spec's first run). Every card step passed and its two pictures were written; it failed at the last check:
     ```
     Error: expect(locator).toContainText(expected) failed
     Locator: locator('#account-tasks')
     Expected substring: "for Neha Saini"
     Received string:    "Tasks"
       > 144 |     await expect(tasks).toContainText(`for ${J.person}`);
     ```
     `#account-tasks` is the section's `<h2>` (`account-screen.tsx`'s `Section` puts the id on the heading and `aria-labelledby` on the `<section>`), so the locator reads only "Tasks". `account-screen.tsx` is the same before and after the merge. The retry then failed at line 111 (`twins.getByRole('radio')`, expected 2, received 0), since the first try had already decided the seeded proposals. A locator on the section (`page.getByRole('region', { name: 'Tasks' })` or `section[aria-labelledby="account-tasks"]`) would read its tasks. The General Manager's case (`:151`) passed.
  2. **`voice.spec.ts:123` (V2) "as an Executive › answers the recording question, talks, sees captions and cards, and saves a Teach draft"**, on both tries:
     ```
     Error: expect(locator).toBeVisible() failed
     Locator: getByText('30 minutes left today')
       > 255 |     await expect(page.getByText('30 minutes left today')).toBeVisible();
     ```
     The page showed "27 minutes left today". VC1's journey seed (`e2e/setup/voice-command.ts`, `fileAs`) opens a Command session per project for the Executive and the General Manager and ends it with `minutes: 0`, but V2's `app.record_voice_session()` (0194, on `main` long before VC1) records the most of the minutes given and the elapsed time rounded up, so each session ended 0.1 s after it opened counts 1 minute. On the slot database after the run: six Command sessions (Arvind Mehta and Sanjay Rathi, three each), each with `minutes` 1. The seed runs for all three projects, so the Executive starts every journey with 27 minutes, and `voice-start.png` (V2) was rewritten with "27 minutes left today" beside VC1's third mode. Not the merge: 0194, `voice.spec.ts` and VC1's seed are all as they were on `d0e43b1a5`.
- **Pictures looked at** (not committed): `voice-command-cards` (four cards: a follow-up, an expired callback, the choice of two Ummed Jhajharia leads, a callback for Neha Saini) and `voice-command-gm` (a lead given to Neha Saini, confirmed) read as the brief says. `voice-start` changes on purpose with VC1's third mode, "Tell Shakti what to set up", but also with the leaked minutes; and that mode's radio sits about 2 px left of the other two, because its long hint wraps and the radio, with no `shrink-0` in its `flex` label (`voice-screen.tsx:354`, `:363`), shrinks.
- **For the fix lane:** the spec's `#account-tasks` locator; the seed's sessions counting a minute each (for example, the seed's owner transaction putting each Command session's `minutes` back to 0, or the seed's sessions started outside today's window), so `voice.spec.ts` sees 30 minutes; and, if the lead agrees, `shrink-0` on the mode radio. Then the prep runs again from the journeys: each project on a fresh database, update and verify.

### Integration prep continued, 02-12-2026, prep lane (cloud VM, worktree `/home/user/shakti-wt/vc1-voice-command`, Postgres 54331, app 3031; `integrate.sh` on 54340): prepped
The lead's answer to the block above: fix the three findings and finish the prep. `origin/main` was still `30060024c` at this lane's start, so nothing more was taken in and no migration moved (0345 to 0348 stand).
- **The three fixes**, each its own commit, pushed:
  1. `e1d89a963`: `voice-command.spec.ts` reads the customer's Tasks section, `page.getByRole('region', { name: 'Tasks' })`, not its heading. The check now expects `For Neha Saini`, as `customers.tasks.forPerson` ("For {name}") writes it; the old `for …` would not have matched the section either.
  2. `da25e5a38`: the journey seed (`e2e/setup/voice-command.ts`, `fileAs`) has the owner put each Command session's `minutes` back to 0 after `voice.session.record` ends it (`update voice_sessions set minutes = 0 where id = …`), so the Executive's and the General Manager's day stays at 30 minutes. Its comments say why.
  3. `21cd3c71b`: `shrink-0` on the mode radio (`voice-screen.tsx:363`).
- **Parts rerun** (the fixes touch lint, format, typecheck, unit, and the build the journeys start):
  - `=== INTEGRATION PARTIAL (lint format typecheck)`: lint 7m23s, every step rc=0.
  - `=== INTEGRATION PARTIAL (unit)`: contracts 355, db 198, domain 3606, web 1423 passed and 1 skipped, ui 107, tokens 146, copy-lint 17, voice 51, voice-agent 36, tally-connector 68 passed and 1 skipped.
  - `=== INTEGRATION PARTIAL (build jsbudget)`: `Tasks: 2 successful, 2 total` (0 cached); "Every page is within its budget (105 pages)". The build holds the new radio class.
- **Journeys and Linux baselines,** each project on a fresh database (`fresh-db.sh shakti-pg-vc1-voice-command 54331`), `heavy.sh pnpm --filter web e2e:snap -- --project=<project> --update-snapshots=changed`, then a second fresh database without updating:

  | Project | Update | Verify |
  |---|---|---|
  | desktop-light | 316 passed, 1 skipped (11.6m); 4 pictures | 316 passed, 1 skipped (11.2m), nothing changed |
  | desktop-dark | 300 passed, 17 skipped (11.0m); 4 pictures | 300 passed, 17 skipped (10.2m), nothing changed |
  | phone | 300 passed, 17 skipped (9.5m); 4 pictures | 300 passed, 17 skipped (9.1m), nothing changed |

  `voice-command.spec.ts` (both cases) and `voice.spec.ts` passed in every run.
- **The pictures** (each opened; `voice-start` measured against its old picture):
  - New, VC1's own, in each project: `voice-command-cards` (a follow-up to confirm, an expired callback, the choice of two leads of one name, a callback for Neha Saini), `voice-command-decided` (put aside, expired, the chosen reading confirmed, the callback confirmed) and `voice-command-gm` (a lead given to Neha Saini, confirmed). Each project seeds its own lead names.
  - `voice-start` (V2's), changed:
    - Desktop, light and dark: the top 360 px are identical. VC1's third mode, "Tell Shakti what to set up", is added, and everything below it is the old picture moved down 68 px with no other difference. "30 minutes left today" as before.
    - Phone: the third mode is added (90 px). In the old picture the first two mode radios were squeezed, since their hints wrap at 400 px; with `shrink-0` they are drawn at full size and their labels start about 3 px further right. The recording question and the rest moved down 90 px, with only the top edge of the disabled "Start talking" button differing (5 rows, subpixel).
  - Committed: `fba610cc5` (desktop-light), `dcbd622ef` (desktop-dark), `bb7b5f128` (phone), each "test(e2e): vc1-voice-command's Linux baselines".
- **For the lead:**
  - The choice radio of VC1's own cards (`voice-commands.tsx:187`, `accent-accent mt-1 size-4`, in a `flex items-start` label) has the same missing `shrink-0`. On the phone, where a reading wraps onto two lines, it is drawn about 12 px wide against 16 px (the phone's `voice-command-cards` records it so). It is outside the three fixes named, so it is left as it is; fixing it changes that one phone picture.
  - `main` moved during this lane to `e8073244f` (RP1a #361). It brings no migration, but `en.json` and the copy-lint config conflict with this branch, and its Reports menu entry changes the menu, so the branch needs `main` again before its pull request.
  - The branch changes no checks file.

### Integration prep after the menu, against `main` `650f41bb9`, 02-12-2026, prep lane (cloud VM, an agent of the lead session, worktree `/home/user/shakti-wt/vc1-voice-command`, Postgres 54331, app 3031; `integrate.sh` on 54340): prepped, but `main` has moved again
- **`main` moved during this lane:** `origin/main` is now `19776343d` (HR2 #364 and #363). HR2 brings `0345_hr2_attendance_review` to `0348_hr2_regularisation_decided_at`, the same numbers as VC1's four migrations. It also changes `nav.ts` (a menu entry), `en.json`, the copy-lint config, the command registry and the machine registry. So this head cannot open its pull request as it is. The branch needs `main` again: its migrations move to 0349 to 0352, followed by every part, the journeys and the baselines.
- **Merged:** `efd00885c` merges `origin/main` `650f41bb9` (RP1a #361, #362 and the menu slice #352) into the branch tip `5d65e1710` (saved in `../vc1-voice-command-premerge.sha`) with a merge commit. `pnpm install --offline --frozen-lockfile` reported "Lockfile is up to date"; the lockfile is unchanged.
- **Conflicts:**
  - `en.json`: resolved with `merge-json.py`; no key changed on both sides.
  - The copy-lint config: resolved with `merge-copylint.py`. It keeps every button name from both sides and adds `main`'s `reportsLink` and `openAgeing`; no name appears twice (399 names).
  - Everything else merged with no conflict marker (the registry, `contracts` and `domain` indexes, `agent-refusals.test.ts`, `reader-parity.test.ts`, `audit.ts`, `contract-values.ts`, `activity-details.tsx`).
- **Migrations:** `main`'s last is still 0344 (J7), so they keep 0345 to 0348. `renumber-migrations.mjs origin/main 5d65e1710` printed each name unchanged (`0345_vc1_voice_command -> 0345_vc1_voice_command` and so on). It left the journal as it was and wrote the four snapshots again with only new `id`s, and nothing else changed. Those snapshot files were put back to the branch's own copies (the `prevId` chain from 0344 is unchanged), so the migration files show no diff. `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` and `machines:docs` changed nothing.
- **Redefinitions checked against `main`'s latest** (`main` brought no migration since the last prep, only seeds for `reports.read`):
  - `voice_sessions_mode_check` (0345): `main`'s only definition is still V2's 0189, `('teach', 'ask')`. 0345 keeps both values and adds `command`.
  - The anonymisation scope: `app.lead_anonymise_scope` is still 0142's table. VC1's trigger `lead_anonymise_scope_drop_voice_commands` and its function `app.drop_anonymised_voice_commands()` sit beside AU1's `lead_anonymise_scope_drop_traces` (0323). Neither name appears on `main`.
  - No other name VC1's migrations define appears in `main`'s migrations: `app.voice_command_confirm_minutes()`, `app.voice_command_session_ok()`, `app.voice_commands_guard()`, `app.voice_command_group_lock()`, `voice_commands_*`. VC1 still leaves `app.platform_only_permissions()` alone. Its foreign keys go to `entities`, `voice_sessions` and `principals`, and the merge does not change those tables.
  - `VOICE_SESSION_MODES` is `main`'s `['teach', 'ask']` plus `'command'`.
  - The agent refusal sweep: `main` added `alsoRequiresByInput` to `needs()` and `reports.report.export` to `INPUTS` and `PEOPLE_ONLY_INPUTS`. VC1's three inputs and `voice.command.propose` stay. VC1's code does not read `alsoRequires` or `command.permission`, so the runner's new `alsoRequiresByInput` check needs nothing from it.
- **Keys used twice:** none. `en.json`, read raw for keys repeated in one object, has none. RP1a's names in the registry, `reader-parity.test.ts` and the indexes (`exportReport`, `read*`, `home*`) do not overlap with VC1's.
- **Typecheck right after the merge** (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total`.
- **Part 1** (`install lint format copylint generated typecheck`): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0, `urls_not_on_54340=0`. Lint took 7m25s. Prettier found nothing.
- **Part 2** (`unit`): `=== INTEGRATION PARTIAL (unit)`, `Tasks: 12 successful, 12 total`:
  - contracts 355 (29 files); db 199 (16 files); domain 3606 (142 files); web 1456 passed and 1 skipped (198 files);
  - ui 107; tokens 146; copy-lint 17; voice 51; voice-agent 36; tally-connector 68 passed and 1 skipped; field 68.
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)` on the third run:
  - Runs 1 and 2 ended `INTEGRATION FAILED`, each on one case: `fail-closed.test.ts > pin_codes returns zero rows when the context has an empty entity scope` (`expected 0 to be greater than 0`), with db at 2797 passed and 1 failed. That failure also stopped the domain and web suites.
  - This failure has nothing to do with the merge. `pin_codes` has no seeded rows, and only other files' fixtures fill it (`fixtures/crm.ts`, `pin-codes.test.ts`). The db suite runs one file at a time, in the order vitest keeps in its results cache (files that failed first, then the longest first). In run 1 `fail-closed` came 17th, before any file that loads pin codes. Once it had failed, the cache put it first.
  - CI has no such cache and orders files largest first, which puts `fail-closed` 84th of 89, after those files. So the db package's local cache (`packages/db/node_modules/.vite/vitest/<hash>/results.json`, ignored by git) was moved aside, and the part was run once more. No code or test changed.
  - W1, D2 and HR1's run files record the same order dependence. It is a follow-up for the lead: the case could load a pin code itself, or skip a table no seed fills.
  - Third run: db 2798 passed (89 files); domain 2182 passed (146 files); web 595 passed and 2 skipped (52 files). `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`): `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`:
  - audit rc=0 (5 moderate, already reviewed and ignored); build `Tasks: 2 successful, 2 total` (0 cached).
  - jsbudget: "Every page is within its budget (107 pages)", with no budget changed. `/inventory/serials/[id]` measures 226.9 kB against 239.
  - gitleaks: rc=0 (30 commits scanned, no leaks found); `.env` back in place.
- **Journeys and Linux baselines:** each project ran on a fresh database (`fresh-db.sh shakti-pg-vc1-voice-command 54331`) with `heavy.sh pnpm --filter web e2e:snap -- --project=<project> --update-snapshots=changed`, then on a second fresh database without updating:

  | Project | Update | Verify |
  |---|---|---|
  | desktop-light | 325 passed, 1 skipped (10.7m); no picture changed | 325 passed, 1 skipped (11.0m), nothing changed |
  | desktop-dark | 309 passed, 17 skipped (10.1m); no picture changed | 309 passed, 17 skipped (10.0m), nothing changed |
  | phone | 309 passed, 17 skipped (9.4m); no picture changed | 309 passed, 17 skipped (8.9m), nothing changed |

  `voice-command.spec.ts` (both cases) and `voice.spec.ts` passed in every run, with no retry.
- **The pictures:** none is new or changed. The menu slice's and RP1a's pictures came in with `main`. VC1's pictures (`voice-command-cards`, `voice-command-decided`, `voice-command-gm`, and V2's `voice-start` with the third mode) mask the side menu (`voice-start.png` opened to check), so the new menu changes none of them. The picture commit was not made, since it would have been empty.
- **For the lead:**
  - `main` must come in again before the pull request (first point above). After it, run the journeys and baselines again: `nav.ts`'s new entry may change desktop pictures outside VC1's.
  - The `shrink-0` on VC1's choice radio (`voice-commands.tsx:187`) from the last entry is still open.
  - The branch changes no checks file.

### Integration prep after HR2, against `main` `19776343d`, 02 to 03-12-2026, prep lane (cloud VM, an agent of the lead session, worktree `/home/user/shakti-wt/vc1-voice-command`, Postgres 54331, app 3031; `integrate.sh` on 54340): prepped
`main` was still `19776343d` at the end of this lane (HR3 has not merged).
- **Merged:** `0f99737d0` merges `origin/main` `19776343d` (#363, the list cursors; HR2 #364) into the branch tip `b8ca8710a` (saved in `../vc1-voice-command-premerge.sha`) with a merge commit. `pnpm install --offline --frozen-lockfile` reported "Lockfile is up to date"; the lockfile is unchanged.
- **Conflicts:**
  - `en.json`: resolved with `merge-json.py`; no key changed on both sides.
  - The copy-lint config: resolved with `merge-copylint.py`; 405 button names, none twice.
  - `screens/audit.ts` (`STATE_GROUP_OF`) and the machine registry (`MACHINES`, `MACHINES_IN_USE`): resolved with `merge-union.py`, VC1's `voice_command` first, then HR2's `regularisation`. Each printed hunk was read; no marker is left.
  - The journal, the four `0345` to `0348` snapshots, `erd.md`, `data-dictionary.md` and `docs/state-machines/readme.md` were taken from `main`, then renumbered and generated again.
- **Migrations:** `renumber-migrations.mjs origin/main b8ca8710a` moved them after HR2's 0348:

  | Was | Now |
  |---|---|
  | `0345_vc1_voice_command` | `0349_vc1_voice_command` |
  | `0346_vc1_voice_command_rls` | `0350_vc1_voice_command_rls` |
  | `0347_vc1_voice_command_one_confirmed` | `0351_vc1_voice_command_one_confirmed` |
  | `0348_vc1_voice_command_group_lock` | `0352_vc1_voice_command_group_lock` |

  - Each moved SQL file is byte for byte the slice's own, and no stale `034x_vc1_*` file is left.
  - Journal times come after 0348's `1796209709731` (0349 at `1796209710731`). The journal rises in time with no repeated tag.
  - The snapshots chain from 0344 to 0352, and 0344 to 0348's are `main`'s. 0352's snapshot holds `voice_commands` and HR2's tables.
  - `pnpm db:generate`: "No schema changes, nothing to migrate".
  - DATABASE §6's `voice_commands` row now says "Built (0349)". `pnpm db:docs` (the data dictionary says "created in 0349") and `machines:docs` (31 files) ran after it. No other document cites VC1's numbers; the earlier reports' numbers are left as written.
- **Redefinitions checked against `main`'s latest** (HR2's 0345 to 0348 redefine none of VC1's objects):
  - No HR2 migration names `voice_sessions`, `voice_command`, `lead_anonymise_scope` or `platform_only_permissions`. HR2's 0345 names `entities` and `principals` only as targets of its own foreign keys, and changes neither table.
  - `voice_sessions_mode_check` (0349): `main`'s only definition is still V2's 0189, `('teach', 'ask')`; 0349 keeps both values and adds `command`.
  - The anonymisation scope: still 0142's table, with AU1's `lead_anonymise_scope_drop_traces` (0323) and VC1's `lead_anonymise_scope_drop_voice_commands`. VC1's functions `app.drop_anonymised_voice_commands()`, `app.voice_command_confirm_minutes()`, `app.voice_command_session_ok()`, `app.voice_commands_guard()` and `app.voice_command_group_lock()` appear nowhere on `main`.
  - `VOICE_SESSION_MODES` is `main`'s `['teach', 'ask']` plus `'command'`. The agent refusal sweep keeps every entry of `main` plus VC1's, and repeats the same 14 keys as `main` does, none new.
  - HR3 (0349, 0350) has not merged. When it does, VC1 moves again, and its migrations redefine none of VC1's objects.
- **Keys used twice:** none.
  - `en.json`, read raw for keys repeated in one object, has none.
  - In `audit.ts`, no field has two kinds and no pair is repeated.
  - `testing/index.ts` and `grants.test.ts` have no repeats. `enum-sync.test.ts` repeats the same values as `main` (`closed`, `rejected`, `rma_raised`).
  - Matrix fixture offsets: HR2 adds `0xb5`, `0xcb` to `0xce`, `0xd8` and `0xdb`, and VC1 uses `0xa9` and `0xaa`, so none collide.
- **Typecheck right after the merge** (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total`.
- **Part 1** (`install lint format copylint generated typecheck`): `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0, `urls_not_on_54340=0`. Lint took 7m19s. Prettier found nothing.
- **Part 2** (`unit`): `=== INTEGRATION PARTIAL (unit)`, `Tasks: 12 successful, 12 total`:
  - contracts 355 (29 files); db 200 (16 files); domain 3659 (143 files); web 1468 passed and 1 skipped (199 files);
  - ui 107; tokens 146; copy-lint 17; voice 51; voice-agent 36; tally-connector 68 passed and 1 skipped; field 68.
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)` on the first run; `fail-closed`'s `pin_codes` case passed, so no cache was moved:
  - db 2824 passed (90 files); domain 2210 passed (148 files); web 595 passed and 2 skipped (52 files);
  - `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`): `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`:
  - audit rc=0 (5 moderate, already reviewed and ignored); build `Tasks: 2 successful, 2 total` (0 cached).
  - jsbudget: "Every page is within its budget (110 pages)", with no budget changed. `/voice` measures 192.4 kB against 201, `/inventory/serials/[id]` 226.9 against 239.
  - gitleaks: rc=0 (31 commits scanned, no leaks found); `.env` back in place.
- **Journeys and Linux baselines:** each project ran in full, which covers the home and menu pictures HR2 changed. Each run used a fresh database (`fresh-db.sh shakti-pg-vc1-voice-command 54331`) with `heavy.sh pnpm --filter web e2e:snap -- --project=<project> --update-snapshots=changed`, then a second fresh database without updating:

  | Project | Update | Verify |
  |---|---|---|
  | desktop-light | 329 passed, 1 skipped (10.5m); no picture changed | 329 passed, 1 skipped (10.4m), nothing changed |
  | desktop-dark | 313 passed, 17 skipped (9.6m); no picture changed | 313 passed, 17 skipped (9.4m), nothing changed |
  | phone | 313 passed, 17 skipped (8.6m); no picture changed | 313 passed, 17 skipped (8.3m), nothing changed |

  `voice-command.spec.ts` (both cases), `voice.spec.ts`, HR2's `attendance.spec.ts` and the home pictures' `targets.spec.ts` passed in every run, with no retry and no flaky case.
- **The pictures:** none is new or changed. HR2's menu entry and home pictures came in with `main`, and VC1 changes neither the menu nor the home screens; its voice pictures mask the side menu. The picture commit was not made, since it would have been empty.
- **For the lead:**
  - The branch changes no checks file.
  - The `shrink-0` on VC1's choice radio (`voice-commands.tsx:187`) is still open, as before.
  - The `fail-closed` `pin_codes` order dependence recorded in the entry above remains a follow-up.
