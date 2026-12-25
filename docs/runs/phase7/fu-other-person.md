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
