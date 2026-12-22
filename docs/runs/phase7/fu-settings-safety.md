# Settings: what is saved is what is seen

| | |
|---|---|
| Branch | `fix/fu-settings-safety` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): settings of a company, keys and connectors |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; early check built by seat 13 (lane 469), Opus 5.6 at high |
| State | early check: points 1 and 2 built with their tests |
| Next step | the lead reads the early check, reruns the security suite on a fresh database, and answers with a lane for points 3 to 10 |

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

### Early check, 23-12-2026, seat 13 (lane 469, cloud)

Points 1 and 2 with their tests. Points 3 to 10 are not started. No migration, table, policy or permission changed, and no list or search is new, so there is no `EXPLAIN`. The recipe in the `add-command` skill was read; no other skill was loaded.

**The points against the code as it was.** Both were real. The new journeys ran first on a build of `main`'s code and all ten failed; nine failed on the defect itself (the Lead sources one failed on the new sentence):
- Add offered *Electricity bill* for Survey, which lists it already;
- the last company's rows stayed under the new name in Document requirements (5 rows), Call outcomes (8), Lead score and Lenders.

**Point 1, built.**
- `documents.requirement.set` takes `mode`, `add` or `change` (required). An Add of a requirement the step already has, in use or turned off, is refused with `conflict` / `document_requirement_taken` and writes nothing. A change of one the step does not have is refused with `not_found` / `document_requirement_missing` (new sentence).
- The sentence of `document_requirement_taken` was reworded: it said someone added the requirement "just now", which is untrue for an ordinary Add.
- Add offers only the documents the chosen step does not list (`requirementsToAdd()`), and says so when the step lists them all.

**Point 2, built.** `useScopedList()` holds one company's list at a time. Choosing another company clears it at once, a failed read clears it and says why, and an answer for a company left meanwhile is dropped. A save is shown only in the company it was saved for. `ListWait` stands in its place: the grey loading block, or the failure, "The list is not shown because it did not load." and Try again. Add and Save are off meanwhile. It is used by Call outcomes, Lead score, Document requirements and Lenders.

**Other editors built the same way** (point 2 asks for them):

| Screen | What was wrong | Done |
|---|---|---|
| Payment terms | Read in the code: Change terms pressed while the next company loads keeps the first company's payments in the form, and Publish would store them in the second | fixed |
| Lead sources | Read in the code: a save or an answer that arrives late could show one company's forms under another; the last failure stayed while the next company loaded | fixed |
| Project steps, Quality checklists | An open editor stayed, with Publish on, under the new company's name while its page loaded | fixed |
| Document requirements, the trial card | Its box shows the company its state belongs to, so the two never differ; it has no loading sign | left as it is |
| Move all leads (Team members, Lead converters) | A late answer could offer another company's people; the server refuses them (`assignee_not_eligible`) | left as it is, see *For the lead* |
| Privacy, Incidents, the agent reports, Agents, Team members | Opened afresh for each company, or drop a late answer already | sound |

**Files outside "Files owned", and why:**
- `apps/web/src/components/finance/payment-terms-screen.tsx`: point 2's "any other editor". No brief on GitHub's `fix/*` branches names it.
- `apps/web/src/components/loans/lender-dialog.tsx`: hands the saved lender to the owned Lenders screen, which shows it without a second read.
- `apps/web/src/components/screens/scoped-list.ts`, `use-scoped-list.ts` and `list-wait.tsx`: new, shared by the screens above.
- `apps/web/src/components/screens/use-command.ts`: exports `leaveIfSignedOut`, nothing else.
- `apps/web/src/screens/document-values.ts`: `requirementsToAdd()`.
- `packages/contracts/src/documents/index.ts`: the command's `mode`. `packages/domain/tests/security/command-inputs.ts`: the same in the agent refusal sweep.
- `apps/web/messages/en.json`, `docs/05-database.md` (§6.6) and `docs/03-roadmap-appendix/phase4.md` (§6.3, Built).

**Tests added:** 4 on real Postgres in `documents.test.ts` (an Add over one in use and over one turned off, a double press acts once, a change of a missing one, wrong company and wrong role); 7 unit tests (`scoped-list.test.ts` 5, `document-values.test.ts` 2); 10 journeys in `settings-safety.spec.ts`, each in three projects.

**Checks:**

| Check | Result |
|---|---|
| `pnpm typecheck` | 12 of 12 tasks; `web` again after the last change, clean |
| `eslint --max-warnings 0`, the folders touched | clean |
| `pnpm format:check`, `pnpm copy-lint` | clean |
| Unit tests | contracts 377, domain 4,252, web 1,754 passed and 1 skipped |
| `pnpm build`, `js-budget` | pass, no limit raised; Document requirements 218.4 of 219 kB, Payment terms 207.8 of 208 |
| Journeys of the screens touched (8 specs, 3 projects, no retries) | 125 passed, 5 skipped; **pictures not compared** |
| **Security suite** | **not green on this database: 4 failures, below** |
| `check-doc-links.py` | 1 problem: this run file is linked from no document, as the brief left it |

**The security suite needs a fresh database.** I ran it after the journeys had seeded this one, which was my mistake in the order. db 3,553 passed and 1 failed; domain 2,743 passed and 3 failed; web 750 passed and 3 skipped. The db failure stopped `pnpm test:security`, so domain and web ran in a second command.
- `alert-counts.test.ts`: its row collides with the agent setting the journeys' seed makes (that row's id is the seed's own).
- `attendance-review.test.ts`, 2 cases: 06-10-2026 is a holiday the salary sheet journeys made.
- `search-phone-plan.test.ts`: the index was not used. It fails alone as well. I suspect the extra rows of the journeys and have **not** proved it.

None of the three files reads what this slice changed, but only a run on a fresh database shows it.

**For the lead:**
- **A race already on `main`:** in Team members, pressing a row's Actions right after *Move all leads* closes can lose the menu. A probe lost it in 13 of 50 tries on `main`'s form, and in 50 of 50 with the browser slowed three times (desktop only, never on a phone). I had moved that form to `useScopedList()`; it lost 25 of 50 and failed `handover.spec.ts:179`, so I put the form back. That journey can still fail in CI by this race.
- `handover.spec.ts:65` failed on the phone project in both runs here (the notice "A lead was given to you" was not listed within the minute). It passed on both desktop projects in the first of them. I did not find the cause or try it on `main`'s code.
- The pictures need the Playwright image, which a lane agent may not start. The screens at rest were not meant to change; `e2e:snap` has to confirm it.

**Assumptions:**
- `mode` is required rather than optional, so a caller cannot write over a requirement by leaving it out.
- A saved requirement or lender is shown from the command's own answer, not from a second read, so a row never shows its old values after "saved".
- Try again was added beside the failure, with a button the screens already use: choosing the same company again in the box does nothing.
- Until point 7 is built, choosing another company still drops unsaved outcomes and score rules without asking, as before.

## Review
