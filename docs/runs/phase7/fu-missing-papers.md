# Only a project's own people learn which papers it lacks

| | |
|---|---|
| Branch | `fix/fu-missing-papers` on GitHub, from `main` once fu-test-suites, fu-messaging-controls and fu-calling-lead are on it (the last two change `channels.spec.ts`) |
| Tier | A: a definer decides who reads what (the lead confirms it). Point 1 is small and may go alone if the lead wants the checks elsewhere |
| Usage | drafted by seat 9 (lane 681), confirmed by the lead; both Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane: take `main` in first |

## Brief
Point 1 was found by fu-test-suites (`fix/fu-test-suites` at `23084d5c5`, "For the lead", 2). Its lines are those of `main` `04af8a9dd` unless another branch is named.

1. **`app.documents_missing()` checks the project it is given.**
   - *Today:* the function (last written in `0365_f3_field_jobs_rls.sql:609`) answers when the company is in the request and the caller reads the customer's documents. It also answers when any project id is given and the caller holds `projects.read` or `projects.write` at any scope (`:623` to `:624`). It does not check that the project is the caller's, is the customer's, or exists. So someone who reads only their own projects can learn which kinds of paper a colleague's customer has not given. They get kinds only, never a file or a number, and no screen asks this way: the only page that calls it passes no project (`actions/documents.ts:62`).
   - *After:* when a project is given, it must be of the company and of the customer named, for every caller. Without `documents.read` over the customer, the caller must also read it: `projects.read:entity`, or `projects.read:own` and `app.project_is_mine()`. This is the rule `app.project_missing_documents()` already asks before it calls this one (`0293_j3_documents_rls.sql:335`), so a step's guard answers as before. `projects.write` alone no longer opens it.
   - A project that is not the caller's, one of another customer and one that does not exist are refused with the same words, so the refusal tells nothing either.
   - One custom migration, written from the function's latest text on `main`, with the same signature, owner, `search_path` and grants. `packages/db/migrations` on every branch was searched: no open slice writes this function again. Look again at the merge.
2. **The sweep holds it.** `packages/db/tests/security/phase4-sweep.test.ts:630` on `fix/fu-test-suites` lets this function answer an engineer about a project that is not theirs (its `engineers` line). Take the exception out, so the sweep fails if the rule is ever loosened. `docs/05-database.md:187` gives the wide rule and is corrected.
3. **Four checks that fail by chance.** Each cost a lane a run on 23-12-2026, and none is held by `fix/fu-aged-suites` (the lead confirms it).
   - **`channels.spec.ts:48` and `:124`** (`fix/fu-messaging-controls` at `f85e01a8f`) both change RCREF's one sales calls number, and CI runs two workers with `fullyParallel`. fu-calling-lead saw one fail. Give their group `test.describe.configure({ mode: 'default' })`, as `click-to-dial.spec.ts:105` has.
   - **`apps/voice-agent/src/turn-timing.test.ts`** asks that the median of three totals is not less than the sum of three medians. That need not hold, and fu-shell-search's lane 622 saw 96 against 97. Compare each turn with its own steps. If `turnStats` does not give the turns one by one, test the sum with steps timed by a clock the test sets. Do not widen the 3 ms.
   - **`first-load.test.ts:168` and `i18n/precompile.test.ts:155`** (lines of `fix/fu-hr-leave`) read the whole app and the whole catalogue in one case, and ran past vitest's 5 seconds on a busy VM (5.3 and 6.3 s, against 0.6 to 0.9 s alone). Give these two cases a time limit of their own, 30 seconds. This is a limit on a machine, not on the product, and no assertion changes (the lead confirms it). `feat/vs-shell` changes `first-load.test.ts` too: if it is still open, leave that file and say so.
   - **An event a worker writes waits for the next save, on a developer's machine and in CI.** `nudgeOutbox()` (`workers/outbox.ts:267`) runs one pass, which ends at the first claim that is not full, so a notice written by that pass is not sent. Hosted, the minute schedule sends it. `handover.spec.ts` needed another journey beside it (fu-inbox-knowledge, fu-settings-safety). With no queue and not hosted, run again while the pass delivered something, within the same `LOCAL_NUDGE_BUDGET_MS`. The hosted way does not change.

**Early check:** points 1 and 2 with the migration and the tests. Then `report: fu-missing-papers early check`, and stop.

### Tests, each seen to fail on the old code first
Commit the first two first, for the early check.
- `packages/db/tests/security/documents.test.ts`, each asked with a project: an engineer on their own project, assigned to it, on a colleague's, on one that does not exist, on their own project with another customer's id; a person with `projects.write` alone; the project's Project Manager; the General Manager; a reader of the documents with a project of another customer; another company; an agent; `app_reader`; no context. The four refusals read the same.
- The sweep without its exception; `app.project_missing_documents()` for the same people, unchanged; `projects.test.ts` and `subsidy.test.ts` in the domain suite, where a step and a subsidy stage wait for their papers.
- The outbox: a pass whose worker writes an event delivers that one too; a worker that always fails, or always writes another, stops within the budget; with a queue set, or hosted, one call as before.
- `channels.spec.ts` in all three projects with two workers, five times. The other three checks ten times each, beside a running build or suite.

### Files owned
One migration; `packages/db/tests/security/documents.test.ts`; the one entry of `app.documents_missing()` in `phase4-sweep.test.ts`; `apps/web/e2e/channels.spec.ts` (its set-up line only); `apps/voice-agent/src/turn-timing.test.ts`; the two cases of `first-load.test.ts` and `precompile.test.ts`; `nudgeOutbox()` in `workers/outbox.ts` and its test; the function's line in `docs/05-database.md`.

### Do not touch
`app.project_missing_documents()` and `app.project_is_mine()`; the other entries of the sweep (fu-aged-suites and several open slices change some); `packages/domain/tests/commands/documents.test.ts` (fu-settings-safety); `packages/domain/src/outbox/publisher.ts`; `playwright.config.ts` and the vitest configs, which need the owner's label; `handover.spec.ts` (fu-settings-safety).

### Review checklist
- Take each condition out of the function alone: a named test fails each time.
- No refusal tells a project that exists from one that does not.
- Everyone who can finish a step or a subsidy stage today still can, the field app's engineer too.
- The migration starts from `main`'s latest text and drops nothing it holds: the survey photo clause of 0365 stands.
- No assertion was loosened; only the two named cases have a new time limit.
- The outbox change cannot run on a hosted site, and cannot go on without end.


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
