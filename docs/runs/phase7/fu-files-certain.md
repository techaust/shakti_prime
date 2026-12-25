# No file without its row, and no row without its file (fu-files-certain)

| | |
|---|---|
| Branch | `fix/fu-files-certain` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): stored papers that name a customer, their retention and an erasure's reach |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026, from the reviews of fu-label-files and fu-small-ones; built on seat 15, Opus 5.6 at high |
| State | done |
| Next step | the review |

## Brief
An erasure, the months a file is kept and the clean start all find a file by its row. A paper in the store with no row is found by none of them, and it names a customer.

1. **The row first, for every paper** (`apps/web/src/workers/pdf/render-job.ts`, `rowFirst`): today only the package labels write their `pending` row before their bytes. Every purpose the app prints does, and so does every other place that puts bytes under a key of its own (list them all: exports, the masked copies, recordings, imports, the salary sheet). One rule, in one place, with a source rule in the tests that names a new `store.put` outside it.
2. **`dropUnrecorded()` holds the row** while it reads it and deletes the bytes, so a second run of the same job cannot record a sheet whose bytes are just going. Try it with two real runs in both orders and in 120 random ones, as the review did: no sheet is ever `ready` with no bytes.
3. **A file the store will not delete:** it is counted and logged today, and the run still says it went well. When one is refused two days after it was due, whoever looks after the system is told once, by company and kind and how many, never by a customer's name, on the notice that exists for the hourly sweep; and again only when it has been well in between. Replaced files, labels, selfies, WhatsApp files, exports, erasures: all of them.
4. **The store's client has a time limit** (`apps/web/src/files/s3-store.ts`): one answer that never comes is a refusal after a stated time and not a held run. Different for a deletion and for a large upload or download; a broken upload leaves nothing under the key.
5. **What lies there already:** a listing of the bucket held against the rows, by the hourly sweep in small steps (say how many a run and how long a whole round takes at 200,000 files), that finds what has no row. Older than two days, it is deleted and counted by kind; younger, left. Nothing is deleted while the rows cannot be read in full, nor in a bucket the environment does not own. Its first round on a new environment only counts.
6. **Two small ones beside it:** the approver's note on a correction of attendance (`hr.regularisation.approve`, `.reject`) is out of the command's answer, as `LeaveDecidedDto` leaves the leave's out; and `app.import_vendors_undo()` refuses a person's voice session (`app.request_is_person()`), with the exception taken out of the sweep's test.

The production bucket's rights are in `infra/aws/files.yaml`: if point 5 needs a right the role has not (`s3:ListBucket`), say so in the report and leave the file as it is; the lead takes it to the owner.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-files-certain <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-files-certain blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 24-12-2026, seat 15: every place that puts bytes under a key
Read on `50bb35da5`. A row stands before the bytes in four of the twelve.

| # | Place | What it stores | Row before the bytes today |
|---|---|---|---|
| 1 | `apps/web/src/workers/pdf/render-job.ts` | every paper the app prints: quote, proforma, purchase order, challan, DISCOM pack, handover kit, proof page, guide, label sheets | only the package labels (`rowFirst`) |
| 2 | `apps/web/src/workers/privacy/export-event.ts` | a person's export | no |
| 3 | `apps/web/src/workers/webhooks/exotel-status.ts` | a call's recording | no |
| 4 | `apps/web/src/workers/webhooks/whatsapp.ts` | a file a customer sent on WhatsApp | no; the bytes are deleted when the attach fails, not when the process dies |
| 5 | `packages/domain/src/documents/take-in.ts` | the masked copy of a paper sent on WhatsApp | no; the same |
| 6 | `packages/domain/src/ai/copilot/summarise-call.ts` | a call's transcript | yes (`calls.transcript.reserve`) |
| 7 | `apps/web/src/actions/salary-sheets.ts` | the month's salary sheet | no |
| 8 | `apps/web/src/workers/files/handle-file-uploaded.ts` | the checked or masked copy, beside its upload | the upload's row stands; it does not name the copy, and an erasure between the two leaves the copy |
| 9 | `apps/web/src/workers/files/mask-pdf-pages.ts` | the masked pages kept between two deliveries | the upload's row stands, as in 8 |
| 10 | `apps/web/src/files/uploads.ts` | a browser's or a phone's own upload (imports, selfies, photos, receipts, vault files), to a signed address | yes (`files.upload.begin`) |
| 11 | `apps/web/src/files/local-route.ts` | the same upload on a developer's machine | yes, as 10 |
| 12 | `tools/load/seed/volume.ts` | the load test's upload | yes, as 10 |

