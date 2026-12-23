# Agent Inbox and Knowledge: only what you can decide, and the file itself

| | |
|---|---|
| Branch | `fix/fu-inbox-knowledge` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): who decides an agent's suggestion, and reading a knowledge file |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 16, Opus 5.6 at high |
| State | done: points 1 to 7 and the lead's two answers |
| Next step | the lead's review |

## Brief
The inbox offers work a role may not do, and a knowledge file cannot be read. The points come from the visual audit of 23-12-2026; the codes in brackets are its findings. Read them first: `git show origin/docs/audit-public-knowledge:docs/14-reviews/2026-12-ux-audit/public-knowledge.md`, `git show origin/docs/audit-field-system:docs/14-reviews/2026-12-ux-audit/field-system.md`. **Needs:** nothing unmerged.

**Looks are not this slice's.** The owner approves the design proposal before any of it is built, so change what a screen does, says or offers, with the parts it already uses. Move nothing, restyle nothing, and add no new kind of component. A point that cannot be fixed without a new layout is reported and left to the visual build.

1. **The inbox holds only what the person may decide** (F1, high), and so does the count in the top bar: the right to act on a suggestion and the right to do its work are both asked, by the server, with the same rule the approval uses. A suggestion nobody in the company could decide is counted for an Executive. No permission of any role changes.
2. **A knowledge file can be opened** (F2, high): its page opens or downloads the file through the signed links and checks the other files use, for those who may read it, with the download audited as others are.
3. **One key never approves a rule** (F3, high): A opens the question, which a second, deliberate press answers. The other single keys of the Playbook and the inbox that decide something do the same (WCAG 2.2, 2.1.4).
4. **A drafted reply shows the message it answers** (F4), for those who may read the chat, and **is edited in a box of its size with help about a reply** (F5).
5. **Ask keeps the open conversation** in the address, so Back returns to it (F6).
6. **Search in Knowledge can answer that nothing matches** (F15): set a floor for how near a passage must be, from measured distances of real and nonsense questions with the harness that exists; if the stand-in model cannot show it, build the floor as a named constant and say it must be set with the real model.
7. **No class name without a token** (field-system S9): repair `bg-surface-muted`, `bg-surface-sunken` and `text-h4` where they are used, `voice-screen.tsx`'s one line included, and add a check to the style rules that fails on a colour or type class no token makes, in `apps/web` and `packages/ui`.

**Tests:** each point gets a test that fails before the fix.

**Early check:** points 1 and 2 with their tests.

**Files owned:** `apps/web/src/components/agents/inbox-screen.tsx`, `edit-suggestion-dialog.tsx`, `components/knowledge`, `components/ask`, the inbox's and the vault's queries, `style-rules.test.ts` and `packages/ui`'s source rules, `packages/ui/src/uploader.tsx`, the class names of `order-payments-panel.tsx` and `webhooks-health.tsx`; their tests.

**Do not touch:** every prompt, tool, eval set and `agent-defaults.ts`; what an agent may propose; `agents-screen.tsx` and the rest of `voice-screen.tsx` (fu-voice-fallbacks).

**Review checklist:** a hidden suggestion is not lost, and somebody always sees it; a file for management is never opened by staff, by its address either; an untrusted message is shown as text.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-inbox-knowledge <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-inbox-knowledge blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### Early check, 22-12-2026 (VM clock), seat 16, cloud

Points 1 and 2 are built with their tests. Points 3 to 7 are not started. No migration, no change to any role's permissions, no new package. Skill loaded: `add-command`.

**Not green in one run, please read.** No single full run of `pnpm test:security` passed, and the journeys run failed. My reading of each failure is below; a run on a fresh database is still needed to confirm it.

**Point 1, the inbox holds only what the person may decide**
- `packages/domain/src/queries/agents/inbox-rights.ts` (new): `decidable()` asks what the approval's guard asks, the permission and scope of the action type's command (`requirements` of `AGENT_ACTION_TYPES`). When the person holds it only at own or team scope, the lead, chat or project must also be in their reach.
- The list, the top bar's count and the chat's draft line use it. `agents.inbox.reject` and `.dismiss` refuse anything else (`forbidden`). Approving is unchanged.
- A suggestion that no active person of the company could decide is shown to and counted for an Executive.

