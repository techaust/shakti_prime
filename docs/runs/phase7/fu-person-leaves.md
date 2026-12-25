# When a person leaves (fu-person-leaves)

| | |
|---|---|
| Branch | `fix/fu-person-leaves` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): who can sign in |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026, from part 2 of the review of `feat/vs-settings-people`; the early check built with Opus 5.6 at high, seat 20 (lane 920); the check's findings mended with Opus 5.6 at high, seat 14 (lane 1079) |
| State | ready: built, checked, and the check's findings mended |
| Next step | the lead makes the Linux pictures and integrates |
| The setting | `close`, the owner's decision of 25-12-2026 ([fu-sign-in-closes](fu-sign-in-closes.md)): the sign-in closes by itself the day after the last day, an Executive's by another Executive. Where a report below says that `tell` stands, it says how it was on its day |

## Brief
Found by reading and by running, on `main`:

1. **Marking a person as left does not close their sign-in.** *Mark as left* (HR) ends the staff record; the sign-in, the open pages and the field app go on until an Executive also presses *Suspend*, and nothing says so. Build now, whatever the owner decides about closing it by itself:
   - HR's question says in plain words that the person can still sign in, when they can, and who closes it.
   - **Every Executive of the company is told at once** (a notice) and sees it among what waits (Home, Team members) until it is done: "<name> left on <day> and can still sign in", with *Suspend* one press away. It goes when the sign-in is closed, by whatever way.
   - A last day in the future: told on the day, not before; a person taken back into the staff list is no longer named.
   - **Leave room for the owner's answer:** one named default in `workshop-defaults.ts` decides between telling the Executives and closing the sign-in by itself on the day after the last day. Build both, with their tests; the default is *close*, the owner's decision of 25-12-2026. Closing by itself never closes the last Executive.
2. **The last Executive** is counted over the whole group, whatever companies they hold. With two Executives of all companies and one of a single company, the two suspending each other at the same moment both succeed, and nobody is left who may manage people of the other companies. One who holds every company must remain, and whoever acts must still be active once the lock is theirs. Two real connections in the test, for suspend, for a role taken away and for both mixed.
3. **An invited person suspended before their first sign-in and reactivated becomes active with no password,** and counts as an Executive who remains. Reactivate gives back the status of before; only somebody who can sign in counts.
4. **`offboarded` is set by no command,** so *Left* and its sentence are never reached. With point 1 the status and the words mean what they say, or go.
5. What of a person who left still stands in their name (open leads, visits to come, approvals, a team they lead): the page that lets them go lists it and leads to *Move all leads* and the rest. The reads exist; no new rule of who gets what.

**Beside you:** `fix/fu-two-tabs` changes the form for a person's roles (two Executives on one person); `feat/vs-people-hr` draws the staff list and a person's page anew and will take this in; `fix/fu-leave-cancel` (in pull request 486) asks about approved leave in the same question: take in `origin/fix/fu-team-day` first.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-person-leaves <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-person-leaves blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 24-12-2026, the lead: two proofs for points 2 and 3

Both seen again by the reviews of `feat/vs-settings` (D4, D6, M1): an Executive whose only company is archived counts as one who remains, though they can open nothing: they do not count. And somebody let back who never signed in reads "with their own password", stands under Working and cannot be invited again: with the status of before, *Send the invitation again* is their way in, and the sentence says so.

### 24-12-2026, seat 20 (lane 920): the early check

The commands, the notice, the count of Executives and the reads, with their tests; no screen. **Taken in:** `origin/fix/fu-team-day` at `cd7d3ea12` (with `fix/fu-leave-cancel` at `0d57d3d7c`), clean, and the lead's answer above. Skill loaded: `add-command`.

**Built, by point**
1. **Leaving.** `hr.employee.deactivate` emits `hr.employee.left` in the same transaction.
   - *Told:* each active Executive of the company but the person themselves, once a last day (`left_can_sign_in`), while the person's sign-in is open (`active` or `invited`) and they still hold a role there. At `close`, only whom the night left open, from the day after the last day, by the five-minute scan; at `tell`, at once when the last day has come in India, else on the day by the scan, between 09:00 and 21:00; a run that did not come is made up, one that came twice tells nobody again. The row holds no name: the name, the day and whether they can still sign in are read as the reader may see them.
   - *What waits:* `listLeftSignIns()`, from the staff lists and the sign-ins as they stand, never from a mark. *HR's question:* `readEmployeeSignIn()`, a yes or no.
   - *Closing by itself:* `WORKSHOP_DEFAULTS.hr.signInAfterLeaving` is `close`. The night's HR run (00:30 in India) closes it from the day after the last day through `hr.sign_in.close_left`, whose definer finds the people itself; sessions, phones and cached access end as with *Suspend*, with one audit row a person. A failure of it never stops the incentive close.