The voice worker, the Tally connector and the scripts reach no file store. `apps/web/src/files/store-writes.test.ts` holds the list: it fails today on 1 to 9 and on any new place.

### 24-12-2026, seat 15: early check
**What was so in the code, point by point (`50bb35da5`)**
1. True. Only a sheet of package labels had its row before its bytes (`rowFirst`), and a transcript its reservation. The table above names the rest.
2. True, and worse than noted: `dropUnrecorded()` read the row in one transaction and deleted after it. Both orders of two real runs, and the first of the 120 random ones, ended with a `ready` sheet and no bytes.
3. True. Every sweep logged and counted a refusal, and the run answered that it went well. Two kinds were never tried again at all: the bytes of an upload the sweep of abandoned uploads refused, and an upload left behind by its checked copy once its event had no delivery left.
4. True. `s3FileStore()` gave its client no time limit; four of the new tests hang until vitest ends them.
5. True. The only listing was WhatsApp's own folder (`runWhatsAppMediaRetention`, behind its switch).
6. The note: true for `hr.regularisation.approve` and `.reject`. `LeaveDecidedDto` itself is not on `main`: it is on `fix/fu-small-ones`; the attendance answer follows its form there and touches none of its files. `app.import_vendors_undo()`: **already mended**, not built again (migration `0463_fu_calls_lists_vendor_archive`, `and not app.request_is_person()`; the exception is gone from `packages/db/tests/security/phase4-sweep.test.ts`, the entry `app.import_vendors_undo`).

**The design**
- **One place:** `packages/domain/src/files/row-first.ts`. `storeRowFirst()` writes the row `pending`, puts the bytes, and has the row made `ready` by a command that asks the store, while it holds the row, whether exactly those bytes are there (`assertBytesStored()`). `storeBeside()` puts a checked copy or a masked page, only under a key the upload's row answers for (`stored-keys.ts`, one list for erasures, sweeps and refusals).
- **A deletion holds the row:** `files.file.drop_bytes`, with the store at hand in the command (`RunOptions.fileStore`, as `fieldCipher`). A run whose bytes were dropped meanwhile finds that out under the row's lock and stores them again.
- **An erasure in between:** a quote's PDF is attached in the transaction that makes it ready, and refused when the customer's erasure mark changed since the quote was read; a recording, a WhatsApp file and a paper's copy take the locks an erasure takes, in its order, and are refused after it.
- **Refusals:** `files.delete_refused_since`, set where bytes become due or at the first refusal, and cleared when they go. Two days old, it is told on `job.failing` for `files-sweep`, once for each company and kind.
- **The round:** ten pages of 1,000 keys an hour against the rows of every company, deleting only what is certain; its state is in `retention_runs`.

**Migrations** (by their numbers then): `0477_fu_files_certain` (two columns on `retention_runs`, one on `files`, an index) and `0478_fu_files_certain_rls` (the definers, a lock for each key taken by a trigger on `files`, one policy). Ten functions of `main` are redefined from their latest text.

**Red first:** `store-writes.test.ts` (nine places), `print-two-runs.test.ts` (all three), `s3-limits.test.ts` (four of seven without the limit), and the attendance answer.

### 25-12-2026, the lead: the early check, read and approved