**Point 2, a knowledge file can be opened**
- `knowledge.file.view` (new, people only, `packages/domain/src/commands/knowledge/view-file.ts`) checks company and sensitivity by row security and puts every opening on the Activity log. The action `openKnowledgeFile` then signs the address through `signedAddress()` in `apps/web/src/files/uploads.ts`, which `openFile` now shares.
- The file's page has a button: a PDF or photo opens in a new tab, a Word file or workbook downloads. The recording's download is now audited too.
- `openFile` refuses a vault upload, so its address cannot pass the Activity log. The exception is a recording's player, which stays unaudited as before.

**Tests added**
- `inbox-rights.test.ts` 15 (with the three source files put back as they were, 11 of them failed), `knowledge.test.ts` 6 more, `apps/web/tests/knowledge-files.test.ts` 5, `knowledge-file-screen.test.tsx` 5, and a download step in `knowledge.spec.ts`. Point 2's tests were not run against the old code: the command, the action and the button did not exist there.
- Existing tests changed: in `agent-inbox.test.ts` the lead is now created by the caller, not the GM, because a caller cannot do a task on a lead that is not theirs; `command-inputs.ts` has an input for the new command.

**Checks**

| Check | Result |
|---|---|
| `pnpm typecheck` | passed; `@shakti/domain` again after the last edits |
| ESLint, zero warnings | clean on `packages/contracts`, `packages/db`, `packages/domain`, `apps/web/src`, `apps/web/tests`, `apps/web/e2e`, folder by folder (a first run over all of them at once ran out of memory and is not counted) |
| `pnpm format:check` | passed; later edits checked file by file |
| `pnpm test` | 12 of 12 tasks passed (domain 4,252, web 1,752 and 1 skipped) |
| `pnpm copy-lint`, `pnpm build`, `js-budget` | passed; `/knowledge/files/[knowledgeFileId]` 202.9 of 204 kB, `/inbox` 210.2 of 211 |
| `pnpm db:docs`, `machines:docs` | nothing changed against `main` |
| `check-doc-links.py` | `bad 1`: this run file is linked from no document; that link is the lead's |
| Security, db | 3,554 passed before the journeys; 1 failed of 3,554 after them |
| Security, domain | before the journeys 2,753 passed and 10 failed, all in `agent-refusals.test.ts`, which wanted an input for the new command; added, and that file with `knowledge.test.ts` then passed (141). After the journeys 2,755 passed and 8 failed |
| Security, this slice's four domain files on the final code | 165 passed (`inbox-rights`, `agent-inbox`, `knowledge`, `agent-refusals`), after the journeys |
| Security, web | 755 passed, 3 skipped (after the journeys) |
| Journeys, 9 spec names (the filter also took `project-handover`) | 92 passed, 48 failed (16 in each of the three projects), 2 skipped, 9 did not run |

- **The failures after the journeys:** db `alert-counts` meets an `agent_configs` row that already exists. The 8 in domain are `attendance-review` (2, a holiday the journeys seeded), `inventory-home` (1) and `reader-parity` (5, over its 20 seconds). The same 8 fail with `main`'s inbox queries on this database, so they are not this slice's.
- **The 48 journey failures:** 42 are screenshot comparisons, made here on the VM and not in the Playwright image the baselines come from. Most differ by 1 or 2 % of the picture; `admin-agents` and the Co-pilot report differ in height. I did not look at the pictures or run `main` beside them, so I cannot say none is a real change. The other 6 are `handover.spec.ts:127` and `triage.spec.ts:28`, in each project. In triage the lead went to a person an earlier suite made. In handover the notice did not reach the journey's team lead; the open items of that company sit with suites' people, which fits the same cause. **Handover goes through the Agent Inbox, so run it first on a fresh database.**
- The three orchestrator journeys that follow the failed screenshot did not run, nor did the Executive's stopped-agent journey in the dark and phone projects.

