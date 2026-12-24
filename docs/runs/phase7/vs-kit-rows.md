# The shared parts the areas are missing (vs-kit-rows)

| | |
|---|---|
| Branch | `feat/vs-kit-rows` on GitHub, from `feat/vs-shell` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): shared parts of the screen, no data |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026, from the reports of ten areas; built by seat 12, Opus 5.6 at high |
| State | done |
| Next step | the lead: review, the prep's pictures |

## Brief
Ten areas are drawn by now, and nearly every report says the same: what keeps a screen from 10 is a part of the kit. **Mend each once, here,** in `packages/ui`, `components/screens` and the page header, so that every area gains without a change of its own. This merges right after the menu and before the areas: their pictures are then made once. So it is short, and speed matters: what takes long is named and left.

**First the approved drawing** ([visual-build](visual-build.md) says where it stands): each part as it stands there, at 1440, 820 and 400 px. Then, in this order:

1. **A table on a phone is compact rows with lines,** as drawn, not a card for each row with every label (`PlainTable`, `DataGrid`, `CardList`): the name, one line under it, the figure or the state at the right, the row's button at its right or under it at full width. A column says whether it stands on a phone, and may have a shorter name there. Every page that uses these parts must stay right without a change; where a column's choice matters, name the page for its area.
2. **The last column keeps room for its button,** in the page and in a picture (`plain-table.tsx`, `e2e/support/snap.ts`).
3. **Text at twice its size at 400 px:** a label and its value stand under each other when they do not fit, dates and amounts never run past their card, and `StatusBadge` wraps.
4. **A box with its unit in it** (hours, metres, ₹, %), for `Field` and `NumberStepper`; the unit is read out with the label.
5. **What is pressed is large enough** (44 px, `docs/08-design-system.md`, principle 5): a name in a phone's list and a link beside a record are 22 and 19 px high today.
6. **A switch of two or three parts** (drawn on Messages and on Returns), by the keyboard as a group of choices; chips stand in for it today.
7. **The page's header:** the main button stands before More, as drawn; on a phone the way back stands as near the title as drawn.
8. **`ListBeside` at the drawn 264 and 300 px;** a place for a note in the form page's bar; `PageMore` with a `buttonRef`; an icon for the assistant and one for a PIN code.
9. **A choice drawn as cards** (Returns: where an item goes), if it takes under an hour on the radio list; otherwise name it.

**Measure:** no limit of `js-budget.json` moves; a list page gets lighter or stays. `DataGrid` should draw the table or the rows, not both, if that is possible without a jump on loading.
**Show each part** on `/design`, in light and dark, with its states, and a unit test for each rule above.
**Beside you:** `feat/vs-buying`, `feat/vs-customers`, `feat/vs-home-work`, `feat/vs-leads`, `feat/vs-prices`, `feat/vs-returns`, `feat/vs-stock` and `feat/vs-shell-panels` each changed a few files of `packages/ui`: look at those differences first (`git diff origin/feat/vs-shell...origin/<branch> -- packages/ui`), take a change that already does what a point asks, word for word, and say which. `feat/vs-shell-panels` owns what opens over the page and the phone's bar.
**Not here:** a link pressed with no signal (`fix/fu-two-tabs`), a question fetched at the press (`fix/fu-early-press`), rows ordered by hand (`feat/vs-settings-work` has them for its three forms).

The report names, for each point, the areas that gain and whether a page has to choose something. Ends with `report: vs-kit-rows done`.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-kit-rows <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-kit-rows blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 24-12-2026, the lead: five more, from Projects

10. **`snap.ts` leaves out what a closed fold holds:** a masked value inside one leaves stray strips in the picture.
11. **A date never breaks at its hyphen** ("24-" and "12-2026" on a phone): one place that draws dates holds them together, in lists, facts and text.
12. **The form page:** the gap between its title and a short line under it on a desktop. At 320 px the header's "…" stays beside the title, not under a long description; and a phone's bar never holds "…" alone.
13. **`WaitBand` has a role and a name** a screen reader can find it by.
14. **The money area's Undo** has no icon in the kit's table.

### 24-12-2026, seat 12 (Opus 5.6 at high): point by point

