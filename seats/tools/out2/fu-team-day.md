# A team's figures count the work done while a person was in it

| | |
|---|---|
| Branch | `fix/fu-team-day` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B: figures people are measured by ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | outlined by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | outline, to be drafted into a brief |
| Next step | the brief lane; the build waits for `fix/fu-teams` on `main` |

## Brief
**The owner, 23-12-2026:** a team's figures and targets count work for the team a person was in on the day they did it, not for the team they are in now. **Needs:** `fix/fu-teams`, which lets an Executive move people between teams.

1. **What counts by team today,** the whole list from the code: targets and their progress (`queries/sales/targets.ts`, `teamProgress()`), the leaderboard, Home, reports, the Chief of Staff's morning note, Ask's lookups. For each: what it sums, and how it finds the team.
2. **Where a person's team on a day is known.** Work that already carries its team (a lead, an order, a call) and whether that team is the one of the day or moves with the person; if a day's team is not recorded, the smallest record that gives it: from when to when a person was in a team, written by the commands that change it, append-only, by India's day. A change in the middle of a day counts from the moment it was made.
3. **The rule in one place,** used by every figure of point 1, so that no two pages answer differently. A person's own figure does not change by it. Past days before the record began count as today.
4. **What people read:** the help's sentence of `fu-teams` that says otherwise goes, and a team's page of figures says when somebody joined or left within the period.

**Early check:** points 1 to 3 with their tests and plans at volume.
**Review checklist:** the sum of the teams and of those in no team equals the company's, for a day of a change, a month with several, a person of two companies, a team archived since; no team lead reads a person's work of a team they do not lead; incentives, which are paid, are named and not changed without the lead's word.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-team-day <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-team-day blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
