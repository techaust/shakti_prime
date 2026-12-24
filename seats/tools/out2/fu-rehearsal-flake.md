# The stock audit rehearsal's test fails now and then

| | |
|---|---|
| Branch | `fix/fu-rehearsal-flake` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): it may be the stock count itself |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

## Brief
`apps/web/tests/stock-audit-rehearsal.test.ts:69` failed in CI on pull request 464 (run 51358801035, job "Security suite, web", 23-12-2026): `RH-XLFLD-B: expected [ '+1.000', '+2.000', '-1.000', '-1.000' ] to deeply equal [ '+2.000', '-1.000', '-1.000' ]`. The serial that was found should net to nothing; its other half is not there. fu-settings-safety's builder saw the same file fail once and did not explain it. Pull request 464 changes the opening stock's import and its undo, vendors' undo, messaging and leave; it may or may not be the cause.

1. **Find the cause, by running and not by reading alone.** The test alone, 60 times on `main` and 60 times on `origin/fix/fu-hr-leave`, and the web suite's order around it; the random hub code (`XLFLD` among them) put in by hand; what the four counts and the ledger hold when it fails.
2. **If it is the product** (a count that posts one half of a found serial, a race between two counts, an order that is not fixed): that is a stock error. Mend it at the root with its own test seen to fail, and say what a store would have seen.
3. **If it is the test or the rehearsal script:** mend that, with no assertion dropped.
4. Say plainly whether pull request 464 may merge as it is.

**Report the cause as soon as it is known** (`report: fu-rehearsal-flake early check`), then go on.

**Files owned:** the rehearsal's script, loader and tests; the count's commands and definers only if point 2 holds.

**Do not touch:** the imports, `fix/fu-hr-leave` itself, fu-stock-truth's screens.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-rehearsal-flake <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-rehearsal-flake blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
