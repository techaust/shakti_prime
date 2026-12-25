# Tests that fail by chance (fu-chance-tests)

| | |
|---|---|
| Branch | `fix/fu-chance-tests` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | C ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): tests alone |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026; built by seat 5 and finished by seat 6, both Opus 5.6 at high |
| State | the mends are done; the last two rounds run on a database made new |
| Next step | those rounds, the whole checks, the six journeys on a fresh seed, then `done` |

## Brief
A run of GitHub takes some 25 minutes, and one test that fails by chance costs the whole line that time. In two days it happened about ten times. **Find what is left, and mend each at its cause.** A mend never asks less of the code: no retry added, no limit raised without a measured reason, no test skipped, no expectation loosened.

**Known:**
1. A figure or word looked for in a text that also holds random ids: `margins.test.ts:355`, `documents.test.ts:143`, `handover-cmc.test.ts:698`. `packages/db/src/testing/sweep.ts` (`forbiddenFields()`) and `withoutIds()` (`feat/vs-returns`) are the pattern: ids are taken out first, whole; the figure is still found beside one. **Search every suite for this kind,** in db, domain and web.
2. `apps/web/tests/actions.test.ts`, "search the palette for a stock reader": six random letters, and no customer expected. The search also finds names by resemblance, and failed three times of eight on a used database (report of `feat/vs-leads`).
3. A name made of random letters or digits that must be the only one, the first of a list or on its first page, in any suite.
4. Clocks: a test that fails near midnight in India or in UTC, on a Sunday, on the 1st, 29th to 31st, in the last days of a month or a year. Run the suites that count days under a moved clock where the test's own helper allows it, and read the rest. **The next week holds a year's end.**
5. Two things at once without waiting for each other; a limit of five seconds on what a busy machine does in seven.
6. In the journeys: a press before the page is ready, a list read before the save has reached it, a picture of something that still moves. The patterns mended lately stand in `finance.spec.ts`, `channels.spec.ts`, `uat.spec.ts` and `document-collection.spec.ts`.

**How to find them:** the suites of each package three times over, on a database that is not emptied between, and once with the files in another order (`--sequence.shuffle.files`), each in the lock; the journeys once with the machine under load. Every failure is one row in the report: what failed, how often, why, the mend.

**Beside you:** `fix/fu-missing-papers`, `fix/fu-aged-suites` (both in pull request 485) and `fix/fu-leave-cancel` mended some already: take in `origin/fix/fu-team-day`, which holds all three. Ends with `report: fu-chance-tests done`.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-chance-tests <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-chance-tests blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### Done, 24-12-2026, seat 5 (cloud)

Opus 5.6 at high. Tests, their helpers and `docs/09-testing.md` only; no product code, no migration, no vitest or Playwright config. Skills named by the brief: none. `origin/fix/fu-team-day` was taken in first, then `origin/main` with #485, #486 and #487, each by a merge commit.

Finished on 25-12-2026 by seat 6 (cloud), Opus 5.6 at high: `origin/main` taken in with #491 to #494, each by a merge commit; rows 22 to 40 and the second half of row 3; the proof of the ties; the rounds and the last checks. Nothing of `main` was taken in after #492, as the lead said.

**For the lead: the times to keep free until this branch is on `main`,** since these rows are tests that can fail then:
| When | What | Row |
|---|---|---|
| Every day, 17:30 to 19:00 UTC (23:00 to 00:30 in India) | Runs whose domain suite, `field-day.test.ts` (web) or `project-visits` journey stands across 18:00 to 18:30 UTC | 17, 18, 21, 26 |
| Every day, 02:45 UTC | Runs whose db suite stands across that minute, about 1 in 50 of them | 25 |
| 31-12, 18:30 UTC, and the last midnight of each month | The same as the first line, with more tests: about 1 in 55 of the runs across it | 18 |
| 1 January, and the first run of each month on a used database | Three suites, every time. CI's databases are new, so CI is safe | 20, 24 |

