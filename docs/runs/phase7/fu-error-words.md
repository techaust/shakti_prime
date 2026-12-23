# The error sentences are loaded once, not with every page

| | |
|---|---|
| Branch | `fix/fu-error-words` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): how every screen shows a failure |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 24-12-2026; built by Opus 5.6 at high, seat 6, 23-12-2026 |
| State | building |
| Next step | the build lane |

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

## Review
