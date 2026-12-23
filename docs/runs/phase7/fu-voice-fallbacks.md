# Talk to Shakti and call transcripts when a service is down (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-voice-fallbacks` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): workers, spend limits, permissions |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 15, Opus 5.6 at high (lanes 455 and 502 to the early check, lane 536 to done) |
| State | prepped on `origin/fix/fu-papers` `68e69792d` (seat 10, lane 640) |
| Next step | the lead merges after fu-papers and opens the pull request; CI's run compares the pictures |

## Brief
When live voice, speech or transcription fails, the screen blames the network or says nothing. Read the V1, V2, VC1 and A2 run files and INCIDENTS §17 and §18 first. The items come from [STATUS's open follow-ups](../../10-status.md#open-follow-ups). **Needs:** nothing unmerged.

1. **A text box when live voice is down.** When the voice session cannot start (`apps/web/src/voice/handlers.ts`), Talk to Shakti shows a sentence and a text box that uses the Ask route, under the person's own permissions and Ask's own limits.
2. **The right sentence for the right fault.** `apps/voice-agent/src/session.ts` always reports `voice_network_weak`. Tell a speech or reply service's failure apart from a weak connection, each with its own plain sentence.
3. **Voice spend is seen and can be stopped.** Show the day's and month's voice spend on Integration health and in the assistants' spend. Add a group-wide stop switch an Executive sets, checked before a session starts and audited; a running session ends at its normal limit. **No group cap:** its amount is the owner's and it would sit in an agent's defaults.
4. **A failed transcription says so.** `provider-calls` holds only `transcript_file_id`. Record a failed state with its reason and show it on the call, with a try-again for people who may read the call. `CALL_TRANSCRIBE` stays off by default.

**Early check:** points 3 and 4's commands, migration and tests.

**Files owned:** `apps/web/src/components/voice`, `apps/web/src/voice`, `apps/voice-agent/src/session.ts` and its tests, `packages/domain/src/queries/agents/spend.ts`, the voice part of `apps/web/src/observability/integration-health.ts`, `packages/db/src/schema/provider-calls.ts` and the transcription worker; INCIDENTS §17 and §18's lines.

**Do not touch:** `agent-defaults.ts`, any prompt, `command-sets.ts`, `responders.ts`, `apps/voice-agent/scripts`; the Ask pipeline's own rules; the per-person caps.

**Review checklist:** typed questions pass every check a spoken one does, and a question typed outside a talk never reaches VC1's commands (inside a Command talk typed words are a request, as the box says; the lead's ruling on finding 4); the stop switch is read on the server at each start and fails closed; spend is read only by those who read assistants' spend today; no transcript text or vendor message reaches a log or a person.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-voice-fallbacks <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-voice-fallbacks blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 23-12-2026, seat 10: the prep (lane 640) waits for the lead
Nothing of lane 640 is started. Its note says to stop when the fixes left something open, and two things are (the end of the fixes entry below). Any commit on this branch with the answers lets the lane start.

1. **The stop-switch journey** can meet another talk's journey in the moment that one ends a talk. *Proposed: accept it.* It is on for one page load, it was not seen in three runs, and only a journey is concerned.
2. **The Command cards' heading** says "from what you said" for typed words too. *Proposed: "Shakti set these up from what you said or typed. Nothing is done until you tap Confirm."*, changed by the prep before the pictures, which makes the `voice-command` pictures again.
3. **What the prep takes in.** The lane's note names `fix/fu-sales-truth` and `fix/fu-imports-truth` as next in the queue. *Without another word the prep takes `main` as it is when the lane starts, and neither of them,* and numbers after `main`'s last migration.

### 23-12-2026, seat 10, lane 639: fixes
All nine findings are fixed and the spoken line is in. Two things are left for the lead to rule on before the prep lane (below).

| # | What changed | Its test |
|---|---|---|
| 1 | `readMessage()` in `livekit-room.ts` passes `command` to the page | One valid message of every type, in a list that does not compile until a new type is added |
| 2 | A call's summary is kept and filed under the call, not the event | Try again, then the dial's event again, with a note the filter refuses: speech 1, model 1, one inbox item. It fails with the old key |
| 3 | A try-again an hour old, with no transcript and no run holding the call, reads as failed and can be asked again (`CALL_TRANSCRIPT_REQUEST_MINUTES`; the query and `app.retry_call_transcript()`) | Both sides of the hour, held and not held, in db and in domain |
| 4 | The lead's ruling: in a Command talk the box reads **Type what to set up**, and says that what is typed is a task like what is said. No change to what the worker does with it | The worker's real responder, typed beside spoken: the same masked words, filing, refusals (not allowed, time past, too many) and end at the day's spend. The box in all three modes. A new journey for it; the journey of a question typed outside a talk stands |
| 5 | LiveKit's `lost` counts as weak | `lost` alone, and in turn with `poor` |
| 6 | At one company, both screens say "Talks across several companies are counted only under All companies." | Both components, and both journeys |
| 7 | After `other_file`, a run answers `recent` once the summary is there | A hold that runs out in mid-transcription. It fails without the line |
| 8 | `letRun` is in the button keys | `pnpm copy-lint` |
| 9 | The stop switch is on for one page load; the talks' journeys load `/voice` until a talk can start (`openVoice`) | The journeys themselves |

