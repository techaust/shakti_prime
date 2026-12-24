# What the office does with the field app's true words (fu-field-server)

| | |
|---|---|
| Branch | `fix/fu-field-server` on GitHub, from `feat/vs-field-2` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): attendance and claims written by a phone, a policy and a check |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026, from "For the lead" in the fix report of [vs-field-2](vs-field-2.md); built on Opus 5.6 at high, seat 12 (lane 969) |
| State | building: the early check is whole |
| Next step | the last checks and the report |

## Brief
The phone sends the truth and the office refuses it, four times. Each is mended at the office; the app changes only where it then may say more.

1. **A check-in at a job with no site** (the project's site not yet entered) is taken, with the job's id and where the phone was, and no distance is claimed: "no place is set for this job". Contract, `attendance_events_place_check` and the policy `attendance_events_insert` change together; attendance shows it as a visit with no place, and whoever may correct the project is told once that its site is missing.
2. **A check-out of somebody taken off the job meanwhile:** the open check-in is their own, so its check-out is taken whatever became of the assignment, the project or the visit, and stands as it was. A new check-in there is refused as today.
3. **`finance.expense.claim.create`** answers "applied" to a second create of the same id with other lines: it refuses with `expense_claim_lines_differ`, as the route does.
4. **A claim changed from the website in the seconds before the phone's push** is written over: the change says what it began from, and the office refuses a difference with what stands (the helper of `fix/fu-read-then-done`, `as-read.ts`, if it is there; else the same shape). The phone then shows the two side by side, as it does today after its pull.

Every refusal has its sentence in the app, and nothing a person did on the road is lost by any of them. The offline order of things is tested as `field-day.test.ts` does: pull, change, push, lost answers, two phones.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-field-server <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-field-server blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### Early check, 24-12-2026, seat 12 (lane 969)
The four points were all as the brief says on the code of `feat/vs-field-2`; none was mended already. The schema, the contracts and the commands are whole, each with its tests, which failed first on the code before them. The done report below says what was built and what each check answered.

## Review
