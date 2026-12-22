# The project's scripts, and the client's progress page (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-dev-scripts` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | C ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): tools and one document |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built on seat 10, Opus 5.6 at high, 23-12-2026 |
| State | built, not reviewed |
| Next step | the review |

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

### 23-12-2026, seat 10: done
In a cloud VM, in the lane's worktree, with its Postgres on 54332. Every point is built but point 2, which was already fixed.

**What was built**

| Point | State | Where |
|---|---|---|
| 1 The integration run's journeys | built | `integrate.sh`: the `e2e` step passes `--ignore-snapshots` |
| 2 The restore drill's test | already fixed by `2c948e502` (the address case swaps both ways) | nothing changed |
| 3 One watchdog | built | `watchdog.sh`, `watchdog-test.sh` |
| 4 The renumbering twice | built | `renumber-migrations.mjs`, its test, `migrations-scratch.mjs` (the scratch repository both tests use) |
| 5 Column renames | built | `generate-rename.mjs`, its test, AGENTS §6 step 1 |
| 6 The local drain | built | `tools/load/seed/drain.ts`, `load-data.ts`, `guard.ts`, `triage.ts`, `options.ts` and their tests; `load-test.md` §3 and §6 |
| 7 The client's progress page | rewritten | `docs/13-client-packs/progress-for-client.md` |

- **Point 3:** the watchdog saves its process id in `$WT_ROOT/.watchdog.pid`. A new one stops the process named there only when its command line is `bash .../watchdog.sh`, and says what it did. A watchdog started from an older copy of the script saved no id, so it is not found.
- **Point 4:** each numbered SQL file is `main`'s, the slice's, a copy an earlier run left (same name, same SQL), or unknown. Each removal is printed first with its reason. An unknown file, or a moved migration edited since, stops the script before it changes anything; before, it was deleted without a word.
- **Point 5:** the script runs the repository's own drizzle-kit and gives it the answer, so the SQL, the snapshot and the journal are drizzle-kit's. A question without an answer is printed with the answers it takes and writes nothing. An answer nothing asked for undoes what that run wrote. The renumbering now uses it too, because it stopped on a slice that renames a column.
- **Point 6:** a local `volume` delivers what waits, in its own process and never through QStash, before Triage is on again. Ctrl-C and `--drain-minutes` end it.

**Checks**

| Check | Result |
|---|---|
| `integrate.sh`'s own `e2e` command on a build, `price-master` and `roles`, desktop-light | 23 passed, no picture written |
| The same two specs with the comparison on | 3 failed on pictures (5,573 to 23,930 pixels), which is the fault the flag removes |
| `restore-drill-test.sh`, `.env`'s `127.0.0.1` | 133 checks passed, run twice |
| `restore-drill-test.sh`, the address as `localhost` | 133 checks passed; `drill_test` dropped after it |
| `watchdog-test.sh`, on a folder of its own | every check passed |
| `node --test tools/integration/*.test.mjs` | 16 passed (8 renumbering, 8 renames) |
| The renumbering's tests on the script as it was | 6 of 8 failed, the second run among them |
| The renumbering twice on a scratch clone with this repository's 414 migrations | right numbers both times, then "nothing to migrate"; 14 s a run |
| `node --test tools/load/lib/*.test.mjs tools/load/seed/*.test.mjs` | 35 passed (2 new) |
| `prepare`, then `volume --leads 2000 --import-rows 500` | 2,032 events waited; 2,013 delivered in 29 s; Triage on again in the four companies |
| `volume --leads 1500` with Ctrl-C while it delivered, then `volume --leads 0 --import-rows 0` | the run in hand finished and Triage came on again; the second found nothing due |
| `pnpm typecheck`; `pnpm lint` (whole repository); `pnpm format:check` | passed |
| `pnpm build` with no `.env`; `js-budget` | passed; every page within its budget (137 pages) |
| `check-doc-links.py` | one line: this run file is linked from no index, which is the lead's to add |

**Not run**
- `integrate.sh` as a whole: it starts Docker containers, which this lane may not. Its changed command was taken from the file and run as above.
- k6 after the drain: it runs from its Docker image. The outbox was read instead: only three `messaging.message.requested` events were left, waiting for their next try.
- The scripts on Windows. The watchdog reads `/proc`, which Git Bash has, and `watchdog-test.sh` needs `pgrep`, which Git Bash lacks.
- `pnpm test:security`, `copy-lint` and the packages' unit tests: nothing under `packages`, `apps` or the catalogue changed.
- The writing guidelines' own list: the skill reads it from a site outside this lane's rule, so the page follows `docs/08-design-system.md` §11.

**Assumptions**
- Point 4 says both "remove every numbered file" and "never one it cannot name a reason for". I read them as: stop on an unknown file, rather than remove it or leave it and go on.
- `options.test.mjs` said no seed file runs a publisher. The drain needs one, so the test now allows `drain.ts` alone, and a new test holds it to this machine and to a publisher that is not QStash.
- A local `volume --leads 0 --import-rows 0` now delivers what waits, so it switches Triage off first. On a hosted project it is as before.
- An event other than a new lead that failed is left to its next try, so the drain never waits for one that cannot succeed.
- The drain makes about 70 events a second here, so the default volume's 100,000 take about 25 minutes, inside the 120 allowed.
- The three new test files run by hand, as `heavy-queue-test.sh` and the load tests do: CI's workflows are not this slice's. `generate-rename.test.mjs` is the one to run when drizzle-kit moves, since the script reads its questions.

**For the lead**
- STATUS's rows on `integrate.sh`, the drill's address case, the progress page, the column rename and LT1's drain can go; LT1's row keeps `createQuote` and the CI job.
- `slice-integration.md` §5 step 3 could say that the renumbering may run again after `main` moves; the runbook is not this slice's.
- The progress page says the system is not online and the assistants, WhatsApp, calling and Tally are not connected to real accounts, as STATUS does. Read it before it goes to the group.

## Review
