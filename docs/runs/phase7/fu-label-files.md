# A package label's file is deleted after 30 days

| | |
|---|---|
| Branch | `fix/fu-label-files` on GitHub, from `main` once `fu-files-guides` and `fu-papers` have merged |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): it deletes personal data, by a worker and its definers |
| Usage | the outline by the lead on the PC, Opus 5.6 at high, 23-12-2026; the brief drafted on seat 9 (lane 588), Opus 5.6 at high |
| State | briefed; every choice and question confirmed as advised by the lead, 23-12-2026 |
| Next step | the build lane, once fu-files-guides and fu-papers are on `main`: take `main` in first |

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
   - It is written once by the database's clock, and no request role may update it. `updated_at`, which the retired files use, moves with every change to the row, so it would start the days again.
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

## Review
