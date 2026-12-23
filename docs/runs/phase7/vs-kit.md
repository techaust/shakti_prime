# The shared parts of the visual build (vs-kit)

| | |
|---|---|
| Branch | `feat/vs-kit` on GitHub, from `main` |
| Runs on | seat 18 of the push from 23-12-2026 (seats protocol v2.2), in the cloud |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): every screen stands on these parts |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built on seat 18, Opus 5.6 at high |
| State | built, reviewed, fixed (findings 2 to 16) and prepped on the queue of pull request 454; waits for its pull request |
| Next step | the lead: takes today's `main` and opens the pull request; `vs-kit-more` takes this branch; `feat/vs-kit-looks` goes to `vs-shell` |

## Brief
The owner approved the design on 23-12-2026. This slice builds what every later one uses: the colours, and the parts the kit lacks. Read `visual-build.md` first (`git show origin/docs/design-approved:docs/runs/phase7/visual-build.md` until it is on `main`), [the design system](../../08-design-system.md) whole, the audit `field-system` in `docs/14-reviews/2026-12-ux-audit/`, and the drawing's `kit.css`, `app.js` and `pages/system.js` with the report of the lane `system`. **Needs:** nothing unmerged.

**No screen changes its layout here.** The new parts are used by `/design` alone, so that this merges fast and the slices after it build on it.

1. **Tokens** (`packages/tokens`): the ground behind the menu and the top bar (light only; dark has it), the five chart colours of the drawing in both themes and the high-contrast ones, and the sun, for the day line alone. The generator, the contrast check and the typed export for the field app cover them. A test holds what the drawing's check found: neighbours far enough apart for full and for red-green colour-blind sight, by the numbers on the drawing's page.
2. **The parts the kit lacks** (audit S2), each accessible, themed, with its tests and every state on `/design`, taking its words from the caller: page tabs with counts; the band that says what a record waits for; a section with its heading and link; a label-and-value list; a figure with its comparison; a list of things to do with one button a row; a menu of More actions; a question before a serious action, with a reason box when asked; a tick box, radio buttons and a switch from the tokens; a filter that is on or off; a number with minus and plus; a plain table with its phone form; a line chart and a bar chart that draw to their own width, name their lines and carry a table; the day line, sideways for a page and downward for a phone; an empty state and a failed state with their one button; loading shapes for a list, a record, a form and a board. A part that exists already is extended, never doubled: list in the report what you extended.
3. **The type roles are used, not Tailwind's sizes** (S7) in `packages/ui`, so that a phone's 15 px holds; the rule that fails on the wrong class covers `packages/ui` now and `apps/web` area by area later, by a list of folders still to come.
4. **Icons:** one per thing and one size per place, as the drawing's icons page has them, in one table that the menu and the parts share. The three calendars and the two icons of Stock the lane `system` found are settled there.
5. **`/design` shows the system** for the people who build, under its address only: it leaves the staff menu and Home (S16).
6. **The design system's document** says all this as it now is: §2, §3, §4, §6, in single targeted lines, and §5 only where it speaks of parts built here.

**Weight:** the parts are imported one by one; a page that uses none gets none of them. The charts, More, the question and the day line load where they are used. No limit rises.

**Early check:** point 1, and the list of parts with each one's props and where the kit already has something, before the parts are built.

**Files owned:** `packages/tokens`, `packages/ui`, `apps/web/src/app/(bos)/design`, the `design` entry of `nav.ts`, `docs/08-design-system.md`.

**Do not touch:** the shell (fu-shell-search, then vs-shell); any other screen; `js-budget.json` (fu-page-weight lowers it now); `data-grid.tsx` beyond its phone form and sorting on a phone (fu-page-weight changes how its Columns menu loads: take that in when it merges).

**Review checklist:** every part by keyboard and by screen reader names; right in light, dark, higher contrast, at 320 px and with text at twice its size; no page heavier; no colour alone carries a meaning; nothing invented on `/design` beyond what §11.1 rule 3 allows.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-kit <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-kit blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### Early check, 23-12-2026, seat 18, in the cloud
Point 1 is built with its tests. The parts of point 2 are listed below and not built. Three questions stand at the end; none stops the parts that do not depend on it.

#### 1. The tokens, as built
| Token | Light | Dark | Light, high contrast | Dark, high contrast |
|---|---|---|---|---|
| `ground` | `#F4F4F7` | `#08090A`, the base | `#F4F4F7` | `#08090A` |
| `chart-1` | `#5E6AD2` | `#7C86EA` | as light | as dark |
| `chart-2` | `#E07A1F` | `#D97B22` | `#B75C00` | as dark |
| `chart-3` | `#0E9384` | `#1FA08F` | `#008476` | as dark |
| `chart-4` | `#A67C00` | `#B98B14` | `#956F00` | as dark |
| `chart-5` | `#C4407F` | `#D65A95` | as light | as dark |
| `sun` | `#F2A61C` | `#F2A61C` | `#A06A00` | `#F2A61C` |

- **Files:** `packages/tokens/src/generate.ts` (the ground), `tokens.ts` (the chart colours, the sun, `chartColors`), `distance.ts` (new: how far apart two colours look), `contrast.ts`, the generated `tokens.css` and `tailwind.css`; `docs/08-design-system.md` §2.2, §2.4 and §2.5.
- **The high-contrast values are the generator's own:** each hue is moved until it reaches 4.5:1. I measured them; they keep the distances, so no value was chosen by hand.
- **The field app** gets every new token through `colors` and `resolve()`, which its theme already reads; no file of it changed.
- **The distance test** (`chart-colors.test.ts`) gives the drawing's own numbers for the closest neighbours: 17.4 light and 18.3 dark for full sight, 11.8 and 12.6 for red-green colour-blind sight. In light at high contrast they are 16.2 and 11.2. The least accepted is 15 and 8. The first three colours pass in any order in all four variants; the third and fifth, and the second and fourth, do not, so the chart parts always write the names.
- **The sun** is 2.05:1 on white, under the 3:1 of a sign that stands alone. It keeps the drawing's value because the day line says the hour in words beside it; at high contrast it reaches 4.5:1. Two source tests refuse it anywhere but `packages/ui/src/day-line.tsx`.
- **`/design`** shows the new colours, five chart bars and the new contrast pairs. Its word lists did not change.