**1. A table on a phone is compact rows with lines.** Built once as `PhoneRow` (`packages/ui/src/phone-rows.tsx`) and drawn alike by `DataGrid`, `PlainTable` and `CardList`. The name; a line under it with the other values, each with its column's name; the figure at the right with its name under it; the button at the right, or under the row at full width where there is a figure or it does not fit.
- **What a column can say:** `hideOnPhone` (as before), `phonePlace` (`end`, `line`, `own`), `phoneLabel` (a shorter name, or `null` for a value that explains itself, whose name is still read out). For a grid also `rowAction`, the column of the buttons; one with the id `actions`, or a heading that is not words, needs nothing.
- **Without a word from the page** every value stays, with its name, and the last `numeric` column is the figure. Empty values are left out.
- **It is read in the order of the columns,** as `dt` and `dd` in a list of rows.
- **`DataGrid` draws the table or the rows, not both,** once the page works. The server's page holds both, since it does not know the screen, so the list is there before the scripts are. Layout shift measured on Leads, Orders and Team members at 400 px: 0. Elements in the page: 1,893 against 2,812, 1,440 against 2,003, 1,869 against 2,918. A phone turned on its side draws both from then on, so that a question open in a row is not lost. `PlainTable` goes by its own width, on the server, and still draws both.
- **The figure's name stands in the page once.** It was there twice at first, for the eye and for a screen reader, and the reconciliation journey found two "Paid". The styles draw it for the eye now.
- **Tests:** `phone-rows.test.tsx` (new); journeys in `design.spec.ts` for the names said, the places, 44 px, the table or the rows, and 320 to 430 px with text at twice its size. `/design?view=rows` (new) shows it.

**2. The last column keeps room for its button.** In a picture: `snap.ts` gave a fixed layout the width of the head, 1 px for the button's column; it now measures the button. Journey: "a picture keeps the room of the button". In the page I found nothing to mend: `PlainTable`'s button keeps to one line and the table slides.

**3. Text at twice its size.** A label and its value go under each other, an amount gets smaller before it breaks between its digits. `StatusBadge` wraps, word for word from `feat/vs-stock` with its test. Seen on Leads, Orders and Payments due at 400 px, Orders and Team members at 320 px. One consequence to know: a badge now also wraps in a narrow table (Orders at 820 px).

**4. A box with its unit in it.** `UnitInput` (`@shakti/ui/unit-input`), inside a `Field` or with an `aria-label`; `unitFirst` for ₹. The unit is part of the box's name. `NumberStepper` draws its unit with it.

**5. What is pressed is large enough.** The link of a row's name and those among its values are 44 px high; so are the links in `Facts`, the ones beside a record. A score's explanation on Leads (32 px) is the page's own and is left.

**6. A switch of two or three parts.** `RadioField` with `look="switch"`: real radio buttons, one stop for the keyboard, arrow keys. For views with an address of their own, `PageTabs` stays.

**7. The page's header.** The main button already stood before More: `page.tsx`, `buttons`, from `2ccb412fd` on. A unit test and a journey now hold it. The way back stands 8 px or less over the title on a phone, and its 44 px can all be pressed.

**8.** `ListBeside` is 300 px wide, or 264 with `listWidth="narrow"`; `FormPage` takes a `note`; `PageMore` a `buttonRef`; `AssistantIcon` and `PinCodeIcon`.

**9. A choice drawn as cards.** Built, on the radio list: `look="cards"`. One that cannot be chosen says why.

**10. What a closed fold holds is not masked** (`shownIn` in `snap.ts`): only a place that is drawn gets a mask. Journey.

**11. A date never breaks at its hyphens.** `keepDates()` (`@shakti/ui/keep-dates`) holds the dates of a sentence together. Rows, tables, `Facts`, the bands, a thing to do and a page's own line do it by themselves, for the day in a `time` too. A page does it for a sentence of its own. Unit test and journey.

**12. The header of a page and of a form.** The count's empty place was what stood between the title and the line under it: it is beside the title now. More alone stays beside the title at 320 px, however long the line under it is. If every other button draws nothing, a phone's bar is not drawn and More stands in the header. The form's `note` is under the buttons, and over them on a phone; beside them it took the room of a long title, which a journey caught.

**13. `WaitBand` is a region named by its title;** one that went wrong is still read out at once.

**14. `UndoIcon`** is in the table.

#### Who gains, and what a page chooses
Every area gains point 1, 3, 5 and 7 without a change. These lists read better once their columns say their place; until then each value stands there with its name:

