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

### 25-12-2026, 17:56, the lead: seat 5's review ruled, and seat 1's first finding

Over a thousand deaths, races and failing stores, run and not reasoned: this is what a Tier A review looks like. The promise holds but for these. Fix round for seat 15, who built it; what seat 1 still finds joins it.

1. **Seat 5's 1 and 2 (one mend):** the mark of the first reservation is kept in the `pending` row, and the record is refused when it is not the mark of now. Bytes that lie there and are not the ones just made are dropped under their row, and the paper stores its own; the counts of an export are those of the archive that is stored. Every paper whose content may change between two tries, not only these two: go through the nine places of the table.
2. **3, 4, 5, 6, 7, 9** as seat 5 wrote their smallest mends. For 5 the file's row is held and nothing else while the store is asked, in all four places.
3. **8:** a case for each of the six, the owner's WhatsApp switch first, and the ninth (the customer before the call).
4. **Seat 1's 1, high: a database that was put back is older than the store.** A runbook's line is not enough to stand between that and people's papers. (a) Each whole round leaves its number and day in the store, under a key of its own; a round that finds there a later one than its own database knows **deletes nothing, says so once to the Executives and to Sentry, and waits** until a person presses that it may go on (people only, an Executive, with a reason, in the activity log; the smallest place for it). (b) Whatever the reason, a round that would take more than 50 files or more than 1 in 100 of those it has counted, the young ones weighed too, stops and says so in the same way. Both held by seat 1's own two trials.
5. The pace (60 files in a run) is right: slow is safe here. The document says 20 hours for the listing and what a deletion adds.

Then take `origin/join/two` in by one merge commit (your migrations behind its last; `0489` guards every new row of a customer's paper: a refusal there ends as a moved document, and is not tried for ever), the suites on a fresh database of your slot. `report: fu-files-certain fixes`; seat 5 looks at 1 to 4 once more, seat 1 at point 4. `fix/fu-hold-stops` waits for this one.

### 25-12-2026, 18:22, the lead: seat 1's review ruled, into the same round

Two reviewers, apart from each other, found the same high fault: that settles it. For seat 15, beside the ruling on seat 5's:

1. **1, a database that was put back:** point 4 of the first ruling stands, with seat 1's (b) as the way to know it: what a restore changes (the system's identifier, the timeline, the oid of `public.files`) is kept with each round, **beside** the mark in the store. When one differs the round deletes nothing and waits for a person. The young ones are weighed. The limit: 20 files or 1 in 100 of those recorded, whichever is less (it takes the place of my 50). It is told on the notice, never in the log alone. (c) DATABASE §10 and the cutover runbook name the step.
2. **3, 4, 7, 10** as seat 1 wrote them. 4: tell first, and one end for all the sweeps, 45 seconds after the route began; what did not get its turn comes first in the next hour.
3. **5** with seat 5's 6: no deletion is started after 8 seconds in all, so nobody waits 10 seconds for the row; an erasure beside a slow store goes through.
4. **8:** no wait; the page where a hold is set says that a deletion under way at that moment may still finish (`fix/fu-hold-stops` has the page). **9:** the runbook's line. **6** is seat 5's 4.
5. **11:** `file_unused` is left alone in both places, with a test, whichever of the branches comes first.

### 25-12-2026, seat 15: the fix round (lane 1183)
**Done.** Everything of the two rulings is built, with `origin/join/two` as it stood at the close of 25-12-2026 (`b80598ef2`) merged in (`8f3c6a717`).

**The whole security suite, on `0ff4e31fd`, once, on an empty database: green** (`pnpm test:security --continue`, exit code 0).

| Suite | Files | Passed | Skipped |
|---|---|---|---|
| db | 134 | 4,145 | 0 |
| domain | 285 | 5,669 | 0 |
| web | 101 | 1,354 | 3 |

`print-two-runs` drew the seed `TWO_RUNS_SEED=785547423`. Only this file changed after `0ff4e31fd`.

