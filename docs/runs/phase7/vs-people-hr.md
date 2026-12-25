# Staff, Incentives and Salary sheets (vs-people-hr)

| | |
|---|---|
| Branch | `feat/vs-people-hr` on GitHub, from `feat/vs-people` (points 12 to 17, built) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): pay, and personal details of staff |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026; built on seat 6, lane 900, Opus 5.6 at high |
| State | built, reviewed, and mended after the check of 25-12-2026; GitHub's suites and journeys have not run on the last commit |
| Next step | the merge of `main` with `fix/fu-person-leaves`, when the lead calls it; then GitHub's run, the pictures, the pull request |

## Brief
Points 18, 19 and 20 of [vs-people](vs-people.md), cut off as its brief allows. That file is the brief: its points 18 to 20, *Beside the drawing*, the shared rules of [visual-build](visual-build.md) with the ten points of 10/10, the lead's answers, and the report's *What points 18 to 20 need*. The reads 14 to 17 stand with their tests; build the pages on them.

1. **18 Staff:** `/hr/people`, `/hr/people/new`, `/hr/people/[id]` and `/edit`. The question before approved leave is cancelled when somebody leaves (`fix/fu-leave-cancel`) stays, word for word.
2. **19 Incentives for HR and the Executive:** `/hr/incentives`. A person is found by name there; the journey "reads the Lead Converter's statement" then holds on a database the suites have used, which it does not today.
3. **20 Salary sheets:** `/hr/salary-sheets`, the month, the check with its names, the versions and their files.
4. **Used again, not built again:** `AwayStrip`, `MonthCalendar`, `LeaveDays`, the questions of leave and attendance, `use-still-shown.ts`, the frame's lists, records and `FormPage`.
5. **Who sees pay:** by role, in what the server sends and not only in what is drawn: a tele-caller, a team lead, the Inventory Manager, Accounts, HR, the General Manager and the Executive, each of one company and of two.

`feat/vs-people` is reviewed at the same time. Its fixes land on that branch: take it in before each report. Ends with `report: vs-people-hr done`, your scores and the list of pictures.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: vs-people-hr <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: vs-people-hr blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 24-12-2026, seat 6 (lane 900): early check, a record
Who sees pay is held in what the server's actions answer, on real Postgres: `apps/web/tests/who-sees-pay.test.ts` (12 tests, passed). Every action behind Staff, Leave, Attendance, Incentives, Salary sheets, My expenses and the statements' download is asked by each of the eleven roles, of one company, of another and of both at once, about 24 people. The answers are searched for eight things that stand on one person's record alone: an incentive that waits, one released, a claim paid, the phone, the words of leave and of its cancelling, the words of a correction, and the photo of a check-in.

| Role | Of themselves | Of those they manage | Of everybody else in a company of theirs |
|---|---|---|---|
| Executive, HR | everything (their own correction waits with somebody else) | everything | everything |
| General Manager | pay, words of leave | words of leave, corrections | words of leave |
| Team lead | pay, words of leave | words of leave, corrections | nothing |
| Project Manager | pay, words of leave | corrections | nothing |
| Accounts | pay, words of leave | what the salary sheet holds: released incentives and claims paid | the same |
| Tele-callers, Store and Inventory Manager, Field Engineer | pay, words of leave | nothing | nothing |

Of a company outside the request nobody is given anything. The Executive and HR are the proof that the search finds each figure where it may be. The BOS holds no date of birth, home address, bank account or identity paper of staff: the `employees` table has no such column, and the test asks for no such field, nor for where a phone was, in any answer.

New actions, on the reads that stood: `listStaff`, `readPersonFigures`, `readIncentiveMonthSummary`, `listIncentivePayees`, each in `several-company-reads.ts`. The pages' own HTML, page data and files are the journey's, with the screens.

Stands on `feat/vs-people` at `0880a766d`.

### 24-12-2026, seat 6 (lane 900): done
Points 18, 19 and 20 are built with their states, tests, journeys, help and documents. No migration (one since, in the fix round below), no new permission, no wider policy, no change to a command (one since, there too), to a figure's meaning, to the kit or to `components/shell`; no limit raised.

