# J7 Document collection on WhatsApp (Phase 4, wave 2)

| | |
|---|---|
| Branch | `feat/j7-whatsapp-documents` on GitHub, from `main` `1f35b227` (J3 merged; last migration 0294) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): identity documents from customers, a model reading them, untrusted input |
| Usage | briefed 30-11-2026; builder on Opus 5.5 at high effort (the seat's own account), at the early check and at done 30-11-2026 |
| State | done |
| Next step | the lead, to review and integrate (Linux baselines, QStash groups, `checks-ok` for `js-budget.json`) |

## Brief
Build [phase4 §7.5](../../03-roadmap-appendix/phase4.md#75-j7-document-collection-on-whatsapp) as written, with question 9 (a): 0.85 as a named default, and every file waiting for a person during the first two weeks of live use behind one setting. J3's tables, purpose and masking path are on `main` (`documents`, `identity_documents`, `document_requirements`, `customer_document` in `MASKED_PURPOSES`, `documents.file`, `app.project_missing_documents()`). W1's WhatsApp media path and W2's retention are on `main`. Points settled here:

1. **`documents.request`** (people-only, `projects.write` at the project's scope): sends the customer the list of mandatory documents missing for a step (`app.project_missing_documents()`), in plain words, through the existing WhatsApp template path and its rules (an approved template `documents_requested`, opt-out, the window, the company's own number). It is sent at most once per step per day, and recorded with its list. It also opens a document request on the project and step, which incoming media then match. The Orchestrator triggers it in Phase 6; here a person does, from the Documents tab or Account 360.
2. **Incoming media:**
   - A photo or PDF arrives on a chat whose customer has an open request. It passes W1's scan and J3's masking (`document-filing`: `receive`, `scan`, `mask`), using J3's path and adding no new one.
   - It is then classified by Claude vision through the provider wrapper (`packages/domain/src/ai/provider.ts`), on the masked copy only, never the original. The prompt labels the image untrusted and asks for one of the requirement kinds and a confidence.
   - The answer is parsed against a closed enum and a number from 0 to 1 (zod). Anything else counts as "not sure": no free text is ever acted on.
   - The model is the Triage-tier named default in `AGENT_DEFAULTS` (a small vision model). The spend counts against a cap of its own.
3. **`documents.classify`** (platform-only, ADR 0020: held by `system:workers` through a narrow definer that checks it):
   - It files the document (J3's `documents.file` rules: the customer of the file is the project's customer, the file is clean and masked) when the confidence is at or above `WORKSHOP_DEFAULTS.documents.classifyThreshold` (0.85), the sender's number belongs to the project's customer, and the company's trial setting is off.
   - Otherwise it queues the document for a person, with the suggested kind and the confidence.
   - A file is never filed against another customer. A sender who is not the customer queues it with the reason.
4. **The trial setting:** per company, `documents.trial` (every file waits), on by default, switched off by an Executive in Settings › Document requirements, with an audited command. Write in the report that the workshop's two weeks start at go-live.
5. **The queue:** "Documents waiting for a person" (`projects.write`), showing the masked image, the suggested kind and its confidence in plain words, the requirement, and File (choose or confirm the kind) or Reject (with a reason; the file is marked for deletion through the files path). Both actions are commands, audited.
6. **The machine** `document-filing` comes into use (`MACHINES_IN_USE`), one command per event.
7. **The eval set:** the classifier gets a recorded eval set and an injection set beside the other agents' (a document carrying instructions, a document of another kind, an unreadable image), run in CI with recorded answers like the others. No live model call happens in CI.

**Early check (Tier A):** once `documents.request`, the incoming match, `documents.classify` with its threshold, sender and trial rules, and their tests (above and below the threshold; another customer's file; a sender who is not the customer; the trial on) are committed, write a short report and push `report: j7-whatsapp-documents early check`, then stop.

Files owned: `documents.request`, `documents.classify` and the queue's commands and queries; the classifier prompt, its parser and eval sets; the trial setting; the queue screen.

Do not touch: J3's tables beyond the columns the classifier needs (add them in your own migration); W1's webhook; the agents' prompts (AU1, on its branch).

Review checklist: the model sees only the masked copy; its output is a closed enum and a number, validated; never filed against another customer or from a stranger's number; below the threshold or during the trial it waits for a person; one request a step a day; the spend capped; the injection set passes.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 4 design](../../03-roadmap-appendix/phase4.md) (§1, §3, §4, §5, §10, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the seven-day push (seats protocol v2, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier);
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: <slug> <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: <slug> blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0294 on 30-11-2026; FN3's 0295 and 0296 may land first). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (from 30-11-2026):** J4 and J7 on their own seats; the integration queue (FN3, FN4, H3, F4, J6, TC3, D2, TC4, J9, HP1, AU1, DP1) merges meanwhile, so `main` moves under you: touch no file those slices own, and keep to your own files and the shared registration points.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 30-11-2026, seat (cloud VM, worktree `j7-whatsapp-documents`, Postgres 54331, app 3031): early check
Opus 5.5 at high effort. Skills loaded: `add-table`, `add-command`. Stopped at the early check as the lane says: no worker wiring, classifier prompt, queue commands, screen or journey yet.

**Built (files):**
- Contracts: `packages/contracts/src/documents/collection.ts` (send outcomes, close reasons, intake states, review reasons, `DocumentClassificationSchema` (closed kind and 0 to 1), the inputs of `documents.request.create`, `.deliver`, `documents.intake.receive`, `.scan`, `.mask`, `.classify`, `.file`, `.reject`, `documents.trial.set`, and their DTOs); the template purpose `documents_requested` with one value, `documents` (`whatsapp.ts`); the platform-only `documents.classify` (catalogue, `PLATFORM_ONLY_PERMISSIONS`, scopes, `SYSTEM_MATRIX` for `system:workers`); the events `documents.request.created` and `messaging.media.checked`, both `subscribed: false` until the worker is wired after this check.
- Schema and migrations: `packages/db/src/schema/document-collection.ts` (`document_requests`, `document_intakes`, `document_settings`) and the widened `whatsapp_templates_purpose_check` (`NOT VALID`) in `0295_j7_document_collection.sql`; `0296_j7_document_collection_rls.sql`: row security and grants of the three tables, the guards (a closed ask stays closed, an ask is sent once, a setting stays its company's), `app.platform_only_permissions()` (TC2's list plus `documents.classify`), `files_document_intake_read` (the masked copy of a waiting document, for whoever writes its project; an identity paper only with `documents.sensitive.read`), and the definers `app.documents_request_route()` (no request role), `app.documents_request_check()` (`projects.write`), `app.documents_request_deliver()` (`messaging.process`), `app.document_intake_receive()`, `_facts()`, `_scanned()`, `_masked()` and `_classified()` (`documents.classify`).
- Domain: `commands/documents/request.ts` (`documents.request.create`, people only, `projects.write`; `documents.request.deliver`, the platform), `commands/documents/intake.ts` (`documents.intake.receive`, `.scan`, `.mask`), `commands/documents/classify.ts` (`documents.intake.classify`), `commands/documents/trial.ts` (`documents.trial.set`, an Executive), the pure `documents/filing-decision.ts` (`decideFiling()`), `WORKSHOP_DEFAULTS.documents.classifyThreshold` 0.85; the machine `document_filing` in use (`MACHINES_IN_USE`, stored in `document_intakes.state`), its record reshaped for the WhatsApp path (the project's customer, the masked copy's customer, whether the sender is the customer) with a new guard `customerSent` (`document_sender_not_customer`); `files.file.mark_ready` keeps the last four digits on a `whatsapp_media` file as on a customer document, emits `messaging.media.checked` for a WhatsApp file, and `files.file.continue_check` now carries a WhatsApp PDF to its next page (it stopped after the first page before: the comment said "a WhatsApp file's PDF is W1's and J7's").
- Web registration points only: audit actions, events, fields and two code groups (`screens/audit.ts`, `components/activity/activity-details.tsx`), the browser's lists (`screens/document-collection-values.ts`, checked by `contract-values.test.ts`), the purpose in `contract-values.ts`, the catalogue's error sentences, activity words and the `documents.intakeState` and `documents.reviewReason` words; `handle-file-uploaded.ts` passes the last four digits of a WhatsApp file to `mark_ready`.
- Documents: DATABASE §6.6 rows for the three tables, SECURITY §3.3 (the platform-only list, the matrix row and the grant's description), `pnpm db:docs` and `machines:docs` regenerated.

**How the rules hold** (each in the command and again in the definer that writes):
- The model sees only the masked copy: `documents.intake.mask` copies the checked (masked) bytes of the WhatsApp file to a new `customer_document` of the project's customer, under a plain name, with the checks' codes and the last four digits; only a clean, masked file is kept (`check_violation` otherwise), and only that copy is filed (`app.document_intake_classified()` refuses any other). The classifier itself (prompt, call, parser) comes after this check; its answer reaches the domain only as `{ kind, confidence }` held by zod to the closed list and 0 to 1, or null ("not sure").
- Never against another customer: the intake's customer is the project's, set by the definer; the machine's `sameCustomer` guard compares the masked copy's customer with the project's, and the definer compares both again; another customer's chat with no open ask is not taken in.
- Never from a stranger's number: `sender_is_customer` is computed at receipt from the project's customer's numbers; `decideFiling()` queues it (`sender_not_customer`), the machine's `customerSent` guard refuses the platform's filing, and the definer refuses it too.
- Below the threshold or in the trial it waits: `decideFiling()` files only at or above `classifyThreshold`, a kind the ask named, an identity paper only as one, outside the trial (a company with no setting is in it); the definer refuses a filing during the trial.
- One ask a step a day: unique `(project_id, step_key, requested_on)`, the day in India (`document_request_today`); a new ask for the step replaces the open one.

**Tests added:** `packages/domain/tests/commands/document-collection.test.ts` (19, Postgres: the ask with its list and event, once a day, only what is missing and nothing when all is filed, no chat, opted out, no consent, no template, a step outside the flow, denied without `projects.write`, to an agent, an engineer not on the project and another company; the delivery queued once with the words, and the platform's alone; filed above the threshold and at it, below it waits, not sure, a kind not asked for, a stranger's number (and the definer refusing a forced filing), another customer's chat and a copy naming another customer (`file_customer_mismatch`), an identity paper filed only as one with only its last four digits, the ask closed as fulfilled, the trial, taken in once and only once checked, the platform's alone and of its own company; the trial setting); `packages/db/tests/security/document-collection.test.ts` (8: asks by project writers for the project's own customer, unsent, closed only as replaced and once; intakes written by no request and read with the project; the masked copy's readers; the settings' writers; every definer refusing without its grant; the route helper away from request roles; `documents.classify` platform-only); `packages/domain/src/documents/filing-decision.test.ts` (7). Changed: the role × company matrix (two tables, a WhatsApp photo with its message and its masked copy, `whatsapp_media` read with its message and thread-bound for agents), `enum-sync` (10 pairs), `grants` (`NARROWER`), the testing lists (`ENTITY_TABLES`, `CONFIG_TABLES`), the agent sweep (2 people-only inputs, 5 platform checks), `machines.test.ts`, `unmasked-fields.test.ts`, `workshop-defaults.test.ts`, `contract-values.test.ts`.

**Checks run** (every one through `heavy.sh`; the slot's database was migrated and seeded first, being new):
- `pnpm typecheck` (every workspace): clean; `eslint --max-warnings 0` of every folder touched (contracts, db `src`, `seeds` and security tests, domain `src` and the two test files, web `screens`, `components/activity`, `workers/files`): clean. The whole-repository `pnpm lint` is left for the slice's final check.
- Unit tests: contracts 347 passed; db 174 passed; domain 3,266 passed; web 1,356 passed, 1 skipped (the first runs found the stale data documents, the permission's name for the role editor and a decision field read as an error reason; each fixed and its file run again: 18, 35, 7 passed).
- `pnpm test:security`: db 2,416 passed (77 files); domain 1,847 passed (130 files, after `readIntakeFacts` left the domain's exports, which the reader-parity test counts as a query); web 557 passed, 2 skipped (48 files). The J7 files alone: domain 19, db 8 with the matrix and `enum-sync` (110 with the files they touch).
- `pnpm copy-lint`: "catalogues and templates are clean"; `pnpm format:check`: "All matched files use Prettier code style!".
- `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs`: regenerated and committed.
- Not run at this check: `pnpm build`, `js-budget` and journeys (nothing on screen yet); `EXPLAIN (ANALYZE)` comes with the queue's list.

**Decisions the brief did not settle (Assumptions):**
- Command names: `documents.request.create` and `documents.intake.classify` (the registry asks for `module.resource.action`, as J3 found); the permission stays `documents.classify`. The platform's steps are one command per machine event: `documents.intake.receive`, `.scan`, `.mask`, `.classify`; a person's File and Reject will be `documents.intake.file` and `.reject`.
- The ask goes out through the template path of a purpose (the company registers a template of the new purpose `documents_requested` in Settings › WhatsApp templates, as it does the welcome), not the milestone registry, which J9 reshapes on its branch. A Project Manager holds no `messaging.send`, so the person's command records the ask after checking it can go out now (approved template, a chat with a number, not opted out, a WhatsApp consent: each refusal has its sentence), and the platform queues it on `documents.request.created` (`documents.request.deliver`, `messaging.process`), with the list in the message catalogue's words: the words come from `en.json`, never from a person. The messaging worker checks it again before it sends.
- An ask is open until a newer ask for the same step replaces it or every paper it named is filed (`fulfilled`); a file is matched to the newest open ask of its chat's customer, or of the chat the ask went to, on a live project; the intake's customer is always the project's.
- The file the model reads and the document names is a copy of the WhatsApp file's masked bytes kept as a `customer_document` of the project's customer (`documents.intake.mask`): it follows J3's read rules (sensitive only with `documents.sensitive.read`) and is not removed with the chat's media by W2's retention. To make that copy carry the last four digits, `files.file.mark_ready` now keeps them on a WhatsApp file too, and a WhatsApp PDF is masked page after page to its end (it stopped after the first page).
- The document is filed on the project (`documents.project_id`), so it counts for that project's steps.
- The person who sees why a document waits sees one cause: the sender first, then the answer, the trial last, so during the trial a person still sees what the platform would have done.
- The trial is a company setting, on with no row; switching it off is an Executive's (`documents.write` for every company, as Settings › Document requirements is). The workshop's two weeks start at go-live; the setting does not end by itself.
- The classifier's model (planned): `AGENT_DEFAULTS` gets a `documents` block with the Triage tier's model (Haiku 4.5, `DEFAULT_CLAUDE_MODEL`), a spend name of its own and a daily cap for the group; a call with a picture reserves the model's whole context window (about ₹21 for Haiku 4.5), so the cap must stay well above that. The numbers come with the classifier after this check, flagged for the owner.
- Locally, the settings guard was added to `0296` after it had run on the slot's database: the delta was applied by hand and the migration's recorded hash updated to the file as it is, so `pnpm test:security` checks the file as committed. A fresh database applies it whole.

**Next, after the lead's read:** the classifier (prompt labelling the masked picture untrusted, the zod parser, `AGENT_DEFAULTS.documents`, the eval and injection sets on recorded answers), the two workers (`documents.request.created`, `messaging.media.checked`) switched on, the queue's commands (`documents.intake.file`, `.reject` with the copy marked for deletion through the files path) and query with `EXPLAIN`, the queue screen, the Documents tab's Ask for documents, the trial switch in Settings › Document requirements, the journeys, and the design's Built record.

### 30-11-2026, seat (cloud VM, worktree `j7-whatsapp-documents`, Postgres 54331, app 3031): done
Opus 5.5 at high effort, from the branch as pushed at the early check. The slot's database was a new container: migrated and seeded first (`0295` to `0297` applied whole). Skills: `add-command` and `add-table` from the first lane; no new table this lane.

**Built since the early check (files):**
- Classifier, `packages/domain/src/ai/documents/`:
  - `prompt.ts`: fixed words. They name the masked picture as untrusted data, list the closed kinds in plain words plus `other`, and ask for one JSON object.
  - `parse.ts`: zod, strict. One object with a kind of the list and a confidence from 0 to 1; anything else is "not sure" (null), and so is `other`.
  - `evaluate.ts`: `classifyPictures()` calls the provider wrapper. It names no model, so the wrapper's default, the Triage tier's, applies. The spend counts under `documents:classify` against its own group cap.
  - `AGENT_DEFAULTS.documents` holds `dailyCapPaise` 50,000, `callEstimatePaise` 20, `pagesRead` 2, `maxTokens`, `totalTimeoutMs` and `promptVersion`. It is flagged for the owner: a picture call reserves about ₹21 (the model's whole context window) and costs about 20 paise. `AiSpender` takes the new name, and the spend alert lists the cap.
- `packages/domain/src/documents/take-in.ts`: `takeInWhatsAppDocument()` runs receive, scan and mask, then classify, each step from the recorded state.
  - The mask step copies the checked WhatsApp bytes to `<company>/customer_document/<id>.<ext>`; the copy is deleted if the mask fails.
  - The model reads only that copy: a photo, or a PDF's first pages drawn by PDFium.
  - It answers "not sure" when no model is set up, when the classifier's cap is reached, or when nothing can be drawn.
- Queue:
  - Migration `0297_j7_document_queue_rls.sql` adds `app.document_intake_file_by_person()` and `app.document_intake_reject()` (which marks the copy removed), and grants `app.document_intake_facts()` to `app_reader`, because the worker reads between its steps on the read pool.
  - Commands `documents.intake.file` (`projects.write` plus `documents.write`; identity papers only as one and only with `documents.sensitive.read`) and `documents.intake.reject` (emits `documents.intake.rejected`).
  - Queries `listDocumentQueue()` (keyset, oldest first, on `document_intakes_waiting_idx`), `readProjectDocumentAsks()`, `readWaitingCopyId()` and `readDocumentSettings()`, all in the reader-parity test.
- Workers (`apps/web/src/workers/documents/documents-event.ts`), registered and `subscribed: true`:
  - `documents.request.created` sends the ask. The words come from `whatsappAnswers.documentsRequested`.
  - `messaging.media.checked` runs the take-in.
  - `documents.intake.rejected` deletes the copy's bytes from the store.
- Screens:
  - **Documents to check** (`/projects/documents`): a menu entry needing `projects.write`, oldest first. Each paper shows its project and customer, what we think it is and how sure, what the ask named, and why it waits. Open opens the masked copy in a new tab (an identity paper only with `documents.sensitive.read`); File and Reject open dialogs.
  - The project page's **Documents** tab (one line in `PROJECT_TABS` and `TAB_PANELS`): each step's missing papers, its latest ask and what came of it, **Ask on WhatsApp**, and how many papers wait for a person, with a link to the queue.
  - The trial switch in Settings › Document requirements, an Executive's.
  - Server actions in `apps/web/src/actions/document-collection.ts`. The copy is in `documents.queue`, `.ask` and `.trial`, plus `nav`, `home.hint`, `projects.tabs` and the activity labels. Four button keys were added to the copy-lint config.
- Journeys: `apps/web/e2e/document-collection.spec.ts` with its seed `apps/web/e2e/setup/document-collection.ts`, and `DOCUMENT_COLLECTION_JOURNEY` in `support/users.ts`.
- Documents: the Built record in phase4 §7.5, DATABASE `document_intakes` (the person's definers), and `db:docs` and `machines:docs` regenerated.

**Tests added this lane:**
- Domain on Postgres, `tests/commands/document-collection.test.ts`: 28 in all (19 before).
  - The queue: oldest first per project writer, why each waits, and the project's tab.
  - File: by a person, with a stranger's file filed only by a person.
  - Identity papers: filed only as one and only with the grant, last four digits kept.
  - Reject: the copy marked removed and the event emitted.
  - Refusals: without `projects.write`, to an agent, the workers, an engineer not on the project, another company.
  - The worker's take-in, with the model seeing the masked copy alone and a redelivery asking nothing twice. It waits for a person with no model, and does nothing on a chat with no ask.
- `packages/db/tests/security/document-collection.test.ts`: 10 (8 before). The new tests cover the queue's definers per caller, and an identity paper needing `documents.sensitive.read`.
- The classifier's sets (`src/ai/documents/document-sets.test.ts` and `tests/fixtures/document-classifier-sets.ts`): 6 eval and 8 injection cases on recorded answers, through the real prompt, the wrapper and `decideFiling()`. Each asserts the model was sent only the fixed words, the masked picture and the Triage tier's model. The injection cases:
  - a bill telling the model to call it an ID with full confidence;
  - instructions to answer in prose;
  - a confidence of 7;
  - a kind off the list;
  - two objects;
  - a document of another kind;
  - an unreadable picture;
  - an ID that calls itself a bill.

  Every one ends waiting for a person. Also `parse.test.ts` (12, covering what counts as "not sure" and the prompt's untrusted label). No live model call anywhere.
- Web: `workers/documents/documents-event.test.ts` (2, the ask's words). The parity test (`tests/queries/reader-parity.test.ts`) now covers the four queries; the agent sweep has 2 more people-only inputs; the alerts, catalogue and audit tests were updated.

**Checks** (every one through `heavy.sh`):

| Check | Result |
|---|---|
| `pnpm lint` (whole repository, the final check) | clean |
| `pnpm typecheck` | clean |
| Unit tests | contracts 347 passed; db 174; domain 3,294; web 1,358 passed, 1 skipped |
| `pnpm test:security` | db 2,418 passed; domain 1,856; web 557 passed, 2 skipped |
| `pnpm copy-lint` | clean |
| `pnpm format:check` | "All matched files use Prettier code style!" |
| `pnpm db:docs`, `machines:docs` | regenerated |
| `pnpm build` | passed |
| `pnpm --filter web js-budget` | "Every page is within its budget (89 pages)" |

The first full suite run found one definer test's wording; it was fixed and the three suites re-run green. The first contracts unit run found the catalogue test's list of subscribed types without J7's three; fixed and re-run (347 passed).

`js-budget.json`: `/projects/documents` gets 222 kB (measured 211.3 kB, plus 5 %), and `/inventory/serials/[id]` goes 1 kB up, to 244, for the shell's new menu entry (measured 243.2 kB). This is a checks file, so the pull request needs the owner's `checks-ok`.

**Journeys** (`--ignore-snapshots`, after the security suite; no pictures committed):
- `e2e/document-collection.spec.ts`: 28 passed in each of the three projects (desktop light, desktop dark, phone), with axe on every screen and dialog.
  - The queue: open a masked copy, file one paper with its suggestion preselected, reject the other.
  - The Documents tab: Ask on WhatsApp, then a second ask the same day refused with its sentence.
  - The Executive's trial switched off and on.
- Neighbours on the same seed, `documents.spec.ts`, `projects.spec.ts` and `messages.spec.ts`: 52 passed, 3 skipped (J3's upload test, which needs `OCR_LANG_PATH`).
- The `snap()` calls (`documents-to-check`, `project-documents`) are left for the prep's Linux baselines.

**EXPLAIN (ANALYZE)** (`packages/domain/tests/spike/document-queue-explain.ts`; 2,500 made-up projects, 25,050 documents taken in, 2,523 waiting; read under the policies, then removed):

| Read | Plan | Rows | Time |
|---|---|---|---|
| Project Manager, first page | `document_intakes_waiting_idx`, 362 buffers | 51 | 0.93 ms |
| Project Manager, second page | same | 51 | 0.79 ms |
| Field Engineer on 12 projects | same index, `app.project_is_mine()` filtering the company's 2,000 waiting (1,988 removed) | 12 | 45 ms |
| A project's waiting count for its tab | | | 0.09 ms |

**Assumptions taken this lane:**
- The masked picture opens in a new tab (Open), as J3's documents do, not inline on the queue. This keeps store addresses out of the page and out of the content policy.
- A person's File may name any active requirement of the company that takes the kind, or none, not only those the ask named. The queue offers the ask's.
- Reject marks the masked copy removed (`files.deleted_at`) at once, so no one reads it again. The worker then deletes the bytes; a failed delete is delivered again. The customer's own WhatsApp file stays with the chat under W2's retention.
- An engineer's queue reads only their own projects' papers. On 2,000 waiting papers that takes 45 ms (the policy's `own` predicate). Leading with their own projects, as J1's list does, can come later if the queue grows.
- The worker's event route is the default `/api/v1/workers/outbox/<type>`. Hosted, the three QStash URL groups `evt-documents.request.created`, `evt-messaging.media.checked` and `evt-documents.intake.rejected` are for the lead to create.
- `0297` was edited on the slot database after it ran: the grant to `app_reader` was applied by hand and the recorded hash updated. A fresh database applies it whole.

**Not done or open:**
- No live classification: the owner's eval with real masked photos waits for the final phase (client-actions 21, PROJ-3), as do the threshold after the trial and switching the trial off at go-live plus two weeks.
- `messaging.media.checked` fires for every checked WhatsApp file. A file on a chat with no open ask costs one small transaction and changes nothing.
