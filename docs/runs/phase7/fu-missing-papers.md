# Only a project's own people learn which papers it lacks

| | |
|---|---|
| Branch | `fix/fu-missing-papers` on GitHub, from `main` once fu-test-suites, fu-messaging-controls and fu-calling-lead are on it (the last two change `channels.spec.ts`) |
| Tier | A: a definer decides who reads what (the lead confirms it). Point 1 is small and may go alone if the lead wants the checks elsewhere |
| Usage | drafted by seat 9 (lane 681), confirmed by the lead; both Opus 5.6 at high, 23-12-2026; built by seat 19 (lane 779), Opus 5.6 at high |
| State | done: points 1 to 3 and the lead's last test fault, built and checked |
| Next step | the lead's review and integration |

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

### 23-12-2026, seat 19 (lane 779, cloud): early check, points 1 and 2

**Built**
- `packages/db/migrations/0455_fu_missing_papers_project_check.sql` (0461 until `main` with #475 was taken in): `app.documents_missing()` from its latest text, which is still 0365's. A project it is given must be of the company and the customer named, for every caller. Without `documents.read` over the customer the caller must read the project: `projects.read:entity`, or `projects.read:own` and `app.project_is_mine()`. `projects.write` opens nothing. A call that names no company is refused: its right was null, so nothing was raised and the answer was "nothing is missing" (the old text had this too, and it told nothing of a customer); the condition is now asked with `is true`, as `app.scope_ok()` is (SECURITY §4). The signature, owner, `search_path`, grants, refusal wording and the survey photo clause stand.
- `packages/db/tests/security/phase4-sweep.test.ts`: the function's `engineers` line is gone, and nothing else in the file changed.
- `packages/db/tests/security/documents.test.ts`: 26 new cases (37 before, 63 now), each asked on `app_user` and `app_reader`, and beside `app.project_missing_documents()` where the brief asks.
- `docs/05-database.md` §4.1, the function's row; `docs/data` made again.

**Who calls it.** In SQL only `app.project_missing_documents()`, which reads the project first and passes its own company and customer, so each condition added is already true there. The step's guard (`move-project.ts:43`), the subsidy triggers (0340, 0359), the request, the queue and the Orchestrator all go through it. In TypeScript only `missingDocuments()` (`queries/documents/documents.ts:136`), whose one caller passes no project (`actions/documents.ts:62`). No branch on GitHub writes the function again (searched 23-12-2026).

**The tests on the function as it was** (`69a998263`): 14 failed and 118 passed, 12 in `documents.test.ts` and 2 in the sweep, each because the call was answered. With the migration (`37861dac5`), the six files documents, phase4-sweep, projects, subsidy, grants and right-deciders: 668 passed.

**A call that names nothing,** on both pools, for a reader of the whole company's documents, a reader of the whole company's projects, the engineer on the project and the customer's owner:

| Company | Customer | Project | Before `is true` | Now |
|---|---|---|---|---|
| none | named or not | none | "nothing is missing" to `documents.read:entity`; the others refused | refused |
| none | named or not | named | refused | refused |
| named | none | named | refused | refused |
| named | none | none | every paper to `documents.read:entity`, refused at own scope | the same: that right is decided, and no customer has no papers |

`right-deciders.test.ts` asks only functions that answer yes or no, so this one has its own case, which failed on the first text of the migration.

**Each condition taken out alone**, on `documents.test.ts` and the sweep (134 cases), on the final text; the function was put back and its hash compared:

| Taken out | Cases that fail |
|---|---|
| `is true` | 1 |
| the company in the request | 5 |
| no project given is allowed | 5 |
| the project's id | 8 |
| the project's company | 1 |
| the project's customer | 8 |
| the whole project clause | 9 |
| `documents.read:entity` | 5 |
| `documents.read:own` | 1 |
| the customer's owner: customer, company, person | 1, 1, 8 |
| a project must be given for `projects.read` | 1 |
| `projects.read:entity` | 2 |
| `projects.read:own` | 2 |
| `app.project_is_mine()` | 6 |

An earlier round showed no case for the owner's customer, so one was added (`3cc9ed515`). These probes ran without the suite's set-up, which rightly refuses a database whose applied migration differs from the file. The survey photo clause was taken out after the full run: 2 of the 17 cases of `packages/domain/tests/commands/field-jobs.test.ts` fail (the tagged photo, and the photo refused later), and with the function back, its hash that of the migration, all 17 pass.

**Checks on `f2416e023`:** typecheck 12 of 12; eslint on `packages/db/tests` and `packages/db/src` clean; `format:check` clean; `@shakti/db` unit tests 240 passed; `db:generate` finds no change. `check-doc-links.py` names two lines, both on `main` and not of this slice (`fu-label-files.md`, `vs-kit.md`).

**The full security suite on `f2416e023`,** once, on a fresh database, the three workspaces one after another (37 min 35 s): **one file failed, for a cause that is on `main`.**

| Workspace | Files | Cases |
|---|---|---|
| `@shakti/db` | 118 passed | 3,906 passed |
| `@shakti/domain` | 196 passed, 1 failed (`tests/commands/tax.test.ts`) | 3,134 passed, 12 skipped (all of that file) |
| `web` | 75 passed | 852 passed, 3 skipped (`phase4-identity` 1, `customer-documents` 2) |

- *What failed:* the file's set-up, `catalogueFixture()`, deletes the price list of its earlier run and met `quotes_price_list_id_price_lists_id_fk`.
- *Why:* `duplicates.test.ts:1234` and `dcr-loan-gates.test.ts:556` put their quote on `(select id from price_lists limit 1)`, whichever row lies first, and leave it. The db suite leaves the fixture's list behind, and this time it lay first.
- *Proof:* with the two quotes on the fixture's list the file fails again; moved to another list, its 12 cases pass on the same commit and database.
- *Not this slice:* it touches no price list, quote or file of the domain suite. CI does not meet it, since each workspace has a database of its own there.
- *For the lead:* any run of the three suites on one database can meet it. `fix/fu-customers-across` mends `duplicates.test.ts`; `dcr-loan-gates.test.ts` (`:574` on `main` `4ca005c5c`) is open on every branch. Each needs a list of its own. The two files are not this slice's, so they were not changed.

**For the merge:** `main` has moved to `4ca005c5c` with 0452 to 0454 since this branch took it in (#474), so the journal place and the snapshot (452) clash and the migration is renumbered. None of the three writes `app.documents_missing()`.

**Point 3 as it stands today, looked at and not built**

| Check | State |
|---|---|
| `channels.spec.ts` | Mended on `main` (`2e2c834dc`): the group runs in order, `channels.spec.ts:49` |
| `turn-timing.test.ts` | Open: `:19` to `:25` still hold the median of the totals to the sum of three medians. No branch changes the file |
| `first-load.test.ts:168` | Open: no time limit of its own. `feat/vs-shell` (`50cdb0998`) and `feat/vs-public` (`ec3f338bf`) both change the file, not this case, so by the brief it is left |
| `precompile.test.ts:155` | Open: no time limit of its own. No branch changes the file. Alone today the two cases took 0.6 and 0.8 s |
| `nudgeOutbox()` | Open: one pass (`workers/outbox.ts:267` to `:274`), which ends at the first claim not full (`publisher.ts:185` to `:192`). No branch changes it. `feat/vs-shell` works round it in `handover.spec.ts:85` with a save of the journey's own, which could go once this is mended |

`fix/fu-aged-suites` (`afe7dd498`) holds none of these; its change to `phase4-sweep.test.ts` is in other entries.

**Assumptions**
- The refusal keeps its wording, so a test that fails on the old function fails for its answer and not for its words.
- A person who reads the customer's documents is answered for any project of that customer, theirs or not, as the brief's rule says.
- No list or search changed, so there is no `EXPLAIN`.
- No skill of the repository covers a changed definer; none was loaded.

### 24-12-2026, the lead's answers to the early check

Approved: the definer and its proof stand; go straight on. Point 3 whole, with these: `first-load.test.ts` gets its limit here too, since both branches that touch the file leave that case alone. `nudgeOutbox()` runs until a claim comes back empty, with a bound, and `handover.spec.ts`'s own save can go when `feat/vs-shell` has merged. And one more, since it stopped your suite: `dcr-loan-gates.test.ts:574` takes a price list of its own in place of the first row (`duplicates.test.ts` is `fix/fu-customers-across`'s). Take in `origin/main` (#475). Then `done`.

### 24-12-2026, seat 19 (lane 823, cloud): point 3, with the lead's additions

**`main` taken in** to #475 (`6266f1bbe`): the migration moves from 0461 to `0455_fu_missing_papers_project_check.sql`, its SQL byte for byte the same, its journal time after `main`'s last. No branch on GitHub, and nothing new on `main`, writes `app.documents_missing()`.

**Built** (`3ddc335d7`)
- **`nudgeOutbox()`** (`apps/web/src/workers/outbox.ts`): with no queue and not hosted, it runs the publisher until a claim finds nothing, so an event a worker writes goes out with the change that caused it. Each pass is given only what is left of `LOCAL_NUDGE_BUDGET_MS`, and none starts once it is spent. With a queue it asks QStash once, as before; hosted without one it does nothing, as before. `docs/04-architecture.md` §6 says so.
- **`turn-timing.test.ts`:** the first audio is compared with its own steps, in three runs of one turn each, where every median is the turn's own figure. The 3 ms stand. `turnStats` gives medians only, and three turns of (0, 10, 10), (10, 0, 10) and (10, 10, 0) have totals of 20 and step medians that add to 30, which is how the old check failed.
- **`first-load.test.ts` and `i18n/precompile.test.ts`:** the two named cases have 30 seconds. No assertion changed.
- **`dcr-loan-gates.test.ts`:** its quote takes a price list of its own, archived and dated 2090, as `fix/fu-customers-across` writes it in `duplicates.test.ts`.
- **`channels.spec.ts`:** mended on `main` by the lead (`2e2c834dc`), nothing to change.
- `handover.spec.ts` is left alone. `feat/vs-shell`'s own save in it can go once that branch has merged.

**Tests of the nudge** (8 new in `outbox.test.ts`, 20 in all; 5 fail on the old function): the event a worker wrote is delivered; one claim when nothing waits; a worker that fails ends it, its event waiting out the backoff; a worker that always writes another, and one that always leaves one that fails, stop at the budget (7 claims of a second and a half each, none started after it); the second pass has only what is left; with a queue, one call and no claim; hosted, neither.

**Shown to catch a mistake:** with the first audio timed from the final transcript in `session.ts`, both cases of `turn-timing.test.ts` fail.

**Ten runs of each unit check,** one file at a time beside the other lane's heavy run (load 1.6 to 3.9 on this VM): all passed. The two long cases took 0.7 to 1.0 s and 0.8 to 1.3 s.

**The journey behind the nudge:** the first case of `handover.spec.ts` alone, on a fresh seed, one worker, no retry, no other journey beside it, `desktop-light`: passed in 7.9 s. The old function was not built again to see it fail there; its unit cases fail.

**On the database, one file at a time:** `tax`, `dcr-loan-gates`, `tax` again: 12, 26 and 12 passed, the quote on the list of its own; web's `handover`, `outbox-route`, `outbox-event-route` and `outbox-replay`: 46 passed.

**Checks on `3ddc335d7`** (the later commits change this file alone): typecheck 12 of 12; eslint clean on what was touched; `format:check` clean; unit suites 12 of 12 (web 2,797 and domain 4,423 passed); `pnpm build`; `js-budget`, every page within it (137); `db:verify`; `check-doc-links.py` names one line, on `main` and not of this slice.

**For the lead**
- A change in the journeys and on a developer's machine now waits for what its workers write as well, inside the same 10 seconds. Only the handover journey was run here; CI's full run is the first to meet the rest.
- On a developer's machine Integration Health's "Last run" shows the nudge's last pass, which found nothing. Hosted it is unchanged.
- `channels.spec.ts` runs once in each project, by the lead, not five times: this slice changes nothing in it.

### 24-12-2026, the lead: one more test fault, for this slice

Six files of `packages/domain/tests/commands` write rows out with their random ids and refuse a bare run of digits, which an id can hold: `warranty.test.ts:572` (seen to fail: the id ended in 12000) and `dispatch.test.ts:1388` (seen: 01a2a500), and by reading `purchase-orders.test.ts`, `project-qc-costs.test.ts`, `inventory-report-export.test.ts`, `dcr-loan-gates.test.ts`. Take the ids out before the look, as `packages/db/tests/security/handover-cmc.test.ts` does; one helper for all, beside that one or in its place. Each still fails when the amount itself is in the text.

### 24-12-2026, seat 19 (lane 823, cloud): the suites, and the lead's last test fault

**Every run on `44b3ae394` passed,** each on a fresh database of its own, as CI has it:

| Run | Result |
|---|---|
| `test:security`, `@shakti/db` | 3,924 passed in 120 files |
| `test:security`, `@shakti/domain` | 3,302 passed in 201 files, `tax.test.ts` among them |
| `test:security`, `web` | 859 passed, 3 skipped, in 77 files |
| `channels.spec.ts` and `handover.spec.ts` in the Linux image, pictures compared | desktop-light 35 passed; desktop-dark 33 passed, 2 skipped; phone 33 passed, 2 skipped |

**Ids that hold the figure a test looks for:** `withoutIds()` (`packages/db/src/testing/without-ids.ts`, exported from `@shakti/db/testing`) writes each id as `<id>` and leaves everything else. The 15 looks for a figure in the six files the lead named use it, and `handover-cmc.test.ts` in place of a pattern of its own. No figure or word looked for changed. Its own 7 cases hold that a figure as a number, as text, in a sentence, against an id or as a key is still found.

**The seven changed files, each a run of its own** on a fresh database, the db file first, on `4d02c3964`: `handover-cmc` 15 passed; `warranty` 15, `dispatch` 34, `purchase-orders` 49, `project-qc-costs` 17, `inventory-report-export` 6, `dcr-loan-gates` 26.

**Each look still fails when the amount is in the text.** With one figure at a time added to what the helper returns, all 16 looks failed, each at its own line:

| File | Figure and the line that failed |
|---|---|
| `warranty` | 16250 `:396`, 12000 `:573` |
| `dispatch` | 22000 `:952`, 3000.00 `:958`, 67200 `:1293`, 500.00 `:1389` |
| `purchase-orders` | 1000 `:208` and `:1370`, 1180 `:524`, 20000 `:696` |
| `project-qc-costs` | 1200 `:517` |
| `inventory-report-export` | 18000 `:161`, 36000 `:176` |
| `dcr-loan-gates` | 150000 `:333`, 1234 `:478` |
| `handover-cmc` | 4821 `:700` |

**The other checks after `44b3ae394`:** typecheck of `@shakti/db` and `@shakti/domain` passed; the `@shakti/db` unit tests, 247 passed in 19 files; eslint clean on `packages/db/src/testing`, `handover-cmc.test.ts` and `packages/domain/tests/commands`; `format:check` clean.

**Not run again:** the full security suites, the journeys, the build and the whole typecheck and lint. After `44b3ae394` only tests, the test helper with its export, and this file changed. The whole typecheck (12 of 12) and the build last passed on `3ddc335d7`.

**The same fault, by reading, in files the lead did not name** (left alone): `procurement.test.ts:407`, `:451`; `documents.test.ts:143`; `salary-sheets.test.ts:419`; `privacy-coverage.test.ts:376`; `attendance-review.test.ts:516`; `queries/warranty.test.ts:98`; `queries/no-order-amounts.test.ts:167`. `packages/domain/tests/security/ask-cost.test.ts:72` has a `withoutIds` of its own from `main`, for text only; it works, and can take the shared one when that file is next changed.

### 24-12-2026, seat 12 (lane 888, cloud): the tests the reviews asked for

Tests only (`3ceb0b713`): no migration, function text or product code changed.

**The nudge.** The claim's stand-in in `apps/web/src/workers/outbox.test.ts` throws on its 51st claim; the longest right run makes 7. Each break was made in `outbox.ts` alone and put back at once:

| Taken out | Named cases that fail | Ended after |
|---|---|---|
| the time bound | the two of "stops at its budget when a worker …", "gives each pass only what is left of the budget" | 3 s |
| the end on an empty claim | "with no queue, delivers the event a worker wrote …", "claims once when nothing waits", "ends when a worker fails …" | 4 s |
| the hosted return | "on a hosted site without a queue, delivers nothing …" | 4 s |

**The answer's six conditions.** Each was taken out of the function alone on the slot's database, and `documents.test.ts` (67 cases) and `field-jobs.test.ts` (19) were run whole. After each the migration's text was put back; hash (`1f31cdc5…`), owner and grants as before.

| Condition | Case | Seen to fail |
|---|---|---|
| a paper's company | `documents`: "counts a filed paper only where it belongs", "in the company it was given to, not in another that shares the customer" | yes, that case alone |
| its requirement | `documents`: "not when a paper of the right kind is filed under another requirement", and "… under no requirement" | yes, both, and the next row's case, whose bill then counts as the bill |
| its accepted kind | `documents`: "not when the requirement does not accept a paper of its kind" | yes, that case alone |
| the `site_photos` key | `field-jobs`: "meets the site photos alone with a tagged photo: the other papers stay missing" | yes, that case alone |
| the photo's removed file | `field-jobs`: "stops counting a site photo whose file was deleted" | yes, that case alone |
| the photo's company | none can be written | no: with it out, all 86 pass |

*The photo's company:* `survey_photos_project_fk` holds (`project_id`, `entity_id`) to the project's own row, and the right to ask has already held that project to the company asked. A photo of one company on another's project, its survey and file both of the photo's company, was refused by that constraint (tried as the table owner, rolled back).

In `field-jobs.test.ts` two older cases now share one helper for what a survey still misses; what they assert is unchanged.

**Seat 1's review (lane 882)** came onto this branch while the lane ran, and is taken in.
- Its first finding is the nudge's, done above.
- Its second, the extra save in `handover.spec.ts:82` to `:85`, is left for the lead: the brief says not to touch that file. `feat/vs-shell`'s save is on `main` (`bf1d302c1`), so it can go now, with a run of that journey.
- Its third asks for no change.

**Checks**

| Check | Result |
|---|---|
| typecheck of `web`, `@shakti/db`, `@shakti/domain` | passed |
| eslint on `apps/web/src/workers`, `packages/db/tests/security`, `packages/domain/tests/commands` | clean |
| `outbox.test.ts` | 20 passed |
| `documents.test.ts`, first on the fresh database | 67 passed |
| `field-jobs.test.ts`, after it | 19 passed |
| `@shakti/db` security suite, whole, after those and the probes | 3,936 passed in 121 files (5 min 2 s) |
| `format:check` | one file fails, not of this lane: below |

**For the lead: `format:check` fails on the merge line.** `apps/web/src/app/(bos)/imports/[entityId]/[jobId]/page.tsx:94` is one line too long, from the merge `383f010c4` of `fix/fu-stock-lists` into `fix/fu-calls-lists`. The tip of `fix/fu-calls-lists` (`49d0be684`) has the same line, so its own CI would stop there too. The three files of this lane are formatted. Prettier's own rewrite of that line mends it; it is product code, so it was not changed here.

## Review

### 24-12-2026, seat 1 (lane 882, cloud): the independent review

**Verdict: the slice's code at `d4a61264d` may merge; nothing critical, high or medium was found.** The review stopped early: two commits of lane 888 (`39da744c8`, `3ceb0b713`) came onto the branch while it ran, and what was still open is what lane 888 is on: which tests notice each condition ("Not run", below). The seat session merged this section in beside them. `3ceb0b713` changes three test files; it was read, not run, and is not part of this verdict.

**Taken as this slice's:** `69a998263`, `37861dac5`, `3cc9ed515`, `f2416e023`, `3ddc335d7`, `4d02c3964`, the renumbering in `6266f1bbe` and `a7389b20f`, and its report commits. The migration's SQL is byte for byte the same from 0455 to 0465.

| Severity | Where | What | State |
|---|---|---|---|
| low | `apps/web/src/workers/outbox.test.ts:30` (the stand-in claim) | The clock and the claims are stand-ins that never yield. With the end on an empty claim taken out, vitest hangs and no case fails by name: ended by a 90 s limit of the reviewer's. In CI a broken loop would cost the job's whole time. Fix: the stand-in claim throws past a fixed number of claims | confirmed; `3ceb0b713` does this, not run here |
| low | `apps/web/e2e/handover.spec.ts`, after `qualify()` in the first case | It saves a second lead because "here the next save by anyone" sends the notice. That is no longer so, and the extra save hides a nudge that stopped working. Fix: take the save and its comment out, in a slice that may touch the file | confirmed by reading |
| low | `packages/db/src/testing/without-ids.ts:1` | A figure written inside a complete UUID shape (`…-000000012000`) is cut away with it, for all 16 looks. No row those looks read was seen to be written so, and no pattern can tell it from an id. Nothing to change | confirmed |

**1. `app.documents_missing()`: sound.** The text on `main` (`c02a70fa5`, 0365) was put beside the new one under another name and asked the same, on `app_user` and `app_reader`:
- *Who:* 29 grant sets (the 11 staff roles, the 6 agents, `system:workers`, 11 customised roles of one or two grants), each as the project's owner, its assignee, the engineer of a confirmed visit on it, the lead of its owner's team, the customer's owner, and nobody; with one, another, two, all and no company in the request.
- *What:* a project of theirs, a colleague's, another company's, another customer's, one that does not exist, none; the company, customer and step each also null.
- *Result:* 125,280 cells. The new answers equal the brief's rule, written again by hand, in every cell; the pools agree; no answer is null; nothing is answered that was refused before, and no answer changed its content. The part that computes the answer is identical text.

| Refused now, answered before | Cells |
|---|---|
| the call names no company | 15,360 |
| the project is another company's | 10,350 |
| the project is another customer's, or no customer is named | 4,914 |
| the project does not exist | 4,374 |
| a colleague's project, with `projects.read` below company scope | 456 |
| `projects.write` alone | 288 |

- *Seeded roles who lose an answer on the customer's own project:* Lead Converter and Field Engineer, only on projects they neither own nor are assigned to. A visit alone never opened a step to them: `app.project_missing_documents()` refused it already.
- *Its callers:* the catalogue holds one, `app.project_missing_documents()`; behind it `subsidy_applications_guard` and `subsidy_gates_guard`. No policy, view or job calls either. In the code, `missingDocuments()` with no project (`actions/documents.ts:62`); the step's guard, the subsidy stage, the request, the queue, the Orchestrator's candidates and its cards use the project's function.
- *What they do:* `app.project_missing_documents()` over old and new, 20,880 cells: none differs. A refusal is raised as 42501 and becomes `forbidden`, so no caller can read it as "nothing is missing". A null or unknown step answers "nothing" as before; each caller passes a stored or checked step.
- *Later writers:* none on `main`, on the line or on any branch on GitHub.
- Owner, `search_path`, volatility and grants are as before.

**2. The nudge: sound.** Nine cases on the real `outbox_events` with the real claim, the worker replaced:

| Case | Time | Delivered | Twice | Left |
|---|---|---|---|---|
| a chain of three written by workers | 0.07 s | 4 | 0 | 0 |
| a worker that always writes another | 10.1 s | 86 | 0 | 1, sent by the next nudge |
| five workers that throw | 0.04 s | 5 tries | 0 | 5, one attempt each, waiting out the backoff |
| throws and writes another each time | 10.0 s | 146 tries | 0 | 147 |
| two at once over 350, workers writing 30 more | 0.8 s | 380 | 0 | 0 |
| two at once, never empty | 10.1 s | 138 | 0 | 4 |
| the second finds nothing while the first holds the event | 0.8 s | 2 | 0 | 0, the holder sends what its worker wrote |
| 40 events of 0.7 s each | 10.5 s | 15 | 0 | 25 given back, no attempt used, sent by the next nudge |
| a worker that nudges by itself, five deep | 0.08 s | 6 | 0 | 0 |

The shortest backoff is 48 s, so a failed event cannot come round inside one nudge. By reading: a claim that throws ends the nudge, and `executeCommand` logs it and keeps the change.

**3. `withoutIds()`: sound but for the third finding.** Each look's own pattern, with each figure in 16 forms: number, text, in a sentence, as a key, against an id before and after, between two, with a colon, dash or underscore, in part of an id, in 32 digits without dashes, in a document number. The helper hides none; what a look does not find there it did not find without the helper either (`12,000.00` with its separator, for 19 of 21 patterns and figures).

**Rules taken out, and who notices:** `is true` 1 case fails; the company in the request 4; the whole project clause 9; the project's company 1; its customer 8; the customer's owner 8; the nudge's loop 5; its end on an empty claim, the hang of the first finding. The function's hash and `outbox.ts` were put back exactly.

**Not run**
- Taking out `p_project_id is not null`, `app.project_is_mine()`, `projects.read:own`, `projects.read:entity` and the site photo's project, and putting `projects.write` back: the matrix holds the behaviour, the builder's table says which tests notice.
- Taking out the nudge's end at the budget, what is left of it for each pass, the hosted check and the queue's return.
- The 16 looks inside their own suites with a figure put in; only their patterns were probed.
- The domain suites (projects, subsidy, field jobs, documents, reader parity), `turn-timing`, `first-load`, `precompile`, typecheck and lint. Run here: `documents.test.ts` and `phase4-sweep.test.ts`, 134 passed; `outbox.test.ts`, 20 passed.
- `handover.spec.ts` and `channels.spec.ts` were read only. A nudge now also carries what other journeys' workers write, up to 10 s a save: only CI's full run shows whether a journey's wait is too short for it.

The slice's database holds made-up customers, people and events of these probes: use a fresh one before the next suite or journey.
