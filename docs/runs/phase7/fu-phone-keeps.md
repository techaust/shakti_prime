# The phone loses nothing, and the office keeps no file nobody names

| | |
|---|---|
| Branch | `fix/fu-phone-keeps` on GitHub, from `main` once fu-phone-signout and fu-files-guides are on it |
| Tier | A: points 6 and 7 delete files. Without them it is B |
| Usage | drafted by seat 4 (lane 609), confirmed by the lead; both Opus 5.6 at high, 23-12-2026; built by seat 13, Opus 5.6 at high, 24-12-2026, and finished by seat 14, Opus 5.6 at high, 25-12-2026; fix round by seat 2, Opus 5.6 at high, 25-12-2026 |
| State | ready: the fix round is built, `join/two` is in at `082b53011`, and the checks are run |
| Next step | the prep; js-budget is over on `join/two` itself |

## Brief
**Paths:** `components/`, `screens/` and `workers/` are under `apps/web/src/`; `commands/`, `queries/`, `imports/`, `ai/` are under `packages/domain/src/`; `schema/` is `packages/db/src/schema/`.

Lines are `main`'s at `fc61968fd`, unless a branch is named. **fu-phone-empty changes `sync/engine.ts` and `capture/drafts.ts` too:** never run both at once. Whichever comes second starts from the other.

1. **A check-in selfie and a signature are kept at the press.** After Check in the phone looks for its place, twice 15 seconds at most, before anything is kept (`screens/check-in-screen.tsx:86`). The selfie is only in memory (`:63`), so an app closed meanwhile loses the check-in. The signature waits the same way (`jobs/signature-screen.tsx:187`), though its drawing is in a draft.
   - The selfie becomes a draft at the shutter. The check-in and the signature are recorded at the press, with the time of the press; the place is added when it comes, or stays empty. This is how fu-field-jobs keeps a job's photo.
   - What is recorded goes to the office with its place, or once the search is over. An app opened again after a closing sends it without one.
   - The selfie's draft goes with the person's records, as every draft does (`forgetDrafts()`).
