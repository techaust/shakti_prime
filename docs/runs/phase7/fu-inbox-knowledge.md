# Agent Inbox and Knowledge: only what you can decide, and the file itself

| | |
|---|---|
| Branch | `fix/fu-inbox-knowledge` on GitHub, from `main` `05b5fee86` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): who decides an agent's suggestion, and reading a knowledge file |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built by seat 16, reviewed and fixed by seat 15, all Opus 5.6 at high |
| State | prepped: the queue and `main` taken in, every part and journey passed, the pictures made |
| Next step | the lead's number for the migration and the merge |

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

### Fixes, 23-12-2026, seat 15, cloud, Opus 5.6 at high

All ten findings of the review are fixed; none is left to report as open. No migration, no permission, no prompt, tool or eval file changed.

**What changed**
- **1 and 4 (`inbox-screen.tsx`):** a key takes its item from the card the focus is in, J and K too. The list, the card Tab reaches and each decision work on the list as it is now, never as it was when a button was pressed. After a decision the focus moves only when it was on the decided card or nowhere. A question, and the Edit dialog, close when their card has gone. The question shows the card's own facts (the note and time of a task, the reply and the message it answers, an enquiry's note, when it came, the company), and a screen reader reads them with it.
- **2 and 3 (`ask-screen.tsx`):** shown again by Back, Ask reads the conversation the address names when it is not the one the server read, or shows a new one when the address names none, and puts it in the list. A late answer is shown, and changes the address, only while the conversation it was asked in is still open on that screen; otherwise it only moves its conversation up the list.
- **5:** one line in DEPLOY §1 at `VOYAGE_API_KEY` and one in "Still to measure" of `docs/04-architecture-appendix/knowledge.md`: run `knowledge-floor.ts` with the key and set `KNOWLEDGE_FARTHEST_MATCH` before the search is used.
- **6:** the inbox journeys wait with `hydrated(card)` and expect the customer and the note in the question.
- **7:** opening an archived file of the whole group from another company, or its recording's page, now says it is archived and which way to it (`knowledge_file_archived`). Who may open what is unchanged.
- **8:** the time of the customer's message stands under it, on the card, in the question and in the Edit dialog.
- **9:** the two lines of `grants.test.ts` moved above Q1's comment.
- **10:** a component test holds an answer back; the journey's fixed second is now two drawn frames.

**Tests, each run on the code as it stood before the fixes** (the old source files put back, the tests run, the files restored)

| Test | Before the fix |
|---|---|
| `inbox-keys.test.tsx` (new, 12): the card focused before the page is ready; an earlier answer arriving on another card; the key falling as the list changes; J and K from the focused card; the question closing with its card; two similar replies; an enquiry's note; two answers that cross; Show more while a decision waits | these 9 failed: the question named another customer, the focus was moved, the question stayed or said nothing of the card, a decided card came back, the new cards vanished |
| The same file: focus while the page is becoming ready; another answer arriving under an open question; the focus going on after a decision | these 3 passed: the review's table says the first two were right already, and the third is as before |
| `ask-screen.test.tsx` (new, 8): the late answer (4), Back (4) | 5 failed; the ordinary answer, no second read of what the server read, and giving way to the person passed |
| `knowledge.test.ts`: the archived group file in another company | failed: the reason was `file_missing` |
| `knowledge-file-screen.test.tsx`: the archived recording's words | failed: it told the person to check file storage |

**Finding 2 in a browser.** After the journeys below, the app was built with the old Ask screen and page, and only the General Manager's journey of `ask.spec.ts` was run. In all three projects its first try failed at the new step, right after Knowledge and Back: `ask.spec.ts:81`, `await expect(open.getByRole('article')).toHaveCount(2)`, expected 2, received 0. The page then showed "New conversation" and "You have not asked anything yet." The retries in the two desktop projects stopped earlier, at line 73, on "Too many attempts in a short time": Ask takes six questions a minute from one person. The phone's retry failed at line 81 again. The files were put back; the tree is the one the suite and the journeys ran on.

