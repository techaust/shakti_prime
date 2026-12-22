# The project's scripts, and the client's progress page (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-dev-scripts` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | C ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): tools and one document |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built on seat 10, Opus 5.6 at high, 23-12-2026; fix round on seat 10, lane 497, Opus 5.6 at high |
| State | reviewed; the fix round is done (R1 to R7) |
| Next step | the prep |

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

### 22-12-2026 (the VM's clock), seat 10, lane 497: fixes
In a cloud VM, in the lane's worktree, with its Postgres on 54332. Every finding is fixed, R1 to R7, with the lead's three additions.

| # | What changed | Its proof |
|---|---|---|
| R1 | `renumber-migrations.mjs` tells a slice's migration from `main`'s by name and SQL. When `main` took the number and name, the slice's moves after it and the script says so. A migration of `main`'s that the slice's commit edited stops it (told apart by the merge base) | 3 new tests: the clash, with a second run; a conflict edited by hand, which stops; a committed edit, which stops. All fail on the script as reviewed |
| R2 | SIGHUP is a stop like the others, and **the handler alone was not enough**, as below | real signals and closed terminals, below; 2 new tests |
| R3 | the five sentences as the review words them, and "with names removed" on the past invoices | read against `role-permissions.ts` (`knowledge.ask`, `voice.use`) and client-actions rows 2 and 3 |
| R4 | the drain runs only when the pause finished; otherwise the seed says that the events stay | Triage's switch refused for company 3 by a trigger, since dropped: 332 events waited before and after, Triage on in all four; 1 new test |
| R5 | a stop with events still waiting ends the seed with 130, and the message says how many new leads Triage may take | below; 1 new test |
| R6 | an uncommitted edit of one of `main`'s migrations is named and stops the script | 1 new test, which fails on the script as reviewed |
| R7 | the watchdog saves its start time beside its id and compares both | `watchdog-test.sh`: another folder's watchdog and an unrelated `watchdog.sh` are left running, the id saved with another start time or with none |
| The runbook | `slice-integration.md` §5 step 3 (the script may run again) and §10's first lesson (it stops on an edited moved migration) | |

**R2 was worse than the review saw.** With only the SIGHUP handler, closing a real terminal still left Triage off in all four companies, while writing and while delivering: the next line written to the closed terminal failed (`write EIO`) and ended the process. The seed now takes that failure as the same stop. A closing terminal can also send several signals, and any second one used to end the run at once, so now only a second Ctrl-C does.

**Sent to real runs on 54332** (Triage was off in the four companies at each signal, and read again from the database after)

| Event | After it |
|---|---|
| SIGHUP while it writes | Triage on in all four after 0.2 s; 332 new leads wait, and it says so |
| The terminal closed while it writes | on in all four after 0.4 s |
| The terminal closed while it delivers | on in all four after 8.8 s (the batch in hand) |
| SIGHUP twice, then SIGTERM, while it delivers | on in all four after 8.4 s; 3,076 new leads wait, and it says so |
| Ctrl-C while it delivers | on in all four after 8.8 s; 4,354 new leads wait, and it says so |
| SIGHUP to the seed itself, without pnpm | rc 130, and Triage switched on again |
| `--drain-minutes 0` | rc 0, Triage on, the same warning |
| `volume --leads 0 --import-rows 0` after them | 4,962 events delivered in 65 s, none waits |

**Checks**

