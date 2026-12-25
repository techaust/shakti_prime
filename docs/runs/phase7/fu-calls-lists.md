# A call saved on the right lead, and lists that say what happened

| | |
|---|---|
| Branch | `fix/fu-calls-lists` on GitHub. Taken in by merge commits (lane 695): `fix/fu-money-confirm` at `16adcd644` (merge `ffe612220`), then `fix/fu-calling-lead` at `031bb6856` (merge `2f615ca85`); lane 724: `main` at `1d9eade01`, `809114a64` and `e5d2ea37d` |
| Tier | B: the call log, the import worker and its undo |
| Usage | drafted by seat 4 (lane 609), confirmed by the lead; both Opus 5.6 at high, 23-12-2026; built by seat 15 (lanes 695 and 724), Opus 5.6 at high |
| State | the review's findings 1 to 7 fixed (seat 6, lane 799); 8 is `vs-leads`' |
| Next step | the whole `pnpm test:security` and the journeys on GitHub; then the prep, from `main` at `4ca005c5c`, with the pictures in the Linux image |

## Brief
**Paths:** `components/`, `screens/` and `workers/` are under `apps/web/src/`; `commands/`, `queries/`, `imports/`, `ai/` are under `packages/domain/src/`; `schema/` is `packages/db/src/schema/`.

**Points 1 and 2 are built by `fix/fu-calling-lead`, not here.**

**Calling** (lines of `fix/fu-sales-assistants` at `24857d1c8`). `proposal-questions.txt` gives points 1 and 2 to `vs-leads`. That brief does not hold them, and an outcome saved on the wrong customer cannot be taken back, so they are here (the lead confirms it).
1. **Calling saves nothing on the lead being left.** `components/calling/calling-screen.tsx` has the fault mended on Converting: `open()` (`:228`) takes any answer that comes, and the keys (`:320`), Dial (`:252`) and the outcomes (`:303`) stay live for the old lead while the next one loads. A key pressed in that time saves the outcome on the customer just left.
   - Use Converting's `useCallLogging(lead, leaving, onSaved)` (`components/converting/use-call-logging.ts`) instead of a second copy. Only the last lead asked for opens; a load that fails gives the keys back.
   - The call bar is built afresh after each save (`key={saves}`, `:428`), which drops the calls of other leads. Pass it `saved` and `leaving`, as Converting does.
2. **The assistant's A and R wait too.** `screens/copilot/copilot-panel.tsx:249` approves or rejects the first suggestion of the open lead while another loads, on Calling and on Converting. While a lead is on its way neither key does anything and the buttons are off.

**Imports** (lines of `fix/fu-imports-truth` at `521cb3156`)

3. **An items file can be sent again after its undo.** The undo takes the new items out of sale, and the next check refuses each code: "This item is no longer sold … Use a new item code" (`imports/items.ts:234`). Do as vendors do (`archivedByRollback`, `imports/vendors.ts`): an item that an import's undo took out of sale is brought back; one a person took out is still refused. No command brings an item back today, so a new one is needed, for the import's use only (the lead confirms it).
4. **A record kept because it is in use is not counted as taken back.** After an undo every added row reads "Added, then taken back" (bucket `undone`, `queries/imports/import-queries.ts:89` to `:135`), also a lead with a quote or an item in a kit, which stayed. The undo marks each row it kept, for every kind of list; the count and the row say "Kept, because it is in use". It needs a column, so a migration.
5. **A name in Hindi script is compared too.** `matchKey()` (`imports/leads.ts:177`) and the stored `name_key` and `village_key` (`schema/contacts.ts:32`, `schema/accounts.ts:152`) keep only a to z and 0 to 9, so a Devanagari name leaves nothing and gives no warning of a twin. Keep the letters, vowel signs and digits of any script, the same in the code and in the database, in one Unicode form. A test compares both sides on one list of names. The columns are generated, so the migration writes the tables again: give the time at volume. fu-imports-truth's vendors use `matchKey()` as well.
6. **The warning of a twin is as fresh as the adding.** Two people check a file with the same new name; the first adds, and the second adds the twin with no word. When adding starts, look the names up again; if new ones are found, go back to the check with them shown (the lead confirms it).
7. **An index on `serials.vendor_id`** (`schema/stock.ts:145` has none): the undo of a vendors file asks it for each vendor. Only if its plan at volume needs it.

**Small ones of the office**

8. **An answered chat leaves the list past the fiftieth.** The list is read again at most 50 deep (`screens/messaging/waiting.ts:14`), and `refreshed()` (`:41`) keeps every older row on screen, so an answered chat further down stays until the page is loaded again. Take the open chat's row off when its thread is answered here, and read the rest in pages.
9. **The item picker says one thing.** `components/catalogue/item-picker.tsx:82` and `:85` show an error and "none found" from the search before it together. An error hides the old result. `vs-sales` leaves this file as it is.
10. **A build packs no `.env`.** 206 of 214 trace files of a build list the repository's `.env`, because `packages/db/src/env.ts` names its path. Leave it out through `outputFileTracingExcludes` in `apps/web/next.config.ts`, with a check that reads the trace files of a build made with one present. A hosted build has none today, so nothing is packed now.

**Early check:** points 3 to 7 with their migrations and tests. Then `report: fu-calls-lists early check`, and stop.

### Tests, each seen to fail on the old code first
- Calling: two loads answered in the wrong order, a key pressed during a slow load, an outcome waiting for its detail, a load that fails, a call on lead A kept while B's log is saved. The same for A and R on both screens.
- Imports: an items file undone and sent again, whole and with one item a person took out of sale; the counts of every kind with records in use; names in both scripts, with accents and joined letters; two people adding the same new name.
- 60 waiting chats with the fifty-fifth answered; an item search that fails after one that found nothing.
- Journeys `calling`, `converting`, `copilot`, `imports`, `messages`. The time of the migration and `EXPLAIN (ANALYZE)` of the look-ups by name at volume.