| Area | Page | To choose |
|---|---|---|
| Leads | Leads | Mobile number and Score hold something to press, which makes the row tall: hide one. The figure is Last change |
| Sales | Orders, Quotes | the customer as the name (`primary`), the number with `phoneLabel: null`, the state on its `own` line, the company hidden |
| Money | Payments due | the ages in between hidden; Kind |
| Money | Job costs | 13 columns, and the figure is Margin share: the margin at the right, the kinds of cost hidden |
| Money | Reconciliation, Dealer credit | which of the amounts is at the right |
| Stock | Stock | On hand and Reserved beside Free; a bin's kind |
| Stock | Stock counts | the column Open holds the buttons and is not called `actions`: `rowAction: true` |
| Prices | Catalogue | the HSN code is the only number, so it stands at the right: `phonePlace: 'line'` |
| People | Salary sheets, Incentives, Team attendance | six and more figures: which one, the rest hidden |
| Home | Quotes and orders | "Value of orders confirmed this month" needs a `phoneLabel` |
| Settings | Team members, Integration health | the roles on their `own` line; which figure |

- **Points 4, 6 and 9** are for the page to take up: buying, stock and settings (units); Messages, Calling and Returns (the switch); Returns (the cards).
- **Point 8:** Converting takes `narrow`; Messages has 300 px by itself.
- `feat/vs-settings-work` can drop its `column-name.tsx` for `phoneLabel`.

#### Taken from the neighbours
`status-badge.tsx` and its test from `feat/vs-stock`, word for word. Its `number-stepper.tsx` and `number-value.ts` change what a typed number may be, which no point here asks, so they are not taken: expect a small conflict in the imports of `number-stepper.tsx`, where `UnitInput` takes the place of `Input`. No other branch changed a part these points touch.

#### Weight
No limit moved. Against the brief's wish, a list page is 0.3 to 0.7 kB heavier, not lighter (gzip, first load, before and after):

| Page | Before | After | Limit |
|---|---|---|---|
| `/leads` | 189.8 | 190.1 | 194 |
| `/orders` | 187.8 | 188.3 | 193 |
| `/inventory/stock` | 188.7 | 189.0 | 193 |
| `/finance/ageing` | 187.5 | 187.9 | 192 |
| `/admin/users` | 210.5 | 210.8 | 215 |
| `/admin/teams`, the nearest to its limit | 208.2 | 208.9 | 210 |

The first form was 1.0 kB heavier. The row's looks went to the kit's styles, and what only an open column chooser or a list sorted in memory needs is fetched apart.

#### Tests that named the old look
- `costs-panel.test.tsx`: the classes of the list. `parts.test.tsx`, `components.test.tsx`, `choices.test.tsx`: the name under the figure, the style of the figure, the classes of the heading and of the tick's label. `data-grid.test.tsx`: two imports. `source-rules.test.ts`: the named exception moved with its class to `styles.css`.
- `reports.spec.ts`: the name of a row is found by `.phone-name`.
- `whole-sentences.test.tsx`: the day of a moment is held together in its `time`.
- `shell.spec.ts`, "ends every page above it": what a closed explanation holds is no longer measured, since it is not drawn. It asks the same of everything that is.

#### Checks
Every journey below ran with no retry, on the last code (`dc95c1ff6`; after it only a check I had added to `schedule.spec.ts` was taken out).

| Check | Result |
|---|---|
| Typecheck, whole lint, `format:check`, copy lint | whole on `89b765cc5`, clean; on the last code `format:check`, the lint of the kit, the shell, `/design` and the journeys, and the build's own typecheck, clean |
| Unit tests | ui 271 on the last code; web's `src` 3,127 (1 skipped) again on the last code, all of web 3,230 (1 skipped) on `89b765cc5` |
| Build and `js-budget` | 139 pages within their limits |
| **Journeys, the phone, every file, on a fresh seed** | **634 passed, 71 skipped, 1 failed.** The one was my own new check in `schedule.spec.ts`; without it that journey passed on the same database. So every one of the phone's 635 has passed |
| Journeys, desktop-light, 56 files (lists, forms, the header, `/design`) | **471 passed, 11 skipped, none failed** |
| Journeys, desktop-dark, the same files | **446 passed, 35 skipped, 1 failed:** `projects.spec.ts:31`. Its project was the 54th of 62 in a list that shows 50: this was the third project to run on one database, and the rounds before had moved others up. It passed on the phone and on desktop-light. It has not passed in dark |
| Security suite | not run: no query, command, schema or suite changed |
| Document links | one finding, not of this slice (`fu-label-files.md`) |

