# The company in two tabs, a link with no signal, and three small ones

| | |
|---|---|
| Branch | `fix/fu-two-tabs` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): which company a person works in |
| Usage | outlined by the lead on the PC, Opus 5.6 at high, 24-12-2026 |
| State | brief written |
| Next step | the early check |

## Brief
From the reviews of the menu (`origin/review/vs-shell-1`, M6, M8, L11) and of the public pages (`origin/feat/vs-public`, N2, N4). All of it was on `main` before those slices.

1. **Two tabs, two companies.** The company in view is a cookie, so a change in one tab holds for all. A link pressed in the other tab then shows the new company's records under a top bar that still names the old one.
   - The top bar and the page never name two companies: a tab hears that the company changed in another one (`BroadcastChannel`, and once more when the tab comes back to the front, for a browser that slept), and shows the new one.
   - **Work not saved in that tab is never thrown away for it.** With something unsaved the tab stays as it is and says which company is now chosen in the other tab, with two ways: go on here, which brings this tab's company back, or go to the new one, which asks first as every leave does (`askBeforeLeaving()`).
   - **What is saved goes to the company the form was opened for,** whatever the cookie says by then. Search every write that takes its company from the request's context and not from the form or the record. For each say what happens today, tried on real Postgres; where it could write into the other company it is refused with a sentence, or carries its company. This table is the early check.
   - A person of one company sees nothing of this.
2. **A menu link with no signal** gives the browser's own error page in place of the app. The page stays and says that there is no signal; the link works again once there is one. The same for a link inside a page, where one place can do it for all.
3. **A device set to more contrast** (`prefers-contrast: more`) gets the app's stronger contrast until the person has chosen in the app; the choice in the app wins.
4. **A salary sheet's download address after signing in** leads to an empty page, since the way back drops its query. It leads to that month's page.
5. **The assistants' review sheet on paper from the dark theme** has a black edge: `LightOnPaper`, as other papers have.

**The frame is being changed beside you:** `components/shell` is `feat/vs-shell`'s until it merges. Take that branch in for points 1 to 3 once the lead says so; the table of point 1, and 4 and 5, need nothing of it.

**Tests first, seen to fail:** two tabs in one browser context, with and without unsaved work, on the computer and the phone; a tab that slept; each write of the table; a link with no signal, then with it again.

**Not here:** the guard on each area's forms (New lead first). It is each area's.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-two-tabs <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-two-tabs blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