**What looks different on a screen:** `/design`, and the pump curve on a catalogue item, in dark only (`chart-1` was `#5E6AD2` there). `chart-6` is gone; nothing used it. The prep remakes those pictures.

**For `vs-shell`:** on the ground a box needs a white fill of its own, since `border-strong` is 2.93:1 there, and `theme-color` in `app/layout.tsx` should follow the ground once the top bar stands on it.

#### 2. The parts to build, with their props
Every word comes from the caller, already final. "Loads" says whether a page gets it at once or only when used. All are plain files in `packages/ui/src`; the two charts and the day line get their own entry in the package's `exports`, as `password-input` has.

| Part (file) | Props | The kit today | Loads |
|---|---|---|---|
| `PageTabs`, `PageTab` (`page-tabs`) | `PageTabs`: `label`, children. `PageTab`: `current`, `count?`, `urgentText?` ("4 need you", read out beside the red count), `asChild` for the app's link | New | At once |
| `WaitBand` (`wait-band`) | `tone`: `you`, `others` or `failed`; `title`, `detail?`, `who?` ("An Executive decides"), `action?` | New; `failed` is read out as an alert | At once |
| `Section` (`section`) | `title`, `note?`, `link?`, `level?` (2 or 3), children | New | At once |
| `Facts` (`facts`) | `items`: `CardField[]`, `layout?`: `line` or `stacked` | Extends `CardList`: one type, and its cards then draw their lines with it | At once |
| `Figure`, `Figures` (`figure`) | `label`, `value`, then `comparison` with `sense` (`better`, `worse`, `same`) or `action`: the type asks for one of the two | New; an arrow and the words say it, not the colour | At once |
| `TodoList`, `TodoItem` (`todo-list`) | `TodoList`: `label`. `TodoItem`: `icon`, `title`, `detail?`, `lateText?`, `action?` (one) | New | At once |
| `MoreMenu` (`more-menu`) | `label`, `items`: `id`, `label`, `icon?`, `onSelect` or `href`, `serious?`, `unavailableBecause?` | Extends `DropdownMenu`, whose item gets a serious look; serious ones always come last, under a line | The button at once, the menu on pointer, focus or press |
| `Question` (`question`) | `open`, `onOpenChange`, `title`, `detail`, `confirmLabel`, `keepLabel`, `serious?`, `pending?`, `error?`, `onConfirm(reason)`, `reason?` (`label`, `helper?`, `required`, `maxLength`, `missingText`), `returnFocusTo?` | Extends `Dialog`, with the `alertdialog` role and focus first on the button that keeps things as they are | When opened |
| `Checkbox`, `CheckField` (`checkbox`) | The native input's own; `CheckField` adds `label`, `detail?`, `error?` | New; `DataGrid`'s tick boxes take it, with a 24 px target and 44 px on a phone | At once |
| `RadioField` (`radio-field`) | `legend`, `name`, `value`, `onValueChange`, `options`: `value`, `label`, `detail?`; `look?`: `list` or `chips`; `error?` | New | At once |
| `Switch` (`switch`) | `label`, `detail?`, `checked`, `onCheckedChange`, `pending?` | New | At once |
| `FilterToggle` (`filter-toggle`) | `on`, `onChange`, children, `count?` | New; a tick shows it is on, so it never looks like the main button | At once |
| `NumberStepper` (`number-stepper`) | `value`, `onValueChange`, `min?`, `max?`, `step?`, `unit?`, `lessLabel`, `moreLabel` | Extends `Input`, inside a `Field` | At once |
| `PlainTable` (`plain-table`) | `caption`, `columns`: `id`, `header`, `cell`, `align?`, `numeric?`, `primary?`, `hideOnPhone?`; `rows`, `rowKey`, `actions?`, `foot?` | Extends `CardList`, which is its phone form; the columns are `DataGrid`'s own, less sorting | At once; no script of its own |
| `LineChart` (`line-chart`) | `caption`, `summary` (the figures in words), `steps` (the names along the foot), `lines`: 1 to 3 of `name`, `points` (`value`, `text`); `before?`, one grey line; `tableLabel` | New | Its own entry |
| `BarChart` (`bar-chart`) | `caption`, `summary`, `bars`: `name`, `value`, `text`, `before?`; `tableLabel` | New | Its own entry |
| `DayLine` (`day-line`) | `label`, `from`, `to`, `now?` with `nowText`, `lanes`: `id`, `name`, `items` (`id`, `text`, `from`, `to`, `state`, `stateText`, `timeText`, `href?`); `emptyText` | New; lanes side by side from `md`, one list down the hours on a phone | Its own entry |
| `EmptyState` (`empty-state`) | Adds `title?`; `message`, `action?`, `icon?` stay | Extended; without a title it looks as it does now | At once |
| `FailedState` (`failed-state`) | `title`, `detail`, `retryLabel`, `onRetry`, `pending?`, `reference?` | New, on `EmptyState`'s layout | At once |
| `ListSkeleton`, `RecordSkeleton`, `FormSkeleton`, `BoardSkeleton` (`skeletons`) | `label` ("Getting your calls"), and `rows?`, `fields?` or `columns?` | Extends `Skeleton`; the web app's `ScreenSkeleton` can stand on the first | At once |
| `DataGrid` on a phone | `phoneSort?`: `label` and the names of its orders | Extended: a box above the cards sorts them (S10) | At once |
| Icons (`icons`) | One name per thing, such as `StockIcon`; sizes `menu` 18 and `inline` 16 | New; single exports, so a page loads only the ones it draws | At once |

- **No package is missing:** the tick box, radio buttons and switch are the browser's own controls, drawn from the tokens.
- **`fu-page-weight`** changes how the grid's Columns menu loads and gives `cn()` a table of the classes in use. `MoreMenu` should share its way of loading, and new classes may need adding to that table: I take both in when it merges.
- **Icons, as I propose to settle them:** Stock, area and screen, `Boxes`; items `Package`; Visit schedule `CalendarRange`; Leave `TreePalm`; Attendance `UserRoundCheck`. So only one of the three keeps a calendar.