The row held while its bytes go, and the bytes proved before a row is ready: that is the shape. Go straight on. Three things to show in `done`: the first round on a new environment counts and deletes nothing, seen in a test; a page of the listing that cannot be read ends the round with nothing deleted from it; and in one line whether the role of `infra/aws` may list the bucket as the round needs, read from the file, since the owner sees that one. #490 (with `LeaveDecidedDto`) is on `main` now: take it in at the end.

### 25-12-2026, the lead: one round over the store, and it is yours

`fix/fu-phone-keeps` had built a pass over the keys of printed papers with no row; it takes it out, since your round covers every kind. Read its two suites before yours is done (`packages/db/tests/security/unnamed-files.test.ts`, `apps/web/tests/unnamed-sweep.test.ts` at `c42683dd2`) and take over the cases yours has not: the shape of a key the worker writes, a key that is the original of another file, a key asked again by itself just before it goes, a run out of time that goes on where it stopped, a row in any state. It keeps the other half: photos and signatures that have a row and that no record names, after 60 days.

It also brings a **legal hold**, the flag `files.legal_hold` of a company or the whole group: your round deletes nothing under a hold. Until that branch is on `main`, ask the flag by its name and treat it as off when it does not exist.

### 25-12-2026, seat 15: done
Every point is built but the half of point 6 that was mended already. Skills loaded: none was named by the brief; `add-command` was followed line by line.

