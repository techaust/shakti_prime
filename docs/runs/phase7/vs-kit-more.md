# The parts of the kit that several areas still ask for (visual build)

| | |
|---|---|
| Branch | `feat/vs-kit-more` on GitHub, cut from `feat/vs-kit`, which merges first |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): parts every screen will use |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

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

## Review