#### 3. Tests and checks
| Check | Result |
|---|---|
| New tests | 59: 12 for the chart colours, 47 contrast cases (44 pairs, 3 for the ground and the sun); and 4 for where the sun may stand (3 in `packages/ui`, 1 in `web`). The old check that no two chart colours are equal, 4 cases, is now part of the stricter one |
| `@shakti/tokens` | 4 files, 201 passed |
| `@shakti/ui` | 12 files, 113 passed |
| `web`, all unit tests | 229 files, 1,748 passed, 1 skipped (none of mine); run before a last change of one type import in the page of `/design` |
| `@shakti/field` | 25 suites, 151 passed |
| `pnpm typecheck` | 12 tasks, all passed |
| ESLint on the folders touched; `pnpm format:check` | Clean |
| `pnpm build`, `js-budget` | Passed; 137 pages within their limits, `/design` 245.3 of 246 kB |
| The journey of `/design`, on a fresh seed, in light, dark and phone | Its axe check passes in all three. Its picture check fails in all three, as it must until the pictures are remade: the page is longer by the new rows. I looked at the new light and dark pictures |
| `check-doc-links.py` | One line: this run file is not listed in the index `docs/runs/phase7/readme.md` or in `visual-build.md`, which are the lead's |
| `test:security`, `copy-lint` | Not run: no schema, command, query or copy changed |

