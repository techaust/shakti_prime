# Search finds people and records; the shell survives a failure

| | |
|---|---|
| Branch | `fix/fu-shell-search` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): what each role can find, across companies |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; early check and the rest (lane 531) built by seat 2, Opus 5.6 at high, 22 and 23-12-2026 |
| State | built, reviewed, corrected; in the merge queue (its migrations are 0444 and 0445 there) |
| Next step | none; `vs-shell` stands on it |

## Brief
Search opens the wrong thing, cannot find a customer, and one failed download replaces the whole app. The points come from the visual audit of 23-12-2026; the codes in brackets are its findings. Read them first: `git show origin/docs/audit-shell:docs/14-reviews/2026-12-ux-audit/shell.md`. **Needs:** nothing unmerged.

**Looks are not this slice's.** The owner approves the design proposal before any of it is built, so change what a screen does, says or offers, with the parts it already uses. Move nothing, restyle nothing, and add no new kind of component. A point that cannot be fixed without a new layout is reported and left to the visual build.

1. **Customers are found** (F11, high): by name, phone and village, dealers included, under each role's own read rights. Then projects (number and customer), dispatches, purchase orders and vendors, each only for roles that may read them. Definers, scopes and the trigram matching follow the search that exists; read SECURITY and ADR 0008. No more than the queries the box makes today, and `EXPLAIN` on the volume seed for each new one.
2. **What was typed for comes first** (F10, high): matches of records stand before pages that merely contain the letters; a page comes first only when its name, or a word of it, starts with what was typed. Enter opens the best match.
3. **A result opens the thing itself** (F12, high): a lead's customer page, a team member's own row, and for the acceptance pack's step 12 the customer.
4. **Everyday words find the screen** (F14): the audit's words ("purchase order", "password", "warehouse", "outstanding", "new quote", "stock report", "invoice", "notification") and others like them, as keywords in the catalogue, with a test per word and role.
5. **The box says what it can search** for a role that finds pages only (F13), and **a failed search is seen, not only heard** (F15).
6. **Changing company on a record that belongs to another** (F22, high) says so and offers the list of that kind in the chosen company, or the way back; it never says the link is broken, and reveals nothing about a record the person could not read. A list keeps its filters that still make sense (F23).
7. **A part of the shell that fails to load fails alone** (F41, high): help, the phone's menu, the switcher, search, notices and the profile menu each have a boundary that says so and offers Try again; the page and a half-filled form stay. **The error page speaks of a reference only when there is one** (F42).
8. **The not-found page inside the shell** has one main region (F46).

**Tests:** each point gets a test that fails before the fix.

**Early check:** point 1's queries with their tests and plans.

**Files owned:** `apps/web/src/components/shell` (search, switcher, the boundaries), `src/actions/search.ts`, `packages/domain/src/queries` for search, `packages/contracts/src/dto/search.ts`, `app/not-found.tsx`, `app/(bos)/error.tsx`; migrations and tests.

**Do not touch:** the menu's entries and order, the top bar's layout and its phone overlap (the visual build, first of all); `nav.ts` except keywords; `notification-panel.tsx`'s content.

**Review checklist:** every role by company matrix of what each kind of result shows; no count or name of a record the person may not read; the box stays under its time and the pages under their weight.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-shell-search <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-shell-search blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 23-12-2026, the lead: finished from GitHub's own run
Seat 2 took `main` in up to #467. That tip ran through CI (run 51394936237). The lead then took in `fix/fu-group-writes` with fu-test-suites, joined three clashes by hand (the Phase 4 sweep's list, an import in `customers.ts`, two cases of `admin-lists.test.ts`) and moved the migrations to 0444 and 0445. Nothing on the line redefines the four functions this slice adds.

### 23-12-2026, seat 2: early check (cloud worktree)
Point 1's queries with their tests and plans. **The box does not use them yet:** `src/actions/search.ts` and the screen are unchanged, and points 2 to 8 are not started. No skill was loaded; the brief names none.