Stands on `feat/vs-people` at `9cb66b555`, its fix round included, and is not to take it in again (the coordinator's word of today). What had landed there since, at `3452ae395`, is six commits in its run file alone: the second look, and the lead's answer with four last mends (A to D) still to be built. Two of them will show here through the shared reads: a check-in that waits on a day off, on the staff list, and the days of somebody on the staff of two companies. Of `feat/vs-shell` it holds what `feat/vs-people` holds (304 commits have landed there since), of `main` the same (377), and of `fix/fu-leave-cancel` too; none of the three was taken in directly.

#### What is built
- **Staff** (`/hr/people`): Something missing first for HR and the Executive, each row with the button that settles it; Working here; Left; find by name. The address `?lacks=shift` opens on the people without a shift, for Shifts to lead there. A person's page says what is missing, the month at work, the leave left and what they earned, each only when the read carries it; then the leave, the details and the changes. The form is a page (`/hr/people/new`, `/hr/people/[id]/edit`) that warns before unsaved work is left; manager and shift must be answered, with "Nobody" and "No shift yet" among the answers. The question before approved leave is cancelled is word for word as it was, and so is taking a request back.
- **Incentives** (`/hr/incentives`): the month and the company in the filter row, a person or partner found by name; what waits for the confirmation; the totals beside the month before's; what each one's money waits for. One statement: the target as a bar with how it was worked out, the orders that wait by number, and a commission a credit note settled first, cancelled under More with a reason.
- **Salary sheets** (`/hr/salary-sheets`): the month due with its state and one button, then the months before it, a year at a time. A month opens on To look at first, by name, each with its settling button for whoever may settle it; Accounts reads the name and that something waits. Then the month person by person, and the versions with their files. The addresses with `check=1` still open it.
- Files: `apps/web/src/app/(bos)/hr/{people,incentives,salary-sheets}`, `components/hr/{staff,person,person-more,person-choices,employee-form,give-leave,change-leave-dialog,end-leave,incentive-month,incentive-statement,incentive-questions,salary-sheet-months,salary-sheet-month,salary-sheet-questions}.tsx`, `screens/{staff,incentives,salary-sheets}.ts`, `actions/{hr,incentives}.ts`. The old `people-screen`, `person-screen`, `incentives-screen`, `salary-sheets-screen`, `salary-sheet-month-screen` and `salary-sheet-dialog` are gone. The words of the pages stand in groups of their own (`staff`, `incentiveMonth`, `salarySheet`), so the browser is sent only the questions'.

#### Who sees pay
- **What each action answers** (`apps/web/tests/who-sees-pay.test.ts`, 12 tests): the early check's table above, eleven roles, one company, another and both.
- **What the server sends** (`apps/web/e2e/who-sees-pay.spec.ts`, 2 journeys): ten people (the Executive and HR of four companies, a team lead of two, the General Manager and Accounts of company 1 and of company 2, a tele-caller, the Inventory and the Store Manager of one) ask for each of 24 addresses, as HTML and as page data, and each answer is searched for an incentive, the sheet's figures, a phone and the words of refused leave. Over all the addresses together each is given exactly what the table allows, and no more; HR and the Executive are given all four, so the search finds them, and the HTML and the page data of every address are held to say the same. The download's own server action, sent again from outside the page, gives the figures to HR and the Executive and to none of the others.
- **The sheet's file** (`salary-sheet.spec.ts`): HR's address of a version answers 404 to the General Managers, Accounts of another company, the team lead, a tele-caller and the Inventory Manager.
- The BOS holds no date of birth, home address, bank account or identity paper of staff, so there is none to look for.

#### Checks
| Check | Result | On |
|---|---|---|
| `pnpm typecheck`, all 12 | 11 passed; `web` failed on a test of mine, mended | `8e4de07c8` |
| `web` typecheck; the whole `pnpm lint`; `format:check`; `copy-lint` | clean | `a8eb51d53` |
| Unit tests, `web` | 358 files, 3,473 passed, 1 skipped | `a8eb51d53` |
| Unit tests, `domain`, `db`, `contracts` | 4,476, 242 and 382 passed | `a53daceb5` |
| `db:docs`, `machines:docs` | nothing changed | `8e4de07c8` |
| `pnpm build`, `js-budget` | built; every page within its budget, 155 pages | `a8eb51d53` |
| Journeys `hr`, `incentives`, `salary-sheet`, and `who-sees-pay` on the computer in light | 38, 36 and 36 passed (light, dark, phone) | `a8eb51d53` |
| Journeys `shell`, `help`, `margins`, `attendance`, `my-work`, `leads`, `public` | passed in light; `help`, `margins`, `attendance` in dark and on the phone, `shell` on the phone | `ac9d35bc7`, not again since |
| `who-sees-pay.test.ts`, 12 tests on Postgres | passed | `a8eb51d53` |
| `phase5-isolation.test.ts` | **2 failed:** the two form pages' guard stood where the inventory does not read it; mended in the pages and in my two lines of the inventory, which now name the right to write under `also` | `a8eb51d53` |
| `several-company-reads` and six more suites of the domain's reads and sheets | 107 passed, **2 failed**, both in `attendance-review`: see below | `a8eb51d53` |
| `check-doc-links.py` | one bad path, in `fu-label-files.md`, not of this slice | `30716b2ec` |
| `phase5-isolation` and `who-sees-pay.test.ts` again | 56 passed, 12 of them who sees pay | `d4dd2bbd7` |
| Typecheck of `web` and `db`; eslint of `hr` and the testing lists; unit tests, `web` (3,473 passed); build and `js-budget` | clean | `d4dd2bbd7` |
| Journeys `hr`, `incentives`, `salary-sheet`, `who-sees-pay`, `help`, in light | 45 passed, 1 skipped | `d4dd2bbd7`; dark and phone not again since `a8eb51d53` |

**`pnpm test:security` has not passed as a whole.** It ran once, about `076f2a33a`: the `db` package gave 3,918 passed and 1 failed, and the run stops there, so the whole suites of `domain` and `web` have **not been run**; only the files above. The three failures left are of a database the journeys have used, as far as their rows show:
- `alert-counts` puts in a setting for the Caller Co-pilot in company 3, which the journeys' seed has put there already.
- `attendance-review` expects a late day on 06-10-2026 in company 2, which the journeys' seed makes a holiday.

They were not run on an empty database, so that they pass there is expected and not shown. **The prep or CI must run the whole suite on an empty one before the merge.**

**One journey failed once and its cause is not proven.** "HR cuts approved leave short" did not find "This did not open. Check your connection" in dark, on `aa3bf8fcf` with the next commit's change. The same journey passed the six times it was run again on a fresh seed. Its trace was written over by a later run. The likely cause, read in the code: the kit fetches what shows a message once the page is at rest, and the journey took the signal away before that. It now waits for the page to be at rest first, as the three other journeys without a signal do; what it expects is unchanged.

#### Plans
No read is new here; the reads' plans at 3,058 people, 2.46 million check-ins and 273,985 incentive lines are in [the people reads](../../04-architecture-appendix/hot-reads.md#the-people-reads-vs-people): `listStaff` 29.8 ms and a name 15.5, a person's figures 14.6, the month's incentives 18.9, its payees 24.0, the check 182.6. Salary sheets asks the check once more than before, for the month due alone, to say how much there is to look at; past 50 people a month's page asks it once for every 50 shown.

#### Beside the drawing
Looked at in light, dark and on a phone, with much, little and nothing on them. What differs, and why:
- No read holds a job title, the time somebody came in or the hours of a shift on the list; these are not shown. A person's page has no list of their own claims to lead to.
- A row settles one thing at a time, the shift before the manager before the leave; the person's page has a button for each.
- "Released" stands on HR's pages too, as the lead answered for a person's own incentives (finding 6) and as the drawing has it. The line of `visual-borders` §2 that says "Paid out" is the lead's to change.
- An order that waits goes by its number, with neither the customer nor what is owed, as the brief says. A statement alone has no file, since the audited download gives the month.
- The tabs of Incentives stand under the title, the layout's one place for them, above the band and the figures.
- Salary sheets shows one company at a time, as the brief says, and a correction that waits without its day, which the check does not carry. The month's people stand by name; the read has no search and no other order.
- Amounts carry their paise and "None" or "Nothing" stands for a dash, which a screen reader does not read.
- A name looked for with no view chosen is looked for among those who work here.

#### Missing in the kit (nothing changed there)
- `PlainTable` has no one-line form for a phone, so a month of twenty people is a long page there. `Figures` stand one under another on a phone.
- A message asked for while there is no signal, before the page has come to rest, is lost: `toast.tsx` fetches its region then and does not try again.
- `PageMore` gives no `buttonRef`, which a question opened from its menu needs to hand the focus back; `MoreMenu` is used directly.
- Without a user now, and not mine to remove: `LEAVE_STATE_TONE`, `useLeaveRequestStateText` and `useLeaveNote` in `components/hr/hr-text.ts`.

#### Pictures for the prep to make (none is committed from here)
In the three projects each. **New:** `incentives.spec.ts/incentive-month-hr`, `hr.spec.ts/person-new`. **Changed:** `hr.spec.ts`: `hr-people`, `leave-ask-for-person-dialog`, `leave-asked-by-approver`, `leave-cancel-dialog`, `leave-take-back-dialog`, `person-leave-cut-short`; `incentives.spec.ts`: `incentive-statement-hr`; `salary-sheet.spec.ts`: `salary-sheet-months`, `salary-sheet-check-person`, `salary-sheet-make-dialog`, `salary-sheet-versions`, `leave-cancelled-sheets-dialog`. The three dialogs of leave keep their words; the page behind them is another.

#### Scores
| Screen | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 |
|---|---|---|---|---|---|---|---|---|---|---|
| Staff, the list | yes | yes | yes | yes | yes | yes | yes | yes | yes | 9.2 |
| A person | yes | yes | yes | yes | yes | yes | yes | yes | yes | 9.1 |
| Their form | yes | yes | yes | yes | yes | yes | yes | yes | yes | 9.1 |
| Incentives and a statement | yes | yes | yes | yes | yes | yes | yes | yes | yes | 9.2 |
| Salary sheets and a month | yes | yes | yes | yes | yes | yes | yes | yes | yes | 9.1 |

Point 6 is axe in light, dark and on a phone in the journeys, with the keyboard's place after each question; point 7 is `js-budget.json`, and Lighthouse is CI's. What keeps each from 10: the long cards on a phone; a list where most people lack the same thing says the same sentence many times; the check's people cannot be ordered by amount.

#### Decisions and assumptions
- Whoever may make a sheet of a month a payee stops still has the button: the command refuses it and says why, and the list above it names the person.
- A sheet that still holds good is made again from a quiet button; the main one stands when nobody has made it or somebody changed since.
- The seed gives one person a phone and leave refused in 2025, for the search alone.
- `js-budget.json`: a line each for the two form pages (187.0 kB, limit 196); `/hr/people`, `/hr/people/[id]`, `/hr/incentives` and `/hr/salary-sheets` are lowered to what they load plus 5 %.

#### For others
- An attendance site's name may have 120 letters and a person's place of check-in takes 80.

Skills loaded: `vercel-react-best-practices`, `web-design-guidelines` (its rules are fetched from a site this session may not reach, so `docs/08-design-system.md` and axe stood in).

### 24-12-2026, the lead: the review, and the fix round

Every number counted a second time from the raw tables, and they hold; what the pages say about them does not always. **1 and 3 to 16 now,** by the reviewer's fixes, with these words where a choice was left:

- **1.** What waits is everything that can still change the sheet: any check-in, check-out or correction not yet decided in the month, on whatever kind of day, and leave asked for in it. "Nothing waits." is said only after all of them were asked.
- **2 goes to `fix/fu-person-leaves`,** which owns what leaving does: until the last day has passed the person works as before. Here the question already says so in the words of that branch once it is on `main`; until then it refuses a last day still to come ("Enter this on or after the last day").
- **3.** By the shared helper (`fix/fu-read-then-done`, merging tonight): the form sends what it was opened with.
- **4.** The button leads to the record that is there, to link its sign-in.
- **7.** The question names the people, the sums and what is still open.
- **13.** The company; the manager and the shift with their reason in the report.

**The questions:** the reason of a leave stays with those who decide it. *Leave left* gives the paid days alone as its figure, the unpaid under it. Somebody on two companies' staff is told of on the page of the sheet, in one line. A new shift: the question says that days of a month whose sheet is not made are counted anew. How leave stands beside working days on the sheet is the client's accountant's to say; it is on their list.

The three fixes of `feat/vs-people` come in with its last mends (`report: vs-people last mends`), and 1 is looked at again on them. `report: vs-people-hr fixes`.

### 24-12-2026, seat 6 (lane 1034): the fix round
Findings 1 and 3 to 16 are mended, and the lead's three answers are in. Stands on `feat/vs-people` at `344b9ccf1`, as pull request #492 has it, with `main` at #491.

| # | The mend | The test |
|---|---|---|
| 1 | "To look at first" names whoever has a check-in or check-out not decided on any day they were on the staff (`day.waiting` of the joined code), a day off, a holiday and a day of leave too; a correction not decided; and leave asked for in the month. "Nothing waits." only after all of them. Beside a counted day: "The day counts as it stands until it is decided." Leave asked for is answered by `app.salary_sheet_attendance()` with the person alone, since Accounts makes sheets and reads no leave (migration `hr4_sheet_leave_asked`) | `salary-sheets.test.ts`, one for each kind: a check-out after a counted check-in, a Sunday, a holiday, a day of leave, a correction, leave asked for. With the old rule: 6 failed |
| 2 | Here only the refusal: "Enter this on or after the last day." The rule is `fix/fu-person-leaves`' | the journey on Staff |
| 3 | The form sends what it was opened with (`seen`), and `hr.employee.update` holds it to the record under its lock with `assertAsRead()`. The second person reads what changed, was and now, and by whom; the boxes they did not touch take it, the ones they wrote in stay. The facts are kept as the form opened, though the page is read again under it (N1), and `by` is of the record's own row (N4). No digit of a phone number of either reaches the activity log | `employee-form.test.ts` on two connections, `employee-form.test.tsx`, and the journey with two people |
| 4 | "No staff record is linked to {name}'s sign-in", with *Link* to the one active record of that name that has none, else *Add them* with name and sign-in chosen; "released" for "paid" | `salary-sheets.test.ts`, `salary-pages.test.tsx`, `staff-pages.test.tsx` |
| 5 | "Days they do not come are not counted as absent until a shift is set.", on the sheet, in Staff and on the person's page | `salary-pages.test.tsx` |
| 6 | What was taken back by a credit note is not waited for | `incentive-payees.test.ts` |
| 7 | The question says how many people, the incentives released, the claims paid and how much is still open; the list keeps what is open beside a sheet that is made | `salary-pages.test.tsx`, the journey, and `who-sees-pay.test.ts` for the two sums by role and company |
| 8 | "Nothing waits." alone while the month runs | `salary-pages.test.tsx` |
| 9 | On a phone Download file is under More while the month waits to be confirmed, and the bar's buttons have one height | `incentives/page.test.tsx`, the phone's journey |
| 10 | What is the reader's own: "Somebody else in HR decides it.", no button | `salary-sheets.test.ts`, `salary-pages.test.tsx` |
| 11 | "with September 2026" under a claim paid with another month; the column is "Incentives released" | the same two |
| 12 | "Joins on …" in place of today's state | `staff-pages.test.tsx` |
| 13 | A choice of company, whose counts are of that company alone | `staff.test.ts`, `staff-pages.test.tsx` |
| 14 | "Nothing is worked out for …" when the month asked for has none | `incentives/page.test.tsx` |
| 15 | The true count, and "The newest 50 of 63" | `hr.test.ts`, `staff-pages.test.tsx` |
| 16 | A sheet made whose month could not be checked says so | `salary-pages.test.tsx` |

**Seen to fail:** the new web tests over the pages as they were before this round: 20 failed, 39 passed, with a failure for each of 1, 3, 4, 7 to 16 that has a page. 5 is in the same case as 1.

**The lead's answers:** Leave left counts the paid days, the unpaid stand under it. The sheet's page names in one line who is on the staff of another company too, in the view of all companies, and only of companies the reader makes sheets for. The shift's box says that days of a month whose sheet is not made are counted anew.

**Left out, with the reason (13):** the filters by manager and by shift. Something missing already finds who has neither, a manager reads only their own people, and one name finds one person. "See the days" on a person's page still opens the team's month: that page is `vs-people`'s and has no choice of one person.

**Decided here**
- `seen` is required, as AGENTS §5 asks once every screen sends it. `fix/fu-person-leaves` calls `hr.employee.update` in its tests without it (two places in `person-leaves.test.ts`): whichever merges second adds it.
- A payee is matched to a record by the exact name, and only when one active record without a sign-in has it; two of one name are not guessed between.
- A download that fails is told in a notice, since the button may stand under More.
- On a phone the tables are the kit's new rows: the figure a person looks for stands at the right (present days, earned, days of leave, where somebody is today), what says itself has no label.
- Migration `hr4_sheet_leave_asked` stands after `main`'s last (0477); the function's body is `main`'s only version of it and the one kind more. `renumber-migrations.mjs` took `fu_leave_cancel` for this slice's, since `main` holds it under other numbers, and wrote it twice; that was undone, and `main`'s folder is whole as it is there.

The checks, the pictures and the scores are in this round's last entry, of 25-12-2026, below.

### 25-12-2026, the lead: GitHub in place of the fresh database

Not to be waited for: every suite and every journey runs on GitHub for this commit, each on an empty database of its own; the lead writes here what it finds beside pictures. `feat/vs-people` holds its last mends, Money's last points and `main` (#491): take it in, finish what needs no database, and report `vs-people-hr fixes` with the list of pictures.

### 25-12-2026, the lead: what GitHub's run says

Run `51668694971`: db and web passed whole. **Two are this branch's:**

1. `tests/commands/salary-sheets.test.ts`, "what may still change the sheet is all said (a check before it is made)": the database is given the date `undefined-11-11`; the test's year is not there.
2. `tests/queries/record-place.test.ts`, "customer: each role finds what row security shows it, in its company alone": for the Executive it expects false and gets true. Say whether a row of this branch's tests is left in the other company, or whether it falls on `main` too.

The sizing's time and `finance.expense.claim.reject` are mended on `feat/vs-people` (e9aa6914b, 0ab2e60c0), which also holds Money's last points since: take it in once more at the end (f9514c23c). The journeys failed on pictures alone, but for the second tries that follow from them.

### 25-12-2026, seat 6 (lane 1034): the end of the fix round
Stands on `feat/vs-people` at `344b9ccf1` (it brings no migration; `pnpm db:generate` reports no change). The code is that of `a4b74573f`.

**The two faults of GitHub's run**
1. **`salary-sheets.test.ts` was this slice's, in the test alone.** The case worked out its days while the file was being read; since the merge with `feat/vs-people` the year is chosen in the file's set-up, which runs later. The days are now worked out in the case's own set-up.
2. **`record-place.test.ts` is no row of this branch, and can fall on `main` too.** The fixture makes its customers in one transaction, so all of them have the same `created_at`, and one of them is shared by companies 1 and 2 (ADR 0008). The test took "the newest" of company 2, which among equals is any of them. Read here from the fixture alone, with no other test run: three customers of company 2 at `23:21:40.415487`, two of company 2 alone (the Executive of company 1 does not find them) and the shared one (found, rightly). The page's code is right. The test now asks for a record that is in that one company alone, for every kind. The file is not this slice's, and is on `main` with the same fault: until this merges, a red run there with that name is this.

**A third, found here:** the new case of `packages/db/tests/security/salary-sheets.test.ts` (leave asked for, told by the person alone) had never run. It failed on its first run: it asked as an Accounts person who is not on record, whom the function refuses. It now asks as people on record, the refused ones too, so that they are refused for their role and company.

**One change of a page, from the look:** on a phone the earlier months of Salary sheets had a button as wide as the page under each; the state now stands under the month and Open beside them, half the height.

**Checks**

| Check | On | Result |
|---|---|---|
| `db`: `salary-sheets`, `grants` | `99b73ffac` | 19 passed; `grants` passed in the run before, whose one failure was the third fault above |
| `domain`: `salary-sheets` and `record-place` in one run | `98710fa90` | 62 passed |
| `domain`: `employee-form`, `hr` (commands and queries), `leave-withdrawal`, `leave-reads`, `staff`, `incentive-payees` | `98710fa90` | 119 passed |
| `domain`: `several-company-reads`, `reader-parity` | `a4b74573f` | 19 passed |
| Typecheck of `web`, `@shakti/domain`, `@shakti/db`; `format:check`; `copy-lint` | `99b73ffac` | passed |
| `pnpm lint`, whole | `99b73ffac` | passed |
| Unit tests | `99b73ffac` | `web` 3,949 passed, 1 skipped; `domain` 4,577 passed. `sizing.test.tsx` holds with `e9aa6914b` |
| `pnpm build`, `js-budget` | `a4b74573f` | 155 pages within their limits, none raised |
| Lint, Prettier and the unit tests of `components/hr` and `src/app` | `a4b74573f` | passed |
| `db:docs`, `machines:docs` | `a4b74573f` | nothing changed |
| Journeys `hr`, `incentives`, `salary-sheet`, `who-sees-pay`, dark | `99b73ffac` | 37 passed, 3 skipped, the sign-ins included; pictures not compared |
| Journeys `hr`, `incentives`, `salary-sheet`, phone | `a4b74573f` | 39 passed, the same |
| `check-doc-links.py` | `a4b74573f` | one bad path, in `fu-label-files.md`, not this slice's |

**Not run:** the whole suites and all journeys on this commit, which are GitHub's. Its run `51668694971` was of `c9042f2ad`, and **no journey ran in dark there**: both dark jobs were stopped in their *Build* step at its limit of 8 minutes. The light journeys of these pages were last run here before the merge with `main`, and on GitHub in that run, where they failed on pictures alone. Finding 6's test was not run against the old code, and the refusal of finding 2 is held by the journey alone.

**Pictures the prep must make,** in light, dark and phone. None is committed. Looked at here on the merged code, in dark or on a phone: `person-new`, `hr-people`, `person-leave-cut-short`, `incentive-month-hr`, `incentive-statement-hr`, `salary-sheet-months`, `salary-sheet-make-dialog` and `salary-sheet-versions`. **Not looked at on it, so for the prep to look at with care:** `leave-approve-dialog`, `leave-asked-by-approver`, `incentive-statement-own` and `salary-sheet-check-person`, and every one of them in light.
- `hr.spec`: `person-new` (new), `hr-people`, `person-leave-cut-short`, `leave-approve-dialog`, `leave-asked-by-approver`.
- `incentives.spec`: `incentive-month-hr` (new), `incentive-statement-hr`, `incentive-statement-own`.
- `salary-sheet.spec`: `salary-sheet-months`, `salary-sheet-check-person`, `salary-sheet-make-dialog`, `salary-sheet-versions`.
- Made on an empty database: the question before the sheet counts the people and what is open, so rows left by a suite change it.

**Scores again, by the builder**

| Screen | Review | Now | What keeps it from 10 |
|---|---|---|---|
| Staff | 8.5 | 9 | no choice of manager or shift (left out, with the reason above) |
| A person | 7 | 8.5 | "See the days" opens the team's month; leaving still acts at once until `fix/fu-person-leaves` merges |
| Add and change a person | 8 | 9 | the phone number is shown as `+91…` without its spaces in the box |
| Incentives and a statement | 8 | 9 | on a phone the figures stand one under another before the list |
| Salary sheets, the list | 8.5 | 9 | on a phone the state of the latest month stands apart from its count |
| A month's sheet | 7 | 9 | many lines for each person on a phone |

**For others:** `fix/fu-person-leaves` must send `seen` in the two places of `person-leaves.test.ts` where it calls `hr.employee.update`, whichever of the two merges second. The dark jobs' *Build* limit is the lead's to look at.

### 25-12-2026, the lead: the last mends, after seat 16's check

**1, 2 and 3** as the check proposes, each with a test that fails without it. **4** stays with `fix/fu-person-leaves`, which is ready and merges first: it follows with the merge of `main`. That merge is a step of its own and the lead calls it: the leaving question, *Put back on the list*, *Change last day* and the standing of who left then go from `people-screen.tsx` and `person-screen.tsx`, which this branch deletes, onto its own pages, with their journey; and `recordOf()` in `salary-sheets.ts` finds a record with a last day still to come.

Then lint, types, the unit tests and the suites touched, and `report: vs-people-hr ready`. The pictures are the lead's.

### 25-12-2026, seat 6 (lane 1101): the last mends
Points 1, 2 and 3 of the check are mended. 4 is not touched: it comes with `fix/fu-person-leaves` and the merge of `main`, a step of its own. Nothing was merged; the branch still stands on `feat/vs-people` at `344b9ccf1`. No migration changed: `app.salary_sheet_attendance()` already gives the id of the leave asked for, so who asked is looked up in the query.

| # | The mend | The test, seen to fail without it |
|---|---|---|
| 1 | Leave HR asked for in somebody's name says "Somebody else in HR decides it.", without a button, to whoever asked for it. The rule is the one *Leave to decide* has, moved into one place for both (`needSecondApprover()`, `packages/domain/src/hr/leave-second-approver.ts`). So an Executive who alone may answer leave keeps the button, and somebody with a request of their own waiting beside it does too. Accounts, who reads no leave, is told as before | `salary-sheets.test.ts`: HR, the Executive and Accounts on the same two people. `leave-withdrawal.test.ts`: the Executive with another approver there, and alone |
| 2 | The line about another company's staff names only who was on both staffs on one day of the month at least (`onBothStaffs()`). The read of a company's people gives each person's first and last day there in the month; the browser gets the names alone, as before | `screens/salary-sheets.test.ts`: moved from one day to the next, one shared day, the month's first and last day, left and came back. `who-sees-pay.test.ts`: moved on 15/16, then one shared day, on Postgres, and no date in the answer. `salary-sheets.test.ts`: the two days the read gives (new with the read, so not run against the old code) |
| 3 | "An incentive was released to somebody whose sign-in no staff record is linked to. Settle it under To look at first." | `salary-pages.test.tsx`: the refusal says what the page says, and names its section by its title |

The help page on Salary sheets says of what somebody asked for in another's name that somebody else in HR decides it.

**Checks,** each with the commit it ran on. After `9d883fd27` came one line of the help page (`29992e151`), one line of a test list (`beebc2b05`) and this entry; no code of a page, a query or a command.

| Check | On | Result |
|---|---|---|
| Typecheck of `web` and `@shakti/domain` | `9d883fd27` | passed |
| On Postgres, `domain`: `salary-sheets`, `leave-withdrawal` | `9d883fd27` | 73 passed |
| On Postgres, `web`: `who-sees-pay` | `9d883fd27` | 15 passed |
| `format:check`, `copy-lint` | `29992e151` | passed |
| On Postgres, `domain`: `reader-parity`, `hr`, `leave-reads`, `several-company-reads`, `people-reads-roles` | `29992e151` | 76 passed |
| On Postgres, `db`: `salary-sheets` | `29992e151` | 19 passed |
| On Postgres, `domain`: `phase5-isolation` | `29992e151`, then `beebc2b05` | failed once: the two new fields of the read were not on its list of fields (`packages/db/src/testing/phase5.ts`). Added; 64 passed |
| Typecheck of `@shakti/db` | `beebc2b05` | passed |
| Whole lint | `beebc2b05` | passed |
| `pnpm build`, `js-budget` | `beebc2b05` | 155 pages within their limits, none raised |
| Unit tests of `web` and `domain` | `beebc2b05` | 3,953 passed, 1 skipped; 4,577 passed |
| Unit tests of `contracts` | `7aca29100` | 392 passed |
| `db:generate`, `db:docs`, `machines:docs` | `7aca29100` | nothing changed |
| `check-doc-links.py` | `7aca29100` | one bad path, in `fu-label-files.md`, not this slice's |

**Not run:** the whole suites and the journeys, which are GitHub's.

**Pictures:** none of the list above changes by these three, since none holds leave HR asked for in a name, the line about another company, or the refusal. No journey was run to see it.

### 25-12-2026, the lead: the last step, the join with a person who leaves

The last mends are read and right. Now this slice comes onto the collecting branch, by you, since the two meet on the person's page and it is a piece of design and not only a merge.

1. **Take in `origin/join/two`** by one merge commit. It holds `main`, Money and My work, a person who leaves, the settings of people, prices, projects, purchasing, both parts of what a page showed, and the chance tests. Migration 0477 moves behind its last one (resolve the conflict in `packages/db/src/testing/phase5.ts` first: `renumber-migrations.mjs` stops without a word while it stands).
2. **The person's page has everything `fix/fu-person-leaves` gave the old one** (`docs/runs/phase7/fu-person-leaves.md`; on `join/two`: `components/hr/person-screen.tsx`, `components/leaving/`): the band *Leaves on 31-01-2027* with *Take it back*; *Mark as left* and *Change last day* with their question (when the sign-in ends and who is told, whose the leads, visits and claims are, the way to link a sign-in); *Put back on the list*, with the leave that does not come back; what still stands in the name of somebody who left; where the focus goes after each. In the page's own form: the badge and the band for the state, *More* for the acts, each question loaded when it is asked for. `person-more.tsx`'s own *Has left* goes. Every case of `person-screen.test.tsx` stands again on the new page, and `person-leaves.spec.ts` passes.
3. **On the staff is `app.on_staff(left_on)` / `isOnStaff()`, never `employees.active`,** in every read of this slice (the staff list, the figures, the salary sheet's checks, what is missing). A test whose person "left" has a last day gone by.
4. **`seen` on the salary sheet:** `checkSalarySheetMonth()` answers `figures` beside `totals`, and the form sends it: `hr.salary_sheet.issue`, `hr.incentive.confirm_month` and `hr.employee.update` move from WAITS to ASKS in `as-read-list.test.ts`, `seen` required. Finding 3 of the first review (two HR Admins on one form) is that rule.
5. `pnpm test:security` whole on a fresh database, the unit tests, the build with `js-budget` (the person's page stands at 210 of 210 kB on `join/two` before the last mend, so look at it early), the journeys `hr`, `person-leaves`, `people-hr`, `salary-sheets`, `incentives`, and `report: vs-people-hr joined`, with the person's page scored again. The lead reads the difference.

### 25-12-2026, seat 6 (lane 1133): the join with a person who leaves
`origin/join/two` is taken in at **`60a45858b`**, by one merge commit (`49568554e`). It has moved on since, by 190 commits; those are not here.

**1. The merge.** 0477 is now `0495_hr4_sheet_leave_asked`, and against `60a45858b` the migrations folder differs by that file, its snapshot and its journal line. No other migration of `join/two` redefines a function it does. `en.json` was merged key by key and every key compared with both parents: the only ones not as one parent has them are those named under 2 to 4.

**2. The person's page** has what the old one was given (`components/hr/person-leaving.tsx`, `person-more.tsx`, the page; `components/leaving/` as it was):

| What | Where it stands now |
|---|---|
| "Leaves on 31-01-2027", "Left on 30-11-2026" | the badge beside the name, for every reader; "Leaves on" on the staff list too |
| *Take it back* | the band at the top, HR alone |
| *Mark as left*, *Change last day* | last under More, with the join's own question word for word; it is fetched when it is asked for. *Link their sign-in* opens the form on that box |
| *Put back on the list* | the header's button, where *Change* stands for somebody at work. It is the one act left there, so it is no menu of one line, and the keyboard finds it at once |
| What still stands in their name | under the header of somebody who left |
| The keyboard afterwards | on *Put back on the list* once they left, on the name once the day is taken back |

*Has left*, its question and the old two screens are gone, with the balance dialog and the helpers that only they used. Every case of `person-screen.test.tsx` stands on the new page, in `staff-pages.test.tsx`; the case of the fields to ask for leave had moved there before.

**3. On the staff** is the date's to say. `listStaff`, `readPersonFigures` and the attendance reads had it from the join's own functions; `recordOf()` of the salary sheet asked for no last day at all and now asks `isOnStaff()`. "Left on" beside a payee of a month's incentives and on the salary sheet reads "Last day", as `join/two` had made it, since the day may be to come.

**4. What the page showed.** `seen` is required on the three commands and they stand on ASKS (`as-read-waits.test.ts` had two of them too). *Confirm the month* sends the people and the sum its question named; when they changed it shows both, and the next press agrees to the new ones. *Make the sheet* sends the check's word for all its rows; those are too many to read in a question, so it says that the days or the money changed and has the page opened again.

**Tests new here:** `person-leaving.test.tsx` (5) and `press-sends-read.test.tsx` (2) in a browser's document; `staff-pages.test.tsx` 7 more; on Postgres one in `staff.test.ts` (a last day in 30 days, today, yesterday, in all three views and the figures) and more in `salary-sheets.test.ts` (a record with a last day to come is found, one gone by is not). Every test that makes a sheet or confirms a month now sends what its check read.

**The person's page weighs 188.2 kB** (`fc648361d`'s code) of its own 194; it was 191.4 of 210 on `join/two`.

**Not this slice's, found on the way:**
- `/procurement/orders/[id]/edit` weighs 188.1 kB of 188 and fails `js-budget`. I built `60a45858b` alone, without this slice: the same 188.1. No limit is raised.
- `document-collection.test.ts`, "asks for the papers the page showed", fails on `60a45858b`'s test as it stands: its project has no steps, so the read names nothing. `join/two` has mended it since, in `ef4df357a`.

**Checks so far,** each with the commit it ran on. After `dcd921e11` only the web changed: what the old person's page alone used is gone (`fc648361d`), one line of a list of folders and the shape of one test (`98e2d5f8c`), and this entry.

| Check | On | Result |
|---|---|---|
| Typecheck of `contracts`, `db`, `domain` | the merge, then `domain` again on `dcd921e11` | passed |
| Typecheck of `web` | `fc648361d` | passed |
| **The whole of `pnpm test:security --continue`** on an empty database | `dcd921e11` | `db` 4,045 passed; `domain` 4,656 passed and 1 failed, the one named above; `web` 1,084 passed, 3 skipped (its part ended after the clean-up of `fc648361d` was in the tree) |
| Unit tests of every workspace | `fc648361d` | passed, but for the list of folders that still hold old text sizes: `components/hr` has none left, so its line went; that file and `components/hr` again on `98e2d5f8c`, 85 passed |
| Whole lint | `fc648361d` | one error, in a test of mine; mended, `components/hr` again on `98e2d5f8c`, passed |
| `format:check`, `copy-lint`, `db:generate`, `db:docs`, `machines:docs` | `fc648361d` | passed, nothing changed |
| `pnpm build`, `js-budget` | `98e2d5f8c`, and `60a45858b` alone | every page within its limit but the one named above, on both |
| Typecheck of `web`, again | `d3a1d91b1` | passed |
| Journeys `hr`, `person-leaves`, `settings-hr`, `salary-sheet`, `incentives`, `who-sees-pay`, on a new database seeded once, the sign-ins included | `d3a1d91b1` | 62 in each project, none failed: light 61 passed and 1 skipped, dark 59 and 3, phone 60 and 2; pictures were written anew, not compared |

**Stopped by the lead here** (25-12-2026, 09:38 UTC), with the journeys passed. Not done: the score of the person's page, the list of pictures that change, and the unit tests and the lint run whole again after the one failure of each. The branch holds `join/two` at `60a45858b`, not its newer commits.

## Review

### Review, 24-12-2026, seat 16 (lane 1025)

**Verdict: not yet. Mend findings 1 and 2 first; 3 to 5 belong in the same round, being small.** The pay figures on the sheet, the rights and the two-makers case held in every trial. What fails is what the pages tell HR: one says nothing waits when something does, one takes a person off the staff weeks early and never says it is final. The branch lacks three fixes of its parent `feat/vs-people` (`5ff27ad73`, `cbbfd1576`, `02f5a57e1`), as the builder was told; they must be in before it merges, and finding 1 checked again on them.

Tried on the slice's production build and its own Postgres at `d4dd2bbd7`'s code, with made-up people of every role signed in through the app. Past check-ins, leave, accruals and claims were written into the test database directly, as the journeys' seed does. "Tried" means seen on screen or in the tables; "read" means only read in the code.

#### Findings, the worst first

| # | Severity | Where | What happens, and to whom | How known; elsewhere | Smallest fix |
|---|---|---|---|---|---|
| 1 | **High** | `packages/domain/src/queries/hr/salary-sheets.ts:267`; `salarySheet.look.none` | "To look at first" says **"Nothing waits. The sheet can be made as the month stands."** while a check-out waits in Attendance › To decide. The day counts as half a day (12.5 of 13), HR makes the sheet, and the CA gets half a day too few. Only days whose status is "not decided" are counted; a waiting check-out after a counted check-in, and any waiting check-in on a Sunday, a holiday or a leave day (accepted, it adds a day off worked and its hours), are left out. | Tried: company 4, 25-11, sheet made as version 1 with the row still in the queue; company 3, 12-11 and Sunday 15-11, both missing from a list of 8. `main` counts the same way, with "Nothing to look at before making the sheet." | Name every person with an undecided check-in or check-out on a day of the month, whatever the day's status. Beside a counted day say "The day counts as it stands until it is decided." |
| 2 | **High** | `apps/web/src/components/hr/person-more.tsx:114`; `hr.person.leftQuestion`; `packages/domain/src/commands/hr/employees.ts:283`; `packages/domain/src/hr/own-employee.ts:24` | **"Has left" takes a last day still to come and acts at once.** With 31-01-2027 typed on 24-12-2026 the person is under Left the same minute, "Left on 31-01-2027". From then on their check-in is refused ("You are not on this company's staff list yet") and so is a correction, yet the salary sheet counts them until 31-01, so each day they work is a day absent. **It also cannot be undone and the question does not say so:** Change and More are gone, the record refuses every edit, and the form for a new record no longer offers their sign-in. A wrong person or a wrong date stays, and somebody who comes back cannot be linked. | Tried: both refusals through the real commands, the running December sheet, the sign-in list. The commands are `main`'s; the question's words and `staff.empty.leftNote` ("from their last day on") are on this slice's pages. | Refuse a last day after today, in the command and beside the field, and say in the question "This cannot be undone." A way to take it back is a slice of its own, for the lead. |
| 3 | Medium | `packages/domain/src/commands/hr/employees.ts:207`; `hr/people/[id]/edit` | **Two HR Admins on one person's form: the later save undoes the earlier one without a word.** One set the phone number and a new manager; the other, on a form opened before, changed only the shift. The phone number and the manager went back to what they were. The manager decides leave and attendance. The activity log says only whether a phone number is on record, so the number cannot be found again. | Tried. The command is `main`'s; the form is now a page that stays open longer. | Send what the form was opened with (the record's last change) and refuse with "Someone changed this just now", as the sheet's `seenVersion` does. |
| 4 | Medium | `apps/web/src/components/hr/salary-sheet-month.tsx:62`; `salarySheet.look.payee` | "{name} is not on the staff list … **Add them**" is also shown for somebody who is on the list without a linked sign-in. The button opens an empty form with neither name nor sign-in; filled in as it stands, it makes a **second record**, the warning stays, and the next sheet carries the person twice, once with 24 days absent. It says "were paid" of an incentive that was only released. | Tried. `main` has the same rule and sentence; the button is new. | Pass the sign-in to the form and choose it there; say "No staff record is linked to {name}'s sign-in"; "released" for "paid". |
| 5 | Medium | `apps/web/src/components/hr/salary-sheet-month.tsx:128`; `salarySheet.look.noShiftNote` | For somebody with no shift the sheet says 29 working days, 11 present and **"Not in: None"**: 18 days are told nowhere. Such a person is never counted absent, while the note says "Their days are counted against the standard working day." HR and the CA read a full month's attendance. | Tried. The rule is `main`'s and documented in the code; the words are the slice's. | Note: "Days they do not come are not counted as absent until a shift is set." |
| 6 | Low | `packages/domain/src/queries/hr/incentives.ts:333` against the totals | An incentive taken back contradicts itself: the row says "Waiting: Nothing" and "1 order to be paid", the figure above "₹0.00, nothing is left to release", and the statement names no order that waits. | Tried | Leave taken-back orders out of "What it waits for", or say "1 order to be paid again" in all three. |
| 7 | Low | `hr.salarySheets.detail` in `en.json:11706`; `salary-sheet-months.tsx` | The question before the sheet names no people, no sums and nothing still open; the drawing's does ("… things are still open"), and the difference is not named. Once a sheet is made with 7 things open, the list shows only "Made" and Download. | Tried | Put the counts into the question; keep "7 things to look at first" in the list. |
| 8 | Low | `salarySheet.look.none` on a running month | December, and February 2027, say "Its sheet can be made from the 2nd of the next month" and just under it "The sheet can be made as the month stands." | Tried | "Nothing waits." alone while the month runs. |
| 9 | Low | `hr/incentives/page.tsx:150`, the bar on a phone | "Confirm the month" is 52 px high beside buttons of 44 px at 320, 360 and 400 px; at 320 px "Download file" touches and crosses its border. | Tried, measured; `main` not compared | Put Download under More on a phone. |
| 10 | Low | `salary-sheet-month.tsx:86` | An HR Admin's own waiting check-in stands with **Decide**, which leads to a queue that rightly leaves it out. Nothing says that somebody else must decide. | Tried | For the reader's own: "Somebody else in HR decides it", no button. |
| 11 | Low | `salarySheet.claims`, `salarySheet.incentives` | "Claims paid" of November held ₹750.00 paid with September, which had no sheet; the file says so, the page does not. "Incentives" is what was released less what was taken back **in** the month, so it can be -₹1,500.00 and differs from Incentives › the same month, where "Released" is of what was earned in it. | Tried. The rule is the design's (phase5 §8.3). | "with September 2026" under such a claim; "Incentives released" as the column's name. |
| 12 | Low | `packages/domain/src/queries/hr/staff.ts:88` | "Working here", "Everyone who works here", holds somebody who joins on 20-01-2027. | Tried | "Joins on …" in place of today's state. |
| 13 | Low | Staff's filter row | The drawing has company, manager and shift; the page has only the name and what is missing. An Executive or HR of four companies cannot ask for one company's staff. The report does not name the difference. | Tried | Add the company; name the other two with their reason. |
| 14 | Low | `/hr/incentives?month=` | A month not worked out yet (July, December) opens November without a word. | Tried | Say that the month asked for has none. |
| 15 | Low | `components/hr/person.tsx:181`, `:333` | Leave asked for and "Changes to the leave left" are read 50 at most, and the count shown is that of the rows read. | Read | "50 or more", or the true count. |
| 16 | Low | `components/hr/salary-sheet-months.tsx` | When the month's check fails to load, a sheet already made is offered for download without saying that it may be out of date. | Read | Say that it could not be checked. |

#### Questions to the lead, not faults
- A leave counts every calendar day on the sheet, so 24 working days can stand beside 20 present and 6 of paid leave (4 of them working days). Documented in `attendance-day.ts`, but is it what the CA wants to read?
- A person on two companies' staff at once is absent in one for each day worked in the other (13 days in the trial). The parent's fix keeps the sheet so on purpose; should HR be told on the page?
- The General Manager and the person's manager read a leave's reason in the person's own words, on the person's page. They answer leave, so it may be meant.
- "Leave left" adds paid and unpaid kinds into one figure. The kinds stand under it.
- A new shift also recounts days gone by, in a month whose sheet is not made. The drawing says "It counts from today".

#### Every number, counted a second time
My counts come from my own SQL on the raw tables, with none of the app's functions. Staff was counted for all four companies together, for company 3 and for company 4; sheets for companies 3 and 4; incentives for company 3.

| Label | What it really counts | Shown | My count | Its list |
|---|---|---|---|---|
| Staff › Something missing | active, with no shift, no manager or no leave given | 15 (all companies) | 15 | 15 rows |
| No shift, No manager, No leave given | each of the three | 9, 9, 11 | 9, 9, 11 | 9, 9, 11 rows |
| Working here; Left | active; not active (findings 2, 12) | 26; 3 | 26; 3 | 26; 3 rows |
| At work in December | present of working days so far | 0 of 20; 1 of 21 once in today | 20; 21 | "See the days" opens the whole team's month, not the person's |
| Leave left | all kinds added | 2, 10, 12 days | same | its changes, below it |
| People on the sheet | on the staff any day of the month | 19, then 20 with the second record; 3 | same | same rows |
| Working days, present, not in, holidays, days off, days off worked | by person | 20 and 3 people | all the same, joined and left mid-month and leave over the month's edge included | each row |
| Time beyond the shift | a holiday and a Sunday worked | 12 h 30 min | 8 h 30 and 4 h | one row |
| Incentives on the sheet | released less taken back in the month | ₹300.10, then ₹1,200.43 once finding 4's person was linked | same | by person |
| Claims paid | paid runs on no sheet before | ₹2,000.55, 3 claims | ₹1,250.55 of November and ₹750.00 of September (finding 11) | the file's second page |
| To look at first | finding 1 | 8 | 10 | 2 not named |
| Incentives: Earned, Released, Waiting, Taken back | of what was earned in the month | ₹3,510.05, ₹0.00, ₹2,810.05, ₹700.00 | same | 2 rows, same sum |
| Changed since version 1 | people whose line differs | 1 | 1 | marked on the row |

The Excel file agrees with the page line by line. Edge days, through the pure functions with my own cases: months of 28, 29, 30 and 31 days; a night shift from 30-11 to 01-12 belongs to November; a month closes at 00:00 India time on the 2nd, 29-02-2028 included.

#### Found sound
- **Who sees pay:** 16 sign-ins on 14 addresses each, the page's data included, and the salary file by its own address. Only the Executive, HR and Accounts of the company open a sheet or its file; all others get "not found", and a visitor the sign-in page. Phone numbers were in nobody's page but HR's and the Executive's, and no check-in's position was in any page looked at. The activity log's rows for staff and sheets hold no pay figure and no phone number. `apps/web/tests/who-sees-pay.test.ts`: 12 passed on Postgres.
- **By direct command:** HR of company 4, Accounts, the General Manager and a team lead are refused each change to a record of company 3 that is not theirs to make, and its sheet.
- **A person in two companies:** HR of one finds nothing of the other: no page, no count, no date, and a refusal that reads like that of a record that does not exist.
- **Two HR Admins on one sheet, a double press, both confirming one month's incentives:** one sheet, one release; the other is told. A sheet made is never changed; a changed person is marked and version 2 asks for the reason.
- **No signal:** the form and the question keep what was typed and say so. Leaving a changed form asks first. Double press on Add the person: one record.
- Keyboard into and out of More and its question, with the focus back. axe clean and nothing wider than the screen on nine pages at 1280, 400 and 320 px, in dark at 1280 and 400, and at twice the size.
- `js-budget.json` only lowered, but for two new pages; every page is within it. No test skipped or weakened that I found; nothing outside the slice's files.

#### Scores by the ten points

| Screen | Score | What keeps it from 10 |
|---|---|---|
| Staff | 8.5 | no company filter (13); who joins later (12) |
| A person | 7 | Has left (2); "See the days" leads to the team |
| Add and change a person | 8 | a silent overwrite (3); no word of a second record (4) |
| Incentives and a statement | 8 | taken back contradicts itself (6); the phone's bar (9) |
| Salary sheets, the list | 8.5 | made with things open is not said (7) |
| A month's sheet | 7 | "Nothing waits" (1); no shift (5); the question (7) |

By point: 1 shared parts, 2 layout, 4 the way back and 7 budgets hold. 3 actions: finding 9. 5 words: findings 1, 2, 4, 5, 8. 6 access holds as far as tried. 8 journeys: see below. 9 beside the drawing: findings 7 and 13 are not named. 10: under 9 on every screen until the above is mended.

#### Not checked
- The full security suite was not run by me, and by the builder's own report it never passed as a whole; it must, in CI or here.
- No journey was run: `hr`, `incentives`, `salary-sheet` and `who-sees-pay`; their specs were read. The builder did not run dark and phone again on the last code, and the Linux pictures are not made.
- Lighthouse; a screen reader; larger text alone without zoom; the lists' speed at 2,000 people (the design's figures were read, not measured again); `/api/v1` beyond reading that it has no route for staff, pay or sheets; notices and search beyond reading; referral partners' statements with real rows; the rounding in the incentive rules themselves, which this slice does not touch.

### Check of the fixes (seat 16, lane 1086)

**Verdict: it may merge, once the whole suites and the journeys are green on GitHub for this code and the pictures are made.** Fifteen of the sixteen findings are mended, each seen again the way it was found. Finding 2 is mended as far as this branch promised: the page refuses a day still to come. The rest stays with `fix/fu-person-leaves`. Nothing critical, high or medium is new; four low points are below.

Tried on 25-12-2026 on the production build of `a4b74573f`'s code (head `78e074007`) and a fresh Postgres, with made-up people of every role signed in through the app. As last time, past check-ins, leave, accruals and claims were written into the test database directly.

**Not checked**
- The whole security suite and all journeys, which are GitHub's. I read the journeys' changes and ran none. No Linux picture was compared.
- Lighthouse, a screen reader, larger text without zoom, and speed at 2,000 people.
- Finding 6 for an incentive settled by a credit note, and referral partners with real rows.
- For finding 2, what leaving does afterwards, which is the other branch's.

#### The sixteen findings

| # | Mended | What I ran | What I saw |
|---|---|---|---|
| 1 | Yes | Company 4, one thing waiting at a time, 16 cases, on the month and the list; company 3 with all of them at once | "Nothing waits." with nothing waiting, and with things of December or a check-in before the person joined. One thing to look at for each of: a check-out on a counted day, a check-in on a Sunday, a holiday and a day of leave, a correction, leave asked for inside the month and over either edge, and a check-out at 01:30 on 01-12 that belongs to 30-11. A correction or leave dated before the person joined is said to wait too, which errs on the safe side |
| 2 | As far as promised here | More › Has left with 31-01-2027 and with the next day | "Enter this on or after the last day.", the record unchanged. The command itself still takes such a day (low point 4), and the question still does not say that it cannot be undone |
| 3 | Yes | Two HR Admins on one form, one after the other and at the same instant; the command with no `seen`, a part of it and an old one | The second is refused and reads what changed, was and now, by whom and when. Their own two entries stay, the untouched boxes take the new values, and the next press saves both people's changes. At the same instant one saved and the other was refused. HR of another company gets "not found" and is told nothing |
| 4 | Yes | A person on the staff without a linked sign-in; one with no record; two records of one name | *Link the sign-in* opens the right record with the sign-in chosen, and one record remains. *Add them* opens the form with name and sign-in filled in. Of two records with one name none is guessed. One sentence was left behind (low point 3) |
| 5 | Yes | The sheet, Staff and the person's page | "Days they do not come are not counted as absent until a shift is set." in all three |
| 6 | Yes | October and November in the list, October's statement | Taken back: Waiting "Nothing" and waits for "Nothing"; the statement agrees |
| 7 | Yes | The question for versions 1 and 2; the list after making | "30 people, ₹1,521.88 of incentives released and ₹2,000.55 of paid claims. 15 things are still open." The list keeps "15 things to look at first" beside *Made* |
| 8 | Yes | December | "Nothing waits." alone |
| 9 | Yes | The bar at 320, 360 and 400 px, measured | Both buttons 44 px high, no text over its border; Download file under More, and it downloads |
| 10 | Yes | An HR Admin's own check-in, and a correction she asked for | "Somebody else in HR decides it.", no button; the other HR Admin has the button. Leave is not covered (low point 1) |
| 11 | Yes | The sheet | "with September 2026" under the claim; "Incentives released" as the column |
| 12 | Yes | A person joining on 20-01-2027 | "Joins on 20-01-2027" |
| 13 | Yes | All companies and each of the four | Counts equal to my own query and to the rows |
| 14 | Yes | July and December | "Nothing is worked out for July 2026 … This is November 2026." |
| 15 | Yes | 64 changes to one person's leave | 64 as the count, "The newest 50 of 64." |
| 16 | Yes | The right on the month's definer taken away and given back in the test database | "It could not be checked whether anything has changed since."; the month's page offers Try again |

#### The sheet against my own count
My SQL reads the raw tables and none of the slice's functions. Company 3, November 2026, 30 people: working days, present, absent, paid leave, not decided, holidays, days off and days off worked are the same for all 30 in the Excel file. Among them: joined and left in the month, on two companies' staff, no shift, a refused check-in, a check-in on a holiday, a Sunday and a day of leave, a check-out after midnight on the month's last day, and a new shift with another day off. Leave cut short afterwards, through the real command, marked the person "Changed since version 1" and turned three days of leave into three absent, as my count did.

What waits, by my query: 8 people with a check-in or check-out, 2 with a correction, 1 with leave asked for, 4 without a shift, and 1 released incentive with no linked record. The page said 16 and named the same people. The money agrees to the paisa.

#### What the fixes brought
- **`app.salary_sheet_attendance()`:** `search_path` empty, execute for `app_user` and `app_reader` alone, its caller check as before. For leave asked for it gives the request's id and the person, every other column empty. HR, Accounts and the Executive of the company get it; HR of another company, the General Manager, a team lead and a tele-caller are refused. Beside `main`'s only earlier version the body has that one kind more and nothing less. No reason of leave is in Accounts' page or its data.
- **Who sees pay:** 18 sign-ins on 19 addresses, page data included. Pay is read only by the Executive, HR and Accounts of the company, and by the person their own; a phone number only by HR and the Executive; a leave's reason by those who decide it and the person.
- **The trail, the outbox, notices and the server's log:** searched for the phone numbers, sums and reasons used here: none, after refused saves too.
- **Two companies:** the line about another company's staff shows only to somebody who makes sheets for both; HR of one company does not see it.
- **The merge:** nothing of `feat/vs-people` or `main` is missing at this hour, and the merge is clean. The change to `record-place.test.ts` is right and weakens nothing.
- **Run through the lock:** `db` `salary-sheets` and `grants`, 441 passed; `domain`, seven files, 162 passed; `who-sees-pay.test.ts`, 14 passed; the unit tests of the HR pages, components and `src/screens`, 824 passed; `js-budget`, 155 pages within their limits.

#### New, all low

| # | Where | The case | Smallest mend |
|---|---|---|---|
| 1 | `packages/domain/src/queries/hr/salary-sheets.ts`, `leaveAsked` | HR asks for leave in the name of somebody without a sign-in. The sheet shows her **Answer**, and Leave to decide then says "You asked for them, so somebody else approves it." Corrections are told apart, leave is not. Tried | Look up who asked for the leave as is done for corrections; then "Somebody else in HR decides it." |
| 2 | `salarySheet.elsewhere`, `apps/web/src/actions/salary-sheets.ts` | Somebody who moved from one company to the other on 15/16-11 is named with "a day worked there counts as absent here". They were never on both staffs on one day, and no day counts so. Tried | Name only people whose days on the two staffs overlap |
| 3 | `errors.salary_sheet_payee_not_on_staff`, `en.json:998` | Pressing Make the sheet with such a payee still says "Someone **paid** an incentive this month is **not on the staff list**. Ask HR to add them", against the page's own new words. Tried | "An incentive was released to somebody whose sign-in no staff record is linked to. Settle it under To look at first." |
| 4 | `packages/domain/src/commands/hr/employees.ts`, `hr.employee.deactivate` | A last day still to come is refused by the page alone, by the clock of the reader's computer; the command took 31-01-2027. Tried | Leave it to `fix/fu-person-leaves`. If that branch does not follow soon, one sentence in the question: "This cannot be undone." |

**For `fix/fu-person-leaves`, if it merges second:** it has a migration 0477 of its own, so its three must be renumbered; it changes `people-screen.tsx` and `person-screen.tsx`, which this branch deletes; and once a person on notice stays active with a last day set, `recordOf()` in `salary-sheets.ts` does not find their record to link, since it takes only records with no last day.

#### The screens
Eleven screens at 1280, 400 and 320 px, light and dark, and at twice the size in light: axe clean, nothing wider than the screen, no text over its button, every button on a phone at least 44 px high. By keyboard: the order follows the page, the question opens on *Not now*, Escape gives the focus back, and the notice of a change takes the focus. With no signal the form keeps what was typed and says so.

| Screen | Last time | Now | What keeps it from 10 |
|---|---|---|---|
| Staff | 8.5 | 9 | on a phone the company stands off the edge behind the first filter |
| A person | 7 | 8.5 | "See the days" opens the team's month; leaving does not say that it is final |
| Add and change a person | 8 | 9.5 | the phone number stands without its spaces in the box |
| Incentives and a statement | 8 | 9 | on a phone the figures fill the first screen before the list |
| Salary sheets, the list | 8.5 | 9 | months from before the system was in use stand as "Not made yet" |
| A month's sheet | 7 | 9 | low points 1 and 2; many lines to scroll on a phone |

By the ten points: 1 shared parts, 2 layout, 3 actions, 4 the way back, 6 access and 7 the budget hold (Lighthouse not run). 5 words: low points 2 and 3. 8 journeys: GitHub's, with the pictures. 9 beside the drawing: the differences are named now. 10: 9 or more everywhere but a person's page, which waits for the other branch.
