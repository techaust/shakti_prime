# Talk to Shakti and call transcripts when a service is down (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-voice-fallbacks` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): workers, spend limits, permissions |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built to the early check by seat 15, Opus 5.6 at high (lanes 455 and 502) |
| State | early check: points 3 and 4 without their screens |
| Next step | the lead reads the diff, then a lane with the note "continue" |

## Brief
When live voice, speech or transcription fails, the screen blames the network or says nothing. Read the V1, V2, VC1 and A2 run files and INCIDENTS §17 and §18 first. The items come from [STATUS's open follow-ups](../../10-status.md#open-follow-ups). **Needs:** nothing unmerged.

1. **A text box when live voice is down.** When the voice session cannot start (`apps/web/src/voice/handlers.ts`), Talk to Shakti shows a sentence and a text box that uses the Ask route, under the person's own permissions and Ask's own limits.
2. **The right sentence for the right fault.** `apps/voice-agent/src/session.ts` always reports `voice_network_weak`. Tell a speech or reply service's failure apart from a weak connection, each with its own plain sentence.
3. **Voice spend is seen and can be stopped.** Show the day's and month's voice spend on Integration health and in the assistants' spend. Add a group-wide stop switch an Executive sets, checked before a session starts and audited; a running session ends at its normal limit. **No group cap:** its amount is the owner's and it would sit in an agent's defaults.
4. **A failed transcription says so.** `provider-calls` holds only `transcript_file_id`. Record a failed state with its reason and show it on the call, with a try-again for people who may read the call. `CALL_TRANSCRIBE` stays off by default.

**Early check:** points 3 and 4's commands, migration and tests.

**Files owned:** `apps/web/src/components/voice`, `apps/web/src/voice`, `apps/voice-agent/src/session.ts` and its tests, `packages/domain/src/queries/agents/spend.ts`, the voice part of `apps/web/src/observability/integration-health.ts`, `packages/db/src/schema/provider-calls.ts` and the transcription worker; INCIDENTS §17 and §18's lines.

**Do not touch:** `agent-defaults.ts`, any prompt, `command-sets.ts`, `responders.ts`, `apps/voice-agent/scripts`; the Ask pipeline's own rules; the per-person caps.

**Review checklist:** typed questions pass every check a spoken one does, and VC1's commands cannot be reached by typing; the stop switch is read on the server at each start and fails closed; spend is read only by those who read assistants' spend today; no transcript text or vendor message reaches a log or a person.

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

## Review