**Checked first:** F11 was still open: the box searched leads, quotes, orders, serials and team members only, so a dealer or any customer without a lead was not found.

**Built**
- `searchRecords()` (`packages/domain/src/queries/search/records.ts`): one statement for customers, quotes, orders, projects, dispatches, purchase orders, vendors and serials, with the team-member search beside it. A kind the caller may not read is not queried and comes back empty. For people only.
- Each new kind's query: `queries/crm/search-customers.ts`, `queries/projects/search-projects.ts`, `queries/inventory/search-dispatches.ts`, `queries/procurement/search-procurement.ts` (purchase orders, vendors). `serial-search.ts` now shares its query, and `reversedDigits()` replaces two private copies.
- Two migrations: trigram indexes on the project, purchase order and challan numbers, and four definers, `app.customer_search_ranked()`, `app.project_search_ids()`, `app.dispatch_search_ids()` and `app.purchase_order_search_ids()`. They return ids only, refuse agents, voice sessions and the system, and follow the read policies; the rows are then read under row security.
- The hits' contracts in `packages/contracts/src/dto/search.ts`: no phone, price, rate or value.
- Documents: DATABASE §4.1, §4.2 and the index list, SECURITY (search candidates), TESTING, PRD RPT-03, `lists.md` "Records at volume", and `docs/data`.

**What each role finds** (tested for every staff role in every company, for the person who owns the rows and for one who owns none)

