# The error sentences are loaded once, not with every page

| | |
|---|---|
| Branch | `fix/fu-error-words` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): how every screen shows a failure |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 24-12-2026; built by Opus 5.6 at high, seat 6, 23-12-2026 |
| State | built, waiting for its review |
| Next step | the review lane |

## Brief
Found by `vs-leads` (question 1 of its early check): the 955 sentences of `errors` are 27.9 kB of the 54.2 kB a staff page sends, with every page and every visit, and each new sentence adds about 28 bytes to all of them. Twelve areas are about to add theirs. **Needs:** nothing unmerged.

1. **One file, kept by the browser.** The sentences a browser may need are built into a file with its content in its name, served from our own address with a year's cache, as `menu-icons.svg` and the compiled messages are. No page carries them any more.
2. **A failure is never without its sentence.** The file is asked for quietly after the page stands, so it is there before the first press on an ordinary line. When a failure comes first, the screen waits for the file and says it; when the file cannot be had (no signal, which is itself the commonest failure), a short set that is on every page says what is known: no connection, signed out, too many tries, something went wrong on our side with its reference, and one sentence for the rest that tells the person nothing was saved and to try again. It never shows a key or an empty box.
3. **The sentence of the version the page is of.** After a release an open page asks for its own version's file; when it is gone, the short set speaks and the page's own update notice goes on as today.
4. **Every way a failure is shown goes through it:** the forms, the lists, the toasts, the dialogs, the field's own sentence, the error page, the grid. Find them all from the code; one part, no second way. The server's own pages and emails, and `/api/v1`, are as they are. The public pages keep the few they carry.
5. **The figures:** the weight of ten pages before and after, first visit and second; the limits of `js-budget.json` stay as they are, and none is raised or lowered here (the lead lowers them with the owner's label later). The time from a refused press to its sentence on a slow line, with the file cached and not.

**Early check:** points 1 to 3 with `useCommand`, `FailureMessage` and one form, and their tests; then go on.

**Files owned:** the loading of the messages (`apps/web/src/i18n`), `components/screens/failure.tsx`, `use-command.ts` and what shows a failure beside them; the build step. **Do not touch:** any sentence; `errorKey()` and what the server answers; the content policy, but to prove that it allows our own file.

**Review checklist:** every page that can fail, tried once with the file blocked, slow and gone; a screen reader hears the sentence once, when it comes; two failures at once; the language of the numbers in a sentence (`count`, `reference`, the field); a page open over a release; `client-namespaces.test.ts` and `first-load.test.ts` hold the new rule.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-error-words <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-error-words blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### Early check, 23-12-2026, seat 6
A record on the way to `done`, as the lead asked; nothing waits for it.

- **The file** (`apps/web/src/i18n/error-words-file.ts`, `app/error-words/[file]/route.ts`): all sentences of `errors` under a name made from their content, a year's cache, no session, as the menu's icons are. Another version's name gets a 404 that nobody keeps.
- **The browser's copy** (`error-words.ts`, tested with a request and a clock of its own; `error-words-provider.tsx`; `use-error-words.ts`): asked for once the page stands, or at the first failure; one request however many ask; a failure waits four seconds at most, and only the first does.
- **The one gate:** `settle()`, which every form, list, toast and upload already goes through, hands a refusal on once it can be said. So `useCommand`, `useQuery`, `FailureMessage` and `useFieldFailure()` say it whole, and a press counts as running until then.
- **The short set** (`short-errors.ts`): `connection_lost` and `not_saved` are new; `unauthorized`, `rate_limited` and `internal` are the catalogue's own.

### 24-12-2026, the lead: this slice goes first

Read, and right. `/leads` weighs 55.4 kB of 55 on today's `main` with one more slice on it, so everything behind you waits for this: finish it before your other lanes. `origin/main` holds #475; take it in. The sentences `connection_lost`, `not_saved`, `unauthorized`, `rate_limited` and `internal` in the page itself are the right short set. Say in the report what `/leads` weighs before and after, with 16 leads and with a full page of 50.

### 24-12-2026, the lead: two branches now wait for this one

`fix/fu-settings-safety` too stands at 55.2 kB of 55 on `/leads`, so it and `feat/vs-public` merge behind this slice. Report `done` as soon as your own checks pass: the lead runs the journeys and the pictures on GitHub.

### Done, 23-12-2026, seat 6

**Built, point by point**
1. *One file, kept by the browser.* `i18n/error-words-file.ts` and `app/error-words/[file]/route.ts`: 104 kB raw, 27.0 kB gzip, named by 16 hex digits of its content, `public, max-age=31536000, immutable`. No page carries the sentences; `ClientMessages` sends the staff pages the short set and the file's address.
2. *Never without its sentence.* `i18n/error-words.ts` asks for the file when the browser is idle after the page's load, at the first failure if that comes sooner, and again when the connection returns or at the next failure. `settle()` waits for it, so a press counts as running until its failure can be said; the wait ends after four seconds, and only the first failure waits. When the file cannot be had, the short set (`short-errors.ts`) speaks.
3. *The page's own version.* The page names its file; another version's name gets a 404 that nobody keeps, is asked for once, and the short set speaks from then on. Next's own reload after a release is untouched.
4. *One part.* `useErrorWords()` and `useSayError()` (`i18n/use-error-words.ts`) are the only readers of `errors.*` in the browser. The 23 files that read the group themselves go through them: `FormError`, `FailureMessage`, `useFieldFailure()`, the theme's and the company switcher's toasts, ten uploads, the Activity log. Words of a failure that are a fact of the record (an inbox suggestion, a vault file, a count's line, an import with nothing to add) are `ErrorFact`, and the page brings those it opens with (`PageErrorSentences`). A page that opens with a failure brings its sentence (`firstFailure()`), in the server's HTML. The error page's own words (`errorPage`) were never in this group. The public pages, the server's pages, emails and `/api/v1` are as they were.
5. *The figures* are below. No limit was changed.

**A lost answer.** `settle()` called every rejected call `internal`, "Something went wrong on our side". A dropped connection is now `connection_lost`: "The answer did not arrive. Check your connection and try again." It claims nothing about saving. The three readers that told a lost answer by `internal` (the picture viewer, the unsaved-call notice, the reconciliation list) use `answerLost()` and `mayBeSaved()`. A company change with no signal went to the error page; it is a toast now.

**Weights** (gzip, production build, the same data before and after; before is `main`)

| Page | Before | After, every visit |
|---|---|---|
| `/leads`, a caller with 16 leads | 50.7 kB | 23.3 kB |
| `/leads`, a full page of 50 | 60.5 kB | 32.1 kB |
| `/home` | 71.5 kB | 44.5 kB |
| `/leads`, the Executive | 62.0 kB | 34.0 kB |
| `/customers` | 73.1 kB | 46.5 kB |
| `/quotes` | 52.4 kB | 25.4 kB |
| `/orders` | 66.1 kB | 39.0 kB |
| `/inbox` | 88.6 kB | 62.4 kB |
| `/catalogue` | 53.8 kB | 26.5 kB |
| `/inventory` | 63.0 kB | 36.1 kB |
| `/projects` | 64.0 kB | 36.9 kB |
| `/admin/users` | 128.0 kB | 100.9 kB |

The first visit after a release that changes a sentence adds the file once, 27.0 kB, after the page stands; every later page and visit adds nothing (a journey reads a transfer size of 0). The 16 and 50 leads were made on this slot's database with names, numbers and scores that differ; the two rows were measured with `main` at #475 taken in, the ten Executive rows on `main` at #474. JavaScript: 1.4 kB more per page on average, 1.7 kB at most; all 137 pages are within their budgets.

**From a refused press to its sentence**, 400 ms latency and 50 kB/s, a phone's width, five tries each: file cached 0.83 to 0.85 s; asked for only at the refusal 1.84 to 1.85 s; not to be had 0.83 to 0.84 s. A file that hangs: four seconds the first time, at once after that.

**Tests**
- Unit: `error-words.test.ts` (7), `error-words/[file]/route.test.ts` (5: the year's cache, the other version, no session needed, the content policy, no sentence with a value), `use-error-words.test.tsx` (12, in jsdom with the short set only: slow, stuck, gone, a field, a toast, two at once, one from the server), one more each in `settle.test.ts` and `first-load.test.ts`, two in `client-namespaces.test.ts` (the short set by name; no second reader of the group).
- Two assertions changed with the behaviour: `settle.test.ts` and `ask-question.test.ts` expect `connection_lost` for a `TypeError` where they expected `internal`.
- Journeys: `e2e/error-words.spec.ts` (8): ten pages, the cache, the other version, a lost press in a toast, and a refused form with the file slow, blocked, stuck and gone.

**Checks**
- `pnpm --filter web exec vitest run`: 306 files, 2,817 passed, 1 skipped (it was before).
- `pnpm --filter web typecheck`: clean. Only `web` was touched, so the other workspaces were not checked again.
- `eslint --max-warnings 0` on `apps/web/src/app`, `components`, `i18n`, `screens`, `first-load.test.ts` and the new journey: clean.
- `pnpm format:check`, `pnpm copy-lint`: clean. `check-doc-links.py`: one path in `fu-label-files.md`, not mine.
- `pnpm build` and `js-budget` with `main` at #475 taken in: 137 pages within their budgets.
- Journeys, desktop and phone, `error-words` and `leads`, with #475 taken in: 55 passed. This database had been used, so no fresh-seed run was made with #475.
- The whole desktop suite ran once before that, on this slot's first seed: 550 passed, 3 failed, all three in my new spec, where the test itself expected the wrong thing; corrected, they pass. Phone and dark were not run whole.
- Every page that can fail was not tried one by one with the file blocked, slow and gone: that was done on the add-a-lead form, in a toast and in the component tests, since all go through the one part.

The security suite was not run: the slice touches no schema, policy, command, query or security suite. No `EXPLAIN`: it reads no table.

**Assumptions**
- *Two sentences are new*, as the brief's short set needs: `connection_lost` above, and `not_saved`: "This did not go through, so nothing was saved. Please try again."
- *Two more keys are in the short set.* `invite_mail_failed` and `tally_key_not_shown` come after something was saved, so "nothing was saved" would be false for them. They are the only two such answers I found in `apps/web/src/actions`. A new one belongs in the set.
- *A refusal with a reference* reads as our side's failure in the short set, whatever its key.
- *The first words stay.* When the file comes after the short sentence was said, the alert keeps it, so a screen reader hears one sentence; the next try has its own.
- *A record's fact with no file* reads as the general sentence, as an unknown reason did before, never as "nothing was saved".
- *The file needs no session.* It holds the catalogue's sentences only, which are public in the repository.

**For the lead**
- `feat/vs-public`, `feat/vs-home`, `feat/vs-leads` and the shell's branch each add files that read `useTranslations('errors')`: `components/auth/*` (5), `shell/deferred-menus.tsx` and `own-presences.ts`, and in `vs-leads` also `calling/outcomes.tsx`, `leads/lead-questions.tsx` and `leads/stop-calls.tsx`. `client-namespaces.test.ts` names each at the merge; `useSayError()` replaces the reader, on the public pages too.
- `feat/vs-leads` split `client-namespaces.ts`, `client-messages.tsx` and `add-messages.tsx` as well, so it will conflict there. Keep its scopes and this slice's cut of `errors`.
- A picture of a screen is not expected to change; I ran the journeys with `--ignore-snapshots`, since pictures made on this VM do not compare.
- Skill used: `vercel-react-best-practices`.

### 24-12-2026, the lead: joined with the line, and GitHub runs it

Superb: the pages weigh half. The lead has taken `fix/fu-settings-safety` and `feat/vs-public` in, moved the five sign-in forms to `useSayError()`, and started GitHub's run on that commit, so your journeys need no further run. Write the CHECKS part with what you have and report `done`; take this branch's tip in first.

## Review