**The spoken line:** `voice_speech_failed`, in the approved words, said once when a talk goes over to typing because the speech service failed. A weak connection keeps its own line.

**The merge workflow's rules** (its own jq, over this branch's changed files against `main`): `EVAL_PATHS` answers `false`, `checks_path` answers no file, and no `package.json` changes. A control path answered `true`.

**Checks**
- `pnpm test:security` in full, on a database only two of its own files had used: db 3,569, domain 2,762, web 750 passed and 3 skipped (the same three as before).
- Unit tests: contracts 377, domain 4,252, db 208, web 1,763 passed and 1 skipped, voice-agent 71, voice 51, ui 110, tokens 146, copy-lint 20, tally-connector 148 passed and 1 skipped.
- `pnpm lint` (whole repository), `pnpm typecheck`, `pnpm format:check`, `pnpm copy-lint`: passed. Lint ran before one last edit to `agents.spec.ts` and `integrations.spec.ts`.
- `pnpm build` and `pnpm --filter web js-budget`: passed. **`/voice` is still 205.9 kB of 206**, Integration health 257.6 of 258, Admin › Agents 246.8 of 247. No limit was raised.
- `pnpm db:docs` changed nothing. `check-doc-links.py`: one finding, this run file linked from nowhere, as before.
- **Plan** of the changed read (`EXPLAIN (ANALYZE, BUFFERS)` as the tables' owner, 200 calls of 50,157, rolled back): bitmap scan on `provider_calls_pkey`, 0.38 ms.

**Journeys** (pictures ignored)
- The whole suite in the three projects, one after another on one fresh database: 1,174 passed, 49 skipped, 2 failed, none flaky. Every journey of this slice passed, the new one and the stop switch included.
- The 2 failures are one journey, `leads.spec.ts` "within its weight", in `desktop-dark` and `phone`: the tele-caller's `/leads` page was 58.9 kB against a budget of 55. Each project adds leads to her list, so the later projects meet a longer one; CI gives each project its own database.
- **Part of it was this slice's.** The three leads its seed gave her added 0.7 kB to a page already at its limit (54.9 kB without them, 55.6 with them, on the list as `desktop-light` met it). They now belong to the Lead Converter, whose calls are the ones transcribed. No budget was raised.
- After that change: `call-transcript` in the three projects, then `voice`, `voice-command`, `agents` and the converter's own (`converting`, `finance`, `help`, `incentives`, `reservations`, `sizing-agent`) passed. Typecheck, the lint of `apps/web/e2e` and Prettier passed. Only journey files changed, so no suite was run again.
- **`desktop-light` alone on a fresh database, seeded once, as CI runs it: 419 passed, 2 skipped, none failed or flaky.** `/leads` measured 54.2 kB of its 55 kB there. `desktop-dark` and `phone` were not run alone on a fresh database after the change; by the code they get the same page from the same seed.

**Pictures to make again (prep lane):** `admin-agents` and `integration-health`, in all three projects, as named before; both are taken at one company, so both also gain the new sentence. No other picture should change: no picture shows a Command talk's text box.

**Warnings for the prep lane**
- **`/leads` has 0.8 kB left** of its 55 kB document budget on this branch (54.2 kB, above). Every staff page carries the shell's words and the error sentences, so taking `main` in may push it over. The journey that checks it is `e2e/leads.spec.ts`.
- **`/voice` has 0.1 kB left** of its 206 kB of JavaScript.
- **Name a journey by its path** (`e2e/voice.spec.ts`). Playwright matches a name against the whole path, so the bare word `voice` also matches a worktree folder called `fu-voice-fallbacks` and runs every journey.
- Two questions for the lead stand at the end of this entry; the second decides whether the `voice-command` pictures change.

**Migrations:** this branch's `0415_fu_voice_fallbacks_rls` was edited in place, since it is not on `main`; the numbers are as they were. All migrations applied to an empty database.

**Assumptions**
- The one-hour rule is safe against QStash's later tries: one that still comes finds the call held or done, and pays nothing.
- The brief's checklist line on typed commands was corrected to the ruling, as the review asked.

**Left open, for the lead to rule on before the prep lane**
1. **The stop switch can still meet another talk's journey.** It is on for one page load. A talk's journey that ends a talk in that moment reads its minutes again and would be told that talks are stopped, so its next start would be missing. Not seen in three runs. To close it, the stop-switch journey would have to run apart from the others. The other choice is to accept it.
2. **The Command cards' heading says "from what you said" for typed words too** ("Shakti set these up from what you said. Nothing is done until you tap Confirm."). "From what you said or typed" would be exact. It changes the three `voice-command` pictures in each project, so it is best settled before the pictures are made.

### 23-12-2026, seat 15: done (lane 536)
Points 1, 3 and 4 are built, and point 2 except one spoken line. This adds to the early check below and settles its first two "Uncertain" items.

**What point 2 leaves out**
- **Left out:** when the speech service fails, Shakti says nothing aloud. The page says it instead.
- **Why:** a spoken line is a voice prompt, and the brief says to touch no prompt. The only existing line, `voice_network_weak`, blames the network.
- **The change it needs:** a new file `packages/contracts/src/templates/voice/voice-speech-failed.json`, its entry `voice_speech_failed` in `TALK_PROMPTS` (`voice-prompts.ts`), and one line in `fallBack()` of `apps/voice-agent/src/session.ts` that says it when the cause is `speech`. Proposed words, for approval: "Abhi aapki awaaz sun nahi pa rahi hoon. Dikkat hamari taraf hai. Screen par likh dijiye." ("I cannot hear you right now. The problem is on our side. Please type on the screen.")

**First, the claim and the wrong label**
- One summary run at a time holds a call: `provider_calls.summary_claim_id` and `summary_claimed_until`, `app.hold_call_summary()` and `calls.summary.hold` (the platform's). The hold lasts 90 seconds and ends by itself. A run that finds the call held is delivered again later, and that wait is not recorded as a failure.
- Tested with a redelivery and a try-again at the same moment on two connections: one paid. A dead worker's hold expires.
- An error before the call was read, or on a call outside the coverage, no longer marks it as failed, unless a person had asked.

**Point 1, typed questions** (`components/voice/typed-question.tsx`)
- `/voice` shows a text box when a talk cannot start or breaks off, when talks are stopped or not set up, and when the day's minutes are used. Only holders of Ask's permission get it.
- It sends the question and its conversation to `POST /api/v1/ask` and nothing else, whatever mode was chosen, so it cannot reach Command. The journey fails a Command start and checks what was sent.
- The reading of Ask's stream and the answer view moved out of `ask-screen.tsx` into `ask-question.ts` and `ask-turn.tsx`, used by both screens.

**Point 2, the right sentence**
- The worker sends the faults standing now: `speech`, `voice`, `reply` or `network`. The page shows one sentence for each. Only a weak connection is spoken as one.
- The page tells the worker when LiveKit has called the person's own connection poor for 10 seconds (`WEAK_AFTER_MS`, my choice).

**Point 3:** voice spend shows under AI spend on Integration health and in its own section on Admin › Agents, outside the agents' totals. The stop switch is there too, for an Executive viewing all companies; a General Manager reads its state. `/voice` says when talks are stopped.

**Point 4:** a call on the timeline says why it has no transcript, with Try again where that can help. The state goes as flat fields in the row's payload.

**Documents:** INCIDENTS §17 and §18, and the lines of §16 and of phase2 §7.5 that this made untrue; DATABASE and SECURITY for the claim.

**Migrations:** 0414 and 0415 were generated again in this lane, so the claim is in them. 0415 redefines `app.voice_session_open()` and `app.attach_call_transcript()`: check both against `main`'s latest when renumbering.

**Tests added in this lane:** the two-connection claim, its expiry, the wrong label and the timeline in `copilot-runs.test.ts`; 3 cases for the hold in `transcript-failures.test.ts`; the worker's faults in `session.test.ts`; `ask-question.test.ts` (3), `call-transcript.test.tsx` (3), `voice-spend-section.test.tsx` (2), and cases in `livekit-room.test.ts` and `voice-screen.test.tsx`. Journeys: `call-transcript.spec.ts` (new), a General Manager's typed question and the fault sentences in `voice.spec.ts`, the stop switch in `agents.spec.ts`, and voice spend in `integrations.spec.ts`.

**Checks**
- `pnpm test:security` in full on a fresh database: db 3,568, domain 2,759, web 750 passed and 3 skipped (the three this slice does not touch, as at the early check).
- An earlier full run, on the database the journeys had used, stopped at `alert-counts.test.ts`: the journeys' seed had left the Co-pilot setting that the test adds. The test is unchanged.
- **Journeys** (`voice`, `voice-command`, `agents`, `integrations`, `call-transcript`, `copilot`, `ask`, `click-to-dial`, all three projects) with pictures ignored: 105 passed, 4 skipped. The 4 are the two stop-switch journeys, which only `desktop-light` runs.
- Unit tests: contracts 377, domain 4,252, db 208, web 1,759 passed and 1 skipped, voice-agent 66.
- `pnpm typecheck`, `pnpm format:check`, `pnpm copy-lint`: passed. `pnpm db:docs` and `machines:docs` changed nothing. After them only `apps/voice-agent/src/session.ts` changed; its workspace's typecheck and unit tests, and Prettier on the file, passed again.
- `pnpm build` and `pnpm --filter web js-budget`: passed on the final web code (137 pages within budget).
- `pnpm lint`: the whole-repository run had one finding, in `apps/voice-agent/src/session.ts`. It is fixed and that folder's lint is clean since; the whole run was not repeated.
- `check-doc-links.py`: one finding, below.
- **Found and fixed on the way:** the timeline first carried the transcript state as a nested value, which its contract refuses, so the timeline of a customer with a failed transcript would not have loaded. The new timeline test caught it.

**Plan** (`EXPLAIN (ANALYZE, BUFFERS)`, local, in a transaction rolled back): the transcript states of 200 calls, read by the owner of the tables, with 50,000 calls added: bitmap scan on `provider_calls_pkey`, 0.74 ms. The policy's own cost is not in it.

**For the prep lane**
- **Make again:** `admin-agents.png` (`agents.spec.ts`) and `integration-health.png` (`integrations.spec.ts`), each in `desktop-light`, `desktop-dark` and `phone`. Both pages are taller.
- **Not compared:** I ran outside the Playwright image, where every picture differs by 1 to 2 % of its pixels, which I take to be fonts. A journey stops at its first differing picture, so `voice-live.png` was never compared; I expect no change to it.
- **New seed rows:** three leads of the tele-caller in company 1, each with a logged call (`e2e/setup/copilot.ts`). I did not check the pictures of specs I did not run.
- **`/voice` is at 205.9 kB of its 206 kB budget.** The next merge with `main` could push it over. I did not raise the budget; the answer view already loads only with the first question.

**Found outside this slice, not changed**
- **The Agent Inbox can approve the wrong suggestion.** In one of six runs of its journey (`agents.spec.ts`, "a Suggest item opens the customer…"), pressing `A` with a Suggest card in focus sent `approveSuggestion`, and the server approved a suggestion. `onKeyDown` in `inbox-screen.tsx` acts on `items[active]`, not on the card that has the focus. I think the focus came before the page was ready, but I did not reproduce it. The file is unchanged by this slice. It deserves its own fix.
- **A Command talk's cards may not appear live.** `readMessage()` in `livekit-room.ts` has no case for the worker's `command` message, so a real LiveKit room would drop it; the journeys use a fake room and miss this. Read in the code, not tested.

**Assumptions**
- Used-up minutes count as "cannot start", so the text box shows then too.
- INCIDENTS §16 is outside the lines the brief names, but its statement that no switch exists had become untrue, so I changed it.
- `calls.summary.hold` writes no audit row: it is a short lock, not a business change.

**Left for the lead:** `check-doc-links.py` still names this run file as linked from nowhere.

**Skills loaded:** `add-command`, `vercel-react-best-practices` and `web-design-guidelines`. The last one fetches its rules from a site this slice may not reach, so I followed `docs/08-design-system.md` instead.

### 22-12-2026, seat 15: early check (lanes 455 and 502)
Built: the schema, migrations, commands, queries and worker of points 3 and 4, with their tests. Nothing on a screen yet except labels in the Activity log.

**The points against the code as it was:** neither was built already. No switch stopped voice (only the per-person caps), voice cost was only on `voice_sessions`, and a skipped or failed transcription left no trace on the call.

**Point 3, voice spend and the stop switch**
- `voice.stop.set` (`packages/domain/src/commands/voice/stop.ts`; `admin.flags.write`, for people only, in a request for every company) sets the group's `feature_flags` row `voice.stopped`, and is audited once as itself.
- `app.voice_session_open()` reads the switch in each start's own transaction, before it writes or ends anything, and answers `stopped`; `voice.session.start` refuses with `voice_stopped`. A running talk is untouched. If the switch cannot be read, the statement fails and nothing starts.
- `app.voice_spend()` gives sums only, to the holders of either agent control. `readVoiceSpend` feeds `readAgentSpend` (`aiSpend.voice` in Integration health's data) and `loadAgentSettings` (`voice`, with `stopped`).

**Point 4, a failed transcription**
- `provider_calls` has `transcript_failure`, `transcript_failed_at` and `transcript_requested_at`. The failure is one of eight codes, never the vendor's words.
- `calls.transcript.record_failure` (the platform's) is written by the summary worker (`summarise-call.ts`); attaching a transcript clears it.
- `calls.transcript.retry` (`crm.lead.read` over the call's lead, for people only) clears the failure and emits `calls.transcript.requested`, which the same worker handles under the same switch, coverage and caps. It is refused when the recording itself is the cause (`too_long`, `not_wav`, `recording_gone`).
- `callTranscriptStates` reads the state for a page of calls. It is not wired to the timeline yet.
- `CALL_TRANSCRIBE` is unchanged: off by default.

**Migrations:** `0414_fu_voice_fallbacks` (generated) and `0415_fu_voice_fallbacks_rls` (custom). The second redefines `app.voice_session_open()` and `app.attach_call_transcript()`; check both against `main`'s latest when renumbering.

**Tests added:** `voice-stop-spend.test.ts` (4) and `transcript-failures.test.ts` (7) in db; `voice-stop.test.ts` (4) in domain, a block of 8 in `copilot-runs.test.ts` (failures and the retry), entries (one with its reason, `voice.stop.set` in the reviewed list of `refusal-coverage.test.ts`: the switch names no company) in the reader-parity, refusal, grants, enum, Phase 4 sweep and privacy lists; one case in web's `voice/handlers.test.ts`, and lines in the copilot worker and Integration health tests.

**Checks**
- `pnpm test:security` in full on a fresh database: db 3,565, domain 2,754, web 750 passed and 3 skipped (in `phase4-identity.test.ts` and `customer-documents.test.ts`, which this slice does not touch).
- Unit tests: contracts 377, domain 4,252, db 208, web 1,748 passed and 1 skipped.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm copy-lint`: passed on the final code. `pnpm db:docs` and `machines:docs` are current.
- `pnpm build` and `pnpm --filter web js-budget` passed (137 pages within budget) before the last code edit outside tests, one more reason in `API_ERROR_REASONS`; I did not run them again after it.
- `check-doc-links.py`: one finding, below. No journey was run: no screen changed.
- Failures on the way, each fixed: the new columns, check and definer were missing from the enum, privacy and Phase 4 sweep lists; the API document named a reason the contracts did not; `refusal-coverage.test.ts` found no wrong-company case for the new commands; the data dictionary was stale. `fail-closed.test.ts` failed only on a used database, where test runs had left agent principals; it passes on a fresh one.

**Plans** (`EXPLAIN (ANALYZE, BUFFERS)`, local, the definer's query as its owner)
- Voice spend, with 8,000 sessions added in a transaction rolled back: index scan on `voice_sessions_started_idx`, 660 rows of the month, 0.63 ms.
- The switch: sequential scan of `feature_flags` (9 rows), 0.02 ms.
- Transcript states, 200 calls of a 214-row table: sequential scan, 0.75 ms. This shows nothing about a large table; the read is by primary key and I have not measured it at size.

**Assumptions**
- The switch reuses `feature_flags` instead of a new table. Never set means not stopped. The generic `admin.flag.set` can set the same key, under the same permission; the field app's `/me` lists the flag with the others.
- Only Executives hold `admin.flags.write`, so a General Manager sees the switch and cannot set it.
- Voice spend stands beside the agents' totals, not in them. A talk across several companies is left out when the viewer is narrowed to one.
- With the speech switch or the Co-pilot off, an ordinary call records no failure; a person's try-again always records what stopped it.
- An error that the queue delivers again shows as failed until a delivery succeeds.

**Uncertain**
- Nothing claims the call while a transcription runs, so an automatic redelivery and a person's try-again at the same moment could each pay for one; only one transcript is kept. The try-again itself works once per failure.
- A database error while the worker first reads a call could mark a call outside the coverage as failed (`service_unavailable`). I did not test this.
- `calls.transcript.requested` needs its QStash URL group (`evt-calls.transcript.requested`) once hosting exists; the publisher makes it on first use.

**Left for the lead:** `check-doc-links.py` names this run file as linked from nowhere (`docs/runs/phase7/readme.md` on the branch predates `main`'s line for the push). I did not change that file.

**Skills loaded:** `add-command`.

**Not started:** points 1 and 2; the screens and server actions of 3 and 4; the journeys; INCIDENTS §17 and §18. Point 2 may meet a stop trigger, because the voice agent's sentences live in files this slice may not touch.

### 23-12-2026, the lead's answers before the prep

1. **The stop-switch journey:** accepted for its one page load, on one condition: it and the talks' journeys must not run at the same time in CI. The journeys run in two parts now (`apps/web/e2e/support/parts.ts` on `main`): see that the switch's journey stands in the other part than `voice.spec.ts` and `voice-command.spec.ts`, by moving it to a spec of its own if it must, and say where it stands.
2. **The heading:** yes, "Shakti set these up from what you said or typed. Nothing is done until you tap Confirm."
3. **The prep takes in** `origin/fix/fu-papers`, which holds `main` (pull request 454), both sales slices (#455, #456) and the papers (migrations to 0428), and numbers after it. `/voice` and the others have lower limits there, and none is raised.

## Review

### 23-12-2026, seat 13: review of `ff9c63dad` (lane 607)
**One high finding blocks the merge (1). Three medium and five low ones follow.** The claim on a call's summary holds: nothing was paid twice in 18 rounds of eight deliveries at once. Finding 2 is a second payment with no race.

Seat 5's findings are on another branch, `claude/upbeat-maxwell-eqjlpg` (`e7817814d`). I checked each of its seven and kept them all, marked with its number. Findings 2, 7 and 8 are its own; it found 1, 3, 4 and 5 as well.

| # | Severity | Where | What is wrong, and when it shows | Fix |
|---|---|---|---|---|
| 1 | **High**, confirmed (H1) | `apps/web/src/components/voice/livekit-room.ts`, `readMessage()` | **The builder's finding is right: a Command talk's cards never appear in a real room.** The worker sends `{ type: 'command', groupId }` (`session.ts:498`), `readMessage()` has no case for it, and `default` drops it. Every other message type has a case. **Failure:** an Executive asks for a task, Shakti says the card is on the screen, and none comes. It appears only if they reload `/voice` before the proposal expires (15 minutes). `main` has the same gap. The journey misses it because its fake room bypasses this file. **Ran:** the real `liveKitVoiceRoom()` with a fake client. The contract accepts the message and the page never gets it. | Add `case 'command': return isText(value.groupId, 36) ? { type: 'command', groupId: value.groupId } : undefined;` (or a UUID check). In `livekit-room.test.ts`, send one valid message of **every** `VoiceRoomMessage` type and expect each back, with the list typed so that a new type fails to compile until it is added. |
| 2 | **Medium**, confirmed (M1) | `packages/domain/src/ai/copilot/summarise-call.ts:453`, `:595` | **A try-again can pay the model twice and file the same suggestion twice, with no race.** A call can now have two events, the ended dial's and the try-again's, and only a kept note tells the second that the work is done. **Failure:** the speech service is down, the person presses Try again, and the output filter refuses the note (it held a phone number). The dial's event, delivered again, asks the model again. **Ran, under Needs approval:** speech 1, model 2, two items in the Agent Inbox. With a note that is kept: model 1, one item. | Key the summary's steps by the call, not the event: `eventId: job.providerCallId` in the `runCopilot()` call, and `copilotAnswerKey(job.providerCallId)` at 453. Seat 5 tried it: model 1, one item, its 43 tests green. By reading, a try-again exists only while there is no transcript, so no earlier step blocks it. Add the case as a test. |
| 3 | **Medium**, confirmed (L1; seat 5 ranked it low) | `queries/calls/transcript-states.ts`; `app.retry_call_transcript()` | **A try-again whose worker dies leaves the call on "being made again" for good, with nothing to press.** The request clears the failure, and only a worker that lives to its end writes a new one. **Failure (by reading):** the route is stopped at 60 seconds on each of the queue's tries, since a piece sent just before the 45-second limit may run 15 seconds more. The person reads "Refresh the page in a few minutes" for days. Only an Executive's Send again on Integration Health helps. **Ran:** a worker process killed while transcribing, then the clock moved three days on: the state is still `requested`, and a new press is refused with `call_transcript_not_failed`. | After a time longer than QStash's last retry (say one hour after `transcript_requested_at`), with no transcript and no live hold, read the state as `failed`, `service_unavailable`, `canRetry: true`, and let the definer accept that call. Test both sides of the hour. |
| 4 | **Medium**, confirmed (seat 5 ran it, I read it); **the lead decides** (M2) | `voice-screen.tsx`, `LiveTalk`; `session.ts`, `onPage()` | **Typing can still reach Command, from inside a talk.** The new text box cannot (see below). The talk's own box, shown on push-to-talk, sends `{ type: 'text' }` in every mode, and in a Command talk the worker hands it to `commandResponder`, which files a proposal. This is older than the slice, but the slice adds a way in (`weak_connection`). It passes the same checks as speech, and nothing runs without the person's tap. **The two rules disagree:** this brief's checklist says "VC1's commands cannot be reached by typing"; PRD AI-03 asks for a text fallback in Command too. | If the brief stands: no text box in a Command talk (keep the hold button), and the worker ignores `text` when `metadata.mode` is `command`, with a test of each. If the PRD stands: no code; correct the checklist's line. |
| 5 | Low, confirmed; one line (L3) | `livekit-room.ts`, `connectionQualityChanged` | **A connection that gets worse counts as recovered.** Anything but `poor` clears the 10-second timer, LiveKit's `lost` included. A connection moving between `poor` and `lost` is never called weak. **Ran:** `poor` then `lost` leaves no timer running; `lost` alone starts none. | `if (quality !== 'poor' && quality !== 'lost')`, with a case in the test. |
| 6 | Low, confirmed by reading | `voice-spend-section.tsx`; `app.voice_spend()` | **One company's voice spend reads far too low.** A talk covers every company its person is viewing, and one across several is left out of each. An Executive who picks a company can read "₹0.00 in 0 talks" while talks were paid for. Leaving them out is right; not saying so is not. | At one company, add a sentence such as "Talks across several companies are counted only under All companies.", on both screens. |
| 7 | Low, confirmed (L2) | `summarise-call.ts:581` | **A run whose hold ran out does not notice, and pays the model as well.** It cannot happen within today's limits (see the claim below), so this is a second guard only. | After `other_file`, answer `recent` when `summaryRecorded(job)`. |
| 8 | Low, confirmed; one line (L4) | `tools/copy-lint/copy-lint.config.json` | The new button key `letRun` is not in the pattern of button keys (`limits[0]`), so its length is never checked (16 characters now, 24 allowed). | Add `letRun`. |
| 9 | Low, plausible | `apps/web/e2e/agents.spec.ts:232` | **The stop-switch journey can fail another journey.** It stops talks for the whole group while `workers: 2` and `fullyParallel` run `voice.spec.ts` or `voice-command.spec.ts` beside it, whose `/voice` then has no Start talking. CI fails on a flaky journey. In a whole run they are far apart; in a run of these files alone they are not. Not run. | Keep the switch on for one page load only, and let the talks' journeys reload `/voice` until Start talking is there (`expect().toPass()`). |

**The claim on a call's summary** (probes on this slice's own database, separate connections, the real `summariseCall` and definers)
- **A redelivery and a try-again at once:** 18 rounds, each with one failed delivery, a person's try-again, then eight deliveries at the same moment, repeated until all settled. One transcription, one model call and one summary in every round. No round was left held or marked failed.
- **The probe can fail:** with `app.hold_call_summary()` changed to give every run the hold, five rounds paid 7 or 8 times each. The function was put back, compared byte for byte, and three more rounds paid once.
- **A dead worker:** killed with SIGKILL while transcribing. Read just after, its hold had 87 seconds left, and the next delivery was told to wait and paid nothing. The event is not lost, since QStash's later tries come after the hold. What the person sees is finding 3.
- **A hold that runs out during a slow run does pay twice** (forced by moving the time back). Two were paid and one transcript was kept. **By the code it cannot happen as built:** a run stops asking the speech service 45 seconds into its delivery, a piece already sent ends within 15 more, and the hold lasts 90 seconds from a later start. Keep the hold longer than that if any of these limits changes.

**The two redefined definers:** compared line by line with `main`'s latest (`0194` for `app.voice_session_open()`, `0211` for `app.attach_call_transcript()`). Each has only the change its comment names. No migration on another open branch touches either.

**Checked and sound**
- **Typed questions:** `TypedQuestion` sends the question and conversation to `POST /api/v1/ask` and nothing else. It is shown only to holders of Ask's permission, and the route checks again. No mode, group or proposal is sent.
- **The stop switch:** only a holder of `admin.flags.write:all` (Executives), never an agent, in a request for every company. It is read in the start's own transaction before anything is written. A company's own row changes nothing, and a talk under way goes on.
- **Voice spend:** sums only, for holders of either agent control, on both pools; anyone else is refused in the definer.
- **The new definers:** each checks its permission in its body, sets `search_path = ''`, revokes execute from `public` and `readonly_reporter`, and fails closed on a null company.
- **What people and logs see:** codes only on the call, in the audit row and on the screen; no vendor message in the rows or messages this slice adds.
- **The faults:** a refusal (a limit, a permission) is not shown as a service failure.

**For the prep lane**
- `main` now has its own `0414` and `0415`: this slice's two move after them. DATABASE cites both numbers in seven places (lines 215, 216, 243 to 246 and 748), and `docs/data/` is generated again. A trial merge conflicts only in `docs/data/data-dictionary.md`, `docs/data/erd.md` and the migrations' `meta` files.
- `/voice` is 0.1 kB under its JavaScript budget, and finding 1's case adds to the room's own file, which loads only when a talk starts.

**Suites, on this slice's own database**
- `pnpm test:security` in full: db 3,568, domain 2,759, web 750 passed and 3 skipped, the same three the builder names. The slice's own four files also passed alone first (14 and 47).
- Unit tests: voice-agent 66; 71 in the changed folders of `apps/web`. `pnpm copy-lint` and `pnpm typecheck` passed.
- The probes ran on the same database, most before the full suite and finding 2's after it, and left calls, runs and leads of company 3 in it. Take a fresh one before any journey.

**Not run or not looked at**
- **No journey was run, since I cannot sign in to them here.** I read the specs of `agents`, `call-transcript`, `integrations`, `voice` and `voice-command`, not a run of them.
- **No screenshot was looked at:** the branch changes none. `admin-agents` and `integration-health` are still to be made again, so the layout, dark and phone checks of the new parts are open until the prep.
- No build, JavaScript budget, whole-repository lint or `EXPLAIN` of my own; I rely on the builder's.
- No real LiveKit room, speech service or QStash: finding 1 was run on the real adapter with a fake client, and how often and when QStash tries again is assumed, not tested.

## Integration prep

**Not ready to merge as it stands (seat 10, 23-12-2026, 16:10 UTC).** This prep holds `fix/fu-papers` and numbers the migrations 0429 and 0430. The lane's note was changed at 14:45 UTC, after the prep had started, and the seat did not pass the change on: the slice goes after `fix/fu-money-confirm`, which holds 0429 to 0436. A trial merge with that branch has conflicts (`contract-values.ts`, `contract-values-by-area/calls.ts`, `command-inputs.ts`, `copy-lint.config.json`, `05-database.md`, the generated documents and the migrations' journal and snapshots). The seat goes on with the lane: it takes `fix/fu-money-confirm` in, renumbers after 0436 and runs the checks again. The results below are those of the tree before that.

### 23-12-2026, seat 10, lane 640 (cloud: Postgres 54331, app 3031; the integration database on 54340)
**The merge**
- **Taken in:** `origin/fix/fu-papers` at `68e69792d`, which holds `main` at `04af8a9dd` (#454), both sales slices and the papers. Premerge `fde1a8fd1`, merge commit `c86e91ed5`.
- **Migrations:** 0414 and 0415 are now `0429_fu_voice_fallbacks` and `0430_fu_voice_fallbacks_rls`, their SQL unchanged. `pnpm db:generate`: "No schema changes, nothing to migrate". `05-database.md` cites the new numbers, and `pnpm db:docs` made `docs/data/` again. The reports above keep the old numbers.
- **By hand:** `CALL_TRANSCRIPT_FAILURE_VALUES` moved to `contract-values-by-area/calls.ts`, since `contract-values.ts` now only passes names on; and in `05-database.md` the papers' row of `files` stands beside this slice's row of `feature_flags`.
- **Redefinitions, each compared with the latest version taken in:**

  | Function | Latest before | What differs |
  |---|---|---|
  | `app.voice_session_open` | 0194 | the stop switch is read before anything is written |
  | `app.attach_call_transcript` | 0211 | an attached transcript clears the failure |

  New, each defined nowhere else: `app.voice_spend`, `app.record_transcript_failure`, `app.retry_call_transcript`, `app.hold_call_summary`, and three check constraints of `provider_calls`. No existing check constraint and no foreign key is redefined.
- **Shared lists:** `en.json` has no key twice and none that both sides changed; all 57 of the slice's keys and all 116 of the other side's are in the merged file. No line that both sides added stands twice in a list.
- **Typecheck right after the merge:** 12 of 12 tasks.

**The lead's two answers**
- **The stop-switch journey** stands in `e2e/agents.spec.ts`, which is in part 1 (the cut is `loans.spec.ts`); `voice.spec.ts` and `voice-command.spec.ts` are in part 2. In CI the two parts run on separate databases, so they cannot meet, and nothing was moved. If the cut in `parts.ts` ever moves before `agents.spec.ts` or after `voice-command.spec.ts`, this must be looked at again.
- **The Command cards' heading** is changed (`008b0491f`).

**`integrate.sh`, in parts, through the lock, without e2e, on `008b0491f`**

| Part | Verdict | Result |
|---|---|---|
| install, lint, format, copylint, generated, typecheck | `INTEGRATION PARTIAL` | all `rc=0` |
| unit | `INTEGRATION PARTIAL` | contracts 381, domain 4,292, db 208, web 2,019 passed and 1 skipped, voice-agent 71, voice 51, ui 122, tokens 146, copy-lint 20, tally-connector 148 passed and 1 skipped, field 250 |
| security, dbverify | `INTEGRATION PARTIAL` | db 3,609, domain 2,830, web 799 passed and 3 skipped |
| audit, build, jsbudget, gitleaks | `INTEGRATION PARTIAL` | 137 pages within budget, no leaks in 121 commits |

**Weights, no limit raised:** `/voice` 182.8 kB of 191, Admin › Agents 201.0 of 211, Integration health 199.9 of 210, `/leads` 185.1 of 194.

**Fixed:** nothing broke in the merge, and Prettier had no finding.

**Journeys and pictures** in the Linux image, one run a project and part with `--update-snapshots=changed`, each on a fresh database. No comparing run was made: it is CI's on the pull request.

| Project | Part 1 | Part 2 |
|---|---|---|
| desktop-light | 231 passed, 2 skipped | 240 passed |
| desktop-dark | 223 passed, 10 skipped | 219 passed, 21 skipped |
| phone | 223 passed, 10 skipped | 219 passed, 21 skipped |

None failed and none was flaky. The same five pictures changed in each project, 15 in all. Every one was opened (the two long phone pages in parts, around the change and at both ends), and compared with its old one by pixels to find where it differs; on desktop the masked menu was left out of the comparison:
- **`admin-agents`**: the new Talk to Shakti part, with the voice spend, the sentence about talks across several companies, and whether new talks may start. The page is taller by that part and nothing else differs.
- **`integration-health`**: the new Talk to Shakti lines under AI spend, with the same sentence. Nothing else differs.
- **`voice-command-cards`, `voice-command-decided`, `voice-command-gm`**: the heading's one line, "from what you said or typed". Nothing else differs.

**For the lead** (nothing here was changed)
- `05-database.md` still cites 0415 for `app.labels_for_print`, which is fu-papers's line; its migration is 0425 now.
- **Two faults on phone, already in the old pictures:** on Admin › Agents the autonomy box and Save limit run past the right edge of their card, and in the top bar the company switch's arrow is drawn over the search icon.
- `008b0491f` has its attribution lines in its subject, because the blank line was missing. It is left as it is.
