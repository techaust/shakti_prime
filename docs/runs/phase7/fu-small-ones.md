# Small ones from the reviews of 24-12-2026

| | |
|---|---|
| Branch | `fix/fu-small-ones` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026; built by seat 3, Opus 5.6 at high, 24-12-2026 |
| State | built, reviewed, and the review's six points mended, the journeys and the full suite run |
| Next step | the lead's look, then the merge line |

## Brief
Each stands in a review and is too small for a slice of its own. A point that turns out larger is reported and left.

1. **The approver's own note on a leave request stands in the audit row,** which Accounts reads for the company, though Accounts reads no leave. The row says that a note was given; the note stands on the request. The rule of HR's reason in `fix/fu-leave-cancel` (take its way; that branch merges before this one).
2. **The four reads of Teams** stand in `packages/domain/tests/security/several-company-reads.ts` under a reason that is true of one of them (`listTeamOptions`). `teamsScreen`, `listTeamPeople` and `countOpenLeads` count leads, which a team decides: for an Executive role that was edited to read leads for a team only, the counts are too low and nothing says so. Read them so that they are right, or say in words that the number is not known (as `vs-settings` does: no number, never a smaller one), and list them under the reason that is then true.
3. **`team-lead-across.test.ts:516`** adds two counts that stop at 100: `Math.min(sum, INBOX_COUNT_LIMIT)`.
4. **The email after wrong passwords** explains the wait only under "If it was you": say under "If it was not you" too that signing in from the same place may have to wait up to an hour (`mail.signInAttempts`), with its test.
5. **`resolve-principal` and the picker of a company, nothing here;** `fix/fu-two-tabs` has them.
6. **A sheet's opened address:** someone signed out who opens a salary sheet's download address is `fix/fu-two-tabs`' too.
7. **Tests that hold a figure an id may hold,** by reading in `fix/fu-missing-papers`' report: `procurement.test.ts:407` and `:451`, `documents.test.ts:143`, `salary-sheets.test.ts:419`, `privacy-coverage.test.ts:376`, `attendance-review.test.ts:516`, `queries/warranty.test.ts:98`, `queries/no-order-amounts.test.ts:167`. `forbiddenFields()` on `main` no longer looks inside an id; what remains uses `withoutIds()` once `fix/fu-missing-papers` has merged. Each still fails when the figure itself is there.
8. **`actions.test.ts:929`** searches by six letters and expects nobody: search by the whole tag.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-small-ones <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-small-ones blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 24-12-2026, the lead: point 9

9. **`apps/tally-connector/test/service.test.ts`,** "keeps the version swapped in once the BOS answers it within the trial's time", ran out of its 5 seconds on GitHub's Windows machine (#485) and then could not remove its folder, which was still in use. The cases that start a service get a limit of their own (30 s), and the folder is removed with a few tries, as Windows lets go of a file late. Look through the file for others of the kind.

### 24-12-2026, the lead: point 9, wider

The next run on Windows ran out of 5 seconds in two other cases (`service.test.ts`, "many waits leave one listener…"; `snapshot-parts.test.ts`, "applies a part whose answer was lost once…"). So every test file of the connector that starts a service, a timer or a server sets its own limit (`vi.setConfig({ testTimeout: 30_000 })` at its head, as other files do); the config file is a checks file and stays.

### 24-12-2026, the lead: one more, and point 9 is taken

- **Point 9 is on its way:** the connector's tests of `71e66730d` stand on `fix/fu-missing-papers` too, byte for byte, since they stop that pull request. They passed on a Windows PC, 148 and 4 skipped. Leave them as they are.
- **Point 10:** moving a visit of somebody who is no Field Engineer, the visit form shows "Choose who goes", though the visit keeps its person and saves (`visit-form.tsx`, the list "Engineer or crew"). The visit's own person stands in the list.

### 24-12-2026, seat 3: done

**Every point is done.** The list of point 2, point 3 and the review's six points followed under "seat 3: last points" below, which also says what they changed of this report. Point 9 is on `main` with #485.

The code and the tests are at `a33cc766c`, with `main` at `b5176ecab` in it (two merges: `69f78ed67`, then `b5176ecab`, which brought `withoutIds()`). No migration, no package, no permission changes. The brief names no skill, and none was loaded.

**The points**

