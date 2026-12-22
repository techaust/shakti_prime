# Talk to Shakti and call transcripts when a service is down (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-voice-fallbacks` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): workers, spend limits, permissions |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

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

## Review
