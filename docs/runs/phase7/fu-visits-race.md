# Two picks of a visit at once (follow-up)

| | |
|---|---|
| Branch | `fix/fu-visits-race` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): a visit booked twice at once |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 10 (lane 511), Opus 5.6 at high |
| State | built and reviewed; in the merge queue |
| Next step | none; two older points of the review go to a later slice |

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

### 23-12-2026, seat 19 (lane 527), of `2ce188d50`
**Verdict: ready to merge.** No critical or high finding. The cause is the real one, and the fix closes it for every order of two picks. Two medium points, both older than this slice and in files it does not own, go to follow-ups.

| # | Severity | Where | What is wrong | How it fails | Fix | Mark |
|---|---|---|---|---|---|---|
| 1 | Medium (follow-up) | `packages/domain/src/ai/concierge/run-concierge.ts:245`, `:293` (`toPeople()` after a refused pick) | The customer whose pick is refused is not told so. The run hands the chat to people but keeps the model's reply, the fixed form `visit_pick`, as a draft ready to send. | Two runs at once on one chat, picks 1 and 2: one visit, and the refused run's draft on the chat reads "Thank you for choosing a time. Our team will get back to you shortly." If a person sends it, the customer believes the second time was taken. The chat does show which time was picked, and no reply goes out without a person. Any refused pick does this (lapsed, a clash), before this slice too. | Leave the reply out when a pick is refused (`reply: null` for `ask.kind === 'pick'`), with a test on the draft. The brief keeps this slice off the assistant's tools, so a slice of its own. | Confirmed: 3 rounds of 3 |
| 2 | Medium (follow-up) | `packages/domain/src/commands/projects/schedule-slots.ts:88` (`proposeSlot`); `packages/domain/src/ai/orchestrator/candidates.ts:189` | A step can still get two proposed visits, from a pick and an Orchestrator suggestion. The Orchestrator looks for a live visit only when it makes its suggestion; `projects.slot.propose` does not look again. | The Orchestrator suggests a visit, the customer then picks a time on WhatsApp, and a person approves the older suggestion: two proposed visits, with different engineers, for one step. No race is needed. Neither is booked until a person confirms it. | For an agent's proposal, hold `lockVisitPicks()` and refuse a step that has a live visit. A person may keep adding a second visit. | Command confirmed (both visits stood); the approval path read only |

**Is the cause the real one?** Yes. With only the new lock statement left out, the stepped order gives `visit_project_missing`; with it, `visit_offer_taken`. The builder's account of the two reads and of the lock coming too late matches the code.

**Can a customer still meet it by another order?** Not with two picks:

| Order tried | Result |
|---|---|
| 7 to 9 picks at once over two offers of one project, in both orders, 12 rounds | Always one visit and one winner. Every other pick of the winning offer: `visit_offer_taken` (48). Every pick of the other offer: `visit_project_missing` (48), which is true by then. No deadlock. |
| The first pick rolls back while the second waits | The second stands: one visit, none lost |
| Two whole Concierge runs at once on one chat | One visit; the refused run hands the chat to people (finding 1) |
| A pick commits while a new offer is being made | The offer is refused (`forbidden`, the insert policy) and no stale offer is left |
| A person's proposal beside a pick, at once or after it | Both stand. A person may add a visit to a step that has one, so this equals the allowed order. The builder's assumption is right. |

**Checked and sound**
- The lock: per project, so it covers two offers and two chats of one customer; held to the end of the transaction; READ COMMITTED, so each later statement sees the winner's commit. It is always taken first and nothing else takes it, so it adds no lock cycle. The offer's fields read before it do not change on a pick. A wait over 10 s ends at `lock_timeout`, as the row lock's did.
- Rights are unchanged: the lock comes after the bound chat and the offer's own chat are checked, so another chat cannot hold a project's picks. No table, policy, definer, permission, event or copy changed.
- The three new tests prove the fix: with `lockVisitPicks()` mocked out, all three fail, for `visit_project_missing`, `schedule_conflict` and a second visit. They wait on `pg_stat_activity`, not on a timer. The test that used to fail is unchanged, and nothing is skipped or loosened.
- Phase 4 §8.2 and SECURITY match the code; the test count (26) is right. The branch merges with `main` without a conflict.

**Run here** (slot database 54331, migrated and seeded first)
- `visits.test.ts`: 26 of 26. The probes above and the mocked copy were throwaway files, now deleted.
- The security suites once: db 3,554 passed; domain 2,745 passed; web 750 passed, 3 skipped. `pnpm test:security` itself stopped at once with pnpm's "Exec format error", so each package's own `test:security` was run, in the same order.
- `@shakti/domain` typecheck, eslint and Prettier on the changed code: clean. `check-doc-links.py`: only this run file, linked from nowhere yet.

**Read only:** `app.visit_offer_choose()`, `app.visit_projects()`, `app.visit_project_open()`, the offer and bind commands, the board's commands, the Orchestrator's candidates, and `e2e/visits.spec.ts`.

**Not checked:** the journeys, `visits.spec.ts` among them (no sign-in here; it books from the board and reads a seeded pick, and never makes one, so it does not cover this race). Two chats of one customer were not run, only read. The builder's 30 runs under load were not repeated. Build, JS budget, whole-repository lint and the unit suites were not run; no screen or list changed.