| Point | State |
|---|---|
| 1. The approver's note | Done. Approving or refusing leave writes "The approver gave a note" in the Activity log, and nothing when there was none. The words stand on the request alone, and are out of the row's input too |
| 2. Teams | Done. Whoever does not read every lead of the companies (`crm.lead.read` for a company or wider) is given no number, and the page, a team's people and Change roles say so in words |
| 3. Two counts that stop at 100 | Done with the last points |
| 4. The wrong-password email | Done. "If it was not you" now says that signing in from the same place may have to wait up to an hour, with the new password too |
| 5, 6 | Nothing here, as the brief says |
| 7. Figures an id may hold | Done. Six looks in five files leave the ids out; two of the eight hold no id and are as they were |
| 8. The search by six letters | Done. The whole tag |
| 9. The connector's tests on Windows | Done, and on `main` with #485 |
| 10. The visit's own person | Done. The form opens with them chosen, also when they are no Field Engineer |

**Point 1.** `commands/hr/leave.ts`. The command that wrote the note is the one `decide()` behind `hr.leave.approve` and `hr.leave.reject`; `hr.leave.cancel` goes through it with no note. Both keep only the request's id as their input (`auditInput`), so a refused or failed try holds no words either. Rows written before hold the note in `after_json.decisionNote` and `input_json.note`. They are readable in the Activity log by whoever holds `audit.read`: Executives, Accounts and General Managers. Nothing is deployed, so only local and test databases have such rows; none was changed. The label for them stays.

**Point 2.** `queries/admin/teams.ts` (`countsEveryLead()`), `dto/team.ts`, the Teams screen and its sheet, the form of roles. One choice beyond the brief: the notice after Move all leads (`crm/reassign-all.ts`) shows a count of leads that stay, and had the same fault. It now says that leads may stay unless the person both moves and reads every lead of the company. Looked at in the browser with the Executive role set to `crm.lead.read` for a team, in one company and in All companies, on a computer and a phone: no number anywhere, and the sentence in each place. As seeded, the numbers are as before.

**Point 4.** The wait the brief quotes stood on `feat/vs-labels-mail`; #483 brought it to `main`, and the sentence is written into that letter (`mail.signInAttempts.ifNotHow`).

**Point 7.** None of the eight used `forbiddenFields()`. `attendance-review.test.ts:516` looks through `{decision, reviewNote}` and `salary-sheets.test.ts:419` through counts, a month and a company number: I wrote out both, and neither holds an id. The look of `privacy-coverage` could also meet its digits in a time, a phone number or a test address, so it now finds the four digits standing by themselves, masked or not; the fixture stores those four and no longer number.

**Point 9.** `vi.setConfig({ testTimeout: 30_000 })` at the head of eight files. They run a Tally and a BOS server (`snapshot-parts`, `sync`, `setup`), a Tally server and real timers (`reader`), a release server and Node processes (`updater`), servers and Node processes (`outbox-kill`), the service itself (`service`), or real timers (`harness.test.ts`, new). Left out: `scheduler` (a test clock), `sign-release` and `release-workflow` (short programs), and the files that start none of these. Folders are removed in up to 20 tries, 250 ms apart, and then fail with their own error. `service.test.ts` also ends a service that a timed-out case left running.

**Point 10.** `visit-form.tsx`, a few lines. Looked at first as it was, as the Project Manager of company 1 and as the Executive in All companies. The name is the one the board already gives its reader; there is no new read of people. For somebody who has left the company the form shows their name, and saving answers as before "The engineer must work for this project's company. Choose someone from this company." The command is unchanged.

**Tests added, and seen to fail**

| Test | Without the change |
|---|---|
| `hr.test.ts`, 1 new | fails with `main`'s `leave.ts`, and again with only the input left in |
| `queries/teams.test.ts`, 1 new | fails with `main`'s `teams.ts` (0 in place of no number) |
| `handover.test.ts`, 1 new | fails with `main`'s `reassign-all.ts` |
| `teams.test.tsx`, 2 new | both fail with `main`'s screens and words |
| `audit.test.ts` (as it is) | fails without the new label |
| `mail-copy.test.ts`, 2 changed | both fail on `main`'s words |
| `actions.test.ts:929`, changed | with another serial ending in the same six letters the old search fails, the new one passes |
| Point 7, 6 looks | each fails with the figure put in, and passes with an id that ends in it. The old look fails on that id in five of the six; in `privacy-coverage` the new pattern alone already passes it, and the old look was seen to fail on the written-out copy |
| `harness.test.ts`, 3 new | two fail with no second try, two when the last error is swallowed |
| The 30 seconds | a case held 5.5 s passes in all eight files, and runs out of time without the line |
| `visit-form.test.tsx`, 3 new | one fails on `main`'s form, another when the person is added twice |

