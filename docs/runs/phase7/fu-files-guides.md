# Stored files, guides and tracing (follow-ups)

| | |
|---|---|
| Branch | `fix/fu-files-guides` on GitHub, from `main` `59924ec2a` (last migration 0413) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): files with personal data, workers |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; built on seat 20 (lanes 457 and 490), Opus 5.6 at high; reviewed on seat 8 (lane 512) and fixed on seat 20 (lane 516), Opus 5.6 at high |
| State | done, reviewed, R1 to R7 fixed, and prepared for integration on seat 5 (lane 577) on `main` `56f66893a` |
| Next step | the lead opens the pull request; renumber 0415 to 0417 again if another migration merges first |

## Brief
Small gaps in how files are stored, printed and packed. Read the G1, J3, HP1 and DP1 run files first. The items come from [STATUS's open follow-ups](../../10-status.md#open-follow-ups). **Needs:** nothing unmerged.

1. **A retired proof page's bytes are deleted in the end.** `apps/web/src/print/documents.ts` deletes after its commit, and a failed delete is never tried again (`retire-rendered.ts`). Have the files sweep delete again the keys of files retired as `file_replaced`, never a key another live file uses.
2. **The OCR worker's files are packed with the app.** `apps/web/next.config.ts` keeps `tesseract.js` external, but `outputFileTracingIncludes` names only Chromium, fonts and help. Add its worker script and `tesseract.js-core` for the route that masks, prove it from the build's own trace file in a test, and note for production's first deploy that hosted masking is smoke-tested there.
3. **An unchanged guide is not made again.** `request-guide.ts` makes a new file each time. Derive the document's version from the company, the guide and a hash of its Markdown and template, and hand back the ready file when there is one; two people asking at once get one file.
4. **DP1 review R4:** `packages/domain/tests/queries/privacy.test.ts` still turns a guard off with `alter table`; the guard is `before update` only, so take those lines out.
5. **The audit redactor and barcodes:** add cases to `packages/domain/src/audit/redact.test.ts` that a 13-digit barcode starting 890 is kept and a phone number is still masked in the same record.

**Early check:** point 1 with its tests.

**Files owned:** the files named above and their tests; `docs/04-architecture-appendix/ocr.md` and `print.md` where they become untrue.

**Do not touch:** what may be stored or shown; the masking rules themselves; uploads never filed (J3 L5), whose period is the owner's.

**Review checklist:** the sweep can never delete a file still in use, tested with a shared key; the trace test fails when a file is left out; the guide's hash changes with its words and template; no personal data in a log line.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-files-guides <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-files-guides blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 22-12-2026, seat 20 (lane 457): early check, point 1

**Built: a retired proof page's bytes are deleted in the end.**
- **The gap was still there:** `documents.ts` deleted after the retiring command had committed. A refused deletion failed the job, and its next delivery found nothing left to retire, so the bytes stayed.
- **The sweep:** `apps/web/src/workers/files/sweep-retired.ts` (`sweepRetiredFiles`), run last in `POST /api/v1/workers/files/sweep` with a 5-second budget. For each company in turn, in that company's own request as `system:workers`, it deletes the key of every file retired as `file_replaced` over an hour ago, then records it. A file the store refuses is never recorded and is tried again every hour.
- **The command:** `files.document.record_deleted` (`packages/domain/src/commands/files/record-retired-deleted.ts`, contracts in `commands/print/print.ts`), `files.process`, one audit row a file, with its Activity log label "Earlier proof page removed from storage".
- **The query:** `retiredFilesDue()` in `queries/files/file-queries.ts`.
- **Migrations:** `fu_retired_files` (generated; the partial index `files_retired_kept_idx`) and `fu_retired_files_rls` (custom; the definers `app.retired_files_due()` and `app.retired_files_gone()`). They follow `main`'s last and are the only ones. No policy, grant on a table or existing function changes.
- **A key in use is never deleted:** `app.retired_files_due()` leaves out a file whose key any live file uses, in any company (also one the request cannot see) and any bucket, as its own key or as the `originalKey` of its checked copy.
- **The render worker** (`apps/web/src/print/documents.ts`) still deletes at once. A refused deletion is now logged (`print.retired_delete_failed`) and the job finishes, going on to the remaining keys.
- **Documents:** DATABASE §4.1, §6.10 (the `files` row and its rules), SECURITY's `files.process` row, API's sweep row, `docs/data` regenerated.

**Tests added (10), two extended:**
- `packages/domain/tests/commands/print.test.ts` +5: denied (a person, an Executive, an agent); a company outside the request, and another company's file passed over; only files retired before the cut-off, once, the page in use passed over, the audit row; a file refused for another reason; a shared key, both ways, from another company, then due once that file is no longer live.
- `apps/web/tests/files-sweep.test.ts` +3: a refused deletion tried again until done, then recorded, with neither the file's name nor its key in the log line; a file retired within the hour, and no store; a shared key's bytes kept. The route's test also reads the new counts.
- `apps/web/tests/pdf-render.test.ts` +1: a refused deletion, the job done, the sweep then taking the bytes.
- `packages/db/tests/security/files.test.ts` +1: both definers refuse a person, an agent, another company's worker and no context, with their grants. `grants.test.ts`: the read definer added to the reader's list.

**Checks:**
- `pnpm test:security`: db 3,555 passed (110 files), domain 2,747 passed (180 files), web 754 passed and 3 skipped (70 files; this slice skips nothing).
- Unit tests: contracts 377, db 208, domain 4,252, web 1,747 passed and 1 skipped.
- `pnpm typecheck`: 12 of 12. ESLint with no warnings on `packages/contracts`, `packages/db`, `packages/domain` and `apps/web`. `pnpm format:check` and `pnpm copy-lint` clean.
- `pnpm build` passed; `js-budget`: 137 pages within budget.
- `check-doc-links.py`: one finding, this run file, which no document links yet; its link is STATUS's, the lead's.
- No journey was run: no screen changed.

**EXPLAIN (ANALYZE)** of the due query's select (run as the table owner, in a transaction rolled back) with 200,000 more files: nothing due, the hourly case, 0.09 ms on `files_retired_kept_idx`; 3 due, 105 ms; 100 due, 168 ms. When something is due the two checks for a shared key each read `files` once, which I left without an index of their own.

**Assumptions:**
1. The sweep waits an hour after a page is retired (`RETIRED_AFTER_MS`), so a render still running then cannot leave bytes under a key already recorded as gone. It is an engineering period, not a retention rule.
2. A page the render worker deleted at once is also deleted again and recorded by the sweep: the sweep alone writes `deleted_at`, so it is always true.
3. "Live" is a file neither rejected nor recorded deleted.

**Points 2 to 5, looked at and not started:**
- Point 2 is still open: in this build the trace files name part of `tesseract.js` and nothing of `tesseract.js-core`.
- Point 3 is still open (`request-guide.ts` makes a new id each time), and so are point 4 (`privacy.test.ts:54` and `:56`) and point 5 (no barcode case in `redact.test.ts`).

### 22-12-2026, seat 20 (lane 490): done, points 2 to 5

**Point 2: the masking route is packed with the OCR worker's files.**
- `apps/web/next.config.ts` names, for `/api/v1/workers/outbox/[type]` (the route that masks), tesseract.js's `src`, `bmp-js`, `wasm-feature-detect` and the six WebAssembly builds of `tesseract.js-core` the worker may choose (12 files, about 19 MB).
- **The test is `apps/web/e2e/ocr-trace.spec.ts`**, in the journeys because they are where CI has a real build. It reads the route's own trace, copies only the traced packages to a folder outside the repository and starts the OCR worker there. It then leaves out, in turn, four of the worker's files and all the WebAssembly, and each start must fail. It also names each of the six builds, since one machine loads only one. On its first run it found a file my first list had missed (`src/constants/imageType`).
- **Where CI runs it:** the *End-to-end* job, project desktop light, on pull requests. No workflow is changed. It skips itself in the other two projects (one build, one trace) and on Windows (pnpm's links there are absolute).
- **Limit:** it proves the files are packed and the engine loads, not that masking runs on Amplify. DEPLOY §2 now asks for that smoke test on production's first deploy.
- **Still open, not this slice's:** the English OCR model (`OCR_LANG_PATH`) is not packed, a follow-up STATUS already lists. Hosted masking cannot work until it is.

**Point 3: an unchanged guide is printed once.**
- **The edition** (`apps/web/src/print/guide-edition.ts`) is the SHA-256 of the page as it goes to Chromium with its print options, so it covers the Markdown, template, styles, colours and embedded fonts. The server works it out; a browser cannot send it.
- **The file's id** (`packages/domain/src/help/guide-file.ts`) is made from the company, the guide and the edition. `help.guide.request` hands back the ready file and emits nothing, or asks for the print.
- **Two people at once** get the same id, and `files.document.record` now inserts with `on conflict do nothing`, so two jobs record one row. Both are proved: two command transactions held open together, and two render jobs run together.
- **An older edition is retired** by `files.document.retire` as the proof pages are, for the same guide and company only (`documentVersion`, now kept in `scan_result`), and the sweep of point 1 takes its bytes.
- The print fonts and guides are now traced for every route, since asking for a guide hashes them.
- The two Activity log labels of retired files now say "proof page or guide".

**Point 4:** the two `alter table` lines are out of `privacy.test.ts`; the file passes twice in a row on one database.

**Point 5:** the redactor already kept such barcodes, so only the test is new: two barcodes starting 890, one holding a mobile number's ten digits, kept as fields and in text, with phone numbers in the same record masked. A barcode given as a number, not text, is still hidden, as an existing test expects.

**Tests added (12), others extended:**
- `help-feedback.test.ts` +4: an unchanged guide handed back; two people at once; earlier editions retired alone and a returning one printed afresh; a wrong or missing version refused.
- `guide-file.test.ts` +2, `guide-edition.test.ts` +3 (words; template, styles, colours, fonts), `redact.test.ts` +1.
- `pdf-render.test.ts` +1: two jobs at once, the earlier edition retired, a late job of it, the sweep.
- `ocr-trace.spec.ts` +1. The guide journey in `help.spec.ts` now asks twice and compares the two PDFs. `unmasked-fields.test.ts` and `command-inputs.ts` have the new input field.

**Checks:**
- `pnpm test:security`: db 3,555 passed, domain 2,751 passed, web 755 passed and 3 skipped (none this slice's).
- Unit tests: contracts 377, db 208, domain 4,256, web 1,750 passed and 1 skipped.
- `pnpm typecheck` 12 of 12; ESLint clean on `packages/contracts`, `packages/db`, `packages/domain` and `apps/web`; `pnpm format:check` and `pnpm copy-lint` clean; `db:docs` and `machines:docs` run and committed.
- `pnpm build` passed; `js-budget`: 137 pages within budget.
- After those runs only a comment in `retire-rendered.ts` was re-wrapped; the domain's lint and typecheck were run again.
- `check-doc-links.py`: one finding, this run file, which no document links yet (STATUS is the lead's).
- **Journeys, `help.spec.ts` and `ocr-trace.spec.ts`, three projects: 33 passed, 6 skipped, 4 FAILED**, every failure a picture comparison: the help panel in each project, and the tele-caller guide in print. I judge these to be this VM's text drawing, not the slice: 1 to 3 % of pixels, only glyph edges in the guide's difference picture (the one I opened), and in `print.spec.ts` templates this slice does not touch (labels, among others) fail the same way here. CI compares in the Playwright image, which I may not run. Run again with `--ignore-snapshots`, so that the steps after each picture ran too: 37 passed, 6 skipped. No baseline was changed. **The comparison in the Linux image is still to be done.**

**EXPLAIN (ANALYZE)**, as the table owner in a transaction rolled back, with 200,000 more files: the guide's lookup by its 50 ids 0.18 ms on `files_pkey`; the retire select 0.07 ms on `files_entity_purpose_created_idx`.

**Assumptions:**
1. An edition can be printed 50 times for a company (`GUIDE_PRINTS`): once, and again each time a release is taken back. After that the request fails as an internal error.
2. Asking again while a guide is printing asks for the print again, under the same id. That also covers a print that failed.
3. A late job of an earlier edition retires nothing.
4. Guides stored before this change carry no `documentVersion`, so nothing retires them. No hosted environment exists, so only local databases hold any.

**Known gap, left as it is:** a job prints the guide of the release that runs it. If a guide is asked for just before a release, printed just after it, and that release is then taken back, the old edition's file holds the newer words until the guide next changes.

**Skills loaded:** none; the brief names none.

### 23-12-2026, seat 20 (lane 516): fixes, R1 to R7

**All seven findings are fixed.** For R1 to R5 I took each fix out again and saw its test fail.

| # | What changed | Its test |
|---|---|---|
| R1 | `help.guide.request` takes the store's bucket from the server, as it takes the edition, and hands back only a ready file in that bucket. Another bucket's id counts as used, so the guide is printed under the next one. With no file store the request is refused at once, with the sentence every file screen uses. | `help-feedback.test.ts` +1; `apps/web/tests/guide-request.test.ts` (new) +2: the action passes its own store's bucket, and takes neither bucket nor edition from the browser |
| R2 | The render worker checks a guide's job against the current edition's ids before it prints (`outdated` in `print/documents.ts`). A job of another edition is done with nothing printed, stored or recorded. This also closes the known gap of the lane 490 report. | `pdf-render.test.ts` +1, before and after the current guide is printed, and through the signed route |
| R3 | Each hour starts at the next company, and a company is left after 3 refusals (`RETIRED_REFUSALS_PER_COMPANY`). `app.retired_files_due()` now orders a company's files differently each hour: oldest first with a limit of 3 would have tried the same three refused files for ever. | `files-sweep.test.ts` +2 |
| R4 | Both checks for a file in use compare the bucket and the key together. See below. | `print.test.ts` +1 and one changed; `files-sweep.test.ts` +1 and one changed |
| R5 | The step runs first in the route, not only before the import purge: the uploads step has no budget, so it could still have cost this one its hour. | `files-sweep.test.ts` +1: the import purge fails, the route answers 500, the bytes are gone |
| R6 | A failed opening shows its sentence and brings back "Get your guide" (`useOpenFile` takes an `onFailed`). | `help.spec.ts` +1, in three projects; it cuts the call off in the browser rather than replacing the file, which reaches the same branch |
| R7 | "Or guide" is in DATABASE §6.10, API's sweep row and the route's comment. | No test: documents and a comment. Checked by searching for each mention of proof pages near the sweep and reading it against the code |

**R4, the shared key.** The tests that kept a file because a live file had the same key in *another* bucket now expect the opposite: it is due, and the other bucket's bytes stay. No file in use can lose its bytes:
- The sweep deletes only from the store whose bucket it asked about, so a key in another bucket is another object.
- In the same bucket no second file can have the key: `files_bucket_key_unique` refuses the row, which `print.test.ts` now checks. The own-key check can therefore never find one today; I kept it, as the lane note asks, as a guard should that constraint ever go.
- A checked copy whose `originalKey` is the retired key, in the same bucket and in any company, still protects it, and both suites test that. A file never changes bucket once recorded (`writeFile` cannot set it), so its upload's bytes are always in its own bucket.

**R4 measured again**, with 200,000 more files, 300 due and up to 100 returned:

| | Before | Bucket and key | With the new index |
|---|---|---|---|
| `EXPLAIN (ANALYZE)` of the select, fresh statistics | 111 ms | 59 ms | 3.9 ms |
| The definer, fresh statistics | not measured | 197 ms | 5.8 ms |
| The definer, before the table is analysed | not measured | 17.4 s | 13.9 ms |

- The own-key check is now 300 lookups on `files_bucket_key_unique`, under 1 ms in all.
- **An index was added that the lane note did not ask for.** The rest of the time was the `originalKey` check, which had no index: it read the table once, or once per due file when the statistics were stale. `files_original_key_idx` (`bucket`, the original key; only rows that have one) serves it, in a migration of its own, `fu_files_original_key`.
- With 5,000 due the definer takes 29 ms. With nothing due, 4.8 ms, the call's own set-up included.

**Migrations:** three now, after `main`'s last at the start: `fu_retired_files` (unchanged), `fu_retired_files_rls` (the definer edited in place, as it is not on `main`) and `fu_files_original_key` (new). A database that applied the earlier `fu_retired_files_rls` must be made again. The slot's database had `fu_retired_files` and the edited definer applied from empty, and the third on top.

**Checks:**
- `pnpm test:security`: db 3,555 passed, domain 2,753 passed, web 762 passed and 3 skipped (none this slice's).
- Unit tests: contracts 377, db 208, domain 4,256, web 1,750 passed and 1 skipped.
- `pnpm typecheck` 12 of 12; ESLint clean on `packages/contracts`, `packages/db`, `packages/domain` and `apps/web`; `pnpm format:check` and `pnpm copy-lint` clean; `db:docs` and `machines:docs` run.
- `pnpm build` passed; `js-budget`: 137 pages within budget.
- `check-doc-links.py`: this run file alone, as before.
- **Journeys**, `help.spec.ts` and `ocr-trace.spec.ts`, three projects, with `--ignore-snapshots`: 40 passed, 6 skipped. They ran on this slot's database after the suites, not on a fresh one.

**Not done:** the four picture comparisons, still owed to the prep lane in the Linux image (no baseline changed); the `.env` in the trace files, which was not marked to fix.

**Assumptions:**
1. Three refusals is my reading of "a few". It is an engineering limit, like the 5-second budget.
2. `PdfRenderResult` now allows 0 pages and 0 bytes, the answer for a guide's job that printed nothing.
3. A person whose job is dropped by R2 waits up to 90 seconds, then sees "taking longer than usual"; asking again prints the current guide.
4. An error in this step now stops the later steps of that hour, as an error in any step did before.

**Skills loaded:** none; the brief names none.

### 23-12-2026, seat 5 (lane 577): Integration prep

**Prepared: every part and every journey passed, and nothing is left open.** The merge broke nothing, so no code was changed after it.

**R1 to R7 checked first** against the code and the tests of lane 516: all seven are closed.

**Main taken:** `56f66893a` (pull request #444), as merge commit `e6b4459fc`. `main` has moved since (#446); this entry is for the `main` named here. Only generated files conflicted (`data-dictionary.md`, `erd.md`, the 0414 snapshot, the journal), and they were made again.

**Migrations, now 0415 to 0417** after `main`'s last, 0414 (`sr1_second_factor_at`), each file's SQL byte for byte as before:

| Was | Now |
|---|---|
| 0414 | `0415_fu_retired_files` |
| 0415 | `0416_fu_retired_files_rls` |
| 0416 | `0417_fu_files_original_key` |

fu-field-jobs and fu-finance-speed also carry a migration: whichever merges second is renumbered again. `pnpm db:generate` reported no changes, and `pnpm db:docs` was run.

**Redefinitions checked: none.** The three migrations create two functions (`app.retired_files_due`, `app.retired_files_gone`) and two indexes (`files_retired_kept_idx`, `files_original_key_idx`); no other migration names any of the four. They change no existing function, check, key, policy or trigger. No key is repeated in `en.json`, and none of the slice's new names in the command registry, the exports, the audit labels or the reader's grant list was on `main`.

**On a database made from empty** (the slot's, before the journeys): both indexes and both definers are there, the due definer with the edited order.

**`integrate.sh`, on the merge commit:**

| Part | Verdict line |
|---|---|
| 1 | `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)` |
| 2 | `=== INTEGRATION PARTIAL (unit)` |
| 3 | `=== INTEGRATION PARTIAL (security dbverify)` |
| 4 | `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)` |

- Unit tests: tokens 146, copy-lint 20, ui 110, voice 51, voice-agent 62, contracts 378, db 208, tally-connector 148 and 1 skipped, field 185, domain 4,270, web 1,760 and 1 skipped; none failed.
- Security suite: db 3,556, domain 2,754, web 791 and 3 skipped; none failed.
- Build: 137 pages within the JavaScript budget. Secret scan: 15 commits, no leaks.

**Journeys and Linux pictures**, one run a project with `--update-snapshots=changed` on a fresh database; the comparing run is CI's:

| Project | Journeys | Pictures changed or new |
|---|---|---|
| desktop-light | 417 passed, 2 skipped | 0 |
| desktop-dark | 395 passed, 24 skipped | 0 |
| phone | 396 passed, 23 skipped | 0 |

- No journey failed or was retried, and no picture is new or changed, so there is none to look at and no baseline commit.
- **The four pictures owed by lanes 490 and 516 match their baselines in the Linux image:** the help panel in each project and the tele-caller guide in print. The earlier differences were the VM's own text drawing.
- The skips are the specs' own conditions. The slice's `ocr-trace.spec.ts` runs in desktop-light alone, and passed there. The upload and masking journey of `documents.spec.ts` was skipped in all three projects, since `OCR_LANG_PATH` is not set here: masking itself was not run end to end.
- After the merge commit only this file changed.

## Review

### 22-12-2026, seat 8 (lane 512), Opus 5.6 at high: reviewed at `15960a5a2`

**No critical or high finding; nothing blocks the merge.** One medium and six low. The sweep never deleted a file in use in any case I read or ran.

| # | Severity | Where | What is wrong, and when | Fix | |
|---|---|---|---|---|---|
| R1 | medium | `packages/domain/src/commands/help/request-guide.ts:42-48` | A ready guide is handed back whatever store holds it. When the environment's bucket changes (a restored database, a new `FILES_BUCKET`), `openFile` refuses it as `file_missing` (`apps/web/src/actions/files.ts:130`), the panel hands the same file back at every ask, and a render job of that id prints nothing. Every guide printed before stays unopenable until its words change. On `main` each ask made a new file, so this is new. | Give the command the store's bucket from the server, as it gives the edition, and count as ready only a file in that bucket; another bucket's id counts as used, so the next id is printed. | confirmed, run |
| R2 | low | `apps/web/src/print/documents.ts:268-271` | A job of edition A that runs after edition B was printed stores B's words under A's id, and nothing retires it: B is ready, so B is never printed again. The comment ("its own file goes when the current one is printed") is untrue in that order. If release A comes back, its people get B's words. The builder's "known gap" covers the second half only. | In `roleGuide`, check the target id against the current edition's ids before printing, and finish the job without printing when it is not one; the panel then says it is slow, and the next ask gets the current guide. This closes the known gap too. | confirmed, run |
| R3 | low | `apps/web/src/workers/files/sweep-retired.ts:57-83` | Every run starts at company 1 and with its oldest file, and a refused file goes first again. With slow refusals company 1 used the whole budget in three runs out of three, and company 2's file was never tried. The same holds past 100 files the store keeps refusing in one company. It needs a store that refuses some files and not others; a store that is down for all loses nothing. | Start from a different company each hour, and stop a company after a few refusals. | confirmed, run |
| R4 | low | `packages/db/migrations/0415_fu_retired_files_rls.sql:28-39` | The own-key check looks up `key` alone, which `files_bucket_key_unique (bucket, key)` serves only by reading the whole index: 6 ms a due file. With 200,000 files and 300 due it took 1.9 s, against the report's 168 ms for 100. The `limit` does not bound it, since the sort comes after. The time comes out of the 5-second budget before any deletion, so a large backlog on a large table could delete nothing. Today's handful of proof pages is far from that. | Take the oldest `p_limit` candidates first, or add an index on `key`. | confirmed, run; the outcome at scale is plausible |
| R5 | low | `apps/web/src/app/api/v1/workers/files/sweep/route.ts:73-88` | The new step is last. An error thrown by any earlier step answers 500 and it never runs that hour. The budgets now add up to 50 of the 60 seconds, beside three steps with none (uploads, privacy exports, erased files); a run stopped at 60 seconds loses this step first and records no outcome, so the owner's warning does not count it. | Run it before the import purge, whose budget is the large one, or give the steps one shared deadline. | by reading |
| R6 | low | `apps/web/src/components/help/help-panel.tsx:145-156` | With the panel open on "Your guide is ready", a colleague's print of a changed guide deletes that file at once. "Open guide" then fails, and only that button is shown. Closing and opening the panel clears it. | On a failed opening, go back to "Get your guide". | by reading |
| R7 | low | `docs/05-database.md` §6.10, `docs/06-api.md` (the sweep's row), the comment in `sweep/route.ts:42-45` | They say the sweep takes replaced proof pages; it takes replaced guides too. | Add "or guide" in each. | confirmed |

**Seen, not this slice's:** 206 of the build's 214 trace files list the repository's `.env`, because `packages/db/src/env.ts` names its path. The slice does not touch that file. A hosted build has no `.env` in the documented setup, so nothing is packed today; a build run where one exists would pack it. It deserves a follow-up (`outputFileTracingExcludes`).

**Proved by running** (this branch, a new database on 54332):
- `pnpm test:security`: db 3,555, domain 2,751 and web 755 passed, 3 skipped, as reported. It covers the shared key in another company and another bucket and as an upload's `originalKey`, a refusal then a later success, two people asking at once and two jobs recording at once.
- Unit tests of `apps/web` (`src/print`, `src/help`, `src/screens`, 515), `packages/domain` (`src/audit`, `src/help`, `src/command`, `src/state-machines`, 2,404) and `packages/db` (208): passed. `pnpm copy-lint` clean. `check-doc-links.py`: this run file alone, as reported.
- `pnpm build`, then my own reading of all 214 traces: no listed file missing, none outside the repository; every page and route carries the three fonts and seven guides; the WebAssembly is in the masking route alone (its OCR packages 19.6 MB, the route 78 MB, all traces together 180 MB).
- The OCR worker started from the traced packages alone, copied outside the repository. Each traced OCR file was then left out in turn: 21 are needed on this processor and each absence stopped the start, so the spec's first assertion fails for any of them. It names the other builds one by one.
- R1 to R4, with throwaway scripts kept outside the repository.

**Proved by reading:** both definers (permission, company, `search_path`, grants, the live-file rule); a page still rendering when it is retired (its late bytes go an hour later); bytes deleted but not recorded (deleted again next hour, no harm); a retired id is never printed again, and a returning edition takes the next id and so another key; the store keeps the first bytes under a key and the job records those, so two jobs' sizes and hashes agree; the edition covers the words, template, styles, colours, fonts and print options, not Chromium's own version; log lines hold ids only; the browser cannot send an edition; points 4 and 5 as the brief asks (the privacy guard is `before update` only).

**Not run:** every journey, `help.spec.ts` and `ocr-trace.spec.ts` among them (I read both, and ran the second's checks in my own script); the picture comparisons in the Linux image, still owed as the report says; whole-repository lint and typecheck (the build's own type check passed); `js-budget`; anything on S3 or Amplify.
