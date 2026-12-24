# What the office does with the field app's true words (fu-field-server)

| | |
|---|---|
| Branch | `fix/fu-field-server` on GitHub, from `feat/vs-field-2` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): attendance and claims written by a phone, a policy and a check |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026, from "For the lead" in the fix report of [vs-field-2](vs-field-2.md); built on Opus 5.6 at high, seat 12 (lane 969) |
| State | built; the report is under "done" below |
| Next step | the review, then the three pictures of the notification settings |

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

## Review