**`EXPLAIN (ANALYZE)`**, `packages/domain/tests/spike/inbox-explain.ts` (new): 30,000 suggestions, 6,000 open, under row security, in milliseconds.

| Reader | Count | First page |
|---|---|---|
| General Manager | 0.9 | 2.1 |
| Executive | 12.4 | 2.4 |
| Project Manager | 1.3 | 3.0 |
| Accounts | 3.0 | 3.2 |
| Lead Converter | 3.5 | 3.6 |
| Executive without `crm.lead.write` | 9.3 | 2.6 |

**Questions for the lead**
1. **A whole-group file opens only in a request that holds the company its upload is stored under.** Someone who works only in another company sees the file listed, presses the button and is told it could not be found. I first widened the policy `files_knowledge_read` in a migration; `role-entity-matrix.test.ts` failed, since a company then read another company's `files` row. The fixture says the upload "stays company 1's", so I took the migration back out and left the test alone. Should such a file open in every company, and if so by a narrow definer? The migration was applied to this slot's database: I put the old policy back and deleted its row from `drizzle.__drizzle_migrations` by hand. A fresh database clears any doubt.
2. **An archived recording still plays** for anyone who could read it, by its page, while other archived files open only for holders of `knowledge.vault.write`. This was so before; should it follow the same rule?

**Assumptions**
- Reach is part of the right: a suggestion on a lead that is not the caller's leaves their inbox and stays with the GM and the Executive.
- An Executive's own late-step alert that nobody else could decide is shown and counted, though AG2's rule still stops them deciding it.
- "Executive" is the role key `executive`; one whose `agents.inbox.act` was narrowed sees only what row security allows.
- Every opening is audited, not only of management files. A Word file or workbook opens as uploaded, unmasked (SECURITY §5).
- The button is an existing part, placed in "About this file". It is hidden for an upload its checks refused, and for an archived file unless the person may add files.
- Files changed outside the owned list, because the shared signing lives there: `actions/files.ts`, `actions/knowledge.ts`, `files/uploads.ts`, `components/files/use-open-file.ts`, `screens/audit.ts`, `queries/agents/concierge.ts`, `commands/agents/inbox.ts`.

### Done, 23-12-2026, seat 16, cloud

The lead's two answers and points 3 to 7 are built, tested and pushed. **No point 8 was found**: this brief lists seven, and no branch holds an eighth, so nothing was built or guessed for it.

**The two answers**
- A file for the whole group opens in every company: a new definer, `app.knowledge_group_upload(knowledge_file_id)` (one new migration, after 0413), answers where a published group file's upload is kept, only to a person whose role reads its sensitivity. "Published" is read as: not archived, its upload checked and kept. The policies on `files` are unchanged and no existing function is redefined. Tested for 11 roles in 4 companies, a one-company file, an agent, an id no person has, no company, and an archived, scanning, rejected or deleted file.
- An archived recording follows the rule of other archived files: its player goes only to a holder of `knowledge.vault.write`. Its transcript follows the same rule, which I decided. `openFile` now signs no vault upload; the player has its own action, `playKnowledgeRecording`, which writes no Activity log line, as before.

**Points 3 to 7**
- **3:** A, R and D on the inbox and A in the Playbook open a question with Cancel focused; only its button decides (`apps/web/src/components/screens/decision-dialog.tsx`, made of the dialog parts already used). The cards' own buttons decide at once, as before.
- **4:** a drafted reply's card and its Edit dialog show the customer's message it answers (`InboxItemDto.answers`), read under the viewer's own row security and shown as text. The reply is edited in a text box with help about a reply.
- **5:** `/ask?conversation=<id>` keeps the open conversation through Back and refresh. An answer that arrives after the person has left Ask leaves the other page's address alone.
- **6:** the staff search leaves out passages farther than `KNOWLEDGE_FARTHEST_MATCH` (0.95, `packages/domain/src/knowledge/search.ts`) and then says nothing matches. Ask's own lookup is unchanged.
- **7:** the three class names are repaired in the six places used, and `unknownTokenClasses()` (`packages/ui/src/class-rules.ts`) fails on a colour or type class no token makes, in `apps/web` and `packages/ui`.

