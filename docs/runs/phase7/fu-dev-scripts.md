# The project's scripts, and the client's progress page (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-dev-scripts` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | C ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): tools and one document |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

## Brief
Small faults in the scripts the push itself uses, and one page for the client. The items come from [STATUS's open follow-ups](../../10-status.md#open-follow-ups). **Needs:** nothing unmerged.

1. **`tools/integration/integrate.sh`'s journeys step does not compare pictures,** as its header says: `--ignore-snapshots`, since a cloud host draws text edges differently from the Linux image.
2. **`tools/ops/restore-drill-test.sh`:** its address case looks fixed already. Run it in the cloud and report.
3. **`tools/integration/watchdog.sh` stops an earlier copy of itself** at its start, by a saved process id that it first checks is really a watchdog.
4. **`tools/integration/renumber-migrations.mjs` can run twice.** When `main` moved between two runs, the first run's files stay. Remove every numbered file whose tag is neither `main`'s nor the slice's, with a test in a scratch repository; it never removes a file it cannot name a reason for.
5. **Column renames without a terminal.** `drizzle-kit generate` asks a question no option answers. Write a small script that answers it, or one that writes the snapshot as builders do by hand today, and document it in AGENTS §6's step. No new package and no `package.json` script.
6. **The load harness drains its outbox** after a local `volume` load (`tools/load/seed/load-data.ts`), as it does for the hosted one.
7. **The client's progress page,** `docs/13-client-packs/progress-for-client.md`, is rewritten in plain words: what is built through Phase 7 so far, what is being done now (the finish of every screen), what comes next, and what the group must do ([the push plan §5](https://github.com/techaust/shakti_prime/blob/docs/push-23-12/docs/runs/phase7/push-plan.md#5-what-the-client-owes)). No technical word, no person's name, no promise of a date. Load the skill `writing-guidelines`.

**Early check:** none (Tier C).

**Files owned:** the files named; AGENTS §6's one step.

**Do not touch:** `integrate.sh`'s other steps; `heavy.sh`; the workflows; the load scenarios.

**Review checklist:** each script was run, on Linux, and its output is in the report; a script that deletes says what it deletes first; the progress page claims nothing that STATUS does not.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-dev-scripts <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-dev-scripts blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