### Files owned
`components/calling/calling-screen.tsx`, `components/converting/use-call-logging.ts` (it may move), `converting-screen.tsx` and `lead-workspace.tsx` for the keys only, `screens/copilot/copilot-panel.tsx`; `packages/domain/src/imports/`, `commands/imports/`, `queries/imports/`, `commands/catalogue/items.ts`; the imports' contracts and screens for points 3 to 6; `schema/contacts.ts`, `accounts.ts`, `stock.ts` and `import-*` for these columns; `screens/messaging/waiting.ts`, `messages-screen.tsx`; `item-picker.tsx`; `next.config.ts` for point 10; their tests, help pages and document lines.

### Do not touch
`call-bar.tsx` beyond its two props; which company a list is read for (fu-customers-across); hours, consent and do-not-disturb (fu-messaging-controls); the look of Calling, Messages and Imports (`vs-leads`, `vs-stock`); price and vendor rates; joining customers (fu-joined-customers); a prompt or an agent's settings.

### Review checklist
- No key, press or late answer writes on a lead that is not the one shown.
- An import never brings back what a person took out of sale.
- The three numbers after an undo (taken back, kept, changed) add up to the rows added, for every kind.
- The key in the code and in the database is the same for every name tried, and names in Roman letters compare as before.
- Point 10 leaves the fonts, the guides and Chromium in the build.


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

### 23-12-2026, seat 15 (lane 695), cloud: points 3 to 7, below the screens

**One line of the review checklist is not met for vendors:** "An import never brings back what a person took out of sale" holds for items, not for vendors. The fault was there before this slice; see "Found, not built", first.

**Built**
- **3. An items file after its undo.** The undo keeps on each row when it took the item out of sale (`import_rows.undo_json`, `archivedAt`). A later file brings back an item whose own archive time is that one, through the new command `catalogue.item.restore` (`commands/catalogue/items.ts`, `imports/item-restore.ts`), then gives it what the row says. The command refuses anyone outside an import row, a request for one company, an agent, and an item no undo took out. An item a person took out, before or after an undo, is still refused.
- **4. Kept rows.** New column `import_rows.kept_in_use`, set by the undo for leads, customers, vendors updated, items and the installed base. `app.installed_base_remove()` now answers the serials it kept. New count `kept` in the reconciliation and `kept` on each row; the job page and its CSV show "Kept, because it is in use".
- **5. Names in any script.** `matchKey()` and the new `app.match_key()` keep letters, marks and digits of every script in one Unicode form; `contacts.name_key` and `customer_sites.village_key` use it (indexes kept), and so does the vendors' look-up.
- **6. A fresh look when adding starts.** `imports.job.commit` looks the ready rows' names and numbers up again (`matchedSince()`). When there is a match nobody was shown, it runs the whole check again (`checkJobRows()`, shared with the preview) and answers the job still `previewed`, with the match on its row. Pressing Add again adds the rows. A customers row whose number a customer has by then is added to that customer.
- **7. `serials_vendor_idx`**, partial: its plan needs it (below).
- Migrations: `0439_fu_calls_lists_imports` and `0440_fu_calls_lists_imports_rls` (journal places 437 and 438, since the journal test refuses a gap).

**Tests, and what they said on the old code**

| File | Cases | On the old code |
|---|---|---|
| `tests/commands/import-names.test.ts` (new) | 46 | 31 failed: the keys were empty, `app.match_key` was missing, no twin was suggested, the second Add answered `committed` |
| `tests/commands/item-import.test.ts` | 5 new of 11 | 3 failed (`item_archived`). The 2 of the new command were written with it; with its guards taken out for one run, both failed |
| `tests/commands/import-counts.test.ts` | extended | 12 failed: no `kept` count, and no mark on kept rows |
| `tests/commands/import-vendors.test.ts` | 1 new | failed with the index dropped (`serials`) |
| `imports/leads.test.ts`, `imports/items.test.ts` | 1 extended, 1 new | written after the code; with the old rule put back for one run, both failed |
| `enum-sync.test.ts` | 1 value list added | failed in the full run without it |

The denied half of the new command's first test (a caller without `catalogue.write`) rests on the command runner's own guard, which was not taken out.

Expectations changed in existing tests, none loosened: `installed-base-remove.test.ts` reads the ids kept instead of a count; the reconciliation fixtures and the CSV have the new line; the refusal lists have the new command.

**Checks**

| Check | Result |
|---|---|
| `pnpm typecheck` | 12 of 12 |
| Unit tests | contracts and db 382 and 209 passed, domain 4,300 passed, web 2,128 passed and 1 skipped |
| `pnpm test:security` on an empty database: db | 3,600 passed, 1 failed of 3,601 (111 files), and the run stopped there |
| The same: domain, then web, started by hand on the same database | domain 2,926 passed (185 files); web 815 passed and 3 skipped (73 files) |
| ESLint on db, contracts, domain, and web's `screens` and `components/imports` | exit 0 |
| `pnpm format:check`, `pnpm copy-lint`, `pnpm db:generate` | clean, clean, no changes |
| `pnpm build`, `js-budget` | passed; all 137 pages within budget |
| `check-doc-links.py` | one orphan, this run file |
| Journeys, screenshots | **not run**: the screens' lane |