**The search limit must be set again with the real model.** Measured with the stand-in embedding (`packages/domain/tests/spike/knowledge-floor.ts`): real questions 0.436 to 0.875, off-topic 0.707 to 1.000, nonsense 0.846 to 1.000. The ranges overlap, so 0.95 stops only questions that share almost no words with a file: 3 of 4 off-topic and 1 of 4 nonsense questions still get an answer.

**Each test fails without its change.** With everything committed, only the source lines of one place were put back, its tests run, and the lines restored with git; the same files pass on the commit. No test passed on the old lines, so none had to be strengthened. Where a journey is the proof, the app was built with the old lines and the journey failed in all three projects, at the assertion of that point.

| Old lines put back | What fails |
|---|---|
| Group file: its upload read only under the caller's own policies | `packages/domain/tests/commands/knowledge.test.ts`: 2 of 33; `apps/web/tests/knowledge-files.test.ts`: 1 of 8 |
| Archived recording: its transcript | `knowledge-audio.test.ts`: 1 of 12 |
| Archived recording: its opening | `knowledge-files.test.ts`: 1 of 8 |
| Archived recording: `openFile` signing a vault upload | `knowledge-files.test.ts`: 1 of 8 |
| Archived recording: its page | `knowledge-file-screen.test.tsx`: 2 of 6 |
| 3: a key decides at once | `agents.spec.ts` (approve, dismiss) and `playbook.spec.ts` |
| 4: the message read | `packages/domain/tests/queries/inbox-rights.test.ts`: 1 of 16 |
| 4: the card | `answered-card.test.tsx`: 2 of 2 |
| 4: the message in the Edit dialog; the one-line edit box (two builds) | `concierge.spec.ts`, the discard journey, each time |
| 5: no conversation in the address | `ask.spec.ts`: the General Manager's journey and the address that is not theirs |
| 5: a late answer changes the next page's address | `ask.spec.ts`: the late-answer journey |
| 6: no limit in the statement | `knowledge.test.ts`: 1 of 33 |
| 6: the staff action passes no limit | `knowledge.spec.ts`: the staff search |
| 7: the old class names | the rule in `packages/ui` and in `apps/web` |

The database tests of `app.knowledge_group_upload()` have no old code to run on: `main` has no such function. The opening command, `knowledge.file.view`, is also this slice's; the group file row above puts back how its first version, of the early check, read the upload.

A journey stops at its first failure, so two later steps were not reached on the old lines: that R asks (the same source line as A and D), and Back and a refresh in Ask (which need the address that failed).

