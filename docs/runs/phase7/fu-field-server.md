# What the office does with the field app's true words (fu-field-server)

| | |
|---|---|
| Branch | `fix/fu-field-server` on GitHub, from `feat/vs-field-2` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): attendance and claims written by a phone, a policy and a check |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026, from "For the lead" in the fix report of [vs-field-2](vs-field-2.md); built on Opus 5.6 at high, seat 12 (lane 969); the fix round by seat 12 (lane 1041) and Opus 5.6 at high, seat 20 (lane 1094) |
| State | the fix round is done and the branch is ready for `main`; the report is under "seat 20" below |
| Next step | seat 15's look at M1 to M4, the three pictures of the notification settings, then the pull request |

## Brief
The phone sends the truth and the office refuses it, four times. Each is mended at the office; the app changes only where it then may say more.

1. **A check-in at a job with no site** (the project's site not yet entered) is taken, with the job's id and where the phone was, and no distance is claimed: "no place is set for this job". Contract, `attendance_events_place_check` and the policy `attendance_events_insert` change together; attendance shows it as a visit with no place, and whoever may correct the project is told once that its site is missing.
2. **A check-out of somebody taken off the job meanwhile:** the open check-in is their own, so its check-out is taken whatever became of the assignment, the project or the visit, and stands as it was. A new check-in there is refused as today.
3. **`finance.expense.claim.create`** answers "applied" to a second create of the same id with other lines: it refuses with `expense_claim_lines_differ`, as the route does.
4. **A claim changed from the website in the seconds before the phone's push** is written over: the change says what it began from, and the office refuses a difference with what stands (the helper of `fix/fu-read-then-done`, `as-read.ts`, if it is there; else the same shape). The phone then shows the two side by side, as it does today after its pull.

Every refusal has its sentence in the app, and nothing a person did on the road is lost by any of them. The offline order of things is tested as `field-day.test.ts` does: pull, change, push, lost answers, two phones.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-field-server <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-field-server blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### Early check, 24-12-2026, seat 12 (lane 969)
The four points were all as the brief says on the code of `feat/vs-field-2`; none was mended already. The schema, the contracts and the commands are whole, each with its tests, which failed first on the code before them. The done report below says what was built and what each check answered.

### 24-12-2026, seat 12: done (lane 969)
Built on Opus 5.6 at high in the cloud worktree `fu-field-server` (Postgres 54332). All four points were on the code of `feat/vs-field-2` as the brief says. One migration, `fu_field_true_words`, after the last one here. Neither `main` nor another branch came in.

**1. A check-in at a job with no site**
- `CheckInRequest` asks a site check-in for its project alone; `attendance_events_place_check` and `attendance_events_insert` change with it, in the one migration, from their latest text. The database compares the site named, or none, with the project's own: one left out where there is one is refused (`attendance_site_left_out`), and so is a site the project does not have.
- Kept with the job and where the phone was, no distance, for review. My attendance and Team attendance mark the day "No place is set for this job" (`no_job_site`) in place of "Away from the office"; the review says the same where the distance stands; the copy of a person's own records leaves "At the site" empty. The CA's sheet shows no place, so nothing changes there.
- `projects.project.site_missing` and the notice `project_site_missing` go to the people `app.notice_project_people()` names (the owner, else whoever writes the company's projects), while the site is still not entered: one per person and project, however many check in there.
- The app offers such a job as any other and says that no place is set. `vs-field-2` left it out and named it, because the office refused it then; its test says the new thing.

**2. A check-out of somebody taken off the job**
- `app.attendance_open_visit()` answers the caller's own check-in at the project while no check-out of it is recorded, and the command and the policy both ask it. The place is measured from the site the check-in named, which the person had when they came.
- A check-out belongs to the last check-in there at or before its time, so a late one from another phone still ends its own visit and never a second time. A person's check-outs of a project go one at a time, so two sent at once are one.
- A second one, or one with no check-in, is refused as `attendance_not_checked_in`; a new check-in there as `attendance_visit_missing`, as today. A person still on the job checks out as before.

**3. `finance.expense.claim.create` with the same id**
- Refused with `expense_claim_lines_differ` when the spends differ; the route's own comparison is gone, since the command makes it. "Other" is what the route meant: another number of spends, or another id, kind, day, amount, words, receipt or job on one. Another order, spaces around the words and `0100.00` for `100.00` are the same claim; `100` alone is no amount of the contract. **A photo added is another claim:** it is a change, and goes by `update`.

**4. A claim changed before the phone's push**
- `finance.expense.claim.update` takes `seen`, the spends the change began from, and refuses another draft through `assertAsRead()` (`changed_since_read`). A change whose result the office has already is answered as made. The push answers `field_newer_on_server` with `lines` and the claim as it stands, which the app shows side by side as it does after its pull. What the person did in several changes is one choice, and the sending for approval waits behind it.
- **An app that sends no `seen` writes over whatever is there, as today.** So does the website, whose form does not send it yet.
- **The helper is a byte-for-byte copy** of `packages/contracts/src/as-read.ts` and `packages/domain/src/command/as-read.ts` with their two unit tests, as they were on `origin/fix/fu-read-then-done` at `4c53e997c`, with the same export line and the same sentence for `changed_since_read`. The rest of that branch (the hook, the notice, its suite on Postgres) was not taken. That branch has since changed `packages/domain/src/command/as-read.ts` and its test (`8645500c7`): the two files conflict when the branches meet, and **that branch's version is the one to take**. My call has the shape it asks for by reading (not run against it); `lastChangeOf()` there would name who changed a line alone.

**One thing found on the way:** a refused check-in never reached the phone in its own words. The push asked whether the person still holds the record, found no check-in under a new id, and answered "no longer on your list". The refusals of `hr.attendance.check_in` now keep their reasons. `finance.expense.claim.create` has the same fault for a receipt or a job it refuses; that is outside the four points and is not mended.

**Seen to fail first**
| Tests | On the code before |
|---|---|
| `attendance-expenses.test.ts` (domain) | point 1: 6 of 7 failed (an eighth, on the days, the review and the copy of records, was written after the mend and never seen to fail); point 2: 7 of 8 failed; points 3 and 4: 6 of 7 failed |
| `field-day.test.ts` (web), the offline order: 11 new | 10 failed. The one that passes says what an older app does |
| `day-hands.test.tsx`, `conflict-copy.test.ts` (the app) | 5 failed |

In point 2's first red run one of the 7 failed on its own fixture (a project on hold with no reason) before it reached the command; mended, it passed on the new code and was not run again on the old.

**Tests added:** domain 23 on Postgres and 42 without one (40 of them the helper's), db 4, web 11 on Postgres and 2 for Team attendance, contracts 9 (the helper's), the app 4 more.

**`EXPLAIN (ANALYZE, BUFFERS)`** (`attendance-expenses-explain.ts`, 40,357 check-ins, 20 of the person's at the one project): the open check-in 1.6 ms, 360 buffers on its first call and 49 inside the insert; the whole insert of a check-out off the job 9.5 ms, 43 ms to plan. Most of that plan's lines are the read policies of `files`, which the policy asked before as well. I could not time the old policy beside it: the migrator may not act as `app_user`, and I left that as it is.

**Checks,** on `e48601f29`, the final code

| Check | Result |
|---|---|
| `pnpm test:security` in full, each part on a fresh database of its own | db 120 files, 3,902 passed; domain 201 files, 3,328 passed; web 78 files, 925 passed and 3 skipped |
| Typecheck, all workspaces; lint of the five touched ones; format; copy lint | clean |
| Unit tests | contracts 392, db 240, domain 4,465, web 2,791 and 1 skipped; the app's whole suite 683 |
| `db:generate`, `db:docs` | nothing left to write |
| Build, `js-budget` | passed |
| `check-doc-links.py` | one line, not of this slice: `fu-label-files.md` names a path that does not exist |
| Journeys attendance, notifications, expenses, pictures not compared | 65 passed, 2 skipped |

- **With the pictures compared,** 9 journeys fail on the picture alone, outside the Playwright image: three are the notification settings (point 2 below); the other six are small differences on pages this slice does not touch, not run on the base.
- The paging test in `projects.test.ts` and the roster test in `attendance-review.test.ts` failed on this slot's used database and pass on the fresh one.

**Assumptions**
- A check-out dated before the check-in it ends, by a clock put back, is taken with its time and marked for review.
- A check-out that arrives before its check-in from somebody off the job is refused, and taken when sent again after it.
- No age limit on an open check-in: one check-out each, however late.

**For the lead**
1. **Nobody can enter a project's site in the app today.** It is copied from the order when the project is made, and no command or grant changes it. The notice therefore says what happened and opens the project, and promises no way to correct it. A command for it is a slice of its own, and the owner's word on who may use it.
2. `notification-settings.png` needs new Linux pictures in the three projects: one kind of notice more. The seat does not run the Playwright image.
3. The website's own form of a claim should send `seen` when `fix/fu-read-then-done` takes its row.
4. An office without this change refuses a field app that sends `seen`, since the input is strict: the office goes first.
5. The migration redefines `app.privacy_export_records()`, `notifications_type_check` and `notification_preferences_type_check`; compare each with `main`'s latest when it moves.

### 25-12-2026, the lead: the review, the fix round and the way to `main`

The four points hold; what was found beside them is the same fault in other clothes, a person told yes while something else was kept. **M1 to M4 and L1 to L3 now:**

- **M1.** Taken with the project's own site and marked for review, as the reviewer says; the refusal goes.
- **M2.** The rule and its "closed" case, with a closed visit before it in the test.
- **M3.** *Send for approval* holds to what the person saw, under the lock, by the helper that is on `main` since tonight (`assertAsRead()`, `useAsRead()`, AGENTS §5): the phone and the website both send it.
- **M4.** The website's form too. `feat/vs-people` draws that form anew and merges before this branch: build it on theirs (take `origin/feat/vs-people` in once `report: vs-people last mends` stands there), so it is done once.
- **L2.** A check-out more than a day after its check-in is for review.

**Then this branch is made ready, by the same lane:** `origin/main` (with #491, the field app's second part) by a merge commit, the migration after `main`'s last with its journal time, what the reviewer says of the migration beside `main`, `pnpm db:generate` finding nothing, `pnpm db:docs`, typecheck, lint, unit tests, build. The suites run on GitHub; no database is waited for but for the tests of these points. `report: fu-field-server ready`; seat 15 looks at M1 to M4 once more.

### 25-12-2026, seat 20: the fix round, ready for `main` (lane 1094)

M1 to M4 and L1 to L3 are mended, each with a test that fails without its mend. Seat 12 built M1 to M3 and L1 to L3; seat 20 went through them line by line, put each fault back to see its test fail, and built M4.

**For the lead first**
- **It waits for no other branch.** `feat/vs-people`, on whose form M4 is built, is on `main` (#492), and this branch is level with `main` at `f89d5d880`: beside it, it holds its own slice alone.
- **The migration is `0479_fu_field_true_words`**, its journal time after `main`'s last. `feat/vs-stock` and `feat/vs-buying` use that number too, and `feat/vs-stock` writes `app.privacy_export_records()` anew: whichever comes second must keep this branch's `withinSite` line and `project_site_missing` in both checks of notices.
- **The office first, then the apps.** An office without this change refuses an app that sends `seen` at *Send for approval*. An app older than `seen` still writes over what is there, as today.

**The points**

| | Mend | Commit | Test |
|---|---|---|---|
| M1 | A check-in at a job whose site was entered meanwhile is taken with the project's own site, for review; the refusal and its words are gone | `1a7e86881`, `beea2bd30` | `attendance-expenses.test.ts` (domain): "is taken with the job's own site, for review, where the office entered one meanwhile"; `field-day.test.ts`: "is kept with the site the office entered before it arrived …" |
| M2 | `app.attendance_open_visit()`: where the last check-in at or before the time is closed, the next open one after it; each check-out ends one check-in, by the same rule for "closed" | `1a7e86881` | "is of the check-in after it by a clock put back, also with a closed visit before it"; "is not ended beforehand by a check-out recorded before the person came" |
| M3 | *Send for approval* takes an optional `seen` and holds to it under the claim's lock; the phone and the website send it | `93b35cfd6`, `2f9a87c41` | "is not sent for approval as another claim than the person saw", "is sent as it was seen or not at all …"; `field-day.test.ts`: "sent for approval is the one the person saw …"; `day-hands.test.tsx` |
| M4 | The website's form, on `feat/vs-people`'s, sends `seen` with *Save for later* and *Send for approval*. When the claim changed elsewhere it stays as typed and shows each spend that differs, as it was read beside what stands now, with one button to take what is there | `2f9a87c41`, `298dc35e7`, `2389ec44b`, `f9f85f2e1` | `claim-editor.test.tsx` (5 new), `expenses.test.ts` (contracts), `expenses.spec.ts`: "a claim changed elsewhere while it was open is shown, and never saved over unread" |
| L1 | One lock a person before the id is looked for, so the same check-out sent twice at once has one answer | `1a7e86881` | "is one answer for one check-out sent twice at the same instant" |
| L2 | A check-out more than 24 hours after its check-in is for review, on the job or off it | `1a7e86881` | "is for review more than a day after its check-in, on the job or off it" |
| L3 | The spends are compared as text | `1a7e86881` | "reads what was bought as it is written, never as a number" |
| M5 | A change of a claim the office has already calls `ctx.heldToPage?.()` | `c1c79f6a3` | "sees one photo added, one amount or one spend less …" fails without the call |

Of L4 to L9: **L6** came with L1 (a check-in's id used again for another type, time or job is `record_id_taken`), **L9** is worded "whoever runs the project", and **L5**'s page and test are gone with `feat/vs-people`. **L4, L7 and L8 are not done.**

**Found beside them, and mended**
- The page of `feat/vs-people` that asks for a decision on a check-in gives one reason why it waits. The check-ins of M1, M2, L2 and of a job with no site would all have been told "The phone was not sure where it was". Two reasons are new, `no_job_site` and `time_or_site`, in the contract, the query, the page and the help (`geofence.test.ts`, `people-pages.test.tsx`, "tells its decider so …").
- A claim worded otherwise at *Send for approval* now says what is there, so the website has something to show.
- A new claim whose first answer was lost on the way and which was changed before the second try goes on as a change of the claim the office kept, with what was first sent as its `seen`.

**The merges**
- `c1c79f6a3` (seat 12): `main` with #491 and the shared `as-read.ts`, taken as `main` has it.
- `cbbb43ef8`: `feat/vs-people` at `344b9ccf1`. `messages/en.json`, `phase5.md` and `docs/05-database.md`: theirs, with this slice's words and its attendance row; `team-attendance-screen.tsx` and its test: gone, as theirs.
- `e8f580911`: `feat/vs-people` at `501290126`, with `main`'s #493. No conflict.
- `b0901851e`: `main` at `dc077ccf3` (#494). The migration moved from 0477 to 0479.
  - By hand: `schema/notifications.ts` and both checks of notices hold `main`'s 34 kinds in their order and `project_site_missing`, 35.
  - `app.privacy_export_records()` is #494's text with this slice's one line, checked by script. It is the only function of `main`'s that this migration writes anew. Its other two functions are its own, and no other migration of `main` touches the check and the insert policy of `attendance_events` since they were made.
  - `docs/05-database.md`: #494's row with this slice's clause; `docs/data/` generated again; `copy-lint.config.json` by the union script.
- `f8072dbe7`: `main` at `f89d5d880` (#492, the same `feat/vs-people`). No conflict, no migration. It brought the answer to the one unit test that failed on `b4789b780` (`unmasked-fields.test.ts`: the mark of `tally.snapshot.confirm`, a digest of #492's, no field of this slice).
- `b4789b780`: a test of Home's people (#493) builds a check-in by hand and lacked this slice's `noJobSite`. Home itself needs nothing: somebody at a job with no site is at work there.
- **Erasure and export, looked at for what this slice holds about a person.** No column is new.
  - *A check-in with no site:* kept as a staff record and in the person's copy, as every check-in; `withinSite` is left blank there.
  - *The notice `project_site_missing`:* it holds the customer's id, by which `app.erase_privacy_people()` deletes it with the customer, like `project_order_cancelled`.
  - *`seen`:* compared and never stored; the audit row holds a claim's ids and count of lines alone.
  - *Claims:* kept as pay records and in the copy, as before.

**Checks**

| Check | On | Result |
|---|---|---|
| Typecheck, all packages | `f9f85f2e1` | passed |
| Unit tests of `web` and `ui`; build; `js-budget`; lint of the folders changed | `f9f85f2e1` | 4,052 (1 skipped) and 275 passed; passed; 153 pages within; passed |
| Typecheck of `web`, lint and Prettier of the last change (one journey) | `4c951c652` | passed |
| Unit tests, all packages, none stopped early | `f8072dbe7` | web 4,052, domain 4,593, field 709, contracts 394, ui 275, db 249, tokens 218, tally-connector 151, voice-agent 72, voice 51, copy-lint 20 passed; 2 skipped as on `main` |
| Build; `js-budget` | `f8072dbe7` | passed; all 153 pages within their budget |
| `copy-lint`; `db:generate` | `f8072dbe7` | clean; nothing to migrate |
| Whole lint; `format:check`; `db:docs` and `machines:docs` | `b4789b780` | passed; passed; no change |
| Lint of `commands/tally`, `command`, `queries/home` and `apps/web/e2e`; Prettier of what the last merge touched | `f8072dbe7` | passed |
| Security files on the new, empty 54331, db: 14 files, with `privacy-coverage`, `privacy-items`, `privacy-shared`, `enum-sync` and `grants` | `b4789b780` | 948 passed |
| The same, domain: 16 files, with `shared-erasure`, `privacy`, `privacy-coverage`, `home-day` and `reader-parity` | `b4789b780` | 684 passed |
| The same, web: 8 files | `b4789b780` | 174 passed |
| What the last merge touches: the three `tally` files, `reconciliation` and `agent-refusals` (domain); the two `tally` files (web) | `f8072dbe7` | 195 and 25 passed |

**`EXPLAIN (ANALYZE, BUFFERS)`** again with M2's rule (`attendance-expenses-explain.ts`, 40,000 check-ins, 20 of the person's at the one project): the open check-in 3.1 ms and 392 buffers on its first call; the whole insert of a check-out off the job 15.5 ms, 57 ms to plan. It was 1.6 and 9.5 ms by the older rule, on another day of the machine.

**The faults put back,** one at a time, on `298dc35e7`: M1, M2 (the function as it was), M3, M4 in three places, L1, L2, L3 and the reason a check-in waits; on `f8072dbe7`: the phone's `seen` at *Send for approval* and M5's call. Each was caught by 1 to 5 tests, and each was taken out again. The migration's number and #494's text in the export are all that changed in the code of the points since.

**In the browser** (a production build of `f9f85f2e1` against 54331, each run through the lock, no picture compared; the counts hold the sign-ins)
- **Journeys in light, dark and phone:** `expenses`, `expense-approval`, `attendance`, `my-work` and `notifications` on `f8072dbe7`: 113 passed, 2 skipped (as written: "all read at once" runs in one project). `expenses`, `attendance` and `notifications` again on `f9f85f2e1`: 77 passed, one of them at its second try. The cause was in this slice's own journey: it reloaded the page at the words of the first save, before the second was kept. It now waits for the mark of what is unsaved to go (`4c951c652`); 4 rounds in each project passed with no second try, and so did `design` and `expenses` whole (193 passed), since the notice is a shared part.
- **The claim, at 1280 and 400 wide, light and dark, text at twice its size, by the keyboard.** Changed elsewhere while it was open:
  - *Save for later* and *Send for approval* save and send nothing, keep what was typed and take the focus to the notice. One Tab reaches "Use what is there now"; Enter takes it, and the focus goes to *Add a spend*.
  - Pressed again after the notice, *Save* puts this page's claim in the place of the other, as the notice says.
  - Changed between the save and the sending of one press: the same notice, and nothing is sent.
  - Taken over with spends that have no receipt, *Send* names the two that lack one.
  - Sent for approval elsewhere: "This claim has been sent for approval, so it can no longer be changed."
- **Team attendance and one check-in at a job with no place,** the same widths and themes: the reasons read rightly, nothing is wider than the page, no accessibility fault, and the keyboard goes back, *Turn down*, *Accept*, photo.
- **Found and mended (`f9f85f2e1`):** the spends in the notice stood at the far side, line by line; on a phone the notice began above the screen; the check-in said "Measured from: the site of a visit" though nothing was measured. All three were seen mended in the browser, and the second and third have an assertion (`claim-editor.test.tsx`, `people-pages.test.tsx`).
- **Seen, and not this slice's:** with text at twice its size on a phone, the button "Choose a file" of the shared uploader and the company's box on Team attendance stand a little past their edge.

**Pictures to make:** `notification-settings` in the three projects (one more kind of notice). No picture of the claims or the attendance pages should differ: their seeds hold no job without a site and no claim changed elsewhere.

**Decided here, which the brief did not settle**
- The two new reasons above and their words.
- The button "Use what is there now" takes the office's spends into the form. Pressing *Save* or *Send* again after the notice puts this page's claim in their place, since the person has then read them; one changed yet again meanwhile is shown anew.
- The shared notice (`packages/ui/src/changed-facts.tsx`) brings its first line into sight, for every page that uses it.
- A spend is matched by its id; one the other side added or removed is shown as such.

**Not done, not checked**
- Pictures were not compared, and the app was not tried on Android.
- The whole suites run on GitHub.
- `check-doc-links.py` names one line, in `fu-label-files.md`, which is not this slice's.
- Nobody can enter a project's site in the app yet, so a job without one stays so.

**Questions for the owner**
1. L7: after how many days is a check-in that arrives late for review? Today one of any past day counts.
2. Should a check-in dated before somebody was taken off the job, and sent after, be taken for review? Today it is refused, and no record says when they were taken off.

No skill was loaded: the brief names none.

## Review

### Review (seat 15, lane 1011)

Judged at `e48601f29`, the final code (`1ed05bef0` adds reports only), against `d860ac2e3`, where the slice left `feat/vs-field-2`. **No critical and no high finding in the slice. The four points do what the brief asks, and the database holds each of them by itself; M1 to M4 are gaps beside them.** *Confirmed* means I ran it on 54332 through the real push and pull, as `app_user`. *Older* means it was so before this slice.

#### High
None in the slice itself. **At the merge with `main`** one thing is of that weight, for the prep: see "The migration beside `main`".

#### Medium

**M1. A true check-in at a job with no site is lost when the site is entered before it arrives.** *Confirmed.* `packages/domain/src/commands/hr/attendance.ts:205-213`, the policy in `0455`.
- **What happens:** the engineer checks in at 09:00 and out at 17:00 without signal; the office enters the site at noon; the push at 18:00 answers `attendance_site_left_out` to both. The office keeps nothing of the day, and To check offers only to take the change away (`engine.ts`, `resolve()` destroys a `rejected` row). The sentence sends them back to the job to check in there, hours later. The check-out is told "the **check-in** was not recorded".
- Nobody can enter a site today, so it cannot happen yet. It starts with the command the report proposes, and the new notice is what prompts the office to enter the site: one person's check-in then costs the others theirs. `day-hands.test.tsx` calls this case "nothing is lost", because the refused row stands in To check.
- **Smallest mend:** take it. The person is on the job, and the office knows the site: record the check-in with the project's own site and `needs_review` true (the policy already allows that row), and say nothing of a fault. The refusal is then needed nowhere.

**M2. Off the job, a check-out dated a few minutes before its check-in is refused on every visit but the first.** *Confirmed.* `0455`, `app.attendance_open_visit()`, `came`.
- **What happens:** in and out at a job yesterday, in again today at 20:11, taken off, out dated 20:01 (the clock put back, or the second phone's clock behind the first's): `attendance_not_checked_in`, "or you had already checked out of it". The same with no visit before it is `applied`, and that is the only case the test has. The last check-in at or before 20:01 is yesterday's, which is closed, and the function looks no further. The report's assumption ("taken with its time and marked for review") holds for the first visit alone.
- With yesterday's check-in left open, the check-out ends yesterday's visit and a second one today's.
- **Smallest mend:** where the last check-in at or before the time is closed, take the next one after it, if that is open. The rule for "closed" needs the same case (its `else` branch asks for no earlier check-in at all), or the same check-out could be sent again and again. One test with a closed visit before it.

**M3. The phone's "Send for approval" sends the website's spends, and both answers say yes.** *Confirmed,* 10 of 12 rounds (seed 90918). `expenses.ts`, `submitExpenseClaim`; `contracts/src/finance/expenses.ts`, `SubmitExpenseClaimInput`.
- **What happens:** the phone sends update (with `seen`) and submit in one batch; a save of the website's form lands between them. The phone is answered `applied`, `applied`, and what stands submitted is the website's claim. A claim sent for approval cannot be changed, so the spend of the road is gone for good. The race is short, but it needs none: the phone shows ₹2,440.00, the website's page saves its ₹640.00 over it, and *Send* pressed before the phone's next pull submits ₹640.00 with `applied` (*confirmed*).
- **Smallest mend:** `submit` takes the same optional `seen` and holds to it under its lock; the app gives the lines it last saved.

**M4. The website's form still writes over the phone's work without a word.** *Confirmed; older, and named in the report.* `apps/web/src/components/expenses/claim-editor.tsx:151`.
- **In practice:** the page is open since the morning, the phone adds spends all day, *Save* in the evening removes them. In 8 of 12 rounds at the same second both were told yes and the phone's spend was gone; in the other 4 the phone came second and was told. Nobody is told in the first case: not the page, not the phone, whose change was `applied` and left its outbox, and the next pull takes the spend off it. The receipt stays a file no spend names. The contract and API say that a change without `seen` writes over; no screen does.
- An older app is the same, but updates itself away. The website will not until its row is taken.
- **Smallest mend:** the form gives `seen` from `lastSaved`, which it already keeps, and shows `errors.changed_since_read`, which this slice already brought. It is the other half of point 4 and need not wait for the helper's notice.

#### Low

| | What, where | Mend |
|---|---|---|
| L1 | *Confirmed.* The same check-out off the job sent twice at once with no `Idempotency-Key` (`/attendance/check-in` leaves it optional): one is taken, the other is told `attendance_not_checked_in`, "not recorded". 25 of 25. The push has a key each and answers `applied` twice. On the job it is `record_id_taken` (*older*). `attendance.ts:333, 271` | Look for the id once more after the lock |
| L2 | *Confirmed.* An old visit's check-out lengthens another day: in nine days ago, off the job, out dated on a day of three hours at 19:00: that day goes from `half_day` to `present`, 600 minutes, no review when it is made near the site. Anyone on a job could do so before | A check-out more than a day after its check-in is for review |
| L3 | *Confirmed.* `markOf()` reads a description as a number: a claim made again with "100.5" for "100.50" is answered as the same, and the change is dropped. `expenses.ts:157` | Compare the spends as text |
| L4 | *Confirmed.* The notice's key is the project alone, so a site lost anew after it was mended is told to nobody who was told before; a new owner is. Nothing removes a site today | None now; the command that enters a site decides |
| L5 | *Confirmed.* The test of Team attendance cannot see the review column fail: it asks for the sentence twice, and the day's own mark is drawn twice (table and phone list). `team-attendance-screen.test.tsx:69` | Ask for four, or for the review's part of the page |
| L6 | *Confirmed; older.* A check-in id used again with other facts (an out at another job) is answered `applied` and nothing is kept: point 3's fault, for check-ins. The app gives a new id each time. `attendance.ts:317-325` | Compare type, time and job; refuse as `record_id_taken` |
| L7 | *Confirmed; older.* A check-in of any past day counts without a review: in and out of six weeks ago, sent today, made a full day `present` in November; one of 2019 is taken too. Only a time ahead is marked (`attendance.ts:351`). A phone gives the office's time, so it takes another client or a clock put back | Ask the owner after how many days a late one is for review |
| L8 | *Confirmed; older.* Two spends of one claim cannot change receipts with each other: `expense_receipt_used` | The lines are written in two steps |
| L9 | API and the migration say "whoever may correct the project is told"; nobody can correct it (the report's own point 1) | "whoever runs the project" |

#### The migration beside `main`
`main` is at `50bb35da5`, its last migration `0476`. Moved after it as it is, `fu_field_true_words` would drop, with no conflict shown in the migration itself:
- from `notifications_type_check` and `notification_preferences_type_check`: **`visit_cancel_not_told`** (`0472`). Every notice of a visit whose customer was not told would fail;
- from `app.privacy_export_records()`: **`approvedToDate`, `cancelledAt` and `cancelReason`** of a leave (`0467`). `privacy-coverage.test.ts` on `main` would fail.

Take both from `main`'s text and add this slice's own: `project_site_missing`, and the `withinSite` line. The rest is untouched on `main`: `attendance_events_insert`, `attendance_events_place_check`, `app.notice_project_people()`. `checkLineRefs()` in `expenses.ts` conflicts and takes the whole claim on `main`.

#### The helper: what of its review reaches this slice
The slice holds the helper as it was at `4c53e997c`; the mends are on `fix/fu-read-then-done` (`799e91bde`, looked at again in lane 1026).

| | Here |
|---|---|
| **M5** | **Reaches it, and breaks its tests.** Outside production the mended runner fails a command that was sent `seen` and never held the press to it. `updateExpenseClaim` skips `assertAsRead()` when the office has the claim as wanted (`expenses.ts:302`), so that answer becomes `internal`. In production nothing changes. **Take over:** `ctx.heldToPage?.()` before the comparison |
| H1, M1, L3, L4, N1, N2 | Not here: they are the web's hook and notice, and no page of this slice uses them. They count when the form of a claim takes `seen` (M4 above): the fact `lines` needs a `show` that says every spend, else it can only be named |
| M2 | Not here: every change of a spend writes the claim's own row too |
| M3 | Not here: the sort and the noughts taken off give the same when run twice, and the mended helper takes them |
| M4 | Not here: `seen` is strict and its lines are required |
| L1, N3 | Half: an app whose `seen` the office does not know is answered `validation_failed` with no reason, and To check offers only to take the change away. Once `lines` is asked for with one fact more, older phones lose their changes of a claim. A fact added to `SpendFacts` has to be optional in `seen` |
| L2, L5, L7 | Not here: the fact has a plain name; the changer is the claimant; the lines are read in a second statement after the lock |
| L6 | Not here: `auditInput` keeps the ids and the number of lines |

`as-read.ts` and `as-read.test.ts` in `packages/domain` conflict (added on both sides): that branch's are the ones to take. The contract's two are the same.

#### The lead's questions, answered
- **Answers lost, sent again, late, out of order.** The same batch sent twice at once: `applied` on both, one row (25 of 25 each for a check-out off the job and a change of a claim). Two phones in at two jobs, taken off both, each out of the other's: both taken. Left, put back, in again, left again: each out ends its own visit. Out while being taken off at that moment: 25 of 25 taken. Three outs at once off the job: one kept, always.
- **Taken off on the road.**
  - *Before the phone sent anything* (in and out both made offline): both refused, and the day is empty. This is the brief's "a new check-in there is refused as today", but the person was on the job at the time they came. A request to correct the day is their way out, and nobody but them is told. **A question for the owner:** should a check-in dated before they were taken off be taken for review? No record says today when that was.
  - *Between in and out:* taken, whatever became of the project (hold, completed, cancelled) and of its site. A cancelled visit plays no part: nobody asks for one.
  - *The role changed:* taken. *Made inactive:* `own_employee_missing`, by design and tested.
  - *What stays open:* a check-in with no out, for ever; it holds nothing else back. Its day is `half_day` with "no check-out" until the out comes, then it is counted in full, over midnight as well.
- **Day and salary.** A check-in at a job with no site waits for HR and does not count until accepted, as one away from the office. The CA's sheet reads the same function.
- **A claim changed on both sides.** 60 rounds, seed 90918, real connections: with `seen` on both sides one is taken and one is told, always; no mixture of the two; the total equals my own sum to the paisa in every round. A change at the moment of sending: either in the submitted claim or refused. What is lost in silence is M3 and M4.
- **In somebody's name.** Tried as a colleague, HR, a General Manager and a person of another company: his visit, a job without a site, a made-up job, his check-in id, his photo, `employeeId` in the input, his claim (create, update with a right or wrong `seen`, submit), his line id, his job. Nothing was written, and no answer holds a name, a place or whether he was at work: a job that is not theirs, one that does not exist and one whose site was left out are told alike. An id that is taken is answered `state_changed`, a free one is used, so the answer tells that it exists (*older*; the ids cannot be guessed). A General Manager can put a job they read on their own spend, as today. An agent, the workers and a voice session: `people_only`. No session 403, a false bearer 401.
- **Straight at the table as `app_user`:** a row for the colleague's employee, a colleague's own row at his visit, an in off the job, an out without its site and a second out are refused by the policy; the one right out is taken.
- **A place that cannot be:** latitude 95 is `validation_failed`; 0, 0 is taken and for review.
- **The definers:** `search_path = ''`, execute taken from `public` and `readonly_reporter`, both in the sweeping lists. `attendance_open_visit()` answers its caller alone, and no row to a colleague, an agent, the workers or without the grant. It is not for `app_reader`, rightly: no read calls it.
- **The notice:** five people in at once made five events and one notice; again after the mend, none; a new owner, one; with no owner, each of the company's writers of projects once. It holds the customer's id only; the centre reads the name under the reader's own rights, and the push has none.

#### The tests' own strength
41 faults, one at a time, each taken out again: 35 caught.

| Caught by nothing | What it means |
|---|---|
| Any earlier check-out ends a later check-in (`0455`, `o.created_at >= c.created_at`) | An out sent before the person came would refuse their true one. One test: out, in, taken off, out |
| `seen` keeps the phone's own id of a photo (`engine.ts:925`), whole app suite | A change after a photo would be a false choice. One test: add a photo, then change the claim before the next pull |
| A claim made anew and chosen stays `create` (`engine.ts`, `resolve()`), whole app suite | It would carry `seen` and be refused for good |
| The review column says no place (`team-attendance-screen.tsx:178`) | L5 |
| The event has no path in `qstash.ts` | No harm: it would go by the event worker's own route, whose registry handles it |
| The changer taken from `created_by` | Nothing to see: a draft has one person |

Caught, among others: the lock taken out, the time not marked, the site not compared (in the command and in the policy), each condition of the function and of the notice, the check on the distance, the copy of records, `seen` not held to, the claim read without its lock.

#### Run, and not run
Each through the lock on 54332: `attendance-expenses.test.ts` (domain) 52 passed, `field-day.test.ts` 34, the three suites of `packages/db` 231, the app's whole suite 683. In one run a test of `field-day.test.ts` failed on an order number that my own probe had left; with that gone its tests pass. The code is the one the builder's full suites ran on, so I did not repeat them.
**Not checked:** the build, lint, typecheck and journeys; any picture, so the layout of Team attendance and of the app's check-in page on a phone; the `EXPLAIN` figures; the three pictures of the notification settings; the app on Android; a trial merge beyond the list of conflicts.

### Check of the fixes (seat 15, lane 1042)

**May it merge: no, not from this commit. The mends themselves are right; what stands in the way is `main`, which moved while I looked (#496).** On it, this slice's migration would stop everybody whose last day is known from checking in, and break a new notice: three small changes, under "The migration beside `main`" below. With those made and looked at, yes. M1 to M4, L1 to L3 and the helper's M5 are mended, each found again by the way it was found, on a new database on 54333 through the real push and pull as `app_user`. The migration keeps everything of the `main` this branch holds. In the slice itself no critical, high or medium finding is left or new. Judged at `bdc16dbd9`, level with `main` at `f89d5d880`.

#### M1 to M4, before and after

| | Before | Now |
|---|---|---|
| **M1** in and out made offline, the site entered since | both refused, nothing kept | both taken with the job's own site, for review; sent again after a lost answer, still two rows. With a map point the distance is measured (0 m) and it is for review all the same |
| in sent, then the site entered, the out still knows of none | taken | taken, out of where they came in |
| the site entered, then taken off the job; out from the phone that heard of the site, or from the one that did not | refused | taken |
| somebody not on the job; a site that is not the job's | refused | refused, in the same words |
| **M2** a closed visit before, the out dated ten minutes before its in | refused | taken, for review; a second one is refused |
| yesterday's left open | ends yesterday's, the true one today's | the same, and a third is refused |
| **M3** phone's change and *Send*, a form without `seen` between (seed 90918, 12 rounds) | 10 of 12: phone told yes twice, the website's spends submitted | 0 of 12. 10: the change taken, the sending `field_newer_on_server`; 2: told at the change. The claim stays a draft |
| ₹2,440.00 on the phone, ₹640.00 at the office | submitted as ₹640.00, `applied` | refused with `lines` and the ₹640.00 beside it; a draft still |
| **M4** the form open since the morning, *Save* | the phone's spend gone, `ok` | `changed_since_read`, ₹2,440.00 stands |
| form and phone in the same second (12 rounds) | 8 of 12: both yes, one lost | one yes and one told, 12 of 12 |
| **From the other side:** the form's *Save and Send* over the phone's change (12), and against the phone's own *Send* (12) | not run | one of the two is submitted whole and the other told, 24 of 24; the form's *Send* alone, of what it shows, is refused too |

In all 60 rounds the lines were never mixed, the total was my own sum to the paisa, and a claim submitted was the one its sender saw.

**M2 with chance:** 40 jobs with two to four visits each and 93 check-outs, true, late or dated before their check-in (seed 1042). None was refused, and no job took more check-outs than check-ins however often they were sent again.

#### L1 to L3, M5
- **L1:** the same check-out sent twice at once without a key: both told yes, one row, 25 of 25; on the job too, where it was `record_id_taken`.
- **L2:** the check-out nine days late no longer makes a half day whole: the day stays `half_day`, 180 minutes, until HR decides. One over midnight, and one of the same day sent five days later, count as before.
- **L3:** "100.5" for "100.50" is refused on a claim made again and as `seen`.
- **M5:** the same change under a new key is answered as made, by the runner of today's `main`.

#### What the mends brought with them
- **Nothing true is refused that was taken before,** in what I tried: day by day, off the job, two phones, the matrix of a colleague, HR, a General Manager and another company (73 answers, the same word for word as in the first review). More is *for review* than before: a check-out more than a day after its check-in, also of somebody on the job who forgot one. That is the ruling.
- **An older app that sends no `seen` at *Send*** is taken as before, is told nothing and is not stuck: it sends what stands at the office. Known and told to the lead; it ends when the phone updates.
- **What the engineer reads:** at a claim changed elsewhere, "This claim was also changed on the website or another phone. Choose the one to keep. If you sent it for approval, the one you keep is sent." It is true for the sending as well, since that now waits behind the choice. At an out with no visit: "… or you had already checked out of it", which M2 made true.
- **Two people yes at once:** none seen, above.

#### The migration beside `main`
**`main` is at `e9314a9c3` since (#496), with `0479` to `0489`. Moved after them as it is, `fu_field_true_words` would undo two things of `0479` and `0480` (`fu_person_leaves`). Git shows a conflict for the kinds of notices, in `schema/notifications.ts`, and none at all for the check-ins. Before this branch merges:**
1. **Who is on the staff, of high weight: nobody whose last day is known could check in any more.** `0480` makes `attendance_events_insert` anew with `app.on_staff(e.left_on)` for `e.active`, since `active` is false there as soon as a last day is known, also one weeks ahead. This slice's text of the policy still says `e.active`, and `app.attendance_open_visit()` says it twice. Shown on 54333 with a last day of tomorrow: the row is refused (`42501`), and their open visit is not found. The days of their last weeks would be empty in the salary sheet. **Take `app.on_staff(e.left_on)` in all three places,** with a test of a check-in and of a check-out off the job by somebody whose last day is still to come. The two `person-leaves.test.ts` of `main` ask nothing of a check-in, so do not count on a red suite.
2. **`left_can_sign_in`** (`0479_fu_person_leaves`) is in both checks of notices there and not here: that notice would fail. Both checks need `main`'s 35 kinds and `project_site_missing`, 36.
3. **The number is taken and the journal time (`1798123030343`) is before `main`'s last (`1798156706088`),** so a database that has `0489` would skip it without a word. It goes after `0489`, with a later time.

`app.privacy_export_records()` is still `0478`'s on `main`, so this slice's text of it stands. By script over all eleven new migrations, the policy and the two checks are the only things both sides define. The trial merge also conflicts in `notify.ts`, the field app's `en.json`, the journal, the snapshot and `docs/data/`. I did not run M1 to M4 on that `main`.

Against the `main` this branch holds, `f89d5d880`, all is right. Compared on the migrated database with `origin/main`'s files by script:
- both checks of notices hold the 34 kinds of `0477`, `visit_cancel_not_told` among them, and `project_site_missing`: none lost, one added;
- `app.privacy_export_records()` is the text of `0478` but for the `withinSite` line; `approvedToDate`, `cancelledAt` and `cancelReason` are there;
- `0479` follows `0478` in number and journal time, and the 480 migrations of the folder are the 480 applied. What else it writes anew (`attendance_events_place_check`, `attendance_events_insert`) no other migration of that `main` has touched.

#### The faults that nothing caught, put in again
One per turn of the lock, each taken out after; the function is back as migrated.

| Fault | Now |
|---|---|
| An earlier check-out ends a later check-in | caught: "is not ended beforehand by a check-out recorded before the person came" |
| `seen` keeps the phone's own id of a photo | caught: "names a receipt as the office knows it, also when it was just sent from this phone", and others |
| A claim made anew and chosen stays `create` | caught: "that was made anew over another is sent as a change once the person chose it" |
| The review does not say that no place is set (on the new page) | caught: "says that a job has no place, and neither that the phone was there nor how far off" |

The other two of the six had nothing to catch: the event without a path of its own goes by the event worker, and a draft has one changer. Seven faults more in the mends, all caught: M1 without its review, M2's next visit not looked for, *Send* no choice on the push, the phone sending no `seen` with it, the sending lost behind the choice, the form sending no `seen`, M5's call taken out.

#### Not checked
The suites whole, the build, lint and typecheck (GitHub's, and the seat's own); the browser, so how the notice of a changed claim looks, and any picture; the app on Android; the three pictures of the notification settings, which still have to be made. L4, L7 and L8 are open as the ruling left them, L7 with its question to the owner. `feat/vs-stock` and `feat/vs-buying` write migrations of their own too, by the seat's report: whichever comes second needs this same comparison.