**Checks**

On `a33cc766c`, the final code:

| Check | Result |
|---|---|
| `pnpm typecheck --force` | 12 of 12 tasks, none from the cache |
| ESLint on `packages/domain`, `packages/contracts`, `apps/web/src`, `apps/web/tests`, `apps/tally-connector` | clean |
| `format:check`, `copy-lint` | clean |
| `check-doc-links.py` | one missing link, in `fu-label-files.md`, which is `main`'s and not this slice's |
| Unit tests | contracts 382; domain 4,440; web 3,334 and 1 skipped; connector 151 and 1 skipped |
| `pnpm build`, `js-budget` | pass; every page within its budget (138 pages) |
| On Postgres, the test files touched | domain, 8 files: 141 passed; web `actions.test.ts`: 48 passed |

`pnpm test:security` in full, on a new database: db 3,906 passed, domain 3,453 passed, web 872 passed and 3 skipped (they need real text recognition). **It ran at `ef70fd250`, before the last merge of `main`** and before the five files of point 7 changed; those files were run after it, on the merged tree.

Journeys on a new database, computer light, computer dark and phone, pictures not compared: teams, mail, admin, hr and handover 112 passed, 54 skipped (emails are light only); schedule, visits and project-visits 40 passed. They ran on the builds of `71e66730d` and `ef70fd250`, before the last merge.

Plans: no query changed; a count of leads is only left out when its reader may not see them all. Measured with `tests/spike/teams-explain.ts` as an Executive, who gets every count (40 teams, 600 people and 1,500 leads added and rolled back): 12 statements, `EXPLAIN (ANALYZE)` between 0.05 and 34.7 ms each. The planner knows nothing of rows never committed, so the plans are those of small tables.

**Runs that failed, and how each was settled**

| Run | Cause | Settled by |
|---|---|---|
| First journeys: 30 failed | the pictures, about 2,500 pixels apart outside the Linux image, and `project-handover`'s second try, on rows its first had used | the journeys without the pictures, after a new seed: 82 passed. The pictures themselves are not checked |
| Second journeys, without a new seed: 6 failed, 6 needed a second try | rows the first run had used | the same run |
| `admin.spec.ts:30`, three projects | the page shows 50 people by name, and the person it looks for was the 100th of 223 after my domain suites | a new database: 38th of 66, passed at the first try |
| `alert-counts` (db) | the journeys' seed makes the row in `agent_configs` | the full suite on a new database |
| `fail-closed` (db) | six agents my domain tests left | the same |
| `attendance-review`, 2 cases (domain) | the journeys' seed makes 06-10-2026 a holiday of company 2 | the same |
| `inbox-rights` (domain) | the case reads the first 100 of the inbox, and the used database held thousands of suggestions | the same |
| Web suite, ended by me at 09:07 | a push was due, and the branch may not move while a suite reads it | the full suite |

**Pictures to remake in the Linux image:** `mail-wrong-password-400.png` and `mail-wrong-password-640.png` (`desktop-light/mail.spec.ts`). I expect no other to change: the seeded Executive reads every lead, and no picture shows the form that moves a visit.

**Where branches meet this one**
- `fix/fu-two-tabs`: it moves `teams` in `en.json`; put `leadsNotSeen` and `peopleSheet.leftNotSeen` in the moved block. In `teams-screen.tsx` only the comment conflicts.
- `feat/vs-settings`: `leadsLeft` and the open leads may now be null. `teams-table.tsx:58` must show no badge for null, and its page, its people sheet and its roles form need this branch's sentences.
- `feat/vs-visits`: `visit-form.tsx` conflicts; take theirs. See "For the lead".

