# A package label's file is deleted after 30 days

| | |
|---|---|
| Branch | `fix/fu-label-files` on GitHub, from `main` once `fu-files-guides` and `fu-papers` have merged |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): it deletes personal data, by a worker and its definers |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 9 (lane 588), Opus 5.6 at high; the early check (lane 676) and the rest (lane 683) and the fixes (lane 734) built on seat 17, Opus 5.6 at high |
| State | built, reviewed twice, corrected; in the merge queue (its migrations are 0447 to 0449 there) |
| Next step | none |

## Brief
`fu-papers` lets a person print the labels of a dispatch's packages. Each print stores a PDF that names the customer and the place, and nothing ever deletes it (its report: "Label sheets are never deleted"). This slice deletes that PDF 30 days after it was printed, in the hourly files sweep `fu-files-guides` built.

**The 30 days:** the owner was told so on 23-12-2026. [The borders between the briefs](visual-borders.md), row 34, names this slice with that figure. [DECISIONS](../../11-decisions.md) does not record it yet (question 1).

**Read first:** `fu-files-guides.md` (Report, fixes and Review), `fu-papers.md` (point 3), SECURITY's Labels (Q1) line and its `files.process` row, DATABASE §4.1, §6.10 and §7 (Check-in selfies is the nearest pattern), phase 3's design §7.4 and §8.1.

**Needs:** `fu-files-guides` (the sweep) and `fu-papers` (the package labels), both on `main`. Neither is there at `5500b49a2`. The push plan merges `fu-papers` after `fu-files-guides`.

**Where the code is cited from:** FG is `origin/fix/fu-files-guides` at `e6b4459fc`, FP is `origin/fix/fu-papers` at `6297d4908`, and no mark is `main` at `5500b49a2`. Lines and migration numbers will move, so find a function by its name.

### What to build
1. **Package labels get a file purpose of their own, `package_label_sheet`** (the lead confirms it).
   - **Today:** the render worker stores every sheet as `label_sheet`, whatever it labels (FP `apps/web/src/workers/pdf/render-job.ts:118`). The file's row does not say which kind it is. Only the audit row (`labelKind`) and the job do.
   - **After:** `labelsPlan()` takes the purpose from a `Record<LabelKind, RenderedFilePurpose>`, so a new kind of label does not compile until someone chooses. `package` gives `package_label_sheet`; `serial` and `bin` keep `label_sheet`.
   - **The same rights as today:** written with `files.process:entity`, read with `inventory.stock.move`. `app.file_purpose_grant()` is redefined from `main`'s latest text with one line in each half.
   - **Why the purpose:** no request role can change it once the row is written (the update grant in `packages/db/migrations/0066_files_uploads_rls.sql:76` leaves it out), and a check constraint closes its list. A kind kept in `scan_result` would be weaker: the worker may rewrite that column, and retiring a file replaces it whole.
   - **Every package sheet counts,** a delivery's, a collection's and a transfer's, though a transfer's names no customer. The rule goes by the kind, never by reading the paper (the lead confirms it).
   - **Test:** through the real commands and the render route, a sheet of each kind is stored under its own purpose; a serial sheet and a bin sheet stay `label_sheet`.
2. **The database ties such a row to its own bytes** (the lead confirms it). A check constraint: a `package_label_sheet` file's `key` is `<company>/package_label_sheet/<its id>.pdf`, as `uploadKey()` makes it.
   - **Today:** only `files.document.record` checks the key. The worker may update `files.key`, so a fault there could point a label's row at another paper's bytes.
   - **After:** no row can offer the sweep a key outside its own, so the two checks for a shared key in `app.retired_files_due()` are not needed here.
   - Suites that insert one file of each purpose must give this one its real key (`packages/db/tests/security/files.test.ts` loops over `FILE_PURPOSES`).
   - **Test:** an insert and an update with a challan's key, another company's key or another file's id are refused.
3. **The 30 days run from the moment the file was stored,** `files.created_at` (the lead confirms it).
   - It is written once, by the database's clock when `files.document.record` gives none, and no request role may update it (the worker's insert grant would allow a date; no command gives one). `updated_at`, which the retired files use, moves with every change to the row, so it would start the days again.
   - The dispatch's dates are not read: not when it was made ready, sent, delivered or cancelled. Each file has its own 30 days.
   - The figure is `WORKSHOP_DEFAULTS.retention.packageLabelDays: 30`, with a comment that names the owner's decision.
   - **The database holds the floor too** (the lead confirms it): both definers use the earlier of the caller's cut-off and 30 days before `now()`. A wrong clock or default can then never delete a younger file, as W2's definers refuse a period under three years. A test keeps the two figures equal.
   - **Test:** a file of 29 days and 23 hours is not due, one a minute past 30 days is, and a caller that passes `now()` still gets only the second.
4. **Two definers of their own,** `app.package_labels_due(bucket, before, limit)` and `app.package_labels_gone(entity_id, file_ids, before)`, shaped as `app.retired_files_due()` and `app.retired_files_gone()` are. Those two do not change (the lead confirms it).
   - **Why not one shared definer:** the replaced files are chosen by `scan_result`, these by purpose and age. Apart, each has one closed rule, and the proof that nothing else is offered reads one short function.
   - **Both** ask for `files.process:entity`, act only for the request's companies, set an empty `search_path`, take at most 500 files, and are closed to `public` and `readonly_reporter`. `app_reader` may run the first only.
   - **The first** answers the files of that purpose, in that bucket, past the days and with no `deleted_at`, whatever their status, in the order by hour the retired files use. **The second** checks the same rule again and sets `deleted_at`. The row stays.
   - A partial index on (`entity_id`, `created_at`) for this purpose with `deleted_at` null serves both.
5. **One command,** `files.package_label.expire` (the lead confirms the name): the worker's alone, `files.process` at entity scope, one audit row a file with ids and `deletedAt` only. Its Activity log label: "Package label file removed from storage". The file purpose's label: "Package labels to print".
6. **The same sweep, no second worker.** `sweepRetiredFiles()` (FG `apps/web/src/workers/files/sweep-retired.ts:74`) runs its loop over two sources: the replaced files, then the package labels.
   - Both share the listing of companies, the start at the next company each hour, and the route's present budget of 5 seconds. No budget is added: the route's budgets already fill 50 of its 60 seconds.
   - **The replaced files go first in every company, then the labels** in the time left (the lead confirms it), because a proof page prints a bank account in full.
   - **Each source has its own three refusals a company** (the lead confirms it). With one count, three proof pages the store keeps refusing would hold a company's labels back for ever.
   - The route's answer gains the labels' counts beside `retired`. The log line of a refused file holds ids only, never its name or key.
   - **Test:** each of these four, with a store that refuses by key and a clock the test moves. The floor of point 3 reads the database's clock, so a test ages a file by changing `created_at` as the migrator, not with the sweep's `now`.
7. **A deleted label never comes back by itself.**
   - **Today:** a render job delivered again finds its file by `status` alone (`recorded()`, FG `apps/web/src/workers/pdf/render-job.ts:63`), so a `ready` row stops a second print.
   - **After:** the same, and a test holds it, since a late job would put the name and address back under a row that says deleted. For this reason the file keeps the status `ready`.
   - **Test:** the job of a deleted sheet runs again; nothing is printed or stored, and `deleted_at` stands.
