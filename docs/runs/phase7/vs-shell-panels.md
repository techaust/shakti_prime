# What opens over the page (vs-shell-panels)

| | |
|---|---|
| Branch | `feat/vs-shell-panels` on GitHub, from `feat/vs-shell` on the line |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)), reviewed with the care of an A: every person meets these parts on every page |
| Usage | the brief is part two of [vs-shell](vs-shell.md), written and confirmed on 23-12-2026, Opus 5.6 at high; built by seat 14, lanes 868 and 873, Opus 5.6 at high |
| State | joined: `join/two` (`5740d08b7`) is taken in, and the lead's six points of 18:16 are done |
| Next step | the lead merges it into `join/two`; the suites run on GitHub; then the pictures |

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

### 24-12-2026, seat 14, lane 873: done (cloud worktree)
**For the lead, first**
1. **Two pages have almost no weight left:** an order's page stands at 211.9 kB of 212, `/calling` at 198.8 of 199. The next slice that adds to the shell must give weight back; `fix/fu-two-tabs` is the first.
2. **`fix/fu-two-tabs` meets this slice in seven files** (`ddfc3b804`, still at its early check, so not taken in): `e2e/profile.spec.ts`, `en.json`, `actions/notifications.ts`, `(bos)/layout.tsx`, `(bos)/settings/profile/page.tsx`, `components/theme.tsx`, `first-load.test.ts`. The person's page no longer has the switches of the theme and the contrast, and `theme.tsx` no longer holds them: they are in the person's menu.
3. **`main` meets it in two** (`63a819c69`): `en.json` and `first-load.test.ts`. They are the prep's.
4. **Two seats' journeys look for "Clear them", which now reads "Clear":** `feat/vs-returns` (`warranty.spec.ts:82`) and `feat/vs-sales` (`quotes.spec.ts:256`).
5. **To decide:** at 320 px with text at twice its size the company's name is cut to a letter or two in the top bar. The icon alone may read better.

The brief names no skill, so none was loaded.

**1. What was built**

| Point | |
|---|---|
| 10 Search | The drawing's order (people and dealers, then orders, quotes and projects, then screens, then things to start), the matched letters stronger, one line under each name, the whole of a phone with Close. An empty box shows the person's own screens and what they can start; nothing found offers "Add as a new lead" to who may; a failed search says so, keeps the screens it matched and offers Try again. Every name of the menu finds its screen, by a test: five did not |
| 11 Notices | New, then Earlier; each says what happened, to whom, with the number, the time and the company. A late step asks its question, and a late one answered stays answered. An empty list says what will come for this person |
| 12 Settings | Only the kinds the person can get, by group; quiet hours in the 24-hour clock; the switch for this device; the guard before unsaved choices are lost |
| 13 Help, the person's page | The reader's own lines of `home.md`; the password, where the person is signed in and the phone for calls. The theme, the contrast and Taking new leads are in the person's menu alone |
| 14 Not found, failed | One look (`ScreenMessage`). A record that is not there names its kind and its list, from the address alone; Try again on every page whose read failed; the last-resort page has it too |
| The lead's notes | **The phone's bar:** each name has its own width and an equal share of the rest, measured for the eleven roles at 320 px and at twice the text. **The filter row:** below |

**The filter row and the tabs**
- **The fault:** a link pressed within 0.3 s of the last letter was undone. A press or a key anywhere outside the row now ends the wait at once and asks for the words before the press does its own work, so the page opened comes last and wins; the way back drops the words. The journey (link, key, way back, and a press on nothing) failed on the old code with the address `find=pump`.
- "Clear" for one filter or several; never alone on a line, and its place is kept, so choosing moves nothing. The search box is as wide as its hint, a choice as wide as what is chosen.
- A row that slides (tabs, and the filters on a phone) fades at the side where there is more. It is a style alone, by the scroll's own timeline; a browser without it shows the row as before.

**What came in with `feat/vs-kit-rows`** (`786c191b8`, merge `473f7bc62`)
- It stands on `main` at `831cac5fe`, which holds part one, the field app, the first of the areas and two migrations. The one conflict was in `docs/08-design-system.md`; its side was kept for all that is not this slice's. Five files had been changed on both sides (`shell.spec.ts`, `en.json`, `settings-page.test.ts`, `source-rules.test.ts`, that document): each was read, and none lost or doubled a line of either.
- **Its phone's rows** are for lists. The notices, the results of the search and the kinds of the settings are no tables of records: each notice and result is a line of its own already, and the settings are two columns of tick boxes, which fit 320 px. No column had a place to choose.
- **Its header** is that of the settings and of the person's page without a change of theirs. **Its dates** hold together in the notices and among the sign-ins, which both draw them through `DateTime`; no sentence of this slice writes a date itself.
- **The top bar that its report found 10 px too wide** at 320 px with doubled text is mended here (`CountBadge`), with a journey for each role.
- `en.json` holds `empty` twice in the words of a stock count, as `main` did at `831cac5fe`; `main` has mended it since.
- **Weight:** right after the merge `/calling` stood at 198.9 kB, and two pages were over: an order's page at 212.1 of 212 and the settings of the notices at 188.0 of 188. The looks of the phone's bar and of the top bar's ways went from the script of every page to the stylesheet: `/calling` 198.8, the order 211.9, the settings 187.9.

**2. Shared parts that changed, and who uses them**

| Part | Who |
|---|---|
| `FailureMessage` (Try again) | every page's failed read |
| `ListFilters` | `/design` here; the lists of the area branches; those of `feat/vs-returns` and `feat/vs-sales` as said above |
| `PageTabs` in the kit | every page with tabs |
| `CountBadge` | the bell and the Agent Inbox, on every page |
| `useShellPart` (its button waits while a part loads) | search, notices, Help |
| `CommandPalette` in the kit | search alone |

Removed: the action `ownPresence` and `presence-form.tsx`, with their journey; `shell.spec.ts` covers the switch in the person's menu.

**3. Beside the drawing**

| Different | Why |
|---|---|
| No amount, item or place in a notice; no staff in the search of a General Manager, a Team Lead or HR | the brief, points 10 and 11 |
| The switch for alerts on this device is in the settings, not in the panel | one place for it |
| At 320 px with doubled text the company's name is cut to a letter or two | four icons share the bar; the whole name is in the button's words and its list. **For the lead:** the icon alone may read better |
| A list's hint of 33 letters is cut at 320 px on `/design` | the shelf there is narrower than a list's page |

**4. Decisions the brief did not settle**
- A held order's credit kind stands under Quotes and orders. The kinds of a project go to who holds `projects.write`, and to whom they reached.
- The lines of `home.md` are marked by its own sections for each role, not by a grant.
- A tab of a record, or a screen the role does not open, keeps "We couldn't find this screen": the record itself may well be there.
- What a person does last wins: words typed after a link was pressed still search the list.