27-12, a Sunday, brings nothing of its own.

**How it was looked for**
- By reading and by script, in every suite of db, domain and web (413 files) and the 107 journey files: figures and words looked for in text; numbers and names cut from an id (75 places) or drawn at random; `limit 1` with no order (84); days, months and moments computed from the clock (147) and dates of the next months written out; waits, polls and time limits (51 and 21); first presses after `goto` (142 with no `hydrated()`).
- By measuring: while each suite ran once, every "this text does not hold" check redrew the ids, numbers and times in its own text 20,000 times and noted how often the check would then have failed. That gave the odds below, and named three checks the reading had missed.
- By clock: see "Point 4".
- `main` was taken in again on 24-12 (#488 to #490). It had mended three of the same tests: rows 3 (`actions.test.ts`) and 2 (`privacy-coverage`) now stand in `main`'s form, which is as sound, and row 19 joins both mends: `main`'s counts the answers still being read, and this branch's names the request that got none.

**What failed or could fail**
| # | Test | What happened by chance, and how often | Mend |
|---|---|---|---|
| 1 | Checks "this figure or word is nowhere in it", in `margins`, `documents`, `procurement`, `hr`, `warranty`, `sizing-agent`, `mobile-auth` and others, 24 places in 18 files (the brief's `handover-cmc` was mended already) | An id held the figure. Four digits: 3 to 4 in 10,000 for each id in the text, so 1.2 in 1,000 for `discom-packs` (db) and 1.7 in 1,000 for `sizing-agent`; `mobile-auth` looks for six-digit codes in some 2,000 audit rows, about 2.5 % a run by a rough count | `withoutIds()`, the one helper, everywhere; a copy in `ask-cost.test.ts` is gone |
| 2 | The same kind, but in a time: `discom-packs` (db), `privacy-coverage`, `attendance-expenses` | Four digits in the microseconds of a time, or a latitude in its seconds: 0.5 to 3 in 10,000. `privacy-coverage` also met its fixture's phone and consumer numbers: 1.2 in 1,000 in all | The time's part of a second, and only numbers of the exact drawn form, are left out of the text; everything else is still read |
| 3 | `actions.test.ts`, "search the palette for a stock reader" | Six random letters are spelt like another random name 3 times in 10,000 (3 million draws), so with some 1,000 names on a used database about 1 run in 4, as reported | All twelve letters are searched: no likeness in 3 million draws. **Not enough in `main`'s form:** its name began with `IHPAL` every time, and the person of each earlier run stays, so two runs' names were alike once in 2,000 pairs (1,963 of 3,998,000). Now sixteen letters, all drawn: 0 of 3,998,000 |
| 4 | Numbers with the last four characters of an id (`SS/SO/2098-99/xxxx`; 36 lines in 16 files) | 65,536 values: n numbers of one form clash with a chance of n²/131,000, so 30 in one run, once in 146 runs. I did not count how many each suite makes | The last eight |
| 5 | `field-notices`, `job-costs`: dispatch numbers drawn from the same 90,000 | Two of one company meet, more often with each run | 90 million each, in ranges of their own |
| 6 | `expense-approval` (domain and db): the month a claim is paid in, drawn blind | A month is paid once; an earlier run's or this file's own is met | The months already paid are read first |
| 7 | `expenses.spec.ts`: the claim's amount drawn from 800 | Two projects of one run alike: 3 in 800, 1 run in 267 | An amount of its own for each project and second |
| 8 | `ledger-concurrency`: four races started 100 to 200 ms apart | On a busy machine the second writer comes first | The second starts when the first holds its locks, and the first commits when the database shows the second waiting (`holding()`, `waitUntilBlockedBy()`, taken out of `reservations-concurrency` into `@shakti/db/testing`) |
| 9 | `outbox-event-route`: 50 ms given to the first delivery | The second claims the event, and the test hangs to its limit | The second is sent once the first's worker runs |
| 10 | `imports`, "fails the job on the queue's last retry": a row held 11 s against a 10 s lock wait | A start one second late lets the commit through | The 11 s count from the moment the commit waits |
| 11 | `lead-guard`: two waits judged by the clock (under 2.9 s, 2.5 to 9 s) | A pause of two or three seconds fails them | The claim is held until the answer is there, or until the second wait is seen: a wrong wait now never ends |
| 12 | `transcript-failures`: a one-second hold must still stand at the next call | A pause over a second fails it | A 90-second hold whose end is checked to lie 90 s ahead by the database's clock, then moved to now |
| 13 | `serial-pattern`: under 50 ms by the wall clock | Another program's turn of 50 ms is counted | The processor's own time, same 50 ms |
| 14 | `lead-anonymise`, `fail-closed` (db), in the second round | They met another suite's rows: a quote on this file's price list; agents made by `createTestPrincipal()` | The list stays, as the file's actor does; the seeded agents are counted, still exactly six |
| 15 | Journeys: `goto` answered before React had the page | A page's own shortcuts were lost: `/` pressed straight after `goto('/calling')` did nothing in 6 of 6, on a slowed browser and on a plain one; two journeys already repeated the key for it. Clicks and typed text I could **not** make fail (0 of 34 with scripts 1.5 s late or a browser 12 times slower), so for those the mend is a precaution | `e2e/support/ready.ts`: `goto` and `reload` answer once every box and button is taken over, in every page a journey opens; no journey had to be edited |
| 16 | `shadow-pack`: a month free of agent runs, taken by `freePeriod()` | The journeys' seed dates every run of its picture company to tomorrow and leaves the proposals where they were: the month looks free and holds an earlier run's proposals. Every round after a seed, on a used database; never in CI | A free period is free of proposals too |
| 17 | A day in India worked out when the file is read or its fixture is made, and rows read back by "today" later: `phase3-isolation` (domain, 14 s; web, 2.5 s), `job-costs`, `inventory-home`, `inventory`, `shadow-report`, `price-lists` | The file stands across 18:30 UTC: 25 seconds in all: 3 runs in 10,000 at a random hour. Of the runs whose domain suite (22 minutes) stands across that midnight, any night of the year, about 1 in 60 | Both come from one clock: `databaseNow()` (new in `@shakti/db/testing`), or the time on the row itself |
| 18 | The same with a month: `home`, `home-reports`, the lists of `job-costs`, `inventory`, `inventory-home` | The file stands across the month's last midnight, the next one on 31-12 at 18:30 UTC. `home` and `home-reports` add 2 seconds to row 17's, so about 1 in 55 of the runs whose domain suite stands across it | The same |
| 20 | `home-reports`, an agent's decisions counted before and after | On the first of a month the agent has no run yet and is not listed, so "before" reads 0 and "after" holds last month's decisions too: every first run of a month on a used database (210 for 5 in the forced run). Never in CI, whose database is new | Its run is made before the first reading |
| 21 | `project-visits.spec.ts:69`, "takes a PM Surya Ghar project's visit from the queue to done" | It books a visit for this minute, 30 minutes long, then one for tomorrow, and expects one of the project on tomorrow's board. From 18:00 to 18:30 UTC (the last half hour of a day in India) the first ends tomorrow and stands there too: every run whose journey falls in that half hour, 1 in 48 at a random hour; its second try fails as well, since the project is booked by then. The board is right to show a visit on both of its days | The second visit is booked for the day after tomorrow |
| 19 | `orders-without-prices.spec.ts:189`: 60 seconds over, no step named | Once in the 1,307 journeys run under load on the desktops. The journey stands between the page and the server. When a request got no answer, its handler returned without ending it, and `page.unrouteAll({ behavior: 'wait' })` waits for such a one without a limit. **Why no answer came is not known:** the trace was lost and the log names no error | The request is always ended, and the journey fails there and then with its address. This mends the wait, not the lost answer: should it come again, the failure now names it |
| 22 | `record-place.test.ts`, "customer: each role finds what row security shows it, in its company alone" | The fixture makes its customers in one transaction, so they share one `created_at`, and one of them belongs to companies 1 and 2. "The newest of company 2" was that one in 2 of 6 runs with ties drawn by lot; GitHub failed on it three times in a night | The file of `feat/vs-settings-people`: a customer of the company alone, and a new test for the shared one |
| 23 | `hr.spec.ts:331`, "HR cuts approved leave short": "This did not open. Check your connection" not found (once in dark, on `feat/vs-people-hr`) | The code that shows a message is fetched once the page is at rest (`packages/ui/src/toast.tsx:79`). The journey took the signal away before that, and then nothing could show it | It waits for the page's requests to be over, as the three other journeys without a signal do; the same two lines as on `feat/vs-people-hr` |
| 24 | `activities.test.ts`, `audit-logs.test.ts` (db), "has this month and the next three" and "making partitions is idempotent" | The partitions of the coming months are made by the migrations and then by pg_cron. A database made in an earlier month and switched off meanwhile lacks the newest one: **the first run on it in each month fails both, the next one on 1 January.** Never in CI, whose database is new | `partitionsOfEarlierMonths()` makes them first, as pg_cron does, only on a database made in an earlier month; on a new one the migrations must have made them, as before |
| 25 | `retention.test.ts`, "a failed run stays recorded" | It counts one run of the nightly purge in ten seconds, while pg_cron starts the same purge in the same database at 02:45 UTC (08:15 in India): of the runs whose db suite stands across that minute, about 1 in 50 | `clearOf('02:45')`: it starts after the job, when that comes within 15 seconds |
| 26 | New with #491: `field-day.test.ts` (three tests with a check-in of yesterday), `attendance-expenses.test.ts` (domain), "takes no spend of a day still to come" | Their days are worked out before the server reads "today": a midnight in India between the two fails them, a second or two of each day | `clearOf(INDIA_MIDNIGHT)`: they start after it, when it comes within 8 seconds |
| 27 | `visits.spec.ts`, both chats (the lead's note of 25-12) | The page's frame answers before the chat is in it, and `count()` never waits: it read 0 | The chat is waited for first, the same lines as `126e2db7e` on `feat/vs-leads`. No other `expect.poll` opens a page and counts at once; the some 60 other reads that do not wait (`count()`, `isVisible()`, `all()`, `allTextContents()`) were read one by one, and none can fail by coming early |
| 28 | `leave-withdrawal.test.ts` (domain), "linked late, corrected to another person, and taken away" (round B) | The visit board shows 200 Field Engineers by name. The suites' people stay in their companies, and company 3 had 250 by the fifth domain run on one database: the test's two were no longer on the board. Every run from then on; never in CI | Its two people have names that come first |
| 29 | `inbox-rights.test.ts` (domain), "gives nothing of a chat of another company, to a person who reads both" (round B) | Its draft is dated to November, and the inbox shows the newest 100: with company 1's 170 open items of earlier runs it was not on the page. Every run from then on; never in CI | The test reads the inbox to its last page |
| 30 | `schedule.test.ts` (domain), up to seven tests of the board and the free times (round C) | The cause of row 28 itself. `createTestUser()` leaves its people in their companies: some 900 roles a round, 5,091 of the 5,318 on this database. By the sixth domain run company 2 had more than 200 Field Engineers, and the board and the slot finder read 200 | `closeDb()`, which every suite file calls at its end, takes the file's people out of their companies; they themselves stay, since the audit trail names them. Lists of people no longer grow from run to run |
| 31 | `dealer-orders-without-prices.test.ts` (domain), "holds, picks, readies and sends it" (round C) | It reads the first 100 orders that wait for stock, the oldest first; earlier runs' filled them | It reads the report to its last page |
| 32 | `field-day.test.ts` (web), "are the same on both pools" (round C); `field-jobs.test.ts`, the same check | They read the first 1,000 changes of a phone's pull, and the company's items, which come first, were more. `field-jobs` did not fail: it then compared nothing with nothing | `wholePull()`: every page, from each pool |
| 33 | `webhooks.test.ts` (web), "the sweep publishes a row left waiting" (round C); the same read in db | The sweep takes the 200 oldest rows that wait, and the suites leave some 60 a round. In db the limit is 500, so it would have come later | Their rows are older than all that wait |
| 34 | New with #494: `shared-erasure.test.ts` (domain), four digits of a paper that must not be in a person's copy (four places), and the day an erasure is due | The copy holds ids, and the phone and GSTIN drawn for the person: about 1 in 1,000 for each place, by their digits. The day is worked out after the erasure: a midnight in India between the two fails it | Rows 1 and 2's: the ids, the phone and the GSTIN are left out, and one of the four still finds its digits where they belong. Row 26's: `clearOf(INDIA_MIDNIGHT)` |
| 35 | `leave-withdrawal.test.ts` (domain), two tests of the second approver (round D) | The leave screen shows the 50 requests that have waited longest, and no file answers those it leaves: 139 by the sixth domain run | The file answers those of others before it begins |
| 36 | `webhooks.test.ts` (domain), "removes what is past its retention" (round D) | Row 33's, by the command | Row 33's |
| 37 | `jobs-check.test.ts` (web), "raises the jobs' alerts first" (round D) | `phones-sync.test.ts` leaves a phone that fails to sync, which raises an alert of its own. Another web file signs out the phones of everybody with a role, and hid it, until row 30's mend took the roles away: this one was mine | `closeDb()` signs the phones of the file's people out too, as the app does when a person's roles go |
| 38 | `handover-cmc.test.ts`, `record-search-candidates.test.ts` two tests (db), `files.test.ts` (domain) (round "shuffled 1") | A batch of 200 service terms by their ids; 200 answers to a text that every file's numbers end with, 239 by then; the hundred or so uploads that have waited longest | The batch that holds the file's own; each company's own numbers, for every company; an upload that has waited longest of all |
| 39 | `team-membership.test.ts` (db), "add up to what each person did" (round "shuffled 1"): 20 seconds over | It adds up every team of a company for six stretches of time in one test: 2.1 s in round B, 8.9, 11.7, then over 20 | Six tests, one for each stretch; the same sums, still over everything the database holds |
| 40 | New with #492: `expenses.spec.ts`, now three claims: amounts drawn from 800, 8,000 and 80,000 | Row 7's, and a claim of one test may have the sum of another's | `ownRupees()` for all three, the third with paise of its own |

**The mends, proven both ways** (each forced case ran against the old and the new version of the test):
| Row | The chance, forced | Old | New | A planted fault still fails the new one |
|---|---|---|---|---|
| 1, 2 | An id, or a time, made to hold the figure: 19 figures | 19 of 19 fail | 19 of 19 pass | Yes: the figure beside an id, before it and directly after it is found, 19 of 19 |
| 3 | A customer with a name like the first six letters | Fails | Passes | Yes: a customer planted with the whole name is found |
| 8 | The second writer first (two pauses changed) | 4 of 5 fail | Pass | The same checks stand |
| 9, 10 | The first delivery, and the start of the commit, held up | Fail (9 hangs 20 s) | Pass | The same checks stand |
| 11 | The two waits held up by three seconds | 2 of 2 fail | Pass | A wrong wait never ends and meets the test's own limit |
| 12 | A pause past the hold's second | Fails | Passes | The hold is checked to stand before it ends |
| 13 | A pause of 60 ms; a slow pattern | Wall clock 60 ms, over the limit | 0.3 ms | Yes: a slow pattern takes 1,257 ms |
| 14 | A second round on a used database | 2 fail | 3,963 pass | Still exactly six agents |
| 15 | `/` straight after `goto`, plain and with a browser 12 times slower | 6 of 6 fail | 9 of 9 pass, scripts 1.5 s late among them | Yes: a button React never takes over fails `goto` after 30 s, by name |
| 16 | `shadow-pack`, then the journeys' seed, then `shadow-pack` | 8 of 16 fail | 16 pass | The figures are still compared exactly |
| 17, 18, 20 | Node's clock on 1 January, 00:10 in India; a day on; and a day later between the file's reading and its tests | 17, 11 and 10 fail | 2, 1 and 1 fail, below | The same checks stand |
| 19 | One request of the journey broken, the first to the fifth in turn | A link the page fetched ahead (second, third): 60 seconds and no step named, as in the run under load. A part the page needed (first, fourth): another step fails | Fails each time with the address, "GET …/customers gave no answer"; unbroken, 10 of 10 pass under load | Yes, that is the case itself |
| 21 | The real half hour, no clock moved: 23:48 and 23:49 in India on 24-12 | Fails, 2 for 1 | Passes | The board is still counted, and must be empty after the cancel |
| 3, again | 4 million pairs of names, by Postgres's own likeness and the search's own limit (0.4) | 1,963 alike | 0 alike | The check is unchanged: the person of that name is still found by an Executive |
| 22 | Ties drawn by lot, both files, 6 runs | 2 of 6 fail | 6 of 6 pass | The roles' checks are unchanged, and the shared customer has a test of its own |
| 24 | March's partitions taken away, on a database dated to November | 4 of 38 fail | 38 pass | Yes: on a database made this month the new files fail as the old do, 4 of 38 |
| 25 | The nightly job's minute moved into the test's ten seconds | Fails, 2 runs for 1 | Passes, waiting for the job | Its one run is still counted exactly |
| 26 | The wait itself, by its own unit test (`clear-of.test.ts`): the database's clock cannot be moved here | | 9 of 9 | The days are still tomorrow, today and yesterday |
| 28, 29 | The database of round B, as it was | 2 of 2 fail, again | 62 of 62 pass in the two files | The same checks stand |
| 30 | The database of round C, then the same with those people taken out as `closeDb()` now does | 7 of 61 fail | 61 of 61 pass | The same checks stand |
| 31 to 33 | The database of round C, as it was | 3 fail | All pass | The same checks stand, and `field-jobs` compares the whole pull again |
| 34 | Its own control: the digits of the person's own paper are found by the same look | | 107 of 107 pass | Yes |
| 35 to 39 | The database of rounds D and "shuffled 1", as it was | 9 fail | All pass, each file run alone | The same checks stand; row 38's lookups are asked four texts each, not one |

What still fails under a moved clock is the forcing, not the test: the stock card's 7 days (point 4), and `job-costs`, where node stamps three rows and the database the others. With both clocks true each row falls on one of the two days the test allows.

Rows 4 to 7 rest on their odds: eight characters of an id are 4.3 billion values.

**Rows whose order is not told, 25-12-2026** (the search the lead asked for after row 22). A script found 112 places in the suites, the journeys and their seeds that put rows in order by a time alone, and rows made in one transaction have the same time. For the suites they were not judged by eye but forced: for one whole run of each suite every query of the tests and of the product had its ties drawn by lot, and the rows of a query with no order came back to front (3,976 answers in domain).
| Suite | Result |
|---|---|
| db | 3970 passed |
| domain | 3682 passed, those of #491 among them |
| web | 1004 passed, 3 skipped as always |

The seeds of the journeys have nine; each finds one record, made by a command of its own, by its name. So row 22 was the only one of its kind. The two runs of `main`'s file beside it show that the forcing finds it.

**The rounds** on one fresh database, never emptied between, a turn of the lock for each suite; the tests are those of 41a7d4a18, later commits change this file alone:
| Round | Suite | Commit | UTC | Result |
|---|---|---|---|---|
| 1 | db | 41a7d4a18 | 19:31:38 to 19:40:18 | 3970 passed |
| 1 | domain | 0df7e451c | 19:50:16 to 20:13:58 | 3663 passed |

**After `main` was taken in again (#491), 25-12-2026, seat 6**, on another database, new and empty at the start and never emptied since:
| Round | Suite | Commit | UTC | Result |
|---|---|---|---|---|
| A | db | d94ec7322 | 00:49:54 to 00:58:47 | 3970 passed |
| B | db | 12e7c6b01 | 03:11:51 to 03:20:09 | 3970 passed |
| B | domain | b928b0fab | 03:22:32 to 03:45:20 | 3774 passed, **2 failed** (exit 1) |
| B | web | eedf7fef9 | 03:46:38 to 03:57:04 | 1028 passed, 3 skipped |
| C | domain | 333a16ac2 | 04:07:05 to 04:29:40 | 3772 passed, **4 failed** (exit 1) |
| C | db | d7c16a2d9 | 04:30:03 to 04:38:43 | 3970 passed |
| C | web | dab333717 | 04:39:26 to 04:50:19 | 1026 passed, 3 skipped, **2 failed** (exit 1) |
| D | db | b16a10cc7 | 05:01:12 to 05:10:02 | 3986 passed |
| D | domain | 009bd44a7 | 05:14:05 to 05:38:02 | 3881 passed, **3 failed** (exit 1) |
| D | web | d9b139648 | 05:44:40 to 05:53:49 | 1027 passed, 3 skipped, **1 failed** (exit 1) |
| shuffled 1 | db | 9578522e9 | 05:55:47 to 06:05:07 | 3982 passed, **4 failed** (exit 1) |
| shuffled 1 | domain | 0b6acb7a5 | 06:17:56 to 06:44:19 | 3882 passed, **2 failed** (exit 1) |

Round A is a db suite alone, before the forced runs. That one database took seven runs of db, six of domain and five of web, more than the brief's three. From round B on each round found tests that had never met so many rows: rows 28 to 39. Nearly all are one kind: a row looked for on the first page of a list, or in the first batch of a job, that the rows of earlier runs have filled. CI never meets it, since its database is new; a developer does.

**How long a database lasts.** With these mends one test still failed there: `reader-parity.test.ts`, "for executive in 1, 2, 3, 4", over its 20 seconds (6.9 s in round B, 12.2 in D). Some 24 seconds are two reads of the list of possible duplicates over about 191,000 open pairs. The suites' customers carry the same names from run to run ("Readiness test customer"), so their pairs grow by the square: 7,500 were made in the hour of the first domain run, 67,000 in that of the last. I did not mend it, nor raise the limit: a test database is best made new after five rounds.

**The last two rounds, with #492 and every mend (rows 1 to 40)**, on a database made new for them: E as the suites stand, then "shuffled 2" on the same database with the files in another order. The second is at once the brief's second round and its shuffled one, and there is no third: the lead's word of 25-12, since each round takes 45 minutes and the branch must reach `main` before 31-12. The third had its purpose: the rows above come from a database used far longer than three rounds. A file that failed here was mended and run again alone on the used database, with no new round for it; GitHub runs the whole suites on the final commit.
| Round | Suite | Commit | UTC | Result |
|---|---|---|---|---|

<!-- end of the rounds -->

**Point 4: the clocks.** Runs with node's clock moved; the database's cannot be moved here (its login is not a superuser), so each was compared with a control at an ordinary hour.
| Run | Node's clock | Result |
|---|---|---|
| Unit tests of every package | 27-12 and 31-12 just after India's midnight, 31-01 just before it | All passed |
| 58 suite files that count days | 31-12, 08:00 UTC (the control) | 91 failed: hours and minutes measured between the two clocks, 7 days apart (a voice session's end, a chat's 24 hours, a file's 7 minutes, a stamp that must lie near `now()`), and the day tests of row 17 |
| The same | 27-12, a Sunday, 06:00 in India | 8 more: `shadow-pack` alone, row 16 |
| The same | 1 January, 00:10 in India | 20 more, below |

The field app's 702 tests (new with #491 in part) passed too, with node's clock on 26-12 at 00:01 in India, on 31-01 at 13:30, and in one run that began on 31-12 at 23:59:40 and ended in the new year.

For row 21's half hour every suite and journey was searched for a "now" with a length or an hour added or taken away (about 150 places). No other is read back by its day: the voice and alert suites hold such times to the day's start, and the visit suites book fixed hours of a later day.

The 20 on 1 January, each with its reason:
| Tests | Reason | With both clocks true on that day |
|---|---|---|
| `shadow-pack`, 8 | Row 16 | Passes; the date plays no part |
| `ask` and `ask-route`, 1 each | A key is kept 7 days from the database's `now()`; node stood 7 days and 4 hours ahead | Passes |
| `promotion-path`, 3 (a person's undo) | An undo counts for 7 days (`demotion.windowDays`) | Passes |
| `inventory`, the stock card | A movement may be reversed for 7 days (`stock.reversalDays`) | Passes |
| `home-reports` 1 | Row 20, and row 18 | **Fails on a used database**, passes on a fresh one; mended |
| `home` 1, `job-costs` 1, `inventory-home` 2, `inventory` 1 | "This month" was January for node, and the rows were stamped in December | Passes, but for the seconds of row 18; mended |

**Open: the cause is not known**
- **`hr.spec.ts`, an approved leave that still stood in "Leave to decide" after 15 seconds** (twice, on `feat/vs-settings-people` and `feat/vs-people-hr`; the journey came to `main` with #492). **It is not mended.** What the code shows: after the approval the list is read once, and nothing reads it again when that answer is lost. The journey asks the same as before within the same 15 seconds. New is that its error says how often the list was read after the press, with which answer, and whether these days were in it (`queueReads()`). So the next failure tells a lost read from an old list, and either is a fault a person would meet as well.
- **`orders-without-prices.spec.ts`** (row 19): why a request once got no answer. The next failure names the request.

**For the lead**
- **The list of possible duplicates has no bound on its work:** an Executive of four companies waited 12 seconds for it at some 190,000 open pairs. The company will not have that many, but nothing stops it. No product code was changed here.
- **Clashes, by a merge tried against each branch's head on 25-12.** `record-place.test.ts` with `feat/vs-people-hr`, which has its own mend (78e074007): the form of `feat/vs-settings-people` stands, and it is here byte for byte. `docs/09-testing.md` with `feat/vs-leads`: both stand. `feat/vs-people-hr` also changed `approveInQueue()` of `hr.spec.ts`; git merges it without a word, but look that the two lines with `gone` are there. A branch that still holds the older `expenses.spec.ts` takes the one here (rows 7 and 40).
- **`discom-packs.test.ts`** (your note below) was mended by rows 1 and 2 before the note came: `withoutIds()` lives in `@shakti/db/testing`, which every package reaches, with its own test, and every suite was searched for the kind.

**Tests added:** `clear-of.test.ts` 9 (the wait itself), `record-place.test.ts` 1 (a customer of two companies); one test of `team-membership.test.ts` became seven, with the same sums. No test was taken out, skipped or given a longer limit.

**Assumptions**
- `clearOf()` makes a test wait, at most 15 seconds, only when its moment is that near. It asks nothing less of the code, and a run at any other time does not wait.
- `partitionsOfEarlierMonths()` does nothing on a database made this month, so CI still proves that the migrations make the partitions.

### 25-12-2026, the lead: two more that fell by chance tonight

- **`packages/db/tests/security/discom-packs.test.ts:471`** ("carries no identity digit and no price, rate or cost"): the last four digits `7391` stood inside a random id (`…6c85d73911ef`), GitHub run 51696724145. The rule stays as strict: search the answer without its ids (`withoutIds()` of `feat/vs-returns`, `packages/domain/tests/fixtures/without-ids.ts`, does this for the domain; take it over with its test, into a place both packages reach). Then look for every other test that searches an answer for a short run of digits, and mend each the same way.
- **`apps/web/e2e/visits.spec.ts`**, both chats: messages counted before the chat had come. Mended on `feat/vs-leads` (`126e2db7e`). Any other `expect.poll` that calls `goto()` and then `count()` at once has the same fault.

## Review