The one failure was this slice's: `enum-sync.test.ts` lists every check that names a value, and `import_rows_kept_in_use_check` was missing from it. I added that line, changed nothing else, and ran the file alone: 4 passed. The rest of the db suite was not run again. The 3 skipped web cases need the real text reader and were skipped before this slice.

**Evidence at volume** (this VM; made-up rows, taken out again)
- Migration, 200,000 contacts and 200,000 sites: 3.3 s and 2.7 s, each under a lock on its table.
- Name and village, 1,000 pairs among 200,000 customers, as an Executive under the policies: 73 ms, index scan on `contacts_name_key_idx`.
- Vendors by name, 500 names among 2,000: 21 ms, one read of the list.
- Pressing Add: 1.4 s for 10,000 leads, 1.2 s for 10,000 customers, 0.1 s for 500 vendors. By that rate about 7 s for 50,000 rows, not measured, and a check on top when a match sends the list back.
- Point 7, 200,000 serials: removing 50 vendors spent 870 ms on the `serials` foreign key (17 ms each, a whole read), and 0.7 ms with the index (1 MB).
- Which of 1,000 items an undo took out, among 200,000 import rows: 4 ms by `import_rows_created_idx`. This one ran as the owner, without the policies.

**For the screens' lane**
- After Add answers `previewed`, say why the list came back. Today the page only refreshes and shows the match on its row.
- The row's own label still says it was undone; use `kept` to say "Kept, because it is in use".
- Points 8 to 10, and the journeys.

**For the lead to confirm**
1. The new command `catalogue.item.restore`, for an import's rows only.
2. Point 6 sends the list back once per new match, and compares by the person pressing Add, who may see customers the first checker could not.
3. A new vendor the undo archived, because something names it, counts as taken back: it is out of use. A vendor's update left alone counts as kept.