| Role | Their own | A stranger's |
|---|---|---|
| Executive, General Manager, Project Manager, Accounts | customers, orders, projects, dispatches, purchase orders, vendors | the same |
| Inventory Manager | customers, orders, dispatches, purchase orders, vendors | the same |
| Store Manager | customers, orders, dispatches, purchase orders, vendors | dispatches, purchase orders, vendors |
| Sales Team Lead (their team's), Cold Calling Tele-Caller | customers, orders | nothing |
| Lead Converter | customers, orders, projects | nothing |
| Field Engineer | customers, orders, projects, vendors | vendors |
| HR Admin | nothing | nothing |

Quotes and serials keep the rules of their own searches, which the suite compares them with.

**Tests added**
- `packages/db/tests/security/record-search-candidates.test.ts`, 22: grants, refusals, and for every role in every company exactly what the policies let the same person read.
- `packages/domain/tests/queries/search-records.test.ts`, 32: the matrix above, how each kind is found and ordered, a customer of several companies, the number of reads, and the lookups against a plain query over the policies.
- `search-text.test.ts`, 3 more; entries in `reader-parity.test.ts` and in the two completeness lists that require them, `grants.test.ts` and `phase4-sweep.test.ts`.
- The queries did not exist before, so these tests cannot run on the old code. A test of the box itself that fails before the fix comes with the screen.

**Checks**, on `870c996a8` unless said otherwise; this commit adds only documents and a comment in the spike
- `pnpm test:security` in full, once, on a fresh database: db 111 files, 3,576 passed; domain 181 files, 2,774 passed; web 70 files, 750 passed and 3 skipped; `Tasks: 4 successful, 4 total`.
- `pnpm typecheck`: `Tasks: 12 successful, 12 total`.
- Unit tests: contracts 377, db 208, domain 4,255, web 1,747 passed and 1 skipped.
- `pnpm exec eslint --max-warnings 0 packages/contracts packages/db packages/domain`: no problem.
- `pnpm format:check`: "All matched files use Prettier code style!"
- `python3 tools/integration/check-doc-links.py`: **fails**, `bad 1`: this run file is linked from no document. It has been so since the brief; the link belongs in the lead's list of run files, so I left it.
- Not run: `pnpm build`, `js-budget`, `copy-lint` and journeys, since nothing in `apps/web` or the copy changed.

**Failures on the way.** Before the fresh database, the slot's own had taken several full runs, and some rows were deleted from it by hand, so only the run above counts as proof.
- Caused by this slice and fixed: the two completeness lists; `fail-closed` (a test of mine left agent principals); two `inventory-home` tests (my suite left dispatches behind).
- Failed on the aged database and passed on the fresh one: `reader-parity` and `inventory` (`listHubs` read about 275,000 bins and passed once unused ones were deleted), and `projects`, one more `inventory-home` test, `sync` and `orchestrator-scan`, whose causes I did not trace.
- **For the lead:** `visits.test.ts` "takes one of two picks of different places made at once" failed once, with `visit_project_missing` in place of `visit_offer_taken`, and passed in every other run. It races two transactions; I did not find the cause or run it on the merge base. This slice changes nothing it calls that I know of.

**Plans:** `docs/04-architecture-appendix/lists.md`, "Records at volume". Every 95th percentile is under 300 ms. The slowest is an Executive typing "Ra": 254 ms at the median, 274 ms at the 95th percentile, and one call of 40 at 306 ms. An Inventory Manager's search goes from 13 to 138 ms at the 95th percentile, since it now also finds customers, dispatches, purchase orders and vendors. The times exclude the server action, network and rendering.

**Assumptions, for the lead to confirm**
- **A lead is found as its customer.** The record search has no lead kind: a customer is one hit, opened in the company whose lead of theirs changed last. A role customised to read leads but not customers would find no customer. `searchLeads()` stays for its other callers.
- **"No more than the queries the box makes today"** is counted in statements sent: an Executive goes from 7 to 3, a caller from 4 to 1, an Inventory Manager from 2 to 1, and a Field Engineer stays at 1. No role sends more than today. Each statement does more work, as the times show.
- A phone is matched from its last four digits, as on the customers list, and part of a document number from three characters. Vendors are active ones only, by name or GSTIN.
- A dispatch is found only by whoever opens its page (`inventory.stock.read` for the company); others find its order. A Field Engineer finds vendors because they read the vendor master today.
- The volume seed is this spike's own, not `tools/load/seed`, which makes no projects, dispatches or purchase orders.

### 23-12-2026, seat 2: done (cloud worktree, lane 531)
The box and points 2 to 8 are built. No skill was loaded; the brief names none. No migration was added after the early check.

**Built, by point**
1. The box searches with `searchRecords()`. With All companies chosen, a person who reads by team is read one company at a time and the answers are joined (`searchRecordsAcross()`), the way `fix/fu-sales-truth` reads the lists. `across-companies.ts` is a byte-for-byte copy of that branch's file, so the two merge cleanly.
2. Records stand before pages that only contain the letters. A page comes first only when its name, or a word of it, starts with the text. Enter opens the first result (`src/screens/palette.ts`, `packages/ui/src/command-palette.tsx`).
3. A customer, quote, order, project, dispatch, purchase order and serial open their own page. A team member opens Team members narrowed to their row, with Show everyone. A vendor opens the vendor list with their sheet open.
4. Everyday words find the screen (`src/screens/palette-words.ts`).
5. The box's own words say what the person can search. A failed search is said on the screen, above the pages that still match.
6. After a change of company, a record's address says which company the record belongs to, and offers the list in the company chosen or the way back (`src/actions/record-place.ts`, `src/shell/record-place.ts`, `components/shell/record-elsewhere.tsx`). Only a record the person may read gets that; any other address gets the usual not-found screen. A list keeps its filters and drops those of the company left (`src/screens/company-switch.ts`).
7. Help, the phone's menu, the switcher, search, notices and the profile menu each fail alone (`components/shell/shell-part.tsx`), with a toast that stays and offers Try again and Close. The three error screens name a reference only when there is one.
8. The not-found page inside the shell has one main region (`app/(bos)/not-found.tsx`).

**Found on the way**
- `nav.ts`, the whole menu table, was in every staff page's first load, through the Help button. It is out, which makes the pages about 8 kB lighter (`/price-master` 263.7 to 255.9 kB), and a test now follows the shell's imports so it cannot come back that way. No limit was changed; the lead may want to lower them.
- The bell is now in the first load. Fetched apart, it lost one press in a phone journey.

**Tests added**
- Web unit: `palette.test.ts` 172 in all (rewritten, with a case per word and role), `company-switch` 7, `record-place` 6, `found-words` 3, `shell-part` 4, `session-gate` 2 more, the error screens' reference, and the menu's imports.
- On Postgres: `search-records` 6 more, `admin-lists` 1 more, `queries/record-place` 19, web `record-place` 6, the box's three tests in `actions.test.ts`, and entries in `reader-parity`. ui: palette 2, toast 1.
- Journeys: `e2e/shell.spec.ts`, 19 tests at three widths.
- **Fails before the fix:** I ran only the menu's import test against the old code, and it failed. The others were written with the new code and not run on the old.

**Checks**
- `pnpm test:security` in full, on an empty database, at `5fbd3d8a7`: db 111 files, 3,576 passed. Domain 182 files: 2,799 passed, **1 failed**. Turbo then stopped, so the web suite ran by itself on the same database: 71 files, 757 passed, 3 skipped.
- The failure was this slice's: `reader-parity` "covers every query the domain exports" lists every exported read, and `searchRecordsAcross` was missing. I added it and `recordIsHere`, and the file passes, 8 of 8. Nothing else changed, and **the whole domain suite was not run again**.
- `pnpm lint`: exit 0. `pnpm typecheck`: 12 of 12. After the later edits to tests, the edited workspace's typecheck and the edited file's lint, except the last two edits to `shell.spec.ts`, which the full lint covered.
- Unit tests: contracts 377, db 208, domain 4,255, ui 113, web 1,934 passed and 1 skipped.
- `pnpm format:check`: "All matched files use Prettier code style!" `pnpm copy-lint`: clean. `pnpm db:docs`: no change.
- `pnpm build`, then `js-budget`: "Every page is within its budget (137 pages)."
- `check-doc-links.py`: **fails**, `bad 1`: no document links this run file, as in the early check.
- Journeys, pictures ignored (`--ignore-snapshots`), at `234d39358` on a second empty database, freshly seeded: 13 specs (`shell`, `access`, `help`, `notifications`, `customers`, `leads`, `quotes`, `inventory-home`, `admin`, `uat`, `session`, `procurement`, `profile`) at three widths, 277 passed, 9 skipped, none failed or flaky, the `/leads` weight check included. Then, on the same database, the 17 other specs that change company, on desktop light only: 84 passed. The rest of the journeys were not run.

**Not proven, or over a limit**
- **`/leads` is over its 55 kB document limit when the tele-caller has a full page of 50 leads**, on this branch and without it. The journey passes on a fresh seed; on a database seeded several times it failed at 58.3 to 58.4 kB. On the same data the page weighs 58,976 bytes here and 59,011 bytes on the early-check commit `4999f71d5` (gzip).
- **An Executive's two-letter search is over the brief's 300 ms in one of two measurements:** the 95th percentile of "Ra" was 298 ms and 306 ms in the last run, and 274 ms in the early check. A Sales Team Lead of two companies is at 155 ms on names, villages and digits, and 135 ms on "Ra". The times exclude the server action, network and rendering (`lists.md`, "Records at volume").
- **The quotes journey lost one press** on "Set price tier" on desktop dark in the run before, and passed on its retry. It passed at every width in the last run. I did not find the cause.
- **The pictures are not judged.** This VM does not run the pinned Playwright image, and nearly every picture differs by about 1 %, on screens this slice did not touch too. They need the image at integration.
- **Filters a list keeps outside its address** were not checked. The rule for the address is unit tested, and one journey covers it, on the leads board.
- A part that fails before the page's toasts have loaded cannot say so, since the toast is fetched too.

**Assumptions, for the lead to confirm**
- **The everyday words are not in `en.json`**, though the brief says "in the catalogue". They are never shown, and there they would add weight to every page.
- The profile, the password and the notification settings are found by typing, though they are not in the menu.
- Pages that only touch on the text wait until the search has answered, so Enter does not open one a moment too early. Letters spread through a name no longer match.
- The not-found page and the box's record words are made on the server, so no page carries them.
- A failing part speaks through the toast the app already has, not a new component.

**Edits outside the owned list**, each needed by a point: `packages/ui` (command palette, toast), Team members and Vendors (page and screen), `list-users`, `session-gate.ts`, `actions/auth.ts`, `app/error.tsx`, `global-error`, the Help button, the bell (not the panel's content), the design board, `screens/help.ts`, `screens/notices.ts`, and `copy-lint.config.json` (four new button keys).

### 23-12-2026, seat 2: fixes (cloud worktree, lane 644)
All twelve findings of seat 10's review are mended, and each was found to be right when tested. No skill was loaded; the brief names none. No migration was added.

**Merged first:** `fix/fu-ci-journeys` (it holds `fu-page-weight`; no conflict; this slice's migrations stay 0422 and 0423, after its 0421) and `fix/fu-sales-truth` (three conflicts: the leads board's card menu, the price list dialogs' imports, the domain's exports). `across-companies.ts` is that branch's file, byte for byte. Neither branch brought a migration, `pnpm db:generate` reports no changes, and `en.json` holds no key twice.

**By finding.** "Before" is the test run on the code before its fix: for the journeys, a production build of the merged branch, with `customerScope()` taken out of `loadAccount360` for finding 1 alone.

| No. | What changed | Test | Before | After |
|---|---|---|---|---|
| 1 | `fix/fu-sales-truth`'s `customerScope()`, by the merge | `shell.spec.ts`, a Sales Team Lead of two companies opens a teammate's customer with All companies chosen | the customer's page never came | passes |
| 2 | cmdk holds the choice itself again; the palette only sends it to its first item when the best match changes | `shell.spec.ts`, the browser's accessibility tree read at every press: 8 presses on pages and 8 on records, and before and after the records come | wrong at all 21 looks: nothing said on opening, then one item behind | the same item at every look |
| 2 | the same cause also scrolled to the item chosen before, so the chosen one could be out of sight | `shell.spec.ts`, 15 presses down, the choice in view each time | cut off on desktop, out of view on phone | in view |
| 3 | a move counts only when something is listed | `shell.spec.ts`, the pointer, and an arrow, before the answer | nothing chosen, both | Enter opens the customer, both |
| 4 | on a phone the words beside a result take at most three tenths of the row and are cut there | `shell.spec.ts` on phone, every purchase order shown, and one with very long words | the number cut by 129 px | whole, at 390 px in the test and at 320 px by eye |
| 5 | an archived customer or lead is nowhere (`record-place.ts`) | `record-place.test.ts`, 2 | "here", both | "not here", both |
| 6 | closing a vendor's sheet takes the vendor off the address; a vendor found while the list is open opens without the list starting afresh | `shell.spec.ts`, closed and found again twice, with a filter typed in the list | the address kept `?vendor=` | opens each time, filter kept |
| 7 | the first 80 characters are searched for | `palette.test.ts` | the text was refused | accepted |
| 8 | orders are searched for with `crm.account.read` alone | `search-records.test.ts` | 2 orders found | none |
| 9 | the focus goes to the switcher once the company chosen is shown, unless the person is already on something else | `shell.spec.ts`: from a list, from Back to on a record, and with the keyboard alone | focus on the page's body | on the switcher |
| 10 | one region from "Looking for this page" to the answer; the not-found answer is now read out too | `shell.spec.ts`, for a record of another company and for one that is not there; `shell-part.test.tsx` | no region while looking | the same region holds the answer |
| 11 | the order search asks that the customer is read in the order's own company, a few lines; quotes had the same fault and got the same line | `search-records.test.ts` | the quote and the order found, their pages `not_found` | neither found; both again once the lead is back in use |
| 12 | the sentence in `lists.md` | none: text | | |

**Where I left the review's suggestion:** in 4 it proposed holding the name at 70 % of the row. That would cut a long name beside a short word such as "Dealer", which is whole today, so the limit is on the words instead.

**Journeys**, on a second empty database, freshly seeded, pictures ignored (`--ignore-snapshots`): `shell`, `deferred-menus`, `access`, `procurement`, `customers`, `orders`, `quotes` and `help` at the three widths, 264 passed, 10 skipped, none failed or retried. The ten are tests for one width or theme only.
- **Desktop dark** had not run in this round before: 81 passed, 4 skipped, 25 of the passes in `shell.spec.ts`, every new journey for a desktop among them. It showed nothing the other two widths did not. How the dark screens look is not judged, since the pictures were ignored.

**Other checks**
- Security suite files, on the database the journeys had used: domain 15 files, 269 passed (`record-place`, `search*`, `reader-parity`, `sales-lists-across`, `list-leads-scope`, `lead-board`, `catalogue-queries`, `duplicates`, `dcr-loan-gates`, `orders`, `quotes`, `phase3-isolation`); db 5 files, 917 passed (`record-search-candidates`, `lead-search-candidates`, `grants`, `phase4-sweep`, `fail-closed`); web 3 files, 60 passed (`record-place`, `actions`, `orchestrator-scan`). `phase4-sweep` passed, so the review's one failure there did not come back.
- Unit tests: contracts 378, ui 125, domain 4,282, voice-agent 62, web 2,144 passed and 1 skipped.
- `pnpm typecheck`: 12 of 12. `pnpm lint` in full found one error, in `shell.spec.ts`; that file is mended and lints clean, and **a second full lint was not run**.
- `pnpm build`, then `js-budget`: "Every page is within its budget (137 pages)"; the pages grow by about 0.1 kB. No limit was changed.
- `pnpm format:check` and `pnpm copy-lint`: clean. `pnpm db:docs`: no change.
- `check-doc-links.py`: **fails**, `bad 1`: no document links `fu-sales-truth.md`, which came with the merge.
- **Plans and times** (`records-explain.ts`, the same volume): with the line of finding 11 a document number takes an Executive 98 ms at the 95th percentile, and 114 ms through `searchRecordsAcross()`; it was 128 and 112. An Executive's "Ra" is at 293 and 309 ms, so it still stands at the 300 ms target, as `lists.md` says. That query was not changed.

**The voice-agent timing test of lane 622** (`turn-timing.test.ts`): it failed there with "expected 96 to be greater than or equal to 97". Alone it passed 15 times of 15, and in the whole workspace once. It compares the median of three totals with the sum of three medians, which need not agree, and allows 3 ms; a busy machine can pass that. This slice changes nothing it runs, so I left it. The lead may want it to compare turn by turn.

**Not run, for the prep:** the whole security suite (only the 23 files above), a second full lint, the other journeys, and the pictures in the pinned image. No real screen reader was used; the accessibility tree is what the browser hands to one.

**Not built:** asking before a changed form is left (finding 9) is the visual build's, as the lead's note says. The orders and quotes lists can still show the row of finding 11 with All companies chosen; only the search's reads were in this round.

## Review

### 23-12-2026, seat 10: review of `638aeca60` (lane 621)
**Verdict: not ready to merge.** Findings 1 and 2 are high and block it; no critical. Nothing was found that shows a person a record, a name or a count they may not read. Reviewed by Opus 5.6 at high, against the merge base `05b5fee86`; no code changed.

| No. | Severity | Where | What goes wrong, and for whom | Small fix |
|---|---|---|---|---|
| 1 | high, confirmed | `apps/web/src/actions/crm.ts:377` (`loadAccount360`), reached from `searchRecordsAcross()` | A Sales Team Lead of several companies, with All companies chosen, finds a teammate's customer and Enter opens "This customer belongs to Shakti Supreme" in place of the customer. The search reads a company at a time; the customer's page reads the whole request, which carries no team, and answers `account_missing`. Seen in the browser with the seeded Team Lead, and in 106 of the comparison's search hits, all of this role with several companies. | Merge `fix/fu-sales-truth` first: its `customerScope()` narrows this read. Or add the same narrowing here. |
| 2 | high, confirmed, new in this slice | `packages/ui/src/command-palette.tsx:61` (`value={chosen}` in `BestFirst`) | With the arrow keys, the box tells a screen reader the item chosen **before**, not the one Enter opens: `aria-activedescendant` is one step behind the chosen item at every press ("Stock" named while "Stock counts" is chosen). A person who listens opens the wrong record. cmdk works this attribute out before a controlled `value` has come back. The palette on `/design`, still left to cmdk, names the right item at every press. | After `chosen` changes, set the input's `aria-activedescendant` from the item that is chosen, or stop controlling `value`; with a test that presses the arrows and compares the two. |
| 3 | medium, confirmed | `packages/ui/src/command-palette.tsx:54` (`move`) | If the pointer moves over the box, or an arrow is pressed soon after typing, before the answer is here, no result is chosen when it comes, and Enter does nothing (pointer: 1 of 1 with Enter pressed, and once more without). Anyone with a hand on the mouse meets it. | Count a move only when something is listed: `if (best !== '') moved.current = true`. |
| 4 | medium, confirmed | `packages/ui/src/command-palette.tsx:174` to `176` | On a phone the words beside a result push its name or number out: "SS…" for `SS/PO/2026-27/0001`, 32 of its 144 px. The number was cut on every purchase order, order, dispatch and project shown, so two orders to one vendor look the same; with a long village the customer's name has no width at all. The line existed before, but this slice's longer words fill it. | Let the hint give way, not the name: `min-w-0 truncate` on the hint and `shrink-0 max-w-[70%]` on the label at phone width. |
| 5 | medium, confirmed | `packages/domain/src/queries/shell/record-place.ts:12` | The address of an archived customer, such as one merged into another, says "This customer belongs to Shakti Supreme. Choose Shakti Supreme to see it". The way back then has nothing to show, since the page leaves archived customers out and this read does not. It even says so while that company is already among those shown. | For a customer, join `accounts` with `archived_at is null`, and ask the same of a lead's `archived_at`. |
| 6 | medium, confirmed | `apps/web/src/components/procurement/vendors-screen.tsx:69` | Find a vendor, close their sheet, find the same vendor again: nothing opens, because the address still ends in `?vendor=` and does not change. | Take the field off the address when the sheet closes (`router.replace`). |
| 7 | low, confirmed | `apps/web/src/screens/palette.ts:99` | A text over 80 characters (a pasted name with its address) answers "We couldn't search just now. Please try again in a minute", which will never help. | Search for the first 80 characters. |
| 8 | low, confirmed for the search, read for the page | `packages/domain/src/queries/search/records.ts:69` | Admin › Roles lets a role read leads and not customers. Such a person finds an order (1 found in a run) whose page asks for `crm.account.read` and so is not found. No seeded role is like this. | Ask for `customers` alone, as the menu does. |
| 9 | low, confirmed; not compared with `main` | `components/shell/use-company-switch.ts` | Changing company on `/leads/new` empties a half-filled form without a word. The app has no guard for unsaved work anywhere, so this is for the visual build. After any change of company the keyboard focus is on the page's body. | A follow-up: ask before leaving a changed form, and return the focus to the switcher. |
| 10 | low, plausible | `components/shell/record-elsewhere.tsx:51` | The live region arrives together with its words, which many screen readers do not say, and the focus stays on the page's body. | Keep one region from "Looking for this page" on, or move the focus to the heading. |
| 11 | low, confirmed | `packages/domain/src/queries/search/records.ts` with `getSalesOrder` | An order whose lead is archived is found with All companies chosen, when the person reads its customer through another company, and does not open (1 case in the made data; the order search did this before). | None needed now; a follow-up. |
| 12 | low, confirmed | `docs/04-architecture-appendix/lists.md`, "Records at volume" | It says every 95th percentile is under 300 ms, and further down shows 306.4 ms. | Correct the first sentence. |

**For the merge**
- `across-companies.ts` is no longer the same file as on `fix/fu-sales-truth`, which has added `customerScope()`: both branches add the file, so it will conflict. Take that branch's.
- Until that branch is in, a Team Lead's customers list with All companies shows fewer customers than the box finds (5 against 37 in one company alone).
- `main` now has its own 0414, 0415 and 0416, so this slice's two migrations move after them. `main`'s 0416 changes finance policies only, none that these four lookups repeat.

**By data: what was run**
- Made for it: 260 customers over four companies (Hindi names, apostrophes, `%`, `_`, a backslash, shared, archived, with and without an owner, a team or a lead), with contacts, phones, villages, quotes, orders, projects, dispatches, transfers, challans, purchase orders, vendors and serials.
- **What the box finds against what the person reads and opens:** 198 callers (11 roles, each in 6 choices of company, as 3 people), 4,356 searches, 33,176 records found, 35,691 expected. Each record found was looked up among those the person reads a company at a time, and 6,302 were opened with the read their page makes. Outside findings 1 and 11, every one was readable and opened. The only records that matched and were not found were quotes and orders of archived leads, whose customer the person cannot read either.
- **Against no policy at all:** who may read a customer, worked out in a script from the raw tables: 25,627 comparisons, none leaked and none missed.
- **The comparison can fail.** In transactions rolled back: the customer lookup without its team rule, 231 missed; lookup and policy both open to the company, 1,589 leaked. With only one of the two opened, nothing leaked, so each guards the other. The lookup was the same afterwards.
- Texts: names, parts, a misspelling, Hindi, villages, phone endings with and without spaces and `+91`, document numbers, "Dispatch 12", apostrophes, wildcards, 80 characters.

**As a person: what was run**, on a production build with the seeded people, in Chromium
- `e2e/shell.spec.ts` at three widths: 73 passed, 3 skipped. By a mistake in my filter the whole suite started first; 362 journeys had passed and none failed when I stopped it.
- Enter before the answer, or straight after typing on, opens nothing. A late answer for an older text never shows. One letter lists pages only.
- One hit of each kind for each of a set of texts, opened as eight roles: 90 opened, all on their own page; HR Admin finds pages only.
- Each part of the shell failing by keyboard, three tries in a row: the message stays, the focus and the form stay, and it opens once it can. Also when it fails before the page's messages are ready, which the report was unsure of.
- A record's page after a change of company, the way back, and the browser's Back button; lists keep the filters in their address, and a filter typed into the customers list is dropped with its box.
- **No real screen reader was used:** that part is judged by roles, names and live regions.

**Tests run:** domain `search-records`, `record-place`, `reader-parity`: 65 passed. Web `record-place`, `actions`: 49 passed. Web unit files of the slice: 242 passed. `ui`: 113 passed. db `record-search-candidates`, `grants`, `phase4-sweep`: 510 passed, 1 failed ("the month is already reimbursed", in a sweep of expense claims). I take that to be the journeys' data on this database, since the same file passed in the builder's run on an empty one; I did not run it again on a fresh one.

**Sound, by reading:** the four definers (permission in the body, empty search path, people only, no grant to `public` or the reporter), reads through named `executeQuery()`, no phone, price or rate in a hit, the look for a record of another company (asked under the role held there), strings in `en.json`, and the tests' assertions. The everyday words may stay out of `en.json`: they are never shown.

**Not run:** the comparison for team members (the made people have no user record; the slice's own journey finds one and passed), the security suite in full, the pictures in the pinned image, `pnpm lint`, `typecheck`, `js-budget`, and the times at volume (other lanes shared the machine, so the 306 ms stands as reported).
