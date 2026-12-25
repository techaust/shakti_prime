# fu-other-person: a form says whose it is

**Branch:** `fix/fu-other-person`, cut from `fix/fu-two-tabs` · **Tier A** (who did it: the trail, approvals, money) · Opus 5.6 at high · two reviews

## The fault
Two people use one computer. The first has a page open. The second signs in in another tab of the same browser, so the cookie is now theirs. The first tab goes on under the first person's name, and what is saved in it is saved **as the second person**: the audit trail, an approval, a claim, a call's result. `main` has it too. Seen by seat 14 in its review of fu-two-tabs, finding 9.

## What is to be true
1. **Nothing is written, and nothing is opened that is written to the trail, for a person the page was not drawn for.** The page says whose it is with every action, the way it now says for which company (`openedFor`), and the runner refuses before the command begins. Nothing is written, no idempotency key is claimed in the other person's name, and nobody is signed out.
2. **What is read is not mixed either.** A page's own reads, its search, "Show more", the bell and its count, the realtime channel, a file, a talk and the presence belong to the person of the frame, or are not shown.
3. **The tab learns of it as it learns of the company:** at once by the same channel, when it comes back to the front, when Back brings a page as it stood, and when a save is refused. It then says who is signed in now, by name, and offers **one** way on: to go on as that person, which loads the page afresh. The first person's page and what was typed in it are covered at once and are never shown to the second under a name of theirs, nor sent.
4. **What was typed.** It belongs to the first person. The question says plainly that it was not saved and that the first person can sign in again to go on; when they do, in this or another tab, the page is as they left it as long as the tab was not loaded again. A page is never handed over with the other person's text in it.
5. **Signing out, and nobody signed in,** stays as it is: the way to sign in and back.
6. **The same person signed in again** (a new session, a password changed, the authenticator passed) is no other person: nothing is asked.

## Decide in the early check, before the frame's part
- What the page sends: the person's id is enough only if the server compares it with the session it has read itself. It gives no right to anything and it is never taken as the person. Say what a made-up, missing or old value does. Missing: refused for the BOS's own screens, as `openedFor` is; the callers outside them (the field app, the connector, webhooks, workers, `/api/v1`) are untouched.
- Whether it travels in the same value as the key and the companies, so that no action's shape changes and no page grows. The pages near their limit are named in fu-two-tabs' report; no limit in `js-budget.json` goes up.
- The place of the refusal: one, in the runner of the actions, with a scan in the tests that finds a new action which goes round it, as fu-two-tabs has for the company.
- What an answer that was on its way shows when the person changed meanwhile.

## Tests that fail without it
- On Postgres: every command a screen starts, sent by a page of person A in the session of person B: nothing written in any table, the trail empty of it, the key free for A afterwards. The same for the reads that are written to the trail.
- Journeys on two tabs of one browser, computer and phone: a half-filled form; an approval's open question; a talk; a file on its way; "Show more"; the bell; Back after the change; A comes back and goes on; the same person again.
- Each rule taken out once, to see its test fail.

## Do not touch
The sign-in itself, how long a session lasts, how many a person may have, SECURITY's rules of the second step. If one of them must change, stop and say so in the report.

## Report

### 25-12-2026, seat 12 (cloud worktree, lane 1118): the early check
Opus 5.6 at high. The server's side is built and tested; the frame's part follows. Nothing of the sign-in, the length or number of sessions, or the second step was changed.

#### The decisions
1. **What the page sends, and what it is compared with.** The id of the person the page was drawn for, taken from the frame the server drew. The server compares it with the person the session names, which it has read itself, and never takes it as who is acting: naming the second person from the first one's page gives what the second person's own page gives, no more.
   - Somebody else, a name made up, an empty one, or none at all: refused, `person_changed`. An older page (a key alone, or a key with the companies): refused the same way.
   - The same person with a new session, a new password or the code passed has the same id: nothing is asked.
