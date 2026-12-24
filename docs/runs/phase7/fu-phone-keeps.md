# The phone loses nothing, and the office keeps no file nobody names

| | |
|---|---|
| Branch | `fix/fu-phone-keeps` on GitHub, from `main` once fu-phone-signout and fu-files-guides are on it |
| Tier | A: points 6 and 7 delete files. Without them it is B |
| Usage | drafted by seat 4 (lane 609), confirmed by the lead; both Opus 5.6 at high, 23-12-2026; built by seat 13, Opus 5.6 at high, 24-12-2026 |
| State | the early check is reported; the last checks of the whole slice run |
| Next step | the done report |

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

## Review
