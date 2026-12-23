# The parts of the kit that several areas still ask for (visual build)

| | |
|---|---|
| Branch | `feat/vs-kit-more` on GitHub, cut from `feat/vs-kit`, which merges first |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): parts every screen will use |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built on seat 18, Opus 5.6 at high |
| State | built |
| Next step | the review |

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

## Review