2. **It travels in the value that already carries the key and the companies** (`SentWith`), so no action takes another argument than before but the ones that took none: ten that open a paper, download, dial, or decide on a spoken command. A call by `fetch` says it in the header that names the companies. Three plain forms and addresses say it in a field, `drawnFor`: the change of password, the company switch, a salary sheet's file.
3. **One place of the refusal:** `assertDrawnFor()` in `executeCommand()`, before the stored answers, the key, the transaction and the part that records refusals.
   - **The trail says nothing.** Every other refusal leaves a line under the caller's name; this one must not, since the second person tried nothing. The application's own log line of the call keeps it, with its request id.
   - Five actions do something before their command, and ask the same function first: a sign-in or a phone ended (the password is checked before, and the first person's password would count as a wrong try of the second), a call placed (the DND register is asked), a salary sheet's file made again (the file is stored first), and the company brought back into view (a cookie). The change of password and the company switch too.
   - What no page sends (the field app, the Tally connector, webhooks, workers, the voice worker) passes `callerOptions()` and is not asked.
4. **Reads: an answer says whom it was given for** (`ActionResult.person`), and `settle()`, through which the screens call the actions, hands on none that is for somebody else. So the second person's lists, search and counts are never put into the first one's page, not even under a cover, where the first would find them on coming back.
   - **An answer on its way** when the person changes: one given to the first person is theirs and is kept; one given to the second is dropped.
   - Refusing reads at the server was weighed too. It would need every one of the 299 reads to take another argument, or a change to the browser's own `fetch`; the answer that names its person needs neither.

#### Tests, seen to fail first
| Test | What it holds |
|---|---|
| `company-of-a-write.test.ts`, four new cases, Postgres | **Every command a page sends** (the reads the trail keeps, and those of no company, included), from a page of A in the session of B: `person_changed`, no event, and **every table of the database the same before and after**, the trail and the keys among them. Null, empty, made-up. The key is free for A, whose press then acts once. The answer kept in front of the table is not given. **With the rule taken out, 113 commands saved** and the rest reached their own refusals |
| `apps/web/tests/whose-page.test.ts`, 100 cases, Postgres | The answers of all 82 files of actions say whom they are for. Sixteen ways out of a page through the real actions, and the routes of a question, a talk and the live updates: refused, every table the same |
| `apps/web/src/whose-page.test.ts`, 5 cases | Reads the source: every command an action runs, every action a screen calls, every read, every place that asks who is signed in on the browser, every call by `fetch`. A new one that goes round fails, or stands in a list with why |
| `auth-actions`, `actions`, `realtime-token`, `opened-for`, `salary-sheets`, `downloads-signed-out` | A password of the first person is not tried for the second and leaves no line; the switch; the live updates' token; the file by its address |

#### Checks so far
- Postgres, web, the 23 suites whose calls changed: every case passed after the change but one, below. The suites' calls now send what a page sends (`tests/support/from-page.ts`), and expect whom the answer is for; one expected answer changed, a page of company 1 that names company 2 is told `company_changed`, as a page is since fu-two-tabs, where the bare key of before was told `forbidden`.
- Unit tests, `web`: 3,866 passed, 1 skipped. Typecheck: contracts and db pass; `web` had one error in a test, mended since, and is run again with the next commit; `domain` had errors in the new test alone, mended since.
- **The typecheck of `web`:** 8 to 9.5 minutes, 7.9 of 8.1 of them checking, 3.75 GB at a limit of 4.6 GB and 4.37 GB at 6 GB, 10.7 million instantiations. It did not run out of memory. Whether it is as slow on the untouched base was not measured.

#### What is wrong on this seat's database, by my doing
To see the test over every command fail I took the rule out, and 113 commands then saved into the shared database of the slot. The matrix fixture can no longer be cleared there (`project_cost_lines_project_fk`), and company 1 is now called "Refused brand", for which one case of `notifications.test.ts` fails. No row was edited by hand. So `company-of-a-write.test.ts` was last run whole with the four new cases **before** that; since then its helper moved to `@shakti/db/testing` and it has not run. **It needs a fresh database.**

#### Left as it is, and why
- **Signing out** from a page of the first person signs out whoever is signed in. It ends a sign-in and gives nothing away, and signing out is not to change.
- **An order's PDF by its address:** read under the rights of whoever is signed in, shown in a page of its own, and not in the trail.
- **`planCall`:** a read that may have the platform record a check of the DND register, in the platform's name.
- **`/api/v1/files/*`, the capture routes and the integrations' two routes** take the browser's sign-in too, but no page calls them.
- `sessions.last_seen_at`: a press on the first person's page counts as use of the second's session, as any press on that browser does.

### 25-12-2026, the lead: the early check, approved with seat 13's findings

The four decisions stand. **All eight findings now, before the frame's part is called done.** 1 as proposed, with the redraw of a renewed session as its test, in real tabs. 2: the three actions, and `searchKnowledge` too: what counts or pays for a person refuses first; one case compares the key-value store beside the tables. 4: `drawnFor` is a required field of the options, and every file that names `callerOptions` stands in a list with why. 8: **yes, setting up the second step says whose page it is,** as the change of password does: the second person must never confirm the first one's authenticator, nor the other way round.

One more, from the renewal: a page that is drawn anew for somebody else is never shown under the first one's typing. The frame notices it before the paint, not after.

### 25-12-2026, seat 12 (cloud worktree, lane 1118): the frame's part
**Not done yet. Open:**
1. The journeys on the phone and on the computer in the dark have not run.
2. The unit tests of `contracts` failed one case on `340902ce7`: the API document names `person_changed`, which the contracts' list of reasons did not hold. Both reasons are in the list now (`packages/contracts/src/api/common.ts`), **and nothing has run on that change**: the heavy-command lock was held by another run for the 40 minutes it waited.
3. `join/two` is not in.

Opus 5.6 at high, on `340902ce7` unless a line says otherwise. Paths are under `apps/web/src` unless they say otherwise.

#### How a tab learns of it, and what it does
- **The note:** each page of the BOS leaves the id of its person and the time the server drew it in the browser's storage (`screens/last-person.ts`), never a name, and it goes at sign-out (`shell/profile-menu.tsx:166`). The browser tells the other tabs of it at once, and a tab that heard nothing reads it when it comes back to the front, is pressed again or is brought back by Back. The newer time wins, so a slow page of the first person tells nobody that she is back. It is used in place of the `BroadcastChannel` of the company: one thing does what would need two, and it works in a browser that has no channel. It is only a reason to ask; the server's session is the truth (`signedInNow()`, which answers the name alone and extends nobody's session).
- **The cover** (`shell/other-person.tsx`) is the browser's own modal dialog. The root is marked in the same moment (`coverPage()`), before anything is asked or fetched, and the style sheet then shows nothing of the page, on the screen or on paper (`app/globals.css:47`).
- **Back, and what the first frame shows:** the page marks itself covered as it is put away (`pagehide`, `use-other-person.ts:102`), so what the browser keeps, and shows before a script of ours has run, is an empty page in the ground's colour. It lasts until `pageshow` has read the note, which asks nobody. **The probe:** as the BOS is served, Chromium keeps none of its pages (`MainResourceHasCacheControlNoStore`), so Back asks the server again. With that header taken off in the browser, to stand for one that keeps such a page, and the switch off that Playwright sets against it, Chromium brought the same page back: hidden from its first frame, covered, with the name of whoever is signed in and the typed name still in the field; with nobody changed, it was in sight at once.

#### Refused at the server
| What | Where |
|---|---|
| Every command a page sends, the reads the trail keeps among them | `packages/domain/src/command/execute.ts:203` |
| What counts, pays, asks or stores before its command: an upload begun and ended, rules drafted from a file, a question to the vault, a sign-in or phone ended, a call placed, the company brought back | `actions/support.ts:36`, used in `files.ts:66`, `:83`, `playbook.ts:217`, `knowledge.ts:190`, `sign-ins.ts:65`, `:94`, `dialling.ts:99`, `company.ts:29` |
| What reads before its command (an import begun, a salary sheet's file) | `actions/support.ts:158` |
| The set-up of the second step, its last code, a new password, the company switch | `actions/auth.ts:207`, `:233`, `:274`, `:306` |
| A question to the assistant, a talk, the live updates' token | `ask/route.ts:129`, `voice/handlers.ts:193`, `realtime/handlers.ts:146` |
| A salary sheet by its address: led to the month's page | `app/(bos)/hr/salary-sheets/[month]/file/route.ts:56` |
| A ringing call: its ticket names the person, as before this slice | `calls/ringing-route.ts:71` |

#### Dropped or covered in the browser
| What | How | Where |
|---|---|---|
| Every read by an action: "Load more", lists, sheets | its answer names its person; one for another is dropped and the page covered | `screens/settle.ts:66`, through `use-command.ts:191` |
| The search | the same | `shell/shell-palette.tsx:136` |
| The bell and its count | the same | `notifications/notification-bell.tsx:37` |
| Presence | the same; a change is a command, refused | `shell/own-presences.ts:37` |
| A file's address | the same; the tab opened for it closes again | `files/use-open-file.ts:33` |
| The ringing call's new ticket | the same | `components/calls/screen-pop.tsx:44` |
| The live updates | refused, and the frame told | `calls/realtime-channel.ts:65` |
| A page brought by a link | it says its person, and is not drawn in another's frame | `screens/opened-for.tsx:62` |
| The frame drawn anew for another (a sign-in renewed by any answer) | covered before it is painted; the tab stays its person's, and so do the forms opened in it | `PageOfProvider` in `screens/opened-for.tsx`, `shell/use-other-person.ts:129` |
| A live talk | ended, so nobody's words go into another's talk | `voice/voice-screen.tsx:132` |
| Sound and film | paused | `shell/other-person.tsx:88` |
| A press held back for ten seconds | goes, is refused, and comes back to its place | the first table |
| A file on its way | its bytes go to the store's own address; its end is refused and it can be sent again | the first table |
| "Nobody is signed in" on a covered page | waits, and does not go to sign-in | `screens/settle.ts:66` |

**Neither, and why:** signing out; an order's PDF by its address (read under the rights of whoever is signed in, on a page of its own, not in the trail); alerts of the first person that the browser still brings after the second signed in without her signing out, which are of the browser and no tab, and are as they were on `main`.

#### Seat 13's findings
| No | State |
|---|---|
| 1, high: a form opened after the redraw saves as the second person | Mended: everything in the tab names the person it was opened for (`PageOfProvider`). `opened-for.test.tsx` expects the first person now. The journey with the redraw passes |
| 2: three actions count or pay first | Mended for the three and `searchKnowledge`, by `signedInOnOwnPage()`. The suite spies the key-value store beside the tables for each of its 19 ways out of a page, and a scan finds an action that counts, pays or asks without it |
| 3: the browser's half untested | Mended: `settle()` with answers for A, for B and for nobody, a refusal for B, and signed out while covered; the provider drawn again; a page of another in the frame; 14 cases of the tab |
| 4: ways round the scan | `drawnFor` is a required field of the options, so leaving it out does not compile, and neither does `undefined` by mistake where a page's is meant: the scan lists every file outside the actions that runs a command, every file that names `callerOptions`, every one that asks who is signed in, whatever way the name came, and every call to another address. Actions reach a screen by a plain import alone. Seat 13's ways round were written into a copy again: 30 tried, 30 caught |
| 5: Prettier | Done for those files |
| 6: `docs/06-api.md` | Done, three rows |
| 7: the live updates say nothing to the frame | Mended, with a test (`calls/realtime-channel.test.ts`) |
| 8: the second step's set-up | Mended as the lead ruled, both steps, with a case on Postgres: the right code from another's page confirms nobody's app |

#### Each rule taken out once
On a copy of the sources, with tests that need no database, so that nothing could be saved. 33 rules: 32 failed their test. The 33rd, that the live updates' route asks whose page it is, still passed: it was held by the suite on Postgres alone. It has a unit case now (`realtime/handlers.test.ts`: no token for another's page nor for one that does not say, and nothing counted), which fails without the rule.

| Where | Rules taken out, each seen to fail |
|---|---|
| The command (2) | it refuses another's page; it refuses one that does not say |
| `settle()` (4) | drops another's answer; tells the frame; signed out under the cover does not lead away; nothing is sent from under the cover |
| Frame and page (5) | a frame drawn for another stays out, and covers; a page drawn for another is hidden, tells the frame, and is not put in the place of hers |
| The tab (15) | covered before the server is asked; the newer page wins; no name in the storage; hears the other tab; looks at the front, when pressed again, as its scripts arrive, and when Back brings it; kept covered for Back; asks again by itself; uncovers for its own person alone; drawn again for its person; the place without the search; nothing kept for the tab; no way on without a signal |
| What goes by itself (7) | the live updates tell the frame, say whose page, and are asked at the route; a call by `fetch` is of its person; uploads ask first; an opening says whose page; the salary sheet's address |

#### The weight
No limit was raised. Three pages were over by 0.1 to 0.2 kB on `bfbba1f30` and are within now, but only just: `/calling` has 5 bytes left, so the next thing added to the first load goes over.

| Page | On `bfbba1f30` | Now | Limit |
|---|---|---|---|
| `/calling` | 199.2 | 199.0 | 199 |
| `/customers/[accountId]` | 193.0 | 192.8 | 193 |
| `/settings/payment-terms` | 188.1 | 187.9 | 188 |
| `/converting` | 201.6 | 201.4 | 202 |

Seat 11 measured `/calling` at 198.8 without this slice. What made room: one word to the frame in place of two (`LOOK`), a refusal handed on whole, the look after a `fetch` in a file of its own (`screens/look-if-refused.ts`), and the bell's asking without its guard for a bell that is gone. `use-command.hook.test.ts` compares the whole refusal now, `ok: false` with it: two expectations changed, neither loosened.

#### Checks
| Check | On | Result |
|---|---|---|
| Typecheck of `contracts`, `db`, `domain` and `web` | `67a04bcc6` | passed |
| `next build`; `js-budget` | `e99dd80a9` | passed; 153 pages within their budgets |
| Journeys, computer in light: `other-person` and `two-tabs` | `e99dd80a9` | 30 passed (13 and 17), after the 28 sign-ins of the set-up |
| Journeys, computer in light: 21 specs of the screens this touches | `67a04bcc6` | 176 passed, after the 28 sign-ins of the set-up; 12 skipped, most of them a phone's |
| Format, copy lint | `67a04bcc6` | passed |
| `db:generate` | `67a04bcc6` | no schema change |
| Document links | `67a04bcc6` | one bad path, in `docs/runs/phase7/fu-label-files.md`; it is on `main` too, and this slice does not touch it |
| Whole lint | `340902ce7` | passed |
| Unit tests | `340902ce7` | `web` 4,166 passed, 1 skipped; `domain` 4,592 passed; `db` 249 passed; **`contracts` 391 passed, 1 failed**, mended after and not run again |
| The security suite, run by the lead, each part on a fresh database | `340902ce7` | `db` 124 files, 3,986 passed; `domain` 226 files, 4,461 passed; `web` 87 files, 1,170 passed, 3 skipped; all exit 0 |
| Journeys, computer in dark and phone | | **not run**; they need a fresh database |

From `e99dd80a9` to `340902ce7` only one unit test, one line of a suite's list and documents changed, so the build, weights and journeys above hold for `340902ce7`. The list of reasons changed after it; no command, query, action or suite did. The journeys ran with `--ignore-snapshots`: no picture was compared. None is known to change, as the cover stands in no picture; the prep makes any that is wanted of it.

#### Left for the lead
- **Seat 11's branch** is in up to its report (`244f4e518`). It has since taken in `join/two` (about 4,000 files) and goes on there. That is not in here: screens `join/two` brings are not covered by this slice until the two meet, and `whose-page.test.ts` will name each file that must say whose page it is.
- **`/calling`** stands 5 bytes under its limit.
- **The document link** in `fu-label-files.md`.

#### Where it stands
Written as the lead closed the day, 25-12-2026.
- **Done:** the code, the tests, the documents, seat 13's eight findings, each rule taken out once, the weight, the probe of Back, and the journeys on the computer in light.
- **Left, in this order:** 1. on the tip: the unit tests, typecheck and lint of `contracts`, the typechecks of what imports it, `next build` and `js-budget` (`/calling` had 5 bytes left before the two reasons were added; should it go over, the list must stay out of the first load, no limit raised); 2. on a fresh database on 54331, the journeys on `desktop-dark` and `phone`, `other-person` and `two-tabs` first, then the specs of the screens this touches; 3. `join/two`, through seat 11's branch, once that lane reports.
- **How to go on:** ask the lead for the fresh database, build, `pnpm --filter web e2e:seed`, then `pnpm --filter web exec playwright test e2e/other-person.spec.ts e2e/two-tabs.spec.ts --ignore-snapshots --project=phone`, each through `heavy.sh`. Name the specs by file path: the bare word `other-person` matches the worktree's folder and runs them all.
- **Seen and not mended:** nothing known; the mend of `contracts` waits for its proof. Not known: how it does on a phone and in the dark, where only the widths and themes that one journey sets by itself have run.
- **Which check ran on which commit:** the table "Checks" above. After `340902ce7` this file and the list of reasons have changed.

## Review

### 25-12-2026, seat 13 (cloud worktree, lane 1119): the early check
Reviewed: `8ba07a92f..9dd706ed5`, the server's side; the builder's commits after it (the cover, `DrawnFor`) are not reviewed, only looked at where a finding touches them. Run: the production build on port 3031, this seat's own database, two people in real tabs of one Chromium, every table compared before and after. **Verdict: the refusal itself holds. One high finding to mend before the frame is finished, three medium.**

#### Findings
| No | Rank | What | Evidence |
|---|---|---|---|
| 1 | **High** | A form opened after the page was drawn again saves in the second person's name, and the tab says it was not saved | run |
| 2 | **Medium** | Three actions count, and one pays a model, in the second person's name before they refuse | run (drafting), read (uploads) |
| 3 | **Medium** | The browser's half has no test: with each of its rules taken out, all 448 unit tests pass | run |
| 4 | **Medium** | The scan is gone round by ordinary ways of writing: 27 of 37 | run |
| 5 | **Low** | Seven files are not in Prettier's form, so CI's `format:check` fails | run |
| 6 | **Low** | `docs/06-api.md` tells the old header, and nothing of it for the live updates | read |
| 7 | **Low** | A refusal of the live updates' token tells the frame nothing | read |
| 8 | **Question** | Setting up the second step does not say whose page it is | read |

**1. High: a form opened after the redraw saves as the second person.** `apps/web/src/components/screens/opened-for.tsx`, `PageOfProvider`: the forms are given the person the server drew **last** (`person`), while `showPage()`, and so `settle()` and `sentNow()`, keep the person the tab was **opened for** (`mine`).
- **The page is drawn again with no one asking for it.** A session is renewed at its first use after five minutes (`auth/create-auth.ts:551`). The renewal sets the cookie, and Next then answers that action with the whole page drawn anew. So the first action of A's page, once B's session is five minutes old, brings B's frame and B's page into A's tab: 67 kB with B's name in it. Opening the profile menu is enough. Seen once after a real wait of five minutes; in the steps below the session's end was set back by six minutes in the database instead.
- **Steps:** Neha (tele-caller) has `/leads/new` open with a name typed. Rakesh (team lead) signs in on the same browser. In Neha's tab, open the profile menu: the frame names Rakesh, and "Typed By Neha" still stands in the field. Leads, Add lead, fill it, Save lead.
- **Found:** `crm.lead.create` and `crm.enquiry.take` in the trail as Rakesh, eleven tables changed, and the tab says "Someone else has signed in on this browser since you opened this page. Sign in again, then try once more."
- **Smallest fix:** give `useOpenedFor()` the person of the tab, `{ person: mine, companies }`. `opened-for.test.tsx` expects the second person of a form opened afresh, and has to expect the first. At `37de7c427` the line is the same; `usePageOf()` needs the last drawn person there, so the two want a value each.
- **The cover does not make it unnecessary:** the server cannot refuse a page that names the right person. By reading alone: a form that mounts under the cover would also keep B, and be refused when A comes back.

**2. Medium: what runs before the refusal.** The report counts five actions that do something before their command. There are three more, and `docs/07-security.md` §3.1 says there are none.
- **`draftFromVaultFile`** (`actions/playbook.ts:203`) counts a run, reads the file as the person signed in and asks the model, all before `executeCommand()`. Run with an Executive's page and a General Manager signed in: three presses made three paid calls (`ai.call`, `playbook_draft`), and the manager's own first press on their own page was answered `rate_limited`. With no draft to save the command is never reached, so the answer was `ok` and not `person_changed`.
- **`startUpload` and `finishUpload`** (`actions/files.ts:52`, `:69`) count against the second person's limit first (`withinUploadCap`).
- **Smallest fix:** `assertDrawnFor()` right after `signedIn()` in the three.
- **Why no test saw it:** `everyTable()` does not see the key-value store, where counts and spend are kept. A case that compares the store too would hold all eight.
- `searchKnowledge` is a read, and also counts and pays for the second person. It is the one read I would refuse at the server.

**3. Medium: the browser's half is untested.** Each rule was taken out in a copy, and the unit tests of the screens, the shell, Ask, voice, calls, the live updates and the routes were run. All 448 passed without:
- the line of `settle()` that drops an answer for somebody else, which decision 4 of the report rests on;
- the word it gives the frame, and the one of `noteRefusal()`;
- `mine` in `PageOfProvider` (finding 1).

The scan proves only that `settle()` is called. **Smallest fix:** one test of `settle()` with a page of A and answers for A, for B and for nobody; one of a provider drawn again.

**4. Medium: ways round the scan.** Each probe was written into a copy of `src` and `whose-page.test.ts` run. **Caught (10):** a command with `callerOptions()`, with no options, with options from a helper, in an arrow function, or with `undefined` for what the page sent; a route that imports `currentPrincipal`; a read with `.then`, or handed by name to another function; a write sent with a bare `crypto.randomUUID()`; a plain `fetch('/api/…')`. **Not caught (27):**
- **A command, 8 ways:** `executeCommand as run`; the domain imported as a namespace; a helper outside `actions/` that runs it (as `presignUpload` does today); a helper in `actions/` without `'use server'`; a `'use server'` file outside `actions/`; one written inside a page; a page that writes the trail as it is drawn; `drawnFor: undefined` after the right options.
- **A route, 5 ways:** `downloadCaller()` with a command, which is how the next file by address will be written; `signedIn()`; `currentPrincipal` as a namespace or re-exported; `auth.api.getSession()`.
- **A read, 5 ways:** the action under another name first; a dynamic import; a namespace import; a re-export; a function of one's own called `load`.
- **A write from a screen, 1 way:** a bare key in a constant called `key`. The server refuses it.
- **A call, 8 ways:** `window.fetch`; the address in a constant; a wrapper; `EventSource`; `navigator.sendBeacon`, which the test names but can never match, since it compares the whole expression; a `fetch` of a page's address; a link, and a plain form, to an address that answers by the sign-in.

The first two groups are the ones that write. **Smallest fix:** make `drawnFor` a required field of `ExecuteOptions`, so that leaving it out does not compile, and let the scan list every file that names `callerOptions`, with why. That closes all of them but `drawnFor: undefined` and the reads of who is signed in. For the calls, match the end of the expression, and list every `fetch` whose address is not a literal.

**5. Low.** `prettier --check`: `actions/dialling.ts`, `documents.ts`, `knowledge.ts`, `messaging.ts`, `salary-sheets.ts`, `support.ts`, `components/calling/call-bar.tsx`.

**6. Low.** The rows of `/ask` and `/voice/session` say "their ids with commas" and name `company_changed` alone; `/realtime/token` does not say that it needs the header or answers `person_changed`.

**7. Low.** `calls/realtime-channel.ts`, `fetchToken`: a refusal is `undefined` like any failure, so the tab asks again, at longest every five minutes, and never calls `noteRefusal()`.

**8. Question.** `beginTwoFactor` (`actions/auth.ts`) tries the password typed on A's page for whoever is signed in, which the slice prevents in three other places. The brief says not to touch the sign-in, so it is the lead's to say.

#### For the frame, before it is built further
- **What a real tab does at `9dd706ed5`:** a press is refused with the sentence, what was typed stays, and nothing else tells the person. A link pressed in A's tab shows **B's page inside A's frame**: Rakesh's list, with its Company column, under Neha's name. A form on that page is refused.
- **The answer to a link or a redraw does not say whom it was drawn for,** and passes no `settle()`. The page has to say it itself, as `DrawnFor` now begins to. A page that does not is the hole, so its scan matters as much as this one.
- **The redraw of finding 1 comes with a refused press too.** The cover must therefore hold over a frame that already names B, with A's typed text inside.
- **A read from A's page renews B's sign-in** and moves `last_seen_at`. A covered tab should ask with the quiet lookup only, as `signedInNow()` does.

#### Reads left unrefused: is it right?
Yes, but for `searchKnowledge`. I went through the scan's list of exceptions, and every read of a screen reaches `settle()`. In a real tab, a search answered for A after B had signed in was shown, and one answered for B was dropped. Beside the answer a read writes the renewal of the session, `last_seen_at`, the counts and spend above, and the notice count, which is kept under B's own key.

#### What the report left as it is
| What | Judgement |
|---|---|
| Signing out | Right. It gives nothing away, and the cover will hide the menu |
| An order's PDF by its address | Right. B's rights, a page of its own, nothing in the trail |
| `planCall` | Acceptable: a fact about a number, in the platform's name. It does break "every table the same", so say so in SECURITY |
| `/api/v1/files/*` and the others | Right: the three calls by `fetch` in the screens go elsewhere |
| `last_seen_at` | Acceptable, but the report does not say that the same renewal redraws the page (finding 1) |

#### What holds
- **The action called by hand** (the theme, B signed in): A's value, no person, null, an array of both or of B alone, an object, 200,000 characters, B with a space or in capitals, a third person, `__proto__`, a key alone, nothing, a third argument. All refused, no table changed, no trail. The wrong **types** and the long one answer `validation_failed`, not `person_changed` as the comment in `contracts/src/ids.ts` says; harmless. B's own page saves.
- **The salary sheet's address:** no person, A's, an empty one, A's before B's: sent to the month's page, no trail. No sheet exists in the seed, so a real download was not seen.
- **The routes** of a question, a talk and the live updates: 403 with `person_changed`, no table changed.
- **A question begun as A and ended with B signed in** is recorded as A and shown to A. The next one is refused.
- **The password form** pressed before its scripts arrived is sent by React once they do, with A's person: refused, nothing written. With scripts off it cannot be sent.
- **The same tab:** A signs out, B signs in, four times Back: always drawn for B, nothing of A's typing. **The same person with a new session** saves. **Signed out in another tab:** the press goes to the sign-in, nothing written.
- **Each server rule taken out once** fails a test: `executeCommand()`, the missing person, the five early asserts, the password and the switch, `toResult()`, the salary sheet, `isDrawnFor()`, `asOpenedFor()`, the live updates.

#### Suites
| Run | Exit | Result |
|---|---|---|
| `company-of-a-write.test.ts`, whole, on the new database | 0 | 414 passed |
| The 18 web suites the slice touched, `whose-page` and `two-tabs` among them | 0 | 333 passed |
| `src/whose-page.test.ts` | 0 | 5 passed |
| `next build`, which type-checks `web` with its tests (8.2 minutes) | 0 | passed |

#### Not checked
- **Back from the browser's memory:** this Chromium never brought a page back from it, not even with nobody changed, so nothing is proved either way.
- **By reading only:** a talk in a real room, a real live channel, push on a real browser, a file on its way, changed rights, a changed password.
- **Not run:** the typecheck of `domain`, `db` and `contracts`, lint, journeys and screenshots, phone width.
- `executeCommand()`'s rule was taken out against three of its four cases. The fourth, over every command, spoils the database, and the report's own run of it stands.
- The database now holds the journeys' seed and this review's tries. **The next whole run of `company-of-a-write.test.ts` wants a fresh one.**
