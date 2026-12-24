# Staff, Incentives and Salary sheets (vs-people-hr)

| | |
|---|---|
| Branch | `feat/vs-people-hr` on GitHub, from `feat/vs-people` (points 12 to 17, built) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): pay, and personal details of staff |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026; built on seat 6, lane 900, Opus 5.6 at high |
| State | briefed |
| Next step | the build |

## Brief
Points 18, 19 and 20 of [vs-people](vs-people.md), cut off as its brief allows. That file is the brief: its points 18 to 20, *Beside the drawing*, the shared rules of [visual-build](visual-build.md) with the ten points of 10/10, the lead's answers, and the report's *What points 18 to 20 need*. The reads 14 to 17 stand with their tests; build the pages on them.

1. **18 Staff:** `/hr/people`, `/hr/people/new`, `/hr/people/[id]` and `/edit`. The question before approved leave is cancelled when somebody leaves (`fix/fu-leave-cancel`) stays, word for word.
2. **19 Incentives for HR and the Executive:** `/hr/incentives`. A person is found by name there; the journey "reads the Lead Converter's statement" then holds on a database the suites have used, which it does not today.
3. **20 Salary sheets:** `/hr/salary-sheets`, the month, the check with its names, the versions and their files.
4. **Used again, not built again:** `AwayStrip`, `MonthCalendar`, `LeaveDays`, the questions of leave and attendance, `use-still-shown.ts`, the frame's lists, records and `FormPage`.
5. **Who sees pay:** by role, in what the server sends and not only in what is drawn: a tele-caller, a team lead, the Inventory Manager, Accounts, HR, the General Manager and the Executive, each of one company and of two.

`feat/vs-people` is reviewed at the same time. Its fixes land on that branch: take it in before each report. Ends with `report: vs-people-hr done`, your scores and the list of pictures.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-people-hr <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-people-hr blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 24-12-2026, seat 6 (lane 900): early check, a record
Who sees pay is held in what the server's actions answer, on real Postgres: `apps/web/tests/who-sees-pay.test.ts` (12 tests, passed). Every action behind Staff, Leave, Attendance, Incentives, Salary sheets, My expenses and the statements' download is asked by each of the eleven roles, of one company, of another and of both at once, about 24 people. The answers are searched for eight things that stand on one person's record alone: an incentive that waits, one released, a claim paid, the phone, the words of leave and of its cancelling, the words of a correction, and the photo of a check-in.

| Role | Of themselves | Of those they manage | Of everybody else in a company of theirs |
|---|---|---|---|
| Executive, HR | everything (their own correction waits with somebody else) | everything | everything |
| General Manager | pay, words of leave | words of leave, corrections | words of leave |
| Team lead | pay, words of leave | words of leave, corrections | nothing |
| Project Manager | pay, words of leave | corrections | nothing |
| Accounts | pay, words of leave | what the salary sheet holds: released incentives and claims paid | the same |
| Tele-callers, Store and Inventory Manager, Field Engineer | pay, words of leave | nothing | nothing |

Of a company outside the request nobody is given anything. The Executive and HR are the proof that the search finds each figure where it may be. The BOS holds no date of birth, home address, bank account or identity paper of staff: the `employees` table has no such column, and the test asks for no such field, nor for where a phone was, in any answer.

New actions, on the reads that stood: `listStaff`, `readPersonFigures`, `readIncentiveMonthSummary`, `listIncentivePayees`, each in `several-company-reads.ts`. The pages' own HTML, page data and files are the journey's, with the screens.

Stands on `feat/vs-people` at `0880a766d`.

## Review
