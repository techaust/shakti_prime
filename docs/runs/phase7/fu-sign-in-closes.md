# fu-sign-in-closes: the sign-in of a person who left closes by itself

**Branch:** `fix/fu-sign-in-closes`, from `join/two`. **Tier A, small** (who may sign in): one review by another seat, then the lead. **Model:** Opus 5.6 at high.

## Why
The owner decided on 25-12-2026: a leaver's sign-in closes by itself the day after the last day, an Executive's is closed by another Executive. It is built and tested ([fu-person-leaves](fu-person-leaves.md), point 1), and `WORKSHOP_DEFAULTS.hr.signInAfterLeaving` stands at `tell`.

## What to do
1. The setting is `close`. The comment above it says whose decision it is.
2. Every test, journey, seed and picture that stood on `tell` as the setting now sets `tell` for itself where that is what it tests, and none is taken out: `leaving.test.ts`, `workshop-defaults.test.ts`, `person-leaves.test.ts` (at least the cases at 891 and 1124), `left-sign-ins.test.ts`, the notices, Home, People and the person's page.
3. The words where a last day is set, in People, in the notice and in the help say what now happens; an Executive who leaves still asks for another Executive, and that notice still goes.
4. `docs/03-roadmap-appendix/phase5.md` §6.4, SECURITY's row of `hr.signins.close`, `docs/state-machines/` (generated) and [fu-person-leaves](fu-person-leaves.md) say `close`.

## Done when
- Somebody whose last day was yesterday is out of the web, the field app and every open session after the night's run; somebody whose last day is today is not; somebody on two companies' staff only once the last of them is over; an Executive never; one put back can be let in again.
- The suites of `hr`, `admin` and the workers on real Postgres, the journeys of People and staff. No page limit is raised.

## Report

### 25-12-2026, 16:20, the lead: to seat 9, with four small points of the settings' join

Seat 4 is silent, so seat 9 builds this. Its own findings of the join (`docs/runs/phase7/vs-settings.md`, lane 1155) belong here, since the setting makes the first one matter:

5. **J1:** whom the night closed is answered with whether the reader may change their access, and where they work in a company that is not viewed, "Choose All companies" stands in place of *Reactivate*, on Home and in People.
6. **J2:** an Executive who left has no *Suspend* on their own line: "Ask another Executive".
7. **J3, J4:** the page's *Suspend* sends what it showed, and the page reads what still stands in the name: a test each, seen red once.

### 25-12-2026, seat 9 (lane 1170), the build

**Usage:** built with Opus 5.6 at high, seat 9 (lane 1170), 25-12-2026. Everything the brief asks is built. No skill was loaded: no command, table or component library changed. No migration, package or limit changed.

**Red on this branch, with the cause of each.** The suites ran on a new database, and the same cases are red there as on the used one, so none of it is a row left behind or the hour of the day. None is of this branch: it is `join/two` as it stood when it was taken in (`cc3ed5d6d`). `join/two` has a commit since for each, read there and, but for one, not run here; this branch did not take it in again, and mended none.