2. **The last Executive.** The count is now of live companies held by the widest active Executive, and no change may make it fewer. Every such command takes the one lock first, then reads again that whoever acts is active and manages people in every company of the request (`own_access_changed`); *Reset authenticator app*, which took the lock already, gains the same check. Companies in the archive never count. Writing a company's archived mark takes the same lock, and archiving is refused where the last active Executive would be left with no company in use (`app.entities_archive_guard()`); taking one back is never refused.
3. **Reactivate** gives Active to whoever has a password and Invited to whoever never set one, read from the password and not from a kept status, so a link used while suspended counts. It also takes off a team archived meanwhile. The question on the page was untrue for such a person and now says to send the invitation again.
4. **`offboarded` is set, not taken out:** by *Suspend* and by the closing, for a person on no company's staff list any more. The team archive, the team counts and Team members already read it, and the status needs no change in the database; taking it out would have meant a narrower check constraint, a redefined trigger and tests removed. Its sentence sent the reader to invite them again, which is refused; it now says to reactivate first.
5. **What stands in their name.** Reads there are: `countOpenLeads()` (open leads by company, for whoever manages people; *Move all leads* is `crm.lead.reassign_all`) and `listTeamPeople()` (a team's people and lead). The visit board and the Agent Inbox read by company or for the caller, never for one person. **The one read the page needs:** for one person, by company of the request and each part only by the viewer's own right to it: open leads, visits still to come, requests waiting for their decision, and teams they lead that have no other lead.

**Seen failing on the old code** (`main`'s three admin files put back): 14 of the domain tests, all five races of two Executives among them, and the invitation test through the real sign-in. **Seen failing with one rule of the new code broken at a time:** the last Executive kept, the day after, another company, the lock, the phones, not the person themselves, a role taken away, a person taken back, the hours, the day, the event, the setting (12 of 12; the lock only after its test was made stronger).

**Tests replaced, not weakened:** the two on `app.active_executive_count()` (gone) became tests of the companies held. Tests in which an Executive changes a person now use one with a sign-in (`createTestExecutive()`), since the commands read it.

**Plans** (`tests/spike/left-sign-ins-explain.ts`, 5,000 people added, 4,000 of them left): one company's people 4.0 ms, the Executive's list over four companies 22.5 ms.

**Assumptions**
- Told while the person holds a role in the company they left; taking the role away ends it as well as closing the sign-in.
- At `close`, the Executives are told only of whom the night could not close, the day after the last day.
- A notice removed by the retention sweep while the sign-in is still open is told again.

**Questions for the lead**
1. *Several companies.* The closing leaves whoever holds a role in a company whose staff list does not say they left. The team is shared, so most people have one staff record and several roles, and few would be closed by themselves. Is leaving the only staff list they were on enough? Until answered they stay open and the Executives are told.
2. At `close`, a person an Executive lets back in while the staff list still says they left is closed again the next night. No command takes a person back on the staff list. Is one wanted?
3. *A company in use that no active Executive holds* (taken back from the archive after its last one went): nobody can give a role in it from the screens, since a request covers only the companies of the person who makes it. Until answered the way out is `invite-executive --force`, run by the developer with the owner's database login. It makes a new person, with an address not used yet, Executive of the four seeded companies; it cannot add the company to somebody who is there. Is that enough? To offer it on a screen costs a migration with a definer that gives the Executive role in a company only where no active Executive holds it, a people-only command with its audit row and tests, a read that says which companies have nobody, and a line with a question on Team members or Companies. It would let an Executive reach a company they were never given, which is the owner's to allow. No command archives a company or takes one back either, so today only a direct database write leads here.

**What the screens need**
- HR's question: `readEmployeeSignIn()`, and who closes it.
- Home and Team members: `listLeftSignIns()`, with *Suspend* one press away; *Change roles* in its place where `onStaffElsewhere`; the every-company hint where `canChangeAccess` is false.
- Team members offers *Reactivate* on Left (`userActions()` hides it), and *Send the invitation again* after a person goes back to Invited.
- The notice's line with the name, the day and whether it is still open (`NoticeDto.left`); its link leads to the person on Team members.
- The page of point 5 and its read.

**Entries added to the inventory lists, and why each is true**
- `shared-writes` (database), `close_left_sign_ins`, *platform*: it writes `users`, `sessions` and `mobile_devices`, which serve every company, and is asked for one. True because it closes only where every live company of the person has their ended staff record; tested with one that has them, one that says nothing and one whose last day is still to come.
- `shared-write-commands`, `hr.sign_in.close_left`, *platform*, and the service commands' list, for `system:workers` alone: no role of a person or an agent holds `hr.signins.close`, which the database refuses to give them.
- `grants`, `app_reader` may call `employee_can_sign_in` and `left_sign_ins`: both only read, and are read on that pool.
- `right-deciders`, `user_has_password` refuses a stranger: a person of no company is every company's to change, and the probe asks for one.
- The Phase 4 sweep, `close_left_sign_ins` for `system:workers`, with somebody who left added to the sweep's records; the Phase 5 inventory, `employee_can_sign_in` for `hr.employee.write` and the event `hr.employee.left`.
- `several-company-reads`, `companyStanding` in the new worker, *system*: whether a company is in use, as the incentive close asks.
- People-only inputs, *Suspend* and *Reactivate*: they are people only now, so no agent, worker or voice session may run them.
- `field-alert-counts` makes an Executive of company 2 first: it archives companies 1 and 3 in a transaction it rolls back, which the new guard refuses for the last Executive's only one.

**The archive's guard, one rule broken at a time:** without the lock 2 tests fail, never refusing 1, refusing where there was nobody 4, counting archived companies 4.

**Checks**

| Check | Commit | Result |
|---|---|---|
| Security suite, db, whole, on the new empty database | `1dbc25d75` | 123 files, 3,978 passed |
| Security suite, domain, whole, straight after it | `1dbc25d75` | 3,661 passed, 2 failed: the clean-up of this slice's own new test, which left out the record of who was in which team. Put right in `e1517b0f9`, that test file alone |
| Security suite, web, whole, straight after it | `1dbc25d75` | 79 files, 912 passed, 3 skipped |
| Security suite, domain, whole, a second time on the same database | `e1517b0f9` | 3,660 passed, the two above among them; 3 failed, below |
| `pnpm typecheck`, `pnpm format:check` | `e1517b0f9` | pass |
| `pnpm lint`, whole; `pnpm copy-lint`; `pnpm build`; `js-budget` | `d9aad12ac` | pass; the two test files changed since were linted alone |
| `pnpm test` | `d9aad12ac` | pass: contracts 382, db 250, domain 4,458, web 3,363 and 1 skipped, ui 253, tokens 209, connector 151 and 1 skipped, voice 51, voice agent 72, copy-lint 20 |
| `db:docs`, `machines:docs` | `d9aad12ac` | up to date |
| `check-doc-links.py` | this commit | one bad link, in `fu-label-files.md`, which `main` has too |

*The three failures of the second run* (`leave-withdrawal`, `inbox-rights`, `team-lead-across`) passed in the first with the same product code. Each compares a list that is cut off with one that is not, and the rows of two runs passed the cut: 160 open inbox items in company 1 against a page and a count of 100, and 218 Field Engineers in company 3 against a board of 200 people. No single domain run is therefore wholly green: every test passed in one of the two.

**What no journey has proved.** No screen is built and no journey was run. Unproved in a browser: HR's question, the list on Home and Team members, the notice's line and where it leads, the changed sentences of *Reactivate* and of a person who has left, *Reactivate* on Left, and the way back through *Send the invitation again*, which is proved through the commands and the real sign-in only. The nightly closing has run only in tests, since the setting is `tell`; the notice's push was not sent to a real phone.

### 24-12-2026, the lead: the early check is approved; the screens are open

Five races and twelve rules, each broken once: this is what the way in deserves. **Answers:**

1. **Several companies:** whoever is on no live staff list any more has left, whatever roles they still hold elsewhere: the closing takes them. Somebody whose record still runs on one list stays, and the Executives are told which roles remain where. Somebody never on a staff list (an adviser, an owner) is never closed by it.
2. **Yes, a way back:** HR may put a person back on the staff list who was marked as left by mistake or who returns (`hr.employee.reinstate`: the same record, a day from when, its reason in the trail; leave and incentives of the days between are untouched, and what the leaving cancelled is named and not brought back by itself). Without it a slip of the hand locks somebody out every night. By the recipe of `add-command`.
3. **A company nobody holds:** the developer's way is enough; write it into INCIDENTS with the exact step, and let the archive's question of taking a company back say who must hold it first.

**The owner's answer** of 25-12-2026: the sign-in closes by itself, `close` stands. The screens now, on `main` as it is (the frame and, within hours, `feat/vs-kit-rows`). `feat/vs-people-hr` draws the staff list and the person's page anew: put the question, the band of who can still sign in and the list of what stands in their name into parts of their own, so that it only has to place them. Then `report: fu-person-leaves done`.

### 24-12-2026, the lead: the first review, into the build to done

Forty rounds of Executives closing each other, and one always remained: the core holds. **All sixteen join the build,** DR1 first, by the reviewer's fixes; the rulings:

1. **DR1 with answer 1:** a person is found by the staff lists as a whole and by an open sign-in, never by a role in the company they left. No live staff record, at least one that ended, and a sign-in that opens: they are listed and told of, whatever roles remain where.
2. **DR2 and DR3:** the night never closes a sign-in that holds the Executive role in a live company, whoever is the widest. The Executives are told, and one of them does it by hand.
3. **DR4:** HR's question says that no sign-in is linked and offers to link one; a sign-in taken off a record is told as a leaving is, if the record ends within 30 days.
4. **DR6** with `hr.employee.reinstate`, both under one lock. **DR9:** the Executives and HR read each morning who was closed that night, with *Put back*.
5. **DR14:** the group's row keeps "left" as a yes; the day stands on HR's row.
6. **DR5, DR7, DR8, DR10 to DR13, DR15, DR16** as the reviewer says.

The setting stays `tell`. The second review looks at the screens too.

### 24-12-2026, the lead: one more point, from HR's review

**A last day still to come takes a person off the staff at once** (review of `feat/vs-people-hr`, finding 2, tried): with 31-01-2027 typed on 24-12-2026 the person stands under *Left* the same minute, their check-in and their corrections are refused, and the salary sheet counts them until 31-01, so every day they work is a day absent. And nothing says that it is final. It belongs here: until the last day has passed in India the person works as before, on the list ("Leaves on 31-01-2027"), at the check-in, in leave, visits and leads; the change takes effect the day after, by the date and not by a job that must run. Until then it can be taken back or given another day, by one press. The question says all of this, and what cannot be undone afterwards.

### 24-12-2026, seat 7 (lane 1024): built, needs a fresh database

At `721e22779`, `main` of 24-12-2026 (`23547e136`) taken in. Everything is built and checked but the full security suite, the journeys on a freshly seeded database and the Linux pictures, which wait for the lead's empty database.

**What the lead must decide**

1. **The sign-in that closes by itself:** the owner decided on 25-12-2026, and `close` stands. The code behind it holds DR2, DR3 and DR6 to DR9.
2. **Whoever left does not put themselves back.** With an open sign-in HR's own person could have put their record back, taken back or put off their own last day, or linked their sign-in to another record. All four are refused (`employee_own_return`, "Ask another person in HR"). In a group with one person in HR, an Executive does it. Not in the rulings; say if it goes too far.
3. **The days between leaving and coming back** count as days on the staff list, so attendance and the salary sheet show them without a check-in; HR's question says to check them. A second period of employment would need a table of its own: not built.
4. **An archive screen for companies** does not exist, so nothing asks who must hold a company taken back; INCIDENTS §41 says it for whoever builds one.
5. **Leave asked for days after a last day still to come** is not refused; HR withdraws it. It can wait.

**What was built**

- **Data** (`0479`, `0480`, the last numbers after `main`): `app.left_staff()` finds people by the staff lists as a whole (DR1, DR12), with the sign-in taken off a record within 30 days (DR4); `app.on_staff(last day)` is the one rule of who works in a company, asked by nine functions and four insert policies that asked `active` before, so a last day still to come changes nothing until it is over, by the date and with no job; `app.close_left_sign_ins()` leaves every Executive open (DR2, DR3) and reads each staff record again under the lock (DR6); `app.settle_left_statuses()` (DR5), `app.night_closed_sign_ins()` (DR9), `app.employee_leaving()` (DR4, DR13), `app.person_has_left()`, a yes and never the day (DR14).
- **Commands:** `hr.employee.reinstate` and `hr.employee.leaving.cancel` (new); `hr.employee.deactivate` gives a last day not over another one; `hr.employee.update` keeps whose sign-in was taken off; *Reactivate* ends what is still open first (DR10); roles change while a sign-in is closed for either reason (DR11); `admin.user.two_factor.reset` is people only (DR15); the night's run catches by company and throws at the end (DR7).
- **Screens**, in parts of their own in `apps/web/src/components/leaving/`, so that the new pages only place them: HR's question before *Mark as left* and *Change last day*; the band "The last day of … is …" with *Take it back*; *Put back on the list*; what stands in the person's name, on their page and in Team members, each line leading to where it is handed over; "Left, and can still sign in" and "Sign-ins closed last night" on Home and Team members, with *Suspend*, *Change roles*, *Put back* and *Reactivate*; *Send the invitation again*; the notice's own line, with the name and the day read when it is opened.
- **Documents:** DATABASE §4.1 and `employees`, API, SECURITY §2 and §3.3, phase 5 design §6.4, INCIDENTS §41, `docs/data`.

**Checks run** (this slot's database, 54332, used by many runs)

| Check | Result |
|---|---|
| `pnpm typecheck` | 12 successful, 12 total |
| `pnpm lint`, whole repository | exit 0 |
| `pnpm format:check` | All matched files use Prettier code style |
| `pnpm test` | 12 successful, 12 total; domain 4,553, web 3,683 passed and 1 skipped |
| `pnpm copy-lint`; `pnpm db:generate`; `db:docs`, `machines:docs` | clean; no changes; no difference |
| `pnpm build`; `js-budget` | built; every page within its budget (139 pages), no budget raised (`/home` 183.2 of 185, `/admin/users` 213.4 of 215 before the last merge) |
| `@shakti/db`, all 123 files, before the last merge | 3,987 passed, 2 failed: a list of functions in a wrong order, since mended and passing alone (422); `fail-closed.test.ts` counts the agents' principals, which the domain suite had added to this used database |
| `@shakti/domain`, 76 files on staff, leave, attendance, claims, teams, admin, notices and all queries, and the 17 files that hold `tests/security`, before the last merge | 1,206 passed; the one failure of the 17 (a field list) mended and passing |
| `web`, the 8 files on the night run, actions, sign-in, phones, notices and the incentive close | 232 passed |
| `person-leaves.spec.ts` on the used database, with axe | desktop-light, desktop-dark and phone passed (26 with the setup) |

**Each rule broken once** (`person-leaves.test.ts` unless named): the rules of DR1, DR2 and DR3, DR4 (two), DR5, DR6, DR7 (`left-sign-ins.test.ts`), DR8 (two), DR9 to DR14, DR15 (`agent-refusals.test.ts`), the last day still to come in the database and in the commands, and one's own last day: 19 mutations, each caught by the test that names it. DR16 is words, read by `notices.test.ts`.

**EXPLAIN (ANALYZE)**: `app.left_staff()` with 5,300 staff records, 53 ms; `listLeftSignIns()` for the four companies as an Executive, 91 ms (`tests/spike/left-sign-ins-explain.ts`); the staff list with 23,000 records, one company 0.3 ms by `employees_entity_name_idx`, all four 65 ms by a sort (as before this slice: no index orders the names of several companies).

**Not run:** the full security suite after the last merge; every journey but the new one, and that one not on a freshly seeded database; the Linux pictures (`mark-as-left`, `home-left-sign-in`, `put-back` are new, and none of another journey is expected to change). The nightly closing has run in tests only. A fresh database also proves `0480` as it stands: on this one its last part was applied by hand and its record brought up to date.

**Settled without a ruling:** the notice's subject is the person. On the last day itself the person still works and is named to the Executives already, as the brief says "on the day". Executives of the company of leaving are told at once; those of other companies by the five-minute scan, 09:00 to 21:00. The night never closes a sign-in that was only taken off a record; the Executives judge those, told "may have left". Only the last sign-in taken off a record is remembered. Suspended before leaving reads Left after the night's run, at either setting.

**Clashes to expect:** `feat/vs-people-hr` (`person-screen.tsx`, `people-screen.tsx`, their page and tests, `actions/hr.ts`, `client-namespaces.ts`, `queries/hr/attendance.ts`, phase 5 design, INCIDENTS, the migration number `0479`): keep its layout and place `LeftQuestion`, `ReinstateQuestion`, `LeavesOn` and `StandingSection`; what asks `active` there asks `isOnStaff()` or `onStaffSql()`. `feat/vs-settings` (`components/users/*`, `/admin/users`, `user-roles`, numbers `0479` and `0480`): keep its page and place `LeftSignIns`, `ClosedLastNight` and *Send the invitation again*. `feat/vs-home` (`home/page.tsx`): one placed part, `LeavingPart`. A migration of theirs that redefines a function or policy listed in section 12 of `0480` must ask `app.on_staff()`.

Skills loaded: `add-command`, `vercel-react-best-practices`, `vercel-composition-patterns`, `web-design-guidelines` (its list of rules is on a site this session does not open, so it was not read).

### 25-12-2026, the lead: GitHub in place of the fresh database

Not to be waited for: every suite and every journey runs on GitHub for this commit, each on an empty database of its own; the lead writes here what it finds beside pictures. `main` has moved to #491: take it in when the rest is done, finish what needs no database, and report `fu-person-leaves done` with the list of pictures.

### 24-12-2026, seat 7 (lane 1024): the full suite is green

At `d2df0cc0e`, on an empty database, in one run (`pnpm exec turbo run test:security --concurrency=1 --continue=always`): 4 successful, 4 total. `@shakti/db` 123 files, 3,989 passed; `@shakti/domain` 217 files, 3,743 passed; `web` 85 files, 1,010 passed and 3 skipped. The migrator applied `0480` itself, so what was done by hand before proves nothing any more and is not needed. `fail-closed.test.ts` passed: the agent rows were a leftover of the used database.

GitHub's run of the same commit (51669415537): every check but the second part of the journeys passed, in each project. Two journeys failed there, the same two in all three:

- `notifications.spec.ts`, the picture `notification-settings` alone: every person's list of notices names one more, "Someone who left can still sign in". It is this slice's change, so its baseline is made again here.
- `person-leaves.spec.ts`: its pictures have no baseline yet, and its axe check of *Suspend* ran before the question was fetched. The journey now waits for the question.

**Pictures to make, and no others:** `mark-as-left`, `home-left-sign-in`, `put-back` and `notification-settings`, in desktop-light, desktop-dark and phone, from `e2e/person-leaves.spec.ts` and `e2e/notifications.spec.ts`. Not run yet.

### 25-12-2026, the lead: what GitHub's run says

Run `51669415537`: every suite, the build, lint and the unit tests passed. Beside pictures (`notification-settings` changed, `mark-as-left` and `home-left-sign-in` new) one journey fails, `person-leaves.spec.ts:58`: on a computer axe measures *Mark as left* while its question still fades in (contrast 4.39 and 2.71 of colours half drawn), and the second try finds no element for `include`. Wait for the question to stand still before axe, as the other journeys do (`support/axe.ts` waits for the animations of what it is given: give it the question that is open). Then `report: fu-person-leaves done`; nothing else is waited for.
### 24-12-2026, seat 7 (lane 1024): done

Takes the place of the two reports above where they say "not run". What was built, the rules broken once, EXPLAIN and what was settled without a ruling stand there.

**What the lead must decide**

1. **The sign-in that closes by itself:** the owner decided on 25-12-2026, and the setting is `close`.
2. **Whoever left does not put themselves back:** not their record, not their own last day taken back or put off, not their sign-in on another record (`employee_own_return`). No ruling asked for it; say if it goes too far.
3. **The days between leaving and coming back** count as days on the staff list, without check-ins; HR's question says to check them. A second period of employment would need a table of its own.
4. **Taking a company back from the archive:** no screen does it, so nothing asks who must hold it first. INCIDENTS §41 says it, with the exact step for a company no Executive holds.
5. **Can wait:** leave asked for days after a last day still to come is not refused; HR withdraws it.

**`main`** is in up to #491 (`23547e136`, its head), by `03bf246ad`, before the full suite ran; nothing newer was there at 22:09 UTC. It brought no migration and no change of schema, so `0479` and `0480` stay the last. Nothing in it redefines a function or policy of this slice, and nothing in it asks who is on the staff list by `active`.

**The full security suite** was green in one run on an empty database at `d2df0cc0e`, which holds #491. Since then only `e2e/person-leaves.spec.ts` and this file changed, so it was not run again.

**Checks at `c215631b3`:** `pnpm typecheck` 12 of 12; `pnpm lint` and `pnpm format:check` exit 0; `copy-lint` clean; `pnpm test` 12 of 12 (domain 4,553, web 3,683 passed and 1 skipped); `db:generate`, `db:docs` and `machines:docs` change nothing; `pnpm build` passes; every page is within its budget (139 pages, none raised; `/admin/users` 213.9 of 215, `/hr/people/[id]` 209.0 of 210, `/home` 183.2 of 185).

**The corrected journey** ran on a freshly migrated and seeded database with `e2e/notifications.spec.ts`, in desktop-light, desktop-dark and phone, pictures not compared: 42 passed, 2 skipped (the store manager's journey, which runs in desktop-light alone), none tried twice. After its last change, alone and four times over in each project on that database: 44 passed with the setup, `--retries=0`. Lint of `apps/web/e2e` and web's typecheck passed again.

**GitHub's run 51669415537** (at `d2df0cc0e`): every check passed but the second part of the journeys, in each project, by the same two journeys. No other journey and no other picture failed.

- `notifications.spec.ts`, the picture `notification-settings`: this slice adds a kind of notice, so everybody's list has one line more. Nothing to mend; the picture changes.
- `person-leaves.spec.ts`: a fault of the journey, at line 144, the question before *Suspend* (not *Mark as left*). Axe was started while that question was still being fetched, so it found the page still, and then either no question at all or one half faded in (contrast 4.39 and 2.71). The journey now waits until the question is on the page, from where `support/axe.ts` waits for its fade, and gives axe the open question alone. Run four times in each of the three projects with no second try: all passed. Its pictures also have no baseline.

**The twelve pictures to take**, none made here:

| Picture | Projects | New or changed | Why |
|---|---|---|---|
| `person-leaves.spec.ts/mark-as-left.png` | desktop-light, desktop-dark, phone | new | HR's question before *Mark as left* |
| `person-leaves.spec.ts/home-left-sign-in.png` | desktop-light, desktop-dark, phone | new | The line on Home of who left and can still sign in, with *Suspend* |
| `person-leaves.spec.ts/put-back.png` | desktop-light, desktop-dark, phone | new | The question that puts a person back on the staff list |
| `notifications.spec.ts/notification-settings.png` | desktop-light, desktop-dark, phone | changed | One line more, "Someone who left can still sign in" |

GitHub has never drawn `put-back`: the journey before it failed there. Until the baselines are in, GitHub's run fails on these alone.

**Not run:** the Linux pictures; the nightly closing outside tests, since the setting is `tell`; the notice's push to a real phone.

**Clashes to expect** (from a trial merge)

- `feat/vs-people-hr`: `person-screen.tsx`, `people-screen.tsx`, their page and tests, `actions/hr.ts`, `queries/hr/attendance.ts`, `commands/hr/leave.ts`, migration `0479`. Keep its layout and place `LeftQuestion`, `ReinstateQuestion`, `LeavesOn` and `StandingSection`.
- `feat/vs-settings`: `components/users/*`, the page `/admin/users`, `user-roles.test.ts`, migrations `0479` to `0480`. Keep its page and place `LeftSignIns`, `ClosedLastNight` and *Send the invitation again*.
- `feat/vs-home`: `home/page.tsx`, one placed part, `LeavingPart`.
- Whoever merges second: anything that asks who is on the staff list asks `app.on_staff()`, `isOnStaff()` or `onStaffSql()`, never `active`.

### 25-12-2026, the lead: the check's findings, ruled

All ten are done before the merge but PC8, each of PC1, PC2, PC3 and PC5 with a test that fails without the mend. The setting stays at `tell`; `close` waits for the owner's word.

- **PC1:** a definer answers whether the caller has any staff record that ended, whatever the company, taken-off ones included, by yes or no and nothing else. SECURITY then says what is true. Test it with a request of fewer companies, and with the sign-in taken off the record.
- **PC2:** whoever the night closed is named until they are put back and their sign-in is open again, for seven days at the most.
- **PC3:** `useDeferredPart()` for every question of this slice, *Change details* on the same page too.
- **PC4, PC6, PC9, PC10:** as the check proposes.
- **PC5:** refused in plain words when the person is back on a list since the page was read; use `seen` of #491, no second way.
- **PC7:** *Put back* on Home leads to the person's page, where the day and the leave are named.
- **PC8** is the kit's: it goes to `feat/vs-shell-panels`. Nothing here.

`main` is at #491 and its last migration at 0476. Then lint, types, the unit tests, the suites of the area, the journeys you touched, and `report: fu-person-leaves ready`. The pictures are the lead's.

### 25-12-2026, seat 14 (lane 1079): ready

Opus 5.6 at high. PC1 to PC7, PC9 and PC10 as ruled; PC8 is the kit's. The setting stays at `tell`. `main` (`23547e136`, #491) was in already.

| # | Mend | Test, and how it failed without the mend |
|---|---|---|
| PC1 | `app.caller_has_left()`: of the caller alone, whether a staff record of theirs has a last day on it, in any company, one their sign-in was the last to be taken off included; a yes or no. `checkSignIn()` asks it in place of the request's own records, and SECURITY says what is true. A last day still to come counts, as before. | `person-leaves.test.ts` (domain): a request of one company fewer, and the sign-in taken off 90 days before; on the old command the link went through. The definer's own answers, for each choice of companies: `person-leaves.test.ts` (db) |
| PC2 | `nightClosedSince()`: midnight in India six days before today, so seven days with the day of the night. `app.night_closed_sign_ins()` names a person until a staff list has them back and their sign-in is open, both at once, read from the trail; after that never again, though an Executive suspends them later. Opened but not put back: still named, and said so. | The night to a Sunday with a holiday on the Monday, the night to the holiday, the last minute of the seventh day and the first after it, and each order of the two steps; all three tests failed on the old code |
| PC3 | `useDialogPart()` (`components/screens`), a few lines over the kit's `useDeferredPart()`: *Mark as left* and *Change last day*, *Put back on the list*, *Suspend*, *Reactivate* and *Change details*, the last from *Link their sign-in* too. | The journey presses each but *Reactivate* with no signal, reads that it did not open, and opens it at the next press; *Reactivate* was pressed so by hand. On a build with the old parts all five gave "Something went wrong on our side", in the three projects, and the journey failed |
| PC4 | `UserDto.left`: closed because they left, and on no staff list since (`app.people_on_staff()`). Team members then says Suspended in place of Left, the question before *Reactivate* no longer says that they left, and "Still in the name of" goes. | `person-leaves.test.ts`, `user-roles.test.ts`, the journey |
| PC5 | *Suspend* beside somebody who left sends what the list said (`seen`, `LeftSignInFacts`), held under the lock that putting back takes (`assertAsRead()`); the question shows "The staff list: They are not on it / They are on it again", and a second press is of that. Who put them back is not said: the company may be outside the request. *Suspend* of Team members is as it was. | Two connections, the change saved and still open; both failed on the old code, and again with the comparison broken |
| PC6 | After *Mark as left* with a day gone by the focus is on *Put back on the list*; after *Take it back* on the name at the top. | The journey |
| PC7 | *Put back* on Home and Team members is a link to the person's page, where the last day and the leave are named. | `leaving.test.tsx` |
| PC9 | On a phone the names and "Move their leads" can be pressed 44 px high; a date in a name's line does not break. | `leaving.test.tsx`; the journey measures the name |
| PC10 | Leave says "Your last day is over" to who has left; My expenses, the check-in's refusal and the field app's no longer say "yet". DATABASE: Left from the last day on. | `leave-screen.test.tsx` |

**Migration:** `0479_fu_person_leaves_check`, after this slice's own two, which are untouched. It makes `app.caller_has_left()` and `app.people_on_staff()` (ids alone, of people with a role in the request's companies), and redefines `app.night_closed_sign_ins()`, which `main` does not have. Each sets an empty search path, asks its permission in its body and is closed to `public` and `readonly_reporter`.

**Checks**

| Check | Commit | Result |
|---|---|---|
| `pnpm test:security --continue`, first on a new empty database | `9fd4dae99` | 4 of 4: db 123 files, 3,993 passed; domain 217 files, 3,749 passed; web 85 files, 1,010 passed, 3 skipped |
| `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, `copy-lint` | `c35f32d41` | pass |
| `pnpm test` | `c35f32d41` | 12 of 12: domain 4,554; web 3688 passed, 1 skipped; contracts 392; ui 275; db 250 |
| `db:generate`, `db:docs`, `machines:docs` | `c35f32d41` | no change |
| `pnpm build`; `js-budget` | `c35f32d41` | pass; no limit moved |
| `person-leaves`, `hr`, `admin`, `notifications` on a new seeded database, three projects, pictures not compared | `f6fa92d10` | 81 passed, 2 skipped (the store manager's journey, which runs in desktop-light alone), none tried twice |
| `person-leaves` again, on the build made after the trial below, `--retries=0` | `f6fa92d10` | 6 of 6 |

After the suite only `apps/web` and this file changed ("Still in the name of" is decided by one tested function), so it was not run again. On the way three tests failed once and were mended: the list of a team member's fields, the words Home sends to the browser, one type in a test.

**The old parts, seen failing.** Built in place with the six files of `b1c168ad4`, not on the development server; afterwards the right code was put back and built again, which the last row above ran on.

**The night's list by hand**, since the setting is `tell`: rows of the trail put in for three people, as the Executive and as HR, in the three projects. Closed, back on the list, and opened again each read as they are; *Put back* led to the person's page; axe found nothing. The refused *Suspend* was looked at in the three projects too.

**Pictures for the lead:** the twelve of the report above, none made here. `mark-as-left`, `home-left-sign-in` and `put-back` (`person-leaves.spec.ts`) are new, `notification-settings` (`notifications.spec.ts`) is changed, each in desktop-light, desktop-dark and phone. No other picture is expected to change.

**Where `fix/fu-two-tabs` meets this** (a trial merge at `6d782baf0`; `main` at `23547e136` merges clean):
- `user-dialogs.tsx`: its `RolesForm` compares with the roles it read, ours lets the count of leads be `null`. Keep both, with `null` in its `openLeads`.
- `contracts/.../admin/users.ts`: its `rolesRead` beside our `seen` of *Suspend*; keep both imports and both fields. `set-user-roles.ts` merges by itself: its comparison comes after our lock, as it should.
- `en.json`: both add words to the roles form's neighbours; keep both.
- Its migration `0472` takes a number `main` has; the journal, the snapshot and `docs/data` are made again.
- Its `company-of-a-write.test.ts` walks every command, so whoever merges second gives it `hr.employee.reinstate`, `hr.employee.leaving.cancel` and `hr.sign_in.close_left`. Not tried here.

**Settled without a ruling**
- *Suspended* is the word for a sign-in still closed of somebody back on the list.
- An Executive who opens the sign-in of somebody still marked as left sees them in both lists on Home: they can sign in, and the staff list still says they left.
- `/home` sends the group `common` to the browser, for the notice of what changed.

**Open, outside the ruling:** *Ask for leave* on the person's page is still loaded by a bare `dynamic()`, on `main` too, as the parts of PC3 were; read, not tried.

**Plans**, 60,000 audit rows and 126 closings: `app.night_closed_sign_ins()` 13 ms; `app.people_on_staff()` for 100 people 0.9 ms; `app.caller_has_left()` 0.3 ms.

## Review

### 24-12-2026, data and rights, seat 17 (lane 967)

The first of two reviews of the early check, at `67fde44be`, by data: tried on this slot's own Postgres with real overlapping transactions and real sign-ins. No screen was there to review. Opus 5.6 at high.

**Verdict:** at `tell`, one high finding (DR1), to be built with the lead's answer 1. DR2 is high for `close` alone: it does not hold up the merge while the setting is `tell`, and `close` must not be set before it and DR3 are done. Who may do what, the last Executive in every order of two and three at once, and the ending of pages and phones are sound.

**Findings**

| # | Severity | Where | What is wrong, as it was seen | Fix | The lead's answers |
|---|---|---|---|---|---|
| DR1 | High, *confirmed* | `app.left_staff()` in `0473`, sections 2, 3, 5 and 10 | A person is looked for only in the company whose staff list they left, and only while they hold a role there. Someone with roles in three companies whose one staff record has ended is listed; once their role in that company is taken away they are on no list, nobody is told (0 notices), the night at `close` leaves them, and their sign-in still opens the other two companies. | Find the person by the staff lists as a whole: at least one record, none of them running in a live company, sign-in open, and a role in any live company. List them and tell the Executives of each company where a role remains. Test: the role in the company they left taken away first. | Answer 1 says such a person has left, whatever roles they hold elsewhere. It names the closing alone: dropping `unrecorded_elsewhere` is not enough, since the role in the company left is asked for as well. |
| DR2 | High for `close`, *confirmed* | `app.close_left_sign_ins()`; `checkSignIn()` in `commands/hr/employees.ts` | Closing a sign-in is the Executives' right alone (SECURITY §3.2). At `close` it follows from HR's staff list, and HR also says which sign-in a staff record belongs to. An HR Admin of one company alone had an Executive's sign-in closed that night. Only the widest Executive is kept. | The night never closes somebody who holds the Executive role in a live company: answer `closed = false` and leave them to the Executives, who are told. This mends DR3 too. | Not covered. Answer 1 widens it: one staff record in one company would then be enough for somebody of every company. |
| DR3 | Medium, for `close`, *confirmed* | `app.widest_executive()` as used by `app.close_left_sign_ins()` | Where no Executive holds every company, the count of the widest stays the same while a company loses its only one. With one Executive of companies 1 and 2 and another of 3 and 4 who left, the night closed the second, and nobody manages the people of 3 and 4. The same with one of three companies and one of the fourth. The commands cannot do this: whoever acts holds every company of the person. | As DR2; or ask, for each live company of the person, that another active Executive holds it. | Not covered |
| DR4 | Medium, *confirmed* | `hr.employee.update`, `hr.employee.deactivate`, `readEmployeeSignIn()` | A staff record with no sign-in linked tells nobody. With the link taken off a day before, or never made, the person is marked as left, HR's question answers that they cannot sign in, no Executive is told and no list names them, and the sign-in stays open. | HR's question says "no sign-in is linked to this record", not that the person cannot sign in, and offers to link one first. Tell the Executives when a sign-in is taken off a record while it is open (`hr.employee.sign_in_changed` is there already). | Not covered |
| DR5 | Medium, *confirmed* | `suspendUser`, the branch for a closed sign-in | *Left* depends on the order. Suspended first and marked as left afterwards, or suspended before a last day to come, a person reads Suspended for ever, and *Suspend* pressed again changes nothing. They then hold back the archive of their team, as somebody who left does not. The only way to Left is to open the sign-in again and close it. This is point 4 of the brief. | When the last day comes for somebody suspended, make them `offboarded`: in the night's run at either setting, or in the closed branch of *Suspend* with its audit row, offered on the screen. | Not covered |
| DR6 | Medium, for `close`, *confirmed* | `app.close_left_sign_ins()`, the loop | The people are read once, then closed one by one, and the staff record is neither locked nor read again. A person put back on the staff list while the run waited on somebody else's row was closed all the same. | Read the staff record again, `for share`, just before each one is closed, and let `hr.employee.reinstate` take the same lock as the other changes. | Becomes real with answer 2's `hr.employee.reinstate`; build the two together |
| DR7 | Low, for `close`, *confirmed by reading* | `runCloseLeftSignIns()` | The companies run one after another with nothing caught: a failure in company 1 leaves 2, 3 and 4 unvisited, every night it lasts. The incentive close beside it counts the failure and goes on. | Catch by company, log it, go on, and throw at the end. | Not covered |
| DR8 | Low, for `close`, *confirmed* | `leftSignInsDay()` | A leaving entered after the last day tells every Executive at once to close what the night closes by itself a few hours later. The design says that at `close` only those the night could not close are told of. | At `close`, tell from the first morning after a run has had its turn, not from the last day alone. | Not covered |
| DR9 | Low, for `close`, *by reading* | `closeLeftSignIns` | Whomever the night closes, nobody is told: only the Activity log says so. A slip in HR is found when the person cannot come in. | One line to the company's Executives and HR, or the names of last night's closings on Team members. | Answer 2 gives the way back, not the word that it is needed |
| DR10 | Low, *confirmed* | `reactivateUser`; `create-auth.ts`, the session hook | Older than this slice. A website sign-in under way while *Suspend* commits leaves a session row that was not ended. It opens nothing while the sign-in is closed (the page read "inactive"), but *Reactivate* brought it back with no new sign-in. The phone's way in ends its own. | *Reactivate* ends every session and phone still open (`revokeUserSessions()`) before it opens the sign-in. | Not covered |
| DR11 | Low, *confirmed* | `setUserRoles`, `user_offboarded` | Now that `offboarded` is set, somebody who comes back in a smaller role must first be reactivated with the old one, an Executive's included, and only then changed. A suspended person's roles can be changed while closed. | Let roles be set while the sign-in is closed for either reason; the sign-in stays closed. | Not covered |
| DR12 | Low, *confirmed* | `app.left_staff()`, `app.person_left_on()` | A staff record still running in an archived company counts as being on the staff: the person reads "on the staff elsewhere", the night leaves them, *Suspend* reads Suspended. | Count live companies only, in both functions. | Covered by "no live staff list"; test it with an archived company |
| DR13 | Low, *confirmed* | `app.notice_left_sign_ins()` | When the person who left is the only Executive of their company, nobody is told (0 notices), and the list of an Executive of the other three does not name them. | HR's question says so, or the widest Executives are told in a company of their own. | Answer 3 covers a company nobody holds, not that nobody hears of it |
| DR14 | Low, *confirmed* | Audit rows of *Suspend* and of the closing | `leftOn` stands on a row of no company, which an Executive of any one company reads: one of company 4 alone read the last days of people of the others. HR's own row of the same day is read by its company only. | Keep "left" as a yes on the group row; the day stands on HR's row. Or the lead accepts it. | Not covered |
| DR15 | Low, one line, *confirmed* | `two-factor-reset.ts`; SECURITY §2 | SECURITY says the four commands are for people only; `admin.user.two_factor.reset` has no `peopleOnly`. No agent holds its permission, so nothing is open. | Add `peopleOnly: true`, and its input to the people-only list. | Not covered |
| DR16 | Low, copy, *confirmed* | `en.json`, `left_can_sign_in.body` | "Suspend them" is the wrong step for somebody another company still has on its staff. | Say to close the sign-in or change their roles. | Answer 1 keeps such people on the list |

**What was tried, and what came of it**

| Tried | Result |
|---|---|
| The eleven roles, each of the person's company, of another and of both, with their real grants: *Suspend*, *Reactivate*, HR's question, *Mark as left*, the list, the closing, and the nine new functions asked directly | Executive: all but the closing, only where every company of the person is in the request. HR Admin: the question and *Mark as left*, in their own companies. The other nine: refused everywhere, by the command and by the database |
| Two and three Executives of every company at once, 40 rounds: suspend, a role taken away, all but one taken away, each on the other and in a ring, with a fourth of one company beside them | One of every company remained each time; everybody overtaken was refused `own_access_changed` |
| The same three, all having left, with two night runs of four companies and three *Suspend* at once, 15 rounds | One remained each time; nobody closed twice, one audit row each, no run failed |
| A person of three companies who left one, two or all, the others with a staff record or with none, at `tell` and at `close` | Listed and told of each time; closed at `close` only when all three had ended, as built (answer 1 changes the case with no record) |
| The night twice at once, nine days late, 130 people, cut off before it was saved | Closed once; made up; 100 and then 30; nothing half done, and the next run closed it |
| Reactivated while the staff list still says they left | Closed again the next night: answer 2 |
| A real page and a real phone at the closing, with the cache reachable and with it away | Page signed out; the phone's next call and its refresh refused `device_revoked`; a new sign-in refused on both like a wrong password |
| A password link sent before the closing | It stores a password and opens nothing; the status stays Left |

**Checked and sound:** every new function sets an empty search path, checks its right and its company, and is closed to `public` and `readonly_reporter`; the event holds an id alone, the notice's row no name, the push no name; the notice names the person only to whoever manages people; the voice session and the import worker resolve the person's grants again, so a closed sign-in is no caller; the BOS has no passkey and no key of a person's own; an agent holds none of these rights. An authenticator code is asked for after the password, which is refused first. A Realtime ticket already given lasts up to 15 minutes, as SECURITY §2 says.

**Suites run here:** the db security suite, whole, on the new empty database: 123 files, 3,978 passed. `person-leaves` and `admin-users` of the domain, on a copy of it: 46 passed. The rest of the domain and web suites were not run again: the builder's report has them, and no code has changed since.

**Not checked:** the screens, the copy on them and their journeys (none yet); the list of what stands in a person's name (point 5, not built); the push on a real phone; the plans, taken from the report.

### 24-12-2026, the check after the build, seat 17 (lane 972)

At `4deda4663`, Opus 5.6 at high. By data on fresh copies of a migrated and seeded database, with the first review's scripts mended where the code moved, and in the browser on the production build.

**Verdict**

- **At `tell` it may merge.** No critical or high finding. PC1 and PC3 are small and worth doing before the merge; if they wait, they are the first follow-ups.
- **`close` may not be set as the code stands.** PC1 and PC2 come first. The closing itself held in every trial; after those two, only the owner's word is missing.
- The twelve Linux pictures are still to be made.

**DR1 to DR16**, each tried the way it was found, unless it says otherwise

| # | Now | Evidence |
|---|---|---|
| DR1 | Closed | With the role in the company they left taken away, the person is still listed for the other two companies, each Executive is told once, and the night at `close` closes them |
| DR2 | Closed | An Executive of one company and one of two, marked as left by HR: open after the night, and named to the Executives |
| DR3 | Closed | With one Executive of companies 1 and 2 and another of 3 and 4 who left, the second stays open; so does the only one of company 4 |
| DR4 | Closed | A sign-in taken off before the leaving: HR's question answers that none is linked, the person is listed as "may have left", the Executives are told, and the night leaves them |
| DR5 | Closed | Suspended first and marked as left afterwards: reads Left after the night's run, at `tell` too |
| DR6 | Closed | 25 rounds of a way back beside the night: every closing came before the way back. With the second reading of the staff record taken out, its test fails |
| DR7 | Closed | Not tried by data of mine: the code read, and `left-sign-ins.test.ts`, in which one company fails and the others have their turn, run here |
| DR8 | Closed | At `close` nobody is told on the day a leaving is entered; the next morning only of those the night left open, once |
| DR9 | Closed for the morning after | HR and the Executives read who was closed, with *Put back*. What is left of it is PC2 |
| DR10 | Closed | The website sign-in that was under way at *Suspend* is signed out after *Reactivate* |
| DR11 | Closed | The roles of somebody who reads Left were changed; the sign-in stayed closed |
| DR12 | Closed | A record running only in an archived company: listed as left, closed by the night, and *Suspend* reads Left |
| DR13 | Closed by its first way | Still nobody is told of a company's only Executive; HR's question knows it (`someoneTold` is false) and says to make another person an Executive first |
| DR14 | Closed | The group's rows of *Suspend* and of the night hold "left" as a yes and no day |
| DR15 | Closed | `peopleOnly` is there, and its input is in the refusal sweep, which passed |
| DR16 | Closed | The notice says to suspend them or take away their role |

**New findings**

| # | Severity | Where | What is wrong, as it was seen | Fix |
|---|---|---|---|---|
| PC1 | Medium, *confirmed* by data and on the screens | `checkSignIn()` in `commands/hr/employees.ts`; SECURITY §2 | The rule that nobody who left puts their own sign-in back on a staff list reads only the staff records the request shows. It does not hold where the record that ended is outside the request, or where the sign-in was taken off it. The Executives then read that the person "still works in another company", or no longer read of them at all, and `close` would leave the sign-in open for good. Only somebody in HR or an Executive can do it, while their sign-in is open. SECURITY says that it cannot be done. | Ask a definer whether the caller has any record that ended, whatever the company, taken-off ones included. Test it with a request of fewer companies. |
| PC2 | Medium, for `close`, *confirmed* | `lastNight()` in `hr/leaving.ts`, `listNightClosed()` | Whom the night closed is named until midnight of that day alone. A slip closed in the night to Sunday or a holiday is on nobody's list on the next working day. The same goes for somebody HR put back whose sign-in no Executive opened that day. | Name them until they are put back and open again, or for seven days. |
| PC3 | Medium, *confirmed* | `person-screen.tsx`, `left-sign-ins.tsx`, `closed-last-night.tsx`: questions loaded with a bare `dynamic()` | Without a signal at the first press, the whole page, Home included, becomes "Something went wrong on our side". Tried on *Mark as left*, *Put back on the list*, *Suspend* on Home and Team members, and *Put back* on Home. On `main`, *Mark as left* needed no fetch. *Change details* has the same fault from before. | `useDeferredPart()`, as the leave questions of the same page use it. |
| PC4 | Low, *confirmed* | `users.reactivateDialog.left`; the status on Team members | After HR put a person back, Team members still says Left and "Still in the name of", and the question before *Reactivate* says that they have left and that HR must put them back. | Say it only while no staff list has them. |
| PC5 | Low, *confirmed* | `suspend-question.tsx`, on an old page | Home was open while HR put the person back. The Executive's *Suspend* then closed the sign-in of somebody at work, and nothing said so. | Refuse with "back on the staff list since" when the press comes from this list and the person is no longer on it. |
| PC6 | Low, *confirmed* | `person-screen.tsx`, `leaves-on.tsx` | After *Mark as left* with a day that has passed, and after *Take it back*, the pressed button goes and the keyboard focus falls to the page's start. After the other presses it is right. | Give the focus to *Put back on the list*, or to the page's heading. |
| PC7 | Low, *confirmed* | `closed-last-night.tsx` | *Put back* from Home names neither the last day nor the leave that does not come back; from the person's page it does. The lead's answer 2 asks for the leave to be named. | Lead to the person's page, or read both. |
| PC8 | Low, *confirmed* | `question` of the kit, with this slice's long text | At 320 px wide, and at twice the text size, HR's question opens scrolled down to its buttons, with the title and the first lines out of sight. | Open at the top; the part is the kit's, so one slice for all. |
| PC9 | Low, *confirmed* | `left-sign-ins.tsx`, `standing.tsx`, on a phone | The names are 19 to 41 px high and "Move their leads" 31, where rule 10 asks for 44. A date breaks in the middle ("24-" and "12-2026"). | A larger area to press; keep the date on one line. |
| PC10 | Low, words, *confirmed* | `hr` "You are not on the staff list yet"; DATABASE, `app.settle_left_statuses()` | Somebody who left reads that they are not on the staff list "yet" and should ask to be added. DATABASE says that Left comes once the last day is over; the function does it from the last day on. | One sentence for who has left; one line in DATABASE. |

**The way back** (`hr.employee.reinstate`)

| Tried | Result |
|---|---|
| The eleven roles, for their company, another and both | The Executive and the HR Admin, in their own companies. The other nine are refused by the command and by the database |
| Two at once, 25 rounds | One goes through, the other is told that the person is on the list already; one audit row |
| Beside the night, beside *Suspend*, beside *Mark as left* and *Change last day*, beside a leaving in another company, 25 rounds each | Always one order or the other, nothing half done |
| Every table before and after | Only `employees`, `audit_logs` and `outbox_events` change: leave and incentives stay as they were |
| The trail | Before and after, the day and the reason, on the company's own row; a phone number typed in the reason is masked |
| Back after the sign-in was closed | It stays closed until an Executive reactivates it |
| On or before the last day, a day still to come, no reason, an invalid day | Refused; the first two in plain words on the screen |

**The night at `close`:** twice at once it closes once; nine days late it catches up; 130 people take two nights; cut off before the commit nothing is half done, and the next run closes them. Executives of one company, of all, and the only one of a company stay open. An Executive whose role is taken down is closed the next night. **At `tell`:** each other Executive once a last day, from 09:00 to 21:00, and not again a day or nine days later. Somebody never on a staff list is neither listed, told of nor closed.

**Rights:** every new function sets an empty search path and is closed to `public` and `readonly_reporter`; the inner ones are open to nobody. No role but HR and the Executive learns a last day, a reason or a role from the new reads. HR sees "null" for what it may not count.

**The screens:** 15 views as HR, an Executive of all and one of one company, each on a computer (light, dark, twice the text) and a phone (400 light and dark, 320, twice the text): 105 in all. Axe finds nothing. Nothing runs past the edge but *Quotes and orders* on Home at twice the text, which this slice did not touch. The focus stays inside the question, Escape gives it back, and the first focus is on *Cancel*. A press without a signal in an open question keeps what was typed and works the second time. Two who press *Take it back*, *Mark as left* or *Suspend* on the same person at once are each answered truly. The person who left: their open page goes to sign-in at the next press, a new sign-in is refused like a wrong password, and the phone's next call and refresh are refused (by the phone's routes, not on a device).

**The 10/10 checklist**

| # | Score | What keeps it from 10 |
|---|---|---|
| 1 Tokens and shared parts | 10 | |
| 2 Layout of its kind | 9 | The person's page is still the old one; `feat/vs-people-hr` draws it anew |
| 3 Place for actions | 9 | *Mark as left* stands in the row, not under More, as before |
| 4 Way in and back | 9 | No way back above the person's name, as before |
| 5 Plain words and states | 7 | PC3, PC4, PC10 |
| 6 Accessibility | 8 | PC6, PC8, PC9 |
| 7 Budgets | 10 | By the builder's report; Lighthouse not run here |
| 8 Journey and pictures | 8 | The Linux pictures are to come |
| 9 Beside the drawing | Not scored | I did not open the drawing |
| 10 Critique | 8 | Calm, clear, one button a line; PC3 on Home weighs most |

**Run here:** the slice's files and their neighbours before any seed: db 9 files, 968 passed; domain 16 files, 418 passed; web 9 files, 222 passed. `pnpm build` passes. Journeys `person-leaves`, `notifications`, `hr` and `admin` in the three projects on a fresh seed, pictures not compared: 81 passed, 2 skipped (the store manager's, which runs in desktop-light alone). Three rules broken one at a time on copies of the database (an Executive left open, the second reading, whoever is on no list): each caught by the test that names it. Last night's closings are read in 15 ms beside 60,000 audit rows.

**Read, not run:** the whole suites (the builder's report and GitHub's run) and every other journey. **Not checked:** the push on a real phone, the field app on a device, the Linux pictures.
