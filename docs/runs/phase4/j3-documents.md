# J3 Customer documents and requirements (Phase 4, wave 1)

| | |
|---|---|
| Branch | `feat/j3-documents` on GitHub, from `main` after the approved design (#295) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): identity documents, masking, sensitive files, row security |
| Usage | briefed 27-11-2026; built from 27-11-2026 on Opus 5.5 at high (a seat's own account; worktree j3-documents, Postgres 54332, app 3032); finished 28-11-2026 on Opus 5.5 at high (lane 92, the lead's VM) |
| State | prepped (after R3) |
| Next step | the lead's integration: `main` (`4534c16e`) taken in, migrations 0292 to 0294, every integrate part and all three projects' baselines passing (Integration prep after R3, 30-11-2026) |

## Brief
Build [phase4 §6.3](../../03-roadmap-appendix/phase4.md#63-j3-customer-documents-and-requirements) as written. SECURITY §5 and §11 items 7 and 8 are the heart of this slice. Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands). Points the design leaves to you, settled here:

1. **Tables:**
   - `document_requirements`: company, flow, step key, requirement key, mandatory, accepted kinds, position, active. Seeded per company with the defaults of phase4 §10 by `pnpm db:seed`, code-owned columns only, as the seed's rules say.
   - `documents`: `entity_id`, `account_id`, `project_id` (null until J1 merges, then a foreign key added in the merge), `requirement_key`, `kind`, `file_id`, `sensitive`, `filed_by_kind` (`person` or `classifier`), `confidence`, `filed_at`, `unfiled_at` and `unfiled_reason`.
   - `identity_documents`: `entity_id`, `account_id`, `kind`, `last4`, `masked_file_id`. There is no column that could hold a full number.
   - A foreign key to `projects` waits for J1. Add it in your migration if J1 has merged when you take `main`, else leave it for the lead's integration and say so.
2. **Row security:**
   - `documents.read` and `.write` per scope. `own` means the customer's owner or the project's assignee: reuse J1's `app.project_is_mine` once it is on `main`, else the account's `owner_id`.
   - A row with `sensitive` true is read only with `documents.sensitive.read`.
   - No agent principal reads a sensitive row (`AGENT_FORBIDDEN_PERMISSIONS` holds `documents.sensitive.read`).
3. **File purposes:**
   - `customer_document` gets its readers and writers.
   - It joins `MASKED_PURPOSES` in `apps/web/src/workers/files/handle-file-uploaded.ts`, so the OCR masking of `vault-masker.ts` and `mask-document.ts` runs before the file is stored for use and before any model call.
   - An identity document's number is replaced by its mask, its last four digits go to `identity_documents`, and the original is never kept. Confirm against W1 and W2's media path which unmasked bytes exist and for how long, and say so.
4. **Commands:** `documents.file` (refuses `file_customer_mismatch` when the file's uploader context names another customer, and an unclean or unmasked file), `documents.unfile` (with a reason), and `documents.requirement.set` (Executive).
5. **Completeness:** `app.project_missing_documents(project_id, step_key)` is a definer answering the mandatory requirement keys not filed. J1's guard reads it.
6. **Screens:** the Documents tab (on the project page once J1 merges, else on Account 360; add the tab with one line), with requirements and their state, Upload, View masked, and Unfile. Plus Account 360's Documents section, and Settings › Document requirements (Executive). Journey: the Project Manager uploads a bill and an identity document, sees the masked copy and the last four digits only, and a Field Engineer sees no sensitive document. With axe and snapshots.

**Early check (Tier A):** once the tables, row security, the purpose changes, the masking path and their tests are committed, write a short report and push `report: j3-documents early check`, then stop. The tests to commit first:
- SECURITY §11 items 7 and 8: generated document images and PDFs carrying 12-digit numbers, with the digits nowhere after the upload (storage key, row, audit value, log line, Sentry event or model payload);
- filing against another customer refused;
- the sensitive flag per role.

Files owned: the three tables and their migrations; `packages/domain/src/commands/documents/` (new) and queries; the `customer_document` purpose's rules; the change to `MASKED_PURPOSES`; the Documents tab and Settings › Document requirements.

Do not touch: W1's WhatsApp media path (J7 later); the vault's knowledge files (K1); `projects` (J1).

Review checklist: no identity digits anywhere after masking; sensitive rows by grant only; filing only against the sending customer; the seed writes only code-owned columns.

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
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: j3-documents <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: j3-documents blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0239 on 27-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (Phase 4 wave 1, from 27-11-2026):**
- `j1-projects`: projects, the standard flow, templates and the project page frame;
- `j2-loans`: customer loans;
- `j3-documents`: customer documents, requirements and masking;
- `f1-field-foundation`: `apps/field`, mobile sign-in, `/me` and feature flags.

Phase 3's wave 2 runs at the same time: X4, H2, U2, H3, Q1 and R3.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 27-11-2026, seat (worktree `j3-documents`, Postgres 54332, app 3032): early check
Opus 5.5 at high. Skills loaded: `add-table`, `add-command`. Stopped at the early check as the lane says; no screen, server action or journey yet.

**Built (files):**
- Contracts: `packages/contracts/src/documents/index.ts` (kinds, sensitive kinds, requirement keys, flows and steps, identity kinds, the four inputs, `DocumentDto`, `DocumentRequirementDto`, `DocumentViewDto`, `WORKSHOP_DOCUMENT_REQUIREMENTS`); `UPLOAD_FIELDS.accountId` (`api/files.ts`, required for `customer_document` and refused for any other purpose); `MarkFileReadyInput.lastFour` (`commands/files/uploads.ts`).
- Schema and migrations: `packages/db/src/schema/documents.ts` (`document_requirements`, `documents`, `identity_documents`), `files.account_id` with `files_account_check` (added `NOT VALID`; no older row can break it) in `0240_j3_documents.sql`; `0241_j3_documents_rls.sql` (row security, grants, the guard trigger, `app.file_purpose_grant()` with the new writer, `files_customer_document_read`, the restrictive `files_customer_document_insert`, the definers `app.file_is_filed(uuid)` and `app.documents_missing(entity, account, project, flow, step)`).
- Seed: `packages/db/seeds/document-requirements.ts` (13 rows per company, insert-if-missing on the four keys, nothing updated); `WORKSHOP_DEFAULTS.documents.requirements`.
- Domain: `commands/documents/documents.ts` (`documents.document.file`, `.unfile`, `.view`, `documents.requirement.set`), `queries/documents/documents.ts` (`listCustomerDocuments`, `readDocument`, `listDocumentRequirements`, `missingDocuments`), the purpose rule and limit (`files/purposes.ts`, `files/limits.ts`), `files.upload.begin` now `peopleOnly` and storing the customer and a masked name, `files.file.mark_ready` keeping `lastFour` on a customer document, `files.file.continue_check` for customer-document PDFs.
- Masking path (web): `customer_document` joins `MASKED_PURPOSES` (`workers/files/handle-file-uploaded.ts`); the masker's `aadhaarLastFour` and `bankAccountLastFour` ride on the photo's check and on each kept PDF page's record (`workers/files/mask-pdf-pages.ts`) to `mark_ready`; `openFile` refuses a customer document (it opens through `documents.document.view`, so an identity paper's opening is audited).
- Web registration: audit labels and code groups (`screens/audit.ts`, `components/activity/activity-details.tsx`), the browser's copies of the lists (`screens/document-values.ts`, checked by `contract-values.test.ts`), the `documents` catalogue namespace, error sentences, and `documents` sent to `/admin` (`i18n/client-namespaces.ts`).

**Tests added:** `packages/db/tests/security/documents.test.ts` (37: the sensitive flag per staff role, own scope as the customer's owner, every agent, no context, the identity table's columns and `last4` check, uploads per role and customer, filing and unfiling under row security, requirements and the completeness definer); `packages/domain/tests/commands/documents.test.ts` (15: happy paths, denied, outside the request, `file_customer_mismatch`, not ready, refused, unscanned where hosted, unmasked, sensitive without the grant, kind not accepted, filed twice, unfile once, audited opening of a sensitive document only); `apps/web/tests/customer-documents.test.ts` (5: SECURITY §11 item 8 with a generated photo and a generated image-only PDF through the real masking step, item 7, an unknown customer, no masking step). Changed: the matrix (3 tables, sensitive rows, an `all` rule), `files.test.ts`, `enum-sync`, `grants` (`NARROWER`, two reader definers), the agent sweep (4 people-only inputs, uploads), `purposes.test.ts`, `workshop-defaults.test.ts`, `contract-values.test.ts`.

**Item 8, how it is proved:** the photo and the PDF carry a made-up Aadhaar number with a valid check digit (`AADHAAR` of `tests/support/pdf-fixtures.ts`); after the upload, the checks and the filing, the test reads every row of the file, document and identity document, every audit row naming them, every outbox event, every captured log line (the memory logger and every `console` line), every Sentry call (mocked, with `SENTRY_DSN` set) and every store key, and none holds the number whole, spaced or its first eight digits; the one kept picture, read back by OCR (what J7's classifier will be sent), shows neither the first eight digits nor digits 5 to 12; the identity document keeps only `last4`. J3 makes no model call. With masking switched off by hand the two cases fail (`expected '234567890124' not to contain '23456789'`), so they are not vacuous.

**Unmasked bytes, against W1 and W2's media path:** a customer document's original bytes exist only in the store, under `<company>/customer_document/<file id>.<ext>`, from the upload until its checks end: the checked copy is stored under its own key and the original deleted with every version (each later delivery deletes it again if that failed); a refused file's bytes are deleted at once; a hosted runtime without the masking step refuses at once (`file_masking_unavailable`). An upload never completed is swept with its bytes after 24 hours (`sweep-uploads.ts`); one completed but waiting on GuardDuty's tag stays until the scan answers (Integration Health counts files waiting over ten minutes). A PDF's pages are kept only masked beside the upload until assembled, then deleted. In memory the masker zeroes the buffers it is handed. No original is logged, audited or sent anywhere. The WhatsApp path (W1, W2) is unchanged: its originals live the same way, and its orphans go after a day only with `WHATSAPP_MEDIA_ORPHAN_SWEEP=on`.

**Checks run** (every one through `heavy.sh`):
- typecheck of contracts, db, domain and web: clean; eslint `--max-warnings 0` of every folder touched: clean (the whole-repository `pnpm lint` is left for the final check of the slice);
- unit tests: contracts 340 passed; domain 2,806 passed; db 161 passed; web 1,241 passed, 1 skipped; `pnpm copy-lint`: "catalogues and templates are clean";
- `pnpm test:security` on the slot's database freshly recreated after the VM restart (so the migrations applied to an empty database), with the OCR model of CI (`@tesseract.js-data/eng@1.0.0`, its pinned SHA-256 checked) in `OCR_LANG_PATH`: db 1,834 passed (63 files), domain 1,534 passed (111 files), web 466 passed (40 files);
- `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` regenerated and committed; DATABASE §6 marks the three tables Built (the data-docs test asks it);
- `pnpm build`: passed; `pnpm --filter web js-budget`: "Every page is within its budget (65 pages)". The document values the browser needs live in `screens/document-values.ts`, not `contract-values.ts`: in `contract-values.ts` they put `/catalogue` 0.1 kB over its 245 kB budget.

**EXPLAIN (ANALYZE) under RLS** (2,000 customers of company 1 with 25 documents each, a third identity papers, 50,000 files; written, read as `app_user`, then deleted): a customer's documents as a Project Manager, `documents_account_idx`, 25 rows, 0.99 ms; their identity numbers, `identity_documents_document_number_unique` per document, 1.55 ms; `app.documents_missing()`, 1.34 ms; the same list as the Field Engineer who owns the customer, 16 rows with the 9 identity papers hidden, 0.56 ms.

**Decisions the brief did not settle (Assumptions):**
- Command names are `documents.document.file`, `.unfile` and `.view`: the registry requires `module.resource.action`, so `documents.file` was refused.
- A customer document's upload names its customer (`files.account_id`, set at `files.upload.begin`); that is the "uploader context" `file_customer_mismatch` compares, and only a customer document names one. A restrictive insert policy holds it to a customer of the company in the uploader's `documents.write` scope.
- `documents.requirement.set` needs `documents.write` at `all` scope (only the Executive holds it); no new permission.
- Requirement keys, kinds, flows and steps are closed lists with catalogue labels, so the Settings editor needs no typed labels. The 13 default requirements per company map §10's list onto BLUEPRINT §8.5's steps (survey: bill, identity proof, site photos, property papers, optional in the standard flow; commission or installation: commissioning report; feasibility: sanctioned load letter; agreement; net metering: net meter certificate), for PROJ-1 to confirm.
- `bank_proof` is a document kind (sensitive) and an identity kind, with no default requirement; `pan` is an identity kind nothing writes yet (DATABASE plans it; the masker covers no PAN on a picture).
- Filing a sensitive kind needs `documents.sensitive.read`, so a Field Engineer may upload a paper for a customer they own and file bills and photos, but not an identity or bank paper; once a file is filed its uploader reads it only through the document's rule.
- `identity_documents` carries `document_id`, so its last four digits are read with the document and stop being read when it is unfiled.
- Opening an identity or bank paper writes an audit row (`documents.document.view`); opening any other document writes none.
- `files.upload.begin` is people-only (with `voiceSession`, so a person's recorded Teach session still uploads its recording, as V2 does): the Concierge and the Orchestrator hold `documents.write`, and no agent may begin an upload.
- No masking hint by kind at upload: the masker runs with no expected number (as for WhatsApp), and refuses a photo that looks like an Aadhaar card whose number it cannot find.

**For the lead at integration:** J1 has not merged, so `documents.project_id` has no foreign key yet and `documents.document.file` takes no project; J1's merge adds the key to `projects (id, entity_id)` and `app.project_missing_documents(project_id, step_key)` as a wrapper over `app.documents_missing()`, and `own` gains the project's assignee (`app.project_is_mine`). A finding outside this slice: `files.file.continue_check` sends a paged PDF on only for vault files (and now customer documents), so a WhatsApp PDF of more than one page (W1) stops after its first page until Integration Health's "Check files again" sends it on a page at a time.

**Not done yet (after the early check):** the server actions, the Documents tab on Account 360, Account 360's Documents section, Settings › Document requirements, the journey with axe and snapshots, the SECURITY (§5 and §11 items 7 and 8) and phase4 "Built" documents, and the retention period for documents (none is given in DATABASE §7).

**Uncertain:** the masking cases of item 8 run only where the OCR model is set (`OCR_LANG_PATH`; CI's security job sets it, and without it they are skipped, as the vault's are). The VM's memory was short once while other agents ran (a process was killed by the kernel during a queued build); every result above comes from a later run that finished.

### 28-11-2026, lane 92 (the lead's VM; worktree `j3-documents`, Postgres 54332, app 3032): done
Opus 5.5 at high. Skills loaded: none this round (the screens follow the existing patterns; `add-table` and `add-command` were loaded for the early check). The branch held the earlier seat's actions, Documents section, Settings screen, journeys, SECURITY, DATABASE and Built records and the Settings budget; I kept them, finished and fixed what was left, and ran every check and the journeys. The VM restarted once while I worked; every result below comes from a run after the restart on a freshly migrated and seeded slot database, except the security suite (run before the restart on commit `c5aa4e6b`; nothing after it changes schema, policies, definers, commands or queries).

**Built (files) since the early check:**
- Actions `apps/web/src/actions/documents.ts`: `loadCustomerDocuments` (documents, active requirements and each step's missing keys, now in one transaction), `fileDocument` (passes `hosted: hostedRuntime()`, see the fixes), `unfileDocument`, `openDocument` (audited through `documents.document.view`, then a short-lived inline address), `listDocumentRequirements`, `setDocumentRequirement`.
- Screens: Account 360's Documents section `components/documents/customer-documents.tsx` (requirements of a flow's steps with Filed, Missing or Not needed, Upload, Open the masked copy, Unfile, the last four digits of an identity paper), its dialogs `documents-dialogs.tsx`, `use-open-document.ts`; Settings › Document requirements `app/(bos)/settings/document-requirements/page.tsx` with `requirements-screen.tsx` (Executive, `documents.write:all`, in `nav.ts`); the flow choice shared by both, `flow-choice.tsx` (the price master's pressed-button pattern from the UI kit). J1 has not merged, so the Documents section stands on Account 360; the project page's tab is one line once J1 is in.
- Journeys `apps/web/e2e/documents.spec.ts` with their seed `e2e/setup/documents.ts` and the two signed-in roles (Project Manager, Field Engineer) in `e2e/support/users.ts`; the journeys' PDF writer moved from `tests/support/pdf-fixtures.ts` to `e2e/support/pdf.ts` (pure, as `docx.ts`), re-exported for the tests, with `e2e/support/pdf.test.ts`.
- Documents: SECURITY §5 and §11 items 7 and 8, DATABASE's definers and purpose, phase4 §6.3 "Built (J3)" (the earlier seat's commit `66bcad00`, kept as written).

**Fixes found by running the journeys:**
- `apps/web/next.config.ts`: `tesseract.js` joins `serverExternalPackages`. Bundled, its worker script resolved to `/ROOT/node_modules/.pnpm/tesseract.js@7.0.0/.../worker-script/node/index.js`, so in any production build (`next start`, and Vercel) the masking step threw `MODULE_NOT_FOUND` as an uncaught exception and every masked upload (customer documents, and the vault's photos and PDFs) hung at "being handled". Not a check file, but outside the brief's file list: the lead may prefer it as its own pull request. For a hosted runtime the worker script and `tesseract.js-core`'s WebAssembly may also need `outputFileTracingIncludes` on the file-check route; I did not guess at that (no hosted OCR yet, DEPLOY §1).
- `fileDocument` now passes `hosted: hostedRuntime()`: without it the command took every runtime as hosted and refused an unscanned file (`file_not_clean`) locally and in CI, where no scanner runs.

**Tests added this round:** `e2e/support/pdf.test.ts` (2: the PDF's shape; the journey's made-up Aadhaar number has a valid check digit). Journeys: `documents.spec.ts`, 4 cases × 3 projects: the Project Manager sees the requirements, the bill and the identity paper with "Aadhaar number ending 4821" only, opens its masked copy (axe, snapshot `customer-documents`); the Project Manager uploads a bill (PNG) and an identity paper (a PDF carrying a made-up 12-digit Aadhaar number), each checked, masked and filed, sees only the last four digits, no run of the first eight digits anywhere on the page, and the masked PDF served; the Field Engineer who looks after the customer sees the bill and neither the identity paper nor its digits (axe); the Executive lists and saves a requirement (axe, snapshot `document-requirements`).

**Checks run** (each through `heavy.sh`):
- `pnpm typecheck`: 10 successful; `pnpm lint` (whole repository, the final check): clean;
- web unit tests: 168 files, 1,244 passed; `pnpm copy-lint`: "catalogues and templates are clean";
- `pnpm test:security` with the OCR model of CI (`@tesseract.js-data/eng@1.0.0`, SHA-256 checked) in `OCR_LANG_PATH`: db 1,834 passed (63 files), domain 1,534 passed (111 files), web 466 passed (40 files), the 5 masking cases of `customer-documents.test.ts` run, none skipped;
- `pnpm build`: passed; `pnpm --filter web js-budget`: "Every page is within its budget (66 pages)", `/settings/document-requirements` 208.5 of 219 kB, `/customers/[accountId]` 201.0 of 205 kB;
- journeys, on this VM with sign-in working, after `db:migrate`, `db:seed` and `e2e:seed`, with `OCR_LANG_PATH` set for the server: `playwright test documents.spec.ts`: 29 passed (the sign-ins and the 4 cases on desktop-light, desktop-dark and phone). Snapshots compared only in the Linux image: the host-made pictures were taken out of the branch (commit `test(e2e): take out…`); the lead makes the Linux baselines.

**EXPLAIN (ANALYZE):** as in the early check (the Documents section's reads are the same queries, now in one transaction).

**For the lead:**
- J1 has not merged on `main` (checked 28-11-2026 04:30 UTC). At integration: the foreign key `documents (project_id, entity_id)` to `projects (id, entity_id)`, `app.project_missing_documents(project_id, step_key)` as a wrapper over `app.documents_missing()`, `own` widened to the project's assignee with `app.project_is_mine`, `documents.document.file` taking a project, and the Documents tab on the project page (one line, the same `CustomerDocuments`).
- CI's journeys job has no OCR model, so the upload case skips there (`test.skip` on an empty `OCR_LANG_PATH`); adding the model to that job, as the unit and security jobs have it, is a `ci.yml` change for the owner's `checks-ok`.
- `apps/web/js-budget.json` gained the Settings page's budget (a checks file: `checks-ok`).
- Retention of customer documents is still not set: DATABASE §7 names no period (an owner's or client's decision).

**Decisions this round (Assumptions):** the section's upload goes through "Upload a document" with the requirement chosen in the dialog, so a retried journey still finds it; the masked copy of a PDF is checked by its fetch (200, `application/pdf`), since the headless browser saves a PDF rather than showing it.

### 28-11-2026, lane 103 (the lead's VM; worktree `j3-documents`, Postgres 54332, app 3032): fixes
Opus 5.5 at high. The one fix round: H1 (all four parts), M1, L1, L2, L3 and L4, as the lead's triage says. H2 is left for the merge, and `main` was not taken in. L5 and L6 are follow-ups. No skills were loaded; each fix follows the slice's existing code.

**H1, an identity paper filed under another kind:**
1. `documents.document.file` (`packages/domain/src/commands/documents/documents.ts`, `fileIsIdentityPaper`) refuses any kind other than `identity_proof` or `bank_proof` with the new reason `document_identity_kind` when either:
   - the file's `scan_result.lastFour` holds Aadhaar or bank account digits; or
   - any document, filed or unfiled, ever named the file as sensitive.

   The second test uses the new definer `app.file_is_sensitive(uuid)`, which checks `documents.read` or `documents.write` at any scope, or `files.process:entity`, and sets `search_path = ''`. It is granted to `app_user` and `app_reader` and revoked from `public` and `readonly_reporter`. Its catalogue sentence tells the person to ask someone who may file identity papers. The refusal comes after the file is read and before anything is written.
2. `files_customer_document_read` (edited in place in the slice's own `0241_j3_documents_rls.sql`, which is not on `main`) changes in two ways:
   - it reads a file only through a filed document (`d.unfiled_at is null`), or as its uploader while the file is not filed;
   - a file that `app.file_is_sensitive()` marks is read only with `documents.sensitive.read`, whatever path reaches it.

   `documents.document.view` refuses an unfiled document (`document_missing`), so opening one is neither audited nor signed. The Documents section shows Open only for a filed document.
3. Tests in `packages/domain/tests/commands/documents.test.ts`, 3 new and 4 changed. The upload helper now defaults to a scan with no digits, and the identity filings carry the Aadhaar scan.
   - An Aadhaar photo filed as `site_photo` is refused for the Field Engineer and for the Project Manager. A bank passbook filed as `site_photo` is refused, then accepted as `bank_proof` with its last four digits. The Aadhaar photo is then accepted as `identity_proof`.
   - A file filed as a site photo is read by the GM. Once unfiled, the GM no longer reads it, and opening the unfiled document is refused. Filed again as `identity_proof`, the GM reads neither the old row's file nor the new one. Unfiled again, it cannot be filed as a site photo, and the GM still reads nothing.
   - `grants.test.ts` lists the new definer.
4. SECURITY §5 now says what holds of the papers, not only of the two kinds. DATABASE gains the definer's row and the purpose's read rule.

**M1:** `pnpm db:docs` was run after migrating the fresh slot database, and `docs/data/data-dictionary.md` was committed. That covers `files.account_id`'s sentence and the new read policy. The data-docs test passes (db unit 163 passed). It must run again after H2's merge.

**L1:** `customerDocumentName` (`packages/domain/src/commands/files/begin-upload.ts`) now also cuts every run of nine digits or more to its last four. That goes slightly beyond the triage's 9 to 18: a longer run is masked too. New unit test `begin-upload.test.ts` (3 cases): Aadhaar-shaped, bank numbers of 9, 14 and 18 digits, and a short number left alone.

**L2:** each seed requirement's id now comes from its four keys: a SHA-256 of company, flow, step and requirement key, formatted as a valid v7 id (`requirementSeedId` in `packages/db/seeds/document-requirements.ts`). The conflict target stays on the unique key. A requirement inserted anywhere in the list gets an id of its own, and a company seeded earlier keeps its rows.

I chose this over `onConflictDoNothing()` with no target. With index-based ids, a target-less conflict would silently skip a new requirement whose index id another key already holds. No environment holds the old index ids: the slice is not merged, and the slot databases are fresh. New unit test `packages/db/src/document-requirement-seed.test.ts` (2).

**L3:** `documents.requirement.set` names `document_requirements_step_key_unique` in `constraintReasons`, mapped to `document_requirement_taken`. Its sentence tells the Executive that someone just added the requirement and to refresh. It has no test of its own: two Executives saving at the same moment is not reproducible in a test, and `constraintReasons` is already covered by the runner's tests.

**L4:** `app.documents_missing()` now answers in three cases:
- `documents.read:entity`;
- `documents.read:own` when the caller owns the customer in the company (`account_entities.owner_id`);
- `projects.read` or `projects.write` only when a project is named, for J1's guard. J1 narrows that to the project's assignee at its merge.

Test: the Field Engineer is answered for their own customer and refused for another customer of the company, and the GM is answered. DATABASE's definer row is changed to match.

**Checks run** (each through `heavy.sh`, on the slot database migrated and seeded fresh):
- `pnpm format:check`: "All matched files use Prettier code style";
- typecheck of domain, db and web, and eslint `--max-warnings 0` of every folder touched: clean; `pnpm copy-lint`: clean; the whole-repository `pnpm typecheck` (10 successful) and `pnpm lint`: clean;
- unit tests (`turbo run test --force`): contracts 340, db 163, domain 2,809, web 1,244 passed;
- `pnpm test:security`, with CI's pinned OCR model in `OCR_LANG_PATH`: db 1,834 passed (63 files), domain 1,537 passed (111 files), web 466 passed (40 files). The 5 masking cases ran.
- `pnpm build`: passed; `pnpm --filter web js-budget`: "Every page is within its budget (66 pages)";
- journeys `playwright test documents.spec.ts`, with sign-in and the OCR model: 29 passed. The screenshots taken on the host were deleted again, not committed.

**Decisions (Assumptions):**
- The refusal applies to anyone filing, so even a holder of `documents.sensitive.read` must file a numbered paper as an identity or bank paper.
- An electricity bill in which the masker took a long consumer number for a bank account number is refused as a bill and must be filed as `bank_proof`. That fails closed. PROJ-1 or the reviewer may want a narrower test.
- A Field Engineer who uploads an Aadhaar photo cannot file it at all, and nobody else can reach their unfiled upload. That is L5's open question, settled with the retention period.

**Left for the lead:** H2 at the merge (`app.file_purpose_grant()` as `main`'s 0242 plus the `customer_document` writer, `purposes.ts` taken from both sides, `pnpm db:docs` again); the J1 items of the earlier report; and the follow-ups L5 and L6.

## Review

### 28-11-2026, slice reviewer (Opus 5.5 at high; worktree `j3-documents`, Postgres 54331): reviewed `8f1ab2f4`
Verdict: **two high findings block the merge** (H1 in the slice, H2 at the merge with `main`); M1 makes CI fail and is one command.

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| H1 | high | `packages/domain/src/commands/documents/documents.ts:133` (`sensitive = isSensitiveKind(input.kind)`), `:161-179`; `packages/db/migrations/0241_j3_documents_rls.sql:78-85` (`files_customer_document_read`); `apps/web/src/components/documents/documents-dialogs.tsx:85-89`; `customer-documents.tsx:241-250` | Whether a paper is sensitive depends only on the kind the person picks. The masking step's own evidence (`scan_result.lastFour.aadhaar` / `.bankAccount`, kept on the file by `mark_ready`) is ignored unless the kind is `identity_proof` or `bank_proof`. The upload dialog never offers those kinds to someone without `documents.sensitive.read`, so they can only file such a paper under another kind. The file then stays readable through any document that names it, including an unfiled, non-sensitive one. | A Field Engineer photographs the customer's Aadhaar card at the survey. "Identity proof" is not in their list, so they choose "Site photos". The masker finds the number, masks it and keeps `0124`. The filing writes `sensitive = false` and no `identity_documents` row. The GM (`documents.read:entity`, no sensitive grant) and the tele-caller and store manager who own the customer then see the card under Open: name, photo, date of birth, address and last four digits. Nothing is audited. Unfiling does not help: the unfiled non-sensitive row still names the file, Open is still shown for unfiled rows, and the row still passes `files_customer_document_read`. If the same file is filed again as `identity_proof` (the `fileDocument` action takes any file id), the old row keeps it open to everyone. SECURITY §5's sentence "identity and bank papers are always `sensitive`" is therefore not true of the papers, only of the two kinds. | (1) In `fileDocument`, a file whose `scan_result.lastFour` holds any Aadhaar or bank account digits is filed only as `identity_proof` or `bank_proof`. Anything else is refused with a new reason, for example `document_identity_kind`, with a sentence telling the person to ask someone who may file identity papers. The alternative is to force `sensitive = true` and require the grant. Do the same when any earlier document of the file was sensitive. (2) In `files_customer_document_read`, read a file only through a filed document (`d.unfiled_at is null`), or treat the file as sensitive when any document naming it is (a small definer). (3) Tests: a masked Aadhaar photo filed as `site_photo` is refused for the Field Engineer and the Project Manager, and after unfile and refile the GM reads neither the old row's file nor the new one. (4) Change the SECURITY §5 sentence to match. | confirmed (code path read end to end: masker, then `mark_ready`, then `fileDocument`, then the policies, then the section's Open button) |
| H2 | high (at the merge) | `packages/db/migrations/0241_j3_documents_rls.sql:28-57` | The migration redefines `app.file_purpose_grant()` "from its latest definition (0235)". `main` has since redefined it in `0242_q1_labels_rls.sql` (Q1), adding `label_sheet` to both write (`files.process:entity`) and read (`inventory.stock.move`). When this migration is renumbered after `main`'s last, it drops `label_sheet`. Git shows no conflict here, because the two files differ. | Once merged, a stock handler cannot open a label sheet and the render worker cannot store one (the general `files_read`/`files_insert` see a null grant), and Q1's purpose test fails. | At the merge, write the function as `main`'s 0242 plus the `customer_document` writer, and take `purposes.ts` from both sides (slice-integration §10). | confirmed (`git show origin/main:packages/db/migrations/0242_q1_labels_rls.sql`) |
| M1 | medium (CI fails) | `docs/data/data-dictionary.md` | The data docs are stale. The committed `files` catalogue entry lacks the `account_id` sentence that `docs/05-database.md` gained in `66bcad00`, after `db:docs` last ran. | `pnpm --filter @shakti/db test` fails in `src/docs/data-docs.test.ts` ("run pnpm db:docs when not"), and so does CI's unit job. I reproduced it here: 1 failed, 160 passed. | `pnpm db:docs` and commit (also after H2's merge). | confirmed (run) |
| L1 | low | `packages/domain/src/commands/files/begin-upload.ts:16` (`customerDocumentName`) | An uploaded file's name keeps only the last four digits of Aadhaar- and phone-shaped numbers. A bank account number stays whole, although the upload dialog says "any identity or bank account number is hidden". | `SBI acct 12345678901234.pdf` is kept and shown as written (probed). | Mask any run of 9 to 18 digits in a customer document's name to its last four, or narrow the copy. | confirmed (probe) |
| L2 | low | `packages/db/seeds/index.ts:166-178`, `seeds/document-requirements.ts:11` | Each seed row's id comes from its index in `WORKSHOP_DOCUMENT_REQUIREMENTS`. `onConflictDoNothing` names only the unique key, so a clash on the primary key is not absorbed. | When PROJ-1's answer inserts a requirement mid-list, an already-seeded company's row at that index has another key. `pnpm db:seed` then stops with a primary key violation on every environment. | `onConflictDoNothing()` with no target, or an id derived from the four keys. | plausible (read; no current list change triggers it) |
| L3 | low | `documents.ts:328-366` (`setDocumentRequirement`) | `for('update')` on a row that does not exist locks nothing, and `document_requirements_step_key_unique` is not in `constraintReasons`. | Two Executives add the same requirement at once. The second gets a generic failure rather than a sentence. | `constraintReasons: { document_requirements_step_key_unique: '<a reason with a sentence>' }`. | confirmed (read) |
| L4 | low | `0241_j3_documents_rls.sql:229-236` (`app.documents_missing`) | The definer checks the company and a permission at any scope, but not that the caller may read the customer. | A tele-caller (`documents.read:own`) asks about any customer of the company and learns which mandatory papers, an identity proof included, that customer has filed. | When `documents.read` is held only at `own`, also require the customer's owner (or, once J1 is in, the project's assignee). Or accept this and write it in DATABASE's definer row. | confirmed (read) |
| L5 | low | `apps/web/src/workers/files/sweep-uploads.ts` (unchanged); `documents-dialogs.tsx:164-170` | A customer document that passed its checks but was never filed has no owner. This happens when the dialog closes while the check runs, or when the filing is refused (a kind not accepted, a sensitive kind). Only its uploader can read it, no screen lists it, the sweep takes only `pending` uploads, and no retention applies (DATABASE §7 has none yet). | Masked copies of identity papers stay in the store with no way to file or delete them. | List a person's unfiled uploads in the section (File it / discard), or sweep unfiled customer documents after a set time. Decide this with the retention period. | confirmed (read) |
| L6 | low | `apps/web/next.config.ts` | `tesseract.js` is now external. Its worker script and `tesseract.js-core`'s WebAssembly may not be traced into a Vercel function (the builder says so too). | When hosted OCR is turned on, the masking step may throw `MODULE_NOT_FOUND` outside the timed path. An upload then waits in its checks with the original bytes still under the upload key until it is delivered again. It fails closed today, because a hosted runtime has no masker and refuses at once. | Before hosted OCR goes on, check the traced files of the file-check route (`outputFileTracingIncludes`) and add a smoke test on a preview. | plausible |

**Checked and sound:**
- **Data isolation:**
  - The three tables are in `ENTITY_TABLES`, with fixture rows per company (a bill and an identity paper, each from its own file, an identity row, a requirement) and matrix rules (`all` for sensitive rows).
  - Row security is forced, every policy fails closed on a null context, and `app_reader` is named on every select policy.
  - `identity_documents` is scoped through its document and only while it is filed, with no update or delete grant.
  - A customer is reached through `account_entities`. The restrictive `files_customer_document_insert` holds an upload to a customer of the company within the uploader's scope.
  - `files.account_id` has no update grant, and `files_account_check` lets only this purpose name a customer.
  - The general `files_read` returns nothing for this purpose (a null grant).
  - `readonly_reporter` reads none of it: no policy, and `nobypassrls`.
- **Definers:** `app.file_is_filed()` and `app.documents_missing()` check a permission in their bodies, set `search_path = ''`, and revoke execute from `public` and `readonly_reporter`. Both are granted to `app_reader` and listed in DATABASE and in `grants.test.ts`.
- **Commands:**
  - Denied, wrong-company, agent and happy-path tests exist for the four commands.
  - All four are `peopleOnly`, and so is `files.upload.begin` (with `voiceSession`).
  - All five inputs are in the people-only sweep.
  - `auditFields` carry labels.
  - Opening a sensitive document is audited. The audit carries ids, kinds and counts only.
  - `file_customer_mismatch` is checked against `files.account_id` before anything is written, and the test shows no row is written.
  - A file that is unclean, not ready, unscanned on a hosted runtime or unmasked is refused.
  - The partial unique index settles a double filing (`constraintReasons`).
  - The runner's `maskInputIdentity` also covers an Aadhaar number typed into an unfile reason or a file name.
  - Cost permissions are untouched, and there is no money in this slice.
- **Identity digits:**
  - The store key is `<company>/customer_document/<id>`, with no name in it.
  - The name keeps only the last four digits of Aadhaar- and phone-shaped numbers (probed; see L1 for bank numbers).
  - `scan_result` keeps only four-digit strings, filtered twice (`fours()`, the contract regex, and the command's regex).
  - `last4` has a check constraint, and no column can hold more.
  - The original bytes are deleted after the checks. The paged PDF keeps only masked page pictures. With no masker, the upload is refused at once.
  - The worker's log lines carry ids and reasons only.
  - The item 8 test reads rows, audit, outbox, the memory logger, the console, mocked Sentry and the store keys. It OCRs the kept copy and was shown to fail when masking is off (builder's evidence).
- **Web layer:**
  - Reads go through `executeQuery()` with a name, and writes through `executeCommand()`.
  - Settings › Document requirements uses `screenAccess(navRequires(...))`.
  - Browser code imports only types from `@shakti/contracts`, with the value lists in `screens/document-values.ts`.
  - `openFile` refuses this purpose, so a sensitive opening always goes through the audited command.
  - Nothing reads a secret or connects at import time.
- **Copy:** in `en.json`, plain and final.

**Runs (each through `heavy.sh`, on 54331 after `db:migrate` and `db:seed`):**
- db security: 1,834 passed (63 files);
- domain security: 1,534 passed (111 files);
- web security: 464 passed, 2 skipped (40 files);
- contracts unit: 340 passed;
- db unit: 1 failed (M1), 160 passed.

**Not checked:**
- The two masking cases of SECURITY §11 item 8 (`customer-documents.test.ts`) were skipped here. This VM has no OCR model (`OCR_LANG_PATH` is empty), and fetching one is outside a reviewer's remit, so I rely on the builder's run with CI's pinned model.
- No journey was run, because this session cannot sign in. That covers all of `apps/web/e2e/documents.spec.ts`: the Project Manager's view and opening, the Project Manager's upload of a bill and an identity paper, the Field Engineer's view, and the Executive's requirements.
- The upload case skips in CI's journeys job, because it has no OCR model.
- No Linux screenshot baselines are on the branch (`customer-documents`, `document-requirements`; the host-made ones were removed), so I could not do the layout check. The lead makes and looks at them at integration.
- I did not rerun web unit tests, typecheck, lint, the build or the JavaScript budget; the builder's results stand.
- The EXPLAIN figures are the builder's (the same queries).

### 28-11-2026, the lead's triage
- **Fix in the one fix round:**
  - **H1**, all four parts: (1) refuse filing under any other kind with the new reason `document_identity_kind`, with a catalogue sentence, whenever the file's `scan_result.lastFour` holds Aadhaar or bank account digits, or any earlier document of the file was sensitive; (2) `files_customer_document_read` reads a file only through a filed document (`d.unfiled_at is null`), and a file any document of which is sensitive is treated as sensitive, through a small definer that checks the permission and sets `search_path = ''`; (3) the tests as written; (4) SECURITY §5's sentence.
  - **M1:** run `pnpm db:docs` and commit.
  - **L1:** mask any run of 9 to 18 digits in a customer document's name to its last four, and add a test.
  - **L2:** derive each seed row's id from its keys, so a list change cannot collide, or use `onConflictDoNothing()` with no target; say which.
  - **L3:** add `constraintReasons` for `document_requirements_step_key_unique`, with a sentence.
  - **L4:** when `documents.read` is held only at `own`, `app.documents_missing()` also requires that the caller owns the customer, with a test. J1 widens it to the project's assignee at its merge.
- **At the merge (the lead or the prep), not in the fix round:** **H2**. `app.file_purpose_grant()` is written as `main`'s latest (0242, `label_sheet`) plus the `customer_document` writer, and `purposes.ts` is taken from both sides. `pnpm db:docs` runs again after the merge.
- **Follow-ups, not fixed here:** **L5** (unfiled customer uploads: list them or sweep them, decided with the retention period in DATABASE §7) and **L6** (the traced files for `tesseract.js` and a preview smoke test before hosted OCR goes on). Both are recorded in STATUS.
- Run `pnpm format:check` before the `report: j3-documents fixes` commit.

## Integration

### 28-11-2026, Integration prep after J1 and H2 (the lead's cloud VM, worktree `/home/user/shakti-wt/j3-documents`, Postgres 54333; the slice builder on Opus 5.5 at high)
- **Main taken in:** `origin/main` at `2cd02a14` (#308 H2, with X4 #298, Q1 #299, J2 #300, TC1 #303, the fixes #302, #304 and #305, F1 #306 and J1 #307). Merge commit `8c57ca10` from `4194d1c4`, as [slice-integration §5](../../runbooks/slice-integration.md#5-take-main-into-the-slice) says: `git merge --no-commit origin/main`, `pnpm install --offline --frozen-lockfile`, `renumber-migrations.mjs origin/main 4194d1c4`, `pnpm db:generate` ("No schema changes, nothing to migrate"), `pnpm db:docs`. The worktree's `.env` took F1's four empty keys from `.env.example`.
- **Conflicts and how each was resolved:**
  - `en.json` by `merge-json.py`: one key both sides changed, `activity.fields.flow` (J3 "Flow", J1 "Steps followed"); `main`'s kept. `copy-lint.config.json` by `merge-copylint.py`.
  - Lists by `merge-union.py`, each hunk then read by hand: the registry, `domain/src/index.ts`, `contracts/src/index.ts`, `schema/index.ts`, `testing/index.ts`, the matrix fixture, `enum-sync`, `grants`, `files`, `role-entity-matrix`, `agent-refusals`, `reader-parity`, `limits.ts`, `workshop-defaults.ts` and its test, `audit.ts`, `activity-details.tsx`, `contract-values.test.ts`, `nav.ts`, the journeys' seed. Two lost a closing brace under the union, put back: J3's `nav.ts` entry and J3's `documents` type in `workshop-defaults.ts`.
  - By hand: `e2e/support/users.ts`. J1 and J3 each added the journey users `projectManager` and `fieldEngineer` (§10's duplicate-key lesson). One of each is kept, with `main`'s names (Deepak Bhardwaj, Ravi Meena), under one comment naming `projects.spec.ts` and `documents.spec.ts`. J3's names were in no baseline. The customer page takes `can` and `principal` from `screenAccess()`. DATABASE: J2's `customer_loans` and `lenders` rows beside J3's `identity_documents` row, and the `files` row as `main`'s (with `label_sheet`) plus J3's `account_id` sentence.
  - `audit.ts`'s `FIELD_KINDS` held `flow` twice, with two kinds (J3 `documentFlow`, J1 `projectFlow`; §10's T1 lesson). Both flows have the same two values (`standard`, `surya_ghar`), so J3's `flow` now reads with J1's labels. J3's `documentFlow` code group and its case in the activity sheet are gone.
  - Generated files: the journal and snapshots (restored to `main`'s by the script), `docs/data/*` and `docs/state-machines/readme.md` (`main`'s, then regenerated).
- **Typecheck at once** (through the lock): it failed twice before the long checks, both merge clashes with no marker, fixed in `51325ed2`:
  - `contracts`: H2's `DOCUMENT_KINDS`, `DocumentKindSchema` and `DocumentKind` (`quote`, `order`, for `app.line_availability()`) beside J3's customer `DOCUMENT_KINDS`. H2's three are renamed `LINE_AVAILABILITY_KINDS`, `LineAvailabilityKindSchema` and `LineAvailabilityKind`; only `inventory/reservations.ts` used them.
  - `users.ts`: the union dropped the `/**` of `PROJECT_JOURNEY`'s comment (§10's doc-comment lesson).

  Then 12 of 12 tasks successful.
- **Migrations' new numbers:** 0240 → **0263** `j3_documents` and 0241 → **0264** `j3_documents_rls`, plus the new **0265** `j3_documents_project_fk`. 0263's SQL is byte for byte the slice's. 0264 is edited after the renumbering (items 2 and 3 below). Journal times: 0262 `1795808162502`, 0263 `…163502`, 0264 `…164502`, 0265 `1795875790135`. The snapshot chain 0262 → 0263 → 0264 → 0265 links by `prevId`. DATABASE cites 0263, 0264 and 0265.
- **The three integration items J1's merge made due:**
  1. **The foreign key** `documents_project_entity_fk`: `documents (project_id, entity_id)` references `projects (id, entity_id)` (J1's `projects_id_entity_unique`), generated as 0265. A null `project_id` (a customer's own document) is not checked.
  2. **`app.project_missing_documents(project_id, step_key)` over J3's definer**, diffed against J1's stub (0254):
     - the same: the signature `(uuid, text) returns setof text`, `plpgsql stable security definer set search_path = ''`, the first check (a person with `projects.read:own`, else 42501), `revoke … from public, readonly_reporter` and `grant … to app_user, app_reader`;
     - new: it reads the project in the request's companies, read with `projects.read:entity` or as its owner or assignee (`app.project_is_mine()`), else 42501. It answers `app.documents_missing(entity, account, project, flow, step)` key by key in position order, where the stub answered nothing.

     Tests:
     - `packages/db/tests/security/projects.test.ts`: J1's "answer no missing document … until J3 lists them" is replaced by one case. A requirement of company 1's standard install step answers `agreement` for project A (manager and engineer) and project C. Once a paper is filed for project A, A answers nothing and C, of the same customer, still answers `agreement`. A step with no requirement answers nothing. The engineer is refused on project C, which they are not on, and a manager acting for company 2 is refused on project A.
     - `packages/domain/tests/commands/projects.test.ts`: a new case. `projects.milestone.complete` refuses the survey with `documents_missing` and `missing` equal to the seeded mandatory survey keys, then completes it once they are filed.

     The guard is now live, so whatever completes a standard step files its papers first:
     - J1's three domain tests that complete steps, through `fileRequiredDocuments()` as the migrator (removed with the file's rows);
     - J1's journey seed (`e2e/setup/projects.ts`), which files the survey's mandatory papers for the journeys' customer.
  3. **`app.file_purpose_grant()`** in 0264, diffed against `main`'s latest (Q1's 0242): one line more, `when 'customer_document' then 'documents.write:own'` under `write`. `label_sheet`'s writer and reader are as 0242 has them. **`files_purpose_check`**: J3 does not redefine it. `main`'s latest (Q1's 0241) already lists `customer_document` and `label_sheet`, and the schema's check matches it (`db:generate`: no changes).
- **Every other redefinition checked against `main`'s latest:** J3 creates `files_account_check` (new), its own definers `app.file_is_filed()`, `app.file_is_sensitive()`, `app.documents_missing()` and `app.documents_guard_update()`, and the policies `files_customer_document_read` and `_insert`. No migration on `main` defines any of these names. J3 does not redefine `app.platform_only_permissions()`, `app.role_may_hold()`, the notification or activity type checks, or any column grant on `files`. Its foreign keys go to `entities`, `accounts`, `principals`, `files (id, entity_id)` and its own tables, and now to `projects`.
- **Shared lists, a key used twice:** the journey users (above) and `audit.ts`'s `flow` (above), both fixed. Two more:
  - The matrix fixture's offsets: J3's customer-document files used `per(e, 0x90)` and `0x91`, and Q1's `label_sheet` file is `per(e, 0x90)` in the same `files` table. J1's projects test failed on `files_pkey`, so J3's files moved to `0xa0` and `0xa1`. H2, J1 and J2 also use `0x90` and `0x91`, but each in a table of its own.
  - None in the registry (243), the events catalogue (81), `nav.ts` ids and addresses (41), the code groups (93), the `testing/index.ts` lists, the permission catalogue or the copy-lint lists.
- **`integrate.sh` on a fresh Postgres on 54340, in four parts through the lock** (`urls_not_on_54340=0` each time; never the e2e step; logs in the scratchpad's `j3prep/int*.log`):
  - `install lint format copylint generated typecheck`: every step rc=0; `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
  - `unit`, first run: `=== INTEGRATION FAILED`. `render.test.ts` › "readme.md is up to date": `docs/state-machines/readme.md` was `main`'s, without J3's requirement defaults. Regenerated (`7933c702`).
  - `unit` again: rc=0; `=== INTEGRATION PARTIAL (unit)`. Tests: domain 2,905, web 1,286 passed and 1 skipped, contracts 344, db 166, tokens 146, ui 107, voice 49, voice-agent 23, copy-lint 17, tally-connector 68 passed and 1 skipped; field (jest) 7 suites, 31 tests.
  - `security dbverify`, with CI's OCR model in `OCR_LANG_PATH` (`eng.traineddata.gz`, SHA-256 `45b4cb34…fcff91` as `ci.yml` pins it): rc=0 both; `=== INTEGRATION PARTIAL (security dbverify)`. db 70 files, 2,090 passed; domain 120 files, 1,652 passed; web 44 files, 511 passed. The 5 masking cases of `customer-documents.test.ts` ran. `db:verify`: "every migration is applied as it is on disk".
  - `audit build jsbudget gitleaks`, first run: `=== INTEGRATION FAILED`, on the JavaScript budget alone: "/admin/integrations loads 242.0 kB of JavaScript (gzip), over its budget of 242 kB". Audit, build and gitleaks rc=0.
  - The same part after the fix: rc=0 each; `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. Audit: 3 moderate, all on the reviewed ignore list. Build: 2 of 2 tasks with `.env` aside (put back). JavaScript budget: every page within its budget (70 pages). Gitleaks: 30 commits scanned, no leaks found.
- **Fixed in the merge, beyond the lists:** the `DOCUMENT_KINDS` clash and the doc comment (`51325ed2`), and the three items with their tests and J1's tests and seed (`0c671140`, `caebaaab`). Also two regenerated documents, and `/admin/integrations`'s budget, 242 → 243 kB (`83555773`). Neither side alone is over: J3's Settings › Document requirements entry in the shell, beside J1's and J2's, takes the page to 242.0 kB. `js-budget.json` is a checks file, and J3 already changes it (the Settings page's budget), so the owner's `checks-ok` is needed either way. `/catalogue` stands at 246.0 of 246 kB and `/price-master` at 247.5 of 248, within their budgets.
- **Journeys and Linux baselines** (owner, 28-11-2026: "seats baselines: yes"), one project at a time. Each run was on a fresh slot database (`fresh-db.sh shakti-pg-j3-documents 54333`, then `db:migrate` and `db:seed`), with `e2e:snap -- --project=<project> --update-snapshots=changed` and then the same without updating. The server ran without the OCR model, as CI's journeys job does, so the upload journey skipped.

  | Project | Update | Verify |
  |---|---|---|
  | desktop-light | 250 passed, 1 skipped | 250 passed, 1 skipped, nothing changed |
  | desktop-dark | 237 passed, 14 skipped | 237 passed, 14 skipped, nothing changed |
  | phone | 237 passed, 14 skipped | 237 passed, 14 skipped, nothing changed |

  J1's projects journey passed in each, with the survey's papers filed by its seed.
- **Pictures, each looked at:**
  - New (three projects): `documents.spec.ts/customer-documents.png`, Account 360's Documents section, and `documents.spec.ts/document-requirements.png`, Settings › Document requirements. The section shows the requirements with Filed, Missing and Not needed, and the identity paper with "Aadhaar number ending 4821" only. The settings page shows the standard flow's five steps with their requirements, and "This step asks for no documents." on the others. Both are sound in light, dark and at phone width.
  - Changed (desktop-light and desktop-dark): `admin.spec.ts/design`, `agents.spec.ts/admin-agents`, `integrations.spec.ts/integration-health` and `pipelines.spec.ts/settings-pipelines`. In each, the Executive's menu mask is 34 px longer (y 1462 to 1496) for the new Settings › Document requirements entry. On desktop-light, `integration-health` also has a slightly different width of the mask beside "Check delivery speed" (a masked timing).
  - Changed (all three projects): `targets.spec.ts/home-executive`. The Executive's "Where to go" gains the Document requirements card, which pushes Design preview to a new row: desktop 2166 → 2274 px, phone 5130 → 5240 px.
  - Not remade: under `--update-snapshots=changed`, a desktop screen whose only change is under the 1 % allowance (another Executive menu screen) keeps its old picture without the new entry (§10).
- **Left for the lead (not in the three items):**
  - The project page's Documents tab (one line, `CustomerDocuments`).
  - `documents.document.file` taking a project.
  - `documents.read:own` widened to the project's assignee (`app.project_is_mine()`), in the documents policies and in `app.documents_missing()`'s own project path. Called directly with a project id, `app.documents_missing()` still answers any holder of `projects.read` or `.write` at `own`. Only `app.project_missing_documents()` now checks that the caller reads the project.
- **Questions for the lead:**
  - J1's milestones carry `requires` (document requirement keys, from the Executive's checklist), and `app.project_missing_documents()` ignores it. As phase4 §6.3 says, it reads only J3's `document_requirements` for the project's flow and step. If a step's `requires` should count too, that is a design decision.
  - Customer merges: `app.merge_customers()` (0185) moves orders but neither J1's projects nor J3's documents, which stay on the archived customer. This was there before the merge, and the merge did not cause it.

### 28-11-2026, Integration prep after FN1 (the same lane, the same worktree): blocked on two of `main`'s phone pictures
FN1 (#309, migrations 0263 to 0268) merged while the first pass ran. `main` was taken in again at `055332d8`, and every step above ran again. Where this section differs from the first pass, this section holds.
- **Merge commit `fe5a5dc6`** from `3b68108c`, as §5 says, with `renumber-migrations.mjs origin/main 3b68108c` (after `pnpm install`), `pnpm db:generate` ("No schema changes, nothing to migrate"), `pnpm db:docs` and `machines:docs`.
  - Conflicts: `en.json` by `merge-json.py` (no key changed on both sides); `copy-lint.config.json` by `merge-copylint.py`.
  - The lists by `merge-union.py`, each hunk read. `agent-refusals.test.ts` lost the `},` after J3's `documents.requirement.set` input, which was put back.
  - DATABASE: FN1's `proforma_pdf` purpose line beside J3's `customer_document`, and the `files` row as `main`'s with J3's `account_id` sentence.
  - `js-budget.json`: both sides raised `/admin/integrations` to 243 kB. FN1's reason was kept, and the page measures 242.5 kB with both entries.
  - `docs/data/*` and the three `home-executive` pictures were taken from `main`, then regenerated and remade.
  - Typecheck at once: 12 of 12.
- **Migrations' new numbers:** 0263 → **0269** `j3_documents`, 0264 → **0270** `j3_documents_rls`, 0265 → **0271** `j3_documents_project_fk`. 0269 and 0271 are byte for byte the slice's. Journal times: 0268 `1795821394220`, 0269 `…395220`, 0270 `…396220`, 0271 `1795875790135`. The chain 0268 → 0269 → 0270 → 0271 links by `prevId`. DATABASE cites 0269, 0270 and 0271.
- **Redefinitions against FN1:**
  - `app.file_purpose_grant()` in 0270 is now FN1's latest (0266, with `proforma_pdf`: writer `files.process:entity`, reader `finance.read`) plus the one `customer_document` writer line, and nothing else differs.
  - `files_purpose_check`: FN1's 0265 is the latest, with `customer_document`, `label_sheet` and `proforma_pdf`. J3 does not redefine it.
  - FN1 redefines `app.platform_only_permissions()`, `app.order_loan_gate()` and the notification type checks. J3 touches none of them.
  - Items 1 and 2 (the key to `projects`, `app.project_missing_documents()`) are unchanged in 0270 and 0271.
- **Shared lists:** no key twice in the registry (252), the events (87), `FIELD_KINDS` (373), the audit actions (262), the code groups, `nav.ts` (42), the journey users or the `testing/index.ts` lists. In the matrix fixture, FN1's `per(e, 0xa0)` and `0xa1` are a proforma and its line, and its file is `0xa4`, so J3's files at `0xa0` and `0xa1` clash with no file.
- **`integrate.sh` again, four parts on a fresh Postgres on 54340** (`urls_not_on_54340=0`; logs `j3prep/r2-int*.log`):
  - `install lint format copylint generated typecheck`: every step rc=0; `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
  - `unit`: rc=0; `=== INTEGRATION PARTIAL (unit)`. Domain 2,977, web 1,295 passed and 1 skipped, contracts 347, db 168, tokens 146, ui 107, voice 49, voice-agent 23, copy-lint 17, tally-connector 68 passed and 1 skipped; field 7 suites, 31 tests.
  - `security dbverify`, with CI's OCR model: rc=0 both; `=== INTEGRATION PARTIAL (security dbverify)`. db 71 files, 2,122 passed; domain 121 files, 1,680 passed; web 44 files, 511 passed. The 5 masking cases ran. `db:verify`: "every migration is applied as it is on disk".
  - `audit build jsbudget gitleaks`: rc=0 each; `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. Audit: 3 moderate, all ignored as reviewed. Build: 2 of 2 tasks. JavaScript budget: every page within its budget (71 pages). The closest pages are `/price-master` at 248.0 of 248 kB, `/catalogue` 246.5 of 247 and `/admin/integrations` 242.5 of 243. Gitleaks: 31 commits, no leaks.
- **Journeys and Linux baselines again**, each run on a fresh slot database, update then verify:

  | Project | Update | Verify |
  |---|---|---|
  | desktop-light | 254 passed, 1 skipped | 254 passed, 1 skipped, nothing changed |
  | desktop-dark | 240 passed, 15 skipped | 240 passed, 15 skipped, nothing changed |
  | phone | 240 passed, 15 skipped | **238 passed, 2 failed**, 15 skipped |

  Pictures changed this round, each looked at:
  - desktop-light and desktop-dark: `design`, `admin-agents`, `integration-health` and `settings-pipelines`. The Executive's menu mask is 34 px longer again (y 1496 to 1530), with Document requirements and FN1's Payment terms both in the menu. On desktop-light, `settings-pipelines` also differs by a few pixels beside a stage's "Move up" (rendering).
  - All three projects: `home-executive`. Its "Where to go" has the Document requirements card beside FN1's Payment terms: desktop 2274 → 2294 px, phone 5260 → 5370 px.
  - Unchanged: J3's own `customer-documents` and `document-requirements` from the first pass.
- **Blocked, for a reason outside the merge.** On phone, `catalogue.spec.ts`'s pictures `catalogue-items` and `catalogue-read-only` fail. The failure lines:

  ```
  ✘ [phone] › e2e/catalogue.spec.ts:17:3 › as an Executive, acting for every company › the items, and the add item dialog (and retry #1)
  ✘ [phone] › e2e/catalogue.spec.ts:84:3 › as a tele-caller, who reads prices only › reads the catalogue without the add actions (and retry #1)
  Error: expect(page).toHaveScreenshot(expected) failed
    330 pixels (ratio 0.01 of all image pixels) are different.
  ```

  The phone layout's item cards show each item's date unmasked. `main`'s baselines (H2's `75fc76a5`, made on 28-11 in India) read 28-11-2026, but the runs after 18:30 UTC read 29-11-2026 (the journeys' stock items carry the seed's date). The update run wrote the 29-11 pictures. I did not commit them, because they would fail again on any other day. The fix belongs to `main`: mask the date in `catalogue.spec.ts`'s two pictures, or seed those items with a fixed date. With it, the phone verify would pass, since nothing else failed.
- **Left for the lead, as in the first pass:** the project page's Documents tab, `documents.document.file` with a project, `own` widened to the project's assignee, and the two questions (the milestones' `requires`, customer merges).

**The lead, 28-11-2026 22:45 UTC: the answer to the blocked prep.** The block was `main`'s, not J3's: HR1 (#310, migrations 0269 to 0271, merged at `680b67c1`) renders the catalogue's Last changed as a `<time>` element and remade those pictures. The prep goes on: take `main` again (a merge commit), J3's migrations after 0271, the catalogue pictures and `js-budget.json` from `main` (re-raise a page only if it still fails, by 1 kB per share), the redefinitions checked again against `main`'s latest (HR1 redefines no shared function), every integrate.sh part, then the journeys on all three projects. Commit "report: j3-documents prepped after j1" as the lane says. The points left for the lead (the project page's Documents tab, `documents.document.file` with a project, `own` widened to the project's assignee, and the two questions) are taken at integration.

### 29-11-2026, Integration prep after HR1 (the same lane, worktree `/home/user/shakti-wt/j3-documents`, Postgres 54333; the slice builder on Opus 5.5 at high)
`main` was taken in at `680b67c1` (HR1 #310, migrations 0269 to 0271). It is still `main`'s head at this report: H3, J5 and J6 have not merged. This section holds where it differs from the two above.
- **Merge commit `dded1537`** from `0f53fc61`, as §5 says: `git merge --no-commit origin/main`, `pnpm install --offline --frozen-lockfile`, `renumber-migrations.mjs origin/main 0f53fc61`, `pnpm db:generate` ("No schema changes, nothing to migrate"), then `pnpm db:docs` and `machines:docs`.
  - `en.json` by `merge-json.py`: one key both sides changed, `activity.fields.active`; `main`'s kept. `copy-lint.config.json` by `merge-copylint.py`.
  - The lists by `merge-union.py`, each hunk read. Four needed a hand:
    - `audit.ts`'s value formatter: a closing brace between J3's `documentKinds` and HR1's `weekdays` branches.
    - `audit.ts`'s `FIELD_KINDS`: `active` was on both sides with the same kind, `yesNo`. It is kept once, under a comment naming both slices.
    - `role-entity-matrix.test.ts`: the hunk began inside a doc comment, so HR1's comment got its `/**` back (§10's lesson).
    - `agent-refusals.test.ts`: the `},` after J3's last input.
  - `users.ts`: HR1's `hrAdmin` beside the shared J1 and J3 users.
  - `main`'s `docs/data/*` and the eleven pictures HR1 changed were taken from `main`, then regenerated or remade below.
  - Typecheck at once: 12 of 12 tasks successful.
- **Migrations' new numbers:**
  - 0269 → **0272** `j3_documents`, 0270 → **0273** `j3_documents_rls`, 0271 → **0274** `j3_documents_project_fk`.
  - 0272 and 0273 are byte for byte their earlier SQL.
  - Journal times: 0271 `1795830857500`, 0272 `…858500`, 0273 `…859500`, 0274 `1795875790135`.
  - The chain 0271 → 0272 → 0273 → 0274 links by `prevId`.
  - DATABASE cites 0272, 0273 and 0274 in J3's rows. HR1's rows keep 0269.
- **Redefinitions against `main`'s latest:**
  - HR1 defines only its own functions: `app.hr_manages()`, `app.leave_requests_guard()` and `app.hr_own_manager_name()`.
  - `app.file_purpose_grant()`'s latest on `main` is still FN1's 0266. J3's 0273 is that function plus the one `customer_document` writer line.
  - `files_purpose_check`'s latest on `main` is still FN1's 0265, which lists `customer_document`; J3 does not redefine it.
  - `app.project_missing_documents()` is redefined only by J1's 0254 and J3's 0273. `app.file_is_filed()`, `app.file_is_sensitive()` and `app.documents_missing()` are J3's alone.
- **Keys used twice:** none, apart from the merged `active`.
  - Counts checked: the registry (263), events (88), `FIELD_KINDS` (396), audit actions (273), code groups (96), `nav.ts` ids and addresses (47), journey user keys (18), and the `testing/index.ts` lists.
  - The journey file's repeated names (Neha Saini and others) are the same as `main`'s.
  - The matrix fixture: HR1 uses offsets `0xb0` to `0xbb`, apart from J3's `0xa0` and `0xa1` files.
- **`integrate.sh`, four parts on a fresh Postgres on 54340** (`urls_not_on_54340=0`; logs `j3prep/r3-int*.log`):
  - `install lint format copylint generated typecheck`: every step rc=0; `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
  - `unit`: rc=0; `=== INTEGRATION PARTIAL (unit)`. Domain 3,012; web 1,296 passed and 1 skipped; contracts 347; db 169; tokens 146; ui 107; voice 49; voice-agent 23; copy-lint 17; tally-connector 68 passed and 1 skipped; field 31.
  - `security dbverify`, with CI's OCR model: rc=0 both; `=== INTEGRATION PARTIAL (security dbverify)`.
    - db: 72 files, 2,155 passed. Domain: 123 files, 1,714 passed. Web: 44 files, 511 passed.
    - The 5 masking cases ran. `db:verify`: "every migration is applied as it is on disk".
  - `audit build jsbudget gitleaks`, first run: `=== INTEGRATION FAILED`, on the JavaScript budget alone.
    - "/admin/integrations loads 243.2 kB of JavaScript (gzip), over its budget of 243 kB"; "/calling loads 208.0 kB …, over its budget of 208 kB".
    - Cause: J3's Document requirements entry beside HR1's five menu entries. Neither side alone is over.
    - Each page was raised by 1 kB with its reason: 243 → 244 and 208 → 209 (`1d6ea8bf`).
  - The same part again: rc=0 each; `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`.
    - Audit: 3 moderate, all reviewed and ignored. Build: 2 of 2 tasks.
    - JavaScript budget: every page within its budget (77 pages). Gitleaks: 34 commits, no leaks.
- **Journeys and Linux baselines**, each run on a fresh slot database (`fresh-db.sh shakti-pg-j3-documents 54333`, `db:migrate`, `db:seed`). Update first with `--update-snapshots=changed`, then verify without it:

  | Project | Update | Verify |
  |---|---|---|
  | desktop-light | 259 passed, 1 skipped | 259 passed, 1 skipped, nothing changed |
  | desktop-dark | 245 passed, 15 skipped | 245 passed, 15 skipped, nothing changed |
  | phone | 245 passed, 15 skipped | 245 passed, 15 skipped, nothing changed |

  - The catalogue's phone pictures pass with HR1's `<time>` element.
  - J1's projects journey passes with the survey's papers its seed files.
  - The skipped case is J3's upload journey, which needs the OCR model on the server; CI's journeys job has none either.
- **Pictures changed, each looked at** (commits `1928897d`, `610e72f1`, `b2718846`):
  - desktop-light and desktop-dark: `design`, `admin-agents`, `integration-health` and `settings-pipelines`.
    - The Executive's menu mask is 34 px longer (y 1666 to 1700), with Document requirements in the menu beside HR1's entries.
    - On desktop-dark, `settings-pipelines` also differs by rendering beside a stage's Move up and Move down, with nothing visible.
  - All three projects: `home-executive`. Its "Where to go" gains the Document requirements card, after HR1's Holidays and before WhatsApp templates. Desktop 2402 → 2510 px, phone 5750 → 5860 px.
  - J3's own `customer-documents` and `document-requirements` matched unchanged in every project.
- **Left for the lead at integration**, as the lead said:
  - the project page's Documents tab;
  - `documents.document.file` with a project;
  - `own` widened to the project's assignee;
  - the two questions: the milestones' `requires`, and customer merges.

### 29-11-2026, Integration prep after U2 (the lead's VM, worktree `/home/user/shakti-wt/j3-documents`, Postgres 54331, app 3031; the slice builder on Opus 5.5 at high)
`main` was taken in at `7986a133` (#313, documents only, after U2 #311 `ea57a87f`, migrations 0272 to 0280). This section holds where it differs from the three above.
- **Merge commit `342e20b1`** from `4dd4a70c`, as §5 says: `git merge --no-commit origin/main`, `pnpm install --offline --frozen-lockfile`, `renumber-migrations.mjs origin/main 4dd4a70c`, `pnpm db:generate` ("No schema changes, nothing to migrate"), then `pnpm db:docs` and `machines:docs`.
  - `en.json` by `merge-json.py`: no key both sides changed. `copy-lint.config.json` by `merge-copylint.py`.
  - The migrations' journal and snapshots and `docs/data/*` were taken from `main`, then renumbered or regenerated.
  - The lists by `merge-union.py`, each hunk read. Four needed a hand:
    - `activity-details.tsx`: J3's `documentState` case had lost its `: wordsOf(value);` before U2's `purchaseOrderState`.
    - `e2e/support/users.ts`: `DOCUMENTS_JOURNEY` had lost its `} as const;` and U2's doc comment its `/**`.
    - `e2e/setup/seed.ts`: a blank line between J3's and U2's blocks.
    - `enum-sync.test.ts`: U2's imports got their `// U2 purchase orders` comment back.
  - `05-database.md`'s `files` row by hand: `main`'s purposes (with `purchase_order_pdf`) and J3's `account_id`.
  - `js-budget.json` from `main`. That also dropped J3's own `/settings/document-requirements` entry, which the budget step caught (below).
  - Typecheck at once: 12 of 12 tasks successful.
- **Migrations' new numbers:**
  - 0272 → **0281** `j3_documents`, 0273 → **0282** `j3_documents_rls`, 0274 → **0283** `j3_documents_project_fk`.
  - 0281 and 0283 are byte for byte their earlier SQL. 0282 changed only as the next item says.
  - Journal times: 0280 `1795830866500`, 0281 `…867500`, 0282 `…868500`, 0283 `1795875790135`.
  - The chain 0280 → 0281 → 0282 → 0283 links by `prevId`.
  - DATABASE cites 0281, 0282 and 0283 in J3's rows. U2's rows keep 0272.
- **Redefinitions against `main`'s latest:**
  - `app.file_purpose_grant()`: `main`'s latest is U2's 0280. J3's 0282 was FN1's 0266 plus `customer_document`, so it **dropped U2's `purchase_order_pdf` writer (`files.process:entity`) and reader (`procurement.rate.read`)**.
    - Fixed in 0282 after the renumbering: U2's two lines are back.
    - The function now differs from 0280 only by J3's one `customer_document` writer line. Its comment names U2's definition as the base.
  - `files_purpose_check`: J3 does not redefine it. `main`'s latest, U2's 0279, lists `customer_document`, `proforma_pdf` and `purchase_order_pdf`. J3 adds only its own `files_account_check`.
  - `app.platform_only_permissions()` and the notification checks: J3 redefines neither. U2's 24 keys (0273) and its notification types stand as `main` has them.
  - `app.project_missing_documents()`: redefined only by J1's 0254 and J3's 0282. `app.file_is_filed()`, `app.file_is_sensitive()`, `app.documents_guard_update()` and `app.documents_missing()` are J3's alone.
  - Policies on `files`: J3 adds `files_customer_document_read` and the restrictive `files_customer_document_insert`. It replaces none of `main`'s.
  - Foreign keys: J3's (`documents`, `identity_documents`, `files.account_id`, `documents_project_entity_fk`) are its own and unchanged. No foreign key of `main`'s is redefined.
- **The matrix fixture's offsets:** U2's `purchase_order_pdf` file is at `per(e, 0xa0)`, the offset J3's bill file had in `files`, so they would collide.
  - J3's bill and identity files (and the document, identity and requirement rows keyed by them) move to **`0xa5` and `0xa6`**. Free in every table: FN1's proforma PDF file is at `0xa4`, U2's rows at `0x90` to `0x94`, HR1's at `0xb0` to `0xbb` and `id(0x0701)` to `id(0x0703)`.
- **Keys used twice:** none new.
  - Checked: the registry, `audit.ts`'s actions, value kinds and `FIELD_KINDS`, journey user keys, `testing/index.ts`, the fixture's maps, `grants.test.ts`, the matrix, `enum-sync`'s checks, `nav.ts` ids and addresses, the event catalogue, the permissions, and `copy-lint.config.json`'s lists.
  - `catalogue.pump_curve.set` twice in `audit.ts`, and the repeated keys across `agent-refusals.test.ts`'s separate maps, are as `main` has them. J3's third `files.upload.begin` is in its own map, as before.
- **`integrate.sh`, four parts on a fresh Postgres on 54340** (`urls_not_on_54340=0` in each):
  - `install lint format copylint generated typecheck`: every step rc=0; `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
  - `unit`: rc=0; `=== INTEGRATION PARTIAL (unit)`. Domain 3,132; web 1,314 passed and 1 skipped; contracts 347; db 172; tokens 146; ui 107; voice 49; voice-agent 23; copy-lint 17; tally-connector 68 passed and 1 skipped; field 31.
  - `security dbverify`, with CI's OCR model in `OCR_LANG_PATH` (SHA-256 `45b4cb34…fcff91` checked): rc=0 both; `=== INTEGRATION PARTIAL (security dbverify)`.
    - db: 73 files, 2,198 passed. Domain: 124 files, 1,753 passed. Web: 45 files, 520 passed.
    - The 5 masking cases of `customer-documents.test.ts` ran. `db:verify`: "every migration is applied as it is on disk".
  - `audit build jsbudget gitleaks`, first run: `=== INTEGRATION FAILED`, on the JavaScript budget alone:
    - "/price-master loads 249.2 kB of JavaScript (gzip), over its budget of 249 kB". Cause: J3's Document requirements entry beside U2's.
    - "/settings/document-requirements … has no budget". Cause: J3's own entry lost with `main`'s file.
    - Fixed (`c3b531ff`): J3's entry restored as it was (219), and `/price-master` raised by 1 kB, 249 → 250, with its reason. `/admin/integrations` and `/calling` pass on `main`'s raised budgets and were not touched.
  - The same part again: rc=0 each; `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`.
    - Audit: 3 moderate, all reviewed and ignored. Build: 2 of 2 tasks.
    - JavaScript budget: every page within its budget (83 pages). Gitleaks: 36 commits, no leaks.
- **Journeys and Linux baselines** (owner, 28-11-2026: "seats baselines: yes").
  - Each run was on a fresh slot database: `fresh-db.sh shakti-pg-j3-documents 54331`, `db:migrate`, `db:seed`, then `e2e:snap -- --project=<project>`. Update first with `--update-snapshots=changed`, then verify without it.

  | Project | Update | Verify |
  |---|---|---|
  | desktop-light | 264 passed, 1 skipped, no picture written | 264 passed, 1 skipped, nothing changed |
  | desktop-dark | 250 passed, 15 skipped, no picture written | 250 passed, 15 skipped, nothing changed |
  | phone | 250 passed, 15 skipped, no picture written | 250 passed, 15 skipped, nothing changed |

  - The skipped desktop-light case is J3's upload journey (`documents.spec.ts:48`). It needs the OCR model on the server, so it skips here as it does in CI's journeys job. On desktop-dark and phone the 15 skips are that case and 14 journeys that run on desktop-light only (print, labels, print PDF, agents, channels, lead sources, notifications).
  - U2's own journeys (`purchase-orders.spec.ts`) and J3's pass side by side.
- **Pictures:** none new or changed, so there is no baselines commit this time.
  - U2 adds no menu entry (its orders and receipts are tabs of Procurement) and no home-page card.
  - So the J3 pictures of the HR1 prep stand as they are: the four Executive menu pictures, `home-executive`, and J3's own `customer-documents` and `document-requirements`.
  - J3's own pictures were opened again. They show the seed's fixed dates (01-04-2026), nothing that changes from run to run.
- **`main` moved during this prep:** F2 and TC2 merged (#314, `4a0309a3`), with migrations 0281 to 0284 and new menu pictures (`design`, `admin-agents`, `integration-health`, `settings-pipelines` and others).
  - The branch now repeats 0281 to 0283 and needs `main` taken in again before its pull request, with the same checks.
- **Left for the lead at integration**, as before: the project page's Documents tab, `documents.document.file` with a project, `own` widened to the project's assignee, and the two questions (the milestones' `requires`, customer merges).

### 29-11-2026, Integration prep after J5 (the lead's VM, worktree `/home/user/shakti-wt/j3-documents`, Postgres 54333, app 3033; the slice builder on Opus 5.5 at high)
`main` was taken in at `e09d6aa8` (F2 #312, TC2 #314, J5 #315 and the four-part lint #316, migrations 0281 to 0287). It is still `main`'s head at this report: R3 has not merged. This section holds where it differs from the four above.
- **Merge commit `8d4575fc`** from `03e876e2`, as §5 says: `git merge --no-commit origin/main`, then the install, `renumber-migrations.mjs origin/main 03e876e2`, `pnpm db:generate` ("No schema changes, nothing to migrate"), `pnpm db:docs` and `machines:docs`.
  - The install: `--offline` failed, since J5 added `@dnd-kit/core` and `maplibre-gl` to `main`'s lockfile, so `pnpm install --frozen-lockfile` took `main`'s lockfile from the registry, as `integrate.sh`'s install step does. No package was added or removed.
  - `en.json` by `merge-json.py`: no key both sides changed. `copy-lint.config.json` by `merge-copylint.py`.
  - The migrations' journal and snapshots, `docs/data/*` and the eleven conflicted pictures were taken from `main`, then renumbered, regenerated or remade.
  - The lists by `merge-union.py`, each hunk read. Three needed a hand:
    - `activity-details.tsx`: J3's `documentState` case had lost its `: wordsOf(value);` before TC2's `tallyAlert`.
    - `nav.ts`: J3's Document requirements entry had lost its `},` before TC2's two Tally entries.
    - `enum-sync.test.ts`: the `// U2 purchase orders` comment went back above U2's imports, after TC2's.
  - `js-budget.json`: `main`'s entries kept (`/price-master` at 251). J3's own `/settings/document-requirements` entry stayed.
  - `05-database.md` by hand: `main`'s rows for J5's four tables, and J3's built `documents` and `document_requirements` rows in place of `main`'s planned ones.
  - `.env` took F2's four empty keys from `.env.example` (`MOBILE_JWT_*`, `FIELD_*_APP_VERSION`).
  - Typecheck at once: 12 of 12 tasks successful.
- **Migrations' new numbers:**
  - 0281 → **0288** `j3_documents`, 0282 → **0289** `j3_documents_rls`, 0283 → **0290** `j3_documents_project_fk`. All three are byte for byte their earlier SQL.
  - Journal times: 0287 `1795883562639`, 0288 `…563639`, 0289 `…564639`, 0290 `…565639`.
  - The chain 0287 → 0288 → 0289 → 0290 links by `prevId`.
  - DATABASE cites 0288, 0289 and 0290 in J3's rows and definers. F2's rows keep 0281 and 0282, TC2's keep 0283.
- **Redefinitions against `main`'s latest:**
  - `app.file_purpose_grant()`: `main`'s latest is still U2's 0280. J3's 0289 differs from it only by the one `customer_document` writer line (`documents.write:own`).
  - `files_purpose_check`: `main`'s latest is still U2's 0279, which lists `customer_document`. J3 does not redefine it. F2, TC2 and J5 touch neither `files` nor its purposes.
  - `app.platform_only_permissions()`: `main`'s latest is TC2's 0284 (U2's 24 keys plus `tally.connector.sync`). J3 does not redefine it.
  - `app.next_document_no()`, the notification checks and the activity checks: J3 redefines none of them.
  - `app.project_missing_documents()`: redefined only by J1's 0254 and J3's 0289.
  - `app.file_is_filed()`, `app.file_is_sensitive()`, `app.documents_guard_update()` and `app.documents_missing()` are J3's alone.
  - Policies on `files`: J3 adds `files_customer_document_read` and the restrictive `files_customer_document_insert`. It replaces none of `main`'s, and `main`'s new migrations add none.
  - Foreign keys: J3's own are unchanged. No foreign key of `main`'s is redefined.
- **The matrix fixture's offsets:** no collision.
  - J3 keeps `0xa5` and `0xa6` in `files`, `documents`, `identity_documents` and `document_requirements`.
  - TC2 uses `0xc0` to `0xc6` and `id(0x0801)` in its own tables. J5 uses `0xa0` to `0xa3` in `crews`, `crew_members`, `schedule_slots` and `unavailability`.
- **Keys used twice:** none new.
  - Checked: the registry (293), `nav.ts` ids and addresses (48), `FIELD_KINDS` (433), the audit actions, journey user keys, `testing/index.ts`, the event catalogue, and the journey seed's account ids.
  - `catalogue.pump_curve.set` twice in `audit.ts` is as `main` has it.
- **`integrate.sh`, four parts on a fresh Postgres on 54340** (`urls_not_on_54340=0` in each; logs `j3prep5/int*.log`):
  - `install lint format copylint generated typecheck`: every step rc=0; `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
  - `unit`: rc=0; `=== INTEGRATION PARTIAL (unit)`. Domain 3,230; web 1,339 passed and 1 skipped; contracts 347; db 173; tokens 146; ui 107; voice 49; voice-agent 23; copy-lint 17; tally-connector 68 passed and 1 skipped; field 52.
  - `security dbverify`, first run, with CI's OCR model: `=== INTEGRATION FAILED`, on two J5 cases in `schedule.test.ts`.
    - "refuses a time already past, a closed step and a project not in progress" and "confirm and move refuse a visit whose project is on hold or whose step is done": `DomainError: project_standard.milestone.complete: documents_missing`.
    - Cause: J5's tests complete a project's survey step, and J3's guard refuses a step whose mandatory papers are not filed. Neither side alone fails.
    - Fixed (`0e14a164`) as J3 fixed J1's tests (`caebaaab`): a `fileRequiredDocuments()` helper files each mandatory paper of the company's standard flow for the project's customer before the two completions, and the suite's clean-up removes them. `schedule.test.ts` alone: 27 passed. F2's `sync.test.ts` alone: 14 passed.
  - The same part again: rc=0 both; `=== INTEGRATION PARTIAL (security dbverify)`.
    - db: 75 files, 2,364 passed. Domain: 126 files, 1,803 passed. Web: 48 files, 555 passed.
    - The 5 masking cases of `customer-documents.test.ts` ran. `db:verify`: "every migration is applied as it is on disk".
  - `audit build jsbudget gitleaks`, first run: `=== INTEGRATION FAILED`, on the JavaScript budget alone.
    - "/price-master loads 251.1 kB … over its budget of 251 kB"; "/catalogue loads 249.4 kB … over its budget of 249 kB"; "/inventory/serials/[id] loads 242.2 kB … over its budget of 242 kB".
    - Cause: J3's Document requirements entry beside TC2's two Tally entries and J5's Visit schedule entry.
    - Fixed (`b6ad0ff7`): each raised by 1 kB with its reason in the file's pattern: 251 → 252, 249 → 250, 242 → 243.
  - The same part again: rc=0 each; `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`.
    - Audit: 3 moderate, all reviewed and ignored. Build: 2 of 2 tasks.
    - JavaScript budget: every page within its budget (86 pages). Gitleaks: 40 commits, no leaks.
- **Journeys and Linux baselines** (owner, 28-11-2026: "seats baselines: yes").
  - Each run was on a fresh slot database: `fresh-db.sh shakti-pg-j3-documents 54333`, `db:migrate`, `db:seed`, then `e2e:snap -- --project=<project>`. Update first with `--update-snapshots=changed`, then verify without it.

  | Project | Update | Verify |
  |---|---|---|
  | desktop-light | 271 passed, 1 skipped, 5 pictures written | 271 passed, 1 skipped, nothing changed |
  | desktop-dark | 256 passed, 16 skipped, 5 pictures written | 256 passed, 16 skipped, nothing changed |
  | phone | 256 passed, 16 skipped, 1 picture written | 256 passed, 16 skipped, nothing changed |

  - The skipped desktop-light case is J3's upload journey (`documents.spec.ts:48`), which needs the OCR model on the server, as in CI's journeys job. On desktop-dark and phone the 16 skips are that case and the 15 journeys that run on desktop-light only (now with TC2's `tally.spec.ts`).
  - J5's `schedule.spec.ts`, TC2's `tally.spec.ts` and F2's journeys pass beside J3's.
- **Pictures changed, each opened and measured against `main`'s** (commits `70bee2e8`, `bc313267`, `1b10c089`):
  - desktop-light and desktop-dark: `design`, `admin-agents`, `integration-health` and `settings-pipelines`.
    - The only visible change is the Executive's menu mask, 34 px longer (y 1768 to 1802), for J3's Document requirements entry beside TC2's and J5's.
    - desktop-light's `settings-pipelines` also differs by one level of colour at the stage cards' corners, nothing visible.
  - All three projects: `home-executive`. Its "Where to go" gains the Document requirements card, after WhatsApp templates and before TC2's Tally connector. Desktop 2530 → 2638 px, phone 6100 → 6210 px.
  - J3's own `customer-documents` and `document-requirements` matched unchanged in every project.
- **Left for the lead at integration**, as before: the project page's Documents tab, `documents.document.file` with a project, `own` widened to the project's assignee, and the two questions (the milestones' `requires`, customer merges).

### 30-11-2026, Integration prep after R3 (the lead's VM, worktree `/home/user/shakti-wt/j3-documents`, Postgres 54344, app 3044; the slice builder on Opus 5.5 at high)
`main` was taken in at `4534c16e` (#323 the Tally card's flake, #324 `merge-union.py` rewritten, #326 batched audit and outbox writers, R3 #317 with migrations 0288 to 0291). At this report `main` is at `747b63db` (#325, #327, #328, no migrations), not taken in. This section holds where it differs from the five above.
- **Merge commit `ee809434`** from `0bb8dea2`, as §5 says: `git merge --no-commit origin/main`, then the install, `renumber-migrations.mjs origin/main 0bb8dea2`, `pnpm db:generate` ("No schema changes, nothing to migrate"), `pnpm db:docs` and `machines:docs`.
  - The install: `--offline` failed again (`@maplibre/vt-pbf` not in the offline store), so `pnpm install --frozen-lockfile` on `main`'s lockfile, which carries Dependabot's #318 bumps. No package was added or removed. The renumbering ran before that install by a slip of the command chain; `drizzle-kit` is 0.31.11 on both lockfiles, the snapshots chain by `prevId` and `db:generate` wrote nothing, so the lesson's stale-snapshot case did not arise.
  - `en.json` by `merge-json.py`: no key both sides changed. `copy-lint.config.json` by `merge-copylint.py`.
  - The migrations' journal and snapshots, `docs/data/*` and the four conflicted pictures were taken from `main`, then renumbered, regenerated or remade.
  - The lists by the new `merge-union.py` (`seed.ts`, `activity-details.tsx`, `audit.ts`, `contract-values.test.ts`, `schema/index.ts`, `entity-matrix-fixture.ts`, `testing/index.ts`, `enum-sync.test.ts`, `grants.test.ts`): 11 hunks, exit 0, every file parsed. Each hunk read: J3's block then R3's, each whole; `activity-details.tsx`'s `documentState` case kept its ending (the shared-ending rule).
  - `js-budget.json`: `main`'s three entries kept (`/price-master` 252, `/catalogue` 250, `/inventory/serials/[id]` 243, now with R3's reasons). J3's own `/settings/document-requirements` entry stayed.
  - `05-database.md` merged with no conflict. J3's citations moved by hand: `identity_documents`, `documents` and `document_requirements` Built (0292), the documents' project key 0294, `files_customer_document_read` (0293), the `files` row's "J3, 0292"; `db:docs` then wrote the same into the data dictionary.
  - `.env` took F2's four empty keys from `.env.example` (`MOBILE_JWT_*`, `FIELD_*_APP_VERSION`), missing in this slot's `.env`.
  - Typecheck at once: 12 of 12 tasks successful.
- **Migrations' new numbers:**
  - 0288 → **0292** `j3_documents`, 0289 → **0293** `j3_documents_rls`, 0290 → **0294** `j3_documents_project_fk`. All three are byte for byte their earlier SQL (`cmp`).
  - Journal times: 0291 `1795883566639`, 0292 `…567639`, 0293 `…568639`, 0294 `…569639`.
  - The chain 0291 → 0292 → 0293 → 0294 links by `prevId`.
- **Redefinitions against `main`'s latest:**
  - `app.file_purpose_grant()`: `main`'s latest is still U2's 0280. J3's 0293 differs from it only by the one `customer_document` writer line (`documents.write:own`). R3 does not redefine it.
  - `files_purpose_check`: `main`'s latest is still U2's 0279, which lists `customer_document`. Neither J3 nor R3 redefines it; R3 adds no constraint, policy or column on `files`.
  - `app.next_document_no()` and `document_sequences_doc_type_check`: redefined by R3 (0289, 0288) for `warranty_claim`; J3 redefines neither.
  - `app.platform_only_permissions()`: `main`'s latest is TC2's 0284; neither J3 nor R3 redefines it.
  - The activity and notification checks: neither side redefines them. R3's other redefinitions (`import_jobs_kind_check`, `import_mapping_templates_kind_check`, `import_rows_created_type_check`, `app.installed_base_add/remove()`) J3 does not touch.
  - `app.project_missing_documents()`: redefined only by J1's 0254 and J3's 0293.
  - Policies and foreign keys: J3's own unchanged; R3's warranty keys are on its own tables. No clash.
- **The matrix fixture's offsets:** no collision. J3 keeps `0xa5` and `0xa6` in `files`, `documents`, `identity_documents` and `document_requirements`; R3 uses `0x83` in `warranty_claims` and its costs, and adds no file. The repeated offsets left are `main`'s own, each in other tables.
- **Keys used twice:** none. Checked: `FIELD_KINDS` (438), `CODE_GROUPS` (105), the command names (299), `nav.ts` ids and addresses (51), the event catalogue (101), `ENTITY_TABLES` (126), the journey users' keys, `en.json` (parsed for repeated keys).
- **`integrate.sh`, four parts on a fresh Postgres on 54340** (`urls_not_on_54340=0` in each; logs `/home/user/shakti-wt/j3prep6/int*.log`):
  - `install lint format copylint generated typecheck`: every step rc=0; `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
  - `unit`, first run: `=== INTEGRATION FAILED`, on one case of `data-docs.test.ts`: "expected '## Planned tables…' to contain '  identity_documents }o--|| accounts : "account_id"'".
    - Cause: J3 had moved that line from its own `identity_documents` to the then planned `warranty_claims`; R3 had moved it from its own `warranty_claims` to the then planned `identity_documents`. The merge took R3's, and both tables are now built.
    - Fixed (`e5010815`): the line names `payments`, the one planned table left with an `account_id` key to `accounts`. The file alone: 18 passed.
  - `unit` again: rc=0; `=== INTEGRATION PARTIAL (unit)`. Domain 3,256; web 1,344 passed and 1 skipped; contracts 347; db 173; tokens 146; ui 107; voice 49; voice-agent 23; copy-lint 17; tally-connector 68 passed and 1 skipped; field 52.
  - `security dbverify`: rc=0 both; `=== INTEGRATION PARTIAL (security dbverify)`.
    - db: 76 files, 2,397 passed. Domain: 129 files, 1,828 passed. Web: 48 files, 553 passed and 2 skipped. `db:verify`: "every migration is applied as it is on disk".
    - The 2 skipped are `customer-documents.test.ts`'s generated-document cases, which need the OCR model. That file alone again, on the slot database with CI's model (`@tesseract.js-data/eng@1.0.0`, its `eng.traineddata.gz` checked against ci.yml's SHA-256, in the session's scratch folder, nothing installed): 5 passed.
  - `audit build jsbudget gitleaks`, first run: `=== INTEGRATION FAILED`, on the JavaScript budget alone.
    - "/inventory/hubs loads 247.0 kB … over its budget of 247 kB"; "/admin/integrations loads 245.1 kB … over its budget of 245 kB"; "/admin/activity loads 241.0 kB … over its budget of 241 kB". `main`'s three raised pages passed.
    - Cause: J3's Document requirements entry beside R3's Warranty claims entry.
    - Fixed (`5a703745`): each raised by 1 kB with its reason in the file's pattern: 247 → 248, 245 → 246, 241 → 242.
  - The same part again: rc=0 each; `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`.
    - Audit: 3 moderate, all reviewed and ignored. Build: 2 of 2 tasks.
    - JavaScript budget: every page within its budget (88 pages). Gitleaks: 43 commits, no leaks.
- **Journeys and Linux baselines.**
  - Each run was on a fresh slot database: `fresh-db.sh shakti-pg-j3-documents 54344`, then `heavy.sh pnpm --filter web e2e:snap -- --project=<project>` (its `e2e:seed` migrates and seeds). Update first with `--update-snapshots=changed`, then verify without it.

  | Project | Update | Verify |
  |---|---|---|
  | desktop-light | 276 passed, 1 skipped, 5 pictures written | 276 passed, 1 skipped, nothing changed |
  | desktop-dark | 261 passed, 16 skipped, 5 pictures written | 261 passed, 16 skipped, nothing changed |
  | phone | 261 passed, 16 skipped, 1 picture written | 261 passed, 16 skipped, nothing changed |

  - The skipped desktop-light case is J3's upload journey (`documents.spec.ts:48`), which needs the OCR model on the server, as before. On desktop-dark and phone the 16 skips are that case and the 15 desktop-light-only journeys.
  - R3's `warranty.spec.ts` (5 cases) passes beside J3's `documents.spec.ts` in every project.
- **Pictures changed, each opened and measured against `main`'s** (commits `8e4c48a1`, `e0930f44`, `0099e615`, made as `wip:` commits per project):
  - desktop-light and desktop-dark: `design`, `admin-agents`, `integration-health` and `settings-pipelines`.
    - The only visible change is the Executive's menu mask, 34 px longer (y 1802 to 1836), for J3's Document requirements entry beside R3's Warranty claims entry.
    - Elsewhere `admin-agents` (light) and `settings-pipelines` (dark) differ by at most two levels of colour, nothing visible.
  - All three projects: `home-executive`. Its "Where to go" gains the Document requirements card, after WhatsApp templates and before TC2's Tally connector. Desktop 2618 → 2638 px, phone 6210 → 6320 px.
  - J3's own `customer-documents` and `document-requirements` and R3's warranty pictures matched unchanged in every project.
- **Left for the lead at integration**, as before: the project page's Documents tab, `documents.document.file` with a project, `own` widened to the project's assignee, and the two questions (the milestones' `requires`, customer merges).