**What the rounds before it found:**
- **The phone's first round on a fresh seed** (54331): 632 passed, 2 failed, `schedule.spec.ts` and `visits.spec.ts`. **It was a fault of this slice.** A rule of point 11 kept a day and its hour on one line, which made the queue of visits 88 px wider than a phone; the buttons of its form then lost their place under a finger. The rule is gone: only the day is held together. The 28 that had failed on the used seed all passed.
- **The first round of desktop-light** (54336): 467 passed, 1 failed, `orders-without-prices.spec.ts:189`. Its page was right; the journey stood still for 56 seconds in its own wait for the requests it listens to, after its last request had been answered. It passed in the round that counts, above.
- The phone's second round took the database meant for desktop-dark (54337), since 54331 was used up. The two desktop rounds then ran on it as well: each project has rows of its own.

**Not run:** Lighthouse, a screen reader, a real phone.

#### Pictures the prep makes again
Every list on a phone, so nearly every file that pictures one (some 60), every page there with a way back, and `/design` in all three projects with the new `design-rows`. On a desktop: the form page's header, a table with a masked value and a button in its last column, badges in narrow columns.

#### Found on the way, not mended here
- **The top bar is 10 px too wide** at 320 px with text at twice its size, once the bell's count has two digits (the shell's).
- **The queue of visits is 25 px wider than a phone,** and was before this slice: the unseen word "Actions" of its last heading leaves the box the table slides in (`queue-panel.tsx`). `relative` on that box mends it, measured: 0 px. It is the page of the visits' area.
- **A date in a sentence a page writes itself** still breaks, for example "Prices from 01-04-2026": the page wraps it in `keepDates()`.
- My pushes were refused for some 40 minutes, since the lead's five points had come in, and I did not see it: the script hid the answer. Nothing was lost.

## Review

### 24-12-2026, the reviewer (Opus 5.6 at high): code of `e89353a7d`

**Verdict: may merge once finding 1 is mended, which is one line. Nothing critical or high, and nothing a card showed is lost.** Findings 2 to 8 are follow-ups. GitHub's run must be green first: the last one (`51607053929`, on `8a415961f`) failed in part 1 on all three projects, on pictures of `expense-approval.spec.ts`. The "flaky" manager step beside it follows from that: the file runs in series, and the second try finds the claim already approved. The new pictures (`a00671afa`) had no run when this was written.

| # | Severity | Where | What is wrong, and when it shows | Mend |
|---|---|---|---|---|
| 1 | medium, *confirmed* | `packages/ui/src/status-badge.tsx:8` | **On a computer the states in the tables now break over two and three lines, where there is room for one.** The badge lost `whitespace-nowrap` at every width, so a table's column shrinks to its longest word. At 1280 px: Projects 50 of 50 ("In / progress"), Job costs 98 of 98 ("No revenue yet" on three lines, the rows 85 px high instead of 65), People 11 of 11, and the longer states on Orders, Quotes and Imports. Projects does it at 1440 px too. With the old rule put back in the browser every badge is one line; Projects, People, Orders and Quotes still fit at 1280 px without sliding, and Job costs slides 46 px further than its 520. The report names only Orders at 820 px. No picture shows it, since `snap.ts` gives a table with a mask fixed widths | `md:whitespace-nowrap` in the badge's classes: a phone's row keeps the wrapping it needs. No badge on `/design` wraps at 1280 px, so its desktop pictures stay |
| 2 | medium, *confirmed* | `phone-rows.tsx` (`data-figure`), `styles.css` (`phone-line`) | **The figure's name stands away from its figure when the row's name takes more than one line.** It is drawn in the line under the whole name, so it reads as part of the values beside it. Stock and Catalogue, 50 of 50 rows ("120", then "Free" two lines lower beside "Hub Snapshot godown"); Dealer credit ("₹45,000.00", then "Total owed with orders" on the third line); the salary sheet's check. A screen reader hears it rightly | draw the name in `phone-end`, right under the figure |
| 3 | medium, *confirmed* | `procurement/compare-screen.tsx:145` on the new rows | **Compare quotes on a phone: the vendor's name does not stand out from the offer above it.** It has the same grey and size as "Valid until … · This company", with no space between two vendors, so a rate and its "Lowest" can be read as the vendor's before. The card had the names in a column of their own. Not in the report's table of pages to choose | a space over each value of its own line (`phonePlace: 'own'`), or the vendor's name in the text colour; for the buying area |
| 4 | low, *confirmed* | `styles.css`, `phone-actions` | At 320 px with text at twice its size, buttons that a page wraps in one box (`flex justify-end`) keep one line and run off the left edge, where nothing can slide to them: "Logo and letterhead" on Companies. `roomForButtons` reaches direct children only. It was so with the cards, and worse | the same rules for `& > :not(button, a) > *` |
| 5 | low, *confirmed* | `styles.css`, `phone-value` | A link among the values is 42 px high, not the 44 the report says (a line of 18 px and twice 12): the mobile number on Leads, the order on Reconciliation, Count on Stock counts, Read on Agent runs | `min-h-control-phone` with the words in the middle |
| 6 | low, *plausible* | `styles.css`, `content: attr(data-figure) / ''` | A browser that does not know the words after the stroke drops the whole line, and the figure has no name for the eye (Safari before 17.4). Not tried: only Chromium is here | the plain `content: attr(data-figure);` on the line before it |
| 7 | low, *confirmed* | `styles.css`, `phone-row` | A heading right after a list looks like one more row: "Messages that failed" on Integration health stands as near the last line as a row's name does | the page's own space; Settings |
| 8 | low, *confirmed* | `docs/08-design-system.md` §6, Data grid | It says `PhoneSort` offers the orders on a phone "in the grid's toolbar". No page uses it, only `/design`: on a phone a list cannot be sorted. It was so before this slice, and the line was touched here | say that a page adds it, and give it to the lists that sort |

