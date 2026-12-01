# VC1 Voice Command mode (Phase 6, wave 3)

| | |
|---|---|
| Branch | `feat/vc1-voice-command` on GitHub, from `main` `31e56c06` (H3 #343 merged; last migration 0304). **Built only after AU1 has merged**: the lead merges `main` into this branch before the build lane opens |
| Runs on | a seat (seats protocol v2.1); the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): spoken words that become a command run as the person, a model given tools, a new route that takes the voice token, and a table only its speaker may read |
| Usage | brief drafted on a seat (brief lane), Opus 5.5 at high, 01-12-2026 14:30 UTC |
| State | briefed (the lead read it 01-12-2026: every point marked lead to confirm is confirmed) |
| Next step | the build lane opens once AU1 has merged and the cap allows; the builder takes main in by a merge commit first |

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

## Review
