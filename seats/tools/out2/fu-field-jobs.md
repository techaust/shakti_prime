# Field app: work saved to the right job

| | |
|---|---|
| Branch | `fix/fu-field-jobs` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): what a field engineer records, and under which job |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

## Brief
The field app keeps one copy of each job screen for every job, so what was typed for one job is saved under the next. The points come from the visual audit of 23-12-2026; the codes in brackets are its findings. Read them first: `git show origin/docs/audit-field-system:docs/14-reviews/2026-12-ux-audit/field-system.md`. **Needs:** nothing unmerged.

**Looks are not this slice's.** The owner approves the design proposal before any of it is built, so change what a screen does, says or offers, with the parts it already uses. Move nothing, restyle nothing, and add no new kind of component. A point that cannot be fixed without a new layout is reported and left to the visual build.

1. **One job's answers never reach another** (F1, high). Survey answers, signer's name, drawn signature, checklist answers and photos belong to the job they were typed for, through every way of changing job: Back and another job, the phone's own Back, a locked app, a notice that opens a job. Two surveys never leave the phone with one id. What was typed and not saved for job A is there again when A is opened again, or the person is asked before it is dropped; it is never shown under B. Test with the real router, two jobs, each of the four screens.
2. **Say which job it is** (F2): the customer's name and the job's number at the head of the survey, checklist, material and signature screens, with the text style those screens use now.
3. **The camera shows its picture** (F3, high): `h-80` is no size of the app. Give it a height the app's sizes have, on all five uses, and add a test over `apps/field` that fails on a class name the app's own theme does not make.
4. **Back from a job's work opens that job** (F4), on the button and on the phone's own Back. Do it in the job screens; `_layout.tsx` is SR1's.
5. **A claim is not lost** (F5, high): leaving an unsaved claim asks first and keeps its receipts until the person decides. **A claim names its company** (F6, high): a person of several companies chooses; a person of one sees it named.
6. **The place is found when it is used** (F7): a check-in or a photo takes the position of that moment, not the one of the screen's first opening.
7. **A check-in is never refused for its place** (F13). Check phase 5's design and what the command accepts; with location off it is sent without a place, for review.
8. **Two jobs of one customer can be told apart** (F17), **a refused change says what it was** (F21), **Today says it is still reading** and not that nothing is planned (F24), and **a total has lakh commas** (F26).

**Tests:** each point gets a test that fails before the fix.

**Early check:** points 1 and 3 with their tests.

**Files owned:** `apps/field/src/jobs`, `src/capture`, `src/screens/expenses-screen.tsx`, `src/screens/check-in-screen.tsx`, `src/sync/describe.ts`, their tests, and `apps/field/messages/en.json` (append-only).

**Do not touch:** `apps/field/app/_layout.tsx`, `src/auth`, `src/sync/sync-context.tsx`, the sign-in, unlock and code screens (all SR1's, being fixed now); tab icons, colours and the order of the screens (the visual build); any server code, unless point 7 proves the command refuses a check-in with no place: then stop and report.

**Review checklist:** no path shows or saves one job's work under another; nothing typed is lost without a question; unsent work of an older version of the app still leaves the phone.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-field-jobs <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-field-jobs blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