**The first whole run was red**, on `8049c3a03`: the db suite failed in three files, and domain and web did not start. Two were lists to fill in (`retention-contact`, `right-deciders`). The third, `shared-writes`, showed a gap: `app.release_stored_round()` asked for the right and not for every company, which only the command did; it asks now, with a case. Domain and web were then run by themselves on the used database (`71a8f0fd8`): web green, domain with five failures.
- Two were this slice's: the runner of the erasure suites had no store at hand for a new suite of `join/two`, and the commands' list lacked `files.round.release`.
- `press-outcome` (line 83) asks for the outcome right after it lets the open transaction go, and before it waits for it to end, so now and then it still reads `running`: the test's own race.
- `claim-work` (line 437) forbids `7654` in what it reads and met the random number 276545 of another suite's fixture. Its search case (line 374) failed only on the used database; the cause was not looked for.
- `reports-margins-export` (line 290) counted one event of somebody else since the file began; whose was not found, as the database has been emptied since.
None of these three files is this slice's, none was changed, and all passed in the whole run above.

**One unit test fails, and not by this slice:** `apps/web/src/screens/ask-start.test.ts` expects `leadsByStage` among the questions Ask offers. It and `ask-start.ts` are the same on `join/two` (`b80598ef2`).

Each mend had a test that failed before it, unless said otherwise.

| Finding | Mend | Where |
|---|---|---|
| Seat 5's 1 and 2, seat 1's 2 | A try never records another try's bytes: it has them dropped under the row and stores its own. The mark of the first reservation stays in the `pending` row, goes with the bytes, and a record with another mark is refused. An export's counts are those of its own archive | `files/row-first.ts`, `record-rendered.ts`, `stored-bytes.ts` |
| Point 4 (seat 1's 1) | What a restore changes is kept with every step of a round, and each whole round leaves its number and day in the store (`stored-files-round/<number>.json`). When either says the database is an older one, or a round would take more than 20 files or 1 in 100 (the young weighed), nothing is deleted until an Executive lets it go on, with a reason, for the number of files shown. Notice `stored_files_stopped` once, alert once; the rounds go on counting so the page can say how many | `0527`, `0528`, `workers/files/stored-round.ts`, `commands/files/stored-round.ts`, `components/files/stored-files-stop.tsx` on Settings › Is everything working? |
| Seat 5's 3 | A row refused for good is marked, so a late upload goes with the next hour | `files.file.drop_bytes` |
| Seat 5's 4 (seat 1's 6), seat 1's 3 | After a deletion the store did not answer, the next try waits a minute; then the mark goes. A `ready` paper with no bytes is printed again | `stored-bytes.ts`, `record-rendered.ts`, `render-job.ts` |
| Seat 5's 5 | The store is asked while the file's row alone is held: quote, recording, transcript, WhatsApp, paper copy. The paper copy then takes its document without waiting, since an erasure takes the two the other way round | the attach commands, `app.document_intake_masked()` |
| Seat 5's 6, seat 1's 5 | A deletion holds its row for 8 seconds at most, whatever the store does | `files.file.drop_bytes` |
| Seat 5's 7 | A refused file is given to no message | `messaging.media.attach` |
| Seat 5's 8 | A case for each of the six rules, and for the customer before the call. Each rule was taken out once and its case fell | `stored-round`, `stored-files` (domain and db) |
| Seat 5's 9, seat 1's 4 | Told first; one end for all sweeps, 45 seconds after the route began; what had no turn, or less than its time, comes first the next hour. A week without a whole round fails the hour | `workers/files/sweep-hour.ts`, the sweep's route |
| Seat 1's 7, 10 | A key of up to 1,024 characters; every page of a key's versions | contracts, `s3-store.ts` |
| Seat 1's 9, 11 | DATABASE §7; `file_unused` left alone in both places, with a test | `FILES_WITH_OWN_SWEEP` |
| 0489's guard | A paper copy it refuses ends as `moved` and is not delivered for ever | `documents/take-in.ts` |

