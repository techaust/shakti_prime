# fu-web-types: the types of the web app are checked again in the memory CI has

**Branch:** `fix/fu-web-types`, from `join/two`. **Tier C.** The lead reads it. **Model:** Opus 5.6 at high. **Urgent:** every join waits for it.

Since `feat/vs-sales` came into `join/two` (`241cf5805`; the round before, `48dc4ad91`, passed in 2 min 38 s) `web`'s typecheck on GitHub ends after two minutes at 4 GB, "JavaScript heap out of memory" (run 51798536252). No error of a type is known, because none is reached.

1. **Measure before you change anything:** `tsc --noEmit --extendedDiagnostics` with a heap large enough to end (`NODE_OPTIONS=--max-old-space-size=12000` if the VM has it), at `48dc4ad91` and at `join/two`; then `--generateTrace` and look for the few expressions that cost the most instantiations. The usual cause here is a translator: one of a part of the catalogue given where one of the whole is asked for, or a key made of a template over a wide union (`t(\`…${kind}.${x}\`)`). `feat/vs-shell-panels` found one such line in `shadow-review-sheet.tsx`: without its annotation the check went from never ending to 1 min 40 s.
2. **Mend the cause, not the limit:** no heap is raised in CI, no `any`, no `@ts-expect-error`, no file left out. A wide key gets a narrower type or a table; a translator is taken by the part it uses.
3. Then every error of a type that comes to light, in `web` and its journeys (`apps/web/e2e`): mend what is a slip of the joins; name what is not.
4. Say in the report what the check takes now, in time and memory, beside `48dc4ad91`, and what would keep it from growing back (a line of `docs/09-testing.md` is enough).

**Push each mend as soon as it stands,** as a commit of its own: the lead takes it at once. `report: fu-web-types done`.

## Report

### 25-12-2026, 20:54, the lead: the types pass again; one thing more of the same kind

