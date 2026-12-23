# Suites that pass on a database used before (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-aged-suites` on GitHub, drafted from `main` `fc61968fd` (last migration 0413; this slice adds none) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | C ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): tests only, no product code |
| Usage | brief drafted by seat 17 (lane 611), Opus 5.6 at high, 23-12-2026 |
| State | briefed; every choice confirmed by the lead, 23-12-2026 |
| Next step | the build lane, once `fix/fu-test-suites` is on `main`; point 10 waits for fu-hr-leave too |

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

## Review
