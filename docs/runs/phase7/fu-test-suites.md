# The suites: refusals that prove a refusal, and tests that hold under load (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-test-suites` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the security suites' own truth |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

## Brief
Some suites pass for the wrong reason, and some fail for one. Read TESTING first. The items come from [STATUS's open follow-ups](../../10-status.md#open-follow-ups). **Needs:** nothing unmerged.

1. **A refusal is a refusal.** `packages/db/tests/security/phase5-isolation.test.ts` and `phase3-isolation.test.ts` count any error as one, so a definer that fails on the sweep's arguments passes. Use the shared `packages/db/src/testing/sweep.ts`, which gives the SQLSTATE and `REFUSED`, as `phase4-sweep.test.ts` does. Every case that then fails is either given valid arguments or is a real leak. **A real leak stops the slice:** report it as `blocked` with the evidence and no fix in the open; the lead decides at once.
2. **`readonly_reporter` is really read as.** The Phase 5 cases read only the catalogue. Sign in as that role on the local database, with one row it may read as the control, then each refusal.
3. **Tests that build "today" from the UTC day** (`finance.test.ts`, `imports.test.ts`, `subsidy.test.ts`, `phase4-sweep.test.ts`, `phase5-isolation.test.ts`, `packages/db/src/testing/sweep.ts`, `apps/web/tests/sync-exit.test.ts`) use India's day where the code under test does. Leave the monthly partition tests in UTC. Prove it by running them with the clock on both sides of 18:30 UTC.
4. **Stock fixtures clean up after themselves.** `packages/domain/tests/stock/stock-fixture.ts` adds three hubs a call, so `listHubs` reads thousands on an aged database and passes 20 seconds. Remove what the fixture made. Then time `listHubs` with 300 hubs: if it misses 300 ms, say so with its plan, for a slice of its own.
5. **`lead-anonymise-complete.test.ts`** failed once in its set-up under load (`actionId` null). Find the cause and fix it; if it does not come back in 50 loaded runs, say so and leave it.
6. **Tests that read the whole source under a 5-second limit:** `event-emitters.test.ts`, `client-namespaces.test.ts`, `voice-token-routes.test.ts` and the Tally connector's `sync.test.ts` set their own limit in the file, as `handover.test.ts` does. `model-text.test.ts`'s 500 ms bound guards against a slow pattern: keep its purpose by comparing the time for 50,000 characters with the time for 5,000, not by a larger number.

**Early check:** points 1 and 2, with the list of cases that passed for the wrong reason.

**Files owned:** the test files named, `packages/db/src/testing/sweep.ts`, `packages/domain/tests/stock/stock-fixture.ts`.

**Do not touch:** any migration, policy, definer or product code; any vitest config; the journeys (fu-ci-journeys).

**Review checklist:** every changed case fails when the rule it checks is broken, shown by breaking it once; no case was dropped, and the counts before and after are given; the limits were raised only where point 6 names them.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-test-suites <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-test-suites blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
