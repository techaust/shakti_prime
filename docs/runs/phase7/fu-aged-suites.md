# Suites that pass on a database used before (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-aged-suites` on GitHub, drafted from `main` `fc61968fd` (last migration 0413; this slice adds none) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | C ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): tests only, no product code |
| Usage | brief drafted by seat 17 (lane 611), Opus 5.6 at high, 23-12-2026; build by seat 20 (lane 716), Opus 5.6 at high, 23-12-2026 |
| State | built; point 15 proven at `f624ead2a` (two green whole runs on one database); later runs found more cases, all mended but the subsidy suite's; no whole run on the final tree yet, 23-12-2026 |
| Next step | the lead says whether a sixth whole run is wanted; then the review |

## Brief
CI starts from an empty database, so none of these fails there. On a slot's database that has run the suites or the journeys' seed before, they fail for rows somebody else left, and each lane spends a run finding that out. After this slice, each test reads only what it made, or removes it, or reads to the end of a shared list. Read [TESTING](../../09-testing.md) first.

The slice comes from `fu-late-finds` ("Tests that fail on a database used before", its list of later work), the `fu-papers` Report ("No single run of the security suite was green from end to end"), the Phase 5 exit run ([g5-phase5-exit](../phase5/g5-phase5-exit.md)) and two lines of [STATUS's open follow-ups](../../10-status.md#open-follow-ups).

**How sure each cause is.** The causes were found by reading, on `main` and on `fix/fu-test-suites`; the drafting lane ran no test. **Proven** means the code alone shows the failure. **Likely** means the code fits a failure somebody saw, and nobody has traced it. Reproduce each one before you mend it (point 14).

**Waits for:**
- `fix/fu-test-suites` on `main` (needed). It mends the hubs and bins, and rewrites `phase4-sweep.test.ts` and the sweep's records, which point 9 builds on.
- `fix/fu-ci-journeys` on `main` for point 4: it changes the same file and adds a third project to it. Build point 4 last if it is still open.
- `fix/fu-projects-truth` and `fix/fu-hr-leave` on `main` for point 10: both change `schedule.test.ts`. Build point 10 last too; if either is still open when all else is done, report point 10 as waiting and do not build it on the old file (the lead confirms it).
- Nothing else. No unmerged `fix/` branch changes the files of points 1 to 3, 5 to 8 and 11 (checked on 23-12-2026; check again when you start).

### Proven by reading
1. **`alert-counts.test.ts` inserts a spending limit the journeys' seed already holds.** `packages/db/tests/security/alert-counts.test.ts:173` inserts an `agent_configs` row for `agent:copilot` in company 3 with no action type; `apps/web/e2e/setup/seed.ts:1313-1323` writes that same scope for companies 1 to 3, and `agent_configs_scope_unique` refuses the second. It fails on every run after the seed.
   - Mend: delete that one scope's row just before the insert, inside the case's own transaction, which rolls back, so the seed's row is there again afterwards. `apps/web/tests/copilot-workers.test.ts:59` already works so.
2. **The attendance reads meet a journey's holiday.** `packages/domain/tests/queries/attendance-review.test.ts` (company 2) expects 6 October 2026 to be `late` (`:178`, `:225`). The salary sheet journeys' seed puts a company 2 holiday on a day two months back (`apps/web/e2e/setup/salary-sheet.ts:141`, the month from `apps/web/e2e/support/salary-sheet.ts`). A database seeded in December 2026 has it on 06-10-2026, and the day is then no longer late (`fu-papers` met it and named the row).
   - The clash follows the calendar: a database seeded in January gets its holiday in November and this file passes on it, by luck. The mend must not depend on the month you build in.
   - Mend: move the file's days to October 2020, whose 5th is a Monday too, with `NOW`, the staff's `joined_on` and the November leave moved with them, and check that no seed or suite writes a company 2 or group holiday there. Do not delete the journey's holiday (the lead confirms it).
   - Two other files have the same name or nearly: `packages/db/tests/security/attendance-review.test.ts` (days in 2031) and `packages/domain/tests/commands/attendance-review.test.ts` (16 to 22 November 2026). Neither meets the holiday today, and both stay as they are.
3. **The phone's pull does not finish within 99 pages of 3.** `apps/web/tests/sync.test.ts:432` pulls everything 3 records a page, and `pullAll` (`:163`) stops at 99 pages, so 297 records. The first collection is the company's reference data, with every active item in use (`packages/domain/src/sync/collections.ts:116-139`), and each run of the suites leaves dozens more. Earlier reports counted 363 to 698 items.
   - Mend: keep the stop at 99 pages and pages of 3 for what the case is about. Page the first few pages by 3, take the rest of the reference records in full pages (their number is known from the `whole` pull just above), then page the person's own projects, steps and sites by 3 again. The same ids in both pulls, and more than 3 pages, stay asserted (the lead confirms it).
   - Never archive or remove another suite's items to make it fit.
4. **The Orchestrator's scan reaches an earlier run's project first.** `apps/web/tests/orchestrator-scan.test.ts` gives its two projects of company 4 the last change `2000-01-01` and `2000-01-02`, and `afterAll` (`:44`) removes only the spending limit. The scan reads the longest unchanged first and then the lower id (`packages/domain/src/ai/orchestrator/scan.ts:40-70`), so the next run finds the last run's project. It fails on every run after the first.
   - Mend: remove the file's own steps, projects, orders, customer and what the scan recorded for them at the end, and in the set-up remove what a stopped run left (its numbers start with `AG2W/`), as `schedule.test.ts` does. Cover the project of company 1 that `fix/fu-ci-journeys` adds.
5. **Two salary sheet files pick a year at random and leave their rows.** `packages/db/tests/security/salary-sheets.test.ts:26` picks one of 34 years, `packages/domain/tests/commands/salary-sheets.test.ts:56` one of 43. A year picked again meets `expense_reimbursements_entity_month_unique` or `salary_sheets_version_unique`, or finds an earlier sheet where the case expects none. On the second run that is about 1 in 34 and 1 in 43, and it grows with each run.
   - The clash is proven. That it caused the two failures `fu-papers` saw is **likely** only, since the year is not printed.
   - Mend: pick only among the years in which the companies the file uses hold no reimbursement run and no sheet, as `freeMonth()` does in `packages/db/tests/security/expense-approval.test.ts:181`; remove the file's own sheets, runs, claims and rule at the end; stop with a plain message when no year is free; and name the year in the failure.
6. **Two shadow report files pick a period at random and count exactly.** `packages/domain/tests/queries/shadow-pack.test.ts:46` (company 3) and `packages/domain/tests/queries/phase6-shadow.test.ts:40` (company 4) pick 30 days out of 2,300, and two runs' periods overlap about 1 time in 39. The counts are exact, so an overlap fails. Seen twice in earlier reports; one traced it to the earlier run, the other did not find its cause.
   - Mend: pick a period in which neither company the file writes to (its own, and company 1) has an agent run, and stop with a plain message when none is free. Stay between 2011 and the middle of 2017: the comment above `START` says why. One helper serves both, `packages/domain/tests/fixtures/free-period.ts` (the lead confirms it). `shadow-pack.test.ts:594`, one day of 3,650, uses it too.
7. **The projects list is paged to its end and compared with one page.** `packages/domain/tests/commands/projects.test.ts:721-731` reads all of company 2's projects two at a time and expects the same list from one page of 100 (`:690`). It fails past 100 projects (117 seen).
   - Mend: read the second list to its end too, in pages of 100.
8. **The stock home looks for its own rows on the first page.** `packages/domain/tests/queries/inventory-home.test.ts:371` finds its pump on one page of 100 of the stock ageing, which lists the longest without movement first, so the pump just received is last. It fails once company 1 holds more than 100 items (123 seen). `:377` finds its supplier on one page of 100 sorted by name, and fails past 100 suppliers ordered from this month.
   - Mend: read both to the row or to the end, as `allOf` does in the same file. `:244` lists the newest receipt first and the file has just made it, so it stays.
9. **The Phase 4 sweep reimburses last month, which a journey may have paid.** The control of `app.expense_reimburse_month(smallint,date)` in `packages/db/tests/security/phase4-sweep.test.ts` (`:664` on `fix/fu-test-suites`, `:612` on `main`) passes last month's end for company 1. The seed takes that month's run back (`apps/web/e2e/setup/expense-approval.ts:213`), and the expense journey then pays it, so the control fails after the journeys, not after the seed alone.
   - Mend: pass `'1990-01-31'`, as `packages/db/tests/security/phase5-isolation.test.ts:1038` already does with the same approved claim of 1989.
10. **The schedule suite's own engineers and projects fall off two lists.** `packages/domain/tests/commands/schedule.test.ts`; seen as "`schedule.test.ts` twice" on the Phase 5 exit's used database, whose report does not name the cases.
    - The board and the slot finder read the first 200 Field Engineers of the company by name (`packages/domain/src/queries/projects/schedule-board.ts:82-93`), then by id, so a new engineer comes after every one an earlier run left. The suite makes about thirty a run, nearly all in company 2, and removes none. Past 200, "names a planned visit's conflicts before it is saved, and offers free times" finds no time for its engineer, and the board's case loses its conflicts (`:239`).
    - The queue reads the 100 projects longest unchanged (`:313-325`), and the suite's project is the newest. Past 100 waiting projects in company 2, "lists a project in progress whose current step waits for a visit, until one is proposed" does not find it.
    - Mend: at the end, and for a stopped run in the set-up, remove the company roles of the people the file made (named `schedule suite …`), never the people themselves, whom the audit trail names. Give the queue case's project an old last change (2000), so it comes first by the list's own order. Then count the Field Engineers of company 2 one whole run still leaves, by file, and mend the files that leave the most in the same way if the count passes 200 within ten runs (the lead confirms it).
    - The 200 and the 100 are product limits, and stay.
11. **The Concierge's report counts one page.** `packages/domain/tests/commands/concierge-runs.test.ts:573-586` reads today's drafts of the company, at most 100, and expects the total to equal the rows read. Past 100 drafts in one day in India it fails (106 seen, 72 of them from `visits.test.ts`, which has since been made to clean up). How many one run leaves now was not counted.
    - Mend: read the report to its end and compare the total with all of its rows.

### Likely, to look into
12. **The second whole run may show more.** The reading followed the known failures, the random picks and the one-page reads of the three suites; it did not follow every test. What point 15's second run turns up is this slice's to trace.
12b. **`ownMoment()` of `promotion-path.test.ts` and `agent-autonomy.test.ts`** failed on 23-12-2026 (fu-messaging-controls, lane 604): two cases of one run drew the same of 10,000 far-future days, so 9 of 11 demotions were found. These two leave point 13's list: each run takes one random start and every case the next free day after it, so that no two cases of a run can meet.
12a. **`search.test.ts`, "searchPeople puts the exact name first"** (found by fu-scope-null): the misspelt name scores the same as the right one when the random tag repeats a letter (19 of 20,000 tags). Mend: a misspelling that always changes the letters.
13. **Random picks with long odds stay** (the lead confirms it): the domain `expense-approval.test.ts:530` and `:831` (about 1 in 10,000), and `query-audit.test.ts:21`, `agent-autonomy.test.ts:54` and `promotion-path.test.ts:112`. `fix/fu-money-confirm` changes both expense approval files, so this slice touches neither.

### The proof
14. **Each cause is shown failing first.** The two whole runs below do not age a database enough for points 3, 5, 6, 7, 8, 10 and 11. For each, make its age by hand on your slot (for example 400 active items, 120 projects of company 2, 101 items in stock in company 1, an earlier run's year), run the file before your change and after it, record both summary lines, and take the rows out again. That set-up is not committed.
15. **Then the whole security suite, green twice on one database.** On a fresh slot database: `pnpm --filter web e2e:seed`, then `pnpm test:security` twice, with nothing removed by hand between the steps. Both runs are green in full, with the same number of cases, and the report gives both summary lines. Any other failure on the second run is a cause of this kind: find it and mend it, or name it with its evidence if it is another slice's file.
    - The fresh database is the lead's or the seat's to make: when the points are built, commit, push and stop with a report that asks for it.
    - Point 9 comes from a journey, not the seed: show it by paying last month's run of company 1 on your slot, as in point 14, or by running the expense approval journey between the two runs.
    - A failure that a rerun alone turns green is not accepted as a pass: say why it failed.
16. **What each mended file leaves is counted.** Before and after one run of it, for the tables it writes: the report says what is left and why (the audit trail and the ledgers are append-only, and stay).

### Rules
- No assertion dropped or loosened, no case removed or skipped, no time limit, page stop or product limit raised. Record each file's number of cases before and after.
- A test removes only rows it made, found by its own ids, names or numbers. A row of the seed or of another suite may be set aside only inside a transaction that rolls back.
- Append-only triggers are set aside with `set local session_replication_role = replica`, for one transaction, as the migrator, as the suites do today.
- No product code. If a cause turns out to be a fault of the product, report it as `blocked` for that point.

**Left out, already mended:**
- `packages/domain/tests/queries/inventory.test.ts` (`listHubs`), `reader-parity.test.ts` and the too-many-values failure of `packages/domain/tests/commands/inventory.test.ts`, all out of time or room on hundreds of thousands of bins: `fix/fu-test-suites` removes the hubs its fixtures and suites make (`packages/domain/tests/stock/stock-fixture.ts`, proven by `stock-fixture.test.ts`). Its Report counts 98 bins in the whole database after three runs, and `listHubs` at 19 to 30 ms. `apps/web/tests/stock-audit-rehearsal.test.ts` out of time on 289,684 bins is **likely** the same cause.
- `listHubs` being slow with 300 hubs of its own is product code, for another slice.
- The outbox backlog behind `outbox-route.test.ts` and `handover.test.ts`: `settleOutbox` (`packages/db/src/testing/index.ts:145`, run from `apps/web/tests/file-setup.ts`). STATUS's line on it is out of date, for the lead to remove.
- `fail-closed.test.ts`'s postal codes: the file has a row of its own on `main`.
- One-page reads that hold, since the list gives the newest first or the reader's own rows and the row has just been made: the orders, quotes, leads, dispatches, counts, inbox and reconciliation cases. `inventory-report-export.test.ts` already reads to the end.
- `visits.test.ts`'s third offered day depends on the date, not on the database.

**Files owned:** the test files of points 1 to 11; `packages/domain/tests/fixtures/free-period.ts` (new); a test file that leaves engineers (point 10) or that the second run shows failing (point 12), when no other open slice changes it and your report shows its cause.

**Do not touch:** product code, migrations, `packages/db/src/testing/**`, `packages/domain/tests/stock/**`, `apps/web/e2e/**`, the vitest and Playwright configs, `reader-parity.test.ts` (many open slices change it), both `expense-approval.test.ts`, and the documents that are the lead's.

**Review checklist:**
- Every assertion of `main` is still there, word for word or stricter, and the case counts match (the reviewer reads the diff's removed lines one by one).
- No clean-up can reach a row of the seed, a journey or another suite.
- Each mended file passes twice in a row alone, and on the age of point 14; the reviewer repeats two of them.
- The clean-up also runs after a failed or stopped run, or the set-up does it.
- The sync case still crosses page ends inside the person's own projects, steps and sites.
- No free year or period can be picked twice, and an empty choice stops with a plain message, never an endless loop.
- Both whole runs' summary lines are in the report, from one database, after the seed.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-aged-suites <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-aged-suites blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

**Built beside you (the push from 23-12-2026):**
- `fu-test-suites`: the sweeps, the stock fixtures and the shared testing helpers; it merges first;
- `fu-ci-journeys`: `orchestrator-scan.test.ts` (point 4);
- `fu-projects-truth` and `fu-hr-leave`: `schedule.test.ts` (point 10);
- `fu-hr-leave`, `fu-imports-truth`, `fu-joined-customers`, `fu-papers`, `fu-shell-search` and `fu-voice-fallbacks`: other lines of `phase4-sweep.test.ts` (point 9 changes one argument);
- `fu-money-confirm`: both `expense-approval.test.ts` files (left alone here).

## Report

### 23-12-2026, seat 20 (lane 716), a cloud VM, database on 54331: every point built, the proof of point 15 waits for a fresh database
**Asked of the seat:** a fresh database on 54331. On it, in this order and with nothing removed by hand: `pnpm --filter web e2e:seed`, then the whole security suite twice, never stopped. The database used so far can no longer give that proof ("The whole runs" below says why).

**No whole run had been green when this was written;** two have been since (the later report below). Each mended file has passed at least twice on the used database, and each has failed once with the product rule it checks broken.

**Base.** `origin/fix/fu-test-suites` at `5887eabae`, taken by the merge commit `addd2f81f`, without a conflict. It holds `fu-ci-journeys`, `fu-projects-truth` and `fu-hr-leave`, so points 4 and 10 could be built. The lead's note names points 1 to 10; it was read as "nothing blocks point 10 any more", and the whole brief was built. No point was already mended. Tests only: no product code, no migration. The brief names no skill, and none was loaded.

**What was built, and each cause seen failing before its mend** (N: on a database that had run the seed and one whole suite; M: on rows made by hand for that age):

| Point | File | Before | Mend |
|---|---|---|---|
| 1 | db `alert-counts` | N: 1 failed of 8 | the seed's row of that scope gives way inside the transaction that rolls back |
| 2 | domain `queries/attendance-review` | N: 2 failed of 12 | the days moved to October and November 2020; no seed or suite writes a company 2 or group holiday there |
| 3 | web `sync` | M, 400 items: 1 failed of 15 ("the pull never finished") | full pages through the middle of the reference data, then pages of 3; the case now also asserts a page end inside the person's projects, steps and sites (three projects in place of two) |
| 4 | web `orchestrator-scan` | N: 1 failed of 7 on its second run | its orders, projects, customer and the agent's rows about them are removed in the set-up and at the end |
| 5 | db and domain `salary-sheets` | M, every year taken: db 18 skipped, domain 2 failed of 24 | a year without a sheet, run or incentive; its rows removed; a failure names the year; no free year stops with a plain message |
| 6 | domain `shadow-pack`, `phase6-shadow` | M: 9 failed of 14, 5 failed of 6 | `fixtures/free-period.ts` (new) gives a period in which neither company has an agent run; none free stops with a plain message |
| 7 | domain `commands/projects` | M, 120 projects: 1 failed of 28 | both lists read to their end |
| 8 | domain `queries/inventory-home` | M, 101 items in stock: 1 failed of 10 | the ageing and supplier lists read on to the fixture's row. The suppliers' half was not seen failing by itself |
| 9 | db `phase4-sweep` | M, last month's run paid: 1 failed of 71 | the control reimburses January 1990 |
| 10 | domain `commands/schedule` | M, 250 engineers and 120 projects: 5 failed of 39 | its people leave the company (by id; a stopped run's by name); the queue's project is the longest unchanged; the phone's case reads a whole round, not one page |
| 11 | domain `concierge-runs` | M, 106 drafts: 1 failed of 15 (131 rows against 100) | the report read to its end |
| 12a | domain `queries/search` | M, a tag that repeats a letter: 1 failed of 16 | the misspelling uses a letter no tag holds |
| 12b | domain `promotion-path`, `agent-autonomy` | M, a repeated draw: 9 failed of 21, 3 failed of 19 | one random start a run, then the next free moment at each call |

For 12a and 12b the random draws were fixed by a script loaded beside the tests. No row or script of these set-ups is committed, and the made rows were taken out again.

**The rule broken for a moment, and the test failing.** One rule for each file; the source or the function was put back each time (`git diff` of the product source is empty, and `pg_get_functiondef` is the text from before):
- 1, `app.alert_counts()` answers no limit: 1 failed. 2, no day is late: 2 failed. 3, the page's position ignores the id: 2 failed. 4, the scan starts again at the project it stopped after: 1 failed.
- 5, a version made from a stale view is taken: db 1, domain 2 failed.
- 6, `phase6-shadow`: another company's proposals counted, 3 failed; `shadow-pack`: a fact compared with the last change, not the first, 3 failed. **Four other breaks passed `shadow-pack` unseen**: a filter the company's row security backs up (tried in two places), the end of the Concierge report's period, and a reply sent after the customer wrote again. The last two look like gaps the file had before; they were not looked into further, and no case was added for them.
- 7, the state filter gone: 1 failed; each page skips a project: 1 failed (a first, weaker break of the cursor passed). 8, the hub codes wrong: 1 failed; the suppliers' open lines wrong: 1 failed. 9, `app.expense_reimburse_month()` without its permission check: 1 failed.
- 10, time away is no clash: 6 failed; a booked step stays in the queue: 1 failed; the visits' first code kept: 1 failed. 11, the report's pages skip a second: 1 failed.
- 12a, people ordered by name alone: 1 failed. 12b, 199 decisions are enough: 4 failed; the demotion share lowered: 4 failed.

**Number of cases, the same before and after:** alert-counts 8, db salary-sheets 18, db phase4-sweep 71, attendance-review 12, domain salary-sheets 24, shadow-pack 14, phase6-shadow 6, projects 28, inventory-home 10, schedule 39, concierge-runs 15, search 16, promotion-path 21, agent-autonomy 19, sync 15, orchestrator-scan 7; the files changed only for their engineers: web field-jobs 8, attendance-expenses 16, phase4-sweep 14, sync-exit 1, domain field-notices 12, job-costs 16, project-qc-costs 17.

**Point 10, the engineers.** One whole run left 145 Field Engineers in company 2. Taken out of the company now: schedule 42, web field-jobs 15, sync 12, field-notices 6, web attendance-expenses 5, job-costs 3, web phase4-sweep 3, sync-exit 2, projects 2, qc 2. By that count 53 a run are left, so 200 is still passed at the fourth run. Most of the rest is in files other open slices change, left alone as the brief says:
- `apps/web/tests/field-push.test.ts`, 17 a run (`fix/fu-phone-signout`). The mend is one statement at the start of its `removeRows()`: delete from `user_entity_roles` the company 2 roles of the users named `push suite`.
- `packages/domain/tests/commands/subsidy.test.ts`, 8 a run (`fix/fu-visits-end`): the patch below.
- `packages/domain/tests/commands/field-jobs.test.ts`, 3 a run (`feat/vs-kit-more`). It also leaves 23 projects waiting for a visit each run.

**Point 12, two more causes, both in another slice's file:**
1. **The subsidy suite's projects fall off the queue.** `fix/fu-visits-end` changes `packages/domain/tests/commands/subsidy.test.ts`. The queue shows the company's 100 longest unchanged projects. Reproduced by the 120 made projects of company 2 (in progress, an open survey step, unchanged since February 2026) in a whole run: 2 failed of 22, "waits for its survey visit…" and "the installation, the quality check and the net meter wait in turn…". With the patch, on the same rows: 22 passed; and with the queue's rule for stages broken, 2 failed. The 23 projects a run above should reach 100 at about the fifth run; that is worked out, not run. The patch was taken out of this branch again and is here word for word:

```diff
diff --git a/packages/domain/tests/commands/subsidy.test.ts b/packages/domain/tests/commands/subsidy.test.ts
index ef4e46c45..09a59595e 100644
--- a/packages/domain/tests/commands/subsidy.test.ts
+++ b/packages/domain/tests/commands/subsidy.test.ts
@@ -106,6 +106,11 @@ async function removeRows(): Promise<void> {
   await asMigrator((m) =>
     m.begin(async (tx) => {
       await tx`set local session_replication_role = replica`;
+      // The scheduling board and the slot finder read a company's first 200 engineers, so this file's
+      // leave the company, and are never removed themselves: the audit trail names them.
+      await tx`delete from user_entity_roles where entity_id = ${E} and user_id in
+                 (select id from users where name in ('subsidy field_engineer',
+                   'subsidy visit engineer'))`;
       const orders = tx`select id from sales_orders where price_list_id = ${PRICE_LIST}`;
       const projects = tx`select id from projects where sales_order_id in (${orders})`;
       await tx`delete from schedule_slots where project_id in (${projects})`;
@@ -911,7 +916,18 @@ describe('visits to a PM Surya Ghar project, which has stages in place of steps'
     });
     return principalFor('field_engineer', [E], { id: user.id });
   };
+  /**
+   * The project's rows of the queue, which shows a company's 100 longest unchanged: the project's
+   * stage changed long ago first, so that it comes before every project other suites left waiting.
+   */
   const waiting = async (projectId: string) => {
+    await asMigrator((m) =>
+      m.begin(async (tx) => {
+        await tx`set local session_replication_role = replica`;
+        await tx`update subsidy_applications set state_changed_at = '2000-01-01'
+                  where project_id = ${projectId}`;
+      }),
+    );
     const queue = await asPrincipal(manager, (context) => scheduleQueue(context, { entityId: E }));
     return queue.items.filter((i) => i.projectId === projectId);
   };
```

2. **A stopped run of `packages/db/tests/security/projects.test.ts` fails four other files once.** `feat/vs-projects` changes that file. It puts its projects A and B straight on the orders of the shared matrix fixture. If it is stopped, those projects stay, and every file that makes the fixture before it runs again fails in its set-up with `projects_sales_order_fk` (`packages/db/src/testing/entity-matrix-fixture.ts:527`), until its own set-up removes them. Reproduced: the file ended by force after its set-up left 8 such projects; `role-entity-matrix` then had 98 cases skipped; `projects` passed (93) and left none; `role-entity-matrix` passed (98). It is neither a made row nor something a finished run leaves. Two ways to mend it, neither this slice's to take: `projects.test.ts` puts its projects on copies of the orders, as the subsidy suite of the same folder does; or the fixture removes the projects standing on its orders.

**The whole runs, all on the one database, after one seed:**

| Run | db | domain | web |
|---|---|---|---|
| 1, before any mend | 1 failed, 3651 passed (3652) | 2 failed, 2893 passed (2895) | 815 passed, 3 skipped (818) |
| 2, with the mends, the made rows loaded | 3652 passed | 2 failed, 2893 passed: the subsidy suite, on the 120 made projects | 815 passed, 3 skipped |
| 3, the made rows taken out | 4 files failed, 3198 passed, 454 skipped | stopped by hand | not run |

Between runs 2 and 3 this lane started a whole run and stopped it, to take the subsidy patch out. Run 3's four files (`phase3-isolation`, `phase4-sweep`, `phase5-isolation`, `role-entity-matrix`) are cause 2 above: the lane's own stop left the rows. Run 3 was then stopped too.

**What one run of each mended file leaves (point 16), counted before and after:**
- Every file but alert-counts leaves audit rows, outbox events, idempotency keys or its people's accounts. The trail is append-only and names the people.
- The two salary-sheets files leave their people and their roles in companies 3 and 4 and, in the domain, 18 audit rows: no sheet, run, incentive, claim, shift or leave type.
- schedule: 47 people without a role, 9 assignments, audit rows and events. projects, project-qc-costs, field-notices, sync and web field-jobs: their people, phones, files, audit rows and events.
- attendance-review: 8 check-ins with their selfies, 7 staff records, 1 leave request, 2 correction requests, 1 shift. One engineer stays in company 2.
- shadow-pack: 147 agent runs and 140 proposals; phase6-shadow: 13 and 13, with 4 projects. Append-only; the years 2011 to 2017 hold about 38 whole runs of the two, by the arithmetic of 30 days each.
- orchestrator-scan: about 250 agent runs of the scan over every project in the database; its own are removed. promotion-path: 4,248 proposals, 12 projects; agent-autonomy: 485 proposals; concierge-runs: 46 agent runs and 23 chats. The brief asks no clean-up of the last three.
- inventory-home: 3 items, 3 purchase orders, 1 supplier, 6 stock movements. search: 9 customers. job-costs: 2 projects, 5 orders, 13 items, 235 stock balance rows. db phase4-sweep: 4 agent runs, 4 proposals.

**Checks on the final tree:** `pnpm typecheck` 12 of 12 tasks; `pnpm lint` exit 0; `pnpm format:check` clean; unit tests: db 209 passed, domain 4,299 passed, web 2,351 passed and 1 skipped. No list or search was added, so there is no `EXPLAIN`. `pnpm build` and `js-budget` were not run: only test files of `apps/web` changed. The whole security suite is open, as above.

**Assumptions:**
- The first free period is taken, not a random free one, so that the years hold more runs. It starts on 2 January 2011: 1 January in India begins in 2010 in UTC, where the retention suite makes its partitions.
- The salary sheets' clean-up also removes the file's own people, shifts, holidays and leave types.
- The new misspelling serves every case of `search.test.ts`.
- schedule's clean-up by name reaches only people whose one company is 2, so never those of the db suite of the same name.

**Merging:** `phase4-sweep.test.ts` (db) conflicts with `fix/fu-visits-end` and `fix/fu-joined-customers`; both conflict with `fix/fu-test-suites` itself in the same way, without this slice.

### 24-12-2026, the lead's answer

Every point stands as built. **The seat session makes the fresh database on 54331 now** (`fresh-db.sh`, on that slot's own database), starts the lane again, and the proof of point 15 runs as asked: the seed, then the whole suite twice, never stopped. If a case still fails for the age of the database, mend it in the same way and say so. The two gaps of `shadow-pack` (the end of the Concierge report's period, a reply sent after the customer wrote again) get a case each here if each is a few lines; else they are named as a follow-up. Then take `main` in, and `report: fu-aged-suites done`.

### 24-12-2026, the lead: one more, found by GitHub's run

`packages/domain/tests/queries/search-records.test.ts` (`DIGITS`, five random digits; the case "a customer by a name spelt differently, a contact, a village or the end of a phone") expects one customer alone, and another suite's phone can end the same (run 51439581679 on `feat/vs-leads`). Draw digits that no phone in the database ends with, or judge by the ids the file made, and keep what the case proves: a customer whose number does not end so is not found.

### 23-12-2026, seat 20 (lane 716), a cloud VM: the proof of point 15, the two gaps, `main`, and five whole runs on one database

**Where it stands.** Point 15 holds for the tree it was run on. Three more runs on the same database then each found new cases that fail with age. All are mended but the subsidy suite's, which waits for `fix/fu-visits-end`. **The final tree has no whole run of its own yet:** the coordinator asked for a stop here instead of a sixth.

**Five whole runs on the one database** made fresh on 54331, after the migrations, `pnpm db:seed` and `pnpm --filter web e2e:seed` (exit 0). None was stopped.

| Run | Tree | db | domain | web |
|---|---|---|---|---|
| 1 | `f624ead2a` | 115 files, 3652 passed (3652) | 186 files, 2895 passed (2895) | 73 files, 815 passed, 3 skipped (818) |
| 2 | `f624ead2a` | 115 files, 3652 passed (3652) | 186 files, 2895 passed (2895) | 73 files, 815 passed, 3 skipped (818) |
| 3 | `07618ba18`, with `main` | 1 failed, 3798 passed (3799) | 1 failed, 2993 passed (2994) | 822 passed, 3 skipped (825) |
| 4 | `cbff545b0` | 117 files, 3799 passed (3799) | 1 failed, 2993 passed (2994) | 822 passed, 3 skipped (825) |
| 5 | `e6693ff30` | 1 failed, 3798 passed (3799) | 5 failed, 2989 passed (2994) | 74 files, 822 passed, 3 skipped (825) |

Runs 1 and 2 are the proof of point 15: nothing was changed or removed by hand between them. Between runs 3 and 4 the database was changed by hand once: the 33 closes and 2,456 accruals that the unmended `incentive-close` had left were taken out. So run 4 shows that the mended file leaves none, not that the old rows are harmless. Single files, and the breaks below, also ran between runs 2 and 5, so the database is somewhat older than five runs.

**What runs 3 to 5 found, and the mends.** Each file was seen failing on this database, then passed twice on it, and failed with its rule broken. Each source file and database function was checked to be the original again. No case was added or taken out.

| Found by | File and case | Cause | Mend | Shown failing by |
|---|---|---|---|---|
| Run 3 | db `phase5-isolation`, the control of `app.incentive_months_due` | `apps/web/tests/incentive-close.test.ts` closes up to 12 months a company each run, so none of company 1's was left due | `incentive-close` removes the closes and accruals its case makes. `phase5-isolation` is `fix/fu-leave-cancel`'s and is not changed | archived closes not passed over: 2 failed |
| Run 3 | `queries/admin-lists`, the user list | an earlier run's people were read as this run's | reads the people of its own tag | the access rule: 1 failed |
| Run 4 | `commands/document-collection`, "are listed oldest first…" | the queue is oldest first, and the new document was past its first page | reads the queue to its end | the order: 1 failed; whether a paper may be opened: 1 failed |
| Run 5 | `commands/collections`, "queues the reminder on the due date…" and "sends a late milestone…" | 200 due milestones a page, by id, and more than 200 stood due | reads the day's list to its end | the due day: 1 failed; the step: 1 failed |
| Run 5 | db `attendance-review`, "the roster answers only the people…" | 200 people a page, by name, and company 2 had 324 | reads the roster to its end | the Project Manager's grant: 1 failed; the team's scope: 1 failed |
| Run 5 | `commands/projects`, "reads the checklists, the filter choices and the people…" (point 7's file) | the list holds the first 300 people by name, with no next page, and company 2 had about 1,500 | the file's engineers get a name that comes first; they leave the company at the end, as before | engineers left out: 1 failed |
| Run 5 | `commands/subsidy`, 2 cases | cause 1 of the earlier report: its projects fall off the queue | **not mended, `fix/fu-visits-end` changes it** | the patch above, put in for one run on this database: 22 passed; without it 2 failed, 20 passed |

If the close case of `incentive-close` is stopped half way, its closes stay.

**The lead's `search-records` point.** `DIGITS` is now drawn from the endings no phone in the database has, and the case still expects one customer alone. Shown with a customer made by hand in company 1 and removed afterwards:
- The file as it was, its digits set to that customer's: 1 failed, 39 passed. It found four customers; the others were left by two earlier tries of this demonstration.
- Mended, with only a taken and a free ending to draw from: 40 passed.
- Mended, beside a phone that shares only the last four digits: 40 passed. With the search cut to the last four digits, 3 failed, this case among them.

Two earlier tries proved nothing and are not counted: one had an id of the wrong kind, one had no free ending left to draw. The file passed twice more as committed. `feat/vs-projects`, `feat/vs-visits`, `fix/fu-orders-without-prices` and `fix/fu-stock-lists` change the same file, on other lines.

**The same pattern elsewhere, by one reading** of the random digits and short tags in the three suites:
- `apps/web/tests/actions.test.ts:929` searches everything by the last 6 letters of a tag and expects no customer. About 0.02 % a run on this database, growing with age. Not changed: `feat/vs-labels-mail`, `feat/vs-leads`, `fix/fu-team-day` and `fix/fu-teams` change the file. Mend: search by the whole tag.
- `customer-search-candidates`, `catalogue-scope`, `search-equivalence`, `customers` and `search` draw short values too, but judge by their own ids or from their own first number. They stay.
- The capped lists read without a cursor were looked over too: those checked come newest first. That was a reading, not a proof; runs 3 to 5 each found one the reading before had missed.

**The two gaps of `shadow-pack` have a case each**, so the file has 16 cases in place of 14:
- "counts a draft of the period's last minute, and none of the day after", on two free days of the 1990s. With the report's end ignored, 2 cases fail.
- "takes a reply sent after the customer wrote again for the later draft alone". With that rule taken out, it fails and the other 15 pass. Its rows are on the day after the file's period, so a run of the two shadow files now uses 61 days, and 2011 to 2017 hold about 37 runs.

**`main` taken in** at `809114a64` by the merge commit `07618ba18`, without a conflict. Pull request 468 (this slice's base) and 470 are in it. `main` has moved since. Against that commit the branch holds 29 test files, `packages/domain/tests/fixtures/free-period.ts` and this run file: no product code, no migration.

**Checks:** `pnpm typecheck` 12 of 12 tasks and `pnpm lint` exit 0 while the last mend, `projects.test.ts`, was being written; after it, the typecheck of `@shakti/domain` and the lint of `packages/domain/tests`, exit 0, and `pnpm format:check`, clean. `pnpm test` exit 0 at `07618ba18` (db 240, domain 4,302, web 2,541 passed and 1 skipped); only suite files changed after it, so it was not run again. `pnpm build` and `js-budget` were not run: only test files of `apps/web` changed.

**For the lead to decide:** whether a sixth whole run is wanted, and where.
- On this database it will fail the 2 subsidy cases until `fix/fu-visits-end` takes the patch, and it may find another case of this kind.
- On a fresh database it should be green, but it would say little about age: runs 1 and 2 were green too.
- The lane's proposal: merge on the evidence here and GitHub's run, and make a later whole run on this database once the subsidy patch is on `main`.

### 24-12-2026, the lead: no sixth run

Agreed: it merges on this evidence and GitHub's run. `fix/fu-visits-end` is on `main` (#475); the lead takes `main` in, puts the subsidy patch in where it still lacks, and opens the pull request. The whole run on the aged database is made later, once the slices in flight have merged. Superb work. This lane is done: go on with your next.

## Review

### 24-12-2026, the lead: a failure by chance, found by GitHub's run

Run 51460557727 on #477: `search-records.test.ts`, "for an Executive, every company", `projects ramesh`: the plain query found one project and the search none. The search takes a project's number only where it **holds** the typed text, and the customer's name where it holds or resembles it; the test's plain query let a number resemble it too, and the numbers of the suites are random letters. The plain query now follows the rule. By reading: the row was gone with the run's database, and the case is `main`'s, not this slice's.
