# Projects: visits for every project, and safe endings

| | |
|---|---|
| Branch | `fix/fu-projects-truth` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the visit schedule and a project's end |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | building, seat 11, Opus 5.6 at high |
| Next step | the build lane |

## Brief
A PM Surya Ghar project cannot be given a visit, and several steps cannot be taken back. The points come from the visual audit of 23-12-2026; the codes in brackets are its findings. Read them first: `git show origin/docs/audit-projects:docs/14-reviews/2026-12-ux-audit/projects.md`. **Needs:** nothing unmerged.

**Looks are not this slice's.** The owner approves the design proposal before any of it is built, so change what a screen does, says or offers, with the parts it already uses. Move nothing, restyle nothing, and add no new kind of component. A point that cannot be fixed without a new layout is reported and left to the visual build.

1. **A PM Surya Ghar project can be given a visit** (P1, high). A visit asks for an open step, and these projects have none. Read phase 4's design (J2, J5), the subsidy machine and `schedule-board.ts`, and take the smallest way that lets its survey, installation and inspection visits be booked, shown on the board, seen in the field app and recorded as done. State the way in the early check with what it changes in the schema and the events. If the design settles it otherwise, follow the design and say so.
2. **Book a visit opens with that project chosen** (P2), and the page says whether one is booked, with whom and when (P3).
3. **Filing a paper starts empty** (D1, high): Filed as has no choice made for the person, and a mismatch names the fields, with the catalogue's own sentence. **The queue names the other companies that have papers waiting** (D3), and the choice stays in the address.
4. **An action says what it ends** (A1, high): "Cancel subsidy steps" cancels the project, so its name and its question say so.
5. **Mark done and Remove (time away) ask first** (A5, A6). **The reason's error goes once a reason is typed** (A7).
6. **The day view says its day** (V2, high), in words with the date.
7. **The subsidy tab points the right way** (T4), and a visit's details lead to its project and the customer's number, for those who may see it (V8).

**Tests:** each point gets a test that fails before the fix.

**Early check:** point 1, with its migration and tests.

**Files owned:** `apps/web/src/components/projects` except `steps-screen.tsx` and `checklists-screen.tsx` (fu-settings-safety), `components/schedule`, `components/documents/document-queue.tsx` and `project-documents.tsx`, `app/(bos)/projects`; `packages/domain/src/queries/projects`, `commands/projects` (visits only); migrations and tests.

**Do not touch:** the leave rows of the schedule and `leave-unavailability.ts` (fu-hr-leave; append after it in `contracts/src/projects/schedule.ts`); the subsidy stages themselves; the Orchestrator's prompt, tools and eval set; `documents.requirement.set` (fu-settings-safety).

**Review checklist:** a visit never books a person twice; the field app shows the new visits to the right engineer only; no project of another company; the events of a visit reach the same workers.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-projects-truth <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-projects-truth blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