8. **A label asked for again is printed anew.** This already works, and this slice only proves it: `newSheet()` gives every request a new id (FP `packages/domain/src/commands/inventory/labels.ts:73`), so a print after the deletion is a new file with its own 30 days.
9. **The dispatch's page does not change.**
   - It never lists or links an earlier sheet: `DispatchActionsBar` offers "Print labels" and "Print labels again" while the dispatch is ready or in transit (FP `apps/web/src/screens/dispatch.ts:63`), and the sheet's id lives only in the open dialog. On day 31 both buttons are there and print a new sheet.
   - The challan and the arrival photo open as before.
   - No message is added for a deleted sheet (the lead confirms it). Someone who kept its id gets `file_missing`, "We could not find this file. It may have been removed, …", because `openFile` refuses a file with `deleted_at` (`apps/web/src/actions/files.ts:123`).
10. **The privacy register and the documents say it.**
    - `packages/contracts/src/privacy/coverage.ts`: `label_sheet` goes back to a file that holds no person's data (serial and bin labels). `package_label_sheet` gets a rule of its own, `package_label_sweep` in `PRIVACY_OWN_RULES`, with the function `package_labels_gone`. `fu-papers` lists it as kept with the dispatch's tax records, which will be untrue. The coverage fixture follows.
    - SECURITY: the Labels (Q1) line says how long the file is kept and what deletes it; the `files.process` row names the command and the two definers. DATABASE: §4.1 (two rows), §6.10 (the purpose, the key's rule, `deleted_at`), §7 (a bullet beside Check-in selfies). API: the sweep's row. Phase 3's design §7.4: the purpose. `docs/data` is generated again.

### Where a label's file is named, and what happens once it is gone
| Place | What it holds | After the deletion |
|---|---|---|
| The store | the PDF under its key, with every older version in S3 | gone: `delete()` removes every version and delete marker (`apps/web/src/files/s3-store.ts:184`), so the bucket's 7 days of older versions keep nothing |
| `files` | id, company, key, size, hash and a name such as "3 labels.pdf", no customer | the row stays, with `deleted_at` |
| Foreign keys to `files` (26 on `main`) | none names a label's file; each command or definer I read that attaches a file asks for its own purpose | nothing points at it; the builder checks the list from the catalogue and says so in the report |
| `audit_logs` (append-only) | the sheet's id, the kind, the count, and a reprint's note and `labelSheetId` | unchanged; the ids still lead to the `files` row |
| `outbox_events`, the queue's messages | ids, kind and size | unchanged; delivered events go after 30 days by their own purge |
| `idempotency_keys` | the answer to the press, with the sheet's id | gone after 7 days, long before |
| A signed address | the store's own link, 15 minutes (`PRESIGN_SECONDS`, `packages/domain/src/ports/file-store.ts:129`) | one made just before the deletion answers nothing found |
| The browser, a saved PDF, the printed label | a copy outside the BOS | out of reach; not promised to anyone |
| The field app, `/api/v1` | nothing: neither opens a label | nothing |
| The database's copies | the `files` row, never the bytes | a restored copy may show the file as kept: the next sweep deletes a missing key without an error and records it |
| A person's erasure or copy (DP1) | the sheet is in neither | it goes by its own rule, at most 30 days after it was printed |

**Every way one is made:** `inventory.label.print` and `inventory.label.reprint`, both through `print.labels.requested` and the render route, and the same event sent again. An upload cannot make one: its write grant is `files.process`. The test fixtures insert theirs directly.

### The cases to settle
| Case | What happens |
|---|---|
| A dispatch ready but not sent after 30 days | its file goes; the page prints a new one |
| In transit or delivered | the same rule; once delivered, the page offers no label, as today |
| Cancelled | the file stays until its day 30, and no new one can be printed (`label_target_missing`) (question 3) |
| Goods returned later | nothing: a return prints no package label and does not reopen the dispatch |
| Printed again on day 29 | two files; the first goes on day 30, the second 30 days after its own print |
| The store refuses | not recorded, logged by its ids, tried again the next hour |
| The bytes are gone but the record fails | the file is due again; the store's `delete()` of a missing key is no error, so the next hour records it. Until then the row says ready and opens to nothing, as a selfie's would today. The route answers 500 and its later steps wait for the next hour, as `fu-files-guides` has it |
| The run stops half way | the same: files deleted and not recorded are due again |
| Another company's file | never listed outside its company's request; its id passed to the second definer marks nothing, and a company outside the request is refused |
| No file store, or another bucket | nothing is due, and nothing is recorded |

### Early check (Tier A)
Points 1 to 6 are committed with their tests, then the report `report: fu-label-files early check`, and stop. A deletion cannot be undone, so these come first, on real Postgres:
1. **Nothing but a package label's file is ever offered.** Every purpose of `FILE_PURPOSES`, read from the list so that a new one joins by itself, has a ready file of 31 days in two companies, and a proof page is retired beside them. `app.package_labels_due()` answers exactly the one package sheet of the request's company. `app.package_labels_gone()`, given every id, marks that one alone. A challan, an arrival photo, a serial sheet and a bin sheet are named in the test.
2. **The reverse:** `app.retired_files_due()` never answers a package label's file.
3. **The rule cannot be bent:** as the worker, the purpose and `created_at` cannot be updated, and point 2's keys are refused.
4. **The floor** of point 3, at both definers.
5. **Who may call them:** a person, an Executive, an agent, another company's worker and a request with no context are refused.
6. **The purpose by kind,** from the command to the stored file.
7. **The sweep:** a refusal, then success; a record that fails after the bytes are gone; the two counts of refusals; the order when the budget runs out; two companies.

Break each guard once (the purpose, the age, the bucket, the company) and see a test fail. Show `EXPLAIN (ANALYZE)` of the first definer's select with 200,000 more files, with nothing due and with 100 due. Say how many deletions fit in the time left.

**The second lane:** points 7 to 10. No screen changes, so it is short; the lead may give both in one lane.

### Files owned
All exist on `main` or on one of the two branches, unless marked new.
- `packages/contracts/src/api/files.ts` (`FILE_PURPOSES`), `src/commands/print/print.ts`, `src/privacy/coverage.ts`.
- `packages/db/src/schema/files.ts`; two migrations, one generated and one custom (new); `packages/db/src/testing/entity-matrix-fixture.ts` and `privacy-subjects.ts`.
- `packages/domain/src/files/purposes.ts` and `limits.ts`; `src/workshop-defaults.ts`; `src/queries/files/file-queries.ts`; `src/commands/files/expire-package-labels.ts` (new); `src/command/registry.ts`; `src/index.ts`.
- `apps/web/src/workers/files/sweep-retired.ts`; `src/app/api/v1/workers/files/sweep/route.ts`; `src/workers/pdf/render-job.ts` (`labelsPlan()` only); `src/screens/audit.ts` and `contract-values.ts` (one line each); `messages/en.json` (the two labels).
- Tests: `packages/db/tests/security/files.test.ts`, `grants.test.ts`, `role-entity-matrix.test.ts`; `packages/domain/tests/commands/package-label-files.test.ts` (new); `packages/domain/src/files/purposes.test.ts` and `src/workshop-defaults.test.ts`; `apps/web/tests/files-sweep.test.ts` and `label-render.test.ts`.
- Documents: the lines of point 10.

### Do not touch
- `app.retired_files_due()`, `app.retired_files_gone()` and what they choose; the other steps of the sweep's route and their budgets.
- `app.labels_for_print()`, the label's template, what a label says, who may print one; scanning a package's label, which answers "unknown" today.
- `apps/web/src/print/documents.ts` (`fu-files-guides`, `fu-papers`, then `vs-print`), beyond its comment that names `label_sheet`; `labels-dialog.tsx` and `dispatch-actions.tsx` (`fu-stock-truth`, then `vs-stock`).
- The life of any other paper: the challan, the quote, the kit and the pack stay as they are.
- The public privacy notice, the workshop pack and BLUEPRINT §7.9 (question 4).

### Review checklist
- **Nothing else can be deleted.** Read the first definer's rule against every purpose, and look for any path that gives another paper this purpose or this key.
- `app.file_purpose_grant()` and `files_purpose_check` hold every purpose of `main`'s latest text. `phase5-isolation.test.ts` checks the function; compare the constraint by eye, and again after each re-take of `main`.
- The days: from `created_at`, by the database's clock, with the floor. No test passes only because it moved the app's clock.
- Bytes first, the record second, and a refused file is never recorded.
- One company's refusals, or one source's, never cost another's turn for good.
- A late or repeated render job stores nothing for a deleted sheet.
- `label-render`, `labels` and `dispatch` still print and open a sheet of each kind, and only a stock handler of the company opens it.
- No name, place or key in a log line or an audit row.
- The register, SECURITY and DATABASE say the same as the code, with the same figure.
- `js-budget`: the list of file purposes reaches the browser, and `fu-papers` reports `/inventory/surplus` 6 bytes under its budget. A budget is never raised for it.

### Questions for the lead
1. **Record the decision.** DECISIONS has no row for the 30 days. `seats/lead-handover.md` on `ops/seats` says the owner was told it "would be done unless they object". My advice: one row with the figure and "from the day it was printed", before the build lane.
2. **The purpose of its own** (point 1). It touches the lists every purpose is in. The smaller change is a `labelKind` in `scan_result`, which the worker can rewrite. My advice: the purpose, since the deletion cannot be undone.
3. **A cancelled dispatch, or a customer erased.** `fu-papers`' review notes that a sheet still names the customer after an erasure. With this slice that ends at most 30 days after the print. My advice: accept it, as the owner was told one plain rule. Deleting at once would need a link from the file to the customer, and none exists.
4. **The papers the client reads.** The public notice (`privacyNotice.sections.keep` in `en.json`, with the client's legal adviser), the workshop pack's FIN-2 and BLUEPRINT §7.9 list how long things are kept, and none names a label. My advice: a line in FIN-2 by you; the notice stays until the adviser answers.
5. **Bytes with no row.** The worker stores a PDF before it records it (FG `apps/web/src/workers/pdf/render-job.ts:246`). If every try to record fails, the bytes stay under a key no row names, and no sweep finds them. It is so for every printed paper today. My advice: not here; a follow-up in the form of W2's sweep of keys no file names.
6. **Sheets stored between the two merges.** A package sheet printed after `fu-papers` merged and before this slice keeps the purpose `label_sheet` and is never deleted. Only local databases can hold one, since nothing is deployed. If a hosted environment exists when this is built, the builder stops and asks.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-label-files <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-label-files blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

**Built beside you, or just before (23-12-2026):**
- `fu-files-guides`: the sweep, `app.retired_files_due()` and `app.retired_files_gone()`, `sweep-retired.ts`, `render-job.ts`. Must be on `main` first.
- `fu-papers`: package labels, `app.labels_for_print()`, the register's `label_sheet` row. Must be on `main` first.
- `fu-stock-truth`: `labels-dialog.tsx`, `dispatch-actions.tsx`. You touch neither.
- `fu-messaging-controls`: `packages/contracts/src/api/files.ts`, `packages/domain/src/files/limits.ts` and `workshop-defaults.ts`; you add lines apart from its own.
- `fu-voice-fallbacks`: `privacy/coverage.ts` and `contract-values.ts`. `fu-joined-customers`: `privacy-subjects.ts`. `fu-field-jobs` and `fu-page-weight`: `contract-values.ts`. You add lines only.
- `vs-print` (the label's template and `print/documents.ts`) and `vs-stock` (the dispatch's page): they come later, and nothing here waits for them.

No queued branch redefines `app.file_purpose_grant()` or `files_purpose_check` (searched on every branch, 23-12-2026). Search again when you start.

## Report

### 23-12-2026, seat 17 (lane 676): early check, points 1 to 6

Built on `origin/fix/fu-papers` at `615b70ae6`, which holds `main` at `04af8a9dd`, the sweep of `fu-files-guides` and the package labels of `fu-papers`. `fu-papers` is not on `main` yet. No hosted environment exists (question 6). No branch on GitHub redefines `app.file_purpose_grant()` or `files_purpose_check` beyond `main` (searched again today).

**What was built**

| Point | What | Where |
|---|---|---|
| 1 | The purpose `package_label_sheet`, with the rights of `label_sheet`. `LABEL_PURPOSES` is a `Record<LabelKind, RenderedFilePurpose>`, so a new kind of label does not compile until someone chooses | `contracts` `api/files.ts`, `print.ts`; `domain` `purposes.ts`, `limits.ts`; `render-job.ts`; migration `fu_label_files_rls` |
| 2 | The check `files_package_label_key_check` ties such a row to its own key | `packages/db/src/schema/files.ts`, migration `fu_label_files` |
| 3 | `WORKSHOP_DEFAULTS.retention.packageLabelDays: 30`, from `files.created_at`; both definers also hold 30 days by the database's clock | `workshop-defaults.ts`, `fu_label_files_rls` |
| 4 | `app.package_labels_due()`, `app.package_labels_gone()` and the index `files_package_label_kept_idx` | the two migrations (0439 and 0440 for now) |
| 5 | `files.package_label.expire`, one audit row a file with `deletedAt` only, and the two labels in `en.json` | `packages/domain/src/commands/files/expire-package-labels.ts` |
| 6 | One sweep over two sources; the route's answer has `packageLabels` beside `retired` | `sweep-retired.ts`, the sweep's `route.ts` |

Brought forward from point 10, because the security suite fails without them: the register's two rows and its rule `package_label_sweep`, with the fixtures. `docs/data` and the state machines' readme were generated again.

**Tests added (20):** 5 in `packages/db/tests/security/files.test.ts`; 5 in `packages/domain/tests/commands/package-label-files.test.ts` (new); 8 in `apps/web/tests/files-sweep.test.ts`; 2 in `label-render.test.ts`.

**The early check's seven lines**
1. A 31-day file of every purpose in two companies, and a retired proof page: the first definer answers the one sheet of the request's company, the second marks it alone when given every id. The challan, the arrival photo, the serial and bin labels' sheet and the quote are named.
2. `app.retired_files_due()` answers the retired proof page alone.
3. The worker is refused an update of the purpose, `created_at` or `deleted_at`, and a challan's key, another company's or another file's id, on insert and on update.
4. 29 days 23 hours is kept and 30 days 1 minute is due, at both definers, with a cut-off of now and of ten years ahead. With no cut-off nothing is due.
5. Refused: an Executive, an Inventory Manager, an agent, another company's worker, a request with no context.
6. Each kind goes from the command through the render worker to its own purpose.
7. A refusal then success; a record that fails after the bytes went (500, then recorded the next hour); refusals counted apart by kind and company; the order when the time runs out; two companies.

**Each guard broken once, seen to fail, and restored**
- In both definers: the purpose, the floor, the cut-off, the company and the permission. In the first also the bucket and `deleted_at`; in the second also the request's company. 13 breaks, each failed 1 to 4 tests.
- The key's constraint dropped: 1 test failed.
- In the code: the kind's purpose, a refused file recorded, the labels' share of the time, the limit of three refusals, the file noted before its bytes went: 1 to 3 tests failed each.

**`EXPLAIN (ANALYZE)`** of the first definer's select, as the table owner in a transaction rolled back, with 200,000 more files (5,000 of them package labels):

| | Fresh statistics | Before the table is analysed |
|---|---|---|
| Nothing due | 0.09 ms | 8.0 ms |
| 100 due | 0.21 ms | 0.25 ms |

All read `files_package_label_kept_idx`. The definer itself, called with 100 due: 0.6 to 1.2 ms.

**How many deletions fit:** the database's part of a whole sweep of four companies is 32 ms with nothing due and 125 ms with 100 due, so about 1 ms a file. The rest is the store: two S3 calls a file, one file after another. No S3 exists here, so its speed is not measured. At an assumed 50 ms a file, about 95 files fit in the 5 seconds when no replaced file waits, and 40 in the 2 seconds kept for the labels. One company gives at most 100 an hour.

**Checks**
- `pnpm test:security` in full, on `fb8c98d16`: db 3,599 passed; domain 2,816 passed; web 809 passed, 3 skipped (none this slice's). Only generated and run documents changed after it.
- `pnpm typecheck` 12 of 12. ESLint with no warning on `packages/contracts`, `packages/db`, `packages/domain` and the folders of `apps/web` touched, `apps/web/tests` included; one run over everything at once ran out of memory at 4.6 GB.
- Unit tests: contracts 381, db 208, domain 4,292 (one failed on the stale readme, passes since it was generated again), web 2,003 passed and 1 skipped.
- `pnpm build`, `js-budget` (137 pages within budget, `/inventory/surplus` 200.7 of 210 KB), `format:check` and `copy-lint` pass.
- `check-doc-links.py` reports one thing: this run file is linked from nowhere. That link is the lead's.

**Assumptions for the lead to read**
1. **The labels keep 2 of the sweep's 5 seconds** (`PACKAGE_LABELS_SHARE`). The brief says "in the time left", and its checklist says one source's refusals never cost another's turn for good. With the plain reading, proof pages a store refuses slowly would use the 5 seconds every hour. So the replaced files stop starting deletions at 3 seconds, and the labels have the rest, 2 seconds at least from when they start. Before, one slow call could run past the 5 seconds; now a replaced file's and then a label's can.
2. The key's constraint is validated at once, not `NOT VALID`: no older row has the purpose, and a rule that guards a deletion should hold for every row.
3. No cut-off means nothing is due, where the brief's "the earlier of the two" would have used the floor alone. It is the narrower rule.
4. The replaced files' counts stay where they were in `sweepRetiredFiles()`'s answer, with `packageLabels` beside them, so the callers of `fu-files-guides` are unchanged. One of its tests gained that key.

**Left for the second lane:** points 7 to 10. Until then SECURITY, DATABASE, API and phase 3's design still describe a sheet that is never deleted.

**Skills loaded:** `add-command`.

### 23-12-2026, seat 17 (lane 683): points 7 to 10 built, two checks wait for a fresh database

**Not done yet.** The whole security suite has not passed on this code, and `labels.spec.ts` and `dispatch.spec.ts` have not passed as they stand. Both need the slot's database made again, which a builder may not do.

**What was built**

| Point | What | Where |
|---|---|---|
| 7 | A print job delivered after its file was deleted prints and stores nothing. The code already did so; it has a test and a comment now | `label-render.test.ts`, `render-job.ts` (comment) |
| 8 | Labels asked for again are a new file with its own 30 days, before the first is deleted and after | `label-render.test.ts`, `dispatch.spec.ts` |
| 9 | The dispatch's page is unchanged: its buttons follow the dispatch's state, never a file. Opening a deleted sheet answers `file_missing` | `files.test.ts` |
| 10 | SECURITY (the `files.process` row, Labels, Retention), DATABASE (§4.1, §6.10, §7), API (render, sweep), phase 3 §7.4 with the link to this file, the workshop pack's FIN-2, the dispatch help page | those documents, `docs/data` generated again |

The public privacy notice was not touched. No text in `en.json` changed in this lane.

**Tests added: 3** (23 with the early check): 2 in `label-render.test.ts`, 1 in `files.test.ts`. The dispatch journey opens the first label's PDF, prints it again with a reason, and checks the second is another `package_label_sheet` file. The late job's test was seen to fail with `recorded()` ignoring a deleted file, then the code was restored.

**Merged:** `main` at `dbef41625`, the queue `origin/fix/fu-money-confirm` at `c9d90b8ee`, then `main` again at `0bbcc1b48`, which holds the queue, #465 and #466 and had taken 0437 and 0438. This slice's migrations are 0439 and 0440 now, their SQL unchanged; `pnpm db:generate` reports no changes. `main` still defines `files_purpose_check` last in 0392 and `app.file_purpose_grant()` last in 0393. `fu_scope_never_null` changes `app.scope_ok()`, which neither definer here calls. The 26 foreign keys to `files` were read again: none names a label's file. The queue's branch has moved to `16adcd644`, which adds three lines in one journey and was not taken in.

**Checks on the final code, `921d6b18e` (after the last merge)**
- `pnpm typecheck` 12 of 12; the whole-repository `pnpm lint` with a 4,608 MB heap finished and is clean, and so was ESLint by folder before that merge; `format:check` and `copy-lint` clean.
- Unit tests: contracts 382, db 209, domain 4,299, web 2,335 passed and 1 skipped, copy-lint 20.
- `pnpm build` passed; `js-budget`: every page within its budget (137 pages).
- `check-doc-links.py`: this file's orphan is gone; one is left, `vs-kit.md`, which came with `main`.

**Checks before the last merge only**
- **`pnpm test:security` on `5fb3c8f15`: failed (exit 1).** db 3,606 passed; domain 2,863 passed, 12 skipped, and one file, `tax.test.ts`, failed before its tests ran; the web suite did not start. Run alone afterwards, the web suite passed: 828 passed, 3 skipped.
- **Why `tax.test.ts` failed:** `dcr-loan-gates.test.ts` (line 555) and `duplicates.test.ts` (line 1204) make a quote on `(select id from price_lists limit 1)`. With no order, that is whichever row the table gives first. This time it was the shared catalogue fixture's list. Their two quotes stayed, so `catalogueFixture()` could not delete its list for the next file. Both lines are on `main` and this slice does not touch them, so it can fail any branch's run by chance. Not changed here, as the files are not this slice's.
- **Journeys, on the database the suite had used:** `print.spec.ts` passed. `labels.spec.ts`: its two hub tests ran out of time in the accessibility check of the hubs page, which held 251 hubs, nearly all left by the suites. `dispatch.spec.ts` did not pass as committed: my first run lacked `--ignore-snapshots`, stopped at a picture after making each project's dispatch, and so used the seeded orders up. A throwaway copy of it, going on from those drafts and since deleted, passed in all three projects, the new label steps included. What it did not run is the first step, making the dispatch from the order, which the first run did pass.
- That first run also compared pictures on this host, and 10 differed: the picking screen, the proof dialog and 8 printed pages. This slice changes no screen or print template, and the runbook (§10) says a VM's host draws fonts differently, so that is the likely cause; I did not look at the difference images. The Linux image's run is the one that counts, and it has not been made.

**What the next lane needs**
1. A fresh database, then the whole `pnpm test:security`. The database on 54331 also cannot take the new migrations: it holds this slice's under their old numbers.
2. Another fresh database, then `pnpm --filter web e2e:seed` and `playwright test dispatch.spec.ts labels.spec.ts print.spec.ts --ignore-snapshots`. After the suite, `labels.spec.ts` will run out of time again on the same database.

**For the lead to decide:** whether those two lines of `main`'s tests are fixed here or in a slice of their own (each needs a price list of its own, as `duplicates.test.ts` line 553 already makes). Until then a run can fail the same way.

**Decisions the brief did not settle:** FIN-2 states the 30 days as the owner's decision of 23-12-2026, though [DECISIONS](../../11-decisions.md) does not hold it yet (question 1); the help page says the file is deleted after 30 days and how to get a new one.

### 23-12-2026, seat 17 (lane 683): the two checks, on fresh databases
The seat made the slot's database again before each. Both ran on `cbec94d89`, whose code is `921d6b18e`:
- **`pnpm test:security`, whole, before any journey: exit 0.** db 3,629 passed, domain 2,876 passed, web 828 passed and 3 skipped.
- **`dispatch.spec.ts`, `labels.spec.ts` and `print.spec.ts`, three projects, on a second fresh database** (`db:migrate`, `db:seed`, `e2e:seed`): exit 0, 60 passed, 34 skipped (30 of `print.spec.ts`, 4 of `labels.spec.ts`), none failed. They ran with `--ignore-snapshots`, so no picture was compared; the Linux pictures are still the prep's.

The entry above stands as it was written before these runs. The two tests that take any price list (`dcr-loan-gates.test.ts`, `duplicates.test.ts`) are not changed, so a whole run can still fail by chance until they are.

### 24-12-2026, the lead's answers

- **The sheet stored with no row** (both reviews): mend it here. When the record fails, the job deletes what it stored before it fails; and since the process can die between the two, the key is one the hourly sweep can judge by itself: look for the smallest way (the row first, in a state no reader shows; or the sweep listing the labels' own prefix for keys no row names, older than a day) and take the one that needs no new right for `system:workers` beyond the labels' prefix. A PDF of any other kind that is left so is named as a follow-up.
- **2:** the sentence: "This label sheet was deleted 30 days after it was printed. Print it again from its record."
- **3:** the documents claim what the database holds and no more.
- **6:** the 30 days are the lead's ruling, told to the owner on 23-12-2026: say so in the four places. The row is on `docs/status-23-12`.

### 24-12-2026, seat 17 (lane 734): the fixes

Every finding of both reviews is answered below. **Still to run: the three journeys, on a fresh database.** The print job of package labels changed, so `dispatch.spec.ts` matters most.

| Finding | Seat 9 | Seat 19 | What was done |
|---|---|---|---|
| Bytes stored with no row | 1 | 6 | **Mended, the row first.** `files.document.record` takes `awaitingBytes`: the job writes the sheet's row `pending`, stores the bytes, then records it `ready`. When that record fails, the job deletes what it stored, unless the record did go in and only its answer was lost. When the process dies between the two, the hourly sweep of abandoned uploads, which `main` already has, refuses the row a day later and deletes the bytes |
| One company's failure ends the run | 4 | 1 | A failed list or record is caught per company and kind of file, logged by ids (`files.retired_company_failed`, `files.package_labels_company_failed`) and counted (`failed`). The other companies and the later steps have their turn, then the route answers 500 and the hour counts as failed, so the third in a row tells the owner |
| Words for a deleted sheet | 2 | | The lead's sentence, `errors.package_labels_deleted` |
| Claims wider than the database | 3 | 5 | A check, `files_package_label_never_replaced_check`, so the replaced files' sweep can never be offered a sheet. DATABASE §7, SECURITY and the brief now say that the worker's insert grant would allow a date |
| A backlog looks like a quiet hour | 5 | | `waiting`, in the log line and the route's answer: the companies the run left with files still due |
| The 30 days' source | 6 | question 1 | The four places say the lead's ruling, told to the owner on 23-12-2026. The DECISIONS row is the lead's; I did not write it |
| `main` had moved | prep | 2 | `main` at `809114a64` merged; the migrations are 0446, 0447 and the new 0448 |
| The sweep's guard | prep | | `phase4-sweep.test.ts` has an entry for each of the two definers, with a control sheet past its days |
| Files refused day after day | | 3 | Reported only, see below. `waiting` shows them in the meantime |
| No time limit on a store's answer | | 4 | Reported only, see below |

**Why the row first is the smaller way:** it needs no listing of the store, no new command or definer, no new right for `system:workers` and no change to `infra/aws`. A sheet still `pending` cannot be opened by anyone. A sheet the store also refuses on that day goes with the 30 days' deletion, as the first definer offers a sheet whatever its status. **What changes for a person:** the job of a sheet refused this way prints nothing if it is sent again later; they print the labels again from the dispatch. Each print now leaves two audit rows, `pending` and `ready`.

**Tests added: 10.** 1 in `packages/db/tests/security/files.test.ts`, 2 in `package-label-files.test.ts`, 4 in `label-render.test.ts`, 3 in `files-sweep.test.ts`; beside them, the two entries in `phase4-sweep.test.ts`. The tests of the 500, of the counts and of an opened sheet were made stricter. One test shows that a sheet cut off 23 hours ago, a sheet with its record, a serial sheet of 400 days and a challan's bytes that no row names all stay, while the sheet cut off 25 hours ago goes.

**Each guard broken once, seen to fail, and restored (11):** the row first (3 tests failed), the deletion after a failed record, the bytes of a recorded sheet kept, the refused sheet's late job, the caught failure (2), the route's 500, the three reasons for `waiting`, the new words, and the database check (dropped in the slot's database and put back). One test each where no number is given.

**`main` compared again:** `files_purpose_check` (0392) and `app.file_purpose_grant()` (0393) are still the last on `main`, and this slice's differ by the new purpose alone. `pnpm db:generate` reports no changes. `main` has moved to `e5d2ea37d` (#472) since, which the prep takes in. The two earlier migrations' SQL is unchanged.

**Checks on the final code, `8627571be`**
- **`pnpm test:security`, whole: passed.** db 3,805; domain 3,000; web 842 and 3 skipped. `dcr-loan-gates.test.ts` and `duplicates.test.ts` still take any price list on `main`. They did not fail this run, but can fail another.
- `pnpm typecheck` 12 of 12; the whole-repository `pnpm lint`, and ESLint by folder; `format:check`; `copy-lint`.
- Unit tests: contracts 382, db 240, domain 4,302, web 2,541 and 1 skipped, copy-lint 20.
- `pnpm build`; `js-budget`, every page within its budget (137 pages).
- `check-doc-links.py` reports two, neither from this lane's text: `vs-kit.md`, which came with `main`, and the branch name in the lead's answer above (its point 6), which it reads as a path.

**Not run:** the journeys (`dispatch.spec.ts`, `labels.spec.ts`, `print.spec.ts`), as the suite has used this database, and the Linux pictures (no screen changed). A real S3 store was not reached.

**Follow-ups, not built**
1. **The other printed papers** (quotes, challans, proformas and the rest) still store their bytes before their one record, so a PDF whose record never goes in stays with no row. The same `awaitingBytes` would mend each.
2. **A file refused day after day** (seat 19's 3): tell the owner, for every kind of file the sweep deletes.
3. **A time limit on S3 calls** (seat 19's 4): one deletion that never answers can hold the route to its 60 seconds.

## Review

### 23-12-2026, seat 9 (lane 717, cloud, Opus 5.6 at high): review of `58363153f`
**Done. Nothing found blocks the merge: no high finding, one medium, five low.** No path of a command, a person or the worker made the sweep delete anything but a package label's own file past 30 days.

| # | Severity | Where | What is wrong, and what happens | How shown | Fix |
|---|---|---|---|---|---|
| 1 | Medium, confirmed | `apps/web/src/workers/pdf/render-job.ts` (`renderPdfJob()`, `store.put` before `files.document.record`) | A sheet whose bytes are stored and whose record fails on every try stays in the store for ever, with the customer's name and place, since no row names it. SECURITY (Labels), DATABASE §7 and FIN-2 say every sheet goes after 30 days. The brief knows it (question 5) and leaves it | A render cut after the store took the bytes: no row, the bytes there; a sweep with its clock 60 days ahead deletes 0 and the bytes stay | A follow-up: sweep keys under `<company>/package_label_sheet/` that no row names, as W2 does for media. Until then SECURITY says so in a sentence |
| 2 | Low, confirmed; the lead decides | `apps/web/src/actions/files.ts` (`openFile`), `errors.file_missing` in `en.json` | The lane's note asks that an old link says the sheet can be printed again. It does not. The words are below. They suggest a company the person does not work in, and stand under "The label is ready to print." The reach is small: only a dialog left open past the 30 days shows them | In the browser, at 1280 and 400 wide | A reason of its own when a `package_label_sheet` has `deletedAt`, such as "This sheet was removed 30 days after it was printed. Close this and print the labels again." |
| 3 | Low, confirmed | `packages/db/migrations/0440_fu_label_files_rls.sql`; `app.retired_files_due()` in `0420` | Two claims are wider than the database. The brief says `created_at` is written by the database's clock alone, but the worker's role may insert a row with any `created_at` or `deleted_at` (the insert grant is on the whole table); only the update is closed. And a 5-day sheet set to `rejected` with `file_replaced` is offered by `app.retired_files_due()`, so the 30-day floor does not cover that door. No command does either, and both reach the row's own bytes only | Raw SQL as `system:workers`: both accepted | A follow-up: leave `package_label_sheet` out of the two retired-file definers. No change needed before the merge |
| 4 | Low, read in the code | `apps/web/src/workers/files/sweep-retired.ts` (`sweepSource()`, `source.record`) | One company's record that fails throws out of the whole run: the companies after it, then the uploads, imports, calls, exports and selfies of that hour wait. A failure that lasts would hold them every hour, until the third hour tells the owner. The replaced files did so before; the labels are a second such step in front of the rest | Read; the slice's own test shows the 500 | Catch it per company, log it by ids, count it, go on, and still answer the failure at the end |
| 5 | Low, confirmed | `files.package_labels_run` in the log | The line has companies, deleted and failures, and nothing about sheets still waiting past their days, so a backlog cannot be told from a quiet hour | The log lines of my runs | Log when a company answered the full 100, or how many are left |
| 6 | Low, confirmed | `docs/11-decisions.md` | DATABASE §7, SECURITY, FIN-2 and `workshop-defaults.ts` call the 30 days "the owner's decision of 23-12-2026". No row records it on `main` at `1d9eade01` | Read | The lead's row (question 1) |

**The two readings of "all three kinds of label".** The code meets the second: the package sheets of a delivery, a collection and a transfer all go; the serial and bin sheets, 400 days old, stay. If the lead meant that serial and bin sheets go too, the slice does not do it.

**What a person reads from an old link today,** the same on a computer and a phone:
- The dialog, still open: "We could not find this file. It may have been removed, or it belongs to a company you do not work in." It does not say what to do. The buttons are "Close" and "Open the labels"; the page behind has "Print the label again", which worked.
- The kept address itself, opened in a tab: an empty white page (404, no words) on this development store. On S3 I expect Amazon's own error page in XML, from how signed addresses work; not tried, as no S3 exists. The address lasts 15 minutes, long before the sweep, and every paper is the same.

**By data, on real Postgres under `app_user`, with the local disk store's folder listed before and after**
- **Every purpose, status, company and age:** 1,793 files (32 purposes, 7 statuses, 4 companies, 400 days and 29 days 23:59, one file no row names). The sweep removed 28, exactly the 400-day package sheets; another bucket's sheet and the file without a row stayed.
- **Rows made wrong:** a challan's key, a `../` key, a challan's id, another company: refused by the key's check, the primary key or row security. An Executive, a General Manager, an Inventory Manager and a Store Manager cannot insert one. A challan's row cannot be pointed at a sheet's key.
- **The second definer** given 500 of those ids after the sweep and a cut-off a year ahead marks none; the command given a challan, a serial sheet and another company's sheet records 0.
- **Clocks:** a year behind deletes nothing; a day behind waits a day more; a day or a year ahead deletes nothing under 30 days. Two sessions at both definers with a file of 29 days 23 hours: nothing.
- **Three sweeps at once** over 40 sheets: 40 deleted, 40 audit rows, one each.
- **The store failing:** down from the start, 0 recorded; down after two, 2 gone and 2 recorded; bytes gone but the answer lost, not recorded. The next hour recorded all six.
- **6,000 old sheets in two companies, 5 seconds a run:** 200 an hour with an instant store (100 a company), 99 at 50 ms a deletion, 25 at 200 ms. So 3,000 sheets of one company take 30 hours at best. Later steps lose about 5 seconds and have their own time. A hosted first run starts at none: only sheets printed under the new purpose count.
- **Printing beside it:** two people in one second make two files; a sheet printed in the middle of a sweep stays; three late jobs, and one between the bytes going and the record, print nothing and bring nothing back.
- **Who may print again:** the Executive and the Inventory Manager. The other nine roles, company 2's Inventory Manager and a cancelled dispatch are refused.
- **The job's rights:** `files.process` for the request's companies; the first definer answers an id, a company, a bucket and a key, never a name. The log line has ids only.
- **`EXPLAIN (ANALYZE)`,** 200,000 more files, 100 due: `files_package_label_kept_idx`, 0.13 ms.

**In the browser** (a throwaway script on the production build, light, at 1280 and 400 wide): the Inventory Manager and the Executive print at once, the sheets are aged and swept (every package sheet gone, the 34 other files untouched), the dialog and address above, printed again and opened, and the Activity log's "Package label file removed from storage" with the time, "Event workers" and the company.

**Tests run here** (none from a cache): db 706 passed (`files`, `grants`, `role-entity-matrix`, `privacy-coverage`, `phase5-isolation`); domain 28 (`package-label-files`, `labels`, `privacy-coverage`) and 9 unit (`purposes`, `workshop-defaults`); web 65 (`files-sweep`, `files`, `label-render`). `pnpm build` passed.

**Do the tests bite?** I took each guard out of the definers in the slot's database, ran `files.test.ts` and `package-label-files.test.ts`, and put it back (the functions' text compared equal afterwards): without the 30-day floor 3 tests failed, without the purpose 2, without the company in the first definer 3.

**The slice's journey:** `dispatch.spec.ts`, desktop light and phone, on the build: 27 passed with the sign-ins, with `--ignore-snapshots`.

**Not run, only read:** the whole `pnpm test:security` (the builder's run is on the same code), `labels.spec.ts`, `print.spec.ts`, the dark project, the Linux pictures (no screen changed), typecheck and lint over the repository, `js-budget`. **Not tried:** a real S3 store; its `delete()` and its tests are `main`'s and I read them. The sweep in the browser part was called as its function on the app's own folder, not over the signed route; `files-sweep.test.ts` covers the route.

**What the prep must join with `main` at `1d9eade01`**
- Migrations 0439 and 0440 clash with `fu-voice-fallbacks`; `main`'s last is 0441, so these move to 0442 and 0443, with the snapshots and the journal. Conflicts also in `docs/05-database.md`, and `docs/data` is generated again.
- `app.file_purpose_grant()` and `files_purpose_check` are `main`'s latest text (0393, 0392) plus this purpose, compared line by line. No branch on GitHub redefines either. The privacy register merges without a conflict (`main` changed `provider_calls` only).
- `fu-test-suites` gave `phase4-sweep.test.ts` an entry and a control for `app.retired_files_due()` and `app.retired_files_gone()`. The two new definers deserve the same, marked `beside`, with a control sheet past its days. They name no Phase 4 table, so that guard does not demand it.

### 23-12-2026, seat 19 (lane 730): the second independent review

Read at `d8a7f6fcc` (code as at `921d6b18e`), against `main` at `1d9eade01`. The first review was not read. "Shown" means run on this lane's own database.

**Verdict: no critical or high finding. It may merge after finding 1 is fixed and `main` is taken in (finding 2). The rest are follow-ups.**

| # | Severity | Where | What is wrong, and what was seen | Fix |
|---|---|---|---|---|
| 1 | Medium, *confirmed* | `apps/web/src/workers/files/sweep-retired.ts:172` and `:189` | A listing or a record that fails is not caught, so it ends the whole hourly run. The replaced files go first, so their failure costs every company's labels their turn; the review checklist rules that out for refusals. Shown: with company 1's replaced file failing to record, four sweeps, an hour apart by the sweep's clock, each threw and no label of companies 1 and 2 was deleted. A label's own failure likewise costs the later companies and the route's later steps. Until the record is made the row still opens: `openFile` answered `ok` for a sheet whose bytes were gone. The selfies' sweep of the same run catches both failures file by file (`expire-selfies.ts`). The brief accepts the 500, but not a failure that lasts | Catch a failure per company and source, log it by ids, count it and go on. Then fail the run at its end, after the route's later steps, so the third failed hour still tells the owner. Test it with a replaced file whose record fails and labels in two companies |
| 2 | Medium, *confirmed* | `packages/db/migrations/0439_*`, `0440_*`, `meta/_journal.json` | `main` has moved to 0441: 0439 and 0440 are the voice slice's, 0441 the test suites'. A trial merge conflicts in the journal, both snapshots, `docs/05-database.md`, `data-dictionary.md` and `erd.md` | Take `main` in, renumber to 0442 and 0443 (or after `main`'s last one then) with later journal times, generate `docs/data` again. No new migration on `main` redefines the purpose list, `app.file_purpose_grant()` or these definers |
| 3 | Low, *confirmed* | `apps/web/src/app/api/v1/workers/files/sweep/route.ts:99` | Files the store refuses are counted and logged, but the run is still recorded `ok`. A label refused every hour stays past 30 days and nobody is told. The replaced files and selfies do the same | A follow-up for the whole sweep: tell the owner when a file is still refused some days after it was due |
| 4 | Low, *confirmed* | `sweep-retired.ts:175`; `apps/web/src/files/s3-store.ts:69` | The time limit is read only between deletions, and the S3 client is given no time limit. Shown: one deletion that never answers held a run with a 0.2 second budget for the 6 seconds I waited. On the host it would hold the route to its 60 seconds, and the later steps would lose that hour. Not new, but the labels add a second place for it | A follow-up: a request time limit on the S3 client, so that a hang becomes a refusal |
| 5 | Low, *confirmed in the database; no code does it* | `0420_*` `app.retired_files_due()`; insert grant on `files` | The 30 days hold in the labels' two definers, not against the worker's other rights. Shown as the worker: a label stored now, set to `rejected` with `file_replaced`, was offered and marked by the replaced files' definers with a cut-off an hour ahead; a row inserted with a `created_at` 40 days old was due at once. Only a label's own bytes can be lost this way. `files.document.retire` takes proof pages and guides alone, and `files.document.record` sets no date | A follow-up: a check that a `package_label_sheet` is never `file_replaced`. Correct the brief's "no request role may update it" to say that an insert may set it |
| 6 | Low, *confirmed* | `apps/web/src/workers/pdf/render-job.ts:259`; the Labels (Q1) line of `docs/07-security.md` | A PDF stored whose record then fails for good has no row, so no sweep finds it, and it names the customer. Shown: the sweep left such a file, with its clock 400 days ahead. This is question 5. SECURITY says every such PDF goes after 30 days | Record the follow-up, and name this exception in SECURITY until it is built |

**Checked and found right**
- **What the worker gains:** it can record a label's file deleted once 30 days are over, and nothing else. It could already read these files and delete from the store. It still cannot update `purpose`, `created_at` or `deleted_at`, or delete a row.
- **The two definers**, called as `app_user`: refused with no context, with no permission and with `files.process` at a narrower scope only. With no company in the request nothing is listed and marking is refused. A null bucket, date, limit or list gives nothing, and so does a negative limit. An infinite date fails the listing with an error; at the second definer it still marks only the sheets past 30 days. A person, an Executive, an agent and another company's worker are refused or get nothing (the slice's tests, run again). The search path is empty; `public` and `readonly_reporter` may run neither, `app_reader` the first only.
- **Another paper's bytes:** a label's row takes no key but its own, not even in capitals, and one key in one bucket belongs to one row. A challan given a key in the labels' folder is not offered.
- **Against `main`'s latest text:** `files_purpose_check` (0392) and `app.file_purpose_grant()` (0393) differ by the new purpose alone, one line in the first and one in each half of the second.
- **The moments:** three sweeps at once over 8 sheets in two companies recorded each once, with 8 audit rows, and left alone a sheet printed beside them. A file already gone from a real folder is recorded. A late print job stores nothing (test run again). An open after the record answers `file_missing`.
- **The tests bite:** with the floor, the purpose or the company taken out of both definers in turn, 1, 1 and 2 of the definers' 5 tests failed. The definers were put back from the migration, and all 5 pass.
- **The plan**, 100,000 files with 10,000 labels, rolled back: `files_package_label_kept_idx` each time. Nothing due: 0.07 ms, and 0.14 ms before the table was analysed. About 5,000 due in the company: 4.6 ms. The first definer took 7 to 9 ms, and listing with marking 100 took 19 ms.
- **The papers:** the privacy register, SECURITY, DATABASE §4.1, §6.10 and §7, API, phase 3 §7.4, FIN-2 and the help page all say 30 days from the print. The audit row holds the file's id and `deletedAt`. `docs/data` and the state machines are current. `copy-lint` is clean, and the link check reports only `vs-kit.md`, which is not this slice's.
- **`main`'s newer `refusal-coverage.test.ts`**, tried here, asks nothing of the new command. Its one failure was `voice.stop.set`, a command this branch does not have yet.

**Run here:** the db files, grants, matrix, privacy-coverage and enum suites (578 passed); the domain label, print, privacy-coverage, phase 5 and agent-refusal suites (218); the web sweep, label-render and files suites (65); `pnpm db:generate` (no change); `pnpm typecheck`, forced (passed).

**Not run:** the whole `pnpm test:security`, the unit suites, ESLint, `pnpm build` and `js-budget`; the builder's figures for them are not confirmed. No journey was run, as this session cannot sign in: I read this slice's change to `dispatch.spec.ts`, and did not run it, `labels.spec.ts` or `print.spec.ts`. No Linux picture was compared; no screen changes. S3 itself was not reached: `delete()` was read only.

**Questions for the lead or the owner**
1. DECISIONS has no row for the 30 days, while DATABASE, SECURITY and FIN-2 cite the owner's decision of 23-12-2026. Will the lead add it before the merge?
2. Finding 6: is the sweep of stored PDFs that no row names given a slice?

### 24-12-2026, seat 19 (lane 761): the check of the fixes

Read at `7ac201170` (`2a2c89496` only marks the start), with `main` at `e5d2ea37d` inside. Only the fixes and what they touch were checked.

**Verdict: it may merge. Nothing critical, high or medium is open; one new low finding, which can be a follow-up.** The three journeys have not run since the print job changed, so the prep runs them before the merge.

| # | Severity | Where | What is wrong, and what was seen | Fix |
|---|---|---|---|---|
| 1 | Low, *confirmed for two runs of one job at once; the event's claim prevents that today* | `apps/web/src/workers/pdf/render-job.ts:91` (`dropUnrecorded()`), `:312` and `:315` | A job whose record fails reads the row, sees `pending`, then deletes the bytes, with nothing held between the two. If a second run of the same job records the sheet in that gap, or takes the first one's bytes as its own just before they go (`?? printed.pdf`), the sheet is `ready` with no bytes. Its job run again answers "done" and never mends it; only new labels do. Shown in both orders, and in 15 of 120 random pairs run without the claim. Through `deliverEvent()`, which claims the event for six minutes against the route's 60 seconds, 0 of 120 | Take the deletion out: the `pending` row already lets the next delivery use the bytes, and the sweep removes them a day later under the row's lock. Tried here, then put back: 0 of 120 without the claim, 0 of 120 with it, and the 48 cases below still hold. The cost is that a failed print's bytes stay up to about a day, where the lead's answer has the job delete them at once, so the choice is the lead's |

**The print, by data** (the real job, commands, sweeps and database, with a store on disk)
- **48 cases:** each of six steps (the row, the bytes, reading them back, the record, the check after a failure, the deletion) broken four ways: it throws, it works but its answer is lost, the process stops before it, the process stops after it. Each was then tried again, or left for the sweep at 25 hours. No sheet that opens was without its bytes, and no bytes were without a row.
- Tried again, every sheet came out `ready` with its bytes. Left alone, every `pending` row was refused at 25 hours and its bytes went. After 31 days no bytes were left, and a late job brought none back.
- **Two at once** with random faults, a third delivery after them and both sweeps running throughout: finding 1.

**The deletion, by data**
- The store refuses, its answer is lost, the record fails, its answer is lost, or the process stops at either: the next hour put each right, and a job delivered between stored nothing.
- Between the bytes and the record, a sheet past its 30 days still reads `ready` and opens to nothing. The brief accepts that, and a record that keeps failing now fails the hour, so the third in a row tells the owner.
- If the day-old refusal goes in but its answer is lost, the bytes wait for day 30. Their row names them and nobody can open them.

**Each earlier finding against its fix**

| Finding | Now |
|---|---|
| Bytes with no row (seat 9's 1, seat 19's 6) | Fixed, as above |
| One company's failure ends the run (4; 1) | Fixed. Listing and recording are caught per company and kind. The slice's route test shows the later steps run and the answer is 500 |
| Words for a deleted sheet (2) | Fixed, the lead's sentence, and still there after `main`'s rewrite of `openFile` |
| Claims wider than the database (3; 5) | Fixed. The worker is refused by `files_package_label_never_replaced_check`; the documents now say the insert grant would allow a date |
| A backlog looks quiet (5) | Fixed: `waiting` |
| The 30 days' source (6; question 1) | Changed in the four places. The DECISIONS row is the lead's, still not on `main` |
| Migrations (the prep; 2) | 0447 and 0448 are word for word the two I reviewed, 0449 adds one check. Journal times rise |
| The definers in `phase4-sweep.test.ts` (the prep) | Added, and passing |
| Files refused for days, S3 with no time limit (seat 19's 3 and 4) | Not built, named as follow-ups |

**Against `main`, 0446 included:** `files_purpose_check` (last in 0392) and `app.file_purpose_grant()` (last in 0393) differ by the new purpose alone. Both new checks on `files` are validated.

**Run here, all passed:** db 552 (`files`, `phase4-sweep`, `privacy-coverage`, `grants`, `enum-sync`), domain 24 (`package-label-files`, `print`), web 92 (`files-sweep`, `label-render`, `files`, `pdf-render`), `pnpm db:generate` with no change, the typecheck forced.

**Not run:** the whole `pnpm test:security`, the unit suites, ESLint, `pnpm build` and `js-budget`. No journey (`dispatch`, `labels`, `print`), no Linux picture, no real Chromium and no real S3.

**For the lead:** `check-doc-links.py` still reads the branch name in the lead's answers above as a missing path.
