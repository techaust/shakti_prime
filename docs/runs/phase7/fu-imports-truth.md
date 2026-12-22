# Imports: the right words, counts and warnings

| | |
|---|---|
| Branch | `fix/fu-imports-truth` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): an import's counts, and vendors added twice |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 9, Opus 5.6 at high |
| State | early check: points 2 and 3 below the screens, for the lead's reading |
| Next step | the lead's answer, then a build lane for points 1, 4, 5, 6 and point 3's screens |

## Brief
Seven kinds of file go through screens written for three, and the counts of four are wrong. The points come from the visual audit of 23-12-2026; the codes in brackets are its findings. Read them first: `git show origin/docs/audit-procurement:docs/14-reviews/2026-12-ux-audit/procurement.md`. **Needs:** nothing unmerged.

**Looks are not this slice's.** The owner approves the design proposal before any of it is built, so change what a screen does, says or offers, with the parts it already uses. Move nothing, restyle nothing, and add no new kind of component. A point that cannot be fixed without a new layout is reported and left to the visual build.

1. **Every kind has its own words** (P1, high; P25): vendors, items, opening stock and installed base never read as PIN codes or post offices, in the matching, the check, the adding, the end and the undo. A test walks every kind through every message, so a new kind without words fails.
2. **The counts are true for every kind** (P30, high): new and already-there are counted from what the import did.
3. **A vendor already on the list is not added again unnoticed** (P45, high): a file's vendor with no GSTIN whose name matches one of the company, or another row of the file, is shown in the check step for the person to decide, by the rule the imports of customers use. The Add a vendor form gives the same warning. A vendor with a GSTIN is matched as today.
4. **Rows that need correcting can be downloaded** (P27) with their reason in plain words, holding only the file's own columns, with spreadsheet formulas made harmless as the other downloads do.
5. **The check step claims nothing before it happened** (P28): no "What happened to each row" with zeros, and no advice the step does not offer.
6. **The end leads on** (P29): each kind links to what it added, for those who may open it.

**Tests:** each point gets a test that fails before the fix.

**Early check:** points 2 and 3 with their tests.

**Files owned:** `apps/web/src/components/imports`, `app/(bos)/imports`, `packages/domain/src/imports/vendors.ts`, `packages/domain/src/queries/imports`, `components/procurement/vendors-screen.tsx`'s add form only, their tests.

