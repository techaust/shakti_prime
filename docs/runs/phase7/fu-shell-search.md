# Search finds people and records; the shell survives a failure

| | |
|---|---|
| Branch | `fix/fu-shell-search` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): what each role can find, across companies |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; early check built by seat 2, Opus 5.6 at high, 22 and 23-12-2026 |
| State | early check reported: point 1's queries, tests and plans |
| Next step | the lead reads the early check, then a lane with the note `continue` for points 2 to 8 and the box's use of the new search |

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

## Review