**Checks**
- `pnpm typecheck`, `pnpm copy-lint`, `pnpm build`, `pnpm format:check`: passed. `js-budget` passed: `/inbox` 210.8 of 211 kB, `/ask` 204.2 of 205, `/knowledge/files/[knowledgeFileId]` 202.9 of 204.
- eslint: clean on `packages/domain/src/queries`, `packages/domain/tests/commands`, `packages/db/tests`, `apps/web/src`, `apps/web/e2e`.
- `pnpm test`: passed (web 1,779 and 1 skipped, domain 4,252, contracts 377, db 208, ui 114).
- `check-doc-links.py`: `bad 1`, this run file, linked from no document.
- **`pnpm test:security`, whole, in order, on a new database: passed in one run** (29 minutes, no code changed since). Db 3,602 of 3,602 in 110 files, domain 2,768 of 2,768 in 181 files, web 758 passed and 3 skipped in 71 files.
- **Journeys**, on a new database right after its seed, production build, all three projects, `--trace off`, pictures not compared: `agents`, `ask`, `concierge`, `knowledge` and `playbook` together 92 passed, 2 skipped (the stopped agent's journey runs in one project only), none failed or retried. Then, on the same database, since they go through the changed inbox: `handover`, `triage`, `orchestrator` and `sizing-agent` together 73 passed.
- Before the suite's whole run, web had failed or stopped three times, each time only for how it was run. `apps/web/tests/orchestrator-scan.test.ts` depends on what ran before it on the same database:

| Web run | Result | Why |
|---|---|---|
| After db and domain | no failure, `orchestrator-scan` 7 of 7, cut off by my own limit of 1,700 seconds | not finished |
| Alone, on that same database | 757 passed, 3 skipped, 1 failed: "hands a call cut short on" | the test expects its own project to be company 4's longest unchanged and never removes it; the run before had left its two there |
| Alone, on a new database | 757 passed, 3 skipped, 1 failed: "hands on from the start when its time is spent before any project" | the test expects the scan to stop in company 1, which needs a project there; the domain suite makes them, and this database has none in company 1 |

The database showed both causes. This slice changes neither the scan nor that test.

**Assumptions**
- Finding 7: the smallest honest answer is a sentence, not a hidden button: the page cannot know the file is out of reach before it asks, and the definer was left alone.
- The Edit dialog closes with its card, as the question does. The review names only the question; an edit of a suggestion already decided would be refused after the person had typed it.
- The question about a suggested quote shows when it was suggested, not the quote's lines: they are wide and stay on the card. Two quotes for one customer suggested in the same minute would read the same, but the question is always about the card in focus.

**For the lead**
- `orchestrator-scan.test.ts` passes only after the domain suite and only once on a database (above): it should make a project in company 1 and remove what it makes. `vitest.security.config.ts` says the web suite does not depend on the order. Not this slice's files.
- Component tests with keys, focus and held answers are new here: `apps/web/src/testing/mount.tsx`, in jsdom, which the lockfile already installs with Vitest. No package was added.
- **Not fixed, seen on the way:** nothing on a draft's card says that the customer has written again since; that needs a new fact from the query. In Ask, deleting a conversation and choosing another before the answer comes closes the one chosen, as on `main`.
- **Pictures for the prep lane:** the builder's list stands (`ask`, `agent-inbox`, `playbook`, and likely `finance-order-payments-accounts`, `finance-order-payments-converter`, `integration-health`, `voice-live`). This round changes no other: the cards in these pictures hold no customer's message, and the question and the Edit dialog have no picture.
- **Not run:** the comparison of pictures, which needs the Playwright image. No journey opens the archived group file, the reply's question or two crossing answers; the component and database tests do.

**For the lead: the size of `/inbox`, left out of this round**
- It is within its limit with 0.2 kB left (210.8 of 211 kB; 210.5 before this round), so what `main` brings, or a lowered limit, may put it over at the merge.
- A clean way to win back 4.6 kB, measured with a trial build and taken out again: the page carries all of `apps/web/src/screens/contract-values.ts` for five small things. Moved to a file of their own that `contract-values.ts` exports again, as `document-values.ts` already does for the catalogue page (`AGENT_ROLES`, `agentNameKey` with its type, `SEGMENTS`, `TASK_KINDS`, `TEMPLATE_OCCASION_VALUES`), and imported from there by `inbox-screen.tsx`, `/inbox` measured 206.2 kB; `/settings/payment-terms` fell 4.8 kB too, and no other page moved more than 0.2. It is not built here, because `contract-values.ts` is a shared file outside this slice's list; it is the lead's or the prep's to take.

## Review

### Seat 15, 23-12-2026, cloud, Opus 5.6 at high (code of `a75d34561`)

**Verdict: one high finding, to fix before the merge.** No critical one. The rights, the new definer, the vault's files and the customer's message are sound. Findings 1, 2 and 3 should be fixed in this slice: 1 is the fault the lead asked about, 2 and 3 are the brief's point 5.

**The lead's question: can a key still act on a card that does not have the focus? Yes.** The approval itself now waits for a second press, but the question can be about another card. I ran `main`'s inbox screen and this one in a component probe (jsdom, the real React, the server actions replaced; removed afterwards):

| What happened | Result here |
|---|---|
| `main`, a Suggest card focused **before the page is ready**, then A | the first card is approved at once: the fault as reported, reproduced. Focused after the page is ready, nothing is sent |
| The same here | the question names the first card ("For Asha") while the focus is on the second (Bina); its Approve approves Asha's |
| Focus set while the page is becoming ready (React has started) | right card: React replays that focus |
| An earlier approval's answer arrives while the person is on another card | the focus is moved from their card (Chetan) to the one after the decided card (Bina), and A asks about Bina |
| The key falls between the list's change and that focus move | the focus is on Chetan, the question is about Bina |
| The question is open when another answer arrives, then confirmed | right card: the question keeps its own card |
| The card goes while its question is open (its own button was pressed first) | the question stays; its button closes it, sends nothing and says nothing |
| Two suggestions of the same kind for the same customer | the two questions are word for word the same, so the words cannot show the mistake |

**Findings**

| # | Severity | Where | What is wrong, and what happens | Fix |
|---|---|---|---|---|
| 1 | High, confirmed | `apps/web/src/components/agents/inbox-screen.tsx`, `onKeyDown`, `decided`, `questionOf` | The keys use `items[active]`, not the card that holds the focus, and the question shows only the kind of work and the customer. A person focuses a card early, or is moved by a late answer, presses A, and confirms a question about another suggestion. With two follow-ups or two replies for one customer nothing on the question shows it, and a reply then goes to the customer. | Take the item from the focused card (the `li` around `event.target`), keep `active` as an item's id, and move the focus after a decision only when it was on the decided card or nowhere. Put in the question what tells two cards apart (the reply's words, the task's note and time). Close the question when its card has gone. Test each row above as a component test; none tests the keys today. |
| 2 | Medium, confirmed by reading Next's code, not run in a browser | `apps/web/src/components/ask/ask-screen.tsx`, `keepInAddress` | Back returns to the conversation only after a full page load. `history.replaceState` changes the address but keeps Next's saved page for that entry (`app-router.js`, `copyNextJsInternalHistoryState`), and Back shows that saved page without asking the server (`render-tree.js`, the `HistoryTraversal` case). So: open a conversation, go to Knowledge from the menu, press Back: the address names the conversation, the screen shows "New conversation", or the one the page was first opened with. The journey misses it because an answer's source is a plain link, which loads the page anew. | When the screen appears and the address names another conversation than `initialOpen`, read that one. Add a journey step through the menu and Back. |
| 3 | Medium, confirmed by a probe | same file, `answered` and `keepInAddress` | The guard for a late answer looks only at the path. (a) Ask in A, leave, come back to `/ask?conversation=B`: A's answer arrives, the screen shows B and the address says A, so a refresh opens A. (b) Ask in A, choose B while waiting: the answer replaces B with A showing only its newest turn, clears what was typed for B and changes the address. Case (b)'s screen change is as on `main`. | Drop the address change when the screen has gone; show the answer and change the address only when the conversation asked in is still the open one, otherwise only move it up the list. |
| 4 | Medium, confirmed by a probe; as on `main` | `inbox-screen.tsx`, `decided` | It works from the list as it was when the button was pressed. Two approvals whose answers cross bring the decided card back. Show more pressed while a decision waits: the new cards vanish when its answer comes and the button is gone, so they are out of sight until the page is loaded again. | `setItems((all) => all.filter(…))`, with the index worked out from the current list. It belongs with finding 1. |
| 5 | Medium, confirmed | `KNOWLEDGE_FARTHEST_MATCH`, `packages/domain/src/knowledge/search.ts:11` | That the limit must be set again is said in the code, the spike, `phase1.md` and this file, but not where the key is set: DEPLOY §1's `VOYAGE_API_KEY` line and "Still to measure" in `docs/04-architecture-appendix/knowledge.md` do not name it. The search starts as soon as the key is there, so it would run at 0.95, a number that says nothing about the real model. The builder's own figures show that even now 3 of 4 off-topic questions still get an answer, so F15 is only partly closed. | One line in each of the two documents: run `knowledge-floor.ts` with the key and set the constant before the search is used. The constant's place in the code is right. |
| 6 | Low, confirmed | `apps/web/e2e/agents.spec.ts:86` and `:150` | `card.focus()` does not wait for the page to be ready, which is how the fault showed, and the questions are checked only for "Add a follow-up task" or their title, so a question about another card passes. | Wait with `hydrated(card)`, and expect the customer's name in the question. The early focus itself belongs in finding 1's component test. |
| 7 | Low, confirmed by reading | `knowledge-file-screen.tsx` (`readable`), `openVaultFile()` | An archived file of the whole group does not open for a holder of `knowledge.vault.write` who does not work in the company its upload is under: the definer rightly leaves archived files out. The page still offers Open file, which answers that the file may have been removed; for a recording it says to check file storage. | Say it is archived, or offer nothing; or let the definer answer an archived file to a holder of `knowledge.vault.write`. The lead's choice. |
| 8 | Low, confirmed | `InboxAnsweredMessageDto.sentAt` | It is read and sent, and never shown. A draft that has waited a day looks like one from a minute ago, and nothing says the customer has written again since. | Show the time beside "Customer wrote". |
| 9 | Low, confirmed | `packages/db/tests/security/grants.test.ts:756` | The new line stands between Q1's comment and the function that comment is about (`app.labels_for_print`). | Move the two new lines above the comment. |
| 10 | Low, confirmed | `apps/web/e2e/ask.spec.ts`, the late-answer journey | It waits a fixed second before checking that the address did not change. | A component test of finding 3 with a held answer proves it without the wait. |

**Checked and sound**
- **Who opens a group's file:** the definer checks that the caller is a person, acts in a company and holds the sensitivity's own permission, sets `search_path = ''`, is revoked from `public` and `readonly_reporter` and is granted to both pools. It gives the same answer as `knowledge_files_read` for all 11 roles in each of the 4 companies, and nothing for an agent, no company, or an archived, unchecked, refused or deleted file. `files` keeps its policies.
- **Other roads to the bytes:** I followed every caller of `presignGet`. `openFile` refuses every vault upload, by anyone; the other callers sign the file that a call, a customer document or a WhatsApp message names, never a file id the browser sends (how a file gets onto such a record I did not follow); `fileStatus` gives no address.
- **An archived recording:** the player, the download, signing again and the transcript all ask for `knowledge.vault.write`. Its title stays visible at the old address, as on `main`.
- **The customer's message:** read under the viewer's own policies, so whoever sees it on a card can already open that chat, which asks no more. It is the masked text, shown as text. An agent is refused the inbox.
- **What the inbox offers:** the list, the count, the chat's draft and the Co-pilot panel use one rule, the approval's own requirements; reject and dismiss ask it again on the server. I looked for a suggestion that everybody loses, through own and team reach, a lead that moved, a person with different roles in two companies, and unknown work, and found none. With All companies chosen, a person of mixed roles sees only what they may do in all of them, as the approval does.
- **Ask with someone else's conversation:** read as the caller's own only; the answer is that it could not be found, the same as for one that does not exist.
- **The Playbook's A** checks that the rule under review is still the one named. The colour and type rule finds what it says, and no exception was added to pass it.

**What I ran:** on this slot's database, `inbox-rights`, `agent-inbox`, `knowledge` and `knowledge-audio` in domain (70 passed), `knowledge` and `grants` in db (497), `knowledge-files` in web (8); 14 probe cases in two component files, both removed.

**What I did not run**
- **The journeys:** `agents`, `ask`, `concierge`, `knowledge` and `playbook` were read only, and `handover`, `triage` and `orchestrator` not opened. Finding 2 therefore still wants one look in a browser.
- **The whole security suite:** I rely on the builder's clean run of the same code.
- **The pictures:** no new ones exist to look at. The builder's list of the ones to make again stands; finding 1's fix may change the question, which has no picture.

**At the merge:** `main` (`fcae5097c`) already has 0414 to 0416, so this migration, its snapshot, its journal line, the number in `docs/05-database.md` and the two generated documents clash. `/inbox` has 0.5 kB left of its script budget, which finding 1's fix must fit in.

## Integration prep

### Seat 14, 23-12-2026, cloud, Opus 5.6 at high (lane 642)

**Ready for the pull request, with one thing for the lead: the migration is 0437, not 0439.** Every part of `integrate.sh` ends as it should and no journey failed or was retried. **No comparing run of the pictures was made here: it is CI's, on the pull request.** The fix round left no finding of the review open.

**Merged, by two merge commits**

| Taken in | Commit | Merge |
|---|---|---|
| `origin/fix/fu-money-confirm` (the queue: papers, imports, messaging, leave, money) | `16adcd644705a04c8977a6aeebbf527eb3b4b899` | `fa16406c2` |
| `origin/main` (#465, the visual kit; #458 is in it, as `9c6bf2371`) | `a5540043cdc07d90dc54e5e30c5a0a80146cc757` | `0e249082d` |

**The migration: `0414_fu_knowledge_group_upload` is now `0437_fu_knowledge_group_upload`**, its SQL byte for byte the same, its journal time after 0436's; `docs/05-database.md` cites 0437.
- **It could not be 0439.** The repository refuses a gap: `journalProblems()` (`packages/db/src/journal.ts`), which `journal.test.ts` and `pnpm db:verify` both run, answered `0439_fu_knowledge_group_upload: idx 439 should be 437` for a scratch copy of the folder with the file moved. So 0437 and 0438 are not left free: once `fu-rehearsal-flake` and `fu-scope-null` are on `main`, `renumber-migrations.mjs` moves this one to 0439.
- After the second merge the script stops with `origin/main` as its base, since `main` ends at 0428 and does not have the queue's 0429 to 0436. The number comes from its run with `origin/fix/fu-money-confirm` as the base; the visual kit brings no migration.
- `pnpm db:generate`: no changes. `pnpm db:docs` was run after the first merge and again after the second.

**Redefinitions checked**
- The migration makes one new function, `app.knowledge_group_upload(uuid)`, with its revoke and grant. It redefines no function, check, foreign key or policy, and nothing in 0414 to 0436 makes a function of that name or changes the policies on `files` or `knowledge_files`, or `app.has_perm()`, `app.entity_ids()` and `app.request_is_person()`, which it calls.
- The queue's sweep of replaced files takes only files recorded as replaced (proof pages and role guides), never a vault upload.
- No key twice in `en.json`, the command registry or the reader's list in `grants.test.ts`. The audit names and `command-inputs.ts` typecheck, which refuses a key twice in one object.

**What the merge clashed on, and how it stands**
- **`actions/files.ts`** (conflict): `openFile` now refuses all three, a customer document, a vault file and a customer's voice note.
- **`use-open-file.ts`** (conflict): it takes both the slice's own signing action and `save`, and the queue's `onFailed`.
- **The same file, a clash with no marker:** three tests of the queue's `my-expenses.test.tsx` failed in the first unit part, because the slice's default argument read `openFile` while the page was drawn. It is now read at the press (`95241f4d9`); no test was changed.
- **The style rules** (conflicts in `class-rules.ts`, its test, `source-rules.test.ts`, `style-rules.test.ts` and DESIGN-SYSTEM §10): both sides' rules are kept, the slice's unknown class names and the kit's text sizes and sun. **One exemption is new:** `source-rules.test.ts` leaves `cn-classes.ts` out of the slice's rule, since that file of the queue lists tailwind-merge's kinds of class (`outline-style`, `ring-w`), which are not classes. `style-rules.test.ts` already leaves `contrast-pairs.ts` out in the same way.
- Read and right as git merged them: `en.json`, `order-payments-panel.tsx`, `audit.ts`, `registry.ts`, `index.ts`, `command-inputs.ts`, `grants.test.ts`, `uploader.tsx`, and the numbered documents and DEPLOY.

**The parts of `integrate.sh`**

| Part | Last line | Steps |
|---|---|---|
| 1 | `INTEGRATION PARTIAL (install lint format copylint generated typecheck)` | all rc=0 |
| 2, first run | `INTEGRATION FAILED` | unit rc=1: the three expense tests above |
| 2, after the fix | `INTEGRATION PARTIAL (unit)` | rc=0 |
| 3 | `INTEGRATION PARTIAL (security dbverify)` | both rc=0 |
| 4 | `INTEGRATION PARTIAL (audit build jsbudget gitleaks)` | all rc=0 |

Part 1 ran before the fix of `use-open-file.ts`; the folder's lint, that file's format and `web`'s typecheck were run again after it and passed. Parts 2 (second run), 3 and 4 and every journey ran on the fixed code.

- **Unit:** 12 of 12 tasks, none from the cache: web 2,367 passed and 1 skipped (272 files), domain 4,299, contracts 382, ui 217, db 209, tokens 209, tally-connector 148 and 1 skipped, voice-agent 62, voice 51, copy-lint 20.
- **Security:** db 3,649 (111 files), domain 2,895 (185 files), web 823 and 3 skipped (74 files), in one run on its own database. The known random clash of `promotion-path` and `agent-autonomy` did not happen.
- **Budgets:** 137 pages within them, none raised. `/inbox` 184.1 of 193 kB, `/knowledge/playbook` 182.2 of 191, `/ask` 181.2 of 190, `/knowledge/files/[knowledgeFileId]` 180.0 of 189. The queue has already split `contract-values.ts`, so the fix round's note on the size of `/inbox` is settled.
- **Secret scan:** 40 commits, no leaks.
- **Document links:** `bad 1`, the run file `vs-kit.md`, linked from no document: it came with `main`, not from this slice.

**Journeys:** every one, `e2e:snap` in the Linux image with `--update-snapshots=changed`, one project and one part (`E2E_PART`) at a time, each on a fresh database.

| Project | Part 1 | Part 2 | Pictures written |
|---|---|---|---|
| desktop-light | 251 passed, 2 skipped | 244 passed | 1 |
| desktop-dark | 243 passed, 10 skipped | 223 passed, 21 skipped | 1 |
| phone | 243 passed, 10 skipped | 223 passed, 21 skipped | 1 |

**A second pass for the pictures under the allowance.** A picture that changes by less than the allowance is not written by `changed`, so three intended changes would have stayed unrecorded ([slice-integration §10](../../runbooks/slice-integration.md#10-lessons)). In each project, on a fresh database, `ask`, `finance`, `integrations`, `playbook` and `voice` ran once more with `--update-snapshots=all` (38 passed each time), and only the listed pictures were kept. This wrote pictures; it compared none.

**The fix round's list, picture by picture** (all twelve new ones opened, each measured against its old one)

| Picture | Changed? | What |
|---|---|---|
| `agent-inbox` | yes, 3 projects | the key line's new words only; 20 px taller on the phone |
| `ask` | yes, 3 projects | the question and the figure card have their shading |
| `playbook` | yes, 3 projects | "A asks you first." at the end of the key line only |
| `voice-live` | yes, 3 projects | the person's own words have their shading. On the desktops, Make drafts also loses a grey that was only the pointer resting on it in the old picture |
| `finance-order-payments-accounts`, `finance-order-payments-converter`, `integration-health` | no, the same bytes | the class without a token did nothing, and the headings look as they did |

`finance-payment-terms` was written again by the second pass with no visible difference in the two desktops, and was put back. No other picture changed, and no menu entry is new.

**What an approver sees that is new**
- **Agent Inbox:** only the suggestions they may decide themselves, and a count in the top bar that says the same. A suggestion nobody in the company could decide goes to an Executive.
- **A, R and D ask first.** The question shows the card's own facts, and Cancel has the focus; only its button decides. The buttons on the card still decide at once.
- **A drafted WhatsApp reply** shows the customer's message it answers, with its time, on the card, in the question and in Edit; the reply is edited in a text box.
- **Playbook:** A asks before a rule is approved.
- **Knowledge:** a file's page has Open file or Download file, and each opening is on the Activity log. A search can say that nothing matches.
- **Ask the Business:** Back and a refresh return to the open conversation.
- The new question and a card with a customer's message are in no picture; the journeys and component tests open them.

**For the lead**
- At the next merge of `main`, the number (above).
- Seen on the way, not this slice's and not changed: in the phone's `voice-live`, old and new, the arrows of the company switcher at All companies lie under the search icon.
- Before `VOYAGE_API_KEY` is set anywhere, `KNOWLEDGE_FARTHEST_MATCH` is measured again (DEPLOY §1), as the builder said.