**The nine places, whose content may change between two tries:** a printed paper, an export and a recording have a fixed file id, so they drop another try's bytes and store their own. The WhatsApp file, the paper copy and the transcript have a new id each try, so nothing of another lies there. The checked copy is replaced under the upload's row (`checkedCopy`), and `files.file.mark_ready` asks the store too: before, a second delivery could record a copy it had not stored (seen). The masked pages were replaced already. The salary sheet is made of the version's frozen lines and nobody there may delete, so it records what lies there.

**Decided on the way**
1. A stop is a row of `retention_runs` (`stored-files-stop`), so there is no new table; who let it go on, and why, is in the activity log.
2. The word is refused until the files are counted, when the count has changed since the page was read, and from an Executive who does not act for every company.
3. A store with fewer than 100 recorded files stops at the first file without a record: 1 in 100 of them is none.
4. Files a legal hold keeps, and WhatsApp files while their switch is off, are not weighed: a round would not take them.
5. A failover of the database also counts as another database (its timeline changes), so it stops the rounds until someone has looked.
6. After a restore the past rounds are left in place; the older line of `incidents.md` §6 said to delete them.

**The other checks, on `8f3c6a717`** (after it, for what changed: typecheck of db and domain, eslint on `packages/db` and the domain's tests, the unit tests of db and the format, all clean)**:** typecheck of contracts, db, domain and web clean; eslint on contracts, domain, db and web clean; format and copy-lint clean; `db:generate` finds nothing, `db:docs` and `machines:docs` written; build, and every one of 201 pages within its budget. Unit tests: contracts 408, db 259, domain 4,948, ui 313, web 6,706 passed, 1 skipped and **1 failed**: `apps/web/src/screens/ask-start.test.ts` (*leadsByStage*), whose two files are the same on `join/two`, so it fails there too; not touched. Suites on 54332: `tests/security` of domain and the changed command files 526; the changed web suites 200 on the merge before. The panel was driven once in Chromium at desktop and phone width by a journey I did not keep (36 passed each, axe and the buttons' alignment with it): no journey of the repository writes to the database, and a seeded stop would stand in the page's pictures.
**`EXPLAIN (ANALYZE)`** over 9,000 kept runs: `app.stored_round_state()` 10 ms, `app.stored_round_check()` 5 ms, `app.stored_round_stopped()` 0.3 ms, `app.notice_round_stopped()` 0.4 ms.

**Not certain:** a real restore was not made; what one changes was put into the rows by hand, and the rows deleted. A deletion that S3 carries out within the moment between another run's record and the mark leaves a `ready` paper with no bytes; the next delivery of its job prints it again.
**Left for others:** the sentence on the page where a hold is set (`fix/fu-hold-stops`).

## Review

