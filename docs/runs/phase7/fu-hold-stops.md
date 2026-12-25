# fu-hold-stops: a legal hold stops every automatic clean-up

**Branch:** `fix/fu-hold-stops`, from `join/two`. **Tier A** (retention and an erasure's reach), two reviews. **Model:** Opus 5.6 at high.

## Why
`fix/fu-files-certain` brings a legal hold for a company or the whole group (the flag `files.legal_hold`, read by `app.files_held()`), and it stops only that branch's own round. The clean-up at 24 months and every other sweep go on under it.

## The owner's decision, 25-12-2026
A legal hold stops **every automatic clean-up** of the company or the group it is set for, and **never an erasure a customer asked for**.

## What to do
1. **The list first:** every job, definer and sweep that deletes, clears or empties anything by itself, with what it takes, after how long and for which company (customers and chats at 24 months, recordings, selfies, exports, traces, asked questions, refused and abandoned uploads, webhook deliveries, outbox partitions, sign-in records, import files and what else is there). For each: stops under a hold, or not, and why. What only lives for minutes or holds a secret (a session, a one-time code, an idempotency key) is not evidence and goes on; say each.
2. **One question, asked in one place** by all of them, in the same transaction as the deletion, so that a hold set while a run goes on counts at once. Nothing under a hold is lost, and once it is lifted the next run takes what is due.
3. An erasure that a customer asked for runs under a hold as it does today, and the case's page says that a hold is on, so that whoever decides knows it.
4. **Who sets it:** an Executive, with a reason, in the activity log. If it has no place on a screen today, say in the report where it would stand; the smallest one is enough.
5. A new sweep that does not ask the question fails a test.

## Done when
- `report: fu-hold-stops early check` with the list, before the build. The lead answers it: **wait for that answer.** `fix/fu-files-certain` and `fix/fu-erase-assistants` come to `join/two` first.
- For each sweep: held, not held, held for the other company, held for the group, set and lifted in the middle of a run.

## Report

### 25-12-2026, in the cloud (seat 7, lane 1164): early check, the list alone

Nothing is built: no code, no migration, no test. Read at `16f265f16` (on `join/two` `a3c1713ba`). The one thing run on the database (54332) is `pnpm db:migrate` ("db: migrations applied", 504 migrations); after it only the catalogue was read. No lint, typecheck or suite ran, as none was due. Costs below are reasoned, not measured.

**In short**
- On `main`'s line today **no clean-up asks the hold**, and **no screen sets one**. `app.files_held()` exists only on two unmerged branches, for two file passes.
- **17 clean-ups take something that could be evidence**: 4 nightly in the database, 1 each minute (webhooks), 3 in the nightly lead clean-up, 9 in the hourly files sweep. I recommend that **14 stop and 3 go on** (8, 11 and 15 below). On unmerged branches two more ask already, and a third (chats with no customer) should.
- The files sweeps delete the bytes **before** the transaction that records it, so asking in the database alone would be too late: their order must change.
- The clean-up and an asked erasure leave a file's bytes to the same later step with the same mark. Without a new mark the hold either stops an asked erasure's bytes or lets the clean-up's go.
- Decisions wanted from the lead: the 14 questions at the end. Five of them are the owner's or the lawyer's.

#### How the list was looked for
1. `pg_proc` after the migration: all 788 functions and procedures of `app`, comments taken out. 34 hold a `delete`, `truncate` or `detach`, 37 set a column to null or empty in an `update`, 13 mark a file or record deleted or strip a key; 74 together, each placed below or in the last two groups. No function outside `app` (extensions' own aside) deletes.
2. Dynamic SQL (`execute`), triggers, and foreign keys that cascade or set null.
3. `cron.job` in the database and `cron.schedule` in the migrations.
4. `JOB_SCHEDULES` and every one of the 27 worker routes under `apps/web/src/app/api/v1/workers`.
5. Columns that name an expiry, a deletion or something pending, and who reads them.
6. The source: every `.delete(`, `store.delete`, S3 delete and file removal in `packages` and `apps`; every period in `WORKSHOP_DEFAULTS`; every expiry given to Redis.
7. The field app, the Tally connector, the voice worker, and the lifecycle rules in `infra/aws`.
8. BLUEPRINT §7.9, DATABASE §7 and the public privacy notice, for periods with no job yet.
9. Every `fix/`, `feat/`, `join/`, `review/` and `rescue/` branch: migrations not in this tree, and the code of the 18 active ones, by `git show`.

#### The list: clean-ups that take evidence
"Asks" is today's answer; "place" is the smallest place to ask.

**A. In the database, all companies in one transaction each: 1 to 4 by pg_cron as the owner role, 5 by a worker's command (`webhooks.inbox.sweep`)**

| # | Job, UTC | Takes | After, by which setting | Company | Asks | Should stop | Place |
|---|---|---|---|---|---|---|---|
| 1 | `agent-run-traces-purge` 02:55 | `agent_run_traces` rows | 30 days, `retention.agentTraceDays` | row's own | no | yes: what an assistant was sent and answered | `app.purge_agent_run_traces()` |
| 2 | `ask-conversations-purge` 02:50 | `ask_messages`, `ask_conversations` | 90 days unused, `retention.askDays` | `entity_ids`, several | no | yes: a person's words; held when any of its companies is | `app.purge_ask_conversations()` |
| 3 | `chief-briefings-purge` 02:10 | `chief_briefings` rows | 90 days, `retention.chiefBriefingDays` | row's own | no | yes | `app.purge_chief_briefings()` |
| 4 | `outbox-events-purge` 02:45 | published `outbox_events` | 30 days, written in the SQL | row's own | no | yes: what the system sent, and when | `app.purge_outbox_events()`, in its second transaction, before the delete |
| 5 | `webhook-sweep`, a worker, every minute | the payload, then the `webhook_inbox` row | 30 days after processing, 90 after arrival (`webhookPayloadDays`, `webhookRowDays`) | may be none | no | yes: the message as it came in | `app.webhook_purge()` |

The outbox is not partitioned, as the brief supposes: it is a plain delete.

**B. Nightly at 22:30 UTC, `/api/v1/workers/crm/anonymise`, as `system:workers`, company by company**

| # | Step | Takes | After, by which setting | Asks | Should stop | Place |
|---|---|---|---|---|---|---|
| 6 | `crm.lead.anonymise` → `app.anonymise_stale_leads()`, one transaction a batch of 250 leads | a customer, everyone joined to them and their leads **in every company**: names, phones, sites, notes, chat words, tasks, import rows, details in the audit trail; papers and files through `app.retention_papers()`; agent traces and voice commands through triggers | 24 months, `retention.unqualifiedLeadMonths` | no | yes | per customer inside its loop, for **every company the customer is tied to**, and an early "nothing" in `app.stale_leads()` |
| 7 | `messaging.media.expire` → `app.whatsapp_expire_media()` | WhatsApp photos, PDFs, stickers | 3 years, `retention.whatsappMediaYears`; off until `WHATSAPP_MEDIA_RETENTION=on` | no | yes | the command, with the bytes brought inside it |
| 8 | The sweep of WhatsApp keys no file names | unmasked originals a stopped try left | 1 day; off until `WHATSAPP_MEDIA_ORPHAN_SWEEP=on` | no | **conflict**, below; recommended to go on | if it stops: before it lists, and no sweep recorded as done, or its resume key passes over what it left |

On `fix/fu-erase-assistants`, 6 gains a last batch: chats with no customer, 24 months, 100 a night a company (`app.anonymise_stale_chats()`). It should ask there. The function it shares with the asked erasure, `app.erase_assistant_words()`, must **not** ask, nor may `app.retention_papers()`: the question belongs to the callers.

**C. Hourly at minute 17, `/api/v1/workers/files/sweep`, as `system:workers`, company by company, archived ones too.** Each lists what is due, deletes the bytes, then records it in a command.

| # | Takes | After, by which setting | Recorded by | Asks | Should stop |
|---|---|---|---|---|---|
| 9 | Replaced proof pages and role guides; also at once by `retireEarlier()` in `apps/web/src/print/documents.ts` | 1 hour, `RETIRED_AFTER_MS` | `app.retired_files_gone()` | no | yes, both places; small value (question 5) |
| 10 | Package label sheets | 30 days, `retention.packageLabelDays` | `app.package_labels_gone()` | no | yes: names a customer and a place |
| 11 | Uploads never finished or checked | 24 hours, `SWEEP_AFTER_MINUTES` | `files.upload.sweep` | no | **conflict**, below; recommended to go on |
| 12 | Import files; then import rows | file: when the job ended, or 7 days (`importFileOpenDays`); rows: 30 days (`importReconciliationDays`) | `app.record_import_files_deleted()`, `app.purge_import_rows()` | no | yes, both; the raw file is a named conflict |
| 13 | Call recordings and their transcripts | 12 months, `retention.callRecordingMonths`, and at once for an anonymised lead | `app.drop_call_recording()` | no | yes, on both grounds: only the clean-up relies on the second, as an asked erasure marks its own |
| 14 | WhatsApp voice notes | as 13, and at once for a chat with no number | `app.drop_voice_note()` | no | yes |
| 15 | Copies made for an access case | 7 days, `privacy.exportExpiryDays` | `app.expire_privacy_exports()` | no | recommended to go on: a copy, promised for 7 days |
| 16 | Bytes of files already erased (`files.bytes_pending`); also at once on the event `privacy.files.erased` | next run | `app.erased_files_gone()` | no | **split**: an asked erasure's go on, the clean-up's (6) wait. Nothing tells them apart today |
| 17 | Check-in selfies | 90 days, `attendance.selfieDays` | `app.drop_attendance_selfie()` | no | yes; the person was told 90 days (conflict, below) |

The place for 9, 10, 12, 13, 14 and 17 is the recording command, with the bytes deleted inside its transaction, and its `*_due` list, so held files do not fill the list's limit and starve the rest. The masking pass over old imports, run beside 12, hides identity numbers and loses nothing else: it goes on.

**D. On branches not merged**
- `fix/fu-files-certain`: the round of stored files with no row asks `app.files_held()` in the deleting transaction, and counts what it left. This is the pattern to follow. (The function is `stable` and takes no lock, so a hold set in the same moment can be missed.)
- `fix/fu-phone-empty`: photos and signatures no record names, 60 days (`unusedFileDays`). Asks when it retires and when it lists, not when it records them gone. Carries its own word-for-word copy of `app.files_held()`: whichever merges second must drop its copy.
- No other branch adds a timed clean-up. `fix/fu-lead-asker` redefines the asked erasure and `feat/vs-settings-systems` a webhook function: take their latest text.

**E. Promised in BLUEPRINT §7.9 with no job yet:** identity documents (project life and 8 years), voice sessions (24 months), field photos (project life and 5 years), project and financial records (8 years). Nothing takes them today; the test makes each ask when it is built.

#### Goes on under a hold, and why
- **Not evidence:** idempotency keys (`idempotency-keys-purge`, 7 days), one-time codes, two-factor secrets, dead push addresses, and everything that expires in Upstash Redis (lock-outs, spend counters, event ids, ringing, playbook versions). No sweep of `sessions` was found.
- **Nothing is lost:** `audit-logs-detach` moves partitions older than 8 years to `audit_archive` and deletes none, sign-in records included, which are audit rows. The three `*-partitions` jobs only create.
- **State, not removal:** quotes, reservations, visit offers and voice commands that expire keep their rows.
- **Rebuilt from what stays:** knowledge passages, playbook checks, unfinished Tally snapshots after 1 day, the connector's own outbox (7 days) and logs (30 days). Tally is the original.
- **Aadhaar masking:** the upload's original deleted once the masked copy stands, refused uploads, the bytes of a try never recorded (`handle-file-uploaded.ts`, `mask-pdf-pages.ts`, `take-in.ts`, `summarise-call.ts`, `workers/webhooks/whatsapp.ts`).
- **Storage rules** (`infra/aws`): incomplete uploads after 1 day, old versions after 7 days, backup copies after 1 day. The app deletes every version itself, so the 7 days cover only what is removed by hand. A storage rule cannot read a hold.
- **The phone:** its copies of photos the office has, finished jobs after 7 days, forms never sent 30 days after sign-out. It does not know of a hold. A form never sent is the one thing there that exists nowhere else (question 11).
- **The voice worker** deletes nothing.

#### Asked for by a person: not touched
The asked erasure (`app.erase_privacy_*`), an import discarded or undone, one's own Ask conversation, a refused intake paper, merges and their undoing, removed lines, tags, views, roles and rates, a connector or phone revoked. `feat/production-only`'s clean start empties a whole database by hand (question 10; read by its file list only).

#### The question: one design
**`app.held_companies() returns integer[]`**, no arguments: the companies whose records no clean-up may take now. Under a group hold it is every company; whenever any hold is on it also holds `0`, for rows that name no company, since such a row may be the held company's. A company's own "off" never lifts the group's.
- **Who may call it:** no request role. Only the clean-up definers and the cron owner; security definer, `search_path` empty.
- **`app.files_held(entity)`** keeps its name, arguments and callers and becomes one call of it, so the rule lives once.
- **The lock:** the question takes one advisory transaction lock **shared**; setting and lifting takes the same one **exclusive** before it writes. The function is `volatile`, lock first and read second, so the read sees what was committed while it waited. Clean-ups never wait for each other.
- **A batch already begun:** one that has asked finishes, and the setter waits for it. Once the Executive's press is answered, nothing more goes. A batch that asks later waits a moment, then sees the hold.
- **The setter's wait:** `app_user` gives up a lock after 10 seconds, and a cron purge may run up to 5 minutes. Then the press is refused with a sentence that says to try again. If the lead wants no refusal, purges 1 to 4 must work in portions, each asking anew.
- **Files:** ask, lock the row, record, then delete the bytes inside the same transaction through `ctx.fileStore`, one file or a small group at a time; if the store refuses, the record rolls back. `fu-files-certain` built this, with the store's time limit.
- **After the lift:** a hold marks nothing and moves no date, so the next run finds what is due by the rule it always had. The only resume key that could pass over something is 8's. The existing `kept` mark on leads must never be set by a hold.
- **The bytes of 16:** one new mark on `files`, set only by the clean-up, so `app.pending_erased_files()` can leave those and take an asked erasure's.
- **Cost per run:** one lock and one read of a table of about a dozen rows per transaction, and one comparison per row due. What grows is held rows read again each run; for the webhooks, each minute, so there the question comes first, a group hold returns at once, and held companies are left out before the limit.

#### What a hold may not lengthen without a word
Named only; nothing is decided here.
- **The public privacy notice** promises, with no word of a hold: enquiries removed 24 months after we last heard (6), call recordings 12 months (13), WhatsApp photos and documents 3 years (7), identity documents project life and 8 years, bills and the audit trail 8 years.
- **The phone's check-in screen** tells staff the office keeps the photo 90 days and then deletes it (17).
- **Screens in the office:** the label sheet's "deleted 30 days after it was printed", the access copy's 7 days, the imports screen, Ask's "kept for 90 days", an agent run's "more than 30 days old". The runs list also reaches back 30 days only, so held traces are kept but not shown. An access copy kept under a hold could still not be opened after its 7 days.
- **Aadhaar:** unfinished uploads (11) and WhatsApp originals (8) were never masked. A raw import file (12) may hold numbers its rows no longer do. The round of stored files on `fu-files-certain` **already** keeps left-over originals under a hold. "Aadhaar numbers are never stored" and "a hold stops every clean-up" conflict there.

#### Where an Executive sets it
- **Today: nowhere.** `admin.flag.set` could write `files.legal_hold`, but it asks no reason, and no action or screen sends that key.
- **A leak to close:** `readFeatureFlags()` sends every flag to every phone in `GET /me`, so staff would see a hold. This key must be left out.
- **Smallest command:** `privacy.hold.set` { company or the group, on or off, why }, people only, Executive only, on the pattern of `voice.stop.set`: it takes the exclusive lock, wraps `setFeatureFlag` and writes its own audit row with the reason.
- **Smallest screen:** a "Legal hold" section on `/admin/privacy`: each company and the group, on or off, since when, by whom and why, with one button and a reason. An erasure's case page says a hold is on and that the erasure goes ahead.

#### How the test finds a new sweep that does not ask
One list, `packages/db/src/testing`, with three answers: asks; asked for by a person; not evidence, with its reason. A test fails on anything with no entry:
1. every `app` function that deletes, truncates, detaches or marks a file deleted, read from `pg_proc` with the SQL reader that exists (`sqlUse()`). One that says "asks" must call the question, itself or through a function it calls;
2. every `cron.job` command and every `JOB_SCHEDULES` route;
3. every Drizzle delete in a command (`command-writes.ts` finds them);
4. every `delete` on a file store in the source, as `store-writes.test.ts` on `fu-files-certain` does for `put`;
5. every expiry in `infra/aws`.

A sixth part runs each "asks" entry through the brief's five cases (held, not held, other company, group, set and lifted mid-run), so an entry with no case fails. One limit: a function that only sets a person's words to null is found by its columns, and that check needs the privacy register's own list of them, which exists.

#### Open questions, each with my recommendation
For the owner or the lawyer:
1. **Unmasked originals (8, 11, the refused uploads, the left-over originals of the stored-files round): kept under a hold?** Recommend no: they go on being removed. This changes what `fu-files-certain` does today.
2. **Raw import files (12)?** Recommend kept, as the file is what someone brought in; the conflict stands until ruled.
3. **The privacy notice and the 90 days on the phone:** recommend one sentence in the notice ("longer where the law requires us to keep them"), worded by the lawyer, before a hold is first used.
4. **Access copies (15):** recommend they go on at 7 days; the records themselves stay.
5. **Who else is told a hold is on?** Recommend only those who read the privacy register.

For the lead:
6. **Replaced proof pages (9):** recommend stop, both places, for one rule with no exception; they are worth little as evidence, so "goes on" would save the change to `documents.ts`.
7. **A customer shared by a held and an unheld company (6):** recommend kept whole.
8. **The clean-up's bytes already waiting when a hold comes (16):** recommend kept, by the new mark, though the record is already emptied.
9. **The flag or a table of its own?** Recommend the flag, with the reason in the activity log.
10. **The clean start under a hold:** recommend it refuses, in its own slice.
11. **Forms never sent on a phone:** recommend they go on; the office never had them.
12. **Do a person's own deletions stop too** (discarding an import, deleting a conversation)? Recommend no: the owner's words cover automatic ones.
13. **The setter's wait:** recommend portions for the purges 1 to 4, so that a press is not refused.
14. **Order:** build after `fu-files-certain`, `fu-erase-assistants` and `fu-phone-empty` are on `main`; each redefines functions this slice must.

#### Estimate of the build
- One or two migrations redefining about 20 functions, each from its latest text; the lock, the question and the mark on `files`.
- Seven file steps moved into their transaction (7, 9, 10, 12, 13, 14, 17), and the filter of 16.
- One command, its action, one section, one line on the case page.
- The list and its test, and some 70 behaviour cases (14 clean-ups by five).

About 200,000 tokens of writing, some 25 minutes of mine. The rest is waiting: `fu-files-certain` measured the whole security suite at 47 min 46 s, and it runs at least twice, for the early check and the end. So about two and a half hours at the least, before journeys, lock waits and review fixes, for which I have no measured time.

#### Not checked
- No timing or `EXPLAIN` of any clean-up.
- What Better Auth removes by itself inside its package.
- The text of the clean start on `feat/production-only`.
- Commits pushed to other branches after they were read; `join/two` moved by one journey commit meanwhile.

### 25-12-2026, 15:50, the lead: the list is approved, and the questions are answered

This is the most useful early check of the push. The design stands as written: `app.held_companies()`, one advisory lock (shared to ask, exclusive to set), the bytes deleted inside the recording transaction, the new mark that tells the clean-up's bytes from an asked erasure's, and the test that finds a sweep nobody listed. Fourteen stop, three go on.

1. **Unmasked originals (8, 11, refused uploads, left-over originals): they go on being removed under a hold.** The rule "Aadhaar numbers are never stored" stands above the hold, which is no permission to begin storing them. The round of `fix/fu-files-certain` follows: here, not there.
2. **Raw import files (12): removed at their time too,** for the same reason, since a raw file may hold what its rows had masked. **The rows stay** under a hold, with what was left out counted as today.
3. The privacy notice and the 90 days on the phone: the sentence is the lawyer's. Write your proposal into `docs/13-client-packs/client-actions.md` as an open point; change neither text here.
4. Access copies go on at 7 days. 5. Whoever reads the privacy register is told of a hold, nobody else; and **close the leak you found**: `GET /me` sends the phone only the flags it uses, by a list, and a test holds it.
6. Replaced proof pages stop, for one rule. 7. A shared customer is kept whole. 8. The clean-up's waiting bytes are kept by the mark. 9. The flag, with `privacy.hold.set` around it (Executive, people only, a reason, the activity log) and the section on `/admin/privacy`; `admin.flag.set` refuses this one key, so there is one way. 10. The clean start refuses under a hold: seat 12 is told. 11. Forms never sent on a phone go on. 12. A person's own deletions go on. 13. Portions for 1 to 4.
14. **The order:** build after `fix/fu-files-certain`, `fix/fu-erase-assistants` and `fix/fu-phone-empty` are in `join/two`; I put the lane in then. Whichever of the two copies of `app.files_held()` comes second falls away at its join.

## Review