**Found, not built**
1. **An import can bring back a vendor a person archived.** `vendorsByGstin()` (`imports/vendors.ts`) takes any archived vendor that an undone row names for one the undo archived. So a vendor a person archived before the undo, or after a later import brought it back, comes back with the next file. Read from the code, not shown by a test. The vendor has no archive time to compare, as an item has. What it takes:
   - a column `vendors.archived_by_import` (the job's id, null otherwise), in a migration;
   - one more value in the last `update` of `app.import_vendors_undo()`, which already touches only vendors still in use: `archived_by_import = p_job`;
   - `vendorsByGstin()` reads `not v.is_active and v.archived_by_import is not null` in place of its look at the rows;
   - bringing the vendor back clears the column, so a person's archive afterwards leaves it null;
   - two tests: archived by a person before the undo, and archived by a person after a file brought it back; both refused with `vendor_archived`.
2. Two people who press Add at the same moment can still both add a twin.
3. A corrected items file that gives an undone item's barcode to a new code is refused `barcode_taken`, by the existing rule.

**Also to know**
- Items undone before this change carry no time, so they stay refused. Nothing is hosted, so only local data has any.
- `fix/fu-calling-lead` had not reported its preparation when fetched after the suite (tip `426d025a9`, a merge of `main`), so it was not taken in again.

**Skill used:** `add-command`.

### 23-12-2026, seat 15 (lane 724), cloud: the vendor fault, the screens and points 8 to 10

**The review checklist line that was not met is met now:** an import no longer brings back a vendor a person archived.

**Points 1 and 2 were already built by `fix/fu-calling-lead`, on this branch; nothing was built twice**
- 1: `components/calling/use-open-lead.ts` (the last lead asked for opens), `use-call-logging.ts` (Show number and an outcome do nothing while leaving), `calling-screen.tsx:198`, `:221`, `:343`, `:367`, `converting-screen.tsx:74`, `:96`, `:133`, `call-bar.tsx:251`, `:309` (`saved`, `leaving`).
- 2: `screens/copilot/copilot-panel.tsx:228` (`off` while leaving), `:241`.
- Tests: `components/calling/workspaces.test.tsx`, each case on both screens; `copilot-panel.test.tsx`; the journeys `calling.spec.ts:183`, `converting.spec.ts:299`, `:403`, `:478`, `copilot.spec.ts:68`, `:165`.

**Built**
- **A vendor a person archived stays archived.** New column `vendors.archived_by_import`, set by the undo and cleared when a file brings the vendor back. A file brings back only a vendor that has it. `app.import_vendors_undo()` now asks `app.request_is_person()`, so the assistant's exception in `phase4-sweep.test.ts` is gone.
- **Why the list came back after Add.** A box above the counts says that a vendor, or a customer, who may be in the file came onto the list after the check and that nothing was added. It outlasts the page's refresh (`components/imports/job-screen.tsx`), and goes when adding starts or the columns are matched again. A reload of the page drops it; the count of rows that may already be on the list stays.
- **"Kept, because it is in use"** on the row itself (`shownRowState()`), and the job page says that a vendor the undo archived is counted as taken back and an update left alone as kept.
- **8. An answered chat leaves the list with the answer,** however far down, and stays open; J and K go on from where it stood. The list is read again in pages of at most 50 until the rows on screen are covered (`readAgain()` in `screens/messaging/waiting.ts`), so a chat a colleague answered goes from past the fiftieth too. A read already on its way when the answer went does not put the chat back.
- **9. The item picker** shows the error alone when a search fails.
- **10. A build packs no `.env`.** `outputFileTracingExcludes` in `next.config.ts` clears the routes: 209 of 217 traces listed the file, 1 after it. The last is the server's start (`instrumentation`), which that setting does not reach, so `packages/db/src/env.ts` also marks its path as not for the build: 0 after both. The check is in `e2e/ocr-trace.spec.ts`, which also asks for the fonts, the guides and Chromium.
- Help page `imports.md` and the documents' lines on imports, Messages and the build.
- Migrations after the last merge of `main`: `0447_fu_calls_lists_imports`, `0448_fu_calls_lists_imports_rls`, `0449_fu_calls_lists_vendor_archive`.

**Tests, and what they said on the old code**

| File | Cases | On the old code |
|---|---|---|
| `tests/commands/import-vendors.test.ts` | 2 new | both failed: the vendor came back |
| `phase4-sweep.test.ts` | the exception removed | 1 failed: the assistant was answered |
| `messages-screen.test.tsx` (new) | 3 | all failed, the third (the late read) on this slice's first version |
| `waiting.test.ts` | 1 rewritten for `readAgain()`, which takes the place of `refreshInput()` | written with the code |
| `item-picker.test.tsx` (new) | 2 | both failed |
| `job-sent-back.test.tsx` (new) | 3 | 2 failed; the third says when the box is not shown |
| `job-screen.test.tsx`, `import-wizard.test.ts` | 1 new each | both failed |
| `ocr-trace.spec.ts` | 1 new | failed on a build of the old settings made beside a `.env`: 209 traces |
| `imports.spec.ts` | 1 new journey | not run on the old code: it follows the two messages above |
| `messages.spec.ts` | the wait for the answered chat cut from 30 to 5 seconds, less than the 15 between two reads | not run on the old code |

**The first full security run on the merged tree** (empty database, `main` at `809114a64`): db 3,799 passed (117 files); domain 3,050 passed, 1 failed of 3,051 (190 files), and the run stopped there. Web, started by hand after it on the same database: 822 passed, 3 skipped (74 files).

The failure was this slice's, on a list that came with `main`: `shared-writes.test.ts` wants every command that writes a record several companies use filed under its rule, and `catalogue.item.restore` was not. It is filed under the catalogue's group rule, which it already followed. The same suite then asked that a call for every company go on to look for the record. The command refused a call outside an import before looking, so that check now comes after the look and before the change. A test shows the refusal on an item an undo did take out; with the guard taken out it failed.

**Whole-repository lint:** ESLint prints nothing when it finds nothing, so the log of a clean `pnpm lint` is one line and holds no success line to quote. I ran `tools/lint/run.mjs` again with ESLint's JSON output: all seven parts ended with a complete list, 3,859 files, 0 errors, 0 warnings, and an empty error log (no "heap out of memory"). That was before the change above; the folders of the change were linted again, clean.

**The full security run, green and unbroken** (empty database, tree `19c1946ef`, `main` at `809114a64`, 19:53 to 20:22 UTC): db 3,799 passed (117 files), domain 3,052 (190), web 822 and 3 skipped (74), 4 of 4 tasks.

**`main` moved during it, to `e5d2ea37d` (#472, `feat/vs-shared`, which holds `fu-calling-lead`), and is taken in**
- Of `fu-calling-lead` it changed no product code this branch held: only `calling.spec.ts`, `converting.spec.ts`, `copilot.spec.ts` and `e2e/support/held-sends.ts`, and one line each in `workspaces.test.tsx` and `copilot-panel.test.tsx`. Those files now equal `main`'s.
- The rest is new here: a migration with one new definer (`0446_fu_knowledge_group_upload`, `app.knowledge_group_upload`), commands and queries of dispatch, counts, purchase orders, the inbox, the vault and the boards, and shared parts of the UI kit.
- It redefines nothing this slice redefines. This slice's migrations moved to `0447` to `0449`. By the lane's rule the new migration and definer ask for the full suite again.

**Checks on this last merged tree:** typecheck 12 of 12; whole-repository lint by the JSON output 3,934 files, 0 errors, 0 warnings, all seven parts complete, empty error log; `format:check`, `copy-lint`; `db:generate` no changes; build, with 0 trace files naming a `.env`; `js-budget`, 137 pages within budget; unit tests db 240, contracts 382, domain 4,400, ui 253, web 2,766 and 1 skipped, the other packages green. `check-doc-links.py` names one orphan, `vs-kit.md`, which came with `main`.

**Journeys** (empty database, seeded; the build of the merged tree; `--trace off`, pictures not compared): 109 passed, none failed, none skipped, none run twice. 19 of them sign people in; the rest, for each project:

| File | desktop-light | desktop-dark | phone |
|---|---|---|---|
| `calling` | 6 | 6 | 6 |
| `converting` | 7 | 7 | 7 |
| `copilot` | 4 | 4 | 4 |
| `imports` | 7 | 7 | 7 |
| `messages` | 6 | 6 | 6 |

Then, on the same database, `ocr-trace`, `uat`, `catalogue`, `help` and `procurement`, which show or read what this slice changed: 110 passed, 8 skipped by the specs' own conditions.

**Pictures: "none to remake" is an expectation for the prep to check, not a result.**
- Why I expect it: by the steps of the journeys, no existing picture shows a kept row, the new box or the changed words, and the new count line stands below the edge of `imports-row-counts`.
- The comparison I made ran outside the Linux image, on this VM, which draws text differently. It covered `imports`, `messages`, `catalogue` and `uat`.
- 11 pictures differed there in all three projects, their sizes unchanged, by 1 to 2 % of their pixels, `catalogue` and `tax-rates` among them, which this slice does not touch. I opened one of the 11 only (`imports-row-counts`, phone): letter edges.
- `imports-job` was not compared: its journey stops at the picture before it.

That comparison ran without seeding again, and four other cases failed in it. All passed before it on the fresh seed, and each fails on what the first pass left: the chat it waits for was answered then (`messages`, three projects), and the dealer's order was counted twice, ₹26,880 for ₹13,440 (`uat`, phone). Neither is this slice's.

**The two new screens were looked at,** in desktop-light and on a phone: the box after Add, and a kept row beside one taken back.

**Not run:** the pictures in the Linux image; the rest of the journeys; the whole repository's secret scan.

**Assumptions**
1. The box after Add is kept by the page, not stored: a reload drops it, and the count of rows that may already be on the list still says it.
2. The box names one vendor or one customer, however many came.
3. A chat opened after it was answered elsewhere leaves the list too, since the read of the chat says no reply is waited for.
4. A build leaves out every file named `.env*` in the repository's root and in `apps/web`, not `.env` alone.

**Follow-ups**
1. Two people who press Add at the same moment can still both add a twin.
2. A corrected items file that gives an undone item's barcode to a new code is refused `barcode_taken`, by the existing rule.

**The last full security run, green and unbroken** (empty database, tree `eebb2f48d`, `main` at `e5d2ea37d`, 21:14 to 21:42 UTC): db 3,847 passed (117 files), domain 3,140 (195), web 831 and 3 skipped (75), 4 of 4 tasks. Only this report changed after it.

**For the prep:** this branch holds `main` at `e5d2ea37d`.

### 24-12-2026, the lead: a text the secret scan takes for a key

A made-up village name in a field called key in `import-names.test.ts:68` (7568db1a7) fails the secret scan on every branch, because it follows the word `key`. The lead asks the owner for the exception for that one commit. **Change the line on this branch now, in your next commit,** so that it is not added again anywhere: name the field `same` (or anything but key, token, secret, password, auth, credential, api), and never write a new line with such a word before a long text of letters and digits. Do not rebase or rewrite the commit.

### 24-12-2026, seat 6 (lane 799), cloud: the review's findings 1 to 7

Another builder than the one who built the slice. Finding 8 is `vs-leads`' and is not touched.

| # | Now | Where |
|---|---|---|
| 1 | The undo leaves a vendor a person archived as it is: neither deleted nor marked with the import. The file sent again refuses it by its GSTIN; with no GSTIN its name is shown on the row (6). | `app.import_vendors_undo()`, `imports/vendors.ts` |
| 2 | Each batch looks its own rows up again, under one lock, before it writes. A row that may be somebody who came since is held back (`import_rows.held_back`) and the rest go in. When only held rows are left they are checked again and the job goes back to its check, with the matches shown as those found at the start are. | `commit-job.ts`, `preview-job.ts`, `shared.ts` |
| 3, 4 | The leads' question, answer and page say "except any in use since". The items' question no longer says it cannot be reversed: adding the same file again puts the items back on sale. The customers', items' and serials' short answers had the same gap and say their exception too. | `en.json` |
| 5 | A person's archive of an undone item or vendor takes the undo's mark off, so it stays out. Its sheet says so and has a button for it: "Keep out of sale", "Keep archived". | `catalogue/items.ts`, `procurement/vendors.ts`, the two sheets |
| 6 | An archived vendor of the same name is shown on the row as a warning, and the row stays ready. The Add a vendor form still names vendors in use only. | `vendor-read.ts`, `row-sentences.ts` |
| 7 | The digits of every script are 0 to 9, in `matchKey()` and in `app.match_key()`. | `imports/leads.ts`, the migration |

**The page of a job that came back part way** says how many rows were added and that the rest may be people or vendors who came meanwhile. It opens on those rows, offers to add them or to undo the import, and no longer offers to change the columns.

**The lock**
- **Key:** `pg_advisory_xact_lock(hashtextextended('import-adding:…', 0))`. For leads and customers files it is `customers:<company>`, one for each company the job's rows name, taken by ascending company id. For vendors it is `vendors`.
- **Wider than the answer says, in two places.** Leads and customers files share a lock, since both make customers: a lead and a customer of one name are twins too. Vendors have one lock for the group, since the vendor list is the group's: two companies' files could otherwise add the same firm. Both have their 25 rounds.
- **Order in a batch:** the job's own row, then this lock, then the records.
- **No deadlock:** the lock is only ever asked for by a batch that holds nothing but its own job's row. The other holders never ask for it: the check and the undo take the job's row and then records; the start of adding takes the job's row and then the lock on the file's content; the lead form takes the lock on its phone number, which a batch never takes; the item and vendor commands lock their own row. So nobody a holder waits for is waiting for it. This is by reading the code; the 25 rounds met no deadlock.
- **How long:** until the batch commits. The whole batch of 500 rows took 0.8 to 1.1 s for leads, 0.5 to 0.8 s for customers and 1.0 to 1.1 s for vendors (six batches each, on a database with few records). A batch is cut off at 20 s. One that waits over 10 s gets 55P03 and is tried again by the worker, as for any lock.
- **Only imports take it.** A person who adds a lead or a vendor by hand in the moment a batch runs can still make a twin.

**Tests, each seen to fail on the old code first**
- `import-names`, `import-vendors`, `item-import` on real Postgres: 18 of 86 failed on the old code, only the new cases: the digits (7), the 25 rounds (5 kinds), a file added while another goes in (2), the vendors (3), the item (1). All 86 passed on the new code.
- **The reviewer's 25 rounds** are `describe('two people who press Add at the same moment')`: leads, customers and vendors by name, leads and customers by phone, each red on the old code; now one record in 25 of 25. Two more kinds came with the wider lock and were written after it, so they were not seen to fail: a lead beside a customer, and vendors from two companies.
- The words: the new sentences are not in the old catalogue. The tests of the two sheets, the page that came back part way and the worker's run id were written with the code, and were not run against the old one.
- **Expectations changed, none loosened:** the P45 vendor test now expects the archived namesake; `procurement.test.ts` names the two new fields (`archived`, `takenOffByUndo`; neither is a rate); the worker's test takes the time instead of a count.

**Decisions the review did not settle**
- The undo's mark on an item moved from `import_rows.undo_json` to `items.archived_by_import`, as vendors have it, and `imports/item-restore.ts` is gone. The person who may take an item out of sale (`catalogue.write`) may not read the import's rows.
- New moves of a job: `committing` to `previewed`, and `previewed` to `rolled_back` once some rows are in. Such a job cannot be mapped again, and the same file cannot be started beside it.
- The queue's id of a run is the job and its last change, not its count of rows: a run that added nothing has the same count, and the queue would drop the next.

**Found on the way and mended:** turning the digits in a function of its own made `app.match_key()` eight times slower (192 µs a name; 38 s for 200,000). They are turned inside it now (23 µs), and one stored key of 200,000 names is written again in 5 s with its index.

**Merges:** `main` at `4ca005c5c`, which holds #474 and #475, by a merge commit; `fix/fu-orders-without-prices` had merged by then. The migrations are `0455` to `0458`, with later journal times; `pnpm db:generate` finds no change. Compared by data on the migrated database: nothing in `main`'s 0447 to 0454 redefines a function, check or stored column this slice does, and every foreign key onto `vendors` and `serials` is asked for in the two undo functions.

**For the lead to know**
- The slice's own migrations changed after they had run here. I took them back by hand on this worktree's local database (a script in the scratchpad), and the migrator applied them again. No other database was touched.
- The merge of the lead's first note (`Merge remote-tracking branch…`) has no attribution lines; it was pushed before I saw that.
- `app.person_name_key()`, new in `main` for erasing a person, keeps a digit in the script it was typed in. It decides who is erased, so it was left alone.
- The secret scan's line is changed as asked: the field is `same`. The older commit still holds the text. **The scan needs two exceptions, not one** (seat 6 ran it over `origin/main..` this branch, 24-12-2026): `7568db1a75963330073c83a4fe870fa3a9c135d2:packages/domain/tests/commands/import-names.test.ts:generic-api-key:68`, and `5bada1717f044f55f1d3273177fc5e6b0fa94226:docs/runs/phase7/fu-calls-lists.md:generic-api-key:239`, the note above as first written, which quoted the line. It finds nothing else in the branch's 35 commits.

**Checks**

| Check, on the merged tree | Result |
|---|---|
| `pnpm typecheck` | 12 of 12; `web` again after the last change |
| `pnpm lint`, whole; `format:check`; `copy-lint` | clean |
| Unit tests | domain 4,426, contracts 382, db 240 passed; web 2,808 passed, 1 skipped |
| Domain on real Postgres: the catalogue, import, item-import and procurement files | 232 passed and 2 failed of 234: the two exact-shape checks named above, passed once corrected. `import-names` ran again after the change to `app.match_key()` and passed; the other files did not, since both forms gave one answer for 20,000 names |
| Db on real Postgres: catalogue-scope, enum-sync, grants, imports, import-purge, installed-base-remove, phase4-sweep, phase3-isolation, vendors | 919 passed |
| Web on real Postgres: `tests/imports.test.ts` | 38 passed |
| `pnpm build`, `js-budget` | passed; all 137 pages within budget |
| Journeys imports, catalogue, procurement, desktop-light and phone | 69 passed with the pictures not compared (`--ignore-snapshots`) |

**Not run, for the lead**
- **The whole `pnpm test:security`** (28 minutes). It is due: a definer, two tables and several commands changed.
- **The whole journeys**, the other projects, and calling, converting, copilot and messages, whose code this round does not change.
- **The pictures.** The journeys first ran with them: 45 passed and 24 stopped at a picture, since this is not the Linux image and the database held the suites' rows and was not a fresh one. I looked at one, the page to match columns, which was taller only by the suites' saved layout. The words of the undo question changed; no new picture was made.
- **No journey** opens the page of a job that came back part way, an archived vendor's row, or the two new buttons: tests on jsdom and the domain tests cover them, not a browser.
- The new migration on full tables: only one stored key of 200,000 names, in a table of its own.

## Review

**Verdict: finding 1 blocks the merge.** The rest are follow-ups. Reviewed 23-12-2026, code `eebb2f48d` (only this file changed after it), lane 784.

**Findings**

| # | Rank | Where | What is wrong | Evidence | Fix |
|---|---|---|---|---|---|
| 1 | High, confirmed | `packages/db/migrations/0449_fu_calls_lists_vendor_archive.sql:40` to `:50`, `app.import_vendors_undo()` | A vendor a person archived comes back by a file. The undo deletes every vendor of the file that nothing refers to, without asking whether a person archived it. The archived vendor is gone, and the same file sent again adds it as a new vendor in use. The report says this line of the checklist "is met now"; both new tests give the vendor an item first, so they never reach the delete. | A file of three vendors; a person archived the first; the undo; the vendor was no longer in the table; the same file sent again: its row read ready, with no word, and the vendor was in use. | Leave a vendor that is not in use out of `v_free`, so it stays archived with no job named; a test with a vendor nothing refers to; the function's line in `docs/05-database.md:296`. |
| 2 | Medium, confirmed | `packages/domain/src/commands/imports/commit-job.ts:194` | Point 6 looks only when adding starts. Two people who add at once both add the customer, with no word. "At once" is as long as the first file takes, not a moment: the builder's follow-up 1 says less than that. | 25 rounds each, on separate connections: same name and village, and same mobile number, for customers and for leads, and the same vendor name: two records in 25 of 25. A second person who pressed while 10,000 rows went in (11 s for customers, 15 s for leads) also added the twin. The same GSTIN and the same item code gave one record in 25 of 25. | Let one job of a company add at a time, or look again for each batch under a lock. Until then the Duplicates page is where the twins are found. |
| 3 | Low, confirmed | `apps/web/messages/en.json:5374`, `:5381`, `:5383`, leads | The question, the message after it and the page say the leads "were taken back", with no exception, while a lead in use stays. The page disagrees with its own table. | Three leads, one worked on, then undone: "The leads from this file were taken back" above "Added, then taken back 2" and "Kept, because it is in use 1". | "except any in use since", as the customers' words have it. |
| 4 | Low, confirmed | `apps/web/messages/en.json:5381`, items | "You can't reverse this", while the same file sent again puts the items back in sale. | Seen in the browser over three rounds. | Say that the same file sent again puts them back. |
| 5 | Low, confirmed | `packages/domain/src/commands/catalogue/items.ts`, `imports/item-restore.ts`; vendors alike | Between the undo and the next file a person cannot say that an item or vendor is to stay out: it is out already, so taking it out is refused ("not found" for the item, "already archived" for the vendor), and the file then brings it back. | Tried for one item and one vendor. | The lead's choice: let the person's archive of an undone record take the undo's mark off. |
| 6 | Low, confirmed | `packages/domain/src/queries/procurement/vendor-read.ts`, `activeVendorsNamed()` | A vendor with no GSTIN that a person archived is added again by a file with no warning, since only vendors in use are compared by name. The rule was there before this slice. | One vendor, checked: ready, with no match shown. | Show the archived namesake on the row. |
| 7 | Low, confirmed | `packages/domain/src/imports/leads.ts`, `matchKey()` | A digit in Hindi and the same digit in Roman are two names (सेक्टर ५ and सेक्टर 5), so that twin gets no warning. Names that differ only by a sign such as ½ or ② are one, as before; it is a warning only and joins nothing. | Compared one by one. | Turn the digits of every script into 0 to 9 in both keys. |
| 8 | Low, confirmed, older than this slice | Calling, the Co-pilot and Messages with no signal | The page says "Something went wrong on our side. Please try again in a minute.", twice on Calling and three times on Messages. It does not say there is no signal. | Pictures looked at. | For `vs-leads`. |

**Sound**
- **Items by data,** through the import worker, five items, three rounds of add and undo: one a person took out before the undo, and one taken out after a file brought it back, stayed out each time and were told as no longer sold. The item in a kit stayed in sale and was counted as kept. The rest came back and went out each round.
- **Vendors by data:** one in use elsewhere is archived by the undo, brought back by the file and archived again. One a person archived after the check was refused at the adding. One a file updated and a person then archived stayed archived and was counted as kept.
- **The new command** refused the eight roles tried, by hand and with the import's own flag passed from outside. No server action and no route calls it.
- **Names:** 181,390 random strings in some 23 scripts gave one key in the code and in the database; 200,000 plain Roman names kept the key they had. Accents, joined letters, joiners, dots and dashes make no second name.
- **10,000 rows:** customers checked in 2.9 s, added in 10.8 s, undone in 2.9 s; leads 2.6, 14.9 and 7.6 s; items 2.3, 80 and 1.6 s, and all 10,000 brought back by the second file; 5,000 vendors 6.0, 24 and 0.6 s, twice. The look when adding starts took 0.7 s at most. Every count added up to the rows.
- **Calling, Converting and the Co-pilot,** on a computer and a phone, with 4 s of delay and with no signal: no key and no button saved anything on either lead while one was on its way. Two unsaved calls were each named and each saved once. An answer lost on the way back gave one call, not two.
- **Messages with 60 chats:** the fifty-fifth left the list 2 s after its answer and the other 59 stayed; one answered in another window left at the next read; with no signal the typed reply stayed.
- **The page that says why the list came back** reads plainly: what came, that nothing was added, what to do. It names one customer however many came.
- **The build** was made with a `.env` in the repository: none of its 219 trace files lists one.
- **By reading:** column grants, the definers' checks, `search_path` and revokes, the new check constraints, the command's place in the registry, the sweep and the audit words. No new table.

**Run**
- Migrate, seed, build and the journeys' seed: passed.
- Journeys calling, converting, copilot, imports, messages and click-to-dial, desktop-dark: 35 passed; the 2 of `ocr-trace` skip there and passed in desktop-light.
- The review's own browser scripts: 8 passed on a computer, 7 on a phone and 1 skipped there (two calls placed from the screen). Some first tries stopped on mistakes in the scripts or their test data, not in the slice.
- `import-names`, `import-vendors`, `item-import`, `import-counts`: 80 passed. Unit tests: `packages/domain/src/imports` 115, `apps/web/src/screens` and `components` 1,065. Copy lint clean.
- The link check names one orphan, `docs/runs/phase7/vs-kit.md`, which came with `main`.

**Not run**
- The full security run, not repeated: the builder's green one is on this same code. Mending finding 1 changes a definer, so it is due again after that.
- The pictures in the Linux image; the journeys in the other projects; lint, typecheck and format for the whole repository. The time of the migration on full tables is the builder's figure. A file of 50,000 rows was not tried.
- The undo question was pictured while it was still fading in, so its words were read and its layout was not judged.

**For the prep:** `main` is at `e3b147768`, and its migrations now go to 0451, so this slice's three move after it. A trial merge conflicts only in `docs/05-database.md`, `docs/data/`, the migration snapshots and the journal. `main`'s 0451 redefines nothing this slice does.

### 24-12-2026, seat 17 (lane 855), cloud: the check of the fixes

**Verdict: it may merge.** Findings 1 to 7 are closed, and nothing new blocks. Read and run at `a46596e1b` (code `2693c8c57`), against `main` at `4ca005c5c`, which this branch holds in full. The whole security run is still due before the merge, as the builder says; I did not make it.

**The review's findings**

| # | Closed | Evidence |
|---|---|---|
| 1 | yes | With an unused and a used vendor, the person's archive and the undo in overlapping transactions: with the archive first, the vendor stayed, archived with no import named, and the same file was refused. With the line taken out of `app.import_vendors_undo()` for one run the builder's test failed; put back, it passed. |
| 2 | yes | Four pairs of files of 120 rows, 40 names in both, batches of 25 at once (leads, customers, a mix, vendors of two companies): no name twice; one file whole, the other 80 rows added and 40 back, each with its match. Eight pairs of 40 names, one file read from its end, so that both came back part way: 20 and 20 added each time, no name twice. With the lock taken out for one run, all seven kinds of the 25 rounds failed. |
| 3, 4 | yes | The leads', customers', serials' and items' sentences in `en.json` read. |
| 5 | yes | Vendor and item: "Keep archived" and "Keep out of sale" pressed while a file was bringing the record back, in both orders (vendor once each, item five times each): it stayed out every time, also after that file's own undo (item), and the next file refused it. |
| 6 | yes | A vendor with no GSTIN, archived by a person: the row names it and stays ready. Added and undone again, only the archived one was left. |
| 7 | yes | The test over every character the database knows passed, digits of all scripts included. |

**The lock and the other holders, by data**
- **Two batches open and two more waiting for them:** a lead and a vendor added by hand, another file checked and started, a vendors file and a leads file undone, and the pages of both jobs each took 5 to 79 ms. Nobody waits for the new lock but a batch.
- **Customers files that name two companies in either order,** four at once, 12 rounds: all 48 went in.
- **A wait over 10 s:** the batch gave up at 10.0 s with nothing written and the job still adding; tried again, it added one row and brought one back.
- **By reading:** a waiting batch holds its job's row and rows of that job only, and no other batch needs those. No other place takes this lock.
- **One deadlock is left, on the vendors themselves, not on the lock** (finding B).

**New findings, none blocking**

| # | Rank | Where | What is wrong | Evidence | Fix |
|---|---|---|---|---|---|
| A | Medium, confirmed, older than this slice | `commands/imports/commit-job.ts`, `rowRefusal()` | A vendor archived by a person between the check and the adding stops the whole list: the job is `failed`, the row says only that adding stopped at it, and the one way on is to undo. An item in the same place is set aside and the rest go in. The new "Keep archived" makes it a little more likely. The vendor itself stays archived. | A list of six, the fourth archived after the check: two added, three never tried. | In `rowRefusal()`, answer `{ field: 'gstin', code: 'vendor_archived' }` for that reason; a test. |
| B | Low, confirmed, older than this slice | `imports/vendor-restore.ts`, `commit-job.ts` | An undo and an adding that change the same vendors in opposite order lock each other out. | 13 of 13 rounds: the undo was turned away after 1 to 2.6 s with "Someone else changed this at the same moment", and the file went in. Made to be the one turned away (three times, a second session holding the rows), the batch took its rows again one by one and added them all. | Let the undo of a vendors file take the adding lock after its job's row, as a batch does. |
| C | Low, confirmed, new | `commands/imports/map-job.ts:48` | When every row of a vendors file was held back, the page still offers "Change the columns", but the cells of the columns not matched were already cleared at Add. | Matched again on another column: every row refused as empty. The same file can be uploaded again. | Refuse it once a batch has run (`batchCount > 0`), and offer it no more. |
| D | Low, by reading, new | `en.json`, `imports.check.finding.vendor`, `vendorArchived` | On a file that came back part way the row still says to take it out of the file and start the import again. Done without the undo first, that adds the vendors already in once more, each with its warning. | The sentence is one for both cases. | For such a job: leave the row, or undo this import first. |
| E | Low, by reading, new | `en.json`, `procurement.sheet.undoneNote` | It says a file "with its GSTIN" brings the vendor back, also for a vendor that has none, which no file brings back. | `readVendorSheet()` does not look at the GSTIN. | Leave the note out when there is no GSTIN. |
| F | Low, confirmed, new | `docs/05-database.md`, `contacts` | It names `app.roman_digits()`, which does not exist: the digits are turned inside `app.match_key()`. | Searched. | Take the name out. |

**Also seen, as meant**
- Two people whose files both came back part way, and who both press Add again, each add the other's names: both were shown them.
- Three files of one name: one goes in; of the two shown it, one is added on the second Add and the other is shown the newer one.
- When the undo comes first and nothing names the vendor, the vendor is gone, the person who then archives it is told it is not there, and a later file may add it.

**Run**
- `import-names`, `import-vendors`, `item-import`, `import-counts`, `procurement`: 129 passed. Db (`enum-sync`, `grants`, `imports`, `import-purge`, `installed-base-remove`, `phase4-sweep` and what else matches those names): 730. Web `tests/imports.test.ts`: 38. Unit tests: web's imports, catalogue, procurement and their screens 116, domain's `imports` and `command` 364.
- The check's own scripts on this slot's Postgres. The two rules broken for a run were put back and seen to pass or to match.

**Not run**
- **Journeys:** none, since this session cannot sign in. `imports.spec.ts` read: it covers the list sent back with nothing added and the kept row; no journey opens a job that came back part way, an archived namesake or the two new buttons. `catalogue`, `procurement`, `calling`, `converting`, `copilot` and `messages` not run either.
- The whole `pnpm test:security`; the pictures; build, lint, typecheck and format, which are the builder's figures.
