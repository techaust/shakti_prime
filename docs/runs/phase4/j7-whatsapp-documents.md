# J7 Document collection on WhatsApp (Phase 4, wave 2)

| | |
|---|---|
| Branch | `feat/j7-whatsapp-documents` on GitHub, from `main` `1f35b227` (J3 merged; last migration 0294) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): identity documents from customers, a model reading them, untrusted input |
| Usage | briefed 30-11-2026; builder on Opus 5.5 at high effort (the seat's own account), at the early check and at done 30-11-2026 |
| State | integration prep blocked (the `project-documents` journey races the filing journey) |
| Next step | the lead: the spec fix for `document-collection.spec.ts` and its three `project-documents` pictures, then the pull request (QStash groups, `checks-ok` for `js-budget.json`) |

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

### 30-11-2026, seat (cloud VM, worktree `j7-whatsapp-documents`, Postgres 54331, app 3031): fixes
Opus 5.5 at high effort, one fix round from `f291b7d1d`, as the lead's triage asked: H1, M1, M2, L1 to L5 and L7 here, each with its test; H2 and L6 left for the merge. `main` was not taken in, and the Review section's statuses were not changed. The slot database was a new container; I migrated and seeded it first and added the four missing `.env` keys empty.

**Fixes:**
- **H1, the opening is audited.**
  - The new people-only command `documents.intake.view` (`projects.write` over the project) refuses an identity or bank paper without `documents.sensitive.read`. Each opening of such a paper writes one audit row, as J3's `documents.document.view` does: who opened it, which paper, its suggested kind and its company; never the picture or a number.
  - `openWaitingDocument` runs the command first, then reads the copy under its row rule and signs the address. `readWaitingCopyId` is gone.
  - SECURITY §5's customer-documents item now states the queue's rule.
  - Test (domain): a sensitive opening writes exactly one row with those fields, an ordinary one none. A General Manager is refused with `document_sensitive_forbidden`. The Inventory Manager and an agent are refused at the guard, and another company's Project Manager finds nothing.
- **M1, J3's filing rule.** New migration `0298_j7_review_fixes_rls.sql` redefines `app.document_intake_file_by_person()`. It now requires `documents.write` for the company, or at `own` scope only as the customer's owner in `account_entities`, exactly as `documents_insert` does. J3's policy names no assignee, so the project's assignee gets no wider right.
  - Tests: domain, a Field Engineer assigned to the project but not the customer's owner is refused and the paper stays waiting; once they own the customer, they file it. db, the same engineer is refused by the definer itself.
- **M2, no paper left out of the queue.** In `take-in.ts`, every failure after the copy is kept ends with the classifier's "not sure", so the paper waits for a person: no model set up, nothing that can be shown, the spend cap reached, the provider's `integration_unavailable`, a copy the store cannot give back, or any other failure. Each is logged (`documents.classify_not_sure`) with its cause: `no_model`, `nothing_to_show`, `spend_cap`, `model_unavailable`, `copy_unreadable` or `failed`. The paper's review reason stays `not_sure`, so no new value was needed.
  - Tests (domain): a 503 from the model ends `not_sure` with `model_unavailable`; an unreadable copy ends `not_sure` with `copy_unreadable` and no model call; a PDF whose pages cannot be drawn ends `not_sure` with `nothing_to_show` and no model call.
- **L1, the definer and the guard check again.** `0298` drops the six-argument `app.document_intake_classified()` and makes it take the threshold the command decided on. It refuses a platform filing below the threshold, or with none (`42501`). The command now gives the machine the real `needsReview` (in the trial, or below the threshold), so `confidentOrPerson` sees it.
  - Test (domain): forced filings at 0.5 against 0.85, and with no threshold, are refused with code and sentence.
- **L2, the unrounded answer decides.** The answer is decided on as given and stored rounded to three decimals.
  - Test (domain): 0.8496 waits as `low_confidence` and is stored as 0.850.
- **L3, only the pages it reads are drawn.** `renderMaskedPages(bytes, limit)` stops after `limit` pages, and the take-in passes `pagesRead`.
  - Tests: web, a 3-page masked PDF drawn with a limit of 2 gives 2; domain, the take-in asks for 2.
- **L4, the model by reference.** `DEFAULT_CLAUDE_MODEL` moved to `ai/default-model.ts`, which `models.ts` re-exports, so `AGENT_DEFAULTS` can name it without an import cycle. `AGENT_DEFAULTS.documents.model` is that constant, the one the Triage agent runs on, and `classifyPictures` passes it. `callEstimatePaise` is removed, and its estimate kept in the comment.
  - Test: the eval sets assert the call's model is `AGENT_DEFAULTS.documents.model` and that this equals `DEFAULT_CLAUDE_MODEL`.
- **L5, the refusal is exact.** The stranger test now asserts SQLSTATE `42501` and the sentence "a file from a number not of the customer is never filed by the platform".
- **L7, the PRD trace.** WA-02's row in `docs/02-prd.md` names J7's four test files.

**Migrations:** a new one, `0298_j7_review_fixes_rls.sql`; `0295` to `0297` are unchanged since the done report. For H2 at the merge, `0296` still redefines `app.platform_only_permissions()` from TC2's list, and the merge must add FN3's `finance.reminders.process` and anything later.

**Tests changed:** domain `document-collection.test.ts` 28 → 35 (H1, M1, M2 ×3, L1, L2); db `document-collection.test.ts` 10, with the M1 case and the threshold argument; `document-sets.test.ts` (L4); `mask-pdf-pages.test.ts` (L3); the agent sweep has `documents.intake.view`.

**Checks** (every one through `heavy.sh`):

| Check | Result |
|---|---|
| `pnpm lint` (whole repository) and `pnpm typecheck` | clean |
| Unit tests | contracts 347; db 174; domain 3,294; web 1,358 passed, 1 skipped |
| `pnpm test:security` | db 2,418 passed; domain 1,863; web 557 passed, 2 skipped |
| `pnpm copy-lint` | clean |
| `pnpm format:check` | "All matched files use Prettier code style!" |
| `db:docs`, `machines:docs` | regenerated |
| `pnpm build` | passed |
| `js-budget` | "Every page is within its budget (89 pages)" |
| Journeys (`--ignore-snapshots`, after the suite, no pictures committed) | `document-collection.spec.ts` and `documents.spec.ts`: 37 passed, 3 skipped (J3's upload test without `OCR_LANG_PATH`) |

The first full run found two of my own test faults, each fixed and its suites re-run green:
- db: the engineer's reject check ran after the new assignment.
- domain: `refusal-coverage` wanted a wrong-company case for `documents.intake.view`, and now has one.

**Left for the lead at the merge:**
- H2: list `main`'s latest platform-only keys in `app.platform_only_permissions()` when moving `0296`.
- L6: measure `/inventory/serials/[id]` again after taking `main`.
- The Linux baselines, the three QStash URL groups, and `checks-ok` for `js-budget.json`.

## Review

### 30-11-2026, slice reviewer (Opus 5.5 at high; worktree `j7-whatsapp-documents`, Postgres 54331): reviewed `c3d8dc4a`
Verdict: **two high findings block the merge** (H1 in the slice, H2 at the merge with `main`). The rules the lane weighs most hold: the model reads only the masked copy, its answer is a closed kind and a number, the platform never files against another customer or from another number, and below 0.85 or in the trial the paper waits.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| H1 | high | `apps/web/src/actions/document-collection.ts:137-160` (`openWaitingDocument`); `docs/07-security.md` §5 (the customer documents item) | Opening a waiting paper's masked copy is a query that signs a store address. Nothing is audited, even for an identity or bank paper. J3's rule for the same files (SECURITY §5) is that "each opening of one is audited" and "the file opens only through a filed document, never through an unfiled one or as a plain file". `documents.document.view` audits a sensitive opening; this path skips that rule. SECURITY §5 was not updated and still describes J3's rule alone. | A Project Manager with `documents.sensitive.read` opens, from Documents to check, every masked Aadhaar card customers sent on WhatsApp. No audit row records any of the openings. A filed copy of the same paper would be audited each time. *Confirmed* (code read end to end; `openWaitingDocument` runs `executeQuery` and `presignGet` only). | Make the opening a people-only command (for example `documents.intake.view`, `projects.write` over the project) that audits with `documentKind` and `sensitive` when the intake is sensitive, as `viewDocument` does, and sign the address only after it. Add a test that a sensitive opening writes one audit row, and state the queue's opening rule in SECURITY §5. | fixed (re-checked at `bedaccf6`) |
| H2 | high (at the merge) | `packages/db/migrations/0296_j7_document_collection_rls.sql:26-44` | `app.platform_only_permissions()` is redefined "from TC2's list (0284)". `main` has since redefined it in `0296_fn3_collections_rls.sql` (FN3), adding `finance.reminders.process`. Once this migration is renumbered after `main`'s last, it drops that key. The contracts' `PLATFORM_ONLY_PERMISSIONS` merges as a text conflict, but the SQL function does not. | After the merge, `role_permissions_holder_guard` no longer treats `finance.reminders.process` as platform-only. A person's role can then be given the payment-reminder grant through the editor or the seed. *Confirmed* (`git show origin/main:packages/db/migrations/0296_fn3_collections_rls.sql`). | When moving the migration, list `main`'s latest keys (FN3's `finance.reminders.process` and anything merged later) plus `documents.classify`, and fix the comment to name the definition it starts from. | open: the lead's at the merge |
| M1 | medium | `packages/db/migrations/0297_j7_document_queue_rls.sql:25-27` (`app.document_intake_file_by_person`) | The definer accepts `documents.write` at any scope. J3's filing rule (`documents_insert`) limits `documents.write:own` to the customer's owner in `account_entities`. Since the definer writes `documents` and `identity_documents` around that policy, it widens J3's rule. | A Field Engineer is assigned to a project (`project_is_mine`) but does not own its customer. They hold `projects.write:own` and `documents.write:own`, so they can file that customer's papers from the queue. J3's `documents.document.file` would refuse them, and they cannot read the document once it is filed. *Confirmed* (code read; seed grants `field_engineer` both at `own`). | In the definer, require `documents.write:entity`, or `documents.write:own` with `account_entities.owner_id = app.user_id()` for the intake's customer, as `documents_insert` does. Add the assigned-engineer case to the refusal test. Alternatively, record the wider rule in DATABASE and SECURITY as a decision. | fixed (re-checked at `bedaccf6`) |
| M2 | medium | `packages/domain/src/documents/take-in.ts:95-105`, `:181`; `packages/domain/src/queries/documents/queue.ts:76`, `:252` | A paper reaches the queue only once it is classified (`classified_at` not null). Only a reached cap (`rate_limited`) and "no model" turn into "not sure". The provider's `integration_unavailable` is a vendor outage or an open breaker, and a store that cannot be read is another failure. Either one is thrown for redelivery. | The model vendor is down for longer than QStash's retries. The event goes to the dead-letter list, and the intake stays `masked` and unclassified. It is not on Documents to check or in the tab's count, so the paper the customer sent is seen by no one until an Executive replays the event. *Plausible* (path read; not run). | On the event's last delivery, or on `integration_unavailable` from the provider, classify with `answer: null` (`not_sure`) so the paper waits for a person. Or list intakes that have stayed `masked` and unclassified past a few minutes in the queue. | fixed (re-checked at `bedaccf6`) |
| L1 | low | `packages/domain/src/commands/documents/classify.ts:130` | The platform's filing passes `intakeRecordOf(facts, false)`, so the machine's `confidentOrPerson` guard can never stop it. The filing definer checks neither the confidence nor the trial's threshold. The threshold is held only in `decideFiling()`, although the Built record says "the machine's guards and the filing definer check again". | A later change to `decideFiling()` that files below 0.85 passes both the machine and the definer. *Confirmed* (code read). | Pass `needsReview` from the facts, `!(answer.confidence >= classifyThreshold) \|\| trial`, so the guard checks it again. Otherwise, correct the Built record. | fixed (re-checked at `bedaccf6`) |
| L2 | low | `packages/domain/src/commands/documents/classify.ts:96-100` | The answer is rounded to three decimals before the threshold is compared. | A recorded confidence of 0.8496 becomes 0.85 and is filed, although it is below the threshold. *Confirmed* (arithmetic). | Decide on the unrounded value and store the rounded one. | fixed (re-checked at `bedaccf6`) |
| L3 | low | `apps/web/src/workers/files/pdf-pages.ts:109-112` (used by `take-in.ts` `picturesOf`) | `renderMaskedPages()` draws every page of the masked PDF (up to 12), then the take-in keeps `pagesRead` (2). | A 12-page PDF spends ten extra page renders of the event route's 60 seconds before a 30-second model call, which raises the chance of the redelivery loop in M2. *Confirmed* (code read). | Stop the async iterator after `pagesRead` pages, for example with a `limit` argument. | fixed (re-checked at `bedaccf6`) |
| L4 | low | `packages/domain/src/ai/agent-defaults.ts:280-288`; `ai/documents/evaluate.ts` | The brief asks for "the Triage-tier named default in `AGENT_DEFAULTS`". The block names no model, and the call takes the provider's `DEFAULT_CLAUDE_MODEL`. The cap's arithmetic assumes Haiku 4.5's price, and `callEstimatePaise` is read nowhere. | If the provider's default moves to a larger model, the classifier moves with it, and the ₹500 cap's estimate of about 2,500 papers a day becomes wrong without any change in this block. *Confirmed* (code read). | Name the model in `AGENT_DEFAULTS.documents`, pass it in `classifyPictures`, and keep the eval's model assertion against it. | fixed (re-checked at `bedaccf6`) |
| L5 | low | `packages/domain/tests/commands/document-collection.test.ts:569-579` | The forced filing of a stranger's file through `app.document_intake_classified()` maps any error to `'refused'`. | A typo in the SQL, or a refusal for another reason (the trial, the kind), passes the test as if the sender rule held. *Confirmed* (code read). | Assert the error's code (`42501`) and the sender sentence. | fixed (re-checked at `bedaccf6`) |
| L6 | low (at the merge) | `apps/web/js-budget.json` (`/inventory/serials/[id]`) | J7 raises the page to 244 kB for its menu entry (measured 243.2 kB without FN3's entry). `main` holds 243 kB with FN3's entry (243.0 kB in CI). With both entries the page may exceed 244 kB. | After the merge, CI's `js-budget` fails on `/inventory/serials/[id]`. *Plausible*. | Measure again after taking `main` and set the budget from that number (a checks file, so `checks-ok`). | open: the lead's at the merge |
| L7 | low | `docs/02-prd.md` §8 (the WA-02 row) | The trace row names only J3's masking tests. J7 builds WA-02's three criteria, but its tests are not listed. | Someone tracing WA-02 does not find the filing, threshold and injection tests. | Add `packages/domain/tests/commands/document-collection.test.ts`, `packages/db/tests/security/document-collection.test.ts`, `packages/domain/src/ai/documents/document-sets.test.ts` and `apps/web/e2e/document-collection.spec.ts` to the row. | fixed (re-checked at `bedaccf6`) |

**Checked and sound:**
- **The model sees only the masked copy:**
  - W1's checks mask a `whatsapp_media` photo or PDF (`MASKED_PURPOSES`). `files.file.mark_ready` replaces the row's `key` and `sha256` with the checked copy's, and the worker deletes the original.
  - `document_intake_masked()` keeps a copy only from a clean, `ready` file with `sanitising = 'masked'`.
  - The take-in reads the copy's bytes, checks them against its `sha256`, and shows nothing unless `copy.sanitising === 'masked'`.
  - The domain test asserts that the model received exactly the copy's bytes, and the eval sets assert the fixed prompt and the Triage model.
  - Each call carries one intake's copy only.
- **Closed output:**
  - `parseDocumentClassification()` takes one strict object, a kind from the list or `other`, and a number from 0 to 1. `other`, extra fields, prose, two objects and out-of-range numbers are all "not sure".
  - `ClassifyDocumentInput` holds the same shape again, and the reply's text is never stored or acted on.
  - The prompt names the picture untrusted twice.
  - The injection set includes a paper carrying instructions, a paper of another kind and an unreadable picture.
- **Customer and sender:**
  - The intake's customer is the project's, set by the definer.
  - The machine's `sameCustomer` guard and both filing definers compare the copy's and the project's customer.
  - `sender_is_customer` is computed at receipt from the project's customer's numbers, and a stranger's file is refused by `decideFiling()`, the `customerSent` guard and the definer.
  - Another customer's chat with no ask of its own is not taken in.
- **Below the threshold, the trial and the daily ask:**
  - `decideFiling()` files at or above 0.85 only, and only outside the trial. The trial is on for a company with no row, in both the command and the definer.
  - One ask per step per day is held by the unique `(project_id, step_key, requested_on)` on the IST day, under the project's row lock, with `constraintReasons`. The replace that runs first rolls back with the refused insert.
  - Delivery happens once, under `for update` and the send-once guard.
- **Spend:** the classifier has its own spend name and group cap (₹500 a day), flagged for the owner in `AGENT_DEFAULTS`. A reached cap leaves the paper "not sure", and the spend alert lists the cap.
- **Platform-only grant:**
  - `documents.classify` is held only by `system:workers` (catalogue, `PLATFORM_ONLY_PERMISSIONS`, `SYSTEM_MATRIX`, `STAFF_MATRIX` empty, SECURITY §3.3).
  - Every J7 definer checks its grant in its body and sets `search_path = ''`.
  - Execute is revoked from `public` and `readonly_reporter` (checked in `pg_proc`), and `documents_request_route()` is revoked from the request roles too.
  - The five platform commands are in the agents' platform sweep, and the four people's commands are in the people-only sweep.
- **Row security:** the three tables force row security and fail closed on a null context. `app_reader` is on every select policy and on `document_intake_facts()` (listed in `grants.test.ts`). The two company tables are in `ENTITY_TABLES` with matrix rows and rules, the settings are in `CONFIG_TABLES`, and the column grants let a person only close an ask as replaced.
- **Reject:**
  - Reject marks the masked copy `deleted_at` in its definer, and `files_document_intake_read` then stops returning it. The worker deletes the bytes on `documents.intake.rejected`, as W2's retention does.
  - Reject races with File and with the take-in under `for update` and state checks.
  - A sensitive paper needs `documents.sensitive.read` to be rejected.
- **J3's read rules:**
  - The masked copy is a `customer_document` of the project's customer.
  - Once filed, it is read through `files_customer_document_read` with its document, and the general `files_read` returns nothing for the purpose.
  - While waiting, only project writers read it, and an identity paper only with `documents.sensitive.read`.
- **Commands and audit:**
  - Denied, wrong-company, agent and happy-path tests exist for each command.
  - `auditFields` are labelled, and the audit carries ids, kinds, codes and the reason given.
  - The events are in the catalogue with ids only.
  - The forms run through `useCommand` with idempotency keys.
- **Races:** two deliveries of one file take one intake (the unique source file). The step changes are atomic `where state = …` or `for update`. A lost mask step deletes its own copy.
- **Web:**
  - Reads go through `executeQuery()` with names, and writes through `executeCommand()`.
  - The queue page uses `screenAccess(navRequires('projects-documents'))`.
  - Browser code imports only types from `@shakti/contracts`.
  - J7's handlers load lazily, and nothing connects at import time (`pnpm build` passed here).
- **Copy:** every new string is in `en.json`, in plain words. The customer's list comes from the catalogue, never from a person.
- **Documents:** DATABASE §6.6 rows, SECURITY §3.3, and the Built record match the code (H1, L1 and L7 aside).

**Runs (each through `heavy.sh`):**
- `pnpm test:security` on 54331 (migrated and seeded by the suite): db 2,418 passed (77 files); domain 1,856 passed (130 files); web 557 passed, 2 skipped (48 files).
- `pnpm build`: passed.
- `e2e:snap -- --project=<p> --ignore-snapshots e2e/document-collection.spec.ts`, each on a new database from `fresh-db.sh`:
  - desktop-light: 3 passed (with 19 sign-ins);
  - desktop-dark: 3 passed;
  - phone: 3 passed.
- No screenshot was written or committed.

**Not checked:**
- Layout from pictures: no Linux baselines exist for `documents-to-check` and `project-documents`. They are the lead's to make, and the layout check falls to that step.
- `EXPLAIN` was not re-run; the builder's figures are read as reported.
- Unit suites, `pnpm lint`, `typecheck`, `copy-lint` and `js-budget` were not re-run.
- The queue opens the masked copy in a new tab rather than showing the image inline as point 5 says. The builder recorded this as an assumption (the store's addresses stay out of the page and its content policy), and it is for the lead to accept.

### 30-11-2026, slice reviewer (Opus 5.5 at high; worktree `j7-whatsapp-documents`, Postgres 54331): re-checked `f291b7d1..bedaccf6`
Verdict: **H1, M1, M2, L1 to L5 and L7 are fixed**; nothing in the fix round blocks the merge. H2 and L6 remain the lead's at the merge: `0296` still redefines `app.platform_only_permissions()` without FN3's `finance.reminders.process`. The fix round adds two low notes (N1, N2) and one observation, none blocking.

| # | Status | Evidence |
|---|---|---|
| H1 | fixed | `openWaitingDocument` now runs the people-only command `documents.intake.view` (`projects.write` over the project; `commands/documents/queue.ts`) before it reads the copy under `files_document_intake_read` and signs the address. An identity or bank paper is refused without `documents.sensitive.read` (`document_sensitive_forbidden`), and each opening of one writes one audit row. **Reproduced:** after the suite, `audit_logs` on 54331 holds exactly one `documents.intake.view` row, `outcome ok`, `actor_kind user`, the test Project Manager as actor, company 3, aggregate `document_intake` with the paper's id, `after_json {"documentKind": "identity_proof", "sensitive": true}`, `input_json {entityId, intakeId}`: no picture, store key or number. The ordinary paper's opening wrote no row. The test also refuses a General Manager, the Inventory Manager, an agent and another company's Project Manager. The command is in the people-only sweep and `refusal-coverage`; SECURITY §5 states the queue's rule. The journey's Open step goes through the command in all three projects. |
| M1 | fixed | `0298_j7_review_fixes_rls.sql` §1: the person's filing definer now requires `documents.write:entity`, or the customer's owner in `account_entities` for the intake's customer and company. This matches J3's `documents_insert`. A Field Engineer assigned to the project (`project_assignments`) who does not own the customer is refused, by the command in the domain test and by the definer itself in the db test, and the paper stays `masked`. Once the engineer owns the customer, the filing goes through. |
| M2 | fixed, with N2 | Once the copy is kept, `answerFor()` (`take-in.ts`) turns every failure into "not sure" with a logged cause, and the paper waits with `review_reason = not_sure`: no model, nothing to show (a PDF that cannot be drawn), a reached cap, `integration_unavailable`, a copy the store cannot give back, or any other error. A redelivery finds the intake classified and asks nothing. Tests: a 503 from the model (`model_unavailable`), an unreadable copy (`copy_unreadable`, no model call), and a PDF that cannot be drawn (`nothing_to_show`, no model call), each ending `masked` and `not_sure`. |
| L1 | fixed, with the observation below | `document_intake_classified()` takes a seventh argument, the threshold, and refuses a platform filing with no threshold or a confidence below it (`42501`). The six-argument form is dropped, so no caller files without the check. The command passes the real `needsReview` (in the trial or below the threshold) to the machine. Test: forced filings at 0.5 against 0.85, and with no threshold, are refused with code and sentence. |
| L2 | fixed | `decideFiling()` takes the answer as given; only the stored value is rounded. Test: 0.8496 waits as `low_confidence` and is stored as `0.850`, with no document. |
| L3 | fixed | `renderMaskedPages(bytes, limit)` stops the page iterator after `limit` pages; the `break` closes the generator, so its `finally` still frees PDFium. The take-in passes `pagesRead` (the test asserts `[2]`), and a 3-page masked PDF drawn with a limit of 2 gives 2. |
| L4 | fixed | `AGENT_DEFAULTS.documents.model` names the Triage tier's constant (`DEFAULT_CLAUDE_MODEL`, moved to `ai/default-model.ts` to avoid an import cycle), and `classifyPictures` passes it. The comment says a change of model changes the cap's sums. `callEstimatePaise` is gone. The eval sets assert the call's model against it. |
| L5 | fixed | The stranger test asserts SQLSTATE `42501` and the sender sentence. |
| L7 | fixed | WA-02's row in `docs/02-prd.md` §8 lists J7's four test files. |

**New in the fix round (low, follow-ups):**
- **N1, documents:**
  - DATABASE's `document_intakes` row (§6.6) still says a person files from the queue "with `projects.write` over the project". It names neither J3's `documents.write` customer rule (M1) nor `documents.intake.view`.
  - The phase4 §7.5 Built record says the masked copy opens "an identity paper only with `documents.sensitive.read`" without the audited command.
  - SECURITY §5 is right. Fix: one line in each to match it.
- **N2, before the copy exists:** M2 covers every path once the masked copy is kept. Earlier, a store that cannot give back the WhatsApp file's checked bytes, or cannot take the copy, still throws, and the event is delivered again until it reaches the dead-letter list. In that case the intake stays in `scanning`, off the queue. So does a `scan_not_clean` intake, which in practice happens only on a local runtime, since a hosted one never makes an unscanned file `ready`. No masked copy exists for a person to open, so "waits for a person" cannot apply as built. These are store outages that a dead-letter replay recovers. Fix (later): list intakes stuck in `pending` or `scanning` past a few minutes for the Executive, or record them in the take-in's log as an alert.
- **Observation (not a finding):** the definer's threshold is the one the command passes. It catches a command or `decideFiling()` that files below the threshold the command decided on, but not a caller holding `documents.classify` that passes a low threshold. Only `system:workers` holds that grant, and the threshold is a workshop default in TypeScript, not in the database, so this is as far as the definer can check without copying the value into SQL.

**Runs (each through `heavy.sh`):**
- `pnpm test:security` on 54331, created empty and migrated and seeded by the suite, `0298` included: db 2,418 passed (77 files); domain 1,863 passed (130 files); web 557 passed, 2 skipped (48 files).
- `pnpm build`: passed.
- `e2e:snap -- --project=<p> --ignore-snapshots e2e/document-collection.spec.ts`, each on a new database from `fresh-db.sh`: desktop-light, desktop-dark and phone, 3 passed each (22 with the sign-ins).
- No screenshot was written or committed.

**Not re-run:** unit suites, `pnpm lint`, `typecheck`, `copy-lint`, `format:check` and `js-budget` (the builder's fix report lists them clean). The Linux baselines remain the lead's.

## Integration

### Integration prep, 01-12-2026, cloud agent (worktree `j7-whatsapp-documents`, Postgres 54331; integrate.sh on 54340): blocked at the phone journeys
Took `main` `31e56c06` into the branch from `e20500d7` (saved in `../j7-whatsapp-documents-premerge.sha`) with a merge commit, following slice-integration §5: merge commit `919ab612`, pushed. The lead named `825793f6` (H3 #344); `main` had moved by one documents-only pull request (#346, `bb499c1d`), which this merge includes.
- **Install:** `pnpm install --offline --frozen-lockfile` worked; no `package.json` or lockfile changed.
- **Migrations:** `renumber-migrations.mjs origin/main e20500d7` moved `0295_j7_document_collection` to `0305`, `0296_j7_document_collection_rls` to `0306`, `0297_j7_document_queue_rls` to `0307` and `0298_j7_review_fixes_rls` to `0308`, with journal times after `main`'s 0304. `pnpm db:generate` printed "No schema changes, nothing to migrate". `pnpm db:docs` ran after the last edit of `05-database.md`, whose three J7 rows now say "Built (0305)". The comments of 0308 that named "0296" and "0297" now name 0306 and 0307.
- **How the conflicts were settled:**
  - Joined (`merge-union.py`, each hunk read): the event catalogue (H3's `inventory.count.post`, FN3's `finance.reminder.send` beside J7's `documents.request.deliver`), `permissions.ts` (H3's `inventory.count.record`; FN3's `finance.reminders.process` in the keys, `PLATFORM_ONLY_PERMISSIONS` and `PERMISSION_SCOPES`), `system-principal.ts`, the permission seed's descriptions and `STAFF_MATRIX`.
  - `en.json` and the copy-lint config: their helpers; no key changed by both sides.
  - By hand: `docs/07-security.md` (the platform-only list is `main`'s with `documents.classify` added; both matrix rows and both §3.3 rows kept) and `js-budget.json` (below).
  - The migration journal and snapshots and the data documents: `main`'s, then renumbered and regenerated.
- **Redefinitions checked against `main`'s latest:**
  - **`app.platform_only_permissions()` (review H2): fixed.** 0306 was TC2's 0284 list plus `documents.classify`, so it dropped FN3's `finance.reminders.process` (`0296_fn3_collections_rls`, `main`'s latest). 0306 now has FN3's list line for line plus `documents.classify`: `diff` against FN3's function shows the one added key, and the 27 keys equal `PLATFORM_ONLY_PERMISSIONS` in the contracts. Its comment names FN3's migration. No other migration on `main` after 0284 redefines it (FN4's and H3's do not).
  - `whatsapp_templates_purpose_check` (0305): `main`'s latest is still 0200 (`welcome`, `opt_out_confirmation`, `acceptance_code`, `quote_expired`); 0305 keeps all four and adds `documents_requested`.
  - The new definers (`app.documents_request_*`, `app.document_intake_*`, the two guards) and the policy `files_document_intake_read` are defined nowhere on `main`.
  - Foreign keys: J7's keys go to `entities`, `accounts`, `principals` and composite keys to `projects`, `whatsapp_threads`, `files`, `documents` and `document_requests`; no migration on `main` after the branch point redefines a customer merge or those tables' keys.
  - No J7 migration redefines `app.next_document_no()`, `app.file_purpose_grant()`, `roles_key_check`, a `notifications` or `activities` check.
- **Keys used twice:** none the merge made. Checked the e2e users (keys and emails), `ENTITY_TABLES` and `SHARED_TABLES`, the command registry, the machine registry, the menu's ids and links, the matrix fixture's offsets (the same repeats as `main`, none new), and the event catalogue (its four repeated entries, `crm.enquiry.take`, `crm.lead.create`, `crm.lead.ingest`, `imports.job.commit_batch`, are repeated on `main` too). The copy-lint button pattern has `openQueue`, `askButton` and `rejectSubmit` twice: the slice's own commit `e20500d7` already had them twice (J7 added names J3 and others had added); harmless in the pattern, and left as it is.
- **Typecheck right after the merge** (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total`.
- **Part 1** (`install lint format copylint generated typecheck`), on `919ab612`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0, `urls_not_on_54340=0`. No Prettier finding.
- **Part 2** (`unit`): `=== INTEGRATION PARTIAL (unit)`, `Tasks: 12 successful, 12 total`:
  - contracts 349 (27 files); db 190 (16 files); domain 3359 (135 files); web 1381 passed, 1 skipped (185 files);
  - ui 107; tokens 146; copy-lint 17; voice 49; voice-agent 23; tally-connector 68 passed, 1 skipped; field 52 (13 suites).
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`, `Tasks: 4 successful, 4 total`:
  - db 2469 passed (80 files); domain 1913 passed (134 files); web 569 passed, 2 skipped (49 files);
  - `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`): `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`:
  - audit rc=0 (4 moderate, already reviewed and ignored); build rc=0; gitleaks rc=0 (27 commits scanned, no leaks found); `.env` back in place after the build;
  - jsbudget: "Every page is within its budget (95 pages)". **`/inventory/serials/[id]` (review L6) measures 243.9 kB with both menu entries** (J7's Documents to check and FN3's Payments due by age), 0.1 kB under the 244 both sides had set, each by one 1 kB raise from 243. Following the file's one-raise-per-entry pattern it is now 245 kB, with the measure in its reason (`6ac34752`). **`js-budget.json` is a checks file (`checks-ok`).**
- **Journeys and Linux baselines.** Each project ran on a fresh database (`fresh-db.sh shakti-pg-j7-whatsapp-documents 54331`) with `heavy.sh pnpm --filter web e2e:snap -- --project=<project> --update-snapshots=changed`; a second fresh database then ran the same command without updating:

  | Project | Update | Verify |
  |---|---|---|
  | desktop-light | 289 passed, 1 skipped (11.1m) | 289 passed, 1 skipped (11.3m), nothing changed |
  | desktop-dark | 274 passed, 16 skipped (10.7m) | 274 passed, 16 skipped (10.1m), nothing changed |
  | phone | 274 passed, 16 skipped (9.3m) | **273 passed, 1 failed**, 16 skipped (9.4m) |

- **The pictures that changed** (each opened, and measured against its old one). The branch had no Linux pictures of J7's screens (built on a seat), so these are J7's own changes:
  - Desktop (light and dark, 14 each): the masked menu one entry (34 px) longer with Documents to check, on `design`, `admin-agents`, `imports-identity-left-out`, `imports-job`, `integration-health`, `stock-hubs`, `settings-pipelines`, `projects-engineer` and `schedule-board-day`; `project-page` and `project-page-engineer` also show the project's new Documents tab; `home-executive` and `home-general-manager` gain the Documents to check card (the Executive's page 20 px shorter as the cards reflow, the GM's 108 px taller); `document-requirements` gains the "Documents sent on WhatsApp" trial card (252 px taller).
  - Phone (3): `document-requirements` (the trial card, 408 px taller), `home-executive` and `home-general-manager` (the card, 110 px taller each). The phone has no side menu, and its project pictures did not change.
  - New: `document-collection.spec.ts/documents-to-check` (each project's two seeded papers, "62% sure" not sure and "91% sure" not asked for, for all three journey projects) and `project-documents`, on each project.
  - Committed: `b1f04f58` (desktop-light), `da17d786` (desktop-dark), `bccae922` (phone, without `project-documents`).
- **Blocked: the phone verify failed on `document-collection.spec.ts:66` ("asks the customer on WhatsApp for a step's papers, once a day"), at its picture `project-documents`, on both tries:**
  ```
  Error: expect(locator).toHaveScreenshot(expected) failed
  Locator: getByRole('region', { name: 'Documents asked for on WhatsApp' })
    Expected an image 368px by 492px, received 368px by 514px. 9676 pixels (ratio 0.06 of all image pixels) are different.
    Snapshot: project-documents.png
  1 failed / 16 skipped / 273 passed (9.4m)
  ```
  - The cause is in the slice's spec, not the merge: the file's two Project Manager tests (`:22`, which files the Electricity bill and rejects the other paper of the same journey project, and `:66`, which photographs that project's Documents tab) run in parallel on the two workers (`fullyParallel`), and the tab shows "2 documents … wait" and "Still needed: Electricity bill, …" before `:22`, "1 document … waits" and "Identity proof and Site photos" between its filing and its rejection, and no waiting line after it. All three states were seen: before in the four desktop runs (`:66` finished first in each), between in the phone update, and before then after in the phone verify (its first try and its retry).
  - The fix is the spec's, as slice-integration §10 says for a picture another journey edits: `test.describe.configure({ mode: 'serial' })` on the Project Manager's block, with `:66` first (or its picture taken of a project `:22` does not touch); then the three `project-documents` pictures remade (`--update-snapshots=all --grep "once a day"`, one project at a time, each on a fresh database) and verified. The desktop `project-documents` pictures committed here show the "before" state and pass only while `:66` keeps finishing first.
  - The phone `project-documents.png` is not committed.

### Integration prep resumed, 01-12-2026, cloud agent (worktree `j7-whatsapp-documents`, Postgres 54331): the lead's answer to the block
- **The spec** (`b82cbf48`): the Project Manager's block in `document-collection.spec.ts` runs one after the other (`test.describe.configure({ mode: 'serial' })`), the ask ("once a day") first, so its `project-documents` picture is taken before the other test files and rejects. Prettier unchanged; `heavy.sh pnpm --filter web typecheck` and `heavy.sh pnpm exec eslint apps/web/e2e --max-warnings 0` clean. The run logs show the order held in each project (the ask, then the filing and the rejection).
- **The build:** the VM had lost `.next`; `heavy.sh pnpm build`: `Tasks: 2 successful, 2 total`.
- **The three `project-documents` pictures,** each on a fresh database (`fresh-db.sh shakti-pg-j7-whatsapp-documents 54331`) with `heavy.sh pnpm --filter web e2e:snap -- --project=<project> --update-snapshots=all --grep "once a day"` (20 passed each, the setup's 19 and the ask): desktop-light and desktop-dark unchanged (the committed pictures already showed the state before the filing, 992 by 316); phone new (`c7edbd74`, 368 by 514). Each opened: "2 documents from this customer wait for a person", Survey "Still needed: Electricity bill, Identity proof and Site photos", "Asked on 01-04-2026 10:00", Commissioning "Not asked yet".
- **`/leads` document budget (WEB-1), a clash the merge made** (`bd384d44`): the first desktop-light verify failed `leads.spec.ts:66` on both tries, "/leads sends 47.0 kB of HTML (gzip), over its document budget of 47 kB" (it passed in the blocked prep's runs, so the page sits on the line). The shell's and leads' words, gzipped, measure 24,508 B where J7 and `main` parted (`1f35b227`), 24,807 on J7's side, 25,302 on `main`'s and 25,590 merged: each side alone fits, together they cross. Raised to 48 kB with the measure in its reason, the file's one-raise pattern. **`js-budget.json` is a checks file (`checks-ok`).**
- **Verify on `31e56c06`,** each on a fresh database, the whole set without updating, nothing changed in the tree:

  | Project | Verify |
  |---|---|
  | desktop-light | 288 passed, 1 flaky, 1 skipped (13.1m) |
  | desktop-dark | 274 passed, 16 skipped (12.2m) |
  | phone | 274 passed, 16 skipped (10.5m) |

  The flaky one is `imports.spec.ts:119` (not J7's): the accessibility check caught a toast's text mid-fade (contrast 2.04, `#80be97` on `#edfdf3`) on its first try and passed on its retry.
- **`main` moved during the verify runs** to `c17dedb5` (D2 #347, whose migrations are 0305 to 0316, the numbers J7's had taken, and whose own `/leads` raise to 48 kB is the same line as `bd384d44`), so the prep goes on with a second merge below.

#### Second merge: `main` `c17dedb5` (D2 #347)
Took `main` `c17dedb5` into the branch from `f52c5273` (saved in `../j7-whatsapp-documents-premerge.sha`) with a merge commit, following slice-integration §5: `408f7b3d`, pushed.
- **Install:** `pnpm install --offline --frozen-lockfile`, lockfile unchanged.
- **Migrations:** `renumber-migrations.mjs origin/main f52c5273` moved `0305_j7_document_collection` to `0317`, `0306_j7_document_collection_rls` to `0318`, `0307_j7_document_queue_rls` to `0319` and `0308_j7_review_fixes_rls` to `0320`, after D2's 0305 to 0316. `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` and `machines:docs` after the edits; `05-database.md`'s three J7 rows say "Built (0317)"; the comments of 0320 name 0318 and 0319.
- **How the conflicts were settled:** `en.json` (`merge-json.py`, no key changed by both sides), the copy-lint config (`merge-copylint.py`, D2's button names beside J7's), `grants.test.ts` (`merge-union.py`, then J7's `app.document_intake_facts(uuid)` moved after D2's two `app.dispatch_*` lines, as the query orders them), `07-security.md` by hand (`main`'s platform-only list with `documents.classify` added), `js-budget.json` (`main`'s `/leads` line, D2's own raise to 48 kB, measured 47.5 kB; J7's line of `bd384d44` dropped). The journal, snapshots, data documents and the 15 pictures both sides changed: `main`'s, then renumbered, regenerated and remade by the journeys.
- **Redefinitions checked against `main`'s latest:**
  - **`app.platform_only_permissions()`: fixed.** D2's `0310_d2_dispatch_watch` added `inventory.eway.watch`; J7's 0318 (FN3's list plus `documents.classify`) would have dropped it. 0318 now has D2's list line for line plus `documents.classify` (`diff` shows the one added key and its comment), and its 28 keys equal `PLATFORM_ONLY_PERMISSIONS`.
  - `whatsapp_templates_purpose_check` (0317): `main`'s latest is still 0200's four purposes (D2 adds none); 0317 keeps them and adds `documents_requested`.
  - D2 redefines `files_purpose_check` (0305, `challan_pdf`); J7 does not redefine it. D2 defines none of J7's definers, guards or the policy `files_document_intake_read`, and no customer merge.
  - Foreign keys: J7's go to `entities`, `accounts`, `principals` and composite keys to `projects`, `whatsapp_threads`, `files`, `documents` and `document_requests`; D2 changes no constraint of those tables but `files_purpose_check`.
- **Keys used twice:** none the merge made. The e2e users (the same nested repeats as `main`), `ENTITY_TABLES` and `SHARED_TABLES` (the same five as `main`), the command registry, the machine registry, the menu's ids and links, the event catalogue (108 entries, none twice), the platform-only and permission keys, the matrix fixture's offsets (J7's `0xd0` to `0xd4` once each), and the copy-lint button pattern (`openQueue`, `askButton` and `rejectSubmit` twice, as before this merge).
- **Typecheck right after the merge** (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total`.
- **Part 1** (`install lint format copylint generated typecheck`), on `408f7b3d`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0, `urls_not_on_54340=0`. No Prettier finding.
- **Part 2** (`unit`): `=== INTEGRATION PARTIAL (unit)`, `Tasks: 12 successful, 12 total` (0 cached):
  - contracts 349 (27 files); db 191 (16 files); domain 3390 (135 files); web 1384 passed, 1 skipped (186 files);
  - ui 107; tokens 146; copy-lint 17; voice 49; voice-agent 23; tally-connector 68 passed, 1 skipped; field 52 (13 suites).
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`, `Tasks: 4 successful, 4 total`:
  - db 2513 passed (81 files); domain 1945 passed (135 files); web 569 passed, 2 skipped (49 files);
  - `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`): the first run ended `=== INTEGRATION FAILED` at jsbudget, "/inventory/stock/[entityId]/[itemId] loads 251.2 kB of JavaScript (gzip), over its budget of 251 kB": J7's Documents to check menu entry beside D2's Dispatch entry, each side within it alone. Raised to 252 kB with the measure in its reason (`451b6f40`; **a checks file, `checks-ok`**). Again: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`: audit rc=0 (4 moderate, already reviewed and ignored); build rc=0; jsbudget "Every page is within its budget (98 pages)"; gitleaks rc=0 (33 commits scanned, no leaks found); `.env` back in place.
- **Journeys and Linux baselines after D2,** on the build of `451b6f40`: each project on a fresh database (`fresh-db.sh shakti-pg-j7-whatsapp-documents 54331`) with `heavy.sh pnpm --filter web e2e:snap -- --project=<project> --update-snapshots=changed`, then a second fresh database without updating; `main` was still `c17dedb5` before and after:

  | Project | Update | Verify |
  |---|---|---|
  | desktop-light | 292 passed, 1 flaky, 1 skipped (14.1m); 12 pictures | 293 passed, 1 skipped (13.7m), nothing changed |
  | desktop-dark | 278 passed, 16 skipped (12.4m); 12 pictures | 278 passed, 16 skipped (12.2m), nothing changed |
  | phone | 278 passed, 16 skipped (11.0m); 2 pictures | 278 passed, 16 skipped (11.8m), nothing changed |

  - The flaky one in the light update is `quotes.spec.ts:33` (not J7's): its Set price tier dialog did not open on the first try (`quotes.spec.ts:47`), and the retry passed. `leads.spec.ts:66` (`/leads` within 48 kB) passed in both light runs. The Project Manager's document journeys ran in order in every run (the ask, then the filing and the rejection), and the three `project-documents` pictures passed as committed.
  - **The pictures that changed** (each compared with `main`'s and the reach-outs opened): desktop, light and dark alike, the masked menu one entry (34 px) longer, J7's Documents to check beside D2's Dispatch, on `design`, `admin-agents`, `imports-identity-left-out`, `imports-job`, `integration-health`, `stock-hubs`, `settings-pipelines`, `schedule-board-day` and J7's own `documents-to-check` (beyond the menu only antialiasing, at most 2 colour steps); `project-page` also shows the project's Documents tab; `home-executive` (108 px taller as the cards reflow) and `home-general-manager` gain the Documents to check card. Phone: `home-executive` and `home-general-manager`, the card, 110 px taller each. Committed: `ef1c3394` (desktop-light), `5e7b4a2d` (desktop-dark), `b760b418` (phone).
- **For the lead:** the branch changes `js-budget.json`, a checks file (`/inventory/serials/[id]` 245 kB from the first merge, `/inventory/stock/[entityId]/[itemId]` 252 kB from this one; `/leads` is `main`'s 48 kB), so its pull request needs `checks-ok`.

### Integration ahead-prep after J4, 02-12-2026, prep lane (cloud VM, an agent of the lead session, worktree `/home/user/shakti-wt/j7-whatsapp-documents`, branch `prep/j7-whatsapp-documents`, Postgres 54331, app 3031; `integrate.sh` on 54340): prepped
- **Merged commits:**
  - `c4e2c070b`: `feat/j4-subsidy` at `ee4ac67c5` (#357's head, which holds `main` `ffba9af06`), from the premerge `5da6980aa` (saved in `../j7-whatsapp-documents-premerge.sha`). `origin/main` had not moved past what `ee4ac67c5` holds (`git merge-base --is-ancestor origin/main ee4ac67c5` true at the start), so this one merge took both.
  - `c12806fe1`: `main` `c23c630e4`, taken after the journeys: by then J4 had merged (#357, `dc34ceeb5`, same tree as `ee4ac67c5`) and #358 (`ef06b59b3`, the seven-part lint) had followed; its one file, `tools/lint/run.mjs`, conflicted with this prep's own split (below) and is `main`'s. No migration came with it.
- **Install:** `pnpm install --offline --frozen-lockfile` after each merge; lockfile unchanged.
- **Migrations:** `renumber-migrations.mjs ee4ac67c5 5da6980aa` moved `0317_j7_document_collection` to `0341`, `0318_j7_document_collection_rls` to `0342`, `0319_j7_document_queue_rls` to `0343` and `0320_j7_review_fixes_rls` to `0344`, after J4's 0340, with journal times after it; no stale `03xx_j7_*` file is left and the journal ends 0339, 0340 (J4), 0341 to 0344 (J7). `pnpm db:generate`: "No schema changes, nothing to migrate". `05-database.md`'s three J7 rows now say "Built (0341)" and 0344's comments name 0342 and 0343 (`4aabb8171`); `pnpm db:docs` and `machines:docs` ran after the last edit.
- **How the conflicts were settled:**
  - `en.json` (`merge-json.py`, no key changed by both sides); the copy-lint config (`merge-copylint.py` after renaming the conflict marker to `origin/main`; every button name of both sides kept).
  - Joined, ours then theirs, each hunk read: the event catalogue (J9's `projects.visit.remind` beside J7's `documents.request.deliver`; J7's three events beside J4's, J6's and TC3's, with the closing brace between), `permissions.ts` (the keys, `PLATFORM_ONLY_PERMISSIONS`, `PERMISSION_SCOPES`), `system-principal.ts`, the permission seed and `STAFF_MATRIX`, `schema/index.ts`, the machine registry, `agent-refusals.test.ts`, the audit screen's three maps, the matrix fixture's cleanup and rows, `users.ts` (J7's journey block, then J4's and J9's, the `/**` restored between).
  - By hand: the menu (J7's Documents to check, then J4's Subsidy approvals); `PROJECT_TABS` (`milestones`, `documents`, `subsidy`, `qc`, `costs`); the project page (J6's imports beside J7's, `PanelProps` with J4's `principal` and `writes` and J7's `canAsk`, now `(active or on hold) && writes`, the same rule as before); `client-namespaces.ts` (`/projects` reads `common`, `documents`, `files`, `projects`, `schedule`, `subsidy`); the event worker registry (J7's handlers and TC3's, with both loaders); the matrix's file rule (J7's intake copy, then a customer document, then FN5's expense receipt); `07-security.md` (`main`'s platform-only list with `documents.classify` added, both matrix rows and both §3.3 rows kept).
  - `js-budget.json`: J4's lines. J7's two raises (`/inventory/serials/[id]` 245, `/inventory/stock/[entityId]/[itemId]` 252) are dropped: J4's 246 and 253 already hold them, and the pages measure 233.7 kB and 252.9 kB. J7's own `/projects/documents` (222, measured 211.8 kB) stays.
  - The journal, snapshots, data documents and the 27 pictures both sides changed: J4's, then renumbered, regenerated and remade.
- **Redefinitions checked against the latest on `ee4ac67c5`:**
  - **`app.platform_only_permissions()`: fixed.** J7's 0342 was D2's list plus `documents.classify`, so it would have dropped AU1's `agents.autonomy.demote` (0321), TC3's `finance.recon.match` (0325) and J9's `projects.reminders.process` (0328, the latest). 0342 now has J9's 0328 list line for line plus `documents.classify` (`diff` shows the one added key), and its comment names J9's migration.
  - `whatsapp_templates_purpose_check` (0341): the latest before it is still 0200's four purposes (J9's visit template goes through the milestone map, not a purpose); 0341 keeps them and adds `documents_requested`.
  - J7 redefines no other function, check or key: not `app.file_purpose_grant()` or `files_purpose_check` (J6's 0337), not the notice checks (AU1's 0322), not J9's WhatsApp milestone functions (0331). Its definers, guards and the policy `files_document_intake_read` are defined nowhere else. Its foreign keys go to `entities`, `accounts`, `principals` and composite keys to `projects`, `whatsapp_threads`, `files`, `documents` and `document_requests`, none of which J4 changes.
- **Keys used twice:** none the merge made. `en.json` and `js-budget.json` (parsed for repeated keys); the menu's ids; the event catalogue, the worker registry, the permission seed and `STAFF_MATRIX` (none); the audit screen's maps and `agent-refusals.test.ts` (the same repeats as `ee4ac67c5`, none new); the e2e users' keys. The matrix fixture: J7's `0xd0` to `0xd4` (document asks and intakes, a `files` pair, a `whatsapp_messages` row) share offsets with TC3's `0xd0`/`0xd1` (a reconciliation link, a payment) and FN5's (a job cost, a reimbursement), as those two already share them on `main`; every repeat is in another table, and the security suite passes. J4's `0xd8` to `0xdb` do not meet them.
- **Typecheck right after the merge** (`heavy.sh pnpm typecheck`): `Tasks: 12 successful, 12 total`.
- **Part 1** (`install lint format copylint generated typecheck`): on `c4e2c070b` and `4aabb8171` lint ran out of its 6 GB heap in two of three runs ("JavaScript heap out of memory", the packages part, which peaked at 7.3 GB unbounded on the merged tree; each side alone fit). This prep split the packages part in three (`f577b5b5c`: the domain's source 4.4 GB, the rest of the domain 2.5 GB, the other packages 3.5 GB) and part 1 passed on it. `main`'s #358 then made its own seven-part split, which the third merge took in place of this one; on `c12806fe1`, with `main`'s runner: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0, no heap error, `urls_not_on_54340=0`. No Prettier finding. `main`'s runner keeps the whole domain package as one part, measured here at 6.1 GB resident unbounded, so that part sits near its 6 GB heap.
- **Part 2** (`unit`): the first run failed `project-qc.test.ts` ("shows the Costs tab only with the cost grant"), J6's expectation of the tabs without J7's Documents; it now expects `milestones`, `documents`, `subsidy`, `qc`, `costs` (`f5e961bf6`). Again: `=== INTEGRATION PARTIAL (unit)`, `Tasks: 12 successful, 12 total` (0 cached):
  - contracts 349 (27 files); db 198 (16 files); domain 3560 (141 files); web 1415 passed, 1 skipped (194 files);
  - ui 107; tokens 146; copy-lint 17; voice 49; voice-agent 23; tally-connector 68 passed, 1 skipped; field 68 (15 suites).
- **Part 3** (`security dbverify`): `=== INTEGRATION PARTIAL (security dbverify)`, `Tasks: 4 successful, 4 total`:
  - db 2786 passed (88 files); domain 2110 passed (142 files); web 595 passed, 2 skipped (52 files);
  - `db:verify`: "every migration is applied as it is on disk".
- **Part 4** (`audit build jsbudget gitleaks`): `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`: audit rc=0 (5 moderate, already reviewed and ignored); build rc=0 (`Tasks: 2 successful, 2 total`); jsbudget "Every page is within its budget (105 pages)"; gitleaks rc=0 (39 commits scanned, no leaks found); `.env` back in place.
- Parts 2 to 4 and the journeys ran on `f5e961bf6` to `d19ac166b`; the third merge changed only `tools/lint/run.mjs` (and put back `main`'s `README.md` line), which none of them reads.
- **Journeys and Linux baselines,** each project on a fresh database (`fresh-db.sh shakti-pg-j7-whatsapp-documents 54331`) with `heavy.sh pnpm --filter web e2e:snap -- --project=<project> --update-snapshots=changed`, then a second fresh database without updating:

  | Project | Update | Verify |
  |---|---|---|
  | desktop-light | 313 passed, 1 failed, 1 skipped (10.5m); 18 pictures | 314 passed, 1 skipped (10.4m), nothing changed |
  | desktop-dark | 298 passed, 17 skipped (9.9m); 18 pictures | 298 passed, 17 skipped (10.1m), nothing changed |
  | phone | 298 passed, 17 skipped (9.0m); 7 pictures | 297 passed, 1 flaky, 17 skipped (9.3m), nothing changed |

  - The failure in the light update is `leads.spec.ts:66` on both tries: "/leads sends 50.1 kB of HTML (gzip), over its document budget of 50 kB", J7's sentences and its Documents to check entry beside J4's Subsidy approvals, each side within it alone. Raised to 51 kB with the measure in its reason (`843fd2e20`, the file's one-raise pattern); it passed in the light verify. **`js-budget.json` is a checks file (`checks-ok`).**
  - The flaky one in the phone verify is `calling.spec.ts:93` (not J7's): the toast "Call saved. The lead moved to Qualified." did not show in 15 s on the first try; the retry passed.
  - The Project Manager's document journeys ran in order in every run, and `project-documents` and `documents-to-check` passed in every verify.
- **The pictures that changed** (each measured against J4's and the changed parts opened side by side):
  - Desktop, light and dark alike (18 each): the masked menu one entry (34 px) longer, J7's Documents to check beside J4's Subsidy approvals, on `design`, `admin-agents`, `imports-identity-left-out`, `imports-job`, `integration-health`, `stock-hubs`, `settings-pipelines`, `projects-engineer`, `schedule-board-day` and J7's own `documents-to-check` (beyond the menu only antialiasing, in dark); the project's tab bar gains Documents after Steps on `project-page`, `project-page-engineer`, J6's `qc-engineer`, `qc-waiting` and `costs-tab`, and J4's `subsidy-tab` (Steps, Documents, Subsidy, Quality checks); `home-executive` and `home-general-manager` gain the Documents to check card before Subsidy approvals, the cards after it moving one place on (same height).
  - Phone (7): the tab bar gains Documents on `project-page`, `project-page-engineer`, `qc-engineer` and `qc-waiting`; on `costs-tab` (Steps, Documents, Quality checks, Costs) and `subsidy-tab` (Steps, Documents, Subsidy, Quality checks) the four tabs no longer fit in one line at 400 px and "Quality checks" wraps onto two lines, so each picture is 21 px taller; `home-executive` and `home-general-manager` gain the card (110 px taller each).
  - Committed: `109d92489` (desktop-light), `867641adf` (desktop-dark), `d19ac166b` (phone).
- **For the lead:**
  - The branch changes `js-budget.json`, a checks file: J7's `/projects/documents` entry, and `/leads`'s document budget 51 kB (`843fd2e20`); its pull request needs `checks-ok`. It no longer changes `tools/lint/run.mjs` or `README.md` (`main`'s).
  - On a phone, a project's tab bar with four or five tabs wraps "Quality checks" onto two lines (J4's Surya Ghar project with Documents, Subsidy and Quality checks; J6's Costs). The baselines record it as it is; the tab bar's own layout (`flex gap-1`, no scroll or no-wrap) is J1's, left as it is here.
  - The domain lint part under `main`'s seven-part runner passed on this tree, but measured 6.1 GB resident unbounded, near its 6 GB heap.
- **Tree:** the main merge `c12806fe1`, on which part 1 last ran, has the tree `74a0773636dcf6519bd2258943506c972674c8e4`; the tree after this entry is in the commit "report: j7-whatsapp-documents ahead-prepped" (`git rev-parse prep/j7-whatsapp-documents^{tree}`).