**Checks on this code**
- `pnpm typecheck` 12 of 12 tasks; `pnpm format:check`; `pnpm copy-lint`; `pnpm db:docs`; `machines:docs`; `pnpm build`; `js-budget` (closest: `/inbox` 210.5 of 211 kB, `/knowledge/playbook` 209.9 of 211, `/ask` 204.0 of 205): all passed.
- eslint: clean on `packages/contracts`, `packages/ui`, `packages/db`, `packages/domain/src` and `tests`, `apps/web/src`, `tests` and `e2e`.
- `pnpm test`: 12 of 12 tasks (domain 4,252, web 1,758 and 1 skipped, db 208, contracts 377, ui 114).
- `check-doc-links.py`: `bad 1`, this run file, linked from no document (the lead's to add).
- **The whole security suite in one clean run on its own database (54340)**, `INTEGRATE_STEPS="security dbverify"` of `integrate.sh`: `INTEGRATION PARTIAL (security dbverify)`, `security rc=0`, `dbverify rc=0`. Db 3,602 of 3,602 in 110 files, domain 2,767 of 2,767 in 181 files, web 758 passed and 3 skipped in 71 files (the 3 are in `phase4-identity.test.ts` and `customer-documents.test.ts`, which this slice does not touch).
- The files that had failed on the journeys' data all pass there: `alert-counts` 8, `attendance-review` 18 in db, 12 and 13 in domain, `tax.test.ts` 12. The cause was that data.

**Journeys** (all without comparing pictures unless said)
- **On the emptied database, right after its seeds, all three projects:** `orchestrator.spec.ts` 12 passed, `playbook.spec.ts` 15, `handover.spec.ts` 18, `triage.spec.ts` 12; none failed or was retried. The four failures of the second run below came from the rows of earlier runs.
- **With pictures**, on a freshly made database, with the early check's build: `triage.spec.ts` fails in all three projects, only at its `triage-proposals` picture; the name it missed in the early check is found.
- The slice's 11 specs without pictures, first run: 167 passed, 2 skipped. Second run, ten of them (without `ask.spec.ts`) on the same database: 148 passed, 2 skipped, 3 passed on the retry, 4 failed, all in `orchestrator.spec.ts` (it finds an earlier run's notice beside its own) and `playbook.spec.ts` in desktop-dark (a clash with two approved rules where it expects one).
- `ask.spec.ts`, final: 34 passed. `finance`, `integrations`, `voice`, `voice-command` and `files`, for the class names: 58 passed.
- The run with pictures: 48 failed. 42 are pictures, 3 my new Ask journey (its wait was wrong; since rewritten), 3 `handover.spec.ts`: see the follow-up.
- Last control on the commit's own build: `ask.spec.ts` and `knowledge.spec.ts` pass; `concierge.spec.ts` first failed twice in each project, on drafts the runs above had already sent, and passes after `e2e:seed` (31 passed).
- No journey covers an archived recording; the domain, action and page tests do.

**Pictures.** No baseline was changed. I compared the early check's build with this one on this VM, which takes the font difference out.
- **Really changed by this slice:** `ask` (the question and the figure card get their shading), `agent-inbox` (the key line; 20 px taller on the phone) and `playbook` (the key line).
- **Not changed, only this VM's letter spacing:** `knowledge`, `knowledge-recording`, `triage-proposals`, `orchestrator-visit-card` and the two `sizing-suggestion` pictures. `admin-agents`, `copilot` and `concierge` differ from their baselines too, and are the same in both builds.
- **Likely changed, not compared:** `finance-order-payments-accounts`, `finance-order-payments-converter`, `integration-health` and `voice-live`, by point 7's class names.
- The `ask` phone picture is also 232 px taller here, from conversations that failed runs left. Remake it on fresh data.

**Plans (`EXPLAIN (ANALYZE)`, local)**
- The messages 50 drafted replies answer, on 50 chats of 2,000 messages: 2.0 ms where the reader reads the chats, 0.6 ms where not. The first version took 218 ms there, reading every message; the chat is now checked first.
- The inbox page and count at 30,000 suggestions: 0.8 to 5.3 ms for six kinds of reader. The staff search with its limit at 20,000 passages: 0.6 to 0.8 ms, through the HNSW index.

**For the lead**
- Nothing is unfinished. The search limit to set with the real model, and the pictures to remake, are above.
- **Follow-up, not this slice's:** an outbox event a worker writes ("a lead was given to you") is published locally only when another request nudges the publisher. `handover.spec.ts` therefore depends on another journey running beside it; it failed when my waiting journey held the second browser.
- The Co-pilot panel's A and R and the chat's S and D still decide on one press. The brief names the Playbook and the inbox only.
- After a sign-in from an ended session, Ask opens without the conversation, since `safeReturnPath` drops the query.
- The definer's row in `docs/05-database.md` cites its migration number, to change at the renumbering.

## Review

**In progress, 23-12-2026, seat 15 (Opus 5.6 at high).** Findings so far, read in the code; probes wait for the heavy lock. The table is written once they have run.
- Inbox keys act on `items[active]` and not on the focused card (`inbox-screen.tsx`, `onKeyDown`), as on `main`; the question now names the card it asks about, but two suggestions with the same words give the same question.
- Ask: Back after a move inside the app is served from Next's page cache, rendered before the conversation was opened; a late answer checks only the path, not which conversation is open.