2. **A refused claim opens again.** Its draft leaves the phone when it is sent, and the only button on its refusal is OK, which deletes it (`screens/conflicts-screen.tsx:97`). The lines are gone. *Open the claim again* puts the lines, amounts and receipts back as the claim being filled, and names what was refused. If another claim is being filled, it asks first and loses neither. The two sentences that say to make the claim again change with it.
3. **Receipts of a claim left without saving go.** `leave()` (`screens/expenses-screen.tsx:92`) clears the draft and leaves the photos, which still go to the office. Drop those not sent yet (`engine.removePhoto()`); point 6 takes the others. Not for a claim the office already has.
4. **Survey remarks can be emptied.** `survey-screen.tsx:116` leaves an empty answer out, and `projects.survey.save` cannot be told of one (`commands/projects/survey.ts:61`; the contract's remarks need one letter). An emptied field is sent as emptied and merges by its time like any other. An older app that does not send it loses nothing.
5. **A checklist number takes a decimal comma.** `jobs/checklist-screen.tsx:122` reads it with `Number()`, so "1,5" is refused as missing. Use the survey's `numberOf()` (`capture/draft-kinds.ts:43`) in both, and try the claim's amounts too.
6. **The office drops field photos no record names.** "Remove this photo" acts on the phone only, so one already sent stays at the office; the sweep takes only uploads never finished (`commands/files/sweep-uploads.ts:31`).
   - A finished file of the app's purposes that no record names, 60 days after it came, is retired and deleted as fu-files-guides' replaced papers are, with one audit row a file. The 60 days are a named default (the lead confirms it): a phone can be weeks without a signal, and its record must still find its photo.
   - The records that name a file are found in the schema, by purpose, with a test that fails when a new column appears.
   - A record that arrives after its photo was dropped is refused with a sentence that says to take the photo again, and the phone keeps the rest.
   - A legal hold stops it, as it stops every other deletion of files.
7. **Printed papers whose record failed are found.** The worker stores a PDF before it records it (`workers/pdf/render-job.ts:246` on `fix/fu-files-guides`); if every try to record it fails, the bytes stay under a key no row names. The same hourly job lists the keys of the printed purposes, a page at a time, and deletes one older than a day that no file row names. It never deletes a key that has a row, whatever its state. fu-label-files (question 5) left this open.
8. **A changed clock does not lose the place** (only if it is small). A phone whose clock was changed by more than 30 seconds since its last sync finds no place until it syncs (`capture/position.ts:44`). It fails on the safe side: "No place was sent". Compare the fix with the time the phone has counted since the reading was asked for, which no change of clock moves.

**Early check:** points 4, 6 and 7 on the server, with their tests. Then `report: fu-phone-keeps early check`, and stop.

### Tests, each seen to fail on the old code first
- The app closed at each step between the shutter and the end of the search, for a check-in and a signature: one record, the time of the press, never two. `session-random.test.ts` gets both.
- A claim refused for each reason, opened again, corrected and sent; with another claim being filled; twice.
- A claim left before, during and after its receipt's upload.
- Remarks emptied on the phone while the office changed them, in both orders; an older app's save.
- "1,5", "1.5", "1,5,0", a blank and a number outside its limits.
- The sweeps: each purpose with and without a record, one day before and after the limit, a legal hold, two companies, a store that refuses, a run that stops half way, a record that arrives late. `EXPLAIN (ANALYZE)` at volume.

### Files owned
`apps/field/src/`: `screens/check-in-screen.tsx`, `expenses-screen.tsx`, `conflicts-screen.tsx`; `jobs/signature-screen.tsx`, `survey-screen.tsx`, `checklist-screen.tsx`, `job-actions.ts`; `capture/`; `sync/describe.ts`, and `sync/engine.ts` for these points; their tests. Server: `packages/contracts/src/projects/surveys.ts`, `packages/domain/src/commands/projects/survey.ts`, the sweep's command, query and worker beside `workers/files/sweep-retired.ts`, its line in the schedules, one migration; the lines of SECURITY and DATABASE on what is kept.

### Do not touch
Sign-in, sign-out, the lock and the emptying of a phone (`auth/`; fu-phone-signout, fu-phone-empty); how photos are sent (`uploads/uploader.ts`); package label sheets (fu-label-files); `render-job.ts` itself; WhatsApp media; the look of the app (`vs-field`).

### Review checklist
- No path deletes a file that a record names, or one whose record can still come within the limit.
- An app closed at any moment leaves one record or an open draft, never neither.
- A selfie stays on the phone no longer than the rule for drafts allows, and no other person sees it.
- An older app goes on working with the new server.
- The sentences are true: nothing says a photo is gone from the office before it is.


## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: <slug> <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: <slug> blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.
## Report

**24-12-2026, 13:50 UTC (19:20 IST), seat 13 is alive (lane 963).** The usage limit stopped both agents from about 13:25 to 13:40 UTC, and a lock left behind by a killed run held every check from 09:42 to 11:12; nothing was lost.
- **871, `vs-field-2` fixes:** all 13 are built and pushed (`e85555a67`), and the field suite passes, 679 tests. The last full security suite has one red test, in `field-day.test.ts`, which is being looked at. It waits for that and for its report.
- **838, `fu-phone-keeps`:** the server's points and the phone's are written and pushed (`aeb810080`), with a type error and a lint error left to mend. It waits for 871, whose branch it takes in: one agent does both.
- **895, `vs-customers`:** every screen is written and has been opened once (`55aa4bbbf`); 3 of 3,193 web unit tests are red and lint is running. It waits for the machine, then come the journeys and the pictures.

### 24-12-2026, the lead: one more point, from the last look at vs-field-2 (its L1, and L3 and L5)

**A claim the office refused must be able to be put right.** When its first sending is refused (the person was taken off the job of a spend, a receipt is on another claim) and its page was left, My claims says "No claims yet", and To check offers only to take it off the list, which loses its spends and receipts. It belongs with this slice, which keeps what a person entered: the claim stays in My claims, "Not accepted" with the reason, opens with everything in it, can be changed and sent again, and is only ever given up by the person's own choice, with the question that says what goes. After a refused first sending no second refusal follows for the sending for approval. L3 (a spend added on the website before "theirs" goes for approval is shown first) and L5 in the same round.

### 24-12-2026, seat 13: early check (lane 838)
Built by the slice's builder on Opus 5.6 at high, in the cloud worktree `fu-phone-keeps` (Postgres 54331; the full suite on 54334). `feat/vs-field-2` is taken in, with its fix round; `main` is not: the branch's tip has `main` in it since the prep, so I took it up to `49597bedd`.

**Point 4, a survey's remarks can be emptied.** `SurveyEdits` takes null for a field the person emptied, and `projects.survey.save` merges it by its time as any other (`packages/contracts/src/projects/surveys.ts`, `packages/domain/src/commands/projects/survey.ts`). A field left out still means "not changed", so an app that sends none loses nothing.

**Point 6, the photos and signatures no record names** (`app.unused_files_retire()`, `_due()`, `_gone()`; the commands `files.unused.retire` and `files.unused.record_deleted`; `apps/web/src/workers/files/sweep-unnamed.ts`)
- 60 days after it came, a checked file of the six purposes a person takes for a record is refused (`file_unused`) when no record names it. Its bytes go at a later run, an hour or more after. One audit row a file for each of the two.
- The 60 days are `WORKSHOP_DEFAULTS.retention.unusedFileDays`. The database holds them as a floor, by its own clock, whatever the caller passes.
- The records that name a file are found in the catalogue at run time (every foreign key to `files`), and `qc_inspections.photo_file_ids`, an array no foreign key can hold. `FILE_COLUMNS` in `@shakti/db/testing` lists every column that can name a file with its purposes, and a test fails when one appears.
- A record that comes later is refused: a trigger on the six tables locks the file it names, so a record and the pass never cross. The app says that the photo is no longer kept and to take it again, and keeps the rest.

**Point 7, printed papers whose record failed** (`app.printed_keys_unnamed()`, `_resume()`, `_record()`; the command `files.printed_keys.record`)
- The same hourly job lists the keys of the ten printed purposes under each company's own folder, a page of 1,000 at a time, at most 20 pages a company a run.
- A key goes when it is over a day old, has the shape the worker writes, and no file row of any company names it, whatever its state, as its key or its original, nor has the id it carries. It is asked again by itself just before it goes.
- Where a run stopped is kept in `retention_runs`; the next one goes on from there.

**A legal hold.** The brief says that it stops every other deletion of files. **There was none anywhere in the code.** I built one as the flag `files.legal_hold` (`admin.flag.set`, an Executive's, audited), on for a company or the whole group; a company's own row that is off never lifts the group's. It stops these two deletions. It does not stop the older ones (selfies after 90 days, package labels, WhatsApp media, import files): that is a decision and a change of each.

**For the lead: the migrations are 0455 and 0456, not after 0460.** `packages/db/src/migrate.ts` refuses a journal with a gap in it, so they follow the last one in this tree, and move at the merge.
**Tests and checks** (Postgres 54331; the full suite is in the done report)

| Suite | Exit | Result |
|---|---|---|
| `packages/db/tests/security/unnamed-files.test.ts` (35, new), `enum-sync`, `phase4-sweep` | 0 | 110 passed |
| `packages/domain/tests/commands/unnamed-files.test.ts` (new), `field-jobs` (the emptied answers), `shared-writes` | 0 | 52 passed |
| `apps/web/tests/unnamed-sweep.test.ts` (9, new), `files-sweep` | 0, twice | 32 passed |

They hold: each purpose with and without a record, a day before and after the limit, two companies, a hold of the company and of the group, a store that refuses, a run out of time that goes on where it stopped, a record that comes late or while the pass runs, every printed purpose, a key with a row in any state. **On the old code** the emptied answers fail (1 of 18). The sweeps' own suites were not run there: the definers and commands they call do not exist in it.

**Plans at volume** (`packages/domain/tests/spike/unnamed-files-explain.ts`: 220,000 photos, 100,000 prints, one in ten photos unnamed)

| Read | Plan | Time |
|---|---|---|
| A page of 1,000 of the pass, from the oldest and from the middle | `Index Only Scan` on `files_field_ready_idx`, 1,014 buffers | 1.7 and 7.8 ms |
| The quality checks that name 1,000 photos | `Bitmap Index Scan` on `qc_inspections_photos_idx` | 373 ms, 62 of them the test's own choice of the thousand |
| One whole step of the pass (`app.unused_files_retire()`) | | 389 to 475 ms |
| The refused files due | `Index Scan` on `files_unused_kept_idx` | 1.0 ms; the definer 45 ms |
| 1,000 keys against the rows (`app.printed_keys_unnamed()`) | | 101 ms |

### 25-12-2026, the lead: the early check, answered

Point 4 and point 6 are right and stay as built, the catalogue read at run time above all.

- **Point 7 goes out of this slice.** My doing: `fix/fu-files-certain` (seat 15) was given a round over every key of the store against the rows, for every kind of file, with the row written before the bytes from now on. Two passes over one bucket are one too many. Take `app.printed_keys_*`, `files.printed_keys.record` and its part of the job out here; your tests of the shape of a key and of a key asked again just before it goes are worth keeping: name them in the report, seat 15 takes them over.
- **The legal hold** stays, as a flag of a company or the group, over what this slice deletes; `fix/fu-files-certain` asks it too. Whether it also stops the older deletions is the owner's to say, and is asked.
- **The migrations** are renumbered at the merge.
- Then on: `origin/main` in (#490 and #491 hold the field app's second part), the point about a refused claim (above), the rest of the brief. `report: fu-phone-keeps done`.

### 25-12-2026, seat 14: done (lane 1098)
Finished by the slice's builder on Opus 5.6 at high, in the cloud worktree `fu-phone-keeps` (Postgres 54332), from `871c95ed0`. `main` is in up to #493; the migrations are 0477 and 0478, after its last. Point 7 is out, with nothing of it left in the tree.

**The points of the brief**

| Point | Where it stands |
|---|---|
| 1. Check-in and signature at the press | Built. The check-in was a draft from the shutter on `main` already (vs-field-2); the signature is now recorded at Accept, and its picture has its place when that comes, or goes without after a minute |
| 2. A refused claim opens again | Built, with the lead's added point; mended below |
| 3. Receipts of a claim left | Built (`dropReceipt()`, `giveUpRefused()`) |
| 4. Remarks emptied | Built, approved in the early check |
| 5. A decimal comma | Built: `numberOf()` in the survey and the checklist. A claim's amount goes on refusing `640,50`, on purpose since vs-field-2: a comma parts thousands there |
| 6. Files no record names | Built, approved in the early check |
| 8. A changed clock | Built (`capture/position.ts`): the second of two fixes, by what the phone counted between them |

**A refused claim.** It stays in My claims as "Not accepted" with its reason, opens from there or from To check with everything in it, and can be changed and sent again; its sending for approval goes back with it, so no second refusal follows. It leaves only by *Give up this claim* (or *this change*, where the office has the claim), after a question that says what goes and what stays. L3: the office's version, chosen of a claim sent for approval, goes only as the person saw it. L5: what was typed while the choice waited is handed over with the choice.

**What I found in it and mended**, each with a test that fails when its line is taken out again (that of 4, when the handing over does not open the refusal first: the old call took the page's reading and no longer exists):
1. **A spend could be lost.** Where the office had taken a claim's first sending, its record had not come back, and the change after it was refused, opening the claim again showed the first sending's spends, and the refused ones were gone.
2. **Giving up a change did not hold back its sending.** The question said that the claim at the office stays as it is, and the claim then went for approval. What waits behind the refused change now goes with it.
3. **The question counted less than went.** It now counts what was typed since too, and all of that goes, with its receipts.
4. **The page's reading could be older than the claim.** It is read again at the press, in turn with the handing over, so a spend added in between stays.
5. **A spend the person took out before the refusal came no longer comes back.**
6. **A claim put right before it was opened takes the refused one's place:** no refusal of it is left to press away.
7. **A refused change of a claim already sent for approval asked nothing** before it took the spends typed. It asks now.

**Tests mended:** `unnamed-files.test.ts` has a customer of its own and takes its files with it; `main`'s new column `delivery_challans.cancelled_pdf_file_id` is listed (the test that looks for new columns found it); the sweep's run out of time is measured by the budget it has without point 7. The failure of `claim-again.test.ts:472` on `9f84a6ae3` was gone at `871c95ed0`, as were the type and lint errors.

**Tests added since the early check** (field app: 765 in 61 suites)
- `capture/claim-again.test.ts` (each reason, twice, beside another claim, a full and a slow phone, a pull lost, given up), `screens/conflicts-screen.test.tsx`, `day-hands.test.tsx`, `day-journeys.test.tsx`.
- `capture/claim-random.test.ts`: one claim in random orders, any change of it refused, given up, answers and pulls lost, the app closed. 200 orders each time; 6,000 played by hand, none bad.
- `capture/closed-app.test.ts`: the app closed at every write of a check-in and of a signature, and 12 random days of both with the app closed again and again and answers lost; 120 played by hand, none bad. It stands here and not in `session-random.test.ts`, as the brief had it: that one plays the session alone, has no records, and its list of old seeds would move. `session-random` passes for seeds 2001 to 40000.

**Checks on the final code**

| Check | Result |
|---|---|
| Typecheck, lint, format, copy-lint of the whole repository | pass; the first three again at `bec42aa38` |
| Unit tests | field 765; contracts 392; db 249; domain 4,552; ui 275; web 3,738 and 1 skipped; tokens 218; copy-lint 20; voice 51; voice-agent 72; tally-connector 151 and 1 skipped (both skips are `main`'s) |
| Build; js-budget | pass; 139 pages within their budget |
| `db:generate`; `db:docs`; `machines:docs` | nothing to generate; nothing changed |
| Links of the documents | 1 bad, `main`'s own (in `fu-label-files.md`) |
| `main`'s functions and checks | none redefined: the seven functions, the check and the three indexes are new names |
| Security suite, whole, first on a fresh database, at `50296a897` | exit 1, for one test: db 3,998 passed; domain 3,779 passed and 1 failed; web 1,033 passed and 3 skipped (`main`'s own, which need real OCR) |
| The one that failed, at `bec42aa38` | `several-company-reads.test.ts` passes. It keeps `main`'s list of the reads of more than one company, and the sweep's `unusedFilesDue` was not on it; the read is in a request of one company, as the two beside it are, and is listed with them. Nothing but that list changed after the suite |
| Journeys | none run: in `apps/web` the slice changes the hourly worker, one sentence and two of the audit's labels, and no page's code but that map |

**For seat 15** (`fix/fu-files-certain`): the tests taken out with point 7 stand at `bd2703eb4`.
- `packages/db/tests/security/unnamed-files.test.ts`: "are the printed purposes’ own, of the company, in the shape the worker writes", "are never one a row names, whatever its state, store or company", "are none under a legal hold", "come at most a thousand at a time".
- `apps/web/tests/unnamed-sweep.test.ts`: "keep one whose file is recorded while the run looks at it" (the key asked again just before it goes), "lose their bytes a day after they were stored, and one with a row never does", "leave a company after a few refusals, and meet them again".
- The hold they ask is `app.files_held(entity_id)`.

**Only a real phone can prove:** that Android closing the app keeps what the store had written; the counted time (`performance.now()`) and the wall clock through a real sleep; two real fixes on a phone whose clock is wrong; a phone truly full; a photo's upload cut in the middle.

**Pictures for the prep:** the six sheets of a refused claim, its question and the photo's question, at [`afda2fa72`](https://github.com/techaust/shakti_prime/tree/afda2fa7252b40a5a606a960c11c9860fc58716f). The app's own screens drawn in a browser. Since then, only the words for a change of a claim the office has are new: "Give up this change".

**For the lead**
- Between the photo's own write and the draft that names it there are a few milliseconds in which a closed app leaves a selfie and no check-in. The person was not told that they are in, and the photo goes as one no record names.
- A receipt over 60 days old is dropped as soon as nothing names it, by the brief's rule (60 days after it came). Where the website takes a spend out of a claim and the person then chooses their own version, the change is refused with the sentence that asks for the photo again.

### 25-12-2026, the lead: the review, ruled

**H1, H2, H3, M1, M2 and L1 to L6, all now,** each with the case that fails without it; your engine on a real SQLite file and the real office stays in the repository as the test of it (small enough for CI: the cut points of one of each kind, the long walks behind a script).
- **H1:** the tests' office refuses as the real one does, from one list both read, so that they cannot part again; each refusal of a claim has a sentence that says what to mend.
- **H2:** one signature is one command, whatever is written after it; one that can never be taken stops nothing behind it.
- **H3:** after a refused write the row in memory is read again from the store before anything is sent.
- **M2:** at the start, and once a day.
- **The receipt of a claim still on the phone after 60 days:** the phone keeps its own copy until the claim itself has landed, and sends the file again when the office has it no longer. The office's 60 days stand.
- **A photo kept and the app closed before what names it:** a few milliseconds and nothing was said to be kept: accepted, and said so in the report.
- **L4:** the hold is told to nobody but an Executive.

`main`'s two migrations and those of `join/two` stand before yours. **Take in `origin/join/two`** at the end, then the whole checks and `report: fu-phone-keeps ready`. Seat 14 brings `fix/fu-phone-empty`, which stands on this branch, behind it.

### 25-12-2026, seat 2: the fix round (lane 1150)
Built by the slice's builder on Opus 5.6 at high, in the cloud worktree `fu-phone-keeps` (Postgres 54332), from `2cb46bc16`. All of the ruling is built: H1, H2, H3, M1, M2, L1 to L6, the receipt after 60 days, and the bench as a test. `origin/join/two` is in at `082b53011` (`main` is in it); the migrations are 0526 and 0527.

| | What it is now |
|---|---|
| **H2** | The command and the signature's row are one batch (`enqueue(command, alongside)`), and nothing is written after it. Accept again with an id already kept is done. The job's "signed" note is written as the office takes the signature, before its row goes. Each try has a file of its own: two under one name lost the second. The office answers the same id by the same person with what is recorded; any other use is `record_id_taken`, never "not now" (a survey's photo too) |
| **H1** | One list, `SYNC_REFUSALS` (`packages/contracts/src/api/sync-refusals.ts`): each command's reasons, their code, and which are told with their own words. The push answers by it, the app has a sentence for each, and the tests' office refuses by it: a reason not on it is an error there. Five tests that answered by themselves now ask that office (`refuseNext()`). It also refuses a receipt on another claim, a job that is not the person's and a day to come; a command it refused is tried anew, and one refused for now holds its job, as the real one does |
| **H3** | In `createDatabase()`, so for every batch of the app: a refused batch has its rows read from the store again, those it was to take away too. Unreadable then, they are read before anything is sent, or nothing is |
| **M1** | The refused claim opens under what is typed by then |
| **M2, L6** | `sync/photo-folder.ts`: as the app starts, once a day, and as a claim lands. The files no photo waits to send go, and the rows of photos taken off. Not while a photo is being kept. A copy whose row was refused goes at once |
| **60 days** | A receipt's copy stays until its claim is at the office. Refused for a receipt begun 30 days ago or more whose copy is here, the photo goes again and the claim after it, once; else it is the person's, with the sentence |
| **L1** | A survey's box that an earlier version left blank is let go of. The new one marks a box it empties |
| **L2, L3** | The closed app is played on the phone's own store, a transaction at a time. The four cases have a test |
| **L4** | The hold's row, its flag in `GET /me` and its line in the trail are an Executive's alone: the policy `feature_flags_read`, and an audit row of no company that names it |
| **L5** | Said so |

**The same two patterns elsewhere.**
- Mended: the choice between two versions and the sending behind it were two writes; a signature taken off the list was noted after its command had gone; the answers of a push waited for a read between two changes already prepared.
- Named, and right as they are: a claim's save and its sending (the draft knows that the first is kept); a check-in's and a claim's draft after their command (in memory, tried again, and read against the commands at the next start); the clock's offset after a batch.
- A row that keeps a refused change: H3 holds for every batch.

**The bench in the repository.**
- `apps/web/tests/field-walk.test.ts` serves the office (`tests/support/walk-office.ts`) and starts the app's side under its own jest (`apps/field/src/walk`): the app closed at every fifth step of a check-in, a signature, a claim and a refused claim put right. No package is added and no check's configuration changed: the driver that is not installed is stood in for with Node's own SQLite (`apps/field/src/test/sqlite-database.ts`).
- The long walks: `tools/integration/field-walk.sh`, in TESTING §7.
- **It found, and I mended:** a claim's receipt stayed on the phone when the app was closed as the claim landed.

| Walk, against the real office (before the merges) | Cases | Outcome |
|---|---|---|
| Signature and check-in, each step, seven troubles | 374 | nothing wrong |
| Claim, checklist, survey: closed, full, answer lost | 301 | nothing wrong |
| A refused claim put right or given up, a change given up, two versions, mine and theirs: closed, full | 295 | nothing wrong |
| Two people on one phone, days 1 to 232 in random order | 232 days | nothing wrong. Day 102 found two faults of the walk itself, mended |

**Tests, each seen to fail first.** `signature-kept` (40; 15 failed on the old code), `refused-write` (7; all failed), `photo-folder` (13), `field-refusals` (on the real push; every refusal this round changed failed on the old code), `refusals`, `conflict-copy`, and cases in `claim-again`, `check-in`, `draft-kinds`, `store`, `unnamed-files`, `field-foundation` and `field-jobs`. With each mend taken out of the app in turn, 22 of 22 turn a test red; of the database's three rules looked at, 3 of 3.

**For the lead**
- **Point 5 is the other rule now.** `fu-commas`, in `join/two`, asks for "1,5" again ("Write 1.5, with a point."), on the phone too. I took it, as the later one: the app reads no comma as a point.
- 0478, now 0527, was edited (L4) after it had run on this slot. That was fine only because the numbers still moved and a new database came.
- `packages/domain/src/sync` now takes each command's rule and refusals from the contracts. `join/two`'s own way to set a claim changed elsewhere beside the phone's (`replaces`) is a field of that list.
- A photo kept and the app closed before what names it: accepted by the ruling, a few milliseconds, and nothing was said to be kept.
- No screen switches the legal hold.
- `apps/web/src/errors-catalogue.test.ts` leaves out `sync-refusals.ts` beside `sync/conflicts.ts`, whose rules moved there: both write a conflict's reason, which only the app words.
- No page of `apps/web` changed: two labels of the activity log and one field of it.

**For seat 14** (`fix/fu-phone-empty`), what changed under it; no column or table did:
- `engine.ts`: `enqueue(command, alongside?)`; `settle()`, `resolve()`, `addPhoto()`, `emptyRecords()` (it takes the rows of removed photos too); `pull()` answers `settled`; `RETRY_LATER` is the contracts' `isSyncRetryLater()`.
- `sync/database.ts`: `createDatabase()` wraps `batch`; `readRefusedAgain()`.
- `sync/photo-folder.ts`, new: `tidyPhotos()`, `whileKeeping()`, `takenOff()`, `receiptsToSendAgain()`, `sendAnew()`, `doneWithCopy()`.
- `PhotoFiles` has `list()`. A signature's file is `signature-<signature>-<id>.png`.
- `signed.ts`: `noteTaken()`, called as the office takes it; the note no longer stands from the press.
- `claims.ts`: `openAgain()` and `readRefusal()`. `drafts.ts`: `load()`. `draft-kinds.ts`: `carriedOver()` for a survey, `emptied`; `numberOf()` is gone.
- `uploader.ts`: a receipt's file stays after it lands, and a photo removed on its way stays removed.
- Tests: `sqliteDatabase()`, `phoneFiles()`, `office.refuseNext()`, `clearUnused()`, `websiteReceipt()`.

**Checks on the merged tree** (`join/two` at `082b53011`; the suites on the new, empty database on 54332)

| Check | Result |
|---|---|
| Typecheck of contracts, db, domain, field and web (its two passes) | pass |
| Unit tests | field 968; contracts 408; db 259; domain 4,954; ui 313; tokens 218; voice 51; copy-lint 20; web 6,672 passed, 1 skipped, 2 failed: `menu.test.ts`, the order of the catalogue after my merge, mended; `doors.test.ts`, one case out of its 5 seconds under load. Both files pass run again |
| Security suite, db | 4,148 passed |
| Security suite, domain | 5,635 passed, 1 failed: `click-to-dial.test.ts:438`, no file of this slice; `join/two` mended it after the commit I took (`f51cc1e24`) |
| Security suite, web | 1,357 passed, 3 skipped, 1 failed: the set-up of a new case of mine in `field-refusals.test.ts`, mended; that file passes run again, 49. The whole suite was not run again |
| The walks on the merged tree | days 300 to 339, and two versions of a claim at each step (158 cases): nothing wrong |
| Lint, format, copy-lint, build | pass |
| js-budget | **fails**, on 11 pages this slice does not touch, by 2.4 kB at most (`/calling`). I built `082b53011` alone: the same 11 pages, the same weights. It is `join/two`'s |
| `db:generate`; `db:docs`; `machines:docs` | nothing to generate; the documents are the merged tree's |
| `feature_flags_read`; the functions, checks and indexes | the policy's latest text before mine is 0248's, and mine adds one line to it; every other name is this slice's alone |
| Links of the documents | 3 bad, none in a file of this slice (`fu-label-files.md`, `vs-customers.md`, `vs-sales.md`) |
| Journeys | none run: no page of `apps/web` changed |

After the catalogue's order and the new case were mended, the four test files of web that read the catalogue and `field-refusals.test.ts` were run again, and the format check and the build ran on that tree; web's whole suites did not.

#### Where it stands (25-12-2026)
- **Done:** all of the ruling, with `join/two` at `082b53011`, and every check above. Pushed.
- **Not done:** `join/two` has moved on since (over 60 commits at 17:10 UTC); it is not taken in again, as ruled.
- **Next:** the prep. The database on 54332 holds the suites' and the walks' people, so the next suite or journey needs a fresh one.

## Review

### 25-12-2026, seat 2: the review (lane 1014)
Reviewed at `83bc09bcf` by the slice's reviewer.

**Verdict: not ready to merge.** Three findings block it (H1 to H3), each with a small fix. H2 and most of H3 are on `main` too; they stand here because this slice promises the opposite and changes the same code. The files sweep and the emptied remarks are sound.

**How it was tried.** The app's own engine, drafts, claims, check-in, signature and uploader ran on a real SQLite file (WatermelonDB's own SQLite adapter, over Node's SQLite), against the real pull, push and file routes on Postgres 54332. Each transaction of the store, each step on a file and each call was cut in turn. WatermelonDB's `write()` is only a queue: every batch and every local value is a transaction of its own (`native/shared/Database-batch.cpp`, `adapters/sqlite/index.js`), so an app can be closed inside one.

#### Blocks the merge

| | Where | What is wrong, and the case that shows it | Fix |
|---|---|---|---|
| **H1** confirmed | `packages/domain/src/sync/conflicts.ts:185` and `sync/collections.ts:409, 514`; `apps/field/src/capture/claims.ts:282, 429`; `screens/conflicts-screen.tsx:377` | **The real office does not refuse a claim as the tests' office does.** A first sending off the job, or with a receipt it cannot use, comes back as `conflict` / `record_removed`: My claims says only "This change was not accepted." and To check "This is no longer on your list, so your change was not made." A receipt that is on another claim comes back as `state_changed`: **the claim is not in My claims at all**, and To check offers only to take it off, under "The claim at the office stays as it is", where the office has none. So the lead's added point fails in the very case it names. The check-in is the same: once the office has dropped its photo, nothing says to take it again, as point 6 promises. `claim-again.test.ts:57` answers `rejected`, which this office never gives to these | Name these reasons in the commands' `refusals` (the check-in's and the claim's), and let a named one come before `record_removed`. Take the phone's cases from what the real push answers, with a test of it in `apps/web/tests` |
| **H2** confirmed, on `main` too | `apps/field/src/jobs/job-actions.ts:295-321`; `packages/domain/src/commands/projects/handover-sign.ts:45` | **A signature can stop everything the phone sends, for good.** `recordSignature()` keeps the command, then the signature's row, then the note that the job is signed, each a write of its own. Full at either of the last two, the page says "free some space, then try again", though the signature goes. Accept again makes a second command with the same signature id: the office answers `concurrent_change` each time, and a push ends at a "not now". Twelve hours and 12 syncs later it still waited, alone in every push. If the first had not gone yet, the second lands in To check as `photo_missing` instead: both use one file name. Closed between the same writes, the signature is sent and the job still asks for one | Keep the command and the row in one batch, and let the note's failure pass. A second Accept with an id already kept is done, not made again. At the office, the same id by the same person answers what is recorded, and the primary key gets a reason of its own |
| **H3** confirmed; the wrong writing over is on `main` too, the third case is this slice's | `apps/field/src/sync/engine.ts:726` (`holdCrossedClaims()`), `:1233-1303` (`resolve()`) | **When the phone is full at a write, the row in memory keeps the change the store refused**, since WatermelonDB does not undo it. (a) Full at the one write that sets two versions of a claim side by side, with room again after: the next sync sends the person's, and the website's spend is gone with **no question**. (b) Full at the press of a choice: the page says to try again, but the choice is gone ("This change was not accepted.") and nothing of the claim is sent until the app is closed. (c) After "theirs" failed so, the row in memory holds the office's spends in place of the person's (`sends`), and "mine", sent then by the engine, sent the office's; the screen itself offers no choice by then | Put the rows back as they were when a batch of `prepareUpdate` fails, in one helper for every such batch. Test on the adapter's `batch`, not on `database.write` |

#### Does not block

| | Where | What, and the fix |
|---|---|---|
| **M1** confirmed; one line, do it now | `capture/claims.ts:533` | What is typed while a refused claim opens again can go: `openAgain()` writes back what it read a moment before. 2 of 24 tries turned `1240` back into `124`. Merge with the draft as it is then: `(now) => withTyped(again, now)` |
| **M2** confirmed, on `main` too | `sync/engine.ts:1093, 1147`; `uploads/uploader.ts:250` | A photo's file stays in the app's folder for good, selfies and signatures among them: the copy made and its row refused by a full phone (each try leaves one more), or the app closed between the office's yes and the file's removal. No sign-out, no 30 days and no upload takes it. At the start, remove the files of the folder that no row waits to send |
| **L1** | `jobs/survey-answers.ts:117` | An answer emptied in the older app, which said "The office keeps the remarks it has", stays in the draft; after the update it is sent as emptied, with its old time. No phone has the app yet |
| **L2** | `capture/closed-app.test.ts:56` | "A write inside another is part of it: it is done with it, or not at all" is not so on the phone, which is why the test does not see H2 |
| **L3** | tests | No test goes red without: the refusal opened as a claim is sent (`claims.ts:603`); the emptied answer in `leftUnsaved()` (`draft-kinds.ts:147`); the second look at a file once it is held, and the cut-off of `app.unused_files_gone()` (0478) |
| **L4** | `queries/field/feature-flags.ts:44`, by `GET /me` | The flag `files.legal_hold` is answered to every person's phone with the others: a hold is told to all. No screen switches it, so an Executive cannot without help |
| **L5** | `packages/domain/src/workshop-defaults.ts:1015` | "for the lead to confirm": the lead has |
| **L6** | `sync/engine.ts:474` | A photo taken off the phone leaves its row there for good, with its time and place |

**The two gaps the report names.** A photo kept and the app closed before what names it: light, a few milliseconds, and nothing said that it was kept. It is the same for a receipt and a checklist's or survey's photo, not only the selfie. A receipt over 60 days that nothing names: light for the two versions of a claim, but it also takes the receipt of **a claim still being filled on the phone after 60 days**, whose own copy went when it landed; the person hears of it only as they send it. That is for the lead to weigh.

#### The walk

| Walk | Cases | Outcome |
|---|---|---|
| Each step of a check-in, a signature, a claim, a checklist and a survey, closed before or after it, one or three full writes, full then closed, no signal, the answer lost | 182 + 188 + 249 + 179 + 201 = 999 | Nothing twice. Nothing lost once the phone said that it was kept. But H2, M2 and the known gap |
| A refused claim put right, given up, a change given up; two versions, mine and theirs | 163 + 74 + 66 + 169 + 169 = 641 | H3. Given up is never sent |
| Closed at each step, another person signs in and syncs, then the first again | 186 | Nothing sent, shown or kept under the other |
| `main`'s app cut at each step, this app opens its store | 273 | It opens and goes on. The store's version is 5 in both, so no migration runs |
| Random orders, two people on one phone, seeds 1 to 60 and 1001 to 1120 | 180 seeds: 2,520 steps, 178 closings, 276 full writes, 1,237 pieces of work | Nothing twice, lost or another's. A signature was never given a full write here, since H2 would hide the rest |
| Sign-out, then 31 days | 1 | Records go at once, drafts and their photos after 30 days; unsent work stays, as documented |

What was found was compared before anything was pressed again. Three runs were not counted at first: one hung in my own harness, one was cut at 25 minutes, and seeds 1 to 60 looked at the wrong job for the checklist and the survey. Each was put right and run whole; the counts are of those. One survey line (seed 1081, and two of the 999) is my harness taking a photo after a refused save, where the screen stops.

**The seven mends:** with the line of each taken out, a test goes red. Of 22 lines taken out of the app, 19 turn one red; of 15 rules of the sweep taken out of the database, 13.

#### Checked and found right
- **The sweep.** No path deletes a file that a record names, or one within the 60 days by the database's clock. The record and the pass wait for each other. The hold stops both steps. One company at a time; the definers are the worker's alone, `search_path` empty, the parts no role's. All 27 foreign keys to `files` have an index. The ids of the 40 newest photos stood in no text or JSON column but the trails, the events and the kept answers.
- **The remarks.** Emptied, merged by time in both orders, an older app's save untouched.
- The decimal comma, the counted time (8), the photo that lands during a sync, the loop after a busy one.
- **The sentences**, but those of H1 and H2. **The pictures** at `afda2fa72`: nothing cut, out of line or overlapping, at two widths, three sizes of text, light and dark.
- **The suites:** field app 765 in 61; `unnamed-files`, `enum-sync` and `phase4-sweep` 102; the domain's three files 35; the web's two 28. All pass.

#### Not checked
- **Only a real phone can prove:** that Android closing the app keeps what SQLite had committed; which writes fail on a phone truly full, and whether a photo copied then is whole; an upload cut in the middle; the counted time through a real sleep; real fixes.
- Not run: the journeys (no sign-in here). I read the titles of `field-jobs`, `expenses`, `attendance` and `project-handover`: they run the website, and none meets a refused claim, a dropped photo or a full phone. Not run again: the whole security suite, build, lint, typecheck and the volume plans; the report's results stand.

#### For the prep
- `main` has its own 0477 and 0478 (`fu_erase_own`): these two move.
- `fix/fu-phone-empty` holds this branch and changes `engine.ts`, `drafts.ts`, `draft-kinds.ts`, `job-actions.ts`, `photo-files.ts` and `uploader.ts`: the fixes of H2, H3 and M2 meet it.
- The database on 54332 holds the walks' people: a fresh one before the next suite.

**Worth keeping as tests** (not in the branch): `phone.ts`, `scenes.ts`, `walk.test.ts`, `claims.test.ts`, `random.test.ts` and the stand-in `better-sqlite3.js` in `/tmp/claude-0/s/424172721086/scratchpad/fu-phone-keeps-review/field/`, with the office beside them in `web/zz-review-office.test.ts`. The store on real SQLite would have shown H2 and H3 by itself.