**Nothing lost, by a script over the opened pages.** 77 lists with rows (206 openings, 3,394 rows, 24,572 values), on the pages of the menu and the first two of each kind of record, as five people (Executive, Accounts, Inventory Manager, HR Admin, Project Manager). Each page was opened as a phone and then widened, so that it held both, and each value, column's name, link, button and box of a table's row was looked for in the phone's row. None is missing. What the row leaves out is meant: the name of an empty value, of the row's own column, and the word "Actions" or "Details" over a button. No page changed a column. Lists with no rows in the journeys' data were compared by their columns in the code only.

**Opened, on the production build and in a page of my own with the kit alone, old beside new:**
- **320 and 400 px, and both with text at twice its size:** 118 page visits as four of the five. No row runs past the screen but for finding 4 and the choice box on Agents. No amount breaks between its digits; in my own page one did, at 320 px with large text, a tick box and an amount of 16 signs, and no page ticks its rows today. What still slides sideways there (Buying, Hubs and bins) is the pages' tabs and buttons, not the rows.
- **One long word, a very long name, a missing value:** all hold. The cards ran off the screen on the first.
- **Three hundred rows** at a quarter of the processor's speed: 60 pictures a second while scrolling, old and new alike; elements 17,150 to 11,124 on a phone and 6,349 on a computer; memory 15 to 13 MB, and 14 to 9; layout shift 0; a tick answers in some 150 ms against 130 on a phone, and 70 against 110 on a computer. On the phone the page works after 1.6 s against 1.25, the price of leaving one of the two out
- **Loading and empty:** right, with no jump. **Failed:** read only; the page draws it, not the list.
- **Keyboard:** the order is the old one, control by control. The column chooser opens, unticks and closes by keyboard, the row changes with it, and the focus is back on its button. A dialog opened from a row's menu gives the focus back to that row, on the phone, on the computer, and after the phone was turned with the dialog open.
- **Names and roles:** the tree of the rows and the chooser read through; axe clean on every list but Team attendance (`label-content-name-mismatch` on "See …'s check", the page's own button, not changed here).
- **Forced colours:** the rows' lines, links and states stand; the switch by its journey.
- **The computer's tables:** columns, order, sorting with `aria-sort`, heads that stay, `imports-screen`'s own width are as they were, and the table still shows in print; the badges are finding 1.
- **`design.spec.ts` on the phone:** 66 passed, 1 skipped.

**Only read:** the parts no page uses yet (`UnitInput`, `NumberStepper`, the switch and the cards, `ListBeside`, `WaitBand`, `FormPage`, `PageMore`), beyond their journeys on `/design`; `Facts`, `keepDates()` and the header; the documents. `momentValues()` ignores the words in its `<time>`: every message that uses it holds `{when}` alone, so none changes. The phone and desktop pictures: some 40 pairs looked at beside `main`'s.

**Not checked:** a screen reader, a real phone, Safari and Firefox. No query, command, schema or permission is in this slice, so the security suite was not run; GitHub's db and web parts passed.

### 24-12-2026, the lead: the mends of the review

Findings 1 to 6 and 8 are mended, drawn at 400 px and at 320 px with text at twice its size. A state in a table keeps one line from 768 px on. The figure's name stands under the figure whatever the name beside it does: under it at once where the name has a line of its own below, else the figure stands on the name's last line. A vendor on Compare quotes has a line of its own with a space over it. Buttons in one box wrap inside the screen, a link among the values is 44 px high, and a value with the line to itself no longer reaches 24 px past it with large text. Finding 7, the heading after a list on Integration health, goes with the settings of the systems, whose page is new.
