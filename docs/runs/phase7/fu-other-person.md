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
   - Refusing reads at the server was weighed too. It would need every one of the 330 reads to take another argument, or a change to the browser's own `fetch`; the answer that names its person needs neither.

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

## Review

### 25-12-2026, seat 13 (cloud worktree, lane 1119): the early check, in progress
Reviewed: `8ba07a92f..9dd706ed5`. Run on the production build, port 3031, this seat's own database, two people in real tabs of one Chromium.

**High 1, run: a form opened after the page was drawn again saves in the second person's name, and the tab says it was not saved.** `apps/web/src/components/screens/opened-for.tsx:36` gives the forms the person the server drew **last** (`person`), while `showPage()` two lines below, and so `settle()` and `sentNow()`, keep the person the tab was **opened for** (`mine`).
- **The server draws the page again without anybody asking for it:** a session is renewed every five minutes of use (`create-auth.ts:551`, `updateAge`), the renewal sets the cookie, and Next then answers the action with the whole page drawn anew. So the first action of a page of A once B's session is five minutes old brings B's frame and B's page into A's tab. It need not save anything: opening the profile menu is enough. What A typed stays, under B's name.
- **Steps:** Neha (tele-caller) has `/leads/new` open with a name typed. Rakesh (team lead) signs in on the same browser and works five minutes. In Neha's tab, open the profile menu: the frame now names Rakesh, "Typed By Neha" still stands in the field. Leads › Add lead, fill it, Save lead.
- **Found:** `crm.lead.create`, `crm.enquiry.take` in the trail as Rakesh, eleven tables changed, and the tab says "Someone else has signed in on this browser since you opened this page. Sign in again, then try once more."
- **Smallest fix:** `useMemo(() => ({ person: mine, companies }), [mine, companies])`, and `opened-for.test.tsx`, which now expects the second person of a form opened afresh, expects the first. The cover of the frame does not make this unnecessary: it comes after the answer, and the server cannot refuse what names the right person.
