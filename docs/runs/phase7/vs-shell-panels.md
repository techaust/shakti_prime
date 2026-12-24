# What opens over the page (vs-shell-panels)

| | |
|---|---|
| Branch | `feat/vs-shell-panels` on GitHub, from `feat/vs-shell` on the line |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)), reviewed with the care of an A: every person meets these parts on every page |
| Usage | the brief is part two of [vs-shell](vs-shell.md), written and confirmed on 23-12-2026, Opus 5.6 at high; built by seat 14, lane 868, Opus 5.6 at high |
| State | early check: the two reads of part two |
| Next step | the screens, points 10 to 14 |

## Brief
**Part two of [vs-shell](vs-shell.md#part-two-what-opens-over-the-page) is this slice's brief, whole,** with its reads, its new functions, its tests, the 10/10 checklist and the review checklist of that page. Part one is built and reviewed twice; read its reports of lanes 692, 798, 809 and 834 first: what they found holds for these parts too.

- The files of part one are yours now, since it is finished. A change to a part that the areas use is named in the report, with who uses it.
- `fix/fu-two-tabs` (the company in two tabs, a link with no signal) changes `components/shell` beside you: agree with it, and take it in when it reports.
- No limit in `js-budget.json` moves. `/calling` has 0.6 kB of room and eight more pages 1.0 to 1.3: what opens over the page loads when it is opened.
- The error sentences are read through `useSayError()` and `useErrorWords()` alone.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-shell-panels <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-shell-panels blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 24-12-2026, seat 14, lane 868: early check (cloud worktree)
The two reads of part two are built with their contracts and suites; no screen of them is drawn yet. The brief names no skill, so none was loaded.

**1. The kinds of notice a person can get**
- `packages/contracts/src/notifications.ts`: `NOTICE_REACH`, the table of the 32 kinds with the role or the grant each asks for, and `noticeTypesFor()` over a person's roles.
- `loadNoticeTypesReached()` (`packages/domain/src/queries/notifications/settings.ts`): the kinds that reached the person in the last 90 days.
- `apps/web/src/actions/notifications.ts`: `notificationSettings()` answers only the kinds of the table and those; `saveNotificationSettings()` answers only the kinds sent, and a kind left out keeps what it had, as before. `listNotices()` names the kinds an empty centre may promise.

What the seeded roles are shown, of 32:

| Role | Kinds |
|---|---|
| Executive | 31: all but the late first call, which goes to the General Manager |
| General Manager | 27: all but a drafted or unsent purchase order, payments that could not be planned, feedback, and an assistant that went back to asking |
| Sales Team Lead, Lead Calling, Store Manager | 15: leads, calls, chats, quotes, their own held orders and held stock, a loan turned down, an assistant's work for them |
| Cold Calling | 13: the same without a held order and a quote not sent |
| Project Manager | 9: visits, late steps, quality checks, material, a cancelled order, e-way bills of their dispatches, an assistant's work |
| Field Engineer | 7: the same without e-way bills |
| Inventory Manager | 5: low stock, an unsent purchase order, held stock, e-way bills |
| Accounts | 1: payments to plan by hand |
| HR Admin | none |

- **The settings are a person's, not a company's,** so the kinds come from their role and grants in every company of theirs, each with its own, whichever they view. The grants held in all of them together would have hidden a General Manager's late first calls from one who is also Accounts elsewhere.
- **The brief's rule cannot hold by a table alone, so a small read holds it.** A visit, a crew and a project take anyone of the company, whatever their role (`app.crew_members_guard()`, `app.schedule_slots_guard()`, `projects.project.assign`), so the definers name an HR Admin on a crew too. Showing six kinds of visit to everybody would undo point 12. The table gives the project kinds to who works on projects (`projects.write`), and a kind that reached a person is shown to them because it did, so nobody lacks the way to stop one. The brief said that these kinds need no read; this one took 2.0 ms for a person with 2,000 notices.

**2. What a notice names**
`listNotices()` now gives the number of the project, the dispatch or the purchase order beside the quote's and the order's, and its customer or vendor. The page of 21 is cut first, then each row is looked up by its key under that table's own read policy. An Inventory Manager reads no order in full, so a dispatch's customer comes from `app.orders_without_prices()`, as the order's number did. No migration, policy, permission or command is new.

**3. The plans** (`pnpm --filter @shakti/domain spike:notifications`, extended: company 2 with 42,000 customers, 200,000 notices, 2,000 of them the reader's, 2,000 orders each with a project and a dispatch, 2,000 purchase orders; as `app_user` under row security, first run, removed afterwards)

| Read | Executive | Inventory Manager | Accounts | Field Engineer | Tele-caller |
|---|---|---|---|---|---|
| The first page, every notice about a project, a late step, a dispatch or a purchase order | 4.7 ms | 6.2 ms | 4.5 ms | 6.6 ms | |
| The kinds that reached the person | | | | | 1.5 ms |

- A page 1,000 notices down takes 9.2 ms as a tele-caller. Each project, dispatch, purchase order and customer is an index scan on its primary key; the vendors, 61 of them, are read whole.
- **The first way of writing it took 2.2 seconds,** and the plan showed why: one lookup over the three places a customer may come from made Postgres go through all 42,000 customers for each notice. There are three lookups now, each by its key.
- **Corrected after the early check:** it gave 36 ms for a Field Engineer and said that every lookup went by a key. The plan showed otherwise: the projects were joined whole, and each of the 2,000 was asked whether it was theirs. A `limit 1` in each lookup keeps them apart.

**4. Tests,** all on real Postgres but the unit tests
- `packages/domain/tests/security/notice-reach.test.ts`, 18: each of the twelve definers that pick by role or grant, with the roles it names written out, and each named role shown its kinds; the commands' grants for the people told by their place; all eleven roles named on a crew, a visit, a project and a late step; what reached a person, their own alone, within 90 days, in the companies asked.
- `packages/domain/tests/queries/notice-records.test.ts`, 7: the number and the customer for who may read them; nothing for HR, a tele-caller, an engineer not on the project; the engineer once on it; nothing of a record of another company; several companies and one; a team lead of two companies.
- `apps/web/tests/notice-settings.test.ts`, 6: the settings of one role, of two roles in two companies, of HR put on a visit; a kind left out; an empty centre by company; nobody signed in.
- `packages/contracts/src/notifications.test.ts`, 1 more; `reader-parity` and the list of reads over several companies name the new read.

| Check | Result |
|---|---|
| Typecheck of `contracts`, `domain` and `web`; eslint of the files changed | clean |
| `pnpm test:security`, the db part, whole | 3,905 passed, 1 failed: `fail-closed.test.ts` counts the agents in the database, and my single-file runs of the domain suite before it had left 26 test agents there (made 06:15, the run began 06:35). It needs the full run before any single file |
| The domain and web parts, whole, on the same database | started; Turbo had stopped at the failure above. Their result is in the next report |
| The changed and neighbouring suite files, alone | domain 193 and web 34 passed |

**Beside this slice:** `fix/fu-two-tabs` has no early-check report yet (its tip is a start mark and work in progress), so it is not taken in. It changes `theme.tsx`, `use-command.ts` and `notifications.test.ts` a little; nothing here works against it.

### 24-12-2026, the lead: one for the phone's bar

From the review of the stock area: at 320 px "Customers" and "Converting" touch in the phone's bar of a Store Manager. Give the names room (smaller steps, or the shorter word), measured for every role's bar at 320 px and at twice the text.

### 24-12-2026, the lead: two small ones from the settings

- `shell.filters.clear` ("Clear them") reads wrong where a page has one filter; seen on Holidays beside a single year. "Clear" for one, "Clear them" for more, or one word that is right for both.
- Whatever `feat/vs-kit-rows` says in its report about the phone's rows and the page's header is taken in before your `done`: it merges first.

### 24-12-2026, the lead: two of the filter row, from the money area

`ListFilters`: a long choice is cut off ("Commercial solar projects", at 1280 px), and the search box is too narrow for its hint. Both are mended for every list.

### 24-12-2026, the lead: the filter row, once more

From Projects: with five filters at 1280 and 1440 px, *Clear them* stands alone on a second line, and the search box's hint is cut there too. At 320 px and with large text the row of tabs scrolls without showing that there is more.

### 24-12-2026, the lead: a real fault of the filter row, first

From `feat/vs-settings` (its report, "For the lead, first", 2, has the case and the proof): **a link pressed within 300 ms of the last letter typed is undone.** `ListFilters` sends what was typed after `TYPING_REST_MS`; a link pressed in that time starts its page, and then the row's own `router.replace()` takes the person back to the list. The wait ends when the person goes anywhere, by link, key or button, and never moves a page that is on its way. A test that presses a row's link right after typing. Every list has this row, so it comes before the rest.

## Review