**5. The 10/10 checklist** (weighed by the builder's eye; the reviewer weighs again)

| Point | Search | Notices | Settings | Help | The person's page | Not found, failed | What keeps it from 10 |
|---|---|---|---|---|---|---|---|
| 1 Tokens and parts | 10 | 10 | 10 | 10 | 10 | 10 | |
| 2 The one layout | 10 | 9 | 10 | 9 | 10 | 10 | the notices and Help are panels with no kind of page of their own |
| 3 One place for actions | 10 | 9 | 10 | 10 | 9 | 10 | a late step has two buttons in a row; the person's page has a button in each part |
| 4 The way in and back | 10 | 10 | 9 | 10 | 9 | 10 | the two pages of the person have no mark in the menu |
| 5 Words and states | 10 | 9 | 10 | 9 | 10 | 10 | a late step's question is long on a phone; HR has no guide of its own |
| 6 Accessibility | 9 | 9 | 9 | 9 | 9 | 9 | no real screen reader and no real phone was used; the company's name at 320 px with doubled text |
| 7 Weight | 9 | 9 | 9 | 9 | 9 | 9 | `/calling` has 0.2 kB left, an order's page 0.1; Lighthouse is not installed here |
| 8 Journeys and pictures | 8 | 8 | 8 | 8 | 8 | 8 | the Linux pictures are the prep's, and those on the branch are out of date |
| 9 The drawing | 9 | 9 | 9 | 10 | 10 | 10 | section 3 |
| 10 The eye | 9 | 9 | 9 | 9 | 9 | 9 | the critique skill is not here, so by the audit's nine questions and the builder's own eyes |

**6. The runs, the failed ones too**

| Run | Result |
|---|---|
| `pnpm test:security`, whole, first on a fresh database, on `869ae5795` | db 3,906 and domain 3,469 passed; web 886 passed, **3 failed**. Two in `record-place.test.ts`: a form for a new quote named a missing lead to a role that may not open the form (a real fault, mended with a test), and a wrong expectation. One in `settings-page.test.ts`: the line for Teams, missing on the base and mended on `feat/vs-shell` in the same words. The two files then passed alone (15) |
| **`pnpm test:security`, whole, first on a fresh database, on the final code** (`eb485ca6c`) | **green, exit 0:** db 3,906, domain 3,480, web 921 passed and 3 skipped |
| `fail-closed.test.ts`, which failed at the early check | passed: my single-file runs had left the agents it counted |
| Journeys, 32 files in three projects, on the database that suite had filled | 650 passed, **33 failed, 4 flaky**, 55 skipped. Two were my own (a phone's menu closed by a reload; the words for a tab), mended |
| The eleven files that failed, on a database no suite had touched | **139 passed, none flaky.** So the suite's rows were the cause, and nothing had to run on the base |
| `handover` (a lead with no Lead Converter) and `copilot` (another lead's approval) | passed there. For the first, the domain suite leaves Lead Converters in the company that must have none (`teams.test.ts`), which is the likely cause; it was not traced. The second passed, its cause not traced |
| `shell`, `search`, `notifications`, `profile`, `help` on `53b8e7cb7` | 275 passed, 56 skipped (a phone's or a computer's own) |
| **The journeys on the final code, on a database no suite had touched:** 25 files in three projects, this slice's own, every file it changed or whose words it changed, and `design` and `reports`, which `feat/vs-kit-rows` changed | **808 passed, 60 skipped (a phone's or a computer's own), none failed, none flaky** |

After it the phone's bar, the top bar, the search with nothing found, the notices, the settings, Help, the person's page and a record not found were looked at again as a Sales Team Lead, in light and dark, on a computer and a phone of 360 px, and the phone's bar under a device's own contrast theme, where the open place alone has its line. Nothing was to mend.

**For the next seat:** `pnpm test:security` and the journeys each need a database of their own, as CI gives them. After the suite, eleven journeys fail that have no fault.

**7. The checks on the final code** (`cdf5385b0`; after it only this page changed)

| Check | Result, each with exit 0 but the last |
|---|---|
| Typecheck, whole, nothing from the cache | 12 of 12 |
| Build with its types; js-budget | passed; 139 pages inside, no limit moved. **`/calling` stands at 198.8 of 199 kB** and an order's page at 211.9 of 212: `fix/fu-two-tabs`, which adds to the shell, must give weight back |
| Whole lint; format; copy-lint | clean |
| Unit tests, whole | web 3,255 (1 skipped), domain 4,437, contracts 383, ui 275 |
| Document links | one finding, not of this slice (`fu-label-files.md`) |

**Not done:** the pictures (the prep's), Lighthouse (not installed here), a real phone, a real screen reader. The other journeys of the app were not run on the final code.

### 24-12-2026, the lead: the people's review, and the fix round

144 of 144 links pressed right after typing ended where the person pressed: the old fault is gone for good. **P1 to P4 and P7 to P15 now,** by the reviewer's fixes; P5 is accepted, with a line in the comment. Where a choice was left:

- **P1.** A number is found as people dial it and as they write it: `0`, `0091`, `+91`, `91`, spaces, dots and dashes; and by its first digits from five on. *Add as a new lead* takes the number typed with it.
- **P2 and P3.** The 212 words of the review become a table in the tests, each with the role and what it must find; "What is not found" may only hold words of things the product has not. A colleague's name for a General Manager and HR finds the person's page, for whoever may open it; the brief left it out before the area of people was there.
- **P4.** Numbers are compared without their signs, and "quote", "order", "PO", "bill" may stand before one.
- **P7.** What a save could not do is said beside the button that was pressed, wherever that stands; look at the shared layouts for the same fault and mend it there once.
- **P8.** Back closes what fills the screen, and the page under it stays.
- **P9.** Help draws a link only to a screen of the reader's own menu, and says nothing of work that is not theirs; one test walks every guide for every role.
- **P13.** The bar grows with large text.

Seat 11's look at what the panels let out and what they weigh is being written; its findings join this round. An order's page has 0.1 kB left: this round gives weight back and takes none. `report: vs-shell-panels fixes`; seats 16 and 11 look at their own points again.

### 24-12-2026, the lead: data and weight, into the same round

Nothing let out, for eleven roles and every kind of record, and the weight measured to the tenth. **D1 to D4 and W1 to W3 join this round.** D1 first: "Yes, I am on it" says that the alert was right, so it is recorded as an answer and never as an undoing; only "it was not late" takes the assistant's freedom back. W5 only if it is as small as it looks. **W4 is a slice of its own,** after the areas are on `main`, since it goes through every part of the kit. The limits in `js-budget.json` come down by what is given back, plus the usual 5 %.

The search as this round changes it, staff with their numbers and addresses first, is what seat 11 reads again.

### 25-12-2026, the lead: one more for the shared list

**With no signal, typing in a list's search loses the page** to the browser's own error screen, on every list with the shared `ListFilters` (`components/shell/list-filters.tsx`; seat 16 ran it on Money's four, `main` too); Customers keeps its page. Mend it here once for all: with no signal the page and what was typed stay, and the sentence says so; when the signal is back the search goes. The same for a filter pressed.

### 25-12-2026, the lead: three of the kit's, from Home's check (N11)

On a phone with the text doubled *Set targets* runs 3 px past its button in the bar at the foot (`ActionBar`); a caller's row with a late call is taller than the others; the sort icons stand away from headings of two lines (`PlainTable`). With the points above.

### 25-12-2026, the lead: one more point for the kit

From the check of `fix/fu-person-leaves` (PC8): at 320 px, and with twice the text, a question with a long text opens scrolled down to its buttons, its title and first lines out of sight. The kit's question opens at its top, with the first focus where it is now (`focus({ preventScroll: true })` or the like); a journey or unit test with a long text.

### 25-12-2026, seat 7, lane 1083: what the round holds so far, point by point
Read by the code of `5d6a656d1` against the lead's answers; no test was run for this table, so "tested" says that a test stands there, not that it passed. What this lane does about each is in its report.

| Point | State | Where, and its test |
|---|---|---|
| P1 a number as dialled and written, by its first digits | done, tested | `search-text.ts` (`phoneDigits`, `phoneStarts`), `search-customers.ts`, `calls/new-lead-phone.ts` (`dialledPhone`); `search-text.test.ts`, `search-records.test.ts`, `new-lead-phone.test.ts`, `shell-panels.spec.ts` |
| P2, P3 the words as a table, staff by name | done, tested; **the table does not hold the review's numbers of records** (`0001`, `dispatch 98101`, `order 1` and the like), which stand in a journey of their own | `e2e/support/search-words.ts`, `palette.ts`, `palette-words.ts`, `queries/hr/search-staff.ts`; `palette.test.ts`, `search-words.spec.ts`, `actions.test.ts` |
| P4 numbers without their signs, the word before one | done, tested | `numberText()`; `search-text.test.ts`, `search-records.test.ts` |
| P7 a failed save beside Save | done in `FormPage`, tested | `form-page.tsx`, `page.tsx`; `page.test.tsx`, `shell-panels.spec.ts`. The forms that came to `main` since are not looked at |
| P8 Back closes a panel | done for the search, the notices, Help and the phone's menu, tested | `back-closes.ts`; `back-closes.test.tsx`, `shell-panels.spec.ts` |
| P9 Help for its reader | done, tested for every guide and role | `help/markdown.ts`, `help/reader.ts`; `registry.test.ts`, `markdown.test.ts` |
| P10 signed out in another window | done, tested | `shell-palette.tsx`; `shell-panels.spec.ts` |
| P11 the message under the top bar | done, tested | `toast-region.tsx`; the same |
| P12 the settings' columns, the focus | done, tested | `notification-settings.tsx`; the same |
| P13 the phone's bar grows | done, tested | `tokens/src/css.ts`; the same |
| P14 what is chosen, on a phone | done, tested | `list-filters.tsx`; the same, on `/design` |
| P15 Help on a phone, the words kept | done, tested | `help-panel.tsx`; the same |
| P5 accepted | its line is in the comment | `list-filters.tsx` |
| P6 what to do, in a notice | not asked for by the lead's answer, not built | |
| D1 "I am on it" is an answer | done, tested | `sla-alerts.ts`; `orchestrator.test.ts` |
| D2 asked while the step is open | done, tested | `notices.ts`; `notice-records.test.ts` |
| D3 an erased name | done, tested | the same |
| D4 answered by somebody else | done, tested | `notice-row.tsx`; `notice-row.test.tsx` |
| W1, W2, W3 weight given back | done; the words of the settings are held by a test, the two others by the limits | `order-parts.tsx`, `use-copilot.ts`, `client-namespaces.ts`; `js-budget.json` lowered on four pages |
| W5 the panels' words sent with them | **missing**; to be weighed | |
| The lead, 24-12: the bar at 320 px, "Clear", the filter row, the link after typing | done before the reviews | lane 873's report |
| The lead, 25-12: no signal in a list's search | **missing** | |
| The lead, 25-12: *Set targets*, a caller's row, the sort icons | **missing** | |
| The lead, 25-12: a long question opens at its top | **missing** | |
| `main`, 612 commits | **not in** | |

### 25-12-2026, the lead: one more point of the top bar

Seat 16 measured it: at 320 px with twice the text, the bell's count with two digits stands 10 px over the edge of the window, on every page. The bar keeps within 320 px with a count of any length ("9+" is the drawing's), and the journey that measures it sets the count to two digits.

### 25-12-2026, seat 7, lane 1083: fixes (cloud worktree)

**For the lead, first:**
1. **An empty database, then `pnpm test:security` whole: not run.** This round changed queries and `sla-alerts.ts`; the eight touched files passed (below), on the journeys' database.
2. **`js-budget.json` needs the owner's `checks-ok` at the merge:** four limits come down (`/calling` 199 to 196, `/converting` 202 to 200, a quote 208 to 207, an order 212 to 208). None goes up.
3. **`FormPage` now asks for `failure` (P7), so 39 forms on 15 area branches stop at their typecheck when they take this in,** each with one line to add: `failure={…}`, and its own sentence at the form's foot taken away. It is asked for on purpose, so that none can be forgotten. To decide: keep it so (my advice), or make it optional and go through the forms in one slice later. The files: `assistant-form`, `approvals/paper-form`, `item-form`, `kit-form`, `company-details-form`, `documents/paper-form`, `claim-editor`, `month-stock-form`, `terms-editor`, `employee-form`, `setting-parts`, `match-step`, `upload-form`, `new-claim-form`, `lead-sources/source-form`, `ask-leave-form`, `outcomes-form`, `pipeline-form`, `score-form`, `procurement/order-form`, `receive-screen`, `answer-form`, `checklist-form`, `details-form`, `people-form`, `send-form`, `steps-form`, `returns/source-form`, `role-editor`, `sales-builder`, `away-form`, `crew-form`, `visit-form`, `computer-setup`, `tally-releases`, `targets-grid`, `invite-form`, `roles-form`, `message-form`.
4. **Two area branches hold a `ListFilters` of their own and will conflict:** `vs-returns` (a `hint`, and a box that grows on a phone) and `vs-settings-systems` (`wraps`). Keep this one and add what they need; the row here already makes the box as wide as its hint. `vs-home` and `vs-people` each made another `components/screens/read-failed.tsx` of the same name.
5. **Home's help still tells of the old Home** ("Where to go: shortcuts to the screens"), since `vs-home` merged without it. I gave only the Lead Converter a line, as their part of Home is their own now; the rest belongs to whoever owns Home.
6. **`vs-people` (#492) merged as this report went up and is not in.** Nine files conflict: five help files, `en.json`, `read-failed.tsx`, `palette-words.ts` and `several-company-reads.ts`. In a trial merge of an area branch that holds the same work, the words and the help were lines to keep from both sides; `ReadFailed` must become one part. Its forms `claim-editor`, `month-stock-form` and `ask-leave-form` are on `main` now and need `failure` with it.
7. **Seats 16 and 11 look at their points again.** The pictures are the prep's.

**What the round holds now,** beside the table of this morning:

| Point | Done | Proof |
|---|---|---|
| No signal in a list's search and filters | The page, the words and the filters stay, the row says so, and the list changes by itself when an answer comes back. Held in `ListFilters` alone (`no-signal-hold.ts`). It believes an answer (`/api/v1/health`) and not the browser. Where the phone says that it is online and nothing arrives, the router's own way out of the page is stopped | `list-filters.test.tsx` (6), `no-signal.spec.ts` (3, Customers among them) |
| A long question | opens at its title, with the focus where it was (`preventScroll`), for the button and for the field | `design.spec.ts`: 320 px, 320 px and 1280 px with twice the text |
| *Set targets* in its button | the row of the bar wraps when the words need more than their half | `design.spec.ts`, four sizes |
| A caller's row | as high as the others when a value in it can be pressed | `design.spec.ts`, phone |
| The sign of an order | stands at its words, on one line or two | `design.spec.ts`, `more-parts.test.tsx` |
| The bell's count (the lead's last point) | a count too wide for its place moves over the icon, never past the window | `shell.spec.ts`: 7, 36 and 99+ on three pages at 320 px, as it is and doubled |
| P2 to P4, the words | the review's numbers of records joined the table, and about 80 words past it, each with its role; "qoute", "my leads" and "set target" are understood; two letters that changed places too. What a role may not open is asked for as well, and finds nothing | `palette.test.ts` (431), `search-words.spec.ts` (every word in the box, by six roles) |
| P7, newer forms | no form on `main` stands in a shared layout but the notices' settings; see 3 above | the type |
| `main` | in by two merge commits, the last with `vs-home` (#493) and #494 in; its two new notice kinds, `visit_cancel_not_told` and `erasure_ready`, have their permission, group and icon; its new help line is held to the schedulers' permission. No migration of this branch | `notice-reach.test.ts`, `registry.test.ts` |
| W5 | **not built:** the panels say that they failed with words the page has, so they would need a request or a copy of the catalogue in their script, for about 0.8 kB of HTML. Not as small as it looked | |

**Three faults that I found on the way and mended:**
- **An order's page did not open for those who see its payments** (since W1 of this round): the reminders are drawn by the server, and the order's client file loaded them. They come straight from the page again. A new check in `first-load.test.ts` follows every part that loads later, and fails on the old code.
- **The ring of the keyboard was cut at the first filter of every list** by the fade of the row (`mask-clip`). The journey fails without the mend.
- **On a phone the hint of the search box was cut** once "Clear" stood beside the row (P14). The box may be wider than its row, which slides.

**Looked at on real lists:** the branch, `vs-home` and `vs-settings-people` merged in my worktree for the trial only, never pushed. Five lists of two areas (Payments due, Expenses, Job costs, Leave, Team attendance) and Holidays kept their page, words and choice both ways of losing the signal, and changed by themselves after. Home of a team lead and an Executive, and Targets, were measured at 1280, 400 and 320 px, light, dark and doubled: no word past its button, no page wider than the window. I looked at four of those pictures by eye. The no-signal journeys ran on `/design` and Customers, as no other page of this branch has the row yet.

**Weight,** all 139 pages, `main` at `23547e136` against this branch, first load in kB:

| Page | `main` | Now | Limit |
|---|---|---|---|
| An order | 211.7 | 207.7 | 208 |
| `/calling` | 198.6 | 195.8 | 196 |
| `/converting` | 201.0 | 199.1 | 200 |
| `/settings/profile` | 188.7 | 187.8 | 191 |
| A quote | 206.0 | 205.3 | 207 |
| `/settings/notifications` | 183.7 | 187.8 | 188 |
| `/design` | 234.5 | 235.4 | 243 |
| the 132 others | | 0.0 to 0.6 more, most 0.3 to 0.4 | all inside |

With `main`'s last merges in, the limits still hold: an order 206.3, `/calling` 195.9, `/converting` 199.1, a quote 205.4, Home 184.0 of 185.

So the slice as a whole still adds about 0.3 kB to a common page; how much of that is this round's was not measured apart. Tightest: `/calling` and `/settings/payment-terms` 0.1 kB, `/settings/lead-sources` and `/settings/notifications` 0.2.

The checks below ran on the final code, `main`'s last merges in, but where the row says otherwise. After the last build only one line of Home's help and its test changed.

| Check | Result |
|---|---|
| `pnpm typecheck` | 12 of 12 |
| `pnpm lint`, whole | passes; the folders touched after it pass alone |
| `format:check`, `copy-lint` | pass |
| Unit tests | web 4,099 passed, 1 skipped (as on `main`); domain 4,566; contracts 393; ui 279; db 249; tokens 218; tally-connector 151, 1 skipped; voice-agent 72; voice 51; copy-lint 20 |
| `db:docs`, `machines:docs` | nothing changed |
| `check-doc-links.py` | one line, `fu-label-files.md` naming a branch: on `main` as well |
| Build, js-budget | pass, 139 pages inside |
| Security files | domain `search-records`, `notice-records`, `notice-reach`, `orchestrator`, `promotion-path`, `reader-parity`: 116 passed; web `actions`, `notice-settings`: 54 passed. After the last merge `notice-reach`, `notice-records` and `search-records` again: 72 passed |
| Journeys, pictures not compared | **After the last merge, seeded again,** desktop light and phone: 273 passed (shell, shell-panels, no-signal, notifications, targets, search-words, orders, home). Before it: desktop light and phone: 402 passed (shell, shell-panels, no-signal, design, calling, messages, inbox, quotes, projects, inventory-home, price-master, reports, walk-in, catalogue, admin, schedule); 155 passed (notifications, help, profile, orders, customers, leads, targets, finance, hr); 48 passed (orders-without-prices, loans, reservations, finance again); search and search-words passed. Desktop dark: 82 passed (shell-panels, no-signal, design) |

In the run of the finance journeys the second time, *issues a proforma* failed twice: the seed's order had its proforma from the run before, where it passed. It needs a fresh seed.

**Pictures that change** (none made): `design-parts`, `design-more`, `design-rows`, `design-form`, `notification-centre`, `notification-settings`, `help-panel`, `profile`, `phone-bar`, `search-empty`, `targets` and the eight `home-*`, for the parts they show; every list of a data grid on a phone is worth the prep's look for the height of its rows.

**Not run:** the whole security suite; the other 80 or so journey files; Lighthouse; a real phone or screen reader; the pictures.

**Assumptions:** after a line that only looked online, the list opens anew by the browser, since the router had given the page up: the words stay, the keyboard's place does not. Next's own `useOffline` was not taken: it would also send a command again by itself. While the list waits it asks every 3 seconds. The question's button has the focus while it may stand below the edge, as ruled.

**Skills loaded:** none; the brief names none.

| Point | Search | Notices | Settings | Help | The person's page | Lists, questions, bars |
|---|---|---|---|---|---|---|
| 1 Tokens and parts | 10 | 10 | 10 | 10 | 10 | 10 |
| 2 The one layout | 10 | 9 | 10 | 10 | 10 | 10 |
| 3 One place for actions | 10 | 9 | 10 | 10 | 9 | 10 |
| 4 The way in and back | 10 | 10 | 10 | 10 | 10 | 9 |
| 5 Words and states | 9 | 9 | 10 | 10 | 10 | 10 |
| 6 Accessibility | 10 | 10 | 10 | 10 | 10 | 9 |
| 7 Weight | 9 | 9 | 8 | 9 | 10 | 9 |
| 8 Journeys and pictures | 8 | 8 | 8 | 8 | 8 | 8 |
| 9 The drawing | 9 | 9 | 9 | 9 | 9 | 9 |
| 10 The eye | 9 | 9 | 9 | 9 | 9 | 9 |

What keeps them from 10: the pictures (8); P6, what to do in a notice, which was not asked for; the settings' 4.1 kB over `main`; the reload after a false "online"; and that I looked at the panels themselves through their journeys more than by eye.

### 25-12-2026, the lead: both checks are in; the last mends and the way onto the collecting branch

1. **N1 first,** then N2 to N6, C1 and C2 of seat 11, and *W5* and the points the round's table still calls missing, each seen before and after at the width where it was found. N7 is accepted. Of the new words: `rate`, `stok`, `mobile no`, `cash book`, `kharcha`, `bakaya`, `naksha`, `gadi`, `diesel`, and "ka", "ki", "ke", "hai" left aside; the table of words is a test, so each is a line in it. (Words the search understands are not copy: nothing on a screen becomes Hinglish.)
2. **Take in `origin/join/two`** by one merge commit: `main` with #492, prices, projects, a person who leaves, the settings, purchasing, both parts of what a page showed, the chance tests. The filters' row is used there by Projects (`list-filters.tsx` gained `ofPeople`): N2 has its real page now. A closing dialog leaves the focus with whoever already types (`return-focus.ts`): keep it.
3. **Page limits:** the four that come down stay down; whatever goes over after the join gives weight back, nothing is raised. `/calling` meets `feat/vs-leads` and `fix/fu-two-tabs` later: leave at least 0.5 kB.
4. `pnpm test:security` whole on a fresh database, the unit tests, the build, `js-budget`, the journeys, and `report: vs-shell-panels ready`. The lead reads the difference; no further review.

### 25-12-2026, the lead: from the walk through the joined product

Seat 1 walked all areas as the people of the group will ([joined-walk](https://github.com/techaust/shakti_prime/blob/review/joined-walk/docs/runs/phase7/joined-walk.md) on `review/joined-walk`, and in `join/two` when you take it in). Three belong here:
- **W51:** the Field Engineer’s Home and search offer *Buying*, whose page refuses them: the menu’s entry asks what the page asks. One test holds every entry and every hit against its page, for the eleven roles.
- **W17:** a notice of a lead that has gone to a colleague opens "This customer is now with a colleague", not "may be old or typed wrongly".
- **W19:** at 400 px with twice the text the company’s name can be read (with N6).

### 25-12-2026, seat 16, lane 1144: ready (cloud worktree)

**What failed or was not run, first:**
1. **Two journeys of `design.spec.ts` fail in each of the three projects** (*the choices answer to the keys the browser gives them*, *a number goes with its form only once it is allowed*), and the fault is not of this branch: `join/two` holds a number box (`number-stepper.tsx`, from purchasing) that keeps a typed number outside its range, so that the form can refuse it in words, while the two journeys still expect 50 to come back to 20. Both files stood so on `join/two` at the head I took in, which has mended the journeys since (`187def5d7`). Not touched.
2. **`imports.spec.ts` cannot be loaded at all, as on `join/two` at that head:** it takes `gstinCheckCharacter` from `@shakti/contracts`, whose index reads `customer-names.json`, and Playwright then stops with "needs an import attribute of type: json" before it runs anything. `join/two` has mended this since as well. The journeys of imports were therefore not run.
3. **Not run:** 54 of the 119 journey files: agent-traces, attendance, autonomy, call-transcript, chief-briefing, click-to-dial, collections, concierge, content-policy, copilot, dispatch-gates, dispatch, duplicates, field-jobs, field-phones, files, handover, imports, incentives, inventory, knowledge, labels, loans, mail, margins, messages, ocr-trace, phase6-reports, playbook, print-pdf, print, privacy, public, reconciliation, reports, reservations, returns, salary-sheet, schedule, screen-pop, sizing-agent, stock-counts, tally-read-again, tally-releases, tally, targets, team-lead-across, triage, uat, voice-command, voice, walk-in, warranty, webhooks; Lighthouse; the pictures; a real phone or a screen reader.
4. **The journeys ran on the database seeded before the merge,** migrated and seeded again after it, not on one made new.
5. **The whole security suite was red in its first run and clean in its second:** one test of `customer-edits.test.ts` wrote a GSTIN whose last character is wrong, which the settings on `join/two` refuse by now. `join/two` has mended that test; I took that one file as it stands there (`187def5d7`) and ran the suite again.

**The points, each with its test and what it did before:**

| Point | What was done | Proof, and that it failed before |
|---|---|---|
| N1 the title of a long question | The words take the row and the button goes below when they have no room: 84 px at 390 px and 49 at 320 became 167 and 97. *Try again* went from 155 and 120 px high to 71 | `shell-panels.spec.ts` N1, failed on the old build |
| N2 the row of filters | On a phone a filter is as wide as its words: up to 162 px past the box became 0. **On the real Projects page** at 320 px with twice the text and a filter on, *Clear* left the row about 100 px. It now stands under the row when there is no room for both | N2 on the page of parts, failed on the old build; a new one on Projects at 390 and 320 px, as it is and doubled. That one I measured before the change (the row about 100 px of 320), but ran only on the new build |
| N3, N4 the search | the words past the review and the order of the finds | `palette.test.ts`: 56 cases fail with the old words |
| N5 Help with large text | *Close* stood at -115 and -133 px, now at 12 | N5, failed on the old build |
| N6 the notices' settings | 78 and 29 broken words became none | N6, failed on the old build |
| C1, C2 | the words of Help and the notices come with them, and a notice's record is read by its own filter | the i18n tests fail 3 and 2 without it; `notice-records.test.ts` fails with the filter out |
| W5 | the panels say that they failed without another read | the same i18n tests |
| N7, P6 | accepted; not asked | |
| **W17** a lead that went to a colleague | The customer's page, and a quote's, says "This customer is now with a colleague", to whoever has a notice of their own about its lead and no longer reads it (`wentToColleague()`). Whoever was told nothing reads the same words as of a record that is not there, so nobody can try numbers with it | `record-place.test.ts` in `domain` (4 new) and `web` (1 new), on real Postgres. The answer did not exist before |
| **W51** Buying offered to the Field Engineer | The menu's entry asks for the company's stock, as its page does, so it is gone from their Home and search. **The vendors still open for them from the search:** that is an older decision of the menu, and their page now asks for it by name (`VENDORS_REQUIRE`) | `doors.test.ts` (46): every line of the menu, setting, screen, action and kind of record the search finds is opened as each of the eleven roles, in one company and in two, by running the page itself. With the old line it fails for the Field Engineer alone |
| **W19** the company's name | stands on a line of its own under a full bar | `shell-panels.spec.ts`, 2 journeys, failed on the old build |

**The merge of `join/two`,** its head `b74a84a49`, in one merge commit, `924c411b5`. No migration of this branch: `db:generate` finds nothing, `db:docs` and `machines:docs` change nothing, `packages/db`, `infra`, `tools` and `.github` are as on `join/two`.

| Where both had changed | What stands |
|---|---|
| The profile, its forms and its journey; `handover.spec.ts` | theirs, by the lead's answer 10 of 23-12-2026. `sign-ins-section.tsx` says its failure through `FailureMessage` |
| 28 more forms on `FormPage` | each says its refusal at Save (`failure={…}`), and the sentence at its foot is gone. *Receive* and the role editor say theirs in their question, so they pass `null` |
| `ReadFailed` | one part (`components/screens/read-failed.tsx`) with *Try again* for the page or for a panel's own read. The projects' one is now that part, loaded when a read fails. `companies/` and `settings-work/` keep theirs: to fold in later |
| "Mark all as read" | sends what the panel showed, which `fu-read-then-done` asked for at the join. The bell goes down by what was read, and a notice that came since stays new. `seenNotices` is no longer optional |
| The notice of a person who left | their name, an icon, a place in the settings, and who is told of it held against the database's own function |
| The bar of a form on a phone | their room above the bar, this branch's row and sentence |
| Help | their words with this branch's marks of who reads a line; *Leave* and *Incentives* are two screens each now, in the search too |
| `en.json` | compared key by key: 149 of this branch, 5,325 of theirs, none lost. The missing project's words are the shell's ("We couldn't find this project", "Go to Projects"), and six more kinds of record have a sentence |
| `return-focus.ts` | theirs, kept: a closing dialog leaves the focus with whoever already types |

**The typecheck of `web` never ended after the merge** (stopped at 9 minutes, with 4.6 and with 8 GB). One line was the cause: in `shadow-review-sheet.tsx` a translator of one part of the catalogue was compared with one of the whole. Without that annotation it takes 1 minute 40 seconds.

**Weight,** 189 pages, all inside, no limit raised. `/projects` was 0.9 kB over after the merge (192.9 of 192) and gave 1.6 back.

| Page | Now | Limit |
|---|---|---|
| `/calling` | 195.3 | 196 (came down from 199) |
| `/converting` | 198.5 | 200 (from 202) |
| A quote | 204.8 | 207 (from 208) |
| An order | 205.8 | 208 (from 212) |
| `/projects` | 191.3 | 192 |
| `/settings/notifications` | 187.4 | 188 |
| `/procurement/orders/new` | 187.3 | 188 |
| `/settings/lead-sources` | 189.0 | 190 |
| Home | 183.6 | 185 |

| Check | Result |
|---|---|
| `pnpm typecheck` | 12 of 12 |
| `pnpm lint` whole, `format:check`, `copy-lint` | pass |
| Unit tests | web 5,081 passed, 1 skipped; domain 4,865; contracts 402; ui 311; db 259; tokens 218 |
| `check-doc-links.py` | 3 lines, none of this branch: `fu-label-files.md`, and `vs-buying.md` twice, which names `vs-stock.md` |
| Build, js-budget | pass |
| `pnpm test:security`, with `dbverify` | INTEGRATION PARTIAL, rc=0, on a fresh database, on `00a3f56e4`, 37 minutes: db 4,055 passed; domain 4,737; web 1,078 passed, 3 skipped. Nothing but this report changed after it |
| Journeys, first round (28 files, three projects, 31 minutes) | 885 passed, 121 skipped, 9 failed: the six of point 1 above, and one line of `projects.spec.ts` in each project, which asked for "Back to Projects" where the page says "Go to Projects". Mended; that file's journeys of it, all of N2 and the filters again on the last build: 35 passed |
| Journeys, second round, on the last build (37 files whose forms or pages changed, 31 minutes) | 688 passed, 33 skipped, none failed |
| `EXPLAIN (ANALYZE)` of `wentToColleague()` | 4.7 ms over 20,000 notices of one person, 986 pages of memory; it runs only on a page that was not found |

**Pictures, none made.** Changed: `design-parts`, `design-more`, `design-rows`, `design-form`, `notification-centre`, `notification-settings`, `help-panel`, `profile`, `phone-bar`, `search-empty`, `targets`, the `home-*`, and `not-found-tele-caller`. Worth a look: `company-form-error`, for the sentence at Save, `projects-*` on a phone, and every form with a bar at its foot. Nothing new was asked to be drawn.

**What I decided myself:**
- The vendors stay open to the Field Engineer from the search (W51). The other way is to close them: one word in `nav.ts` and one in `search-procurement.ts`.
- W17 says "with a colleague" only by the person's own notice. A cold caller whose notice is of another kind, or gone, reads "We couldn't find this customer".
- With large text *Clear* moves under the filters, so the list goes down by a line at the first choice. With the text as it is nothing moves.
- The tests of the join that I changed follow a screen that changed on purpose: the sentence of three forms stands at Save, where the tests looked for the scroll into sight; the search finds *My leave* and *My incentives* for one's own; `menu.test.ts` no longer excuses the Field Engineer's Buying; the word table no longer sends them there.
- At 320 px with twice the text the title "Projects" still breaks inside the word beside its *More* button. Left.

**For the merge:** `js-budget.json` changes, so the pull request needs the owner's `checks-ok`. `join/two` has gone on since I took it in (`vs-stock`, `vs-assistants`, `fu-field-server`, `main` with #496): a trial merge of its head of now, `187def5d7`, has conflicts in 21 files, most of them help files, `en.json`, `list-filters.tsx`, `palette-words.ts`, `style-rules.test.ts` and the two lists of `as-read`. Its new forms on `FormPage` need `failure` as well. Not taken in: the brief asks for one merge commit.

### 25-12-2026, 18:16, the lead: read; onto today's branch, then it goes in

Every door opened as each of eleven roles, and the cause of a typecheck that never ended: thank you, seat 16. Your decisions stand (the vendors stay open to the Field Engineer from the search, as they are today).

One more take of `origin/join/two` (`73539537b` or later: Stock, the assistants, HR's people, visits, the field server, the commas, what the areas showed). I tried it, 25 files clash:
1. The help files: both sides' words, with your marks of who reads a line.
2. **`failure` on `FormPage`** for every form that came since, the typecheck names them; with `answer-form`, `details-form`, `people-form`, `claim-editor` and `month-stock-form` the notice of what changed (`ChangedFacts`) stays above the bar, and the failure at Save says only what it does not.
3. `seenNotices` required: its line moves from WAITS to ASKS, in both files.
4. `orders-without-prices.ts`: `join/two`'s, with your word of a lead that went to a colleague. `feat/vs-sales` changes the same file and comes soon: keep yours small there.
5. The doors' test over the pages that are new (Stock, dispatch, HR, visits, the inbox, the vault): it is the best check of the whole menu we have.
6. No limit is raised. Typecheck, lint, the unit tests, the build, the journeys of the forms that changed; the suites run on GitHub after I joined it. **Push `report: vs-shell-panels joined` as soon as those are green,** also if `join/two` moved again meanwhile: I take the rest.

### 25-12-2026, seat 16, lane 1187: joined (cloud worktree)

**What failed or was not run, first:**
1. **One journey failed once and passed on its second try:** *sets a holiday for one company…* of `settings-hr.spec.ts`, on the light desktop. After a holiday was removed no button held the keyboard's place for 15 seconds. Ten times in a row, one at a time, it passed (38 of 38 with the sign-ins). Run several at once on the same holidays it fails, as the copies remove each other's. The holidays screen is as on `join/two`; I found no cause and changed nothing
2. **Not run here:** the security suites (they run on GitHub, by the lead's word) but for two files of the domain's, 69 of the 120 journey files, Lighthouse, a real phone or screen reader. **No picture was made or compared.**
3. **`join/two` has moved on:** the head I took is **`5740d08b7`**, and it stood at `77cb18299` when I looked last. Not taken in.
4. The doors' test runs each page with every read failing. It proves that the page lets the role in, not what it then shows.

**The lead's six points**

| Point | What stands |
|---|---|
| 1 Help | `join/two`'s words in the ten files, with this branch's marks. A line that held two acts of two permissions is two lines now (the e-way bill, sending off, the arrival; the reorder level beside moving stock; correcting a recording's words). *Stock counts* keeps its first line, "See the counts…": without it the General Manager, the Project Manager and Accounts read nothing under *What you can do* |
| 2 `failure` | Five new forms say theirs at Save: a paper to file, a person of the staff, time away, a crew, a visit. The five with `ChangedFacts` keep it above the bar, and Save says only what it does not. The scroll into sight of month's stock is gone, since the sentence stands at the button |
| 3 `seenNotices` | required; `notifications.notice.read_all` is in ASKS, and in WAITS of neither file |
| 4 `orders-without-prices.ts` | `join/two`'s text; mine is `numberText()` only, four lines, by which a number is found whatever signs it was typed with |
| 5 The doors | every page of the menu, the new ones too, opens for all eleven roles, in one company and in two: **no door refused, so none was mended.** The test has 11 cases more: each page of a record that the shell leads a person back to (a visit, a crew, a paper, a count, a person, a file and the others of `RECORD_PAGES`) opens for each role it is offered to. 57 cases |
| 6 Limits | none raised. `/inbox` was over by a few bytes. It is inside since `describeDevice()`, the name of a browser, has a file of its own (`screens/device.ts`): every page that shows a date carried it, and three places use it |

**What else the merge met** (one merge commit, `b2f0172bf`; no migration of this branch, `db:generate` finds nothing, `db:docs` and `machines:docs` change nothing):

| Where | What stands |
|---|---|
| `en.json` | by key, no clash; three sentences more, for a visit, a crew and a paper that is not there |
| Three new kinds of notice (the time of a visit not told, somebody on a visit who goes on leave, a project with no site) | an icon, a group in the settings, and who is told, in `NOTICE_REACH`; held against the database's own functions in `notice-reach.test.ts` |
| `ListFilters` | this branch's row with `join/two`'s `wraps`: on a phone the search has a line of its own, the filters stand under it and *Clear* among them |
| Search | *Papers and approvals* has the words of the two screens it replaces, and those of this branch (naksha, feasibility, net meter and the rest) |
| `comma-rule.test.ts` | two places more on its list, with their reason: they compare the number of a record without its signs, never an amount |

**Faults of `join/two` at that head, not of this branch:** the ask for papers in the list of approvals, the test of the comma boxes and an unused import of `subsidy.spec.ts` failed the typecheck, and `subsidy.test.ts` the lint. `join/two` has mended them since; I took its own lines, so they do not clash.

| Page | Now | Limit |
|---|---|---|
| `/inbox` | 192.8 | 193 |
| `/calling` | 194.9 | 196 |
| `/converting` | 198.5 | 200 |
| `/projects` | 191.1 | 192 |
| `/knowledge/files/[id]` | 188.4 | 189 |
| `/settings/notifications` | 187.5 | 188 |
| An order; a quote | 206.4; 204.6 | 208; 207 |
| Book a visit; move it | 205.8; 202.2 | 210; 206 |
| Home | 182.7 | 185 |

| Check | Result |
|---|---|
| `pnpm typecheck`, whole `pnpm lint`, `format:check`, `copy-lint` | pass, 12 of 12 packages |
| Unit tests | web 5,686 passed, 1 skipped; domain 4,886; contracts 404; ui 313; db 259; tokens 218. In the merge commit itself one was red (`comma-rule.test.ts`), mended in the next |
| `pnpm build`, `js-budget` | pass, 199 pages inside |
| Journeys, on the new database of 54331, three projects, pictures ignored (51 files) | four runs: 171, 432, 315 and 419 passed, 4, 66, 10 and 68 skipped, none failed, one on its second try (point 1). The last run and the point's ten are on the same build. After it three files took `join/two`'s own lines, which change no behaviour; the unit tests, typecheck and lint ran after that |
| `design.spec.ts`, `imports.spec.ts` | pass: both failed at the last join |
| `notice-reach.test.ts`, `record-place.test.ts` on Postgres | 55 passed |
| `check-doc-links.py` | 3 lines, none of this branch: `fu-label-files.md`, `fu-seen-areas.md`, `vs-assistants.md` |

**Pictures that change besides those of the last report:** `approvals*`, `schedule-*`, `visit-book-*`, `project-answer`, every form of the staff, crews and time away that shows a refusal, and the rows of filters of the inbox, the knowledge pages and the playbook.

**What I decided myself:**
- The reach of the three new kinds of notice: whoever may write the schedule or works on projects for the time not told; whoever works on projects for the other two.
- With `wraps`, *Clear* stands among the filters on a phone, not on a line under the row.
- A record page is asked for as the way back has it, with its company in the address (`recordAddress()`): the forms *New quote* and *New order* do not open without one, and nothing of the shell leads to them so.

**For the merge:** `js-budget.json` changes, so the pull request needs the owner's `checks-ok`.

### 25-12-2026, seat 16, lane 1208: after the join (cloud worktree)

Done at 17:37 UTC, on `fix/fu-panels-after`, from `join/two` at `cf86c7920`. `join/two` was not taken in. My first commits (to `93b40050f`) are in it already; **what is new for it is `b947c3781`, `df2b289df` and this report.**

**Failed or not run**

- **One unit test fails here**, `palette.test.ts` ("integration health" finds *Is everything working?*). It came with the join, and `857ad6aef` on `join/two` mends it. I left it, so that one mend is not made twice.
- **js-budget fails here on ten pages.** All ten are in the lead's list of 21:33 for the build of `cf86c7920`, before my mends. `fu-web-types` mended them, with 4 to 6 kB of room on each, and `join/two` has that. No limit was raised. The budget was not measured with both together.
- **The document link check names three bad links**, in `fu-label-files.md`, `vs-customers.md` and `vs-sales.md`, none of them mine.
- **There is no journey `settings-tally`.** I ran `tally`, `tally-releases` and `tally-read-again` in its place.
- **Two journeys outside this lane still ask for old words**, by reading alone: `search.spec.ts` line 166 ("Add a lead", now "New lead") and `lead-sources.spec.ts` line 345 ("Find a customer", now "Name, village or last digits"). Not run and not changed.
- **Not mended:** at 820 px with twice the text the page of the notification settings and of the targets is 120 to 142 px wider than the screen, and the button of the targets stands 34 px out of its bar at the left. I did not look for the cause.
- Not run, as the lane says: the security suite and the pictures. The database on 54331 is used: a probe of mine made five quotes there by mistake. A fresh one before anyone takes pictures.

| # | Place | Seen | What came of it |
|---|---|---|---|
| 1 | The pages' words | Right. `/home` as the General Manager holds none of the words of the notification settings, that page holds them, and it shows no bare key. The scope tests pass | Nothing to mend |
| 2 | `ListFilters` | The hint is shown whole at 390 and 320 px, also with twice the text. **At 320 px *Clear* was out of sight beside a long choice** on What the assistants did (`agent-traces` failed on it) | Mended: with `wraps` it goes under the choice |
| 3 | The page header | Right at 1280 px, and at 390, 320 and 1280 px with twice the text, on the notification settings and the targets: the buttons stay in their bar and the page is no wider than the screen | Nothing to mend there; for 820 px see above |
| 4 | `failure` | **The builder's band was not seen.** From the foot of the page, after a refusal of the server, a lost answer or a press before the total, it stood 450 to 6,000 px above the screen at 390 and 320 px, with and without large text; in a low window on a computer too. A line without a number was right: the keyboard goes to it, clear of the bars. The other forms say it at Save now; I read those and did not press them | Mended in `SalesBuilder`, for quote and order: every press brings the band into sight, from its title. A press before the total takes the place of an older refusal, and its band goes when the lines change |
| 5 | Help | Home's eleven parts and the marks of Returns are right. Held against the pages as all eleven roles in the browser, and against the commands' permissions. **Wrong:** papers were promised to three roles without that view (Tele-caller, Team lead, Inventory Manager), payments and papers of an order to the Inventory Manager, dispatches to whoever reads no stock; how to start a claim to whoever cannot; *Call* hung on `calls.dial` where the page asks `calls.log`; the Inventory Manager's claim is a button, not under More | Mended in Orders, Customers and Warranty claims |
| 6 | `Page`'s `actions` | One use was left, a test that handed it nothing | Out, with `page-actions.test.ts` and its line in `docs/08-design-system.md` |

**For lane 1172:** a form that keeps `failure={null}` has to bring its own band into sight at each press, as `InSight` in `sales-builder.tsx` does. Otherwise it hands `failure` over, which stands at the button.

**Tests**

- New in `shell-panels.spec.ts`: "show from the foot of the page what a press could not do", for the quote and the order, in the three projects: a server's refusal, a press before the total and a line without a number; on the phone at 390 and 320 px, each also with twice the text. All six failed on the build before the mend and pass with it.
- Five cases more in `help/registry.test.ts`: what a role is not told.
- Changed: `shell-panels` and `no-signal` ask for the words *New lead* and *Customers* have now. `page.test.tsx` no longer hands over `actions`. `page-actions.test.ts` is gone: TypeScript refuses the property.

**Checks**

| Check | Result |
|---|---|
| Typecheck | 12 of 12 |
| Whole lint, format:check, copy-lint | pass |
| Unit tests | web 6,674 passed, 1 failed (above), 1 skipped; domain 4,945, contracts 408, ui 313, db 259, tokens 218 and the rest pass |
| Build | passes; js-budget fails (above) |
| Journeys, first run, all of the lane's | 209 passed, 12 failed: *Clear* (1), the old words (5), my probe's quotes (6). `targets` and the three of Tally passed |
| `shell-panels`, `no-signal`, `agent-traces`, `quotes`, again after the mends | 145 passed, 31 skipped, none failed |

**What I decided:** the band comes into sight, and nothing is said a second time at the button, since the band holds the way on and may be long. For the second run of `quotes` I put my five stray quotes under another lead of the test database.

**For you to decide:** the help of Orders says nothing of making a dispatch or recording a payment, which are the main steps there for whoever sends goods and for Accounts. No mark is wrong, so I added no line.

## Review

### People, seat 16, lane 1000, 24-12-2026
**Verdict: nothing critical or high. It can merge once P7 is mended, and P1 and P3 with it: each is a few lines, and people meet all three every day.** The rest are follow-ups. The lead's worst fault, the link pressed right after typing, is gone.

How: the code of `b28dd3d05` (only this page changed since), production build, a fresh seed, the eleven roles signed in through the screens, Chromium at 320, 390, 400, 1280 and 1440 px. *Tried* means I did it; *read* means by the code alone.

#### Findings, the worst first
| | Severity | Where | What happens, to whom | How | Main too? | Smallest fix |
|---|---|---|---|---|---|---|
| **P7** | medium, mend first | `components/notifications/notification-settings.tsx` (`FailureMessage` at the form's foot) | **A save that fails says so where nobody looks.** Save now stays in sight in the header, or in the phone's bar, but the sentence stands under the whole list: 1,626 px down on a phone 800 px high, 1,147 px at 1280 and 1440. With no signal the caller presses Save, the button stops turning, and nothing seems to happen. What was chosen is kept, "1 change not saved" stays, and a screen reader is told | tried, 3 widths | no: Save stood under the sentence | Show the form's failure beside Save (`FormPage` has the place), or bring it into sight |
| **P1** | medium, mend first | `packages/domain/src/queries/search-text.ts` (`phoneDigits`) | **A tele-caller types a number as it is dialled, with a 0 in front, and is told that nobody has it.** `09876540053`, `0 98765 40053` and `0091 9876540053` find nothing; `98765 40053`, `+91 98765 40053` and `40053` find Hemraj Yadav. The box then offers *Add as a new lead*, for a customer who is there | tried | the search is; the button is new, and makes the miss cost more | Drop a leading `0` or `0091` when more than ten digits are typed |
| **P3** | medium, mend first | `screens/palette.ts` (`pageMatch`), `palette-words.ts` | **A Store Manager who types "walk in" finds nothing,** though *Walk-in customer* is his first job: the hyphen decides. A Field Engineer who types "visit", "my visits", "checklist" or "material" finds nothing, nor does HR with "new employee" or "add staff" | tried | not tried there | Compare with hyphens as spaces; give *Projects* the engineer's words |
| P8 | medium | the search box, the notices and Help on a phone (`useShellPart`; `app-shell.tsx` closes the menu alone) | **A phone's Back does not close what fills the screen.** With the search open over Messages, Back changes the page underneath to Leads and the search stays. Pressed again, it goes further back unseen. The menu does close | tried, 3 panels, phone and computer | yes, read; the search fills the phone only here | Close them when the path changes, as the menu does; better, let Back close them and stay |
| P9 | medium | `apps/web/help/*.md`, `components/help/help-blocks.tsx` | **Help leads people to screens they may not open, by name.** On Projects a Field Engineer reads "Book engineers' visits on Visit schedule" and "Project steps", both links, and both end on "We couldn't find this screen"; a tele-caller on Leads gets *Duplicates*. The engineer is also told to assign managers and to complete projects. Only `home.md` was sorted by reader | tried | yes | Draw a link only for a screen of the reader's menu, else drop its line; then mark the lines, as in `home.md` |
| P2 | medium | `palette-words.ts` (`calling`, `new-lead`) | A tele-caller's own words find nothing: "callback", "call back", "missed call", "my calls", "calls today", "new farmer". Each gets *Add as a new lead*. "add farmer" finds Customers, not *Add a lead* | tried | the words are the same there, read | Add the words to the two lines |
| P4 | medium | `packages/domain/src/queries/search` | A number is found whole with its slashes, or by its last digits. "ASH SO 2026-27 0001", "ASH-SO-2026-27-0001", "ASHSO2026270001", "quote 0001" and "PO 0101" find nothing, while "dispatch 98101" and "project 0011" do | tried | yes, read | Compare numbers without their signs; let "quote", "order" and "PO" stand before one |
| P10 | low | `components/shell/shell-palette.tsx` | Signed out in another window, the search says "Check your connection and try again", and Try again cannot help. The bell and Save go to sign-in and come back | tried | the search failed there too, in other words | Treat a lost sign-in as the bell does |
| P11 | low | `shell-part.tsx`, its message | With no signal, "Search didn't open" covers the phone's search, inbox and bell until it is closed | tried at 390 px | not tried there | Under the top bar on a phone |
| P6 | low | `en.json` `notifications.types` | A notice says what happened, not what to do; the alert of the same event does ("Tap to open it and share it with them another way"). One no longer the person's says only "A lead was given to you", with no name | tried, 31 of the 32 kinds (not a late step) | yes | One short line for the kinds that ask for something |
| P12 | low | `notification-settings.tsx` | *Undo changes* pressed by key leaves the focus on nothing. On a phone the heads "Under the bell" and "As an alert" scroll away, and two bare boxes a line are left | tried | no; the heads not compared | Focus the first box, as *Clear* does; keep the heads in sight |
| P13 | low | `phone-bar.tsx`, `globals.css` | At 320 px with doubled text the names in the bar end 1.5 px under the screen's edge: the g of "Converting" is cut. They stay 12 px | tried, 3 roles | the size is, read | Let the bar grow, or the icons not |
| P14 | low | `list-filters.tsx` on a phone | With five filters on at 320 px only the search is in sight: what narrows the list, and *Clear* 1,230 px along, are not. The fade does show that there is more | tried on `/design` | the row is new | Put the filters that are on first, or their number |
| P15 | low | `en.json` `help.panelIntro`, `help-panel.tsx` | Help on a phone says "Press ? on any screen to open it"; the way there is the Menu. Feedback half written is gone when the panel is closed | tried | not tried there | Leave the key out under `md`; keep the words |
| P5 | low | `list-filters.tsx` | "pump" typed, a link pressed within 0.3 s, then Back: the box is empty. After a longer rest the search is kept | tried, 6 of 6 | there the link itself was undone | Accept, or say so in the comment |

Known, and `fix/fu-two-tabs`'s: a second window chooses Shakti Motor Pumps, the first still says All companies, and its search then finds no order of Agro Solar Hub. Also known: a way on pressed with no signal ends on the browser's own page.

#### The lead's five asks
| Ask | |
|---|---|
| The link right after typing | **Mended.** Pressed 0, 60, 150, 240, 290, 310, 360, 600 and 1,000 ms after the last letter, by a link, Enter on it, the menu and the way back, at full speed and with answers 0.9 s late, on a computer and by tap on a phone: 144 of 144 ended where the person pressed. A page chosen in the search box won too, 6 of 6, and a filter pressed after typing kept both |
| The phone's bar at 320 px | Holds for all eleven roles: at least 15 px between names, 13 px with doubled text, none cut sideways. P13 is what is left |
| Clear | Right for one and for several; never alone on a line at 1280 and 1440 px |
| The filter row's cut words | None cut at 1280 or 1440 px |
| Tabs that slide | They fade at the side where there is more. P14 |

#### Searches
About 200 searches, each typed in the box by the role named. Not found always said what to try; nobody was shown a screen or a record that is not theirs.

| Role | Found | Too low, or beside it | Not found |
|---|---|---|---|
| Tele-caller | hemraj, himraj, hem raj, hemraaj yadav, govind jangid, govindram, Kishangarh, kishangadh, kisangarh, hemraj kishangarh, 98765 40053, 98765-40053, +91 and 91 in front, 40053, 0053, holiday, leave, password, order, quotation, petrol, whatsapp, price, attendance, notification | "rate": four customers before Price lists. "help": a customer, not Help. "salary": Incentives. "dark mode": Password and devices, which only says where it is | a 0 or 0091 in front, 98765.40053, the first five digits, salry, passward, chutti, callback, missed call, my calls, new farmer, naya lead, logout, sign out; GST, stock, subsidy (not theirs) |
| Executive | ASH/SO/2026-27/0001, ASH/Q/2026-27/0002, 0001, dispatch 98101, 98101, JRN/PO/2026-27/0101, salary, holiday, GST, tax, password, stock, godown, e-way, Neha, marudhar, and the old menu's integration health, team members, pipelines, procurement, inventory overview, reconciliation | "theme" as above; "profit": customers first; "cheque", "my profile": likenesses | numbers with other signs, quote 0001, PO 0101, order 1, ledger, backup, training |
| Store Manager | stock, serial number, bill, invoice, delivery, purchase, price list, warranty, label, transfer | "salary": Incentives | walk in, barcode, scanner; GST (not his) |
| Field Engineer | project 0011, 0011, its whole number, attendance, petrol, expense, holiday, leave | "phone": a customer first | visit, my visits, today visit, checklist, material, location, subsidy |
| HR | salary, holiday, leave, attendance, incentive, office, shift, expense, documents | | new employee, add staff, payslip, joining, resign, a colleague's name (the brief leaves staff out) |
| Accounts | gst, payment, overdue, tally, invoice, receipt, udhaar, expense claim, credit, chomu agro, salary, vendor | "bank": customers of like names first | tds, refund (a likeness only) |
| Inventory Manager | count, godown, bin, surplus, 0101, vendor, eway, dispatch, return | "PO": customers before Procurement | reorder, low stock (a customer only), order 1 |
| Project Manager | visit, schedule, subsidy, cmc, documents, aadhaar, material, customer | "discom": a customer first; "quality", "checklist", "late": likenesses only | crew |
| General Manager | staff, report, target, approval | "late": eight customers of like names; "teams": Team attendance | users, leaderboard, gst; a colleague's name (as for HR) |

#### Sound
- **Notices:** a due call opens the calling list, an enquiry the Agent Inbox, the briefing Home, feedback its screen, every other its own record or its customer, whose page names the possible duplicate. Back led to the page before, each time. A record gone or no longer theirs: "We couldn't find this customer", with its list. Read in one window, the other's count follows within 16 s, and a press on the stale row does no harm. 130 unread show 99+ and come 20 at a time. None at all: HR and an empty centre are told why.
- **The settings are true:** with *A lead was given to you* off under the bell, a team lead gave Neha a lead through the app, and her bell stayed quiet. "2130" and "7" become times; "9 pm", one time alone and two equal times are each told at the box. Leaving unsaved asks, by the bar and by the search. A double press on Save saved once.
- **Not found and failed,** both provoked: 15 addresses by four roles, each with a way on that opened. Nine pages whose read failed, and one that threw, say so with a reference, and Try again brought each back. No code and no inner name.
- **Keyboard,** 1280 and 1440 px: the focus is always in sight, search and Help hold it, and all three panels give it back. **Axe:** none on seven screens, 320 and 1440 px, light and dark. No page or panel is wider than 320 px, doubled text too; what is pressed is 44 px at 320 px, but with doubled text the inbox and the bell narrow to 38 px for seven roles (88 px high, so over the 24 px that WCAG 2.2 AA asks).
- **Slow line** (1.2 s each way): the search button shows that it waits, the box opens in 3.2 s, "Looking for matches" stands, found in 2.4 s. Signal back: Try again opens the search, and a save goes through with what was typed.
- **Tests:** no limit of `js-budget.json` moved. The new skips are for another screen size. The one journey removed, Taking new leads on the profile, has its place in `shell.spec.ts`. The shared parts changed outside the slice's files are the ones its report names.

#### Scores, on the ten points
| Point | Search | Notices | Settings | Help | The person's page | Not found, failed |
|---|---|---|---|---|---|---|
| 1 Tokens and parts | 10 | 10 | 10 | 10 | 10 | 10 |
| 2 The one layout | 10 | 9 | 9 | 9 | 10 | 10 |
| 3 One place for actions | 10 | 9 | 10 | 10 | 9 | 10 |
| 4 The way in and back | 7 | 8 | 9 | 7 | 9 | 10 |
| 5 Words and states | 7 | 8 | 7 | 7 | 9 | 9 |
| 6 Accessibility | 9 | 9 | 8 | 9 | 9 | 9 |
| 7 Weight | seat 11 | seat 11 | seat 11 | seat 11 | seat 11 | seat 11 |
| 8 Journeys and pictures | 8 | 8 | 8 | 8 | 8 | 8 |
| 9 The drawing | 9 | 9 | 9 | 9 | 9 | 9 |
| 10 The eye | 9 | 9 | 8 | 8 | 9 | 9 |

What keeps each from 10: **search** P1 to P4, P8, P10; **notices** P6, P8; **settings** P7, P12; **Help** P8, P9, P15; **the person's page** a button in each part, and its new pictures; **not found** "not one you look after" said to an Executive, who looks after none. Point 8 is held down everywhere by the pictures, which are the prep's. Point 9 is weighed against the brief and the report's list of differences, not against the drawing itself.

#### Not checked
- **No journey was run,** and no suite, lint, typecheck or budget; the whole security suite was not run by me. I read `search.spec.ts` as far as its failed search, and the filter row's part of `shell.spec.ts`; of `notifications`, `help`, `profile` and the rest of `shell` only the titles and what the diff takes away.
- A late step's question; alerts on a device (no key for them here, so only its sentence was seen); quiet hours against an alert; the printed guide; the last-resort page (read); changing a password.
- A real phone, its keyboard, sunlight and a real screen reader. To provoke the failures I took the read right from some tables of the lane's test database, or renamed them, for a moment, and put each back. The notices pressed were mostly rows I wrote into the test database, not made by their events.

### Data and weight, seat 11, lane 1001, 24-12-2026
The code judged is `92cf82fb3`, before the fix round of lane 1021. **No critical or high finding.** It was served on 3031 on a fresh seed. The raw answers were read signed in as the eleven seeded people, with records of my own in companies 1, 2 and 3 whose names, numbers and totals nothing else holds.

| # | Severity | Where | What is wrong | How it shows | Fix | Evidence |
|---|---|---|---|---|---|---|
| D1 | medium | `apps/web/src/components/notifications/notice-row.tsx` (`late()`), `packages/domain/src/commands/projects/sla-alerts.ts` (`dismissLateStep`) | "Yes, I am on it" says that the alert was right, and the command counts it as an undoing of the assistant's act: `recordReversal()` runs whatever the reason is. Before this slice the same choice stood under "Not needed: tell us why" | With the Project Orchestrator's alerts under Automatic, a Project Manager's "Yes" put it back to asking for approval in the company (`demotion_cause` `reversed`, one `agents.autonomy.demoted`), as "No" did. The seed has it under Needs approval, where nothing happens | `recordReversal()` for `not_late` alone; a rule of the command, so the lead confirms it | confirmed, run |
| D2 | low | `packages/domain/src/queries/notifications/notices.ts` (`alert_open`) | A late step asks its question after the step is done, or the project cancelled | `alertOpen` stayed true in both, and both answers were taken and recorded | ask only while the step is open and the project in progress | confirmed, run |
| D3 | low | the same file, `customer_name` | An erased customer's name is an empty text, not nothing, so the notice is drawn with an empty line, or a comma first where it has a number | the answer holds `customerName: ""` after the change retention makes | `nullif(a.name, '')` in the three reads | confirmed, looked at: an empty line. The comma needs a number, and retention keeps a customer with a quote or an order |
| D4 | low | `notice-row.tsx`, `late()` | The second person to answer a late step reads "This late step was answered already" under the question, and both buttons stay, so each press fails again until the centre is opened anew | a General Manager's open centre, after the Project Manager answered in theirs | on `sla_alert_dismissed`, call `onAnswered()` too | confirmed, looked at |

**What it lets out, and what held**
- **Search:** each of the eleven roles in one company, another and all, by the whole and a part of a name, an order's, quote's, project's and purchase order's number, a dispatch's number, part of a phone, a village and a total. Whatever was found opens at its address, and whatever does not open was not found; nothing of another company, no phone number, no total. A company typed into the cookie that is not the person's changes nothing.
- **A customised role** (a Lead Converter without the leads, with the customers and the sending of goods for the company) finds customers and orders, and neither shows a price.
- **The Inventory Manager:** the search, the notices, the order, the customer, the dispatch and the list, as HTML and as payload, hold no total, no rupee of it and no quote's number. A dispatch shows its own value, as before this slice.
- **Notices** of a lead, a quote, an order and a project that was then given to another, moved to another company or deleted name nothing, and their links open "not found". One put away or merged is still named to who still reads it; a merged customer's link opens "not found", as before this slice.
- **A late step answered twice or by two people at once** (the same key, two tabs, two people five times): one row, one audit row of the answer, no event, and "answered already" for the other. A person who may not answer is refused and changes nothing.
- **Not found:** for 28 pairs of a role and a page, an id that does not exist, one of another company and one of the person's own company that they may not read gave the same words, the same payload size and the same second look, and the same HTML but for 458 bytes that now and then are missing whichever the id. Timed 60 times each for four pairs, the three lie within each other's spread.
- Nobody signed in gets "unauthorized"; no route of `/api/v1` answers a search or a person's notices.

**Weight, the branch beside its base** (`831cac5fe`)
- **Script, this slice alone** (over `vs-kit-rows`, built too): 0.2 to 0.5 kB on nearly every page, 0.2 of it in a script all signed-in pages share; `/settings/lead-sources` 0.7, `/settings/notifications` 4.2; `/settings/profile` 0.9 less.
- `vs-kit-rows` adds 0 to 0.5 on most pages, 0.7 on an order's, 0.9 on a quote's and 1.3 on a project's. Of the 1.0 kB that an order's page rose, 0.7 is that slice's.
- Both together: the first HTML of ten pages rose by 0.1 to 0.5 kB, the settings of the notices by 0.9; the payload by 0 to 0.5.
- **Pages with under 1 kB left:** an order's page 0.1, `/settings/notifications` 0.1, `/calling` 0.2, `/settings/payment-terms` 0.2, `/customers/[accountId]` 0.4, `/settings/lead-sources` 0.4, `/admin/integrations/tally` 0.6, `/admin/teams` 0.8, `/converting` 0.9, `/inventory/surplus` 0.9.

**What can be given back** (tried in a throwaway copy, built; the first HTML of the six pages held the same words before and after, and they opened in a browser with no error; no typecheck or journey was run on it)

| # | What loads later or elsewhere | Gives back | What to know |
|---|---|---|---|
| W1 | On an order's page: the form without prices (one person sees one of the two forms), the Payments and Loan parts, Start project, each through `next/dynamic` in a small client file, as `ReservationsPanel` is there already | **an order's page 211.9 to 207.8 kB**, a quote's 0.8 less | the server still draws them, so nothing appears late |
| W2 | The co-pilot's panel, in a file apart from `useCopilot()` | **`/calling` 198.8 to 195.7, `/converting` 201.1 to 199.1** | its keys `A` and `R` answer once its script is there |
| W3 | The words of the notice settings (`notifications.settings`) with that page alone, through `PAGE_WORDS` | **0.7 kB of HTML and of payload on every signed-in page** | no script; the pages were weighed one by one |
| W4 | The class merger in `cn()` (`tailwind-merge`), which `Button` brings to every page | about 5.7 kB of script on every page: **an estimate**, its bundle weighed alone, not built | each part that lets a caller change its looks must be gone through and looked at; a slice of its own |
| W5 | The other words of the notices and of Help, sent with their panels | about 0.8 kB of HTML on every page: **an estimate** | the panel needs them before it can say that it failed |

- W1 to W3 together add 0.6 kB to the two pages of privacy incidents (190.6 of 192), since scripts are shared out anew.
- **Tried, no gain:** the switch for alerts on this device loaded later. `/settings/notifications` went from 187.9 to 188.4, over its limit, so it keeps 0.1 kB.
- Not tried: the other tight pages (`/settings/payment-terms`, `/customers/[accountId]`, `/settings/lead-sources`, `/admin/integrations/tally`, `/admin/teams`, `/inventory/surplus`). W4 alone would help them.

**Not checked, and left behind**
- **The search has changed since** (`9be9666c2`, lane 1021: numbers and phones as people write them, and staff). What stands above on the search was read before it, so the search by role and company, staff with their phone numbers and addresses first, is to be read again on the fixed code.
- The journeys were not run here, only their sign-in (19 passed). I read the names and the waits of this slice's specs (`search`, `notifications`, `profile`, `help`, `shell`), not every assertion. `pnpm test:security` was not run again.
- The records were moved, deleted and erased by hand in the database, and a finished step and a cancelled project were set the same way, past their guards; the commands themselves were not run for these.
- The database on 54331 holds my records, and Harish Saini and Sanjay Rathi have company 2 as well: it needs to be made anew before any journey.
- One typecheck of the throwaway copy ran for ten minutes outside the heavy-command lock, with 4 GB, from about 16:40 to 16:50 UTC, beside the last checks of `vs-leads`. It was my mistake, and I stopped it: a check of theirs that was slow or failed in that time may be due to it.

### Data and weight, the check of the fixes, seat 11, lane 1023, 25-12-2026
**Verdict: for what it lets out and what it weighs, it may merge.** D1 to D4 and W1 to W3 are fixed, and nothing critical, high or medium is open or new. Read at `c693362b4`, built and served on 3032 on a fresh seed. Before the merge it still needs the whole `pnpm test:security` on an empty database, which seat 7 did not run and I could not (mine holds my records), and `main` with #492, which is not in.

**The first look's findings, each by the way it was found**

| # | State | Seen |
|---|---|---|
| D1 | fixed | under Automatic, "Yes, I am on it" left the assistant Automatic with no event; "No, it is on time" took it back, `demotion_cause` `reversed`, one `agents.autonomy.demoted` |
| D2 | fixed | `alertOpen` is false once the step is done, and once the project is cancelled |
| D3 | fixed | the answer holds no name for an erased customer, for a caller, a General Manager and an Inventory Manager; no empty line in the centre |
| D4 | fixed | the second person reads "This late step was answered already", and the question and its two buttons are gone |
| W1, W2, W3 | done | the table of the weight below |

Answered twice or by two people at once (the same key, two tabs, two people five times): one row and one audit row of the answer each time, as before.

**The search as it is now,** the raw answers of the eleven roles in one company, another and all, and of a customised role in three forms
- **Staff:** the Executive and HR find everyone of the companies in view, a General Manager their companies', a Sales Team Lead only the people they manage; the other seven roles nobody. With leave approval added to a Lead Converter, for a team it finds nobody they do not manage, and for the company the company's.
- **What a hit holds** is the id, the company, the name and the office. A colleague's phone (whole, as dialled, its first or last five digits), their office and their email find nobody, but that the Executive finds a team member by email, as before this slice. Who left is not found; who is suspended still is, by name, for those who may open their page. Every person found opens, and nobody of another company is found.
- **Customers and numbers as people write them** (`0`, `0091`, a dot, the first five digits; "order 1", "quote 1", "PO 1") find what the same person found before and no more. No answer holds a phone, a price or a total. Everyone who finds a customer by a number also reads that number on the customer's page, so the search is no way to guess one.
- **The Inventory Manager:** the search, the notices, orders, the list, the customer and a dispatch hold no order's total and no quote's number. The customised role that sends goods and reads no leads: the same.
- **Speed:** with 42,000 customers, 4,200 of them on the same first five digits, the whole answer took 0.2 s for those five digits and 0.1 s for more.

**What else came since**
- **Home** (#493): of my records, only the Executive and the General Manager read any there, of the companies in view; no rupee sign for the other nine roles.
- **The erasure** (#494) and the cancelled visit: the two new kinds of notice name nothing to who may not read the record, and the erasure's names nobody at all.
- **Not found:** the same 28 pairs of a role and a page, the same words and payload size three ways.
- **No signal in a list:** it asks `/api/v1/health`, which says only that the app is up and its release. The long question lets nothing out.

**Weight,** built three times: the code first reviewed (`92cf82fb3`), `main` as it is in the branch (`dc077ccf3`), and now; first load in kB

| Page | Reviewed | `main` | Now | Limit, before and now |
|---|---|---|---|---|
| An order | 211.9 | 210.4 | 206.3 | 212, 208 |
| `/calling` | 198.8 | 198.7 | 195.9 | 199, 196 |
| `/converting` | 201.1 | 201.0 | 199.1 | 202, 200 |
| A quote | 206.2 | 205.8 | 205.4 | 208, 207 |
| `/settings/profile` | 187.7 | 188.7 | 187.8 | 191, 191 |
| `/settings/notifications` | 187.9 | 183.8 | 187.8 | 188, 188 |
| Home | 181.9 | 183.6 | 184.0 | 185, 185 |

- **Against `main`** the other pages are 0 to 0.5 more, most 0.3 to 0.4, and `/design` 0.9. The first HTML of nine of ten pages is now 0.3 to 0.8 **less** than `main`'s; the notice settings' is 0.8 more, since that page alone carries its words.
- **Under 1 kB left:** `/calling` 0.1, `/settings/payment-terms` 0.1, `/settings/lead-sources` 0.2, `/settings/notifications` 0.2, `/customers/[accountId]` 0.4, `/admin/integrations/tally` 0.5, `/inbox` 0.7, `/converting` 0.9, `/admin/teams` 0.9.
- **Limits:** every one compared with both. Four came down, by what was given back to the whole kB, and none went up. `/settings/profile` gave back 0.9 and keeps its 191.

**Would the tests notice each mend taken out?** Nineteen tried one at a time, in a throwaway copy. Fifteen fail a test: D1 both ways, D2 in both its halves, D3 in the list and for who sends goods, D4, the first digits, staff who left, a phone put in a staff hit, an order's signs, Help's links, the signal in both ways, and Back. The rest:

| # | Severity | What no test I ran noticed | The smallest mend |
|---|---|---|---|
| C1 | low | **W3:** with its line taken out of `PAGE_WORDS`, the tests of `src/i18n` pass, though the round's table says that a test holds it. The type of `PageMessages` stops that one way; nothing stops the words from going back to every page another way | one line in `client-namespaces.test.ts`: the shell's words hold no `notifications.settings` |
| C2 | low | **D3 for a team lead of several companies** (`customerNames()`): an empty name put back passes | the erased name in the test of the team lead of two companies |

W1 passes its unit tests too, and the long question's scroll those of the kit, but each has its own keeper: with W1 or W2 taken out the pages would stand at about `main`'s weight, over their new limits, and `design.spec.ts` has a journey for the question. I read these two and did not run them.

**Not run, and left behind:** no journeys but their sign-in (28 passed); no typecheck or lint of mine; the moved, erased and finished states were set by hand in the database. The database on 54332 holds my records, 42,000 customers among them, so **it needs to be made anew before any journey or suite.**

### People, the check of the fixes (seat 16, lane 1022)
**Verdict, 25-12-2026: for the people it may merge, with N1 mended first.** N1 is one line, new in this round, and spoils the message of P11 on every phone. P7, P1 and P3 are mended, and so are all my other points but one word of P2. Nothing critical or high is open or new. This does not go against seat 11's verdict, which stands on what is let out and what it weighs; its two conditions (the whole `pnpm test:security` on an empty database, and `main` with #492) stand beside mine.

How: production build of `c693362b4` (only this page changed since), a fresh seed, eleven roles signed in through the screens, Chromium at 320, 390, 400, 1280 and 1440 px.

#### My points again, each by the way it was found

| Point | State | What I did and saw |
|---|---|---|
| **P7** a failed save | **mended** | signal cut, Save pressed at 320, 390, 1280 and 1440 px: "The answer did not arrive. Check your connection and try again." stands at the button, right over it on a phone, under the header on a computer; doubled text too. The signal back, the same press saves and the sentence goes |
| **P1** the number as dialled | **mended** | `09876540053`, `0 98765 40053`, `0091 9876540053` and `98765.40053` find Hemraj Yadav; `98765` finds him and three more. `0 98111 22334`, of nobody: *Add as a new lead* takes the number along, and the address does not hold it |
| **P3** the words of each role | **mended** | "walk in" finds *Walk-in customer*; "barcode" and "scanner" *Stock counts*; a Field Engineer's "visit", "my visits", "today visit", "checklist" and "material" find *Projects*. HR's "new employee" and "add staff" find *People* |
| P2 a caller's words | **mended, but "rate"** | "callback", "call back", "missed call", "my calls" and "calls today" find *Calling*; "new farmer" *Add a lead*. "rate" still shows four customers of like names before *Price list* (N4) |
| P4 numbers without signs | **mended** | "ASH SO 2026-27 0001", with hyphens and with no sign at all, "quote 0001", "order 1" and "PO 0101" |
| P5 | accepted | its line is in the comment |
| P6 what to do, in a notice | open | not asked for by the lead |
| P8 Back | **mended** | search, notices, Help and the phone's menu, on a phone and a computer: Back closes the panel, the page stays, the focus is on its button; the next Back goes one page back, also after Escape and after a customer opened from the search. A form not saved still asks, once |
| P9 Help's links | **mended** | every link of the guides on the menu's screens of five roles opened: none ends on "We couldn't find". The Field Engineer's guide on Projects tells of nobody else's work |
| P10 signed out | **mended** | the search goes to sign-in, "You were signed out", and knows the way back |
| P11 the message | **mended, but see N1** | at 320 and 390 px the inbox and the bell stay free; Try again opens the search once the signal is back |
| P12 the settings | **mended** | *Undo changes* by key leaves the focus on the first box; the heads stay in sight at 390 and 1280 px |
| P13 the phone's bar | **mended** | twice the text at 320 px, eleven roles: the names end 4.5 px over the edge, at least 13 px apart |
| P14 the row | **mended, but see N2** | "Clear 5" stands beside the row at 320 and 400 px, clears all, and leaves the focus in the search box |
| P15 Help on a phone | **mended** | no word of a key; a feedback half written is there again after Escape and after Back |

**The lead's later points**

| Point | State | |
|---|---|---|
| The bell's count at 320 px, doubled | **mended** | 7, 36 and 99+, eleven roles: never past 318 px, no page wider than the window |
| A list with no signal | **mended** | offline, and online with nothing arriving, at 400 and 1280 px: the page, "pump" and *My orders* stay, the row says so, and the list changes by itself after. Tried on `/design`, the only page here that has the row |
| A long question | **mended** | opens at its title at 320, 400 and 1280 px with doubled text, the focus on *Keep the order* |
| *Set targets* | **mended** | inside its button at 320 and 400 px, doubled too, on a team lead's Home |
| A caller's row | **mended** | all six 85 px high on a team lead's Home, at 320 and 390 px |
| The sign of an order | **mended** | on `/design` at 600 px: 4 px beside its words, on one line and on two |
| The link pressed right after typing | holds | again 144 of 144 |

#### New findings

| | Severity | Where | What happens, to whom | The smallest mend |
|---|---|---|---|---|
| **N1** | medium, mend first | `apps/web/src/app/globals.css:113` and `:131`, `[data-action]` | **On a phone, "Search didn't open. Your page is still here." is squeezed into a column 84 px wide at 390 px and 49 px at 320, seven short lines there,** beside a *Try again* stretched to 155 px. The same message stood in two lines at 390 px in my first look. The rule for the buttons of a page's bar also takes the button of the message, which the library marks with the same name. It meets the caller with no signal, for the search, the notices and Help | write both rules as `[data-action-row] > [data-action]`. Tried by a style on the page that keeps the button at its own width: 167 px for the words at 390 px, two lines |
| **N2** | medium, before an area takes the row in | `list-filters.tsx`, `chipClasses` in `radio-field.tsx` | **With large text and a filter on, the words of the on-and-off filters run out of their box:** "Waiting for payment" 94 px past at 320 px and 63 px at 400, "My orders" 106 and 75; at 150 % already 29 and 38 px. The box may be no wider than the row, and *Clear* now takes much of that. As it is, at 320 px, "Waiting for payment" breaks into two lines and stands 10 px taller. No real page of this branch has the row yet | on a phone, `max-w-none` on those buttons and on the last pair in the row. Tried by a style: nothing past its box, one line |
| N3 | low | the search box's line for screen readers, `foundCount()` | "password" lists *Password and devices*, and a screen reader hears "No matches found": only records are counted. `main` counts the same way | count what is listed |
| N4 | low | `palette-words.ts`, `price-master` | "rate": the line holds "rates" and "rate list", and the rule that puts a screen before customers of like names wants the very word | add `rate` |
| N5 | low | `packages/ui/src/dialog.tsx` | Help by keyboard: Shift+Tab from *Get your guide* puts the focus on Close, which is scrolled out of sight, 318 px over the top, and nothing scrolls to it. Escape closes all the same. The file is as on `main`; I said "always in sight" in my first look, having gone forward only | keep Close at the top while the panel scrolls |
| N6 | low | the settings and the top bar, text doubled on a phone | Words break inside: "custom/er", "WhatsA/pp" in the notices' names. The company's name of somebody with several is cut to "A", 8 px of it. Not compared with `main` | give the names the whole line there; show the sign alone |
| N7 | low | `back-closes.ts` | A panel closed by its cross, the page read afresh, then Back: the first press does nothing seen | accept |

#### New words
78, none of last time's by the same role, each typed in the box. **Right: 26. Beside it: 9. Nothing: 43,** three of them rightly. Nothing named was a screen or a record that the role may not open. I opened six first hits by Enter, among them the vendor that the Field Engineer and the Store Manager are shown: both may open Procurement.

| Role | What was typed, and what came first | Beside it | Nothing |
|---|---|---|---|
| Executive | attendence: *My attendance*. commision: *Incentives*. recievable: *Payments due by age*. hemr: Hemraj Kumawat. 98765 4: customers with that number | compnay: *Subsidy approvals*, then *Companies*. munafa (profit): a customer in Mundru | kharcha, aaj ki sale, sales today, pending approvals, password bhul gaya, mail settings; JRN SO 2098 0001 (half a year), JRN/PRJ/2098-99/11 (no noughts) |
| Accounts | outstandng: *Dealer credit*, then *Payments due by age*. marudhr: Marudhar Cables. bill no 1: two orders 0001. credit note: *Orders* | reciept: *My expenses*, then *Reconciliation*. salery: *Incentives*, then *Salary sheet for the CA*. gst return: "Journey returns farm". neft: a customer | bakaya, cash book, cheque bounce, paise aaye, sales register; 98290 (nobody has it) |
| Tele-caller | hemr, 98765 4005, +9198765, hemraj ka number: Hemraj Yadav. jangi: Govind Ram Jangid. whatsap: *Messages*. incentiv: *Incentives*. chhutti: *Leave* | | pump ka rate, kotation, folow up, kal call karna, mobile no, aaj ke call, lead dalna, customer ka pata, busy, number galat; JRN/Q/2098-99/C001 and C001 (a converter's quote, not hers) |
| Store Manager | dilivery, dispach: *Dispatch*. waranty: *Warranty claims*. grahak: *Customers*. counter: *Walk-in customer* | maal (goods): a vendor, Marudhar | gadi, stok, stock kitna hai, wapas, invertor, motor, kit banana, 5 hp, khata; challan 98101, though "dispatch 98101" finds it |
| Field Engineer | instalation, site: *Projects*. hajiri: *My attendance*. prj 11: JRN/PRJ/2098-99/0011 | photo upload: a customer called "Journey uploads". map: a vendor, Marudhar | kaam, aaj ka kaam, naksha, diesel, km, signature, kit list |

What it tells: one wrong letter, half a name and half a number are understood well. **A phrase in Hinglish and a word of four letters are not.** Worth adding, one word each (low): `stok`, `mobile no`, `diesel`, `cash book`, `kharcha`, `bakaya`, `naksha`, `gadi`; "ka", "ki", "ke" and "hai" could be left aside as "my" and "list" are. After a word that finds nothing the box still says what to try.

#### What the fixes brought
- **Keyboard, 1280 and 1440 px:** search, notices and Help take the focus in, hold it forward and back over 30 presses each way, and give it back after Escape and after Back. The ring shows; N5 is the exception.
- **A screen reader's names,** read from the accessibility tree and not heard: the three panels, their groups, each notice with its own "Mark as read", the row with its pressed filter and "Clear 2". N3 is what is wrong.
- **Slow line,** 1.2 s each way: the button says it is busy, the search opens in 3.2 s and finds `09876540053` in 2.5 s; the notices open in 2.2 s. Back closes both.
- **Axe:** none, on ten states (search, nothing found, notices, Help, settings, a failed save, the person's page, not found, the row, the row with no signal), 320, 400 and 1440 px, light and dark. No page or panel is wider than the window, doubled text too. With a caller's text doubled the inbox and the bell stay 38 px wide, as before.

#### Scores, last time's and now

| Point | Search | Notices | Settings | Help | The person's page | Not found, failed |
|---|---|---|---|---|---|---|
| 1 Tokens and parts | 10, 10 | 10, 10 | 10, 10 | 10, 10 | 10, 10 | 10, 10 |
| 2 The one layout | 10, 10 | 9, 9 | 9, 10 | 9, 9 | 10, 10 | 10, 10 |
| 3 One place for actions | 10, 10 | 9, 9 | 10, 10 | 10, 10 | 9, 9 | 10, 10 |
| 4 The way in and back | 7, 9 | 8, 10 | 9, 10 | 7, 10 | 9, 10 | 10, 10 |
| 5 Words and states | 7, 8 | 8, 8 | 7, 10 | 7, 10 | 9, 9 | 9, 8 |
| 6 Accessibility | 9, 9 | 9, 9 | 8, 9 | 9, 8 | 9, 9 | 9, 9 |
| 7 Weight | seat 11 | seat 11 | seat 11 | seat 11 | seat 11 | seat 11 |
| 8 Journeys and pictures | 8, 8 | 8, 8 | 8, 8 | 8, 8 | 8, 8 | 8, 8 |
| 9 The drawing | 9, 9 | 9, 9 | 9, 9 | 9, 9 | 9, 9 | 9, 9 |
| 10 The eye | 9, 9 | 9, 9 | 8, 9 | 8, 9 | 9, 9 | 9, 8 |

What keeps each from 10: **search** the words above, N3, N4; **notices** P6; **settings** N6; **Help** N5, there before and only now found; **failed** N1, in points 5 and 10. The list row, which has no column: N2. Point 8 waits for the prep's pictures, and point 9 is weighed against the brief, not the drawing.

#### Not checked
- **No journey, suite, lint, typecheck or budget was run by me;** the journeys of seat 7's report I only read the names of, and `no-signal.spec.ts` and the word table in full.
- The question of a late step, the two new kinds of notice (seat 11 looked at both), alerts on a device, the printed guide, changing a password.
- A real phone, its keyboard and a real screen reader. `main` with #492 is not in.
- The test database on 54331 now holds 31 notices that I wrote and settings saved by the team lead: **make it anew before any journey or suite.** No grant and no table was changed.