| Red | Cause | Came with | Mended on `join/two` by |
|---|---|---|---|
| `packages/db` attendance-expenses, *answers a person's open check-in to them alone*; `packages/domain` attendance-expenses, *is never another person's, nor one with no check-in* | The tests take somebody off the job with a last day in 2031. Since a last day still to come leaves a person at work (`app.on_staff()`, fu-person-leaves), they are at work until then | the meeting of the visits' tests (`a284caed2`) with fu-person-leaves | `187def5d7` |
| handover, two (*when anybody who may gives the lead*, *when the platform hands the lead over later*); teams, one (*a lead given to them at the same moment*); teams-work, two (*when a lead is given to somebody of another team*, *seed 704660*) | **A fault of the product:** giving away a lead that was handed to somebody in the inbox is refused, "inbox_item.assign needs its permission": `closeRoutedWork()` fires the event and does not say what its command asked of the caller | `89a6e8ebb` (`feat/vs-assistants`) | `2e172a897`; handover's trail `15a9376e4` |
| inbox-reads, *says how far the lead has come* | **A fault of the product:** a lead that was called reads as not called, since the inner question compares a call with itself | `89a6e8ebb` | `2e172a897` |
| playbook, three (*is not approved in words nobody read*, *is not worded back by a form opened before*, *is not retired as a draft*); playbook-check, one (*sees an approval that commits*) | What a rule's page showed is asked in another form, and the tests send the old one | `89a6e8ebb` | `2e172a897` |
| knowledge-audio, two (*replaces the transcript*, *keeps the colleague's words*) | The same of a transcript | `89a6e8ebb` | `15a9376e4` |
| agent-refusals, 19 (the two that find the commands, each agent's two, the platform's four and the voice session's) | One cause: the list of valid inputs holds the old form of `knowledge.playbook.edit` | `89a6e8ebb` | `2e172a897` |
| shared-writes, *stand in the list, each once* | `agents.inbox.complete` asks `assertDecidable()`, through which the scan finds a record of several companies, and stands on no list | `89a6e8ebb` | `ff269ee87`; the file is green here with that commit's two sources put in for one run |
| `receive-screen.test.tsx`, seven of its 14, red when run alone too | The test's browser cannot scroll, and the notice of what changed scrolls to its first line since `f9f85f2e1`. With that one line out, 14 of 14 | `3c44be92c`, the merge of `fix/fu-field-server` | `187def5d7` |

One more was red once: reports-margins-export, *writes no event and no notification*, which counts every event written on the database since the file began. It was green in the whole run of the morning and twice alone on the same database afterwards; the event it counted is gone, so its cause is **not known**. No command that this branch changed runs in it.

**Checks, on the final code**
- `pnpm test:security` on 54334, new and empty: `packages/db` 4,059 passed, 1 red (above). That stopped the rest, so the other two ran after it on the same database: `packages/domain` 4,866 passed, 34 red (above); `web` 1,105 passed, 3 skipped, none red. The first minutes of a run of `web` were stopped, so that `domain` came first.
- Journeys on 54331, seeded once, retries off, pictures not compared, a project at a time: person-leaves, settings-people, hr, home, admin, roles, notifications, help, sign-ins, who-sees-pay. 79 passed on desktop light and on desktop dark with 4 skipped each, 75 on the phone with 8 skipped, none red. The 28 sign-in steps are in each count; every skip is a test of another project.
- Unit: contracts 403, db 259, domain 4,863, ui 308, tokens 218, copy-lint 20, voice 51, voice-agent 72, tally-connector 151 (1 skipped), web 4,956 (1 skipped) and the seven red above.
- Typecheck, the whole lint, `format:check`, copy-lint, `db:generate`, `db:docs`, `machines:docs` and the build passed and left nothing to commit. Page weights: 199 pages within their limits, none raised; `/home` 183.2 of 185, `/admin/teams` 208.6 of 210. After them only the journey's own file and this one changed; the journeys' lint and the web typecheck ran again.

**Pictures.** The lead draws `person-leaves.spec.ts/mark-as-left.png` again in the three projects: its words are new. `home-left-sign-in.png` is to be compared in the Linux image: on this machine it differs by 303 pixels where 300 pass, in the edges of the same letters. This machine wrote no picture.

**For the lead at the join.** `join/two` as it stands now (`d883ece27`) meets this branch in one conflict, in `en.json`, of places alone: no key was changed on both sides.

**The merge.** `origin/join/two` (`cc3ed5d6d`) was taken in once, at the start (`eb09d0195`), without a conflict; `feat/vs-settings` was in it already.

**Built, by point**
1. `WORKSHOP_DEFAULTS.hr.signInAfterLeaving` is `close`, with the owner's decision of 25-12-2026 in the comment, and which words change with it.
2. The tests: see *What the setting alone turned red*.
3. The words: HR's question at *Mark as left* (it closes by itself in the night after the last day, or tonight if that day is over; it stays open while another company has them; for an Executive, another Executive closes it), its line where nobody else is an Executive and where the sign-in could not be read; *Reactivate* of somebody who left (it closes again each night until HR has them back); the row of whom the night closed and somebody opened again; the notice and its push; the help of People and of Staff; INCIDENTS §41.
4. phase5 §6.4, SECURITY (the rule and the row of `hr.signins.close`), API's row of the night's run, `docs/state-machines/readme.md` (generated) and fu-person-leaves say `close`.
5. **J1:** `NightClosedDto.canChangeAccess`, from `app.user_roles_outside_request()`, which the command and the person's page ask too, and asked only for whoever holds `admin.users.write:all`; HR reads false and learns of no other company. Without it the line says to choose All companies and has no *Reactivate*, on Home and in People, which draw the same part.
6. **J2:** `leftStep()` answers `another_executive` on the reader's own line, on Home, in People and on their own page: no button, "You can't change your own access. Ask another Executive."
7. **J3, J4:** a test each (below).

The reads of who left and whom the night closed (`listLeftSignIns`, `listNightClosed`, `countUsers`, `readUser`, `listUsers`) take the journeys' moved clock, as the calling screens do, so a journey can stand on the day after. It is honoured only by a local run.

**What the setting alone turned red** (everything run once with nothing but the word changed)
- Unit, `packages/domain`: three. `workshop-defaults.test.ts` and `leaving.test.ts` now hold `close`, the second with both sides of midnight in India; the generated page was made again.
- `person-leaves.test.ts`: 27. *Set `tell` for themselves:* named from the last day on; every Executive told at once; a last day still to come told that morning; nothing closed where the Executives are only told; somebody suspended first reads Left (both settings, a case each). *Follow `close`:* the other 22, which now stand on the morning after the night had its turn. For the first three, two new tests say the same at `close`: named from the day after, and the other Executives asked that morning, once, never the person.
- `left-sign-ins.test.ts`: two, both of `tell`, which they set themselves. The three that set `close` for themselves no longer do: they prove what stands.
- The other 33 of `packages/domain` and seven of `web` were red with either setting: the table above.
- No test was taken out. Only the tests named here as of `tell` set the setting.

**Done when, and how it is proved, on real Postgres with the setting as it stands**
- *Yesterday out, today not, two companies, an Executive, put back:* `mobile-auth.test.ts`, "in the night after their last day and not before, until they are put back and let in": real sign-ins on the web and the field app, the night's own run, then the open browser, the phone's next call, its renewal, and new sign-ins on both. The person of two companies stays in until the last day of the second is over. The Executive keeps their sign-in and sessions. Put back by HR they still wait; opened by an Executive they sign in on both, and the next night leaves them, while the old browser stays out.
- *The edge of the day:* `person-leaves.test.ts`, "closes on the first moment of the day after in India and not on the last of the day itself": the closing function as it stands but for its clock, at 23:59:59.999 and at 00:00:00, with one of one company, one of two, one whose second last day is a day later, and an Executive.
- *Rights:* an Executive of one company, of all with one chosen and of all, HR, a General Manager and the platform's principal on the night's list; every person and agent refused the night's command; the Executives' own command refused to the platform's principal.

**Each guard taken out once, and what turned red:** what the page's *Suspend* sends (J3: one, `roles-form.test.tsx`); the read of what stands in the name (J4: one, `admin/users/[id]/page.test.tsx`), and that read asked of somebody at work (one); J1's button and its words (one each), its query (one) and its answer to HR (two); J2 (three); the setting at `tell` (four).

**Plan** of the night's list with the new answer, as `app_reader` over the four companies, 94 rows of the week: 29.7 ms, against 10.4 ms without it; the list holds one week alone.

### 25-12-2026, 20:03, the lead: the review ruled

Sound, and more proved than was asked. Seat 19 mends what it found, SC1 to SC7, by its own smallest mends, on this branch after one merge of `origin/join/two`: SC1 and SC2 are one change (whom the night does not close is told at once; whom it closes by itself is left out); SC3's lock in both commands. The pictures and the journeys come with GitHub's run. `report: fu-sign-in-closes mends`. `fix/fu-web-types` goes first.

### 25-12-2026, seat 19 (lane 1203): the mends of SC1 to SC7

**Usage:** Opus 5.6 at high. **Where it stands:** SC1 to SC7 are done and pushed; `origin/join/two` was taken in once (`082b53011`, by `e802cebc7`), without a conflict. One migration, 0526 (`fu_sign_in_closes`), three functions replaced and two inner ones new, for no role to call. The skill `add-table` was read for the migration; no table, package or limit changed.

**What each finding became**
- **SC1 and SC2, one change.** `app.night_closes()` is the one question whether the night closes a person: not while another company has them at work, not for a sign-in merely taken off a record, never an Executive. The closing asks it, and so does `app.left_to_close()`, which stands behind the list on Home, People and the notice; so they cannot part. Whoever the night does not close is named from the last day on, as soon as it is written down. Whoever it closes is left out, but where its last run should have closed them and did not: it would have closed them the day before too, and since that midnight no leaving was written down, no sign-in opened again, no role of Executive taken away and no sign-in taken off the record that kept them. The notice's key stays the person's last day. Whom the upper list names, the list of whom the night closed does not name to the same reader (`listNightClosed()`); HR, who reads that list alone, still finds them there.
- **SC3.** `hr.employee.create` with a sign-in, and `hr.employee.update` that links another one, take `lockSignInChanges()` first, before the record's lock and the managers' lock, in the order of `reinstateEmployee` and `cancelLeaving`. A save that links none waits for nothing.
- **SC4.** The title is true of both rows: "Sign-in marked as left". *Closed because they left* stands only on the row of a sign-in the night closed.
- **SC5.** INCIDENTS §11 names `incentive-close` and `hr.signins.close_failed`, what stays open and what to do. **SC6.** The comment, and the one above `reactivateUser`.
- **SC7.** A word in the catalogue, not an event for each company: the night's run sees one company, and the person's others are not its to name; nobody subscribes to the event.
- **Words.** The push now says that the last day has come, since an Executive is asked about on that day. The other words of the notice, Home, People and the help were read and are true. phase5 §6.4, DATABASE, SECURITY and the generated documents say the new timing; API says nothing of it.

**The cases tried**, in `person-leaves.test.ts` of `packages/domain` (74, two real connections where two meet): an Executive marked today with a last day of yesterday, by the event and by the scan, once, never the person; with a last day to come, not before it; the only Executive; two companies, one over, and then the other; a role changed to and from Executive after the last day; told of before and then the night's, told no second time; let in again, told of to nobody and named once; a run that did not come, named and told of the morning after; every kind of person asked about the day before exactly when that night's function leaves them; a record made, and a sign-in linked, at another company while the night runs.

**Each guard taken out once:** those who are not the night's named at once (15 red), a run that did not come (25), the leaving's own time (3), the person taken as a whole, the opening since, the role since, the sign-in taken off since (one each), the lock in each command (one each), the lower list (one), the settled row (two). The words of SC4's title, SC5 to SC7 and the push are held by no red run; the title has a test.

**Checks**
- `packages/db`, on the fresh database and first: 18 files (its person-leaves, hr, grants, seeds, isolation, roles), 1,542 passed, on `9418c44ed`, with the migration as it stands.
- On `6c78de708`: `packages/domain` 29 files, 792 passed; `web` 10 files (left-sign-ins, mobile-auth, actions, notifications and what calls these commands), 272 passed.
- On `f9df02f66`: unit tests of contracts 408, db 259, domain 2,850 (hr, commands, queries, state machines, defaults), web 2,576 and 1 skipped (Home, People, leaving, activity, staff, admin, workers); typecheck of contracts, db, domain and web; `format:check`; copy-lint; `db:generate` and the generated documents left nothing to commit. Lint of the folders touched, clean. After it only this file changed.
- **The list's plan** as an Executive of four companies, 3,250 staff records: 5 ms with nobody waiting, and 305 ms with 739 people whom the night has yet to close, which no office comes near: about 0.4 ms a person.

**Not run:** the three whole suites, the journeys, the pictures, the build and the page weights, which GitHub's run does. `person-leaves.spec.ts` was changed and not run: the other Executive now reads Home at once, with no moved clock. **Pictures:** none of mine is expected to change beyond the builder's `mark-as-left`; `home-left-sign-in` shows the same line.

**Left as it is:** HR alone may read "closes tonight" of somebody the night closed who was then let in and made an Executive within the same week, which is not so. `check-doc-links.py` names three links, none in a file of this branch; they came with `join/two`. `join/two` has moved since and was not taken in again.

## Review

### 25-12-2026, seat 19 (lane 1194): the review of `01c24b681`, on the merged tree `683777d47`

**Usage:** Opus 5.6 at high. **Verdict: sound; nothing holds it up.** No critical or high finding, one medium, six low, all follow-ups. The six low ones and the medium one stand in the code of [fu-person-leaves](fu-person-leaves.md); the setting is what makes them felt.

| # | Severity | Where | What is wrong, and the case that shows it | Fix |
|---|---|---|---|---|
| SC1 | Medium, *confirmed* | `packages/domain/src/hr/leaving.ts` (`leftSignInsDay`, `leftSignInsRecordedBefore`), asked by `app.left_sign_ins()` and `app.notice_left_sign_ins()` (0480) | **An Executive who left is asked of nobody until the next day,** though the night never closes them, so there is no turn of the night to wait for. Run: an Executive marked as left today with a last day of yesterday, a night's run after it; the scan at noon tells nobody and Home names nobody, the scan at noon tomorrow tells every other Executive. One sent away at ten in the morning keeps the widest sign-in there is until somebody reads the notice after nine the next day; at `tell` the others were told at once. The same holds for whoever another company still has at work (read, not run). phase5 §6.4 describes it, so it is built as written | Let only those wait whom the night will close: an Executive, somebody on another company's list and a sign-in taken off a record are named from the last day on and as soon as it is written down, as at `tell`. A migration of the two definers, a test each |
| SC2 | Low, *confirmed* | `app.notice_left_sign_ins()` | An Executive lets somebody in again before HR has put them back. At the next scan every Executive, that one included, is told "Someone who left can still sign in", and to suspend them. Nobody had been told before, so the notice's own key does not stop it. The sign-in closes that night anyway, and Home names the person in both lists at once | Leave out of the notice, and of the upper list, whom the night closes by itself: the same change as SC1 |
| SC3 | Low, *confirmed* | `packages/domain/src/commands/hr/employees.ts`, `createEmployee` and `updateEmployee` | Neither takes the lock of the sign-in changes, as `reinstateEmployee` and `cancelLeaving` do. A record at another company, saved while the night runs, was not waited for, and the person at work there was closed. It needs the same second at 00:30, and the morning's list then says "Back on the staff list. Their sign-in is still closed" | `lockSignInChanges(ctx)` first, in both, where a sign-in is linked |
| SC4 | Low, *confirmed* | `close-left-sign-ins.ts`, the row of `settledUserIds`; `en.json`, `signInCloseLeft` and `personLeft` | Somebody an Executive suspended by hand, whose last day is today, gets a row in the Activity log at 00:30 of that day: "Sign-in closed because the person left". It was closed before, by a person and for another reason, and the last day is not over. *Suspended* to *Left* in the row is right, its title is not | A title of its own for a row that goes from suspended to left, or a title true of both |
| SC5 | Low, *confirmed* | `docs/runbooks/incidents.md` §11 | The closing runs inside the job `incentive-close`. §11 names neither that job nor `hr.signins.close_failed`, so whoever reads the alert takes it for incentives and does not learn that leavers can still sign in | One sentence in §11: what stays open, that the Executives are told of it the next morning, and to suspend by hand until it runs |
| SC6 | Low, *confirmed* | `employees.ts`, the comment above `deactivateEmployee` | It still says that the sign-in stays open and that the Executives are told once the last day has come: `tell` | One line |
| SC7 | Low, *confirmed* | `close-left-sign-ins.ts`, `ctx.emit` | Of somebody with a role in two companies the night writes `admin.user.suspended` for the one whose turn it was; *Suspend* writes one for each. Nobody subscribes to it today | An event for each company where a role stands, or a word in the catalogue |

**Proved on real Postgres**, by a script of this review (since taken out), through the commands, the worker's own run and real sign-ins:
1. *Yesterday:* the open browser, the phone's next call and its renewal are refused, and so are new sign-ins on both. A reset link from before the night, one asked for after it and an invitation from before it all set a password and open nothing: the status stays Left. A sign-in halfway through its second step gets no session, by code or backup code; a trusted device is refused as ever. A second invitation is refused (`invite_email_taken`). A phone registered behind the closing is refused by the status at its renewal and signed out by *Reactivate*. With the cache of access away the person is out all the same.
2. *Today, still to come, late, twice, together:* last days up to 200 days back are made up in one run. Three runs at once closed six people once each, with one audit row a person; a fourth closed none. Midnight in India is the builder's test, which runs the function as it stands with another clock: read, run and sound.
3. *Two companies:* out once both are over. Somebody at work in one whose only role is in the ended one stays in and is named to the Executives with *Change roles*.
4. *Executives:* made one after the last day, never closed; no longer one, closed the next night. The only one, read and by the builder's tests: the night leaves them, HR's question says beforehand that nobody would close it, and the way out is INCIDENTS §41.
5. *Put back:* back and let in, two more nights leave them; let in and not put back, closed again; suspended by hand and then a last day, Left, and Suspended again in People once HR takes the day back. Races of the night with HR and an Executive at the same moment, three rounds of 40 in which the night came first and one of 40 in which HR did: the next night changed nobody, and in the three no command failed.
6. *Rights:* an Executive of one company, or of all with one chosen, reads the row with `canChangeAccess` false and no other company named, and the command refuses them alike; HR reads false; General Manager, Accounts, Store Manager, Team lead and Field engineer are refused both lists, the six agents and the platform's principal the night's. The night's command is refused to every one of them and to an Executive, and to the platform for a company outside its run; *Suspend* and *Reactivate* are refused to the platform.
7. *What is left behind,* read, not run: notices, both pushes, the hand-over of leads, new enquiries and the choice of whom to give work ask that the person is active; a voice session reads the person's rights anew at each call, and an import at the start of each run, so one under way ends its run and the next is refused.

**The tests** prove what they say. Three guards were taken out one at a time: J2 (three red), J1's query (one), the setting (one, the night of `mobile-auth.test.ts`). On `683777d47`: `person-leaves` 66 passed, `mobile-auth` and `left-sign-ins` 66, the seven unit files of leaving and People 104, copy-lint clean. The merge lost no word: all nine keys of this branch and all 1,636 of `join/two` stand in `en.json`.

**The plan** of the night's list, as `app_reader`, 116 rows: 24.3 ms the first time and 13.3 ms warm, against 11.7 ms without J1's answer. The list holds one week, so it is no finding.

**Not checked:** the journeys (`person-leaves.spec.ts` and the seed were read only: no sign-in to them in this session), so no page was seen in a browser, in light, dark or at phone width, and no axe check ran; the two pictures the builder leaves to the lead (`mark-as-left`, `home-left-sign-in`); a push to a real phone; a call that is under way with the voice assistant when the night runs; the whole suites, typecheck, build and page weights on `683777d47`, where the builder's and the lead's runs stand.
