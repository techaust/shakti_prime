# Lighter pages, before the visual build

| | |
|---|---|
| Branch | `fix/fu-page-weight` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): every signed-in page's first load |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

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

## Review
