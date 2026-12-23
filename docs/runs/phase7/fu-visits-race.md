# Two picks of a visit at once (follow-up)

| | |
|---|---|
| Branch | `fix/fu-visits-race` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): a visit booked twice at once |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 10 (lane 511), Opus 5.6 at high |
| State | built |
| Next step | the review |

## Brief
`packages/domain/tests/commands/visits.test.ts`, "takes one of two picks of different places made at once", fails now and then in a full run with `visit_project_missing` in place of `visit_offer_taken`. The R2, HR3 and HR4 run files, fu-finance-speed and fu-messaging-controls each met it, and it passes alone. **Needs:** nothing unmerged.

1. **Find the order of events** that gives `visit_project_missing`: read J9's design and run file, the command behind the pick and its locks, then make it happen on purpose, with the two transactions stepped by hand or the machine loaded.
2. **Say which it is:** a fault a customer could meet (the second pick told that the project does not exist, or worse, a visit lost), or a test that reads too soon. Fix the cause, in the command or the test; never a retry, a longer wait or a looser expectation.
3. **Prove it:** the order made on purpose passes, and the file passes 30 times under load.

**Files owned:** that test, the command it proves and its locks, a migration only if a definer is at fault.

**Do not touch:** the rest of the schedule (fu-projects-truth and fu-hr-leave are changing it); the assistant's prompt and tools.

**Review checklist:** one of two picks wins, the other is told so in plain words, and no visit is lost or doubled.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-visits-race <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-visits-race blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 23-12-2026, seat 10 (lane 511): done
**The cause, reproduced.** Each statement of a pick (READ COMMITTED) sees what was committed when that statement began, and `projects.visit.propose` read twice with no lock between: the offer's picked times, then the projects waiting (`app.visit_projects()`). The order that gives `visit_project_missing`:

1. Pick B reads the offer's picked times: none, since pick A has not committed.
2. Pick A commits its proposed visit.
3. Pick B reads the projects waiting: the project now has a visit, so it is not listed, and B is refused with `visit_project_missing`.

The lock on the offer's times in `app.visit_offer_choose()` comes after both reads, so it could not help. Stepping the two transactions in this order failed every time before the fix. The unchanged test, repeated 100 times under CPU load on the unfixed command, failed once with the same reason.

**Which it is: a fault in the command, not a test that reads too soon.** The same missing lock had two more effects, each reproduced before the fix:

| Two picks at once | Before | Now |
|---|---|---|
| Two times of one offer, the first committing between the second's reads | `visit_project_missing` | `visit_offer_taken` |
| The same time twice | `schedule_conflict` | `visit_offer_taken` |
| Two offers for one project, with different engineers | **both stood: two proposed visits for one step** | one visit; the second is `visit_project_missing`, which is then true |

What people could meet: in the first two, no visit was lost or doubled, and the chat went to people as for any refusal; only the logged reason was wrong. The third could leave two proposed visits for a person to confirm. It needs two sent offers for one project picked at the same moment.

**The fix.** `lockVisitPicks()` (`packages/domain/src/commands/projects/visit-shared.ts`), a transaction-long advisory lock on the project, taken in `visit-propose.ts` after the offer is found and before the first check. The order is always the project's picks, then the engineer's schedule, then the offer's rows; nothing else takes the first, so it adds no deadlock. No migration, no retry, no longer wait, no looser expectation; the test that failed is unchanged.

**Tests** (`packages/domain/tests/commands/visits.test.ts`, 23 to 26): one per row of the table. The first pick is held open and `pg_stat_activity` shows the second waiting on it; in the first case the second is also stepped at its `app.visit_projects()` statement. All three failed on the unfixed command and pass on the fixed one.

**Documents:** phase 4 design §8.2 (the lock, and the test count) and `07-security.md` (the visit tool).

**Checks**
- The file 30 times, six CPU spinners on the VM's 4 processors: 30 of 30 runs passed, 26 of 26 tests each.
- The unchanged test alone, 200 repeats under the same load on the fixed command: all passed.
- `pnpm test:security` in full: db 110 files, 3,554 passed; domain 180 files, 2,745 passed; web 70 files, 750 passed, 3 skipped (none added here).
- `@shakti/domain` unit tests: 163 files, 4,252 passed. `pnpm typecheck`: 12 of 12 tasks. `pnpm lint` (whole repository) and `pnpm format:check`: clean. `machines:docs`: no change.
- `check-doc-links.py`: one finding, this run file is linked from nowhere yet; it was so before the build.
- Not run, as nothing they cover changed: build, JS budget, journeys, copy-lint, `db:docs`. No list or search changed, so no `EXPLAIN`.

**Assumptions**
- The lock is per project, not per offer, so that it also covers the two offers.
- The second of two offers keeps `visit_project_missing`: its own offer was not picked, and the project no longer waits.
- A person may still propose a visit for a step that has one (the board has no such rule), so a person's proposal and a pick at the same moment can both stand. Not changed: the rest of the schedule is not this slice's.

**The VM:** the first `pnpm typecheck` stopped with "Exec format error" (pnpm's unfinished self-install); the repository's own `repair_pnpm_self_install` fixed it. Skills loaded: none, the brief names none.

## Review