### 25-12-2026, seat 5 (lane 1160): the moments and the data
**Verdict: not yet: one high finding holds the merge (1, a quote's paper that names a customer after their erasure); everything else keeps its promise, no file with a live row was ever deleted, and no row stood `ready` without its bytes but in the one case the builder names.**

Findings 2 to 4 are medium, 5 to 9 low. After a restored database the listing deletes what the copy did not know: as seat 1's 1, and not written again; what this lane adds is the pace: at 100 ms a deletion some 60 files an hour go, so there are hours to stop it, if someone is told.

**1. High, ran it: after an erasure a quote's paper still names the erased customer, `ready` and on the quote** (`packages/domain/src/files/row-first.ts`, `storedAs()`; `apps/web/src/workers/pdf/render-job.ts`, `recordedWith`). The first try stores its bytes and the process dies (or its record fails and the store refuses the deletion). The customer is erased: the row is `pending` and no quote names it, so the erasure does not take it. The queue delivers the job again: it reads the erasure's mark as it is now, prints a paper with no name, and `put` keeps the bytes that lie there; `storedAs()` hands those to the record, with the new mark. Seen with the real worker, a real quote and a real erasure, both ways: row `ready`, `quotes.pdf_file_id` set, the bytes hold the old name. Smallest fix: keep the mark of the first reservation in the `pending` row, refuse the record when it is not the mark of now, and take the mark away with the bytes in `files.file.drop_bytes`.

**2. Medium, ran it: an export delivered again records bytes it did not make, with the counts of those it did** (`storedAs()` again; `apps/web/src/workers/privacy/export-event.ts`, `record`). The first try stores its archive and dies, the person is erased, the second try builds a smaller archive (one person and one lead, no phone and no customer record) and records the first one's 1,172 bytes, customer records and phone numbers in it, with `export_counts` of the second (749 bytes, two parts). The request says two parts and the archive holds four; after an erasure it is also what the erasure took. Smallest fix, one for 1 and 2: when the bytes that lie there are not the ones just made, a paper whose content may have changed drops them under its row and stores its own.

**The deaths at every step, ran.** The real worker is stopped before and after each call of the store or the database, the calls inside a command's transaction among them, each on a customer, a record and a store of its own; then it is delivered again, or only swept a day and two later, or erased and delivered, or erased and swept, or listed by the round.

| Place of the builder's table | Steps | Deaths tried | What was wrong |
|---|---|---|---|
| 1, a quote | 9 | 90 | finding 1, at the six deaths between the bytes and the end of the record |
| 2, an export | 7 | 70 | finding 2 |
| 3, a recording | 7 | 70 | nothing |
| 4, a WhatsApp photo | 9 | 90 | nothing |
| 5, a paper's masked copy | 15 | 90 | nothing (no erasure tried here; the builder's test has it) |
| 6, a transcript | 23 | 138 | nothing (no erasure tried) |
| 7, a salary sheet | 5 | 30 | nothing |
| 8, a checked photo | 9 | 54 | nothing |
| 9, the masked pages of a PDF of two pages | 21 | 126 | nothing |

In none of them was a row left `ready` with no bytes or with others than it names, nor bytes with no row; what lay under a `pending` or refused row was gone after the sweeps. Two things the builder's table does not say: a file whose checks never come again (its event is a dead letter) stays `scanning` or `not_scanned` for good with its upload, and its checked copy beside it, and no sweep or round ever takes it (as on `main`; its row holds it, so an erasure finds it); and an export already recorded stays open for its days after the person is erased, as on `main`.