**Do not touch:** identity numbers left out of a file (their rules stay); who may import what (the owner's); the matching step's layout.

**Review checklist:** the counts against a real import of each kind on Postgres; no identity number in a download; another company's vendor is never named.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-imports-truth <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-imports-truth blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### Early check, 23-12-2026 (IST), seat 9
Points 2 and 3 below the screens: contracts, preview command, queries, the web action and their tests. No migration, no schema change, no words and no screen yet.

**Each point against the code first.** None is fixed already. 1: `en.json` has no `vendors` or `opening_stock` case in `imports.map.intro`, `check.commit`, `done.*` and `rollbackDialog.*`. 2: only leads, customers and PIN offices counted as new. 3: `previewVendors` compared GSTINs only. 4: the only download holds counts. 5: the counts panel shows from the check step on. 6: `OutcomePanel` links three kinds.

**Point 2, the counts.**
- `getImportReconciliation` counts a row as new by the record it names, from `MADE_NEW` in `queries/imports/import-queries.ts`: one entry per created type, so a type added later does not compile until someone says which it is. Counted from the stored rows, so imports already done read right too.
- Read in the code and confirmed by a real import of each kind: an import never adds a row to an open lead, so every leads row that is added is a new lead; opening stock and installed base rows are always new; items, vendors, PIN offices and customers can be either.

**Point 3, a vendor's namesakes.**
- The rule is the customers' own: `matchKey` (case, spaces and punctuation set aside), the active records only, five at most, suggested and never acted on. The row stays ready, and the person adds it or goes back to the file.
- `previewVendors` puts beside a row with no GSTIN the vendors of its name (`dedupe.vendors`) and the first other row of the file that will be added under it (`dedupe.sameNameRowNo`), whether that row has a GSTIN or not. A row with a GSTIN is matched as before and gets no suggestion.
- `listImportRows` answers those vendors by id with their name, town and GSTIN, which tell two of one name apart. Row security decides: a person who may import but reads no vendor gets the id and no name.
- So that a match is not missed on row 200, or behind the rows that need correcting (the view the check step opens on), `listImportRows` takes `suggested: true` and the reconciliation carries `suggested`, the number of ready rows that may already be on the list, for every kind.
- `findVendorsNamed` (domain query and web action) answers the same for the Add a vendor form; the form does not call it yet.

**Tests.** New `import-counts.test.ts`: 7, a real file of each kind through every step on Postgres, held to a list of every kind. With the old rule put back, exactly 4 fail: vendors, opening stock, items and installed base. `import-vendors.test.ts`: 1 more. `procurement.test.ts`: 3 more. `findVendorsNamed` joined the reader parity and Phase 3 isolation lists; `import-reconciliation.test.ts` and its web twin gained the new field.

**The security suite is not green in one run. This lane needs a fresh database on its slot (54332).**
- db: 3,554 of 3,554 passed, in both whole runs.
- domain, first whole run: 2 failed of 2,753. One was mine, `findVendorsNamed` in the wrong list of `reader-parity.test.ts`; fixed. The other is `visits.test.ts`, "takes one of two picks of different places made at once". Second whole run: that one alone failed, 2,752 passed.
- web: the whole runs stopped at domain, so it ran by itself later: 748 passed, 3 skipped, 2 failed (`sync.test.ts`, the pull never finished; `stock-audit-rehearsal.test.ts`, the time limit). Both files fail alone too, so web has had no clean run.
- By then the repeated runs had aged the database: 557 hubs, and a transit bin for each pair of them, 1,084,184 bins. The third domain run failed 8, on time limits, a list past its 100 rows, and `visits` again. `tests/commands` on `main`'s `05b5fee86`, on the same database, failed 6 of the same sort; on this branch just after, 20, each in a file this slice does not touch.
- Every import and vendor suite passed in every run since the first commit.

**Checks**
- `pnpm typecheck`: 12 of 12 tasks. ESLint on `packages/contracts`, `packages/domain` and `apps/web`: clean. `pnpm format:check`: clean.
- Unit tests: contracts 377 passed; domain 4,252 passed; web 1,747 passed and 1 skipped (skipped before this slice).
- `pnpm build`: passed. `js-budget`: 137 pages, all within budget. `pnpm db:docs`: run.
- `check-doc-links.py`: one finding, this run file as an orphan; no other document links to it yet.
- Not run: journeys and `copy-lint`, since no screen and no copy changed.

**EXPLAIN (ANALYZE)**, as `app_user` under the policies, with 2,000 more vendors and a job of 50,000 rows made for it and removed after:
- `activeVendorsNamed`, 1,000 names: hash join on one read of `vendors`, 5.9 ms; one name, 3.6 ms. The table is read whole, so there is no stored key and no migration; a file of 50,000 names would read it 50 times.
- `getImportReconciliation`, 50,000 rows: 71.5 ms (56 ms was recorded in Phase 1, on another machine).
- `listImportRows` with `suggested`: `import_rows_job_state_idx`, 3.0 ms for the first page and 0.5 ms for the last. A file with few matches reads its ready rows to the end.

**Assumptions**
- The vendor list is the group's, with no company on it, so "one of the company" is read as the group's list and no other company's vendor exists to name.
- A vendor that an earlier undo archived and this file brings back counts as new, as its own undo treats it.
- An archived vendor's name is not suggested, as an archived customer's is not.
- A row with a GSTIN whose name is on the list without one is not suggested, since the brief keeps rows with a GSTIN as today.

**For the lead**
1. The check step gives no choice row by row, for customers or for vendors: the person adds every ready row or goes back to the file. I kept that rule. A choice per row would be a new command and a new part of the screen.
2. Outside point 2 as worded, and not changed: after an undo, every row that was added counts as "Added, then taken back", also a changed item or a corrected PIN office, whose change stays, and a record kept because it is in use. The first two can be told from the stored rows; the kept ones cannot, as the undo records no such thing per row.
3. The `visits` test, "takes one of two picks of different places made at once", failed in all three whole domain runs of this branch. Whether this slice causes it is open: the runs so far were on an aged database and settle nothing. The whole suite on a fresh database is still to run.

**Left for the next lane:** point 3's sentences in the check step and the form's warning, points 1, 4, 5 and 6, the journeys and baselines.

## Review
