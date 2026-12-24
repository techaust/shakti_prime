# When a person leaves (fu-person-leaves)

| | |
|---|---|
| Branch | `fix/fu-person-leaves` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): who can sign in |
| Usage | written by the lead on the PC, Opus 5.6 at high, 24-12-2026, from part 2 of the review of `feat/vs-settings-people`; the early check built with Opus 5.6 at high, seat 20 (lane 920) |
| State | the early check is built; the screens are not begun |
| Next step | the lead reads the early check, then the screens |

## Brief
Found by reading and by running, on `main`:

1. **Marking a person as left does not close their sign-in.** *Mark as left* (HR) ends the staff record; the sign-in, the open pages and the field app go on until an Executive also presses *Suspend*, and nothing says so. Build now, whatever the owner decides about closing it by itself:
   - HR's question says in plain words that the person can still sign in, when they can, and who closes it.
   - **Every Executive of the company is told at once** (a notice) and sees it among what waits (Home, Team members) until it is done: "<name> left on <day> and can still sign in", with *Suspend* one press away. It goes when the sign-in is closed, by whatever way.
   - A last day in the future: told on the day, not before; a person taken back into the staff list is no longer named.
   - **Leave room for the owner's answer:** one named default in `workshop-defaults.ts` decides between telling the Executives (now) and closing the sign-in by itself on the day after the last day. Build both, with their tests; the default stays *tell* until the lead says otherwise. Closing by itself never closes the last Executive.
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
   - *Told:* each active Executive of the company but the person themselves, once a last day (`left_can_sign_in`), while the person's sign-in is open (`active` or `invited`) and they still hold a role there. At once when the last day has come in India, else on the day by the five-minute scan, between 09:00 and 21:00; a run that did not come is made up, one that came twice tells nobody again. The row holds no name: the name, the day and whether they can still sign in are read as the reader may see them.
   - *What waits:* `listLeftSignIns()`, from the staff lists and the sign-ins as they stand, never from a mark. *HR's question:* `readEmployeeSignIn()`, a yes or no.
   - *Closing by itself:* `WORKSHOP_DEFAULTS.hr.signInAfterLeaving` is `tell`. At `close`, the night's HR run (00:30 in India) closes it from the day after the last day through `hr.sign_in.close_left`, whose definer finds the people itself; sessions, phones and cached access end as with *Suspend*, with one audit row a person. A failure of it never stops the incentive close.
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

**The owner has not answered yet** whether the sign-in closes by itself: `tell` stands. The screens now, on `main` as it is (the frame and, within hours, `feat/vs-kit-rows`). `feat/vs-people-hr` draws the staff list and the person's page anew: put the question, the band of who can still sign in and the list of what stands in their name into parts of their own, so that it only has to place them. Then `report: fu-person-leaves done`.

## Review

### 24-12-2026, data and rights, seat 17 (lane 967)

Under way. Reviewed commit: `67fde44be`. The whole db security suite on the new empty database: 123 files, 3,978 passed. The trials by data are running.