**3. Medium, ran it: a WhatsApp file whose upload lands after its time limit is found by nobody** (`packages/domain/src/commands/files/stored-bytes.ts`, `dropFileBytes` with `forGood`: `deleteRefusedSince: null`; the round's `countOnly` in `stored-round.ts`). The upload is ended at its limit, the drop finds nothing under the key, refuses the row and leaves no mark; then the store finishes the upload. The row says refused, the sweep of left-overs looks for marks only, and the round only counts this kind while `WHATSAPP_MEDIA_ORPHAN_SWEEP` is off, which it is everywhere. Ran: the photo, unmasked, still lies there after an erasure of its sender, 30 days of sweeps and ten rounds. A paper's copy, a recording and a transcript in the same case are found by the round two to three days later, and until then an erasure misses them. Smallest fix, one line: when `forGood` refuses the row, set the mark to now instead of clearing it; the next hour's sweep then deletes the key once more and takes the mark away.

**4. Medium, ran it: a `ready` paper with no bytes stays so for good.** The builder names the case (a deletion ended at its limit that the store still carries out, after another run recorded the sheet) and says the next opening or delivery shows it. A delivery does not: `recorded()` in `render-job.ts` reads the missing bytes as one page and answers the file as done (ran: 0 prints, row `ready`, nothing in the store, the quote names it). A quote can be printed afresh; a purchase order, a guide or whatever has a file id worked out from its record cannot. No notice tells it either. Smallest fix: `files.file.drop_bytes` failed means the bytes may still go, so mark the row then (`files.file.record_refused` in `dropFailed`) and let the record wait while the mark is younger than a minute; and let `recorded()` take a `ready` row with no bytes up again.

**5. Low, ran it: the customer and the quote are held while the store is asked.** `finish()` in `record-rendered.ts` attaches the quote first and asks the store after it, in one transaction: with an answer after 7.9 s, a change of the customer waited 7,937 ms and one of the quote 7,926 ms (a new lead 143 ms). The same order stands in `calls.recording.attach` (customer, person, call), `messaging.media.attach` (chat) and `documents.intake.mask`. The file's own row must be held, the others need not. Smallest fix for the quote: the two calls in the other order, `assertBytesStored()` before the attach; the row is held by then. The other way round, beside a write that holds the customer for 13 s, the print is refused at the 10 s of `lock_timeout`, drops its bytes and is delivered again: nothing is lost.

**6. Low, ran it: a slow deletion of many keys is cut at 30 seconds.** `files.file.drop_bytes` deletes every key of a file in one transaction with no word to the database between them; each has 8 seconds, and Postgres ends an idle transaction at 30. Twelve keys at 3.5 s each: ended after 30,243 ms with eight gone, the mark kept, so the next hour finishes it. A PDF of 12 masked pages has 26 keys. Smallest fix: `select 1` in the loop, or no more keys once 20 seconds have gone.

**A store that fails, ran:** at each call of the store in turn it refuses, loses its answer, or does the work late (before the next delivery, or after the day's sweep), then the job comes again or only the sweeps do. Paper copy 20, transcript 20, recording 16, WhatsApp 16, export 16, checked photo 28, salary sheet 16, the PDF's pages 136 and a quote 16 cases: none ended with a `ready` row without its bytes. In eighteen of them only the round found what was left: always an upload that landed after its limit (finding 3).

**Every place that names a stored file, from the schema and the rows by script, not from the builder's list:** 27 foreign keys to `files`, two ids without one (`privacy_requests.export_requested_file_id`, `qc_inspections.photo_file_ids`), and a key itself only in `files.key` and `files.scan_result` (`originalKey`); the trail's copies in `audit_logs.input_json` open nothing. Every text, `jsonb`, `uuid` and array column of every table was searched for a key and for a file's id over 2,277 files of nine kinds. `app.stored_keys_standing()` asks both places, and by the id in the key as well. No record holds a key of its own, so no file with a live row goes by a key the function does not ask for.

**7. Low, ran it: a WhatsApp file whose row was refused is still given to its message** (`packages/domain/src/commands/messaging/platform.ts`, `messaging.media.attach`). The command turns away a row of another file or a deleted one, not a refused one: the message then names a file that is `rejected`, the store is not asked, and its unmasked bytes lie there (as in 3, the round only counts them). It takes a run that stops for a day between its row and its record, so it is a gap in the rule more than a thing that will happen. Smallest fix: `existing.status === 'rejected'` beside `existing.deletedAt !== null`, as `calls.recording.attach` has it.

**Two at once, ran:** one delivery stands before each of its steps in turn, and beside it runs, from start to end, the same job; the same job whose record fails and drops the bytes; the sweep a day later; the round over bytes five days old; an erasure; an erasure and the sweeps. Where the second must wait for the first it did, and nobody was left in a deadlock. Paper copy 60, transcript 92, recording 42, WhatsApp 54, export 42, checked photo 36, salary sheet 20 cases: no `ready` row without its bytes and none with others. Wrong was only finding 7 (once), and what stands on `main` already: a message that reaches us after its sender was erased begins a new chat with its photo, and an export stays open for its days.

The pages of a PDF, 116 cases, and a quote, 54, the same way: none wrong. 516 pairs in all.

**8. Low, ran it: rules no test holds.** 25 rules were taken out one at a time in a copy outside this branch, each with the suites of this slice that touch it (not the whole suite); 16 were seen, nine were not. Two of the nine are a second guard of what another line guards too (the row held by its id, the bytes an erasure has still to delete asked by key). The six that want a case:
| Rule taken out | Where |
|---|---|
| WhatsApp files are only counted while their switch is off: `roundStep()` may delete them and the suites of this slice stay green | `stored-round.ts`, `countOnly` |
| the round's ten seconds, by which it leaves the notice after it its time | `stored-round.ts`, `budgetMs` in `roundStep()` |
| the age by the earlier of two clocks | `stored-round.ts`, `before` |
| the record compares the SHA-256, not the size alone | `row-first.ts`, `assertBytesStored()` |
| an export only being made is no export to remove | `app.due_privacy_exports()`, `status = 'ready'` |
| a file's day counts from its latest try | `app.stale_upload_entities()`, `reservedAt` |

The first is the owner's switch and the one to write before the merge. The ninth: that the recording takes the customer before the call, which stands there against a deadlock.

**The plans, ran on 200,000 rows of one year in one bucket** (11 kinds, four companies at 40, 30, 20 and 10 %, 1.5 % refused, 0.5 % waiting, 3 % deleted, some with bytes due), `EXPLAIN (ANALYZE, BUFFERS)`, times with a round running beside: `app.stored_keys_standing()` for 1,000 keys 220 ms and 4,628 pages, all from memory; `app.stored_key_unheld()` 6 ms; `app.stored_round_state()` 8 ms over 4,827 runs kept; `app.files_refused()` 8 ms; `app.stale_upload_entities()` 7 ms; `app.expired_privacy_export_entities()` 40 ms; `app.due_privacy_exports()` 4 ms; `app.pending_erased_files()` 4 ms; `app.attendance_selfies_due()` 89 ms; `app.call_recordings_due()` 118 ms and 70,000 pages for 500 of 22,000; `app.voice_notes_due()` 40 ms; `app.retired_files_due()` 3 ms; `app.package_labels_due()` 26 ms. A whole round over 194,862 keys with 300 ms for each page of the store: 20 runs, the longest 5.8 s, as the builder says. No live key went.

The round that deletes: about 60 files in each run of ten seconds (median 60.5, most 62), so 3,000 files with no row take some 50 hours beside the 20 of the listing; "a whole round takes 20 hours" holds for a store with few of them.

**The round killed at every step, ran:** 24 deaths in a round of two pages with files to keep and files to delete in two companies. Each time the next runs finished it, every file with a row was there and every one without was gone. Its position is written once, at the end of a run, so a run that dies is done again from where it began and its counts miss what it had deleted; the trail has each deletion.

**9. Low, read: a round that never gets its turn tells nobody.** The steps before it may take 67 seconds by their own budgets and the round starts nothing after 48, so with a long import purge each hour `roundStep()` answers `no_time`, which is neither logged nor counted, and no whole round ends (`stored-round.ts`, `roundStep()`; `files/sweep/route.ts`). Smallest fix: one log line at `warn`, and the hour failed when the last whole round is older than a week.

**The locks on `files`, ran.** An import of thousands of rows writes one row there and the round holds one key and one row, for one deletion (8 seconds at most), so neither stands in the other's way; what a slow store holds is in 5. No order of locks makes a circle: whoever writes a row takes the key first and then the row, and so does the round. The new trigger keeps a lock for each row until its transaction ends: 5,000 files in one transaction went, 20,000 ended in `out of shared memory`, which stops other sessions for that moment too. No command of the product writes more than one file at a time; a script must do it in parts, as the builder says.

**Read and found sound.** The fourteen functions redefined, each against its latest text on `main` (`e9314a9c3`): nothing of `main` is lost, and each new or redefined definer has its guard, its company filter, an empty `search_path` and its revokes and grants, asked of the database itself (`app.files_held()` and `app.stored_key_form()` are no role's). The worker sees an unrecorded salary sheet alone. No legal hold is on `main`; the round asks the flag, and the other sweeps, the WhatsApp one included, do not.

**For the prep, by name only.** The numbers 0479 and 0480 are taken on `main` (`0479_fu_person_leaves`, up to 0489) and on `join/two` (up to 0503). None of those redefines one of the fourteen. `0489_fu_joined_retention_rls` puts a guard of its own on every new row of a customer's paper, so `app.document_intake_reserve()` can now be refused for a customer the retention rule reached (to be seen that this ends as a moved document and is not tried for ever). The retention rule keeps a customer who has a quote, so finding 1 stays the erasure's alone.

**Not checked:** a real S3 (its answers are stood in for), Postgres on a hosted plan's speed, and the papers attached a step after they are ready (proforma, challan, purchase order, DISCOM pack, handover kit), whose steps are the quote's and were read only.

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
