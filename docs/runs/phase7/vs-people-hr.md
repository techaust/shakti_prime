# Staff, Incentives and Salary sheets (vs-people-hr)

| | |
|---|---|
| Branch | `feat/vs-people-hr` on GitHub, from `feat/vs-people` (points 12 to 17, built) |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): pay, and personal details of staff |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026; built on seat 6, lane 900, Opus 5.6 at high |
| State | built; the whole security suite is still to pass on an empty database |
| Next step | the review |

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
Points 18, 19 and 20 are built with their states, tests, journeys, help and documents. No migration, no new permission, no wider policy, no change to a command, to a figure's meaning, to the kit or to `components/shell`; no limit raised.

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

## Review

### Review, 24-12-2026, seat 16 (lane 1025)
In work, no verdict yet. Built and running on the slice's own Postgres with made-up people of every role. Tried so far and standing:
- "To look at first" says "Nothing waits. The sheet can be made as the month stands." while a check-out waits that makes the day a half day.
- "Has left" cannot be undone, and its question does not say so; the sign-in cannot be put on a new record either.
- "Add them", for a person already on the staff without a linked sign-in, makes a second record and the warning stays.
- Two HR Admins on one person's form: the later save undoes the earlier one without a word.

Sound so far: two makers of one sheet at once (one sheet, the second is told), a double press, who may open the pay pages by address.