**For the lead**
- From seat 3: lane 911 gives this seat the review of vs-buying, which this seat began (lane 768: the data side, up to 0af7f245e). The readme says a seat never builds and reviews the same slice, so another seat should have it; seat 3 will not start it unless the lead answers that it should. Lane 906 is taken. (The seat's, not the slice's.)
- `feat/vs-visits`, `schedule/[entityId]/[slotId]/move/page.tsx:117` builds the list from Field Engineers only, so by reading it has point 10's fault. The line it needs, in `engineers`: `...(visit.engineerId === null || people.data.people.some((p) => p.id === visit.engineerId && p.roleKey === 'field_engineer') ? [] : [{ id: visit.engineerId, name: who }])`. `visit-form.test.tsx` then needs fitting to the new form.
- Point 1's class elsewhere, not built: the asker's own note in the row of `hr.leave.request`, the note on a correction of attendance (`hr.regularisation.*`), the note of a check-in review and the reason of `hr.leave.adjust`.

**Not run:** Windows by me (the lead ran the connector's tests on a Windows PC: 148 passed, 4 skipped); the pictures; the journeys and the full suite on the last merge.

**Assumptions:** no number and a sentence, rather than a wider read, is the right answer of point 2, since who reads a lead is the role's to say; "The approver gave a note" is a fact worth keeping and says nothing of the words; the visit's own person stands last under "Engineers", as the board lists them among its engineers.

**Changed on this lane's own database only, all of them gone with it:** the Executive role's scope for `crm.lead.read` (set to a team, then back), one team's name and one test person's team; for point 10, three journeys' visits written again under another person, and a role given and taken away.

### 24-12-2026, the lead: what waited can go in now

`fix/fu-customers-across` has been on `main` since #483 (only its last review note is not), so both files stand there: do the list of point 2 and the two counts of point 3 now, on `main` as it is. A review of the rest begins at the same time. Your notes on the shift's rows written before (the approver's words in old audit rows) need nothing: no such row exists outside test databases.

### 24-12-2026, the lead: the review, into the same last points

All six are small and mended with the last points, by the reviewer's fixes; 1 first: the approver's words leave the kept answers too, and one test searches every table for a marked note. For 2 the sentence never says "your team" to somebody of no team, nor that nobody had leads when that is not known. For 3 the letter tells both waits. Take in `main` with #486 as the review says and run the new case of `hr.test.ts` after it. Then `report: fu-small-ones last points`: it goes on the merge line, no second look needed but the lead's.

### 24-12-2026, seat 3: last points

The list of point 2, point 3, and the review's six points. `main` at `7ccf03c51` (#486) is in the branch. No migration, no package, no permission changes. The rows of the Activity log written before need nothing (the lead).

**The two that waited**

| Point | What was done | Without it |
|---|---|---|
| 2, the list | `countOpenLeads`, `listTeamPeople` and `teamsScreen` stand in `several-company-reads.ts` under a reason of their own, and its test holds them to it; `listTeamOptions` keeps the old one | with `main`'s list the new case fails; with one of the three left out, two cases fail |
| 3, two counts | `team-lead-across.test.ts` expects the sum, or `INBOX_COUNT_LIMIT` when the sum is more | "expected 100 to be 123" on a database with that many |

**The review's six**

| # | What was done | The test, and how it fails without the change |
|---|---|---|
| 1 | `hr.leave.approve` and `hr.leave.reject` answer without the approver's note (`LeaveDecidedDto`). HR's cancelling of approved leave (`hr.leave.withdraw`, from #486) kept the note in its answer too, so it leaves it out as well. No screen read it from an answer: the lists do | `hr.test.ts`: leave approved and refused with a marked note, each press sent twice with its key and answered the same, two refused tries, then HR's cancelling; then every table of the database is searched as text, and only the two rows of `leave_requests` hold the note. With the note back in the answers this case and one of `leave-withdrawal.test.ts` fail; the search of the tables fails by itself too |
| 2 | Nothing moved, for whoever does not see every lead: "You can see no leads to move from {name}. Leads you cannot see may still be with them." After a move: "Leads you cannot see may still be with {name}." The old second sentence said "your team" to somebody without one also when leads had moved: whoever reads only their own leads may move those | `move-leads-notice.test.tsx`, 2 new; one fails with the old notice. `handover.spec.ts` looks for the new words |
| 3 | "If it was not you" adds: "If very many were typed within an hour, you may have to wait as long wherever you sign in." Against the code: `SIGN_IN_ACCOUNT_CAP` is 50 wrong passwords in an hour from all places together, and the wait lasts until that hour ends | `mail-copy.test.ts`, 2 changed |
| 4 | The form offers the visit's own person or crew and the one a drop asked for, by the name the board gives. An archived crew has its name where the board shows crews; where the board shows people it reads "Someone", as the visit's panel there does. Saving to an archived crew is refused as before | `visit-form.test.tsx`, 2 new; both fail with the old form |
| 5 | The look for `9012` also goes through the papers, where the digits may stand nowhere, inside a longer number or word either. The papers' times are left out: they carry a fraction of a second, which may hold any digits | fails with `50100123459012` and with `a/c9012` in a paper |
| 6 | A customer and a person carry the whole tag. **The case's words were untrue, and it passed only because no customer had the tag: an Inventory Manager does find the customer,** as [SECURITY](../../07-security.md) says ("Of the seeded roles only the Inventory Manager reads every customer and no lead") and `searchReach()` with its test. So the case now expects the customer for the Inventory Manager of the company, no quote and no person; nothing at all for an Inventory Manager of another company and for an HR Admin; and the person for an Executive | fails when the search gives people to everybody, and when it gives the stock reader no customers |

**The merge with `main`.** `leave.ts` and `en.json` conflicted where the review says. Kept: this branch's `before`, `decisionNoteGiven` and `auditInput`, `main`'s `onlyApprover`, and every label. #486's rule on leave taken back is as on `main`, but for the note left out of its answer. The branch's new case of `hr.test.ts` passes after it.

**Checks**

On `94abb99c2`, the final code:

| Check | Result |
|---|---|
| `pnpm typecheck --force` | 12 of 12 tasks, none from the cache |
| ESLint on `packages/contracts`, `packages/domain`, `apps/web/src`, `apps/web/tests`, `apps/web/e2e` | clean |
| `format:check`, `copy-lint` | clean |
| `check-doc-links.py` | the one link of `main`, as before |
| Unit tests | contracts 382; domain 4,455; web 3,372 and 1 skipped |
| `pnpm build`, `js-budget` | pass; every page within its budget (138 pages) |
| On Postgres, the files the six points touch | `hr`, `leave-withdrawal`, `privacy-coverage`: 68 passed; web `actions.test.ts`: 48 passed |

On the merge with `main`, before the six points, on Postgres: the guard's test, `team-lead-across`, Teams, `hr`, `leave-withdrawal`, `handover` and `privacy-coverage` 171 passed; #486's own tests of leave, the team's day, attendance, salary sheets, the schedule and `reader-parity` 150 passed in domain, 6 in web (`leave-events`) and 23 in db (`hr`, `right-deciders`).

**Journeys** on a new database, on the build of `94abb99c2`, computer light, computer dark and phone, pictures not compared: schedule, teams, mail, hr and handover, 107 passed (20 of them the sign-ins before the journeys), 54 skipped (emails are light only), none failed and none needed a second try. `handover.spec.ts` finds both new sentences of the notice.

**The full suite in three parts, on one database.** `pnpm test:security` runs the suites of db, domain and web one after the other, each preparing the database itself, with one build of the design tokens before web. The parts were the same Turbo task, filtered to one package at a time in that order, so the order, the build and the environment are those of the whole; nothing else wrote to the database before or between them. On the code of `94abb99c2`:

| Part | Result |
|---|---|
| db | 3,963 passed (122 files) |
| domain | 3,633 passed, **1 failed** (213 files) |
| web | 908 passed, 3 skipped (78 files; the three need real text recognition) |

**The one failure is chance, in a test, a query and a fixture that are as on `main`:** `search-phone-plan.test.ts`, "finds the phones through the index on the reversed number" ("tele_caller_cc 4821: expected 0 to be greater than 0").

- The case types `4821` as a caller who has no lead, and counts the scans of the index on phones. The search looks for `4821` in customers' names before it looks in phones. For a caller with no lead Postgres stops at the first name found, since there is no lead to join it to.
- The privacy fixture had made a customer with random digits in the name, "Privacy subject pbdokigg 648219", which holds `4821`. No other customer, person or village did.
- The search's plan, read afterwards without writing: the phone index is "never executed" for such a caller, and is scanned for a General Manager. The search's answer is not touched by it.
- The test, `lead_search_scored`, `search-leads.ts` and `privacy-subjects.ts` have no difference from `main`. The case was not run on `main`'s own code. Run again on this database it would fail again, for the row stays.

**Pictures to remake in the Linux image:** `mail-wrong-password-400.png` and `mail-wrong-password-640.png` (`desktop-light/mail.spec.ts`), as before.

**For the lead**

1. **The review's point 6 is mended the other way round from its fix.** The review asked for a customer with the tag, "then expect no customer". With one there, the Inventory Manager finds the customer: the role holds `crm.account.read` for the company, and SECURITY names it among those who read customers. That is the product as designed, so the case now expects it, and the product is unchanged. What must stay hidden is looked for where it is hidden: from an Inventory Manager of another company, from an HR Admin, and, for the person of that name, from everybody but an Executive.
2. The note on a correction of attendance (`hr.regularisation.approve` and `.reject`) stands in its kept answer (`idempotency_keys`) as the leave's did, by reading. It belongs with the other notes named under "seat 3: done", and is not built.
3. `search-phone-plan.test.ts` fails whenever a random name holds its digits. It wants a caller who has a lead, or digits that no fixture writes into a name. Not mended here: it is outside this slice.
4. `main` has moved since (#487 and #488), and is not in the branch.

## Review

### 24-12-2026, seat 12 (lane 936): the review

**Verdict: no critical or high finding, so nothing blocks the merge; one medium finding (the approver's words in the kept answers) is small and best fixed in this slice.**

The review holds for 22980ee83. At its end `fix/fu-small-ones` stood at `5b569b59a`, with only two empty start commits since: the list of point 2 and point 3 were not there yet and are not reviewed.

**Findings**

| # | Severity | Where | What, and how it shows | Smallest fix |
|---|---|---|---|---|
| 1 | medium, confirmed by running | `packages/domain/src/commands/hr/leave.ts`, the answers of `approveLeave` and `rejectLeave` (`toLeaveRequestDto(row)`) | **The approver's words stand a second time, in `idempotency_keys.response_json`.** Five decisions made with a key left five rows with the words, kept 7 days. Row security lets the approver alone read them, so nobody is shown them; it is a copy of what may be about somebody's health, outside the request. The brief says to take the way of HR's reason, and that way, on `main` now, leaves the reason out of the kept answer for this very cause (`hr.leave.withdraw`, `LeaveWithdrawnDto`). The report names the copy as "no audit row" and leaves it. As on `main` before; the slice does not finish the point | answer the two commands without `decisionNote`, as `LeaveWithdrawnDto` does (`LeaveRequestDto.omit(…)`, `strip()`); no screen reads it from the answer, all three read it from the list. Put `idempotency_keys` into the look of `hr.test.ts`, whose decisions then need a key, and drop its two expectations of the note in the answer |
| 2 | low, the answer by running, the words by reading | `apps/web/messages/en.json`, `users.moveLeadsDialog.done` and `doneTeamOnly` (`user-dialogs.tsx`, `useMoveLeadsNotice`) | An Executive who reads leads for a team, their own or not at all moves the leads of somebody with 3 open ones. The answer is moved 0, remaining 0, `teamOnly`, so the notice is "… had no leads to move. Leads outside your team stay with …". The first sentence is untrue, and "your team" is wrong for somebody without one. `main` had the first sentence alone; the slice's second one helps, but does not mend it | with `teamOnly` and nothing moved, one sentence of its own: none of the leads you can see are theirs, and others may still be with them |
| 3 | low, by reading | `en.json:1621`, `mail.signInAttempts.ifNotHow` | The wait is told for the same place only. After 50 wrong passwords in an hour from anywhere, `SIGN_IN_ACCOUNT_CAP` makes every sign-in to the account wait, wherever it is made, until that hour ends; that is the case of somebody else guessing. What the letter says is true (a new password lifts no wait), but not the whole. The brief asked for the same place only | add that after many wrong passwords the wait can be the same everywhere |
| 4 | low, by reading | `apps/web/src/components/schedule/visit-form.tsx:160` | A visit dropped, with a clash, on the row of another person who is no Field Engineer still opens with "Choose who goes", though it saves to that person. As on `main`; the report says so. A crew archived since is the same, and there the save is refused, which I ran | take the person from `plan.who` too, not only from `target.slot` |
| 5 | low, by reading | `packages/domain/tests/commands/privacy-coverage.test.ts:378` | The one look that became looser by more than ids: the new pattern no longer finds `9012` at the end of a longer number, after a full stop or beside a letter a to f (`50100123459012`, `Rs.9012`, `a/c9012`). Nothing slips through today: the fixture stores the four digits alone, and the lines above it hold the list of papers exactly | none needed; if touched, look for `"9012"` in the papers |
| 6 | low, by reading, as on `main` | `apps/web/tests/actions.test.ts:939` | The whole tag is right and ends the chance hit. But no customer, quote or person in the test carries the tag, so "expects nobody" would pass with the rights broken too | give one customer the tag, then expect no customer |

**The merge with `main`** (7ccf03c51, which has `fix/fu-leave-cancel` since #486) conflicts in `leave.ts` and `en.json`, twice in the first. The seat's own lines under "Where branches meet this one" are right: this branch's `before` and `decisionNoteGiven`, `main`'s `onlyApprover`, `auditInput` kept. Taking `main`'s side of the first conflict would put the words back in the trail; the new case in `hr.test.ts` fails then, so run it after the merge.

**What holds**

- **Point 1, the trail.** Leave decided with a marked note by a Sales Team Lead, a General Manager and HR: approved, refused, the same press twice, the same key with another note, decided twice, denied by role, on one's own leave, too long, with an extra field, with a character Postgres refuses, and by two approvers at once. All 236 tables searched as text afterwards: the words stand in `leave_requests` and in `idempotency_keys` (finding 1), nowhere else: no audit row, event, notice or time away. No log line and no error handed to the caller holds them. The row says `decisionNoteGiven`, and nothing when there was none. Cancelling takes no note. There is no bulk way.
- **Point 1, who reads the request.** Run for all eleven roles, in the company and in another: HR, the General Manager and the Executive of the company, the asker, and by the policy the asker's own manager. Accounts reads the trail and no request. The person's own copy under a rights request holds the note, as before.
- **Point 2, the server's answer.** Through the server actions, the role edited in the database and the grants resolved from it. An Executive who reads leads for all or for a company gets every number, as made; for a team, their own or not at all, no number in the row, the sheet and the person's count. The same for a person of one company, of four, and of four viewing one. An Executive in one company who is General Manager in another is refused in All companies, and as an Executive in the one. The other ten roles are refused all three, and cannot be given the right (`EXECUTIVE_ONLY_PERMISSIONS`). Archiving a team counts through `app.team_work_left()`, whatever the reader sees, so the page's promise of a number there is true (by reading).
- **Point 10.** The board names the visit's own person when they are a Project Manager, an engineer suspended, gone, moved to another company or given another role. Saved unchanged and at a new time: yes for whoever still has a role in the company (a suspended person too, as before); for one gone or moved, refused with the sentence as before, while another person saves. A crew saves; nobody chosen is refused. The board, and so the name, goes to the Executive, the General Manager and the Project Manager alone.
- **Point 7.** Each of the six looks fails with the figure put into what it looks through, and passes with an id that ends in it.
- **New and changed tests on the old code** (`main`'s product files at b5176ecab): the 3 new cases of the domain fail, and in `web` the 2 changed of the letter, 1 of the visit form and 2 of Teams. On the slice: domain 67 passed (3 files), web 725 passed (the letter, schedule, teams, users and `screens`).
- **Nothing else in the slice:** no migration, permission or package. The change of `reassign-all.ts` is the one beyond the brief, and is named in the report.

**Not checked:** the screens in a browser, light, dark and phone, and any picture (read, and drawn by the unit tests only); the full security suite, typecheck, lint, build and journeys; the search of point 8 by running; the letter as a mail program shows it; error reports to Sentry by running; seat 3's last points.

### 24-12-2026, the lead: the last points taken, and the merge

Taken as built, point 6 the other way round included: an Inventory Manager reads every customer of the company, and the case now says so. The chance failure is mended in its own case: a caller with no lead types seven digits, which no made-up name holds; the General Manager still types four. The note kept in the answer to a correction of attendance goes with the other notes named under "seat 3: done". `main` at `63a819c69` is in.
