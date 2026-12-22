# Leave for people with no sign-in, and leave on the schedule (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-hr-leave` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): permissions, a worker, the visit schedule |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

## Brief
HR1's review left two gaps. Read the HR1, HR2 and J5 run files first. The items come from [STATUS's open follow-ups](../../10-status.md#open-follow-ups). **Needs:** nothing unmerged.

1. **Ask for leave for someone.** `packages/domain/src/commands/hr/leave.ts` already lets HR ask for a person who has no sign-in; no screen does. Add the action to the person's page (`person-screen.tsx`), reusing the leave dialog of `leave-screen.tsx`, for those the command allows.
2. **Approved leave blocks the schedule.** `hr.leave.approved` is emitted with `subscribed: false` (`packages/contracts/src/events/catalogue.ts`). Subscribe it: a worker writes the person's `unavailability` rows for the leave's days through a platform command beside `schedule-unavailability.ts`. It is idempotent per leave request, handles half days as the schedule does, skips a person with no sign-in, and keeps a link to the request so a later cancellation can remove the rows. The permission is platform-only (ADR 0020): take every key of `main`'s latest `app.platform_only_permissions()`.
3. **Visits already booked on those days** are shown as clashes, as the board shows any other clash; nothing is moved by itself.
4. **Not in this slice:** cancelling approved leave. Its rule (who may, until when, what goes back to the balance) is the owner's and is being asked.

**Early check:** point 2 with its migration and tests.

**Files owned:** `apps/web/src/components/hr`, `packages/domain/src/commands/projects` (the new command only), the event worker and its registry entry, the slice's migrations and tests.

**Do not touch:** the leave state machine; leave balances; the scheduling board's screen; `schedule-unavailability.ts`'s people-only command.

**Review checklist:** the same event delivered twice writes once; a leave of another company never reaches this company's schedule; the workers' principal gains no person's permission; IST days are right on both sides of 18:30 UTC.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-hr-leave <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-hr-leave blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
