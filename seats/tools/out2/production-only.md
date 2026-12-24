# Production is the only environment

| | |
|---|---|
| Branch | `feat/production-only` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the release, the migrations and who may start them |
| Usage | outlined by the lead on the PC, Opus 5.6 at high, 24-12-2026 |
| State | outline, to be drafted into a brief |
| Next step | the brief lane; the build is the last slice but the go-live pack |

## Brief
**The owner, 20-12-2026:** production is the only environment: no trial, no dev, staging or preview. The plan's step 5: preview is taken out of `migrate.yml`, `load-test.yml` (its `load-test-preview` environment), DEPLOY, INCIDENTS and the design; DEPLOY's first step makes the GitHub environment `production` with the owner as reviewer and `main` only. **Needs:** every other slice but G7 merged, so the brief says what it reads today and is read again at the build.

1. **Every place that names another environment,** from the code and the documents: workflows, actions, scripts, `infra/aws`, `tools/secrets`, `turbo.json`, the app's own guards (`BOS_ENVIRONMENT`, `productionConfigProblems()`), the load harness, the runbooks, the tests. For each: goes, stays, or changes, and why.
2. **What preview did for us and what takes its place** before staff use production: the checks the trial would have made, the first live eval run, the load test, the pen test, UAT; on what data, by whom, in which order, and how production is emptied of it. No check is dropped without its place.
3. **The first release, step by step,** as DEPLOY will have it: what the owner opens, sets and approves (accounts, secrets, the environment, the tag), what the lead prepares and reads, where each step can be stopped and undone. The lead approves no run, makes no tag, and changes no environment, secret or ruleset.
4. **A release that goes wrong:** back to the version before, a migration that cannot go back, the backup before each release, who decides.
5. **The checks files** the slice changes, for the owner's `checks-ok`, said so that they can be read in ten minutes.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: production-only <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: production-only blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