| Check | Result |
|---|---|
| `node --test` on `tools/integration` and `tools/load` | 59 passed (20 and 39; 8 new) |
| `watchdog-test.sh` | every check passed |
| The renumbering, twice, on a scratch clone with this repository's 414 migrations and a clash on 0414 | both files right each time, then "nothing to migrate"; 10 s a run (14 before, since `main`'s files are now taken in one git call). An edit of 0100 then stopped it with nothing changed |
| `pnpm typecheck`; `tsc -p tools/load`; eslint on `tools/integration` and `tools/load` | passed (the first from Turbo's cache: nothing under `apps` or `packages` changed) |
| `pnpm format:check`; `pnpm copy-lint` | passed |
| `check-doc-links.py` | its one known line: this run file is linked from no index, which is the lead's to add |

**Not run:** the scripts on Windows; `pnpm test:security`, the build, the journeys and the whole-repository lint (nothing under `apps` or `packages` changed); a second Ctrl-C on a real run, which its unit test covers.

**Assumptions**
- A drain that reaches `--drain-minutes` still ends with 0, as a hosted one does; only a stop gives 130. Run through pnpm, 130 shows as 1, which is pnpm's own code; `load-test.md` says so.
- A stop asked for while the volume is written now delivers nothing. Before, it ran one batch of up to 10 seconds first.
- Any failed write to the output counts as a closed terminal, so `volume | head` also stops the run, with Triage on again.
- The kept risk: a kill or a power cut still leaves Triage off until the next `volume`, and so can a window closed on Windows, which ends the process after about ten seconds. `load-test.md` §3 says so.

**The database on 54332** was empty when I started (its container was new at 21:54). I migrated and seeded it, with the journeys' people and the load accounts, and it now holds about 14,000 made-up leads, so it needs `fresh-db.sh` before any journey.

## Review

### 22-12-2026 (the VM's clock), seat 3, lane 489: one review (Tier C) of `d0c79bb3c`
Opus 5.6 at high. **No critical or high finding.** Three medium findings, each a few lines, and four low ones. The three medium ones need a fix round, since the push merges no open medium finding ([DECISIONS](../../11-decisions.md), 23-12-2026).

| # | Severity | Where | What is wrong, and how it fails | Fix |
|---|---|---|---|---|
| R1 | Medium, confirmed | `tools/integration/renumber-migrations.mjs:28` (`own`), `:94` | **A slice's migration can vanish without a word.** `own` is told from `main`'s by tag alone. When `main` takes the same number and name (`0417_tag_label`) with other SQL, the slice's is counted as `main`'s. In a scratch clone git reported an add/add conflict; the script then checked `main`'s file out over it, which also marks the conflict resolved, did not list the slice's migration, and ended with rc 0. The last snapshot comes from the schema, so `pnpm db:generate` has nothing to report either. It is rare, and the script before this slice did it too, but it is the loss point 4 is about. | Compare the SQL of the tags both refs have, and treat one that differs as the slice's own, or stop as for an unknown file. A test beside the three stops. |
| R2 | Medium, confirmed | `tools/load/seed/load-data.ts:186-187`; `load-test.md` line 58 | **A closed terminal leaves Triage off.** Only SIGINT and SIGTERM are handled. SIGHUP while it delivered: rc 129, Triage off in all four companies, 1,500 events waiting, nothing printed. The next `volume --leads 0 --import-rows 0` put it right, since the state was saved. The gap is older than this slice, but the drain now holds Triage off for up to two hours where it was seconds, and the page says "only a second Ctrl-C" can leave it off. | `process.on('SIGHUP', onSignal)`, and the page's sentence made true (a killed process or a power cut also leaves it off until the next run). |
| R3 | Medium, confirmed | `docs/13-client-packs/progress-for-client.md` lines 38, 43, 45, 50, 61 | **Five sentences the client would find untrue.** (a) 38: "Staff can ask … by typing or by speaking". Speaking is for Executives and the General Manager (`voice.use`), and asking is not open to callers, engineers, the Store Manager or HR (`knowledge.ask`). (b) 43: "each role has a guide". HR Admin has none (`apps/web/src/help/registry.test.ts:80`). (c) 45: the list of what is not connected leaves out the Facebook and Google forms, which line 10 names as a source of leads (exit-gate-actions, action 12: not started). (d) 50: the lock after repeated wrong passwords is given as new. It exists today (five tries, `packages/domain/src/auth/lockout.ts`); what is new is a limit an hour for the whole account. (e) 61: "Until an answer comes, the system uses a setting the development team chose". Prices and GST rates have none, and no quote line can be priced without them (client-actions, row 3). | (a) "Managers can ask … by typing; Executives and the General Manager can also ask by speaking". (b) "and there is a guide for almost every role". (c) Add the Facebook and Google forms. (d) "and the limit on wrong passwords becomes stricter". (e) "Where it can, the system uses …; prices and GST rates have none, so quotes wait for them". |
| R4 | Low, confirmed | `load-data.ts:213-221` | **The drain runs with Triage on when the pause failed part-way.** With the switch refused for company 3, companies 3 and 4 stayed on, the log said "with Triage off", and 304 events were delivered, those of 3 and 4 to a Triage that was on. With an AI key in `.env` that spends their daily limit. | Drain only once `pause` has finished. |
| R5 | Low, confirmed | `load-data.ts:238`, `drain.ts:73-77` | **A drain that was stopped ends with rc 0,** though the file says 130 for a stop; one that ran out of time takes the same path. Triage is on while new-lead events still wait (304 here), and the message says only that the first commands "will be slow", not that Triage will take those leads, as the hosted message does. | Return the answer from `drainLocalOutbox`, set 130 on a stop, and add the hosted path's sentence. |
| R6 | Low, confirmed | `renumber-migrations.mjs:94` | An uncommitted edit to one of `main`'s own migrations is overwritten with nothing printed. Such an edit is against the rules, but every other lost edit now stops the script. | Name the file and stop, or print it. |
| R7 | Low, confirmed | `watchdog.sh:20-26` | **The check is by the script's name only.** With a stale id in the file, the new watchdog stopped another folder's watchdog, and an unrelated script of mine named `watchdog.sh`. It needs a watchdog that was killed outright and its id given to such a process, so it is unlikely. | Save the process's start time (`/proc/<id>/stat`, field 22) beside the id and compare both. |

**For the lead, not this slice's files:** `slice-integration.md` §10's first lesson says an edit made during the merge is lost; the script now stops instead. The page asks for past invoices without client-actions' "with names removed" (row 2), which is worth adding with R3.

**Run, and sound**
- **Tests:** `node --test` on `tools/integration` 16 passed and on `tools/load` 35 passed; `watchdog-test.sh` passed; `restore-drill-test.sh` 133 checks passed, so point 2 is already fixed as reported, and `drill_test` was dropped. `pnpm typecheck`, `tsc -p tools/load`, eslint on `tools/integration` and `tools/load`, Prettier on the changed scripts, and copy-lint passed. `check-doc-links.py` gives its one known line, this run file's missing index entry.
- **The renumbering,** in a scratch clone with all 414 migrations and a slice that renames `tags.name`: the first run, then a second after `main` took two more, gave the right numbers with the SQL unchanged, and drizzle-kit had nothing to migrate after each. An edited moved migration, staged or not, and a renamed file each stopped it with the folder as it was. A run that failed on an unresolved schema was put right by running it again.
- **`generate-rename.mjs`** on the real schema: the rename; no answer (nothing written); an answer nothing asked for (undone).
- **The watchdog,** only on folders and processes made for the test: process 1 is left alone, a path with a space works, and two started at once leave one running.
- **The drain and Triage,** on 54332 only, each address checked before each run. Triage came on again in the four companies after: done; SIGTERM while writing; Ctrl-C while delivering; the connections cut while writing (rc 1) and while delivering; and the run after SIGHUP. An outbox address, an app address or a site address elsewhere was refused before anything connected. No worker the drain reaches calls QStash.
- **`integrate.sh`:** the flag is on the `e2e` step only, and pictures are still compared by `e2e:snap` and CI.
- **The progress page** otherwise agrees with `main`'s STATUS and push plan, names nobody and promises no date.

**Not run:** the journeys (this session cannot sign in; the slice changes no spec and no screen); `integrate.sh` as a whole and k6 (Docker); the scripts on Windows; `test:security` (nothing under `packages` or `apps` changed); a second Ctrl-C, read only.

**The database on 54332** was empty. It is now migrated and seeded, and holds the journeys' people and about 4,600 made-up leads, so it needs `fresh-db.sh` before any journey.
