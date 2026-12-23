# Lighter pages, before the visual build

| | |
|---|---|
| Branch | `fix/fu-page-weight` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): every signed-in page's first load |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; measured (early check) by seat 4, lane 473, and built by seat 4, lane 487, Opus 5.6 at high; fixes by seat 4, lane 571, Opus 5.6 at high |
| State | A to H built, reviewed, fixed and prepped; on 23-12-2026 the queue before it was taken in (`fix/fu-projects-truth` `89a8a3144`, migrations to 0418), and the short prep on it is green |
| Next step | the lead: the pull request after fu-projects-truth has merged (#450 has); then the owner's `checks-ok` |

## Brief
Every page sits within about 1 kB of its limit in `apps/web/js-budget.json`, so the visual build has no room. Find what every signed-in page loads and does not need at first, and take it out. The points come from the visual audit of 23-12-2026; the codes in brackets are its findings. Read them first: `git show origin/docs/audit-shell:docs/14-reviews/2026-12-ux-audit/shell.md`, `git show origin/docs/audit-settings:docs/14-reviews/2026-12-ux-audit/settings.md`, `git show origin/docs/audit-sales:docs/14-reviews/2026-12-ux-audit/sales.md`. **Needs:** nothing unmerged.

**Looks are not this slice's.** The owner approves the design proposal before any of it is built, so change what a screen does, says or offers, with the parts it already uses. Move nothing, restyle nothing, and add no new kind of component. A point that cannot be fixed without a new layout is reported and left to the visual build.

1. **Measure first:** what the first load of ten pages of different kinds holds, by package and by file, shared and own. Put the table in the early check.
2. **Take out of the first load what can wait or need not be there:** parts opened on a press, words of the catalogue a page does not use, code for one role or one browser, a library used for one function, server work done in the browser. Aim at 10 kB or more off every signed-in page; say what is not worth it and why.
3. **Nothing changes for a person:** no look, no word, no missing first frame, no jump. A part that loads later has its boundary and its waiting state.
4. **Lower the limits** to the new sizes with the margin the file uses now. The file is a check: the pull request waits for the owner's `checks-ok`.

**Tests:** each point gets a test that fails before the fix.

**Early check:** point 1, and the list of what you will take out with its size.

**Files owned:** `apps/web/next.config.*`, shared client parts of `apps/web/src/components/shell` for how they load (not what they do), `packages/ui`'s exports, `js-budget.json`, tests.

**Do not touch:** what a shell part does (fu-shell-search changes it at the same time: keep to imports and boundaries it does not own, and name every shell file you change in the early check); any new package; React, Next or Radix versions.

**Review checklist:** no limit raised; the axe and keyboard journeys of the parts that load later; Lighthouse as CI runs it.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-page-weight <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-page-weight blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### Early check, 22-12-2026, seat 4 (cloud VM)
**Result:** about 22 kB can come off every signed-in page (the target was 10), and up to 72 kB off the heaviest lists. The average signed-in page goes from 228 to 190 kB. Nothing is built yet: the sizes under "after" come from a rough prototype of points A to G, built and measured, then taken out of the worktree. Three questions for the lead are at the end.

**How it was measured:** `next build` with browser source maps, each first-load chunk's gzip size shared out to its source files by their minified bytes. The totals are therefore up to 0.9 kB above `pnpm --filter web js-budget`, which passes on this branch as it is (137 pages). Signed-in pages: 130.

#### 1. What the first load holds, in kB gzip
| Page | Next.js and React | Words (next-intl) | Class merging | Menu table | Icons every page loads | Shell and the rest shared by all | Menus and dialogs (Radix) | Grid | `contract-values.ts` | `audit.ts` | The page's own | **Now** | **After A to G** |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home | 147.8 | 13.0 | 9.5 | 3.1 | 6.5 | 18.7 | 0.2 | 0 | 0 | 0 | 2.1 | **200.9** | **177.2** |
| Leads | 147.8 | 13.0 | 9.5 | 3.1 | 6.5 | 19.1 | 34.3 | 2.9 | 4.9 | 13.0 | 7.3 | **261.5** | **219.8** |
| Leads board | 147.8 | 13.0 | 9.5 | 3.1 | 6.5 | 19.0 | 31.3 | 0 | 0 | 0 | 7.7 | **237.9** | **215.1** |
| One customer | 147.8 | 13.0 | 9.5 | 3.1 | 6.5 | 19.3 | 0.2 | 0 | 4.1 | 0 | 8.3 | **211.9** | **184.4** |
| New quote | 147.8 | 13.0 | 9.5 | 3.1 | 6.5 | 18.8 | 0.2 | 0 | 4.4 | 0 | 7.3 | **210.6** | **182.9** |
| Price lists | 147.8 | 13.0 | 9.5 | 3.1 | 6.5 | 19.3 | 34.2 | 2.9 | 4.9 | 13.0 | 10.4 | **264.6** | **222.2** |
| Converting | 147.8 | 13.0 | 9.5 | 3.1 | 6.5 | 19.1 | 0.2 | 0 | 4.4 | 0 | 16.2 | **219.9** | **192.2** |
| One project | 147.8 | 13.0 | 9.5 | 3.1 | 6.5 | 19.2 | 15.5 | 0 | 4.8 | 0 | 23.3 | **242.8** | **214.5** |
| Stock | 147.8 | 13.0 | 9.5 | 3.1 | 6.5 | 19.1 | 30.8 | 2.9 | 4.8 | 13.0 | 5.7 | **256.2** | **183.8** |
| One report | 147.8 | 13.0 | 9.5 | 3.1 | 6.5 | 19.1 | 30.8 | 2.9 | 4.8 | 13.0 | 7.4 | **257.9** | **185.7** |
| Your profile | 147.8 | 13.0 | 9.5 | 3.1 | 6.5 | 18.8 | 0.2 | 0 | 0 | 0 | 5.6 | **204.5** | **182.6** |
| Activity log | 147.8 | 13.0 | 9.5 | 3.1 | 6.5 | 19.3 | 31.3 | 2.9 | 0 | 13.0 | 5.5 | **251.8** | **197.9** |

The largest files of a page's own: `account-screen.tsx` 5.4 (One customer); `subsidy-panel.tsx` 4.3, `qc-panel.tsx` 2.4 and `costs-panel.tsx` 2.0 (One project); `price-master-screen.tsx` 3.6; `lead-board-screen.tsx` 2.9; `quote-builder.tsx` 2.6; `copilot-panel.tsx` 2.3 and `lead-workspace.tsx` 2.2 (Converting); `views-menu.tsx` 1.8 (Leads, Price lists).

#### 2. What will be taken out
| | What, and why it is there | Pages | Saves, kB | Files | The test that fails before the fix |
|---|---|---|---|---|---|
| A | **The whole menu table and its icons.** `nav.ts` says it stays on the server, but the Help button imports `help/registry.ts`, which imports it, for one rule: `?` belongs to Converting. The rule becomes a path check in `screens/help.ts`. `BELL_POLL_MS` leaves `screens/notices.ts` for a file of its own, or the table would only move into the bell's code. The table still comes with the help panel and the notice list, when pressed. | 130 | 8.4 | `components/help/help-button.tsx`, `screens/help.ts`, `components/notifications/notification-bell.tsx` (its import) | An import walk from the (bos) layout's client files, stopping at `import()`, never reaches `nav.ts`; the path rule agrees with `helpScreenOf` for every menu address |
| B | **The parser of message patterns.** The browser parses each sentence's pattern while the page runs. next-intl can compile the catalogue in the build (`experimental.messages.precompile`, in the installed 4.17.4), so only the small formatter is sent. | 137, public ones too | 9.4 | `next.config.ts`; `actions/notifications.ts` and `voice/recording.ts`, see below | Every message gives the same text both ways; `next.config.ts` keeps the setting |
| C | **Class merging's full table.** `cn()` carries rules for all 388 kinds of Tailwind class; the app uses about 120. It gets a table of the ones in use. | 130 | 3.3 | `packages/ui/src/cn.ts` and a new file beside it | Every class in the source of `web` and `ui` gets the same kind and conflicts from the short table as from the full one, so a new kind of class fails until it is added |
| D | **The column chooser's menu.** `DataGrid` imports the Radix menu for its Columns button, which only 8 of 65 grid pages show. It loads on pointer, focus or press, as the shell's menus do, with the button drawn at once. | 55 | 18.8; 30.8 on the 34 with no dialog | `packages/ui/src/data-grid.tsx` and a new file for the menu | `data-grid.tsx` does not statically import the menu; the keyboard journey of the chooser |
| E | **The Activity log's table of names** (13.0 kB). Eleven other pages load it for three one-line helpers (`oneOf`, `wordsOf`, `istToday`), which move to `screens/words.ts` and `screens/ist.ts`. | 11 | 13.0 | `screens/audit.ts`, `words.ts`, `ist.ts` and the imports of 11 files | Only the Activity log and Integration health reach `audit.ts` |
| F | **`contract-values.ts`** goes whole to any page that uses one list of it. It is split by area behind the same import path, as `theme-values.ts` already is, so no screen changes. | 76 | 4.5 to 5.7 | `screens/contract-values.ts` and new files beside it | The import walk: a page's values come only from its areas |
| G | **The theme switches' code**, loaded everywhere because `ThemeSync` shares a file with them. `ThemeSync` and `ContrastSync` get their own file. | 33 by 1 or more | up to 3.0 | `components/theme.tsx`, a new `theme-sync.tsx`, `app/(bos)/layout.tsx` (its import) | The import walk: the (bos) layout does not reach `useCommand` through the theme |

- **All of A to G, per signed-in page:** at least 21.9, half of them 28.4 or more, at most 72.5 (Privacy). The one exception is the design preview, 14.0, which shows every component on purpose.
- **H, the same treatment for the Views menu and the row menus** (not in the prototype): 18.8 kB by the size of its chunk on Leads, Customers, Imports, Catalogue, Kits, Price lists, Team members, Dealer credit, Hubs and Leads board, or 30.8 where the page has no dialog of its own. After A to G these ten are nearly the heaviest pages left. It edits `views-menu.tsx` and four screens, so it comes last.
- **No file of `components/shell` changes**, so nothing clashes with fu-shell-search. The Help button and the bell are in their own folders, and only their imports and the `?` rule are touched.

**Checked for B and C, the two that could change what a person sees**
- B: every message, with plain, plural and select values and its tags, formatted by both formatters: 47,729 comparisons, no difference. The landing page and sign-in were opened on the prototype build and their text, rich text included, was right. The page's HTML grows by about 0.1 kB.
- B: compiled messages are lists, not strings, when they hold a value. Two server places put values in by hand with `.replace` and would fail: `actions/notifications.ts:79` and `voice/recording.ts:177` and `:226`. Both change to `createTranslator`, with a test that no code reads such a message by hand. No error sentence and no phone alert holds a value.
- C: 583 classes in use, all with the same kind and conflicts in both tables. The one difference, `drop-shadow`, was a false find in a file's text.

**Not worth it, or not here**
- Next.js and React, 147.8 kB: fixed without a change of version.
- Dialog code, about 19 kB on each of the 46 pages that still have it after A to G: every screen would have to split off its own dialogs, in files other slices are changing now. Better done screen by screen in the visual build.
- The panels of One project (about 10 kB): its tabs are the project slice's files.
- The rest of the shell, toast and theme parts: already deferred, or needed for the first frame.

#### 3. Found beside the brief: the error sentences
All 937 error sentences travel in the HTML of every signed-in page: 26 of the 31 kB (gzip) of words the shell sends on each full page load. The JavaScript check does not count this; the `documents` limit of Leads (55 kB) does. Sending each part of the app only its own sentences would save more than any single point above. A sentence left out would show the general error instead, so it needs a sure way to know which errors each action can give. I have not planned it.

#### Questions for the lead
1. **F now or later?** It moves most of a 1,967-line file that other slices are adding to. I propose to do it last, so a clash at the merge is small. Without F, 76 pages save about 5 kB less.
2. **What margin for the new limits?** `docs/09-testing.md` and the file's own description say measured size plus 5 %, but limits were raised by 1 kB at a time and 123 of 137 now sit 1.5 kB or less above their page. I propose 5 % again, as written: Home's limit would be about 187 kB, and every limit still goes down.
3. **The error sentences:** a slice of their own, or left?

#### Assumptions
- `experimental.messages.precompile` is taken as acceptable: it is part of the installed library, though its author still marks it experimental. If an update drops it, the setting comes out and the pages gain 9.4 kB back.
- When the chooser's code cannot be fetched, the button stays, the next press tries again, and the person gets one of the existing error sentences, passed in by the screen as the kit's words are.

#### Checks
- `pnpm build` and `pnpm --filter web js-budget` on the branch as it is: "Every page is within its budget (137 pages)".
- The prototype was built with the type check off and was not linted or run through the journeys; it only gives sizes. No test was written yet.
- `python3 tools/integration/check-doc-links.py`: one finding, this run file is linked from no document. It was there before this report; the link belongs in the lead's documents.
- Skills: none loaded; the brief names none.

### Blocked, 22-12-2026, seat 4, lane 487 (cloud VM)
**All the building is done.** Every signed-in page is lighter: 188 kB on average, from 228; the median page loses 42 kB. Every limit in `js-budget.json` goes down.

**What stops "done":** two required checks need a fresh database, which I may not create.
1. **`pnpm test:security` does not start.** The `@shakti/db` fixtures add company 1's quote number series, and my journey runs had already made it (`document_sequences_series_unique`), so no db or domain suite ran.
2. **Three of the 420 desktop-light journeys that ran stay red** on this database; the reasons are under Checks.

**Question for the lead:** re-create the slot's database and start me again for these two runs, or run them yourself at the integration? I expect no code change from either.

#### The three pages, before and after, in kB gzip
Same method as the early check (a build with source maps, taken out again).

| Page | Next.js and React | Words (next-intl) | Class merging | Menu table | Icons | Menus and dialogs (Radix) | Grid | `contract-values` | `audit.ts` | The rest | **Total** | `js-budget` | Limit |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Home, before | 153.1 | 13.0 | 9.3 | 3.0 | 6.5 | 1.3 | 0 | 0 | 0 | 14.6 | **200.9** | 200.2 | 201 |
| Home, after | 152.7 | 3.5 | 5.3 | 0 | 1.1 | 1.3 | 0 | 0 | 0 | 12.6 | **176.7** | 176.1 | 185 |
| Leads, before | 153.5 | 13.0 | 9.3 | 3.0 | 7.0 | 34.6 | 2.9 | 4.9 | 13.0 | 20.2 | **261.5** | 260.6 | 262 |
| Leads, after | 153.1 | 3.5 | 5.3 | 0 | 1.4 | 1.3 | 3.0 | 0.4 | 0 | 17.1 | **185.2** | 184.5 | 194 |
| Price lists, before | 153.7 | 13.0 | 9.3 | 3.0 | 7.0 | 34.6 | 2.9 | 4.9 | 13.0 | 23.2 | **264.6** | 263.7 | 264 |
| Price lists, after | 153.2 | 3.5 | 5.3 | 0 | 1.5 | 15.8 | 2.8 | 0.2 | 0 | 20.7 | **203.1** | 202.4 | 213 |

The columns are grouped slightly differently from the early check's table (its shared runtime is under "Next.js and React" here); the totals compare. The smallest saving on a working page is 22.4 kB (Your profile); `/design`, the kit's preview, saves 14.7.

#### What was built
| | Commit | What | The test that fails on the old code |
|---|---|---|---|
| A | `2b8644637` | The menu table leaves the Help button and the bell (`screens/help.ts`, `screens/bell.ts`) | `src/first-load.test.ts`, a walk over the static imports of every signed-in page |
| B | `7b240ebf7`, `96535c494` | The catalogue compiled in the build (`next.config.ts`, which says how to turn it off) | `src/i18n/precompile.test.ts`: every message both ways, and no sentence with a value read by hand |
| C | `8df27dbe2` | `cn()` with a table of the class kinds in use (`packages/ui/src/cn-classes.ts`) | `cn-classes.test.ts`: every class in the source known, every pair merged as the full table does |
| D | `fbb081122` | The grid's Columns menu fetched on first use (`packages/ui/src/deferred-menu.tsx`) | `first-load.test.ts` |
| E | `11bade325` | `oneOf`, `wordsOf` and `istToday` out of `audit.ts` (11 screens) | `first-load.test.ts` |
| G | `49e432b01` | `components/theme-sync.tsx` apart from the theme switches | `first-load.test.ts` |
| H | `e11030d12`, `2ebde26ab` | The Views menu, its dialogs (`views-dialogs.tsx`) and the row menus of Team members, Dealer credit, Hubs and the board fetched on first use | `first-load.test.ts`; `e2e/deferred-menus.spec.ts` |
| F | `7de41fbef` | `contract-values.ts` only passes values on from 36 files in `contract-values-by-area/`; each value's text is unchanged (compared line by line) | `first-load.test.ts` |
| Limits | `c43d12565` | Each is today's size plus 5 %, rounded up; the average goes from 226 to 195 kB, the least cut is 3 kB (`/design`). The `documents` limits are as they were | `pnpm --filter web js-budget` |
| Documents | `0284d3bb1` | `AGENTS.md` §3, `docs/08-design-system.md` §10, `docs/09-testing.md` §6, one line each | |

**When a menu or dialog cannot be fetched** the button stays usable, a toast says "This did not open. Check your connection and try again.", and the next press tries again. Five journeys hold this with the download blocked, with the keyboard, the focus and axe; they pass on desktop light and on the phone.

New tests: `first-load.test.ts` 8, `precompile.test.ts` 6, `cn-classes.test.ts` 7, `deferred-menus.spec.ts` 5. No file of `components/shell` changed.

**A mistake of mine, found by the journeys and fixed (`96535c494`):** after B, `/design` showed the error screen, because the preview filled three sentences by hand and a compiled sentence is not text. My test had not covered words handed on from `getMessages()`; it does now. No other place in `apps/web/src` does this.

#### Checks
- `pnpm format:check`, `pnpm copy-lint`, `pnpm lint` (whole repository), `pnpm typecheck` (12 of 12, nothing from the cache), `pnpm build`: passed. `js-budget`: "Every page is within its budget (137 pages)".
- Unit tests: `web` 1,761 passed, 1 skipped; `@shakti/ui` 115 passed.
- `pnpm test:security`: **not run**, as above. In its place the `web` security suite alone: 748 passed, 3 skipped, 2 failed, both in `tally-connector.test.ts`, which expects no published connector release; the journeys publish one and releases are append-only. The suites of the server code I touched (notifications, voice recording) pass. The db and domain suites have not run on this branch; nothing under `packages/db` or `packages/domain` changed.
- **Journeys, the whole desktop-light set:** 416 passed, 2 skipped, 4 failed. It ran before the `/design` fix; afterwards `admin.spec` and `deferred-menus.spec` were run again (28 passed). The three still red are red on the old code here too:
  - `leads.spec.ts:66` (WEB-1): the page's HTML weighed 58.6 kB, over 55. The list holds the leads of every earlier run. Taking those out of an earlier copy of the page (57.5 kB, 45 leads) left 49.3 kB with one run's 16 leads. B adds 0.13 kB. CI measured 54.0 kB on 17-12-2026, so watch this one: it is the limit with the least room.
  - `purchase-orders.spec.ts:75` and `:97`: an earlier run had already sent and received the seeded order.
- **Pictures are not verified against the committed baselines.** This VM draws text differently from the Playwright image, and I may not run Docker, so the lead's `e2e:snap` is still needed. Instead I saved my build's desktop-light pictures and ran the old code against them here. All pictures of the 315 old-code journeys that passed match. Eight differ, and I looked at each: different data (a used link, steps already done, more rows), no difference in look. Another 51 old-code journeys stopped on used-up data (I had not seeded again before that run), so any pictures in them were not compared. Desktop dark and phone were not compared.
- Lighthouse: **not run**; it is a GitHub action and is not installed here. CI runs it.
- `check-doc-links.py`: one finding, this run file is linked from no document, as at the early check.
- No list or search query changed, so there is no `EXPLAIN`. Skills: none loaded; the brief names none.

#### Decisions and things to know
- **One new sentence**, `common.openFailed`. The early check expected an existing one, but none said what happened and what to do.
- **Merging F:** `fix/fu-messaging-controls` and `fix/fu-voice-fallbacks` also change `contract-values.ts` and will conflict. Take this branch's file, then put their lines in `contract-values-by-area/files.ts` and `calls.ts`, and the new value's name in the list. `first-load.test.ts` fails if a value is left in the list file.
- **A new class of a kind `cn()` does not know** fails `cn-classes.test.ts`, which names the class; the fix is a line in `cn-classes.ts`.
- **In the first second or two of a page** the toast's own code may not have loaded. If the connection drops then, the button still works on the next press but no sentence shows. The toast already worked this way.
- The shell's `deferred-menus.tsx` does the same job as the new `DeferredMenu`; the two could become one after fu-shell-search merges.
- `js-budget.json` changes, so the pull request waits for the owner's `checks-ok`.

### 23-12-2026, the lead's answer

The database is made fresh by the prep lane, which may do so. The review is in (`review/fu-page-weight`): its findings are fixed first, then the prep runs the security suite and every journey.

### Fixes, 23-12-2026, seat 4, lane 571 (cloud VM, Opus 5.6 at high)
**All seven findings are fixed, each with its test.** No limit in `js-budget.json` changed in this round, and all 137 end below `main`'s; the table for the owner is at the end. Every check I ran passes, except screenshots, which this VM cannot compare.

| # | What a person meets now | Where | Test |
|---|---|---|---|
| 1 | The pressed button shows the kit's waiting look (the spinner, `aria-busy`) until its menu arrives. The Views button does the same while a dialog loads | `packages/ui/src/deferred-menu.tsx`, `apps/web/src/components/screens/views-menu.tsx` | journey "a menu on its way shows on its button…" and "a Views dialog on its way…" |
| 2 | A menu or dialog that arrives late opens only if the person is still where they pressed. Otherwise it stays shut, takes no focus, and opens on the next press | `packages/ui/src/deferred-part.ts` (new) | journey "a menu that arrives after the person went elsewhere stays shut" (types "abc", then "def", and the field reads "abcdef") and the Views dialog one; `deferred-part.test.ts` |
| 3 | "This did not open. Check your connection, then try again or refresh the page." | `messages/en.json` | the five journeys that read it |
| 4 | Presses while it loads count as one: one toast, and the saved views are asked for once | `deferred-part.ts` | journeys "presses without a connection say so once" and "…opens once for several presses"; `deferred-part.test.ts` |
| 5 | Only the first opening by a key puts the focus on the first item by our own code; Radix decides after that | `deferred-menu.tsx` | journey "a menu first opened by a key does not start on its first item for a mouse" |
| 6 | The check that could not fail now can, and the slow download has its journeys | `e2e/deferred-menus.spec.ts` | six new journeys, 11 in all |
| 7 | A count given as text ("3") reads "3 leads" and an empty value shows nothing, as with parsed messages | `apps/web/src/i18n/lenient-format.ts` and `format-message.ts` (new), `next.config.ts` | `precompile.test.ts`: every message with values, given counts as text, `null`, `undefined`, `false`, and with a value left out, compared with the full formatter |

**The tests fail on the old code.** I built the old menu code again and ran the 11 journeys: the five for findings 1, 2, 4 and 5 failed. The sixth new one, a dialog that opens for a person who waited, passes on both; it guards against fixing 2 too strictly. With next-intl's formatter alone, 9 of the 17 cases in `precompile.test.ts` fail.

**On 7:** next-intl's small formatter behaves differently in its two copies. In development it refuses a count given as text, which is the empty sentence the reviewer saw; in production it reads the count, but writes "null". The fix reads the values before either copy gets them. A value left out altogether also wrote "undefined" in production, where it used to show nothing and be logged, so I fixed that with it.

#### Checks
- `pnpm format:check`, `pnpm copy-lint`, `eslint` on `apps/web` and `packages/ui`, `pnpm typecheck` (12 of 12, nothing from the cache), `pnpm build`: passed. `js-budget`: "Every page is within its budget (137 pages)".
- Unit tests: `web` 1,772 passed, 1 skipped; `@shakti/ui` 122 passed.
- `deferred-menus.spec.ts` on the final build, in desktop light, desktop dark and phone: passed. The mouse journey is skipped on the phone.
- **Related journeys, desktop light, one run on the new database** (access, admin, field phones, both handover files, help, labels, lead sources, leads, notifications, orders, purchase orders, public, UAT): 67 passed, 29 failed, 1 skipped, 1 did not run. **All 29 stopped first at a picture comparison**, since this VM draws text differently from the Playwright image. I ran them again without comparing pictures, `customers` and `deferred-menus` with them: 119 passed, 9 failed, 1 flaky. Eight of the 9 had passed in the first run, and I take them to fail because that run used up their data. **The ninth, `project-handover.spec.ts:45`, has not passed in full here:** its first run stopped at its picture, and later runs found the project already completed. The prep's fresh database settles it.
- `check-doc-links.py`: one finding, this run file is linked from no document, as before.
- No table, policy, command or query changed, so no `EXPLAIN`. Skills: none loaded; the brief names none.

#### Left to the prep
- `pnpm test:security` and every journey, each on a fresh database: the one on 54332 is used up. The Linux screenshots: I changed no baseline, and no part of a page looks different until a button is pressed and has to wait.
- Lighthouse, which CI runs.

#### Assumptions
- **Finding 2, "still where they pressed":** the last thing the person pressed or moved the focus to is the button. I do not read where the focus is now, because Safari gives no focus to a pressed button. A press on an empty part of the page, or a finger that starts to scroll, therefore also counts as having left, as it would close an open menu. Going back to the button before the menu arrives counts as being there. This replaces the reviewer's "or on the page body".
- **Finding 3:** "refresh the page", not the reviewer's "reload", because the other sentences of the catalogue say refresh.
- **The limits stay as the build set them.** The fixes add about 0.3 kB to a page, so the margin is a little under 5 % on some pages (4.7 % at the least).
- The company switcher and the profile menu in the top bar still open late in the way finding 2 describes, as they did before this slice. They are fu-shell-search's files, so I left them.
- The first report's count for `cn-classes.test.ts` is 5 tests, not 7, as the reviewer says.
- `docs/08-design-system.md` §10 now says how a late menu behaves.

#### For the owner: every limit, old and new
`apps/web/js-budget.json`, in kB gzip. "Old" is `main` today, "new" is this branch, "size" is the final build. The average goes from 226 to 195; the smallest cut is 3 and the largest 68. No limit went up, and the two `documents` limits (`/sign-in` 6, `/leads` 55) are as on `main`.

| Page | Old | New | Change | Size |
|---|---|---|---|---|
| `/` | 170 | 160 | -10 | 152.3 |
| `/_not-found` | 170 | 160 | -10 | 152.3 |
| `/admin/activity` | 252 | 208 | -44 | 197.8 |
| `/admin/agents` | 247 | 211 | -36 | 200.7 |
| `/admin/agents/concierge` | 244 | 195 | -49 | 186.1 |
| `/admin/agents/concierge/sample` | 199 | 183 | -16 | 174.5 |
| `/admin/agents/copilot` | 245 | 196 | -49 | 186.3 |
| `/admin/agents/copilot/sample` | 199 | 183 | -16 | 174.5 |
| `/admin/agents/orchestrator` | 210 | 187 | -23 | 178.2 |
| `/admin/agents/orchestrator/sample` | 206 | 183 | -23 | 174.5 |
| `/admin/agents/runs` | 205 | 183 | -22 | 174.4 |
| `/admin/agents/runs/[id]` | 205 | 183 | -22 | 174.4 |
| `/admin/agents/shadow` | 243 | 194 | -49 | 184.9 |
| `/admin/agents/sizing` | 210 | 187 | -23 | 178.2 |
| `/admin/agents/sizing/sample` | 206 | 183 | -23 | 174.5 |
| `/admin/integrations` | 258 | 210 | -48 | 199.7 |
| `/admin/integrations/tally` | 205 | 190 | -15 | 181.0 |
| `/admin/privacy` | 255 | 192 | -63 | 183.0 |
| `/admin/privacy/[id]` | 222 | 189 | -33 | 179.9 |
| `/admin/privacy/incidents` | 237 | 192 | -45 | 182.9 |
| `/admin/privacy/incidents/[id]` | 237 | 192 | -45 | 182.9 |
| `/admin/roles` | 235 | 189 | -46 | 179.8 |
| `/admin/roles/[roleKey]` | 207 | 186 | -21 | 177.3 |
| `/admin/users` | 252 | 215 | -37 | 204.7 |
| `/ask` | 205 | 190 | -15 | 180.7 |
| `/calling` | 217 | 199 | -18 | 188.9 |
| `/catalogue` | 263 | 196 | -67 | 186.7 |
| `/catalogue/kits` | 248 | 195 | -53 | 185.5 |
| `/converters` | 247 | 210 | -37 | 200.5 |
| `/converting` | 220 | 202 | -18 | 192.2 |
| `/customers` | 246 | 193 | -53 | 184.2 |
| `/customers/[accountId]` | 212 | 193 | -19 | 184.1 |
| `/dealer-credit` | 237 | 193 | -44 | 183.7 |
| `/design` | 246 | 243 | -3 | 231.3 |
| `/duplicates` | 207 | 188 | -19 | 179.0 |
| `/expenses` | 247 | 198 | -49 | 188.7 |
| `/finance/ageing` | 242 | 192 | -50 | 183.1 |
| `/finance/expenses` | 242 | 191 | -51 | 181.9 |
| `/finance/expenses/[id]` | 237 | 192 | -45 | 183.0 |
| `/finance/expenses/reimbursements` | 237 | 193 | -44 | 183.9 |
| `/finance/job-costs` | 243 | 193 | -50 | 183.9 |
| `/finance/job-costs/[orderId]` | 241 | 190 | -51 | 181.3 |
| `/finance/reconciliation` | 241 | 209 | -32 | 199.1 |
| `/finance/stock-valuation` | 247 | 210 | -37 | 199.6 |
| `/forgot-password` | 175 | 167 | -8 | 159.2 |
| `/home` | 201 | 185 | -16 | 176.4 |
| `/hr/attendance` | 247 | 210 | -37 | 199.8 |
| `/hr/attendance/team` | 248 | 210 | -38 | 200.5 |
| `/hr/holidays` | 246 | 209 | -37 | 198.9 |
| `/hr/incentive-rules` | 246 | 210 | -36 | 199.8 |
| `/hr/incentives` | 249 | 212 | -37 | 202.4 |
| `/hr/leave` | 247 | 210 | -37 | 199.9 |
| `/hr/leave-types` | 245 | 208 | -37 | 197.8 |
| `/hr/offices` | 245 | 208 | -37 | 198.4 |
| `/hr/people` | 242 | 192 | -50 | 183.2 |
| `/hr/people/[id]` | 247 | 210 | -37 | 199.8 |
| `/hr/salary-sheets` | 237 | 191 | -46 | 181.7 |
| `/hr/salary-sheets/[month]` | 237 | 192 | -45 | 182.8 |
| `/hr/shifts` | 245 | 208 | -37 | 198.2 |
| `/imports` | 250 | 196 | -54 | 187.0 |
| `/imports/[entityId]/[jobId]` | 253 | 217 | -36 | 206.3 |
| `/imports/new` | 214 | 194 | -20 | 184.6 |
| `/inbox` | 211 | 193 | -18 | 183.3 |
| `/inventory` | 201 | 185 | -16 | 176.1 |
| `/inventory/counts` | 247 | 210 | -37 | 200.5 |
| `/inventory/counts/[id]` | 223 | 190 | -33 | 180.9 |
| `/inventory/counts/[id]/review` | 247 | 210 | -37 | 200.5 |
| `/inventory/counts/[id]/sheet` | 199 | 184 | -15 | 174.7 |
| `/inventory/dispatch` | 200 | 184 | -16 | 174.7 |
| `/inventory/dispatch/[id]` | 230 | 211 | -19 | 201.2 |
| `/inventory/dispatch/[id]/pick` | 220 | 206 | -14 | 196.0 |
| `/inventory/hubs` | 246 | 210 | -36 | 199.7 |
| `/inventory/reports` | 199 | 182 | -17 | 172.9 |
| `/inventory/reports/[report]` | 237 | 193 | -44 | 183.8 |
| `/inventory/returns` | 200 | 184 | -16 | 174.7 |
| `/inventory/returns/[id]` | 229 | 210 | -19 | 200.2 |
| `/inventory/returns/new` | 219 | 205 | -14 | 195.1 |
| `/inventory/serials/[id]` | 247 | 211 | -36 | 200.6 |
| `/inventory/stock` | 256 | 193 | -63 | 184.3 |
| `/inventory/stock/[entityId]/[itemId]` | 263 | 213 | -50 | 203.0 |
| `/inventory/surplus` | 229 | 210 | -19 | 200.2 |
| `/inventory/surplus/log` | 219 | 205 | -14 | 194.9 |
| `/inventory/valuation` | 258 | 195 | -63 | 186.0 |
| `/inventory/warranty` | 241 | 191 | -50 | 182.3 |
| `/inventory/warranty/[id]` | 208 | 188 | -20 | 178.5 |
| `/knowledge` | 204 | 189 | -15 | 180.0 |
| `/knowledge/files/[knowledgeFileId]` | 204 | 189 | -15 | 179.4 |
| `/knowledge/playbook` | 211 | 191 | -20 | 181.9 |
| `/leads` | 262 | 194 | -68 | 185.0 |
| `/leads/board` | 238 | 193 | -45 | 184.1 |
| `/leads/new` | 203 | 188 | -15 | 179.0 |
| `/leads/walk-in` | 203 | 188 | -15 | 178.9 |
| `/messages` | 214 | 195 | -19 | 186.0 |
| `/orders` | 242 | 193 | -49 | 183.5 |
| `/orders/[entityId]/[orderId]` | 231 | 212 | -19 | 201.5 |
| `/orders/new` | 210 | 190 | -20 | 181.0 |
| `/price-master` | 264 | 213 | -51 | 202.9 |
| `/privacy` | 167 | 160 | -7 | 152.3 |
| `/procurement` | 237 | 193 | -44 | 183.7 |
| `/procurement/compare` | 209 | 189 | -20 | 180.0 |
| `/procurement/orders` | 241 | 191 | -50 | 181.8 |
| `/procurement/orders/[id]` | 242 | 210 | -32 | 200.0 |
| `/procurement/orders/[id]/edit` | 203 | 188 | -15 | 179.1 |
| `/procurement/orders/[id]/receive` | 225 | 206 | -19 | 196.0 |
| `/procurement/orders/new` | 203 | 188 | -15 | 178.8 |
| `/procurement/receipts` | 240 | 208 | -32 | 198.3 |
| `/procurement/vendors` | 237 | 193 | -44 | 183.7 |
| `/projects` | 242 | 192 | -50 | 183.3 |
| `/projects/[entityId]/[projectId]` | 243 | 225 | -18 | 214.2 |
| `/projects/cmc` | 224 | 205 | -19 | 195.2 |
| `/projects/documents` | 219 | 205 | -14 | 195.3 |
| `/projects/schedule` | 231 | 213 | -18 | 202.8 |
| `/projects/subsidy` | 199 | 183 | -16 | 174.4 |
| `/quotes` | 242 | 192 | -50 | 183.1 |
| `/quotes/[entityId]/[quoteId]` | 221 | 208 | -13 | 197.7 |
| `/quotes/new` | 211 | 191 | -20 | 182.2 |
| `/reports` | 199 | 182 | -17 | 172.9 |
| `/reports/[report]` | 258 | 195 | -63 | 185.7 |
| `/reports/job-cost-variance` | 260 | 197 | -63 | 187.6 |
| `/set-password` | 175 | 168 | -7 | 160.0 |
| `/settings/checklists` | 209 | 189 | -20 | 180.0 |
| `/settings/companies` | 235 | 189 | -46 | 180.4 |
| `/settings/document-requirements` | 219 | 204 | -15 | 194.5 |
| `/settings/lead-sources` | 210 | 190 | -20 | 181.2 |
| `/settings/lenders` | 202 | 187 | -15 | 177.7 |
| `/settings/notifications` | 202 | 188 | -14 | 178.4 |
| `/settings/payment-terms` | 208 | 188 | -20 | 178.8 |
| `/settings/pipelines` | 210 | 190 | -20 | 181.2 |
| `/settings/profile` | 206 | 191 | -15 | 181.8 |
| `/settings/project-steps` | 208 | 188 | -20 | 179.3 |
| `/settings/tax` | 235 | 190 | -45 | 181.5 |
| `/settings/whatsapp-templates` | 207 | 188 | -19 | 178.5 |
| `/sign-in` | 175 | 170 | -5 | 161.8 |
| `/tally-checks` | 236 | 191 | -45 | 181.8 |
| `/targets` | 209 | 189 | -20 | 180.2 |
| `/two-factor` | 175 | 169 | -6 | 160.8 |
| `/voice` | 206 | 191 | -15 | 181.8 |

## Review

### Review, 23-12-2026, seat 6, lane 523 (Opus 5.6 at high)
**Verdict:** no critical and no high finding, so nothing here blocks the merge. Two medium findings are about a slow connection, and both can be fixed in `deferred-menu.tsx`; I advise fixing 1, 2 and 4 together before the merge. No limit rose.

**How I tested the menus:** I built the branch with one temporary public page that holds the real `GridViewsPreview` (the grid, Columns and Views), the toasts and one text field, and drove it with Chromium 1248. The page was then deleted. *Confirmed* below means I saw it happen or, where it says so, read the whole path.

| # | Severity | Where | What is wrong, and when a person meets it | Fix |
|---|---|---|---|---|
| 1 | Medium, confirmed | `packages/ui/src/deferred-menu.tsx:111`, `packages/ui/src/button.tsx:74` | **The button shows nothing while its menu loads.** `DeferredMenu` sets `aria-busy`, but `Button` writes its own `aria-busy` after the props it is given, so it is lost. With the download held for 3 seconds the button had no `aria-busy` and looked as if it was only hovered. The Views dialogs have no waiting state either: `useDeferredPart` returns `pending` and `views-menu.tsx` does not use it. On a weak phone signal Columns, Views and a row's Actions look dead. Point 3 of the brief asks for a waiting state. | Give the trigger the kit's own `pending` look, and the Views button too while a dialog loads |
| 2 | Medium, confirmed | `deferred-menu.tsx:101`, `views-menu.tsx:88` | **A menu or dialog that arrives late takes the keyboard from the person.** I pressed Columns, clicked into the text field and typed "abc"; the menu opened 3 seconds later and the next letters, "def", did not reach the field. With Save as a new view, the dialog opened in the same way and took the focus. Before this slice both opened at once. The shell's two menus already behave this way, by reading. | When the code arrives, open only if the focus is still on the trigger or on the page body |
| 3 | Low, confirmed for the 404; plausible for a release | `messages/en.json:1779` | **The sentence can give advice that never works.** A file that answers 404 shows the same "Check your connection and try again." If a new release removes the old files while a page is open, every press fails until the page is reloaded. I do not know whether the new hosting keeps old files. | Add the reload: "This did not open. Check your connection, then try again or reload the page." Change the constant in `deferred-menus.spec.ts` with it |
| 4 | Low, confirmed | `deferred-menu.tsx:23` | **Presses while it loads or fails add up.** Three presses with no connection gave three equal toasts. Two presses on Views before the menu arrives also ask for the saved views twice (by reading). | Ignore a request while one is running |
| 5 | Low, confirmed | `deferred-menu.tsx:93` | **The first opening decides all later ones.** After a first opening by keyboard, opening by mouse also puts the focus on the first item, which is then highlighted. Radix does that for the keyboard only. | Use `focusFirstItem` for the first opening only |
| 6 | Low, confirmed by reading | `e2e/deferred-menus.spec.ts:34` | **One check cannot fail:** `not.toHaveAttribute('aria-busy', 'true')`, because of finding 1. No journey covers a slow download, so 1 and 2 were not seen. | Add a journey with a delayed download: the button is busy, and the focus stays where the person went |
| 7 | Low, confirmed | `next.config.ts`, `precompile.test.ts` | **The compiled messages are stricter than the parsed ones, and nothing says so.** A count given as text (`"3"`) used to read "3 leads"; now the sentence is empty. An empty value (`null`) used to show nothing; now it shows the word "null". The test compares well-typed values only. **No call in the app does this today** (see below). | One line in the comment of `next.config.ts`: a count must be a number, and a value is never empty |

**Watch, not a finding:** the HTML of `/sign-in` weighs 5.94 kB against its limit of 6 kB in this build. I did not measure it on `main`.

**A small correction to the report:** `cn-classes.test.ts` has 5 tests, not 7.

#### Confirmed by running it
- **`pnpm test:security` in full, on this slot's empty database: passed.** db 3,554, domain 2,742, web 750 with 3 skipped. This answers the first of the two checks the builder could not run. The database is no longer empty.
- **The limits:** all 137 pages have the same names as on `main`, every limit is lower (the least cut is 3 kB), each is today's size plus 5 % rounded up, and the `documents` limits are unchanged. `pnpm build` and `js-budget` on a clean build: every page within its budget.
- **Unit tests:** `web` 1,761 passed, 1 skipped; `@shakti/ui` passed; `pnpm copy-lint` clean.
- **A menu that cannot be fetched** (connection cut, or a 404): the toast shows, the button stays usable, and once the connection is back the next press opens the menu. If the connection drops before the toast's own code has loaded, no sentence shows, as the builder reported; the next press still works.
- **Keyboard and focus:** Enter and the down arrow open on the first item that is on; Escape gives the focus back to the button; Save, Rename and Delete open, take the focus and give it back. A tap on a phone-sized screen opens Columns, which looks right.
- **The first frame:** no layout shift on the test page, and the Columns button keeps its place and size after its menu has loaded. With a dark theme saved on a light device, 20 loads of two pages never drew content before the theme was set. The theme's script and the root layout are unchanged.
- **Compiled against parsed messages with odd values:** I ran 8 kinds of message with 18 values, which gave finding 7. I then had TypeScript check all 8,639 translator calls, 1,345 of them with values, for a count that is not a number, a date in a plain place, or an empty value: none. The few calls whose message the script could not find by name I looked through by hand only in part.
- **The guards work:** a class of an unknown kind, a static menu import and an import of `audit.ts` put in by hand each failed the right test.
- **`contract-values.ts`:** all 236 values have the same names and contents as on `main`.

#### Checked by reading only
- The moved row menus of Team members, Dealer credit, Hubs and the board keep the same items, conditions and order. The Views dialogs keep the same forms and actions.
- The `?` key, the bell's interval, `theme-sync.tsx`, the notices' agent line and the recording's names do what they did. No permission, command, policy or query changed.
- Counts read from the database: the queries I looked at turn them into numbers before they reach a sentence.

#### Not checked
- **No journey was run,** since I cannot sign in here. I read `deferred-menus.spec.ts`; I did not run it, `leads.spec.ts`, `purchase-orders.spec.ts` or any other. The builder's three red journeys still need their run on a fresh database.
- Real pages with their data, the row menus and the board in a browser, a real screen reader, axe, other browsers than Chromium, the Linux screenshots, dark and phone pictures, and Lighthouse.
- `pnpm typecheck` and lint on their own; the build's type check passed.

## Integration prep

### 23-12-2026, seat 4 (cloud VM, Opus 5.6 at high)
**Result: green on `main` `abe37e9fa` (#446), the `main` of the moment I started.** The three journeys that stayed red, and `project-handover.spec.ts:45`, pass on a fresh database in all three projects. No picture changed.

**Before the pull request: `main` moved while the checks ran, and the branch now conflicts with it.** #447, #448 and #449 merged; `main` is `fc61968fd`. I did not take it, as the lane fixes the `main` of the start. A dry merge gives one conflict, in `apps/web/src/screens/contract-values.ts`: #449 (fu-field-jobs) adds `'no_place'` to `ATTENDANCE_DAY_MARKS`, which this branch moved. To resolve it:
1. Keep this branch's `contract-values.ts`.
2. Add `'no_place',` after `'worked_on_day_off',` in `ATTENDANCE_DAY_MARKS` of `contract-values-by-area/attendance.ts`. `contract-values.test.ts` compares the list with the contract's.
3. Run the checks again for what #449 touches: the `web` unit tests, the build and `js-budget`, the security suite (its migration 0415 is new) and `attendance.spec.ts`, whose expectations it changes.

#### The merge
- Merge commit `4f1bd04be`, no conflict. It brings #441 to #446, with `main`'s last migration 0414.
- **Migrations:** the slice has none, so nothing was renumbered (`renumber-migrations.mjs`: "no branch-only migrations"). `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` and `machines:docs` changed no file.
- **Redefinitions:** none to compare. The branch differs from `main` in no file of `packages/db`, `packages/domain` or `packages/contracts`, so it redefines no function, check or foreign key.
- **`contract-values.ts`:** `main` had not changed it between `05b5fee86` and `abe37e9fa`, so no value had to move. Neither fu-messaging-controls nor fu-voice-fallbacks is on `main` yet.
- **Files both sides changed,** four, merged by git and read: `AGENTS.md`, `en.json`, `screens/audit.ts` (`main`'s `auth.mobile.second_factor` is in it) and `voice/recording.ts` (`main`'s check for JSON and the slice's translator are both in it). No key appears twice in `en.json` or `js-budget.json`.
- **The slice's guards** on the merged code: `first-load.test.ts` and `precompile.test.ts` pass, so `main` brought no static import of a deferred menu or of `audit.ts` and no message read by hand.
- **The VM, not the code:** after the merge moved pnpm to 12.10.1, Turbo stopped with "Exec format error", because pnpm's switch to the new version was half finished. `repair_pnpm_self_install` in `lib.sh` completed it. The offline install lacked registry data, so the install used the registry, from the lockfile.

#### `integrate.sh`, in four parts
| Part | Verdict |
|---|---|
| install, lint, format, copylint, generated, typecheck | `INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0 |
| unit | `INTEGRATION PARTIAL (unit)`, rc=0 |
| security, dbverify | `INTEGRATION PARTIAL (security dbverify)`, both rc=0 |
| audit, build, jsbudget, gitleaks | `INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, every step rc=0 |

- **Unit tests:** `web` 1,782 passed, 1 skipped; `@shakti/domain` 4,266; `@shakti/contracts` 378; `@shakti/field` 185; `@shakti/db` 208; `@shakti/tally-connector` 148, 1 skipped; `@shakti/tokens` 146; `@shakti/ui` 122; `@shakti/voice-agent` 62; `@shakti/voice` 51; `@shakti/copy-lint` 20. Turbo: 12 of 12 tasks, none from the cache.
- **Security suite:** db 3,555 passed, domain 2,746 passed, web 779 passed and 3 skipped. `db:verify`: "every migration is applied as it is on disk".
- **Page weights:** "Every page is within its budget (137 pages)". The same 137 pages as on `main`, every limit below `main`'s, the two `documents` limits unchanged. I changed no limit. The fullest page is `/settings/tax`, 181.5 of 190 kB.
- **Audit:** nothing new; 7 findings already accepted. **Secret scan:** 21 commits, no leaks.

#### Journeys and Linux baselines
One run a project in the Playwright image, each on a fresh database, with `--update-snapshots=changed`:

| Project | Passed | Failed | Flaky | Skipped | Pictures new or changed |
|---|---|---|---|---|---|
| desktop-light | 426 | 0 | 0 | 2 | 0 |
| desktop-dark | 405 | 0 | 0 | 23 | 0 |
| phone | 405 | 0 | 0 | 23 | 0 |

- **`leads.spec.ts:66`, `purchase-orders.spec.ts:75` and `:97`, and `project-handover.spec.ts:45`: passed in all three projects.** The used-up database was the cause, as the reports supposed.
- **No picture to look at or commit,** so there is no baselines commit. That is what the slice expects: a page looks different only while a pressed button waits. `--update-snapshots=changed` leaves a difference under the 300-pixel allowance unrecorded.
- `deferred-menus.spec.ts`: its 11 journeys pass in both desktop projects; on the phone 10 pass and the mouse one is skipped, as meant.

#### Left open
- The newer `main`, above. The review's seven findings are all fixed, and the fixes left nothing else open.
- The comparing run of the pictures and Lighthouse are CI's, on the pull request.
- `js-budget.json` changes, so the pull request waits for the owner's `checks-ok`.
- `check-doc-links.py`: one finding, this run file is linked from no document, as before.

### 23-12-2026, seat 4, lane 610 (cloud VM, Opus 5.6 at high): on the queue
**Result: green on `origin/fix/fu-projects-truth` `89a8a3144`,** which holds `main` `fc61968fd` (#447 to #449), fu-finance-speed (#450) and fu-projects-truth. The merge commit is `8a84da7c4`. No limit was raised and no page passed its own. This replaces the conflict noted in the entry above.

**While the checks ran,** #450 merged (`main` is `fcae5097c`) and `fix/fu-projects-truth` took `main` in (`eca95b8d3`). That commit changes no file, and a dry merge of it here gives the tree I tested, so the checks stand. I did not take it in.

#### The merge
- **One conflict, `contract-values.ts`,** resolved as that entry says: this branch's file is kept, and `'no_place'` is in `contract-values-by-area/attendance.ts`. fu-projects-truth and fu-finance-speed added nothing to the list.
- **Static imports:** no new one of `audit.ts` or of a deferred menu. I read every import the queue adds to `apps/web/src`, and `first-load.test.ts` passes.
- **Migrations:** the slice still has none, and the queue's 0415 to 0418 are as they were. `pnpm db:generate` reports no changes, and `pnpm db:docs` and `machines:docs` changed no file. Nothing under `packages/db`, `packages/domain` or `packages/contracts` differs from the queue's head, so no function, check or key is redefined. No key appears twice in `en.json`.
- **This file is linked** from `docs/08-design-system.md` §10, at its lines on late menus. `check-doc-links.py`: 0 findings.

#### Checks
- **Typecheck:** 12 of 12 tasks, none from the cache. `eslint` on `apps/web/src/screens`: passed.
- **`integrate.sh`:** `INTEGRATION PARTIAL (format copylint generated unit build jsbudget gitleaks)`, every step rc=0.
- **Unit tests:** `web` 1,907 passed, 1 skipped. The other packages ran too: domain 4,268, contracts 378, field 250, db 208, tally-connector 148 and 1 skipped, tokens 146, ui 122, voice-agent 62, voice 51, copy-lint 20.
- **Page weights:** "Every page is within its budget (137 pages)". No page is close to its limit: the fullest are at 95.5 %, and the least room is 7.7 kB, on `/`, `/_not-found` and `/privacy`. The pages the queue changed, in kB:

| Page | Before the queue | Now | Limit |
|---|---|---|---|
| `/projects/[entityId]/[projectId]` | 214.2 | 214.5 | 225 |
| `/projects/schedule` | 202.8 | 201.5 | 213 |
| `/projects/documents` | 195.3 | 195.7 | 205 |
| `/projects/cmc` | 195.2 | 195.7 | 205 |

Seven more pages moved by 0.7 kB or less; the other 126 did not move.

#### Journeys, desktop light
- **The changed pages first,** on the empty database: projects, project visits, handover, quality and costs, attendance, schedule, visits, subsidy, both documents files and the late menus. 64 passed, 1 skipped.
- **That run rewrote three pictures, and I did not keep them:** `projects-engineer` lacked project 0081, which belongs to the orchestrator's journey, not in that run. In `schedule-visit-clash` and `visit-book-from-free-times` only the masked column of the page behind the dialog had moved.
- **To be sure, I ran the whole desktop-light set on a fresh database: 430 passed, 2 skipped, none failed or flaky, no picture changed.** So the three came from the partial run, and there is no baselines commit. The four journeys named in the entry above pass again.

#### Not run
- The security suite on this merge. It was not asked for. The slice changes nothing in the database or the commands, so its last full runs are this file's on `abe37e9fa` and fu-projects-truth's own prep.
- The journeys and pictures in desktop dark and phone, whole-repository lint, `db:verify` and the audit on this merge. CI runs them on the pull request, with Lighthouse and the comparing picture run.
