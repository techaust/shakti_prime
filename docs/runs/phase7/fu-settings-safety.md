# Settings: what is saved is what is seen

| | |
|---|---|
| Branch | `fix/fu-settings-safety` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): settings of a company, keys and connectors |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026 |
| State | briefed |
| Next step | the build lane |

## Brief
Settings that save something other than what the person sees, and strong actions on one press. The points come from the visual audit of 23-12-2026; the codes in brackets are its findings. Read them first: `git show origin/docs/audit-settings:docs/14-reviews/2026-12-ux-audit/settings.md`. **Needs:** nothing unmerged.

**Looks are not this slice's.** The owner approves the design proposal before any of it is built, so change what a screen does, says or offers, with the parts it already uses. Move nothing, restyle nothing, and add no new kind of component. A point that cannot be fixed without a new layout is reported and left to the visual build.

1. **Add a requirement never replaces one** (S2, high): documents a step already asks for are not offered, and the command refuses to overwrite through Add with a plain sentence.
2. **A company's list that fails to load shows nothing of another company** (S3, high): the four editors clear, say so, keep Save off, and show that they are loading. Find any other editor built the same way under `/settings` and `/admin`.
3. **A step or checklist item can be renamed on a phone** (S1, high): the box gets the line's full width at 400 px and the buttons go under it. This one layout change is allowed, because the task cannot be done today.
4. **Accounts of one company is told who can change a rate** (S10, high), and never to choose something they do not have. The same on Agents for a General Manager of one company is only a sentence: change the catalogue, not `agents-screen.tsx`.
5. **Strong actions ask first** (S7): turn off or unlink a Tally connector, turn an old key off, turn off a website key, disconnect a form. The question says what stops and that a key cannot be turned on again.
6. **Save always answers** (S8): with nothing changed or nothing chosen it says so; a tick that was changed is saved.
7. **Unsaved outcomes and score rules are not thrown away** by choosing another company (S9), nor a role's changes by leaving (S14): ask first.
8. **The keyboard's place is never behind the bottom bar** of a role's page (S14; WCAG 2.2, 2.4.11).
9. **Agent runs shows and lets the person choose the company** (S12), and the four settings pages open at the company chosen at the top.
10. **An incident's two buttons read as things to do** (S24): "Record that the board was told", or better words within the limit.

**Tests:** each point gets a test that fails before the fix.

**Early check:** points 1 and 2 with their tests.

**Files owned:** `apps/web/src/components/pipelines`, `documents/requirements-screen.tsx`, `loans/lenders-screen.tsx`, `projects/steps-screen.tsx`, `projects/checklists-screen.tsx`, `tax`, `lead-sources`, `whatsapp-templates`, `tally/tally-connectors-screen.tsx`, `roles`, `privacy/privacy-incidents-screen.tsx`, `agents/agent-runs.tsx` and its page; `documents.requirement.set`; their tests.

**Do not touch:** `components/agents/agents-screen.tsx` (fu-voice-fallbacks; stopping every agent stays one press, since it is the emergency stop); `components/companies` (fu-papers, fu-messaging-controls); who may change what.

**Review checklist:** no setting of one company can be written over another's; the requirement command's denied, wrong-company and overwrite tests; a double press acts once.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-settings-safety <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-settings-safety blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

## Review
