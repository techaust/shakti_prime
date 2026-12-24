# Small ones from the reviews of 24-12-2026

| | |
|---|---|
| Branch | `fix/fu-small-ones` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026 |
| State | briefed |
| Next step | the build, straight on to done |

## Brief
Each stands in a review and is too small for a slice of its own. A point that turns out larger is reported and left.

1. **The approver's own note on a leave request stands in the audit row,** which Accounts reads for the company, though Accounts reads no leave. The row says that a note was given; the note stands on the request. The rule of HR's reason in `fix/fu-leave-cancel` (take its way; that branch merges before this one).
2. **The four reads of Teams** stand in `packages/domain/tests/security/several-company-reads.ts` under a reason that is true of one of them (`listTeamOptions`). `teamsScreen`, `listTeamPeople` and `countOpenLeads` count leads, which a team decides: for an Executive role that was edited to read leads for a team only, the counts are too low and nothing says so. Read them so that they are right, or say in words that the number is not known (as `vs-settings` does: no number, never a smaller one), and list them under the reason that is then true.
3. **`team-lead-across.test.ts:516`** adds two counts that stop at 100: `Math.min(sum, INBOX_COUNT_LIMIT)`.
4. **The email after wrong passwords** explains the wait only under "If it was you": say under "If it was not you" too that signing in from the same place may have to wait up to an hour (`mail.signInAttempts`), with its test.
5. **`resolve-principal` and the picker of a company, nothing here;** `fix/fu-two-tabs` has them.
6. **A sheet's opened address:** someone signed out who opens a salary sheet's download address is `fix/fu-two-tabs`' too.
7. **Tests that hold a figure an id may hold,** by reading in `fix/fu-missing-papers`' report: `procurement.test.ts:407` and `:451`, `documents.test.ts:143`, `salary-sheets.test.ts:419`, `privacy-coverage.test.ts:376`, `attendance-review.test.ts:516`, `queries/warranty.test.ts:98`, `queries/no-order-amounts.test.ts:167`. `forbiddenFields()` on `main` no longer looks inside an id; what remains uses `withoutIds()` once `fix/fu-missing-papers` has merged. Each still fails when the figure itself is there.
8. **`actions.test.ts:929`** searches by six letters and expects nobody: search by the whole tag.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-small-ones <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-small-ones blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 24-12-2026, the lead: point 9

9. **`apps/tally-connector/test/service.test.ts`,** "keeps the version swapped in once the BOS answers it within the trial's time", ran out of its 5 seconds on GitHub's Windows machine (#485) and then could not remove its folder, which was still in use. The cases that start a service get a limit of their own (30 s), and the folder is removed with a few tries, as Windows lets go of a file late. Look through the file for others of the kind.

### 24-12-2026, the lead: point 9, wider

The next run on Windows ran out of 5 seconds in two other cases (`service.test.ts`, "many waits leave one listener…"; `snapshot-parts.test.ts`, "applies a part whose answer was lost once…"). So every test file of the connector that starts a service, a timer or a server sets its own limit (`vi.setConfig({ testTimeout: 30_000 })` at its head, as other files do); the config file is a checks file and stays.

### 24-12-2026, the lead: one more, and point 9 is taken

- **Point 9 is on its way:** the connector's tests of `71e66730d` stand on `fix/fu-missing-papers` too, byte for byte, since they stop that pull request. They passed on a Windows PC, 148 and 4 skipped. Leave them as they are.
- **Point 10:** moving a visit of somebody who is no Field Engineer, the visit form shows "Choose who goes", though the visit keeps its person and saves (`visit-form.tsx`, the list "Engineer or crew"). The visit's own person stands in the list.

## Review
