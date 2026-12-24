# Tests that fail by chance (fu-chance-tests)

| | |
|---|---|
| Branch | `fix/fu-chance-tests` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | C ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): tests alone |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026 |
| State | briefed |
| Next step | the search, then the mends |

## Brief
A run of GitHub takes some 25 minutes, and one test that fails by chance costs the whole line that time. In two days it happened about ten times. **Find what is left, and mend each at its cause.** A mend never asks less of the code: no retry added, no limit raised without a measured reason, no test skipped, no expectation loosened.

**Known:**
1. A figure or word looked for in a text that also holds random ids: `margins.test.ts:355`, `documents.test.ts:143`, `handover-cmc.test.ts:698`. `packages/db/src/testing/sweep.ts` (`forbiddenFields()`) and `withoutIds()` (`feat/vs-returns`) are the pattern: ids are taken out first, whole; the figure is still found beside one. **Search every suite for this kind,** in db, domain and web.
2. `apps/web/tests/actions.test.ts`, "search the palette for a stock reader": six random letters, and no customer expected. The search also finds names by resemblance, and failed three times of eight on a used database (report of `feat/vs-leads`).
3. A name made of random letters or digits that must be the only one, the first of a list or on its first page, in any suite.
4. Clocks: a test that fails near midnight in India or in UTC, on a Sunday, on the 1st, 29th to 31st, in the last days of a month or a year. Run the suites that count days under a moved clock where the test's own helper allows it, and read the rest. **The next week holds a year's end.**
5. Two things at once without waiting for each other; a limit of five seconds on what a busy machine does in seven.
6. In the journeys: a press before the page is ready, a list read before the save has reached it, a picture of something that still moves. The patterns mended lately stand in `finance.spec.ts`, `channels.spec.ts`, `uat.spec.ts` and `document-collection.spec.ts`.

**How to find them:** the suites of each package three times over, on a database that is not emptied between, and once with the files in another order (`--sequence.shuffle.files`), each in the lock; the journeys once with the machine under load. Every failure is one row in the report: what failed, how often, why, the mend.

**Beside you:** `fix/fu-missing-papers`, `fix/fu-aged-suites` (both in pull request 485) and `fix/fu-leave-cancel` mended some already: take in `origin/fix/fu-team-day`, which holds all three. Ends with `report: fu-chance-tests done`.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-chance-tests <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-chance-tests blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