- **One tool fault, repaired as the runbook says:** the first `pnpm typecheck` stopped with "Exec format error" (pnpm's own install was cut short). `repair_pnpm_self_install` ([hybrid](../../runbooks/hybrid.md)) mended it, and every check above ran after it or did not need it.
- **`/design` is 0.7 kB under its limit,** so the new parts load on that page as they are scrolled to, or it waits for `fu-page-weight`, whose early check expects to free 14 kB there. No limit rises.
- **Skills loaded:** `dataviz` (its colour check gave the same numbers as the new test) and `vercel-composition-patterns`.

#### 4. Questions for the lead
1. **Corners and three type sizes.** The drawing also changes the corners (4, 6, 8, 12 become 5, 7, 12, 16), the page title on a phone (22 / 28) and adds a figure (26 / 32) and a question (18 / 26). The brief names none of them. I propose to take all of them in this slice, in one commit: the parts are drawn with them, and changing them later remakes every picture again. Without an answer I add only the figure's size, which no role of today fits.
2. **Pictures on a phone.** Point 3 makes the kit's labels, small buttons and table text 15 px on a phone in place of 14, on every screen. That is what the brief asks, but it touches almost every phone picture. Is it right to remake them here, or should the commit wait for `vs-shell`, which remakes them anyway? I propose here.
3. **The menu's icons.** One table for the menu and the parts means changing the `icon` of the entries in `nav.ts`, and only the `design` entry is this slice's. I propose that I make the table and change those icons in `nav.ts` here (the pictures mask the menu, so none moves), unless `vs-shell` rewrites that list first.

#### Assumptions
- A chart colour is a colour of its own, no longer another name for a status colour. `rose` stays, for the fourth company's dot, until `vs-shell` takes the dots away.
- "The period before" is drawn in `text-subtle`; it needs no token.
- Some dark greys of the drawing (`muted`, `subtle`, `surface-3`, `accent-text`) differ by a shade from the app's. The drawing marks as new only the ground, the sun and the chart colours, so the app's greys stay.
- The button that confirms a serious question keeps today's filled red `danger`; the drawing shows red words. The words of the button stay the same either way.
- `apps/web/src/design/contrast-pairs.ts` and one case in `apps/web/src/style-rules.test.ts` were changed though the brief does not list them: the first serves `/design` alone, the second is the rule of point 3's kind for the web app.

### Done, 23-12-2026, seat 18, in the cloud
Points 1 to 4 and 6 are built, and point 5 but for the menu. The one commit with the looks that change shared pictures is on **`feat/vs-kit-looks`**, cut from this branch's last commit.

#### 1. What was built
Every part takes its words from the caller and has its own entry in the package (`@shakti/ui/day-line`); none is in the kit's index, so no page gets one it does not import. *Plain* means markup with no script, fit for a server component or a public page.

| Part | File in `packages/ui/src` | Changed from the early check's list |
|---|---|---|
| Page tabs | `page-tabs.tsx` (*plain*) | |
| Band for what a record waits for; notice band (went wrong, done, plain) | `wait-band.tsx`, `notice-band.tsx`, one look in `band.tsx` (*plain*) | The notice band is the lead's addition |
| Section, facts, figures, things to do | `section.tsx`, `facts.tsx`, `figure.tsx`, `todo-list.tsx` (*plain*) | |
| Line of steps | `step-line.tsx` (*plain*) | New: vs-leads and vs-projects both ask for it |
| Plain table | `plain-table.tsx` (*plain*) | |
| Line chart, bar chart | `line-chart.tsx`, `bar-chart.tsx`, `chart-scale.ts` (*plain*) | The bar chart is itself the table, so `nameLabel` and `valueLabel` took the place of `tableLabel`. The line chart also takes `tickText` and `stepLabel` |
| Day line | `day-line.tsx`, `day-line-layout.ts` (*plain*) | Drawn by a server with no script, for the landing page. Each lane takes `more?` ("and 3 more"), the hours' names come in `hours`, and `linkAs?` gives the app's own link |
| More | `more-menu.tsx`, `deferred-menu.tsx` | Also `failed`, the words for when its code did not load, `linkAs?` and `buttonRef?`. `deferred-menu.tsx` is the same file, letter for letter, as `feat/fu-page-weight` has, so the two merge without a clash |
| Question | `question.tsx`, `question-dialog.tsx` | Also `failed`. Focus goes back to what opened it by itself; `returnFocusTo` is only for one opened from a menu |
| Tick box, radio buttons, switch, filter, number | `checkbox.tsx`, `radio-field.tsx`, `switch.tsx`, `filter-toggle.tsx`, `number-stepper.tsx`, `number-value.ts` | `RadioField` with `look="chips"` is the choice of a period, which vs-home, vs-insight and vs-money ask for |
| Failed state; loading shapes | `failed-state.tsx`, `skeletons.tsx` (the shapes *plain*) | `FailedState` takes `onRetry` or a link as `action`, for pages where trying again cannot help |
| Sorting a grid on a phone | `phone-sort.tsx` | A part for the grid's `toolbar`, not a new prop of the grid |
| Icons | `icons.ts` | As settled in the early check; a test refuses one drawing for two things |

**Extended, not doubled:** `EmptyState` (a title), `Dialog` (its cross can be left out), `Button` (keeps an `aria-disabled` its caller gives), `DataGrid` (a card's tick box can be pressed 44 px each way, drawn where it was), and every file of the kit from Tailwind's sizes to the type roles. The figure's size (26 / 32) is a token.

**The rule on sizes** covers `packages/ui` now. In `apps/web` it holds everywhere but in the 56 folders and files listed as `TYPE_ROLES_TO_COME` in `style-rules.test.ts`; one that has no such class left must come off the list.

**`/design`** has two views: "Colours, sizes and controls" as before, and "Shared parts" (`/design?view=parts`) with every part in every state in the four themes, and the line of steps and the day line at a page's width. They are apart because a phone's picture of both on one page was blank below about 49,000 px, so its check would have compared nothing there. The parts are not a page of their own because that needs a line in `js-budget.json`.

**`docs/08-design-system.md`**: §3 (the figure, the rule on sizes), §4 (focus), §6 (the parts and the icons), §10. §2 was done at the early check. §5 speaks of nothing built here.

#### 2. No shared picture changes, and how that was shown
The branch's build and the build of its start were served on the same data, photographed and compared pixel by pixel, with a tolerance for the edge of a letter (24 of 255). The committed pictures could not serve: this VM draws even untouched pages otherwise than the Playwright image does.

| What was photographed | Pictures | The same | What differs |
|---|---|---|---|
| Every page an Executive can reach with the seed's rows, and four public ones, whole, in light, dark and on a phone | 399 | 377 | `/design` (3); 18 of six pages that show the clock, sign-ins or running jobs: activity log, team members, Calling, Converting, Agent Inbox, profile. In light, where I ran the same code twice, all six differed too; and one customer's page in light, where the old picture was taken before the chat had loaded (dark and phone are the same) |
| Every menu that opens from a page, and the top bar's, in light and on a phone | 60 | 49 | 11 of team members, behind whose menu the sign-in times show |
| Every dialog that opens from a button named Add, Edit, New, Set, Record and the like, and the search | 138 | 137 | 1 of team members, 26 pixels of such a time |

- **The first point's colours** came before the start used here. Between `main` and that start the CSS differs only in the ground, the sun and the five chart colours, and outside `/design` only the pump curve uses one (`item-sheet.tsx`). Its light colour is as it was, its dark one is new.
- **The built CSS** says the same: all 861 rules of the start are in the new file in the same order, 857 of them letter for letter. The other four are two lists of variables with only additions, one class renamed from `xs` to `caption` with the same size, and one rule grouped otherwise. (Compared at an earlier commit of this lane; later ones changed only new parts and `/design`.)
- **Not covered:** seven addresses with no row in the seed (an incident, a return, a count's review and sheet, a dispatch's pick, an order's edit and receive); screens only another role sees; dialogs behind a button of another name (such as Approve or Cancel).

#### 3. Tests and checks
| Check | Result |
|---|---|
| `pnpm typecheck` | 12 tasks, all passed |
| `pnpm lint`, the whole repository, through the lock | Clean |
| `pnpm format:check`, `pnpm copy-lint` | Clean |
| `@shakti/tokens` | 4 files, 209 passed |
| `@shakti/ui` | 17 files, 180 passed; 113 at the early check. New files: `icons`, `parts`, `day-line`, `charts`, `choices` |
| `web`, all unit tests | 229 files, 1,750 passed, 1 skipped (none of mine) |
| `@shakti/field`; `@shakti/copy-lint` | 25 suites, 151 passed; 20 passed |
| `pnpm build`, `js-budget` | Passed; 137 pages within their limits, none raised. `/design` 245.7 of 246 kB, with every part on it, so nothing waits for `fu-page-weight` |
| Weight of the other pages, against the branch's start | 0 to 0.4 kB more (gzip); `/quotes/new` 0.6 kB |
| New journeys, `apps/web/e2e/design.spec.ts` | 5 in each of the three projects: the parts' picture with axe in the four themes; a question asked, answered and left by the keyboard; More by the keyboard, with its reason and the focus back; the choices' keys; nothing past the edge at 320 px, also with text at twice its size. All pass, but for the picture, which is new and has no baseline yet |
| Every journey, pictures not compared (`--ignore-snapshots`) | 1,175 passed, 47 skipped, 6 failed. **None of the 6 is this slice's:** four of `agents.spec.ts` had used up the seed's suggestions in a run I had stopped, and pass after `e2e:seed`; the leads list's document (dark and phone) is over its 55 kB on this database, which many runs have filled with leads, and the start's build fails the same test on the same rows |
| `check-doc-links.py` | One line, as before: this run file is not in the index of `docs/runs/phase7`, which is the lead's |

- **Not run:** `pnpm test:security`, since no schema, policy, command or query changed; the journeys' pictures against the committed ones, which only the Playwright image can do (section 2 has what took their place); a run on a fresh database, which only the lead makes.
- **By eye:** I looked at every new part in light at 1,280, 400 and 320 px, the last also with text at twice its size, and at 1,280 px in dark and in dark with higher contrast. I mended what I saw: the wide forms in narrow columns, the sun's line over a mark's words, the names under a chart that touched, and buttons that ran off with large text. Light with higher contrast, and dark on a phone, I did not look at; axe read them all.

#### 4. What the drafted briefs ask of the kit
Read with `git grep` on the twelve brief branches; none was merged.

**Built, because two or more ask or the lead named it:** the notice band (vs-public, vs-print); the line of steps (vs-leads, vs-projects); the day line with a mark for all day, links, "and 3 more" and no script (vs-home, vs-public); the choice of a period, `RadioField` as chips (vs-home, vs-insight, vs-money); More's way of loading (vs-shell); parts that a public page can load alone: day line, tick box, facts, notice band (vs-public).

**Not built, asked by one:**

| What | Who asks |
|---|---|
| A month calendar | vs-money; it suggests vs-projects and vs-settings could use it |
| A picture viewer; a strip of days | vs-money |
| The sign of the order on a plain table's heading | vs-home |
| A search box with suggestions | vs-sales |
| A bar at the foot that says how many changes wait | vs-insight; vs-money notes only that none is promised |
| A dot plot (bars are there) | vs-insight |
| A list beside the chosen item, with its phone form | vs-insight |
| A notice with a button and a clock that stops | vs-insight |
| A ticked list of what a step needs; a photo with a larger view; a history list | vs-projects |

The page's header, the bar at the foot and the row of filters are vs-shell's.

#### 5. `feat/vs-kit-looks`, one commit for vs-shell
Cut from this branch's last commit, for `vs-shell` to take with a cherry-pick or a merge. It changes shared pictures, so it is not for `main` by itself. It holds: the corners 5, 7, 12 and 16; the page title on a phone 22 / 28; the question's title 18 / 26; the phone's 15 / 22 for body text and numbers, set in the tokens; and `/design` out of the menu and Home, still open under its address.

The corners are shared with the field app's theme (`scale.radius`), so they change there too. The page title's phone size also reaches the public pages' headings, which use the same role.

#### 6. For the lead
- **`/design` is still in the menu and on Home.** Home's pictures list "Design preview" under "Where to go", so taking it out changes them, and this slice may change none. It leaves in the looks commit.
- **The top bar is wider than the smallest phone.** At 320 px it runs 48 px past the edge, and more with large text. It does so on `/orders` too, which this slice does not touch. It is vs-shell's to mend; the journeys here measure the page below it.
- **`fu-page-weight`:** its table of the classes `cn()` knows (`cn-classes.ts`) needs the kinds of class this slice brings, when the two meet. Its test will name them.
- **`CardList` with text at twice its size on a 320 px phone** breaks a value letter by letter in a narrow card. It was so before; I left it, because its pictures are shared.
- **Pictures to remake:** `design` in the three projects, and the new `design-parts`. The pump curve's in dark changes by its colour, from point 1.

#### Assumptions
- Where a part has less room than a page, it takes its phone form by its own width, not the screen's: the line of steps, the day line and the charts.
- A line of steps with more than six shows all its words only from 1,024 px of width.
- The app's greys and the filled red button of a serious question stay, as said at the early check.
- "Nothing has a time today" and the other words on `/design` are the preview's own; each screen brings its own.

**Skills loaded:** `dataviz` and `vercel-composition-patterns`, both before the parts were built.

### Fixes, 23-12-2026, seat 18, in the cloud
Findings 2 to 16 are done on `feat/vs-kit`; 1 is `vs-shell`'s. Code at `5f9c93bb8`. No limit rose, and no screen in use changed its look (point 2).

#### 1. Each finding
"Failed first" means that I ran the new test against the reviewed code and it failed for the finding's reason. For the unit tests I put the old sources back (23 failed); for the journeys I built the reviewed commit and served it.

| # | What was done | Test | Failed first |
|---|---|---|---|
| 2 | `facts.tsx`: one column that may shrink (`grid-cols-1`) | unit; journey "long names" | unit yes; journey with the old class put back in the browser |
| 3 | `figure.tsx`: the number never breaks, a column is 13 rem at least, and the size falls where that has no room. The comparison under it wraps | unit; "long names" | unit yes; journey with the old classes put back: ₹1,24,56,789 and ₹21,40,00,000 broke at 430 px |
| 4 | `line-chart.tsx`: each name stands where its own line ends, over two lines when long and never cut, with the dot. Only a chart under 320 px has the names above it; §6 says why | unit | yes |
| 5 | Day line: the whole row is the link. Section and figure links 44 px on a phone. `Checkbox` says that its caller brings the 44 px label | unit; journey "high enough for a finger" | yes (19 px). The comment has no test |
| 6 | `NumberStepper`: brought into range and onto a step on leaving the box and at Enter, before the form goes; the page is only given an allowed number | unit; journey with Enter | yes (50 where 20 is the most) |
| 7 | `deferred-menu.tsx`, `deferred-part.ts` and its test are `fix/fu-page-weight`'s, byte for byte. **That branch does not change `Button`**: its menu hands over `pending`, so `Button` stays as it was here too. `Question` fetches its code when the page is idle; asked before that, it darkens the page and says that it is coming, and Escape calls it off | unit; journeys "fetched before anybody asks" and "still on its way" | yes |
| 8 | `plain-table.tsx`: by its own width, cards under 448 px; a table still too wide slides inside itself; the row's button wraps | unit; "long names" | unit yes; journey with the old wrapper put back |
| 9 | A border on the switch's thumb; bars, dots, swatches and the sun keep their colours | unit; journey in a contrast theme | yes |
| 10 | The hour is said once in the wide form; an empty lane has no list | unit | yes |
| 11 | `emptyText` on both charts; nought has no bar | unit | yes |
| 12 | The option's number in the id | unit | yes |
| 13 | As drawn: waiting for others is amber with who decides at the end of the line; an `EmptyState` with a title has no box | unit | yes |
| 14 | The comment in `icons.ts` | none | |
| 15 | `break-words` in the question; keys by index; `before` only with one line | unit; the type | yes |
| 16 | Long names, a long email, crores and a Hindi place name stay in the preview. The journey runs at 320, 360, 400 and 430 px, with text at its own size and at twice that | journey "long names" | see 2, 3 and 8 |

The journey for 16 also found three things the review did not name, at 320 px with text at twice its size: a figure's comparison, the bar chart and the sorting box of a phone (`phone-sort.tsx`) ran past the edge. All three are mended.

#### 2. Today's screens stay the same
- Of the files changed here only `empty-state.tsx` is on `main`. Without a title it draws the same classes as before, and no screen passes a title. `Button`, `Dialog`, `DataGrid`, `CardList` and `cn` are untouched.
- The reviewed commit and this branch, each built and pictured whole as an Executive on a computer and a phone: 266 pictures of each, 255 alike. I looked at the other 11 where they first differ. Ten show the time of the run or the sign-ins it made (`admin/activity`, `admin/users`, `calling`, `converting` and `settings/profile`, on both). The last, `inbox` on the computer, was pictured in the older run while its suggested quotes were still loading, so below those it was not compared; on the phone it is alike. These were taken at `a6ed317ae`; what came after touches `/design` only.
- The styles: only new classes, and one that only `Figures` used is gone.

#### 3. Checks
| Check | Result |
|---|---|
| `pnpm typecheck` | 12 tasks pass |
| `pnpm lint`, the whole repository | passes |
| `format:check`, `copy-lint` | clean |
| Unit tests | `ui` 208, `tokens` 209, `copy-lint` 20, `web` 1,750 and 1 skipped (as in the review) |
| `pnpm build`, `js-budget` | 137 pages within their limits; `/design` 245.7 of 246, `/quotes/new` 210.5 of 211, as before |
| `design.spec.ts` and `admin.spec.ts`, three projects, no retries, without comparing pictures | all pass, axe in the four themes included |
| `check-doc-links.py` | one line, that no document names this run file; it was so before |

**Not run:** `test:security` (no schema, command or query changed); the committed pictures, which need the Playwright image (`design` and `design-parts` must be made in the prep); the other journeys; a contrast theme of Windows itself (Chromium's own emulation was used), a screen reader, a real phone, Safari or Firefox. No list or search was added, so there is no `EXPLAIN`.

#### 4. For the lead
1. **The Hindi name is a place in Roman script**, "Shri Ramdev Ji Ki Dhani, Khatu Shyamji". §11.1 rule 3 allows no invented person on `/design`, and rule 7 and copy-lint refuse Devanagari, so how Devanagari looks in these parts is not tested. The email is an invented office address on the group's own domain, `solar.pump.installations.rajasthan@shaktiprime.com`; say if you want another.
2. **`EmptyState` without a title keeps its dashed box**, against the drawing, since today's screens use it and this slice changes none. Each later slice loses the box by giving a title.
3. **The preview is near its longest.** On a phone `/design?view=parts` is 43,257 px and its picture is whole; the first build saw one go blank below about 49,000. `vs-kit-more` adds parts to it, so measure there, and split the view if needed.
4. **`vs-kit-more` must follow:** `emptyText` is required on both charts; `ChartValue` lives in `empty-chart.tsx` (still exported from the line chart); `before` goes with one line only; `within` is no longer exported. A trial merge clashes in `parts-gallery.tsx`, `plain-table.tsx`, `question.tsx` and the design system. Its orders above the cards are `md:hidden` and must go by the table's own width, as the cards do now.
5. **Other trial merges:** `feat/vs-kit-looks` clashes in `question-dialog.tsx` (the title's classes: keep both). `fix/fu-page-weight` clashes in `cn.ts` alone, a file this round did not touch; its `cn-classes.ts` will also ask for the kinds of `basis-*`, `@container`, `forced-color-adjust-none`, `rounded-l-*`, `rounded-r-*`, `col-start-*`, `rotate-*` and `place-items-*`. `main` merges clean.
6. **The branch "design-approved" that the brief names is not on GitHub.** I read the drawing from the branch "design-proposal"; if the approved one differs, finding 13 needs another look.

**Decided here:** the thresholds of 448 px (table), 320 px (names above a chart) and 13 rem (figures); words on the amber band in the full text colour, because the muted one is 4.43:1 there in dark. **Skills:** the brief names none and none was loaded in this round.

### Integration prep, 23-12-2026, seat 5 (lane 627), in the cloud
The branch holds the queue and passes every part of `integrate.sh` and every journey. Merged: `fix/fu-ci-journeys` at `37654db71` (pull request 454), with `main` `fcae5097c` and `fix/fu-page-weight` `bf0f08f61` inside, by the merge commit `c00cbbab3`. **`main` has moved since:** it is at `9c6bf2371`, with 454, 458 and 463 merged. A trial merge of it into this branch has no conflict, and `en.json` is the only file both sides change. Nothing here was run on that `main`.

#### 1. The review
Findings 2 to 16 were checked in the code before the merge, and each fix is there. Finding 1 is `vs-shell`'s. Nothing is open.

#### 2. The merge
- **Conflict:** `cn.ts` only. The queue's short table stays, and `cn-classes.ts` takes what the kit needs, each with its line from tailwind-merge's own table: `basis-*`, `@container`, `col-start-*`, `place-items-*`, `rounded-r-*`, `rounded-l-*`, `rotate-*`, `forced-color-adjust-*`, and the text sizes `hero` and `figure`. The two sizes also go into the full table that `cn-classes.test.ts` compares with; nothing else in that test changed.
- **Mended because the merge broke it** (`9caabbaed`): the queue's test `i18n/precompile.test.ts` lets only the design page and the messages' provider read the catalogue whole, and `parts-view.tsx` read it too. The page now hands it the words; the test is as the queue has it.
- **One way to load a menu:** `deferred-menu.tsx`, `deferred-part.ts` and its test are the queue's, byte for byte. The grid's Columns menu is the queue's `DeferredMenu`, with the kit's text sizes and the card's larger tick area around it. The queue does not change `Button`, so it is the kit's.
- **Both sides' tests are kept and pass:** `deferred-part`, `data-grid` and `cn-classes` from the queue; `choices` (More, the question), `parts`, `charts`, `day-line` and `icons` from the kit. The `ui` package has 19 files and 213 tests: the kit's 208 and the queue's 5 for the table. None is skipped.
- **Migrations:** the slice has none, so `renumber-migrations.mjs` was not run and there is no redefinition to compare. `db:generate` reports no changes, and `db:docs` changed no file.
- **Shared lists:** no key twice in `en.json`, `packages/ui/package.json` or `js-budget.json`. The merged `en.json` is the queue's with exactly this slice's keys.

#### 3. integrate.sh, on a fresh database on 54340
| Part | Verdict | What it counted |
|---|---|---|
| install lint format copylint generated typecheck | INTEGRATION PARTIAL | every step 0; typecheck 12 tasks |
| unit, first run | INTEGRATION FAILED | one test of `web`, the one mended above |
| unit, after the mend | INTEGRATION PARTIAL | `web` 1,928 and 1 skipped, `domain` 4,272, `contracts` 378, `field` 250, `ui` 213, `tokens` 209, `db` 208, `tally-connector` 148 and 1 skipped, `voice-agent` 62, `voice` 51, `copy-lint` 20 |
| security dbverify | INTEGRATION PARTIAL | `db` 3,588, `domain` 2,778, `web` 794 and 3 skipped; every migration applied as on disk |
| audit build jsbudget gitleaks | INTEGRATION PARTIAL | 137 pages within their limits, none raised: `/design` 231.6 of 243 kB, `/quotes/new` 182.4 of 191. 128 commits scanned, no leak |

Lint and the type check ran whole before the mend; after it, the type check of `web`, ESLint on the two design folders and Prettier on the two files, all clean.

#### 4. The journeys and the pictures
As the queue's documents say: one project and one part at a time (`E2E_PART`), each on a fresh database, with `--update-snapshots=changed`. The comparing run is CI's.

| Project | Part | Passed | Skipped | Failed or flaky | Pictures |
|---|---|---|---|---|---|
| desktop-light | 1 | 234 | 2 | 0 | 1 changed, 1 new |
| desktop-light | 2 | 229 | 0 | 0 | none |
| desktop-dark | 1 | 227 | 9 | 0 | 1 changed, 1 new |
| desktop-dark | 2 | 214 | 15 | 0 | none |
| phone | 1 | 227 | 9 | 0 | 1 changed, 1 new |
| phone | 2 | 214 | 15 | 0 | none |

I opened all six pictures, whole:
- **`design`, changed in the three projects by this slice:** the two tabs at the top; the new colours (the ground, the sun, the five chart colours) among the swatches and in the chart bars; the figure among the text sizes. On the computer the contrast table is different too: the slice lets a swatch wrap (`b88250428`), so each ratio now stands over three lines and the Result column shows, which before ran off the side.
- **`design-parts`, new in the three projects:** every shared part in the four themes, drawn down to the foot of the page on the phone as well (43,257 px).
- No other picture changed, and none for the merged branch. No committed picture shows the pump curve, so its new dark colour changes none.

The pictures were committed as each part ended, in three `wip:` commits (`790a1b6c2`, `e0039b8dc`, `85067313a`), and not in one commit "test(e2e): vs-kit's Linux baselines".

#### 5. For the lead
1. The branch must take today's `main` before its pull request: by a merge in a prep of its own, or by the merge workflow once it is open. The kit's rules on classes and text sizes will then read the new screens of 456, 458 and 463; a class of a new kind, or a Tailwind text size in a folder that is not on the list, would fail there.
2. The contrast table's ratios over three lines are tidy on a phone and clumsy on a computer. It is `/design` alone; `vs-kit-more` could keep them on one line from `md` up.
3. On a phone the company switcher's arrows run into the search button in the top bar. The old picture has it to the pixel, so it is not this slice's; it is `vs-shell`'s to mend.

## Review

### Review, 23-12-2026, seat 8 (lane 618), in the cloud
Reviewed at `795068b1e` against `main`'s `0bdb8d685`, Opus 5.6 at high. **No critical and no high finding: nothing blocks the merge.** Findings 2 to 7 are small, and every area will build on these parts, so I advise one fix round before the merge, or before `vs-kit-more` goes on.

"Probe" below is a copy of this branch outside the repository, with a server page and a browser page that draw the parts with long names, large amounts, nothing in them and failures.

#### Findings
| # | Severity | Where | What is wrong, and when it bites | Fix |
|---|---|---|---|---|
| 1 | Closed during the review | `feat/vs-kit-looks`, Report sections "Done" and 5 | The report names this branch, and it was not on GitHub when I looked for it. It is there since 10:56 UTC, as `718991e7c`: the corners, the phone's title and 15 px text, the question's title, and `/design` out of the menu and Home. I read what it changes and did not review it. Until `vs-shell` takes it, points 3 and 5 of the brief are open on this branch | None here; review it with `vs-shell` |
| 2 | Medium, confirmed | `packages/ui/src/facts.tsx:19` | A long value pushes the whole page sideways on a phone. An email of 49 letters makes the list 350 px wide stacked and 375 px on one line; there are 288 px on a 320 px phone and 328 on a 360 px one. `break-words` does not help, since the grid's column grows with the word | `grid-cols-[minmax(0,1fr)]` on the `dl` (tried in the browser: it stops) |
| 3 | Medium, confirmed | `packages/ui/src/figure.tsx:40,66` | An amount is broken between its digits. Two figures stand side by side from 360 px, each 154 px wide, and ₹1,24,56,789 then shows as two lines; at 400 px ₹21,40,00,000 does too. The end reads as another number | `whitespace-nowrap` on the value and a wider least column (about 12 rem), with a smaller size where it still has no room |
| 4 | Medium, confirmed | `packages/ui/src/line-chart.tsx:239-247` | The names at the lines' ends fall short of the drawing and of rule 8. **Cut:** they have 92 px, so "Shakti Motor Pumps" (118) and "Shakti Supreme" (93) show as "Shakti Motor …" and "Shakti Supre…" at any width, with no way to read them there. **Not at the end:** a line that stops early, as Home's "This month" on day 23, ends at 799 px and its name stands at 1,044, level with "Last month". **On a phone** there are no names at the ends, only a key by colour; the drawing keeps them there. The drawing's dot at the end is missing too | Let a name take two lines, put it after the line's last point, and draw the dot; or write down why the phone has a key |
| 5 | Medium, confirmed | `packages/ui/src/day-line.tsx:242`, `section.tsx:34`, `checkbox.tsx` (`Checkbox`) | Too small to press on a phone, where the rule is 44 px: a day line's link is 19 px high, a section's "See all" 16 px, a tick box alone 16 px. The day line is the first thing on Home | Let the day line's whole row be the link; give the section's link the phone height; say in `Checkbox` that a caller needs the label around it, or bring it |
| 6 | Medium, confirmed | `packages/ui/src/number-stepper.tsx:78,81` | It hands over numbers it does not allow. With 1 to 20 in steps of 1, typing 50 and pressing Enter sends the form with 50, since only leaving the box brings it back. 2.5 pumps stays 2.5 even after leaving it | Bring it into range on Enter as well, and round to the step, or refuse the point when the step is whole. A test with Enter |
| 7 | Medium, confirmed | `packages/ui/src/button.tsx:75`, `question.tsx` | On a slow link a press seems to do nothing. `Button` puts its own `aria-busy` over the one `DeferredMenu` hands it, so More neither shows nor says that it is loading. A question shows nothing for as long as its code takes (2.5 s in my run), and nothing fetches it early | `aria-busy={(pending \|\| props['aria-busy']) ?? undefined}` with a look for it; let `Question` fetch its code when the page is idle or its opener has the focus |
| 8 | Medium, confirmed | `packages/ui/src/plain-table.tsx:71`, `card-list.tsx:57` | It takes its phone form by the screen's width, where the line of steps, the day line and the charts go by their own. Five short columns need 438 px, so in half a page, as "Companies this month" on the drawn Home, it can run into the next column. With text at twice its size on 320 px the row's button runs off the card, by 140 px for "Decide on the credit limit" | A container query, or a box that scrolls; `roomForButtons` round the row's button |
| 9 | Medium, confirmed | `packages/ui/src/switch.tsx:71`, the charts, `step-line.tsx` | With a contrast theme of Windows on, a switch that is on and one that is off look the same: the thumb is only a background, which that theme takes away. The bars of a chart and of the steps vanish too, and the key of a line chart is all black. The comment "the thumb's side says it" is then untrue | A border on the thumb, and `forced-color-adjust: none` on bars and swatches |
| 10 | Low, confirmed | `packages/ui/src/day-line.tsx:106` | On a wide screen a screen reader never hears the present hour: its words stand in a hidden part, and only the phone's form has them. A lane with nothing in it is an empty list | Say `now.text` once in `sr-only`; leave the list out when it is empty |
| 11 | Low, confirmed | `line-chart.tsx`, `bar-chart.tsx` | With no figures the line chart still draws a side marked "₹1 lakh" and the line's name at nought, and its table opens empty. A bar of nought is drawn 2 px wide, like a small one | An `emptyText`, as the day line has; no least width for nought |
| 12 | Low, confirmed | `packages/ui/src/radio-field.tsx:51` | A value with a space breaks the name: "cash loan" beside "cash" is read out as "Cash", since the value is part of the id | The option's number in the id |
| 13 | Low, confirmed | `band.tsx`, `empty-state.tsx` | Two differences from the drawing that the report does not name (checklist 9): a record that waits for somebody else is amber there, with who decides at the right, and grey here; an empty or failed state has no box there and a dashed one here, against rule 7 | Take the drawing's, or write the reason in §6 |
| 14 | Low, confirmed | `packages/ui/src/icons.ts` | Its comment says the menu reads this table. It does not yet, as the design system says rightly. The brief's point 4 stays open until `vs-shell` | One line |
| 15 | Low, confirmed | `question-dialog.tsx`, `line-chart.tsx` | A long name in a question's title is cut at the edge with text at twice its size (no `break-words`). A chart with the same step twice ("Dec" to "Dec") uses it as a key twice. The type allows three lines and `before`, four in all, and says one | `break-words`; the index in the key; tie `before` to one line |
| 16 | Low, confirmed | `apps/web/e2e/design.spec.ts:109` | The journey for the smallest phone passes with findings 2, 3 and 8 in place: every word and amount on `/design` is short | One long name, one long email and one amount in crores among the preview's rows |

#### What holds
| Asked | Result |
|---|---|
| Nothing changes on today's screens | Shown again. The base built apart from `git archive` of `0bdb8d685`, served beside this branch on the same data and in the same browser, and once more as a control. Home as an Executive and as a tele-caller, leads, the board, a new order, a new quote, catalogue, stock on hand, visit schedule, a new import, roles, sign-in, each whole in light, dark and on a phone, with the search, the hub's dialog and the invitation open: 45 pictures, 37 the same to the last pixel. The other 8 differ in 7 to 87 pixels, none by more than an edge's shade (24 of 255), as the base does against itself. Not covered: the pump curve in dark, which changes by its colour as reported |
| Contrast, from the built `tokens.css` with a script of my own | Every pair the parts use reaches its least in the four themes. Closest: accent words on the accent tint 4.61 light and 4.60 dark (4.5 needed), the second chart colour on white 3.01 (3), 7.10 in dark at high contrast (7). On a grey box (`surface-2`) or the ground the second chart colour is 2.79 and 2.74, and at high contrast all five stay under 4.5 there: a chart belongs on the page itself. The sun is 2.05, as the design says |
| Distance of the chart colours | Neighbours: 17.4 light, 18.3 dark, 16.2 light at high contrast (15 needed); red-green colour-blind 11.8, 12.6, 11.2 (8 needed). The builder's numbers are right. For the rare blue-yellow kind the first and third are 6.6, 5.7 and 4.2 apart, one more reason for finding 4 |
| A server page can use the plain parts | Yes. A public server page with all of them opens with JavaScript off; the steps unfold and the links work. It weighs 165.5 kB against 161.0 for an empty one, and the one extra piece is the app's link, which my page used |
| Weight | 137 pages inside their limits, none raised. Against the base 0 to 0.2 kB more, `/quotes/new` 0.6 (210.5 of 211) and `/design` 0.4 (245.7 of 246): both have next to no room left. The styles are 1.5 kB more on every page |
| Keyboard, and what a screen reader hears | The question: focus on the way out, the reason asked for, Escape and a press beside it do nothing while the act runs, the refusal is read out, the reason stays, the focus goes back, also from More. More: arrows, the reason of what cannot be done, the serious one last. Switch, radio buttons, filter and number answer to their keys. Trees of tabs, steps, day, bars and figures read well but for findings 10 and 12 |
| axe, WCAG 2.2 AA and best practice, on the probe in the four themes and on a phone | Nothing in the parts |
| Failure | Offline, the question says so and opens at the next press. More's sentence I could not make appear: `/design` has the menu's code already |
| Text at twice its size, 320 px | Tabs, bands, steps, day line, things to do and the choices hold at a page's width. On `/design` itself words break letter by letter, because the preview nests three boxes |

**Ran:** `pnpm build`, `js-budget`, `pnpm typecheck` (12 tasks), ESLint on the folders touched, `format:check`, `copy-lint`, unit tests of `ui` (180), `tokens` (209) and `web` (1,750, 1 skipped), the slice's journeys in the three projects, and 113 more with their sign-ins (access, users, leads, catalogue, imports, quotes, price master, roles) in light and on a phone, all without comparing pictures: all pass. Signing in worked here.

**By reading only:** the tests (they assert real things; none is skipped or weakened), the rule on text sizes with its list, the documents, and that nothing here touches data, commands or permissions. The design system matches the code, but for "with the hour in words" where a screen reader is concerned (finding 10).

**Not run:** the other journeys; any picture against the committed ones, which needs the Playwright image (`design` and `design-parts` must be made in the prep, or CI fails); `test:security` (no schema, command or query changed); a real screen reader, a real phone, Safari or Firefox (the tabs open at the current one only in a browser that knows `scroll-initial-target`).
