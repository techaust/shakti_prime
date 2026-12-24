# No file without its row, and no row without its file (fu-files-certain)

| | |
|---|---|
| Branch | `fix/fu-files-certain` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): stored papers that name a customer, their retention and an erasure's reach |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026, from the reviews of fu-label-files and fu-small-ones; built on seat 15, Opus 5.6 at high |
| State | building |
| Next step | the build, then the review |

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

**Migrations:** `0477_fu_files_certain` (two columns on `retention_runs`, one on `files`, an index) and `0478_fu_files_certain_rls` (the definers, a lock for each key taken by a trigger on `files`, one policy). Eight functions of `main` are redefined from their latest text.

**Red first:** `store-writes.test.ts` (nine places), `print-two-runs.test.ts` (all three), `s3-limits.test.ts` (four of seven without the limit), and the attendance answer.

### 25-12-2026, the lead: the early check, read and approved

The row held while its bytes go, and the bytes proved before a row is ready: that is the shape. Go straight on. Three things to show in `done`: the first round on a new environment counts and deletes nothing, seen in a test; a page of the listing that cannot be read ends the round with nothing deleted from it; and in one line whether the role of `infra/aws` may list the bucket as the round needs, read from the file, since the owner sees that one. #490 (with `LeaveDecidedDto`) is on `main` now: take it in at the end.

### 25-12-2026, the lead: one round over the store, and it is yours

`fix/fu-phone-keeps` had built a pass over the keys of printed papers with no row; it takes it out, since your round covers every kind. Read its two suites before yours is done (`packages/db/tests/security/unnamed-files.test.ts`, `apps/web/tests/unnamed-sweep.test.ts` at `c42683dd2`) and take over the cases yours has not: the shape of a key the worker writes, a key that is the original of another file, a key asked again by itself just before it goes, a run out of time that goes on where it stopped, a row in any state. It keeps the other half: photos and signatures that have a row and that no record names, after 60 days.

It also brings a **legal hold**, the flag `files.legal_hold` of a company or the whole group: your round deletes nothing under a hold. Until that branch is on `main`, ask the flag by its name and treat it as off when it does not exist.

## Review
