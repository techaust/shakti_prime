# The shared parts of the visual build (vs-kit)

| | |
|---|---|
| Branch | `feat/vs-kit` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): every screen stands on these parts |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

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

## Review
