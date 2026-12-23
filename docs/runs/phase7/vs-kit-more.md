# The parts of the kit that several areas still ask for (visual build)

| | |
|---|---|
| Branch | `feat/vs-kit-more` on GitHub, cut from `feat/vs-kit`, which merges first |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): parts every screen will use |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built on seat 18, reviewed and fixed on seat 8, Opus 5.6 at high |
| State | reviewed, its findings fixed, and prepped on `vs-kit` and the `main` of 458 |
| Next step | the lead: takes today's `main` (one conflict, with 470) and opens the pull request |

## Brief
Section 5 of [the borders between the visual briefs](visual-borders.md) gives the kit what two or more areas ask and `vs-kit` did not build. Read it with [the visual build's rules](visual-build.md), vs-kit's run file with its report, and the brief of each area named, for how it will use the part. **Needs:** `feat/vs-kit`; its review may change a part: take the branch in again when it does.

1. **A sorting sign on a plain table's heading** (vs-home, vs-insight): a link or a button of the caller's, the sign and the words read out (`aria-sort`); the phone's form keeps the order's choice.
2. **A search box with suggestions** (vs-sales, buying, visits, returns): the pattern for a combobox with a list, whole by keyboard and by screen reader; it asks the caller for the suggestions, shows only the answer to the last words typed, and has its waiting, empty and failed states; works in a dialog and on a phone with the keyboard open.
3. **A list beside the chosen item** (assistants, leads, money): two panes from `lg`; on a phone one at a time, with a way back that keeps the place and the focus; the chosen item in the address is the caller's.
4. **A notice with a button and a clock that stops** (leads, assistants): says what will happen and in how many seconds, Undo within reach by keyboard, the clock stands still while the pointer or the focus is on it; read out once and not each second. The logic of the hold is `vs-shared`'s `useHeld`: take its names and types from that brief.
5. **Room for one field of the caller's in the question** (stock, money, insight, settings-people): a weight, a day, a month, a list; its error and its first focus; the reason's box as today.
6. **A bar against a limit or a goal** (sales, money, insight, home): the figure and the limit in words, over the limit said and shown by more than colour; it takes the place of `ProgressMeter`, which home removes.
7. **A fold** ("Earlier rates"): the browser's own `details` in the kit's look, with a count; it opens for a search in the page and for a link to what is inside.
8. **Each on `/design?view=parts`** in every state and in the four themes, with the design system's §6, tests, axe and its journey, as vs-kit did; each its own entry in the package's `exports`.

**Early check:** none; go to done.

**Files owned:** the new files of `packages/ui/src`, their tests, `/design`'s parts view, §6 of the design system.

**Do not touch:** a screen of the app; the parts of vs-kit but for points 1 and 5; `js-budget.json`; a new package.

**Review checklist:** each part by keyboard, screen reader and touch, at 320 px and with text at twice its size; no part in the kit's index; no page heavier; the words come from the caller; late answers of the search never show.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-kit-more <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-kit-more blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 23-12-2026, seat 18: done
Built in the cloud (lane 619), Opus 5.6 at high effort, on `feat/vs-kit` as its fix round left it (`f8835a9ec`). Skills loaded: `vercel-composition-patterns`, `dataviz`. No schema, command, query, route or package changed, and no screen of the app.

**All eight points are built. For the lead first:**
- **The new parts are on a third view, `/design?view=more`, not on `?view=parts`.** On one page the parts were 52,411 px high at the phone's width, past the 49,000 px or so where a picture goes blank. The new view is 10,465 px there. `?view=parts` has vs-kit's parts only. It is the same route, so no budget line was added.
- **`/design` is at 245.9 of 246 kB.** Everything fitted and no limit rose. The next part on that page will not fit.
- **`feat/vs-kit` has moved on since the merge I was told to make** (its prep took in the queue), and I did not merge it again. A trial merge conflicts in one file, `apps/web/src/app/(bos)/design/page.tsx`: keep my three tabs and give both views their words (`<PartsView copy={copy.controls} />`, `<MoreView copy={copy} reply=... />`). My view already takes its words from the page, as the queue's guard on the catalogue asks. I have not run that guard, which is not on this branch.
- **Pictures are not made:** `design-more` is new, and `design` and `design-parts` change because the view tabs have a third entry. The prep makes them in the Playwright image.

#### What was built
Files in `packages/ui/src`, each new part with its own entry in the package's `exports` and none in the index.

| Point | Part | What the caller gives |
|---|---|---|
| 1 | `plain-table.tsx`: `sort` on a column, `sortLabel` | A link or button of its own (`by`) and the order in force (`now`). The heading has the sign and `aria-sort`; where the table becomes cards, by its own width, the same choices stand above them and say the order in words. |
| 2 | `suggest-box.tsx` (`SuggestBox`), `suggest-search.ts` | `find(text, signal)`, the row, the words. It has the waiting, nothing found and failed states, with Try again. |
| 3 | `list-beside.tsx` (`ListBeside`), `beside-row.tsx` (`BesideRows`, `BesideRow`) | The list, the chosen item or null, and the way back. |
| 4 | `held-notice.tsx` (`HeldNotice`) | `held`, `endsAt` and `pauseProps` of `useHeld`, the seconds, the words and Undo. |
| 5 | `question.tsx`, `question-dialog.tsx`: `field` | Label, helper, control and its problem. The reason's box is as it was. |
| 6 | `limit-bar.tsx` (`LimitBar`) | A `limit` or a `goal`, one or two parts, the figures in words. |
| 7 | `fold.tsx` (`Fold`) | Title, count, whether it starts open. |
| 8 | `more-gallery.tsx`, `asking-gallery.tsx`, `asking-preview.tsx`, `shelf.tsx` in `apps/web/src/components/design`; the page; `en.json`; design system §6 and its line on the preview | |

#### Tests added
- **Unit, 28 cases:** `more-parts.test.tsx` 17, `suggest-search.test.ts` 11 (late and failed answers, the pause, the last words alone).
- **Journeys, 13 in `design.spec.ts`,** each in the three projects.

#### Shown in the browser
- **Keyboard and focus:** the search is chosen from by arrows and Enter; in a question Escape closes the list first and the question second; the question opens on its field and gives the focus back; the list beside its item gives the focus to the item and back to the row, by its link and by the browser's Back, and on a phone the page is at the same place again; Undo gives the focus back.
- **Late answers:** a slow search is left running, the words change, and past the slow answer's time only the later words' answer shows.
- **The clock:** the browser's own clock was moved on. It stood still for a minute with the focus on Undo, and the words for a screen reader did not change with the seconds.
- **Touch:** on the phone project suggestions, rows and a question's button are tapped; what a finger presses is at least 44 px high.
- **Small screens:** from 320 to 430 px, with text at its size and twice it, nothing in the light panel runs past the edge. In a window 380 px high, for an open phone keyboard, the list stays in sight, in a question too.
- **Contrast themes:** the bars and the chosen row's line stay. axe finds nothing on the page or in the open list.
- **By eye:** every new part at 1280, 412 and 320 px and at 320 px with double text; the four themes at 1280 px. This found and I mended: a long email past its box, amounts and buttons cut off with double text, the sort button's words broken letter by letter, and headings that stood 4 px out of line.

#### Checks
| Check | Result |
|---|---|
| `pnpm typecheck` | 12 of 12 tasks |
| `pnpm lint`, whole repository | clean |
| `pnpm format:check`, `pnpm copy-lint` | clean |
| `pnpm test` | 12 of 12 tasks; ui 235, tokens 209, copy-lint 20, domain 4,252, web 1,750 and 1 skipped (none of mine) |
| `pnpm build`, `js-budget` | passed; 137 pages within their limits |
| `design.spec.ts` and `admin.spec.ts`, three projects, no retries | 100 passed with the sign-ins (69 of design, 12 of admin), no failure; run with `--ignore-snapshots` |
| `check-doc-links.py` | 3 lines: this brief's links to `visual-borders.md` and `visual-build.md`, which this branch lacks, and `vs-kit.md` that no document links to |

After the whole-repository runs one small change followed (the new view takes its words from the page). For it I ran again the typecheck of `ui` and `web`, lint of the folders touched, the ui tests, the build, `js-budget`, both journeys and `format:check`, not the whole lint or the other packages' tests.

**Not run:** the security suite (nothing it covers changed); no `EXPLAIN`, as no list or search query was added; the other areas' journeys, since only the preview uses these parts. Pictures were not compared. No real screen reader, phone or Windows contrast theme was used: those rest on the roles and names in the page, axe, Playwright's phone and its forced colours.

#### Assumptions
- The search chooses nothing by itself: Down, then Enter. Old suggestions go as soon as the words change.
- The question opens on the caller's field, but a serious one opens as before.
- The list beside its item splits by its own width (672 px), which is about `lg` with the menu open.
- The notice uses the kit's plain band. `useHeld` is not on this branch, so the preview has a stand-in; `endsAt` is taken to be on `Date.now()`'s clock. Check both when `vs-shared` lands.
- A link to what is inside a fold must be a plain `<a>`: the browser does not open the fold for Next's `Link`.
- Where nobody has set a limit there is a sentence and no bar. `ProgressMeter` is left for home to remove.

#### Left open
- At 320 px with double text, in the preview's narrow frames, the cards of a plain table lay a label over its value and break a number ("38") in two. It is in `card-list.tsx`, which the app's screens use, so it is not mine to change here.
- In the same place Undo is slightly wider than its button.

#### For the lead, from seat 18: `feat/vs-kit-looks`
The account of that branch's own builder, for commit 718991e7c. I ran none of it.

- **Holds:** the corners 5, 7, 12 and 16; the page title 22 / 28 on a phone; body text and numbers 15 / 22 on a phone; the question's title 18 / 26; `/design` out of the menu and Home.
- **Reach:** the corners also change the field app's theme, and the page title's phone size also reaches the public pages' headings.
- **Passed:** typecheck, lint of the main folders touched (not the whole repository), unit tests, copy-lint, `format:check`, build, `js-budget`.
- **Journeys** for design, admin, access, help and dispatch: 87 passed, 6 failed, 4 skipped, 24 did not run. The six failures are two dispatch journeys in each of the three projects. The builder puts them down to a used database (an earlier run had already sent out the order they need), which is not confirmed: run them again on a fresh database.

### 23-12-2026, seat 8: fixes
In the cloud (lane 674), by an agent that did not write the review. I checked each finding against the code: all thirteen are right, and all are fixed but for one half of finding 11, which is in `card-list.tsx`. Skills loaded: none.

**For the lead first:**
- **`feat/vs-kit` is in, at `3522e367a`.** The conflict in `(bos)/design/page.tsx` was mechanical. Two clashes showed no marker, and both are mended:
  - **The view `?view=more` did not open at all after the merge.** The queue compiles the catalogue, so a sentence with a value in it is no longer text, and the preview's `copy.goes.replace(...)` failed ("a.goes.replace is not a function"). The preview's client half now reads its words with `useTranslations`. The typecheck and the build do not see it; the queue's guard in `precompile.test.ts` is there for it, and passes now.
  - **`cn-classes.test.ts` failed:** `cn()`'s new short table lacked four kinds these parts use. I added them, as the test asks. **It costs every page up to 0.1 kB** (rounded: 55 of 137 pages read 0.1 kB more), all within their limits.
- **`/design` is at 232.0 of 243 kB,** the same as before the fixes. The queue had lowered both the page and its limit.
- **`vs-shared` has to keep the contract below** when it builds `useHeld`.
- **Pictures for the prep:** `design-more` (new), `design` and `design-parts` (the third tab), each in the three projects.

#### The findings
Each journey was run on the parts as the review saw them, under the new preview, and failed there; the line is what it said.

| # | What I did | Its test, and how it failed before |
|---|---|---|
| 1 | The list and the box around it are no stop for Tab (`tabIndex={-1}`) | Two journeys, "Tab goes on from the search to the next field where…": the next row "Expected: focused, Received: inactive" |
| 2 | `pauseProps` stand on the notice's place, which stays when the notice goes, so the leaving always comes. The preview's stand-in keeps the contract below | "after Undo by the keyboard" and "by the pointer", past ten seconds and then a second press: "The reply is on its way." "Expected: hidden, Received: visible". "the clock goes on only when the pointer and the focus have both left": Undo "element(s) not found" after a minute |
| 3 | The sentences of the field and of the reason are `role="alert"`, made anew at each try | "a question takes the one thing it needs": no alert where two sentences were expected |
| 4 | `due` beside `goal` draws the mark; `behindText` is said, in the warning colour, while the figure is under it. How far under is worth a word is the caller's to say, since the drawing allows ten points | Two unit tests: "expected undefined to be '74.00'"; no "Behind" |
| 5 | `content-center` on the orders above the cards. The table at a page's width in the preview is now drawn by the server, with links | "a small table sorts", phone: words 4.5 px off the middle, "Expected: <= 1.5" |
| 6 | Under 768 px a heading that sorts is 44 px high and fills the heading's cell; the plain headings stand level with it | "a heading that sorts is high enough for a finger": "Expected: >= 44, Received: 24" |
| 7 | The search ends when the page changes the words. A page that writes the typed words in capitals does not end it | Two unit tests of the logic (the function did not exist). In a small page of my own, the old box showed 3 options under an empty box and the new one none |
| 8 | Both sentences in the comment of `FindSuggestions`, the first in §6 | Words only, no test |
| 9 | Two parts keep their colours when the goal is met | Unit: "expected … to match /bg-chart-1.*bg-chart-2/" |
| 10 | The hint is left out for a finger (`pointer-coarse:hidden`) | "the notice says that its clock waits only where a pointer can rest on it", phone: "Expected: hidden, Received: visible" |
| 11 | With less than 9 rem of room the line under the list scrolls with it. **Not done:** amounts that break in a plain table's cards; `card-list.tsx` is the app's, a follow-up | "with large text and little room": 156 px of the first suggestion can be seen, and 83 with the rule taken off (the journey asks 120) |
| 12 | `bg-surface-3` in the two parts, the same grey in the app | "the marked suggestion can be read in each of the four themes": "insufficient color contrast of 1.1" |
| 13 | The mark stays after a space; `sortLabel` is asked for by the type as soon as a column sorts (`SortedColumn`); the comment on large text stands at its line; each region of the preview has a name of its own | "Expected: true, Received: false" after the space; `landmark-unique` named the list's region. The type is held by a `@ts-expect-error` |

**One fault more, found by the journey of finding 11 and mended:** on a phone that shows a page wider than itself (large text at 320 px), a list above its box was placed from the foot of the wrong window and covered the box. It now stands by its own height.

#### What `useHeld` must keep (for `vs-shared`)
Names and types as in its brief: `held` (a new `key` for each press, `null` when nothing waits), `endsAt: number | null` on `Date.now()`'s clock, `undo()`, and `pauseProps` with `onPointerEnter`, `onPointerLeave`, `onFocus`, `onBlur`.
- **When they come:** a leaving follows each coming, also when the notice has gone. After Undo by mouse: enter, focus, `undo`, focus, leave. After Undo by key where the caller moves the focus: focus, `undo`, blur, with the blur arriving inside the caller's `onUndo`.
- **Keep two facts, not a count:** is the pointer on it, is the focus on it. A focus may come twice with one blur after it.
- **Read them as they are now** (a ref or the logic outside React), not as last drawn: the blur during `onUndo` comes before the next drawing.
- **The clock runs only while something is held and both facts are false.** A leaving with nothing held starts nothing.
- **Do not forget the two facts at a new press.** The review advised that; it is no longer needed, and it would let the clock run under a pointer that rests on a notice while another press takes its place. A press made while either is true starts with `endsAt` null and its whole time.

#### Checks
| Check | Result |
|---|---|
| `pnpm typecheck` | 12 of 12 tasks |
| ESLint on `packages/ui`, the design components and page, `apps/web/e2e` | clean |
| `pnpm format:check`, `pnpm copy-lint` | clean |
| Unit tests | ui 246, tokens 209, copy-lint 20, web 1,928 and 1 skipped (none of mine) |
| `pnpm build`, `js-budget` | passed; 137 pages within their limits |
| `design.spec.ts` and `admin.spec.ts`, three projects, no retries, with `--ignore-snapshots` | 127 passed (96 of design, 12 of admin, 19 before them), no failure |
| `check-doc-links.py` | 1 line: no document links to `vs-kit.md` |

After the whole typecheck, one line of `theme-frame.tsx` changed; the build, `js-budget`, both journeys, web's tests, typecheck and `format:check`, and ESLint on the design components ran again after it. New here: 6 unit cases and 9 journeys.

**Held again:** a late answer never shows (its unit test and journey); the four themes by eye and by axe; axe with best practice on the view in light and on the phone, nothing; 320 px with double text; no part in the kit's index. In forced colours axe's contrast rule still reports the page's own fixed panels, as the review said.

**Not run:** the whole-repository lint; the security suite (no schema, command or query changed); the other areas' journeys; pictures were not made or compared; a real screen reader, phone, Safari or Firefox.

### Integration prep, 23-12-2026, seat 5 (lane 675), in the cloud
The branch passes every part of `integrate.sh` and every journey on `main` as it was when I started. **`main` has moved since, and it now conflicts in one file** (point 1 of "For the lead").

#### 1. The review
All 13 findings were checked in the code before the merge, and each fix is there. Open is only the half of finding 11 that the fix report names: amounts that break in `card-list.tsx`, which is the app's and a follow-up. The merge broke nothing, so no code was changed here.

#### 2. The merge
- **Merged:** `feat/vs-kit` at `607dd4b17` by `e721700bf`, then `main` at `9c6bf2371` (454, 458 and 463) by `2f1ff0053`. Neither had a conflict.
- **`en.json`** is the only file both sides changed. It is `main`'s with exactly the keys of the two kit slices. No key stands twice in it, in `packages/ui/package.json`, in `js-budget.json` or in the copy-lint list.
- **Migrations:** the slice has none, so `renumber-migrations.mjs` was not run, and there is no function, check or foreign key to compare. `packages/db`, `domain` and `contracts` are `main`'s. `db:generate` reports no changes, and `db:docs` changed no file.
- **The kit's rules on the new screens of 454, 458 and 463** (classes, text sizes, who reads the catalogue whole) pass as they are.

#### 3. integrate.sh, on a fresh database on 54340
| Part | Verdict | What it counted |
|---|---|---|
| install lint format copylint generated typecheck | INTEGRATION PARTIAL | every step 0; typecheck 12 tasks |
| unit | INTEGRATION PARTIAL | `web` 2,233 and 1 skipped, `domain` 4,292, `contracts` 381, `ui` 246, `tokens` 209, `db` 208, `tally-connector` 148 and 1 skipped, `voice-agent` 62, `voice` 51, `copy-lint` 20, `field` 250 |
| security dbverify, first run | INTEGRATION FAILED | `db` 1 failed, 3,593 passed; `domain` and `web` did not run |
| security dbverify, run again whole | INTEGRATION PARTIAL | `db` 3,594, `domain` 2,810, `web` 799 and 3 skipped; every migration applied as on disk |
| audit build jsbudget gitleaks | INTEGRATION PARTIAL | 137 pages within their limits, none raised: `/design` 232.0 of 243 kB, `/quotes/new` 182.8 of 191. 24 commits scanned, no leak |

**The failed run was chance, and nothing was changed for the second one.** `handover-cmc.test.ts:698` ("prints from records only…") asks that the printed kit does not hold the digits `4821`, and the kit's own random id was `01a2a397-2574-75d9-af11-0274821b1a30`. The test is `main`'s and can fail again on any branch, in CI too: it should leave the ids out first.

#### 4. The journeys and the pictures
One project and one part at a time (`E2E_PART`), each on a fresh database on 54332, with `--update-snapshots=changed`. The comparing run is CI's.

| Project | Part | Passed | Skipped | Failed or flaky | Pictures |
|---|---|---|---|---|---|
| desktop-light | 1 | 261 | 2 | 0 | 1 changed, 1 new |
| desktop-light | 2 | 238 | 0 | 0 | none |
| desktop-dark | 1 | 254 | 9 | 0 | 1 changed, 1 new |
| desktop-dark | 2 | 217 | 21 | 0 | none |
| phone | 1 | 254 | 9 | 0 | 2 changed, 1 new |
| phone | 2 | 217 | 21 | 0 | none |

I opened every one of them, and compared each changed one with its old one row by row:
- **`design-more`, new in the three projects:** the further parts at a page's width and in the four themes.
- **`design-parts`, changed in the three projects:** the third tab, and 4 px more between the choices and between the questions. The slice gives both galleries one `Shelf`, whose gap is 24 px where that gallery had 20. Everything else is the same but for faint edges of lines and curves.
- **`design`, changed on the phone:** the third tab, half in sight at the edge, since the row of tabs slides. Nothing else.
- No other picture changed.

**The phone's `design-more` shows a line that a phone does not:** "The clock stands still while you are here." The fix of finding 10 is right, and its journey passes on the phone. For the moment of a full-page picture, Playwright's browser says it has a mouse; a bare page of my own did the same, both times I tried.

The pictures went in as each project's part ended, in three commits "test(e2e): vs-kit-more's Linux baselines (…)": `e628aceac`, `5965e5683` and `a71316815`.

#### 5. For the lead
1. **`main` moved while this ran:** at `809114a64` it holds `vs-kit` (465), 466, 467, 468 and 470. As told, I kept to the commits I had named, and nothing here ran on that `main`.
   - **470 conflicts in `(bos)/design/page.tsx`,** in one place. Keep this slice's three lines (`view, reply, sort`, `one`, `shown`) and `main`'s `const screens = shellNav(principal.permissions);`, and drop `main`'s `const parts = …`. The other four merge without a conflict.
   - They bring 63 pictures of other screens, so the pictures here should be compared again after that merge.
2. **`design` on the computer, light and dark, still shows two tabs.** The third is a smaller change than the 300 pixels a picture may differ by, so `--update-snapshots=changed` kept the old ones, and their journey passes with them. To have them right: `--update-snapshots=all --grep "the design preview"` in both projects.
3. The chance failure of `handover-cmc.test.ts` in part 3 above wants a small fix of its own.
4. As in `vs-kit`'s prep: on a phone the company switcher's arrows run into the search button. The old pictures have it too.

## Review

### Review, 23-12-2026, seat 8 (lane 667), in the cloud
Reviewed at `171cba9f1` (the start mark `2ab2e4eab` above it changes no code), Opus 5.6 at high: what this slice adds to `feat/vs-kit` as it stood at `f8835a9ec`. **No critical and no high finding: nothing blocks the merge.** Findings 1 to 6 are small, and the areas may not change the kit once it has merged, so I advise one fix round first.

"Probe" is a copy of this branch outside the repository, with pages that draw the parts with long names, amounts in crores and answers given by hand in any order.

#### Findings
| # | Severity | Where | What is wrong, and when it bites | Fix |
|---|---|---|---|---|
| 1 | Medium, confirmed | `packages/ui/src/suggest-box.tsx:253` | Tab from the box lands on the list, not on the next field, whenever the list is long enough to scroll (12 suggestions yes, 8 no): Chromium gives a scrolling box with nothing to focus in it a stop of its own. The mark stays on the chosen row, but the arrows and Enter no longer do anything there, and a screen reader is on a list box that answers to nothing. The preview has six rows, so its journey never meets it | `tabIndex={-1}` on the `ul`; a journey with a list that scrolls |
| 2 | Medium, confirmed in the preview and with a stand-in hook; plausible for `useHeld`, which is not built yet | `packages/ui/src/held-notice.tsx:66-72`, `asking-gallery.tsx:168-192` | The notice goes without telling the hook that the pointer or the focus has left it, and the two ways of undoing fail in opposite directions. **The next press is never sent:** Undo is removed while the focus or the mouse is on it, so no leave comes. With a hook that counts both, as `vs-shared`'s brief describes, the next press still said 10 seconds after a minute, after Undo by key and by mouse alike. **The undone press seems sent:** a caller that moves the focus in `onUndo`, as the part asks, sets off `onBlur`, which starts the clock again. The preview does this: some seconds after Undo it says "The reply is on its way." Its clock also runs on while the focus is on Undo once the pointer has passed over | Say in the part's comment and in §6 that the hook forgets the pointer and the focus with each press and does nothing when nothing is held, and tell `vs-shared`. Mend the preview's stand-in, and let its journey wait past ten seconds after an Undo, then send again |
| 3 | Medium, confirmed that nothing announces it; what a real screen reader says is untested | `packages/ui/src/question-dialog.tsx:73`, `field.tsx` | The question opens on its field, so Enter there is the natural try. The focus is then already where it is sent, and the sentence ("Write the weight first.", "Choose an item from the list.") stands in no live region: only the box's mark and description change, which many screen readers do not read out. The person presses Enter and may hear nothing | Say the problem in a `role="status"` line of the question after a try, or `role="alert"` on its error |
| 4 | Medium, confirmed | `packages/ui/src/limit-bar.tsx` | No mark for where a person should be by today. `vs-insight` point 9 asks "a bar with a mark for where a person should be today", and the drawing has it (`insight.js:66`). The brief told the builder to read each area's use; without it `insight` builds a second bar or leaves it out | `due` beside `goal`, drawn like the limit's mark, with the caller's words for being behind |
| 5 | Medium, confirmed | `packages/ui/src/plain-table.tsx:100` | The orders above the cards are out of line when they are links: the words stand 8 px from the top of the 44 px box and 17 from its foot. A button centres its words by itself and a link does not. The preview uses buttons only; a page drawn by the server uses links | `content-center` on it; one of the preview's tables with links |
| 6 | Medium, confirmed | `packages/ui/src/plain-table.tsx:58` | A heading that sorts is 24 px high on a phone held sideways or a small tablet: from 448 px of its own width the table shows its headings, and under 768 px of screen the rule is 44 (seen at 600 px) | `max-md:min-h-control-phone` with the negative margin to match |
| 7 | Low, confirmed | `packages/ui/src/suggest-box.tsx:90` | When the page itself empties or changes `text` with the focus still in the box, the search goes on, and the answer to the old words opens under an empty box ("wire" asked, box emptied, three items shown). By keyboard, mouse or Escape it cannot happen | Close when `text` is no longer what was asked |
| 8 | Low, confirmed | `packages/ui/src/suggest-search.ts:11` | What a caller must know of `find` is not said. **It has to reject to show a failure:** the app's server actions answer a refusal as a result, and one turned into an empty list says "No item has that name". **The signal stops nothing in a server action,** and Next sends them one after another: with one answer of 4 s before it, the last words' answer came after 4.3 s | Two sentences in the comment, and the first in §6 |
| 9 | Low, confirmed | `packages/ui/src/limit-bar.tsx:86` | With two parts and the goal met, both parts of the bar turn green while their names below keep a blue and an orange square, so the bar no longer says which is which | Keep the parts' colours; the tick and the words say it is met |
| 10 | Low, confirmed | `packages/ui/src/held-notice.tsx:34` | On a phone the hint is untrue: a tap on the notice stops the clock only while the finger is down, and the seconds then go on beside "The clock stands still while you are here." | Leave the hint out where there is no pointer that hovers (`pointer-coarse:`), or stop the clock at a tap |
| 11 | Low, confirmed | `suggest-box.tsx:279`, `card-list.tsx` | Text at twice its size on 320 px. The line under the list takes 121 px, so with the keyboard open one word of the first suggestion is in sight (73 px). Amounts in a plain table's cards break between their digits (₹21,4 / 0,00,0 / 00) at a page's width too, not only in the preview's narrow frames as the report says | Let the line scroll with the list when there is little room; `card-list.tsx` is the app's, a follow-up |
| 12 | Low, confirmed, in the preview only | `packages/tokens/src/tailwind.css:129`, `theme-frame.tsx` | The highlight is worked out once for the whole page, so in a panel of the other theme the marked suggestion is dark on dark (contrast 1.01) and a row under the mouse has the wrong grey. The four themes of this part cannot be judged there. In the app, with one theme a page, it is right (axe clean) | `bg-surface-3` in the two parts, or set `--highlight` in each theme's class |
| 13 | Low, confirmed | `suggest-box.tsx:222`, `plain-table.tsx:154`, `limit-bar.tsx:50`, `/design?view=more` | One line each. A space typed at the end keeps the list but loses the mark. A table that sorts with no `sortLabel` has a group with no name: let the type ask for it. The comment on large text stands above the colours it does not speak of. Two regions of the page have the same name (axe, `landmark-unique`) | As said |

#### What holds
| Asked | Result |
|---|---|
| Late answers never show | A newer answer before an older one, an answer after the box was cleared, after Escape, a late failure: none shows. Only finding 7 gets past it, and no key or press leads there |
| The search's states | Waiting is said after a second, none found and failed are said and shown. Try again is reached by Tab, gives the focus back to the box and says a second failure again. Nothing is chosen by itself, not with the mouse resting where the list opens. Enter never sends the form while the list is open, or while the answer is awaited |
| Inside a question and a plain dialog | Escape closes the list first, also while waiting, after a failure and from Try again; the dialog clips nothing; the wheel scrolls the list; a choice by finger works |
| A phone with its keyboard open | 24 cases: 320 to 740 px wide, windows down to 300 px high, normal and double text, at the head and the foot of a page and in two questions. The list always stays inside what is in sight, and the third row could be chosen in each |
| The notice | Pointer, focus, both, and leaving in either order, on a clock of my own: it stands still until both have left and goes on with what was left. It is read out once for each press, a second one too. When it goes with the focus on it, the next Tab reaches the new Undo |
| The list beside its item | Fifty rows: back to the same row and place, by key and by touch; a row that has left gives its place to the next; Decide and next keeps the list still; an item opened by its address goes back to its row. No ring after a press of the mouse |
| The question's field | Opens on a date, a list and a search; a serious one opens on the way out; a refusal that comes later takes the focus to the field and keeps the reason written |
| Bars and folds | Crores hold; over by little, at the limit, a limit of nought and a credit are drawn and said rightly. The fold opens for a link inside |
| Small phones | 320 px, also with double text: nothing I drew runs past the edge |
| axe, WCAG 2.2 AA and best practice, on `/design?view=more` with the list open and on the question | Nothing in the parts but findings 12 and 13. In forced colours its contrast rule reports the page's own fixed panels, which that mode redraws |
| The rest of the brief | None of the parts is in the kit's index, each has its own entry, every word comes from the caller, no screen and no budget changed. `/design` is at 245.9 of 246 kB |

**Ran:** migrate and seed on a new database, `pnpm build`, `js-budget` (137 pages within their limits), `pnpm typecheck`, ESLint on `packages/ui`, the design components and the journey, `copy-lint`, `format:check`, unit tests of `ui` (235), `tokens` (209), `copy-lint` (20) and `web` (1,750, 1 skipped), and `design.spec.ts` in the three projects with its sign-ins (88 passed, no retries), without comparing pictures. Signing in worked here. I opened the pictures of the view in light, in forced colours and on a phone, and those of the probe.

**By reading only:** the tests (they assert real things; none is skipped or weakened; the journeys miss findings 1, 2 and 5 because the preview is short, stops at Undo and has only buttons), that the browser opens a fold for a word found by its own search, and the clock with the tab hidden, which is `useHeld`'s to decide.

**Not run:** the other journeys; any picture against a committed one (the prep makes `design`, `design-parts` and `design-more`, or CI fails); `test:security` (no schema, command or query changed); a real screen reader, phone, Safari or Firefox; `useHeld` itself.

**For the prep:** a trial merge conflicts with `feat/vs-kit` (`3522e367a`) in `(bos)/design/page.tsx`, as the builder says, and with `main` (`04af8a9dd`) in `packages/ui/src/cn.ts`, which is `vs-kit`'s file.