Your two commits are in `join/two`, and GitHub's typecheck passes at `90c80fe3e`. Thank you, seat 19: the cause and not the limit.
**5. Three pages stand over their weight there:** `/inbox` 193.1 of 193, `/admin/privacy/[id]` 189.8 of 189, `/targets` 189.6 of 189. No limit is raised. Find what each loads at first that it only needs after a press, or what a small import drags in (the formats, the commas' words, the kit as a whole), and mend it where it helps every page. `feat/vs-shell-panels` comes in soon and changes the frame: measure again on `join/two` when it is there. The same word at the end of the report, and SC1 to SC7 (lane 1203) after it.

### 25-12-2026, seat 19 (cloud): the report on the types

**What it was.** Growth, not one line. `48dc4ad91` already held 4,087 MiB of live memory after its check, against GitHub's 4,096; the two joins after it (`feat/vs-sales`, `feat/vs-returns`) brought 73 MiB more, and the check died. No translator is behind it: the line of `shadow-review-sheet.tsx` was already mended here, and no other translator is typed by the whole catalogue. It did not hang either: with 12 GB the head ended in 2 min 3 s.

**How it was found.** The compiler's own API, run file by file, then a copy of it outside the repository that counts the types and symbols each expression makes. Two expressions stood far above the rest: the registry's `satisfies Record<string, AnyCommand>` (171,646 types) and the second `drizzle()` of `client.ts` (101,357); then the events' catalogue (44,916), the items' specifications (31,650) and the endpoints (23,634).

| `web`, whole check | `48dc4ad91` | Head before (`d39298468`) | Now (`fcfbebb4d`) |
|---|---|---|---|
| Types | 1,724,867 | 1,754,778 | 1,599,244 |
| Instantiations | 12,201,797 | 12,570,462 | 11,834,599 |
| Symbols | 5,526,578 | 5,615,391 | 5,330,744 |
| Live memory at the end, after a collection | 4,087 MiB | 4,160 MiB | 3,973 MiB |
| "Memory used" as `tsc` prints it, 12 GB allowed | 4.25 GB | 5.33 GB | not run |
| At `--max-old-space-size=4096` | ends, 190 s (another check beside it) | out of memory | ends, 138 s |

`tsc`'s own "Memory used" includes what is not yet collected, so it moves with the heap allowed; the live figure is the one to compare. The plain `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter web typecheck` passes in 2 min 25 s. `ci.yml` sets no heap: GitHub's runner died at 4,084 MB, so 4,096 stands for it here.

**The mends**
- `f4627676f`: `home-waiting.ts` still imported `warrantyListHref`, which vs-returns took away, so Home's list of claims with a supplier had no address. The address is the same as before. This was the only error of a type in `web` and its journeys.
- `1a7546d4f`: `home-work.test.ts` in the domain still read `listWarrantyClaims`, gone the same way; it reads `listClaimWork` now.
- `fcfbebb4d`: the registry, the events, the specifications, the score factors, the sync records and the endpoints are held to `z.core.$ZodType`; a command in the registry is still held to everything else a command is (`RegisteredCommand`). Types only. `client.ts` makes both pools' clients with one function, the same call as before. 187 MiB less, eight files.

**It is not well inside 4 GB.** About 120 MiB are free, and two large joins took 73. What is left is spread over the whole project: the program alone, before any check, takes 1,630 MiB. The ways on, for the lead:

| Choice | Live memory | Time | What it costs |
|---|---|---|---|
| One pass, as now | 3,973 MiB | 138 s | the next few joins may break it |
| Hold commands to the core type everywhere (`Command`, `executeCommand`, `AnyCommand`) | 3,801 MiB | about the same | 47 files; every test that calls `command.input.safeParse(x)` writes `z.safeParse(command.input, x)`; tried whole in `web`, taken back to keep this small |
| Two passes: app, journeys, scripts and `apps/web/tests`; then every test (`apps/web/tests` again) | 3,570 and 3,581 MiB | 113 and 117 s | a second `tsconfig` and a change of the `typecheck` script |
| Three passes: app; journeys, scripts and `apps/web/tests`; the tests beside the code | 3,084, not measured together (2,450 and 2,583 apart), 3,322 MiB | 94, 52 and 58, 104 s | the same, and one more |

No split in two that was measured comes under 3.4 GB, since the tests import nearly the whole app. Each was run with the compiler's API over the same options, every file in at least one pass and no error in any.

**Checks.** Typecheck of `contracts`, `db`, `domain` and `web`: no error. Unit tests: domain `src/command`, `src/sync` and `src/ai` 978 passed, web `src/screens` 1,390 passed, contracts and db all passed. ESLint and Prettier on the changed files: clean. `docs/09-testing.md` §7 has the line that keeps it from growing back.

**Not checked:** the suites on a real Postgres (the database is stopped on this lane), so `home-work.test.ts` is typechecked but not run, and neither is the reader's pool; no journeys; `join/two` after `d39298468`. The lead's point 5 (the weight of three pages) is not begun.

### 25-12-2026, 21:08, the lead: seven pages since the customers came in

By the build of `c86718c39`: `/admin/privacy/[id]` 189.8 of 189, `/inbox` 193.3 of 193, `/leads/board` 193.1 of 193, `/leads/new` and `/leads/walk-in` 188.7 of 188, `/reports/[report]` 195.1 of 195, `/targets` 190.5 of 189. `/targets` and `/inbox` grew without a change of their own, so something shared did: that is the place to look first. No limit is raised.

### 25-12-2026, 21:08, the lead: two passes, before the weight

A finding measured to the last expression, and the honest word that it is not well inside: thank you. **Of your choices: two passes** (the app with its journeys, scripts and `apps/web/tests`; then every test), run one after the other by `web`'s `typecheck` script, so that CI and everybody's `pnpm typecheck` do both. Its terms:
- **every file that one pass checks today is checked by at least one of the two,** held by a test or a script that compares the file lists with the one `tsconfig` of now, so that a new folder cannot fall between them; the options are the same.
- `turbo.json`'s inputs and the script's cache stay right; the editor keeps one project.
- a change of a `scripts` key waits for the owner's `checks-ok`: say in the report what a reader of the pull request has to look at.
Push it first, as a commit of its own: `feat/vs-shell-panels` is about to come. The weight of the seven pages (above) after it, then SC1 to SC7. The core type everywhere is a good follow-up and stays one.

### 25-12-2026, 21:33, the lead: the panels are in; eleven pages, by the build of `cf86c7920`

Take `origin/join/two` first. This list replaces the one of 21:08.

| Page | Now | Limit |
|---|---|---|
| `/calling` | 198.4 | 196 |
| `/leads/board` | 194.1 | 193 |
| `/leads/new`, `/leads/walk-in` | 189.0 | 188 |
| `/admin/privacy/[id]`, `/targets` | 189.7 | 189 |
| `/inbox` | 193.5 | 193 |
| `/converting` | 200.4 | 200 |
| `/admin/agents/runs` | 183.3 | 183 |
| `/inventory/returns` | 184.1 | 184 |
| `/settings/notifications` | 188.0 | 188 |

Where to look first: `list-filters.tsx` with `no-signal-hold.ts` (every list); `screens/format.ts` and what comes with it now that the device names and the count have files of their own; the co-pilot's panel, which Calling loads later on both sides; and what `FormPage` drags into a page that has no form. Mend what helps every page before a single one. `fix/fu-two-tabs` adds 0.2 to 0.6 kB to every staff page soon: **leave a page at least 0.6 kB of room where you can,** and say where not. No limit is raised.

### 25-12-2026, seat 19 (cloud), lane 1207: the two passes

`f7bc47c58`, four files, all in `apps/web`: `package.json`, `tsconfig.app.json`, `tsconfig.tests.json` and `src/typecheck-passes.test.ts`. Measured on this tree, which holds `join/two` at `9cb4d7ba6`.

| Project | Files it names | Files it reads | Live memory | Time, alone |
|---|---|---|---|---|
| `tsconfig.json`, the one pass of before | 3,124 | 8,632 | 4,009 MiB | 134 s |
| `tsconfig.app.json`: the app, journeys, scripts, `apps/web/tests` | 2,566 | 7,932 | 3,605 MiB | 117 s |
| `tsconfig.tests.json`: the tests beside the code and `apps/web/tests` | 676 | 7,609 | 3,619 MiB | 117 s |

Both end at `NODE_OPTIONS=--max-old-space-size=4096` through `pnpm --filter web typecheck`, in 4 min 18 s together. The one pass had 87 MiB left on this tree; each of the two has about 480. The tests of the scripts and of the journeys' helpers stand in the first pass, with their folders.

**No file between them.** `tsc --listFilesOnly` of the two, put together, is the list of the one, file for file. The unit test compares what each project names itself, since what they import follows from that and the options: it takes a second instead of three programs. It takes the projects from the `typecheck` script itself, and holds each to the same options and to the declarations that no import brings. Seen to fail with a folder left out of the first pass, with the second pass taken out of the script, and with `strict` off in one.

**A planted error** in `e2e/support` failed the first pass and one in a `src/*.test.ts` the second, each named with its file; both are taken out. When the first pass fails the second does not run, and the output names `tsconfig.app.json` as the pass that failed; `pnpm run --no-bail` would run both but ends with 0, so it is not used.

**What stays:** `tsconfig.json`, so the editor, ESLint and Next.js keep one project, and what `next build` writes there is taken over by the first pass; `turbo.json` and `.github`. Turbo already counts all three `tsconfig` files among the task's inputs (`--dry=json`). It does not count the root's `tsconfig.base.json`, for any workspace; that was so before.

**For `checks-ok`,** what a reader of the pull request looks at:
1. `apps/web/package.json`: `typecheck` runs `typecheck:app` and then `typecheck:tests`, joined by `&&`; each is `tsc --noEmit -p` and its own file, and nothing after it swallows a failure.
2. `apps/web/tsconfig.app.json`: only `exclude` is its own, and beyond `tsconfig.json`'s it names the tests in `src` alone.
3. `apps/web/tsconfig.tests.json`: only `include` is its own, and it names those same tests.
4. Neither has `compilerOptions`; `src/typecheck-passes.test.ts` compares the files and the options, and is an ordinary test, which the label does not guard.

**Left as ruled:** `apps/web/tests` is checked in both passes. Without it the second took about 260 MiB less on the tree of lane 1202, and no file would be lost. Not run: the whole unit suite of `web`, `next build`.

### 25-12-2026, seat 19 (cloud): the weight of the pages

**One shared cause, one mend: `eaeebb1a2`.** The root error screen and the root "not found" screen stand in the first load of all 201 pages, and each brought a copy of Next.js's own link there, beside the one the frame has. Both go home by a plain link now, as the last-resort error screen does. Every staff page is 6.5 kB lighter, every public page 3.2 kB. The words, the look and the address are the same; the way home loads the home screen afresh.

In bytes: `f8fc46d0b` is `join/two` (`082b53011`) in this branch without the mend, `eaeebb1a2` is the same with it.

| Page | `f8fc46d0b` | `eaeebb1a2` | Limit | Room |
|---|---|---|---|---|
| `/calling` | 198,429 | 191,910 | 196,000 | 4,090 |
| `/leads/board` | 194,120 | 187,588 | 193,000 | 5,412 |
| `/leads/new` | 189,047 | 182,513 | 188,000 | 5,487 |
| `/leads/walk-in` | 189,047 | 182,513 | 188,000 | 5,487 |
| `/admin/privacy/[id]` | 189,737 | 183,208 | 189,000 | 5,792 |
| `/targets` | 189,690 | 183,157 | 189,000 | 5,843 |
| `/inbox` | 193,544 | 187,013 | 193,000 | 5,987 |
| `/converting` | 200,380 | 193,855 | 200,000 | 6,145 |
| `/admin/agents/runs` | 183,358 | 176,826 | 183,000 | 6,174 |
| `/inventory/returns` | 184,092 | 177,559 | 184,000 | 6,441 |
| `/settings/notifications` | 188,015 | 181,478 | 188,000 | 6,522 |

No page is over its limit, and none is nearer to it than before. No page has under 500 bytes of room: the least is Calling's, so the 0.2 to 0.6 kB of `fix/fu-two-tabs` fit everywhere. No limit is raised.

**What made the pages grow.** The copies are old: the build of 23-12-2026 (`fu-hr-leave`) has them already. The joins only used up what room was left. From `vs-returns` to `c86718c39` with one commit the frame grew by 348 bytes (the tab's name kept while the next page comes, more words for errors), and by 319 more with the panels; the rest is each page's own: the groups of choices and the changes' foot on Targets (4.6 kB), one call sent at a time and the last one held on the Agent Inbox (0.4 kB). `/inbox` and `/targets` had little room to begin with.

**So that it does not come back:** `app/error.test.tsx` holds both screens to a plain link.

**Where to look when a page is short again** (measured, not mended, since no page needs it now): the merging of class names with the buttons is 6.2 kB of the frame, the shell itself 6 kB, the messages' formatter 4.3 kB.

**Checks on `eaeebb1a2`:** the build; `js-budget`, all 201 pages inside; `format:check`; ESLint on the changed folder; the unit tests of `src/app`, `src/components` and `src/i18n`, 2,419 passed in 270 files, two of them new; both passes of `web`'s typecheck. A production server of the same change, made before the panels came in, answered three unknown addresses with status 404 and the plain link home.

**Not checked:** no journey ran and no picture was compared. No journey opens the two root screens: those that look for "We couldn't find this screen" are signed in, and see the frame's own, which is not changed. So the click home was not tried in a browser, and the root error screen was not seen there. The other unit tests of `web` did not run, nor did the suites on a real Postgres.

**Where it stands**
- Done and pushed: the merge `f8fc46d0b` and the mend `eaeebb1a2`. The mend needs `join/two` with the panels under it.
- Half done: nothing.
- Next: the journeys `access` and `shell` on this build (`apps/web/.next` of this worktree), which the seat runs, as the frame and its "not found" screen are drawn there; no picture should change; then `fix/fu-two-tabs`, and measure again.
- How to measure: `pnpm build`, then `pnpm --filter web js-budget`. For what a page carries: `apps/web/.next/diagnostics/route-bundle-stats.json` names each page's `firstLoadChunkPaths`; a module's number (`,747231,`) found in two files of one page is loaded twice.

### 25-12-2026, seat 19 (the seat session): two journeys on the build with the mend

`access.spec.ts` and `shell.spec.ts` in the Linux image, on the build of `eaeebb1a2`, each project on a fresh database: 95, 95 and 106 passed (desktop light, desktop dark, phone). The only failures are seven comparisons of pictures:

| Picture | Projects | What differs |
|---|---|---|
| `access.spec.ts/not-found-tele-caller` | all three | the staff frame's not-found screen has its newer look: in the middle, near the top |
| `shell.spec.ts/settings` | all three | the list has *Call results and scores* and *Referral partners* |
| `shell.spec.ts/phone-bar` | phone | the five places stand a few pixels apart from before |

**None comes from the mend:** it changes `app/error.tsx` and `app/not-found.tsx` alone, and none of the three pictures shows either. The baselines are older than the joined screens. They are the same files on `join/two` at `b80598ef2`, so its run on GitHub is expected to fail on them until they are drawn again there. They were not drawn again here, since `join/two` has moved on past this tree.

Not tried in a browser: the link home on the two root screens.

## Review