**Stands on:** `main` at `f89d5d880` (#492, vs-people), taken in by merge commits, #490, #491 and #494 (fu-erase-own) before it. The migrations are `0479_fu_files_certain` and `0480_fu_files_certain_rls`, after `main`'s 0478, with later journal times. They redefine fourteen functions of `main`, each built from its latest text by a script, and none that #494 defines: `app.attach_call_recording`, `attach_quote_pdf`, `attendance_selfies_due`, `call_recordings_due`, `document_intake_masked`, `due_privacy_exports`, `expire_privacy_exports`, `expired_privacy_export_entities`, `files_guard_update`, `pending_erased_files`, `salary_sheet_attach_file`, `stale_upload_entities`, `voice_notes_due`, `whatsapp_attach_media`. `fix/fu-phone-keeps` is not on `main`: the hold is asked by its flag's name, and is off while no one set it.

**#494 beside this slice:** it stores no file and deletes none itself. Every file an erasure takes, of a customer others share too, is still marked deleted with its bytes due in the one statement of `app.erase_privacy_subject()`, and goes by the erased files' sweep, so nothing passes by the one rule. Two things here had to follow it. (1) A customer others share can be reached by more than one erasure, and their mark keeps the first one's time, so a later one between a quote's reading and its record was not seen: the mark is now a digest of what the paper says of them and of every erasure that reached the customer, the lead or the order it waited for, and it is taken out of the row again in the same transaction. The test failed on the simpler mark first. (2) It locks a shared customer's leads after their people, where a recording's record took the lead first: the two could have stopped each other, so the record now takes the customer first, as every erasure does.

**What the lead asked for**
- **The first round only counts.** `apps/web/tests/stored-round.test.ts`, "only counts the first time, then deletes by kind what no row holds": nine files listed, three with no row, none deleted; the day after, those three go. The same through the route: `apps/web/tests/files-sweep.test.ts`, "holds the store against the rows last of all, and only counts the first time".
- **A page that cannot be listed** ends the round with nothing deleted from it: "of a page the store did not list: the run ends there, and the next asks for it again". The pages before it are kept, and the hour counts as a failed one.
- **The other lane's cases,** read at `c42683dd2` and taken over: the shape of a key as the worker writes it (every kind of file against every ending, `packages/db/tests/security/stored-files.test.ts`), a key that is the original of another file, one whose row stands in another store, a key asked for again just before it goes, a run out of time that goes on where it stopped, at most a thousand keys at a time, and a row in any state. **One of them is answered otherwise on purpose:** there a key whose row was refused or deleted was left; here it goes, since that row says its bytes are gone and no sweep is left for them. A replaced file, one an erasure deleted, and a photo their lane refuses as `file_unused` have a sweep of their own and are left to it.
- **The legal hold:** `app.files_held()` asks the flag `files.legal_hold` by its name, word for word as their migration makes it, so either branch may merge first. The round's shape changed in one thing: it reads who is held at its start, counts their files and asks no deletion of them (`held` in its answer), and the database asks again in the transaction of each deletion, so a hold set while a run goes on keeps what is not gone yet. A key that names no company of ours is never deleted, hold or none. Tests in `stored-round.test.ts`, "under a legal hold": one company, the group with a company's own row off, set while the round runs, and a key of no company. What remains is the instant between that last question and the store's answer, some milliseconds. The other sweeps ask no hold, as before: a retention period or an erasure goes on under one, which their lane and the owner may want to look at.
- **The role's rights, for the owner:** `infra/aws/files.yaml` lets the app's role list the whole bucket by `s3:ListBucketVersions` (`AppFileVersions`, no condition on a prefix) and delete by `s3:DeleteObject` and `s3:DeleteObjectVersion`; the round lists versions, so it needs no right more, and the file is as it was. The role has no `s3:ListBucket`, and S3 then answers a missing file as forbidden (403) and not as missing, so the store now asks for the key's versions before it says that nothing is there.

**What was built, by point**
| Point | What | Where |
|---|---|---|
| 1 | The row first for nine of the twelve writers (1 to 5 and 7 to 9 of the table above, and the transcript, 6, moved onto the same code). Left: the signed uploads (10), their stand-in on a developer's machine (11) and the load test's (12), whose row is there first by another road. The source rule names any new one | `packages/domain/src/files/row-first.ts`, `stored-keys.ts`; `files.file.reserve`, `hr.salary_sheet.file.reserve`, `documents.intake.reserve_copy`; `apps/web/src/files/store-writes.test.ts` |
| 2 | A deletion holds the row; a file is ready only once the store was found to hold its bytes under that hold | `files.file.drop_bytes`, `assertBytesStored()` |
| 3 | The mark of what the store keeps, set in all nine sweeps and by the checks; tried again every hour; told once | `files.delete_refused_since`, `workers/files/refusals.ts`, `refused-notice.ts` |
| 4 | 8 seconds for a question, a page of keys or a deletion; 10 seconds and one for each 800,000 bytes for an upload or a download (25 MB: 43 s); the developer's folder writes a file whole or not at all | `STORE_LIMITS` in `apps/web/src/files/s3-store.ts`, `ports/file-store.ts` |
| 5 | The round: 10 pages of 1,000 keys an hour, so 200,000 files take 20 runs, 20 hours; the next begins 20 hours after | `workers/files/stored-round.ts`, `files.round.record`, `files.unheld.delete` |
| 6 | The approver's note out of `hr.regularisation.approve` and `.reject` (`RegularisationDecidedDto`, as `LeaveDecidedDto`, on `main` since #490). `app.import_vendors_undo()` was mended by `0463` | `packages/contracts/src/hr/attendance-review.ts` |

**Where a process may die, what is left, and what finds it**
| It dies after | What is left | The next delivery | The hourly sweep | An erasure |
|---|---|---|---|---|
| the row | a `pending` row, no bytes | goes on from it | refuses it after a day | a paper's copy: takes the row. The others: nothing of the person is stored |
| the bytes | a `pending` row and its bytes | the store keeps the first bytes, it records those | refuses it after a day and deletes them | a paper's copy: takes both. The others: the record after it is refused and the bytes dropped; if nothing runs any more, the sweep within the day |
| the row made ready | a file its record names, made in one transaction for a quote, a recording, a WhatsApp file, a paper's copy, a transcript, an export and a salary sheet | answers it | its own rule | finds it by its record |
| the sweep's refusal, before its deletion | a refused row, marked | takes it up again (not a sheet of package labels) | deletes them the next hour | as above |
| the checked copy, before the upload goes | two keys, the row in its checks | stores the same copy again | after the refusal | takes every key the row answers for |
A challan, a proforma, a purchase order, a DISCOM pack and a handover kit are attached a step after they are ready, as before: no erasure deletes one (the law keeps them), so none has to find one.

**Tests added:** `print-two-runs` 3 (both orders and 120 random ones; the seed is printed, `TWO_RUNS_SEED` brings it back), `stored-round` 21, `refused-files` 8, `files-sweep` 2, all in `apps/web/tests`; `s3-limits` 7 and `store-writes` 4 in `apps/web/src/files`; `stored-files` 21, a salary sheet's reservation and a waiting guide in `packages/domain/tests/commands`; `stored-files` 12 in `packages/db/tests/security`. **Seen red first:** the three of `print-two-runs`, the source rule, four of `s3-limits` with the limit taken out, the attendance answer, the waiting guide. The others were written with their code.

**Tests changed, none weakened:** the suites that record a file and store none are given a store that holds it (`tests/fixtures/stored-bytes.ts`); a process that dies is now deaf to the store altogether (`label-render`, `copilot-runs`); `files.upload.sweep` answers ids where it answered keys; a sheet the sweep refused is told `rejected` where the reservation threw; the write scan of `shared-writes` knows `ctx.fileStore` is no table.

**Found on the way and mended:** three files the store keeps for good would have stood first in their list every hour, and the limit of three refusals would then have kept every other erased file, export, selfie or recording of the company waiting for ever; the import purge had this already. Those never refused come first now; the test failed before it. And a guide whose page is still being stored counted as printed, and the next person was given another of the edition's few ids (`help.guide.request`).

**Evidence** (`EXPLAIN (ANALYZE)` on the final functions, 200,000 files of four companies in one bucket): `app.stored_keys_standing()` for 1,000 keys 117 ms, 5,801 pages all in memory (194 ms the first time), so ten pages of the listing take 1.2 s of the database's time; `app.stored_key_unheld()` 10 ms; `app.files_refused()` 1.2 ms; `app.stored_round_state()` 0.7 ms. `refusedLeftOvers()`: index scan on `files_delete_refused_idx`, 0.1 ms. The sweep's list of abandoned uploads: index scan on `files_pending_created_idx`, 0.4 ms. The lists in their new order, on what the suites leave: erased files 4 ms, exports 8 ms, selfies 6 ms, recordings 24 ms for 166, voice notes 268 ms for 11, which asks every record that may name a file, as before.

**Checks on the merged code (25-12-2026)**
- typecheck of the four packages, `eslint --max-warnings 0` on every changed file, `format:check`, `copy-lint`, `db:generate` ("No schema changes"), `db:docs` and `machines:docs`: clean. The document links: one bad, `main`'s own (`fu-label-files.md`).
- Unit tests: contracts 392, db 249, domain 4,593, web 4,057 and 1 skipped. Build, and `js-budget`: "Every page is within its budget (153 pages)".
- On the used database: the whole db suite 3,999; the domain's sweeps and the changed command files 826, web's changed and sweeping files 358 passed, 3 skipped and 2 failed, both mended since (one was the fault under "Found on the way"); those touched after that, and by `main`'s last merge, again.
- Journeys, light desktop, on a seeded database, pictures not compared: 111 passed, 1 skipped (`salary-sheet`, `labels`, `print-pdf`, `quotes`, `files`, `help`, `purchase-orders`, `privacy`, `document-collection`, `attendance`, `discom-packs`, `project-handover`, `knowledge`, `imports`). After `main`'s last merge `salary-sheet`, `attendance`, `hr`, `labels`, `quotes` and `files` again: 60 passed. This slice changes no screen.
- **`pnpm test:security` whole, once and unbroken, on an empty database, on `809c16449`** (47 min 46 s, rc 0; only empty commits and this report came after it): db **3,999 passed** (125 files), domain **4,057 passed** (226 files), web **1,068 passed, 3 skipped** (88 files). The three skipped are `main`'s own, in `customer-documents` (2) and `phase4-identity` (1), which this slice does not change. The 120 random orders ran with `TWO_RUNS_SEED=744568600`.

**Decisions the brief left open**
1. The two days of point 3 run from the first refusal, or from when the checks or the sweep of abandoned uploads made the bytes due. The notice is `job.failing` with `job` `files-sweep`, so no new rule is needed in Sentry; it says company, kind and how many.
2. The round trusts a database only once a whole round found at least as many files with a row as without. Below that it goes on counting and logs `files.round_not_trusted`.
3. A bucket is the environment's own when its name is the one `infra/aws/files.yaml` gives (`shakti-prime-<BOS_ENVIRONMENT>-files`).
4. The round only counts the files customers sent on WhatsApp until `WHATSAPP_MEDIA_ORPHAN_SWEEP=on`: that switch is the owner's.
5. A paper the sweep refused is taken up again by a later job, except a sheet of package labels: a purchase order, a guide and a salary sheet have an id worked out from their record, and one lost day would have left them unprintable for good.
6. The worker reads the row of a salary sheet that was never recorded (its place and size), to sweep it; a recorded one stays closed to it.
7. A recording of a dial whose number has left the customer meanwhile is not kept: the platform cannot tell that from an erasure of the person.

**For the lead**
- After a restore of the database, files stored since have no row. The restore runbook now says to delete the past rounds first (`docs/runbooks/incidents.md` §6), so the next only counts.
- The trigger on `files` takes one lock a row until its transaction ends, so a script that writes thousands of files at once must do it in parts.
- A deletion that timed out may still be carried out by S3 a moment later. The row is not held then, so in that moment another run's sheet could lose its bytes; the next opening or delivery would show it. S3 offers no way to take a deletion back.

## Review

### 25-12-2026, seat 5 (lane 1160): the moments and the data
*Under way; the verdict comes first here when it is done. What is proved so far:*

**1. High, ran it: after an erasure a quote's paper still names the erased customer, `ready` and on the quote** (`packages/domain/src/files/row-first.ts`, `storedAs()`; `apps/web/src/workers/pdf/render-job.ts`, `recordedWith`). The first try stores its bytes and the process dies (or its record fails and the store refuses the deletion). The customer is erased: the row is `pending` and no quote names it, so the erasure does not take it. The queue delivers the job again: it reads the erasure's mark as it is now, prints a paper with no name, and `put` keeps the bytes that lie there; `storedAs()` hands those to the record, with the new mark. Seen with the real worker, a real quote and a real erasure, both ways: row `ready`, `quotes.pdf_file_id` set, the bytes hold the old name. Smallest fix: keep the mark of the first reservation in the `pending` row, refuse the record when it is not the mark of now, and take the mark away with the bytes in `files.file.drop_bytes`.

### 25-12-2026, seat 1 (lane 1154)
**Can the listing ever delete a paper somebody still needs? Yes, in one case: the database no longer knows the paper.** After a restore it deletes what was stored since the copy, and following the runbook does not prevent it (finding 1). While the rows are all there I found no way: every order of runs, every misbehaving store and every kind of key I tried left each file with a live row alone.

**The slice may not go to its prep yet.** First mend 1 and 2, the two high ones; 3 and 4 with them, and seat 5's 3. The rest may follow. Severity is mine, worst first.

**1. High, ran it: after a restored database the listing deletes papers somebody still needs, the runbook followed or not** (`app.stored_round_trusted()` in `0480_fu_files_certain_rls.sql`; `trusted()` in `apps/web/src/workers/files/stored-round.ts`; `docs/runbooks/incidents.md` §6). A restore loses the rows of what was stored since the copy; the bytes are then the only trace of those papers, and the round deletes every version of them.
- Past rounds left in place: 20 files with a row, 15 whose rows the restore lost, the last round three days old. The next round trusts it and deletes all 15, with one `info` line.
- Past rounds deleted, as §6 says, after a copy some hours old: the first round counts `recorded` 200, `young` 15 and `unrecorded` nothing, since the lost ones are under two days old. Whoever "looks at the files it counts within the day" is shown none. Two days later all 15 went.
- The rule lets up to half the bucket go (ran: 30 of 60) and never weighs the young (ran: 3 recorded and 40 young; two days later all 40 went).
- *Fix:* (a) weigh the young with the rest, and trust only a round whose files without a row are a handful (say at most 20, or 1 % of those recorded), not half: with the row first there should be next to none; above that delete nothing and tell it on the notice, not in the log alone; (b) keep with each round what a restore changes (`pg_control_system()`'s identifier, `pg_control_checkpoint()`'s timeline and the oid of `public.files`; the owner of the definers may read all three, seen) and start again from a counting round, with nothing deleted for a longer time, when one differs; (c) name the step in DATABASE §10 and the cutover runbook too, which are what is followed then and say nothing of it.

**2. High, ran it: the same finding as seat 5's 1**, found apart from it with the commands alone: the first delivery dies after its bytes, the lead is erased, the second delivery records the first one's bytes. Not told again here.

**3. Medium, ran it: the mark of a refusal stays on a paper that is printed again** (`reserveAgain()` in `packages/domain/src/commands/files/stored-bytes.ts`). The sweep refuses a day-old row and marks it; a later job takes the row up again and makes it `ready`, still marked. It needs no refusal by the store: the job coming between the sweep's command and its deletion is enough. No sweep takes the mark off a `ready` file with no upload beside it, so two days later `app.files_refused()` tells of a file that is well, for good; and as that company and kind then count as told, a true refusal of theirs is never told. *Fix, one line:* `deleteRefusedSince: null` where `reserveAgain()` sets `pending`, as `app.salary_sheet_reserve_file()` does.

**4. Medium, ran it: with a store that does not answer, nobody is told** (`apps/web/src/app/api/v1/workers/files/sweep/route.ts`). Three files of each kind due in each of four companies, each deletion refused after its 8 seconds, the route's own budgets: the replaced files end at 16 s, the uploads at 25, the imports at 57, the calls at 73, the exports at 81, the erased files at 89, the selfies at 97. The route may last 60, so the calls, the exports, an erasure's files, the round and `tellRefusedFiles()`, the last of all, never run, and the run ends with no outcome written. *Fix:* tell first (one read of the database), and give all the sweeps one end together, about 45 seconds after the route began.

**5. The same as seat 5's 6, ran apart from it, one thing more:** while a slow `files.file.drop_bytes` holds the row, whoever else wants it fails after 10 seconds (`lock_timeout`), so an erasure of that customer can be refused beside it. That makes it medium for me. *Fix:* start no deletion after about 8 seconds in all.

**6. The same as seat 5's 4, ran apart from it:** a job delivered again answers `recorded` for a `ready` paper with no bytes. The round could find such rows, but it walks the store and not the rows.

**7. Low, ran it: a strange key of more than 300 letters where an hour's run stops halts the round for good** (`RecordStoredRoundInput.resumeKey`, `.max(300)`): the step cannot be written, and every hour fails at the same place. S3 allows 1,024 bytes. *Fix:* 1,024.

**8. Low, ran it: a legal hold set while the store works does not stop that deletion**, and the moment is up to 8 seconds, not "some milliseconds": the hold was committed and `app.files_held()` said so three seconds before the bytes went. One file at most for each run. *Fix:* say so where the hold is set, or count it as in force a minute later.

**9. Low, ran it: more than about 10,000 new files in one transaction end it with "out of shared memory"** (14,000 did), and the table of locks is everybody's, so other requests of that moment may fail too. The report names the first half only.

**10. Low, looked at and ran, `main`'s own:** `versionsOf()` in `s3-store.ts` reads one page of a key's versions and does not look at `IsTruncated`; where S3 answers fewer than all, a deletion says it is done and versions stay. *Fix:* go on while it is cut.

**11. For the prep, looked at:**
- `main` is at 0489 now (#496), so the two migrations move after it. None of the fourteen functions was redefined there or on `fix/fu-phone-keeps` (`5640f0be3`); a trial merge conflicts in `en.json`, DATABASE, the generated data documents, the journal and its snapshots, and `document-collection.test.ts`.
- `app.files_held()` is the same text on `fix/fu-phone-keeps`. That branch keeps a `file_unused` photo under a hold, but `refusedLeftOvers()` and `holdsNoBytes()` here leave only `file_replaced` alone: a photo of theirs that carries the mark would go by the sweep of left-overs, hold or none. Once both are on `main`, both places must leave `file_unused` too.

**Guards taken out one at a time** in a copy, and the five suites of this slice run on each (`stored-round`, `print-two-runs`, `refused-files`, and `stored-files` in domain and db). A test falls for seventeen of twenty: the key's lock in the deletion and in the trigger, the hold and the group's hold, the two days in the database and in the round, the trust in the deletion and its "more than half", the rows asked again, a row in another store, the original of another file, a short answer, the quote's mark and its customer held, the chat held, the bytes proved, and the row held by `drop_bytes`. **No test falls for three:** the row of the key's id held in `app.stored_key_unheld()` (seat 5 saw it too), the row of the key held there, and the customer held in `app.attach_call_recording()`. The first two stand behind the key's lock, which every reservation takes by its insert, so I know of no way to lose a file without them. `refused-files`, "is marked by the sweep of its kind", also failed once with an unrelated guard out and passed in the runs after; the database then held left-over files of my own.

**What held, ran:**
- *A store that lists wrongly* (a page twice, reversed, each key twice, an empty page in the middle, the same mark for ever, an end too early, no valid date, a date of 1970): no file with a row went. With the same mark for ever the round never ends, and nothing says so.
- *The stand-in S3 server*, with old versions, delete marks, a missing file answered as forbidden and odd names, at pages of 1, 2, 3, 7 and 1,000: no file with a row went, the young one and the four strange ones stayed. An upload or a deletion that was carried out and never answered: the next try stored the file and left it whole. A deletion refused inside a good answer is counted as refused.
- *Orders:* 40 times two rounds beside four writers of the same keys, and 600 times (seeds 20261225, 7 and 99, 200 each) three prints of one paper beside the day-old sweep and the listing's deletion, over a store that fails, does the work and says it failed, or says "stored" and holds nothing: no `ready` paper without its own bytes, no deadlock.
- *The clock:* a key 1.5 seconds short of two days stays with the app's clock a month ahead.
- *The rights:* every new definer has an empty `search_path` and is closed to `public` and the reporter; `files.process` is held by `system:workers` alone; the listing refuses to answer where row security would hide a row.
- *The fourteen functions* differ from `main`'s latest text only as the report says (each compared line by line by script).
- *The tests changed* are none weaker for what they prove; the two that lost a line (`mask-pdf-pages`, `package-label-files`) have the case elsewhere or a stricter one.

**Not checked:** no journey was run; this slice changes no spec and no screen. The whole security suite was not run again. Two guards of the round (a bucket not owned, the hold read at its start) were left in when I stopped, as the shared lock was taken; both have a test of their own. A real restore was not made: the rows were deleted to stand for one. The time limits on a real line were not measured: by the numbers, a good transfer slower than 800 KB a second is cut (25 MB after 43 seconds), and it leaves a `pending` row and nothing under the key.
