# Signing out a phone, from every screen

| | |
|---|---|
| Branch | `fix/fu-phone-signout` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): ending a phone's sign-in, and what stays on it |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; build on seat 6, Opus 5.6 at high, 23-12-2026 (early check, then the app's half); fix round on seat 6 and then seat 13, Opus 5.6 at high, 23-12-2026 |
| State | built, reviewed twice, corrected; waits for the owner's `checks-ok` (it adds two of the phone's functions to the tests' stand-ins, `apps/field/src/test/setup.ts`) |
| Next step | its own pull request, from `fix/fu-phone-signout`; `vs-field` stands on it |

## Brief
Three gaps around the end of a phone's sign-in, found by SR1's reviews and by fu-field-jobs. Read SR1's run file (`sr1-sessions-lockout.md`, R4 and both reviewers' second checks), fu-field-jobs' (`git show origin/fix/fu-field-jobs:docs/runs/phase7/fu-field-jobs.md`), phase 4's design §8 and API §3.1 first. **Needs:** fu-field-jobs changes the same app and merges first: take `origin/fix/fu-field-jobs` in only at the prep, and keep out of its files where you can.

1. **Sign out on the code screen reaches the office.** The refresh answers `second_factor_due` there, so `/auth/mobile/revoke` cannot be called. Let it take the phone's own live refresh token, by the same checks the refresh makes of it, and end that phone's row alone. A rotated, foreign or ended token gets the refresh's own answer and changes nothing. No code is asked to sign out.
2. **The alerts to that phone stop** with its row, by every way it ends: signed out there, signed out at the office, replaced by another person's sign-in, thirty days without use. Name each way in a table with its test.
3. **What stays on the phone.** Today every sign-out leaves records, drafts and unsent work on the phone until another person signs in. Decide by the design's own words (FLD-02, DP1, SECURITY's lines on a lost phone) and write the rule down: a person's own sign-out, a sign-out by the office, too many wrong PINs. Unsent work is never lost without the person being told; a phone the office signs out keeps nothing that names a customer once it hears so, if the design asks it. If the documents leave a real choice, build points 1 and 2, and ask with your advice.
4. **"No place was sent"** and the other words of fu-field-jobs are its own: nothing here.

**Early check:** points 1 and 2 on the server, with their tests, and point 3's rule.

**Files owned:** the revoke route and its contract, `apps/field/src/auth/session.ts` for sign-out, the push token's row, their tests; API §3.1 and SECURITY's lines.

**Do not touch:** the refresh's retry rules and the code check of SR1; the jobs' screens and drafts beyond calling what empties them.

**Review checklist:** no token of another phone or person ends anything; a sign-out with no signal, then a signal; the random run of `session-random.test.ts` with sign-outs from every state; no alert to a phone that ended; nothing secret in a log.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review or prep lane, its reviewer or prepper), not the lead. Follow `.claude/agents/slice-builder.md` (or `slice-reviewer.md`), with this file as your brief. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or a GitHub setting, delete a branch, force-push, or install a package.
- **Where:** a seat of the push from 23-12-2026 (seats protocol v2.2, `seats/readme.md` on `ops/seats`). Work only in the worktree your lane prompt names. Heavy commands go through `bash tools/integration/heavy.sh`, and so does every lint, typecheck and test while another agent runs in the VM.
- **First, check each point against the code as it is.** The points come from follow-ups noted over weeks. One that is already fixed is reported with its evidence (`file:line`, pull request) and not built again.
- **Push** after every commit, and commit at least every 20 minutes.
- **Your checks before each report:** `pnpm typecheck`; `pnpm exec eslint --max-warnings 0 <each folder you touched>`; `pnpm format:check`; the unit tests of each package you touched; `pnpm test:security` in full when you touched schema, policies, definers, commands, queries or a suite; `pnpm copy-lint` when you touched copy; `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply; `pnpm build` and `pnpm --filter web js-budget` when you touched `apps/web`; your slice's own journeys on a fresh seed when you touched a screen; `python3 tools/integration/check-doc-links.py` when you touched a document.
- **No check is weakened:** no test skipped, no limit raised, no rule turned off, unless a point of this brief names that exact change.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>", commit it as `report: fu-phone-signout <stage>` and push. The stages are `early check` (Tier A and B: schema, migrations and commands with their tests, before any screen), `done`, `fixes` and `blocked`.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call and record it under "Assumptions". **Stop triggers:** a decision that is the owner's or the client's, a missing package, a refused tool, a file another slice owns, a change to an AI agent's files (a prompt, `agent-defaults.ts`, `provider.ts`, `models.ts`, an eval set or eval script), or a point that turns out much larger than it reads. Then push `report: fu-phone-signout blocked` with the question. When only one point is stopped, build the others and say so in `done`.
- **Shared lists** (`en.json`, `nav.ts`, the command registry, the testing lists, the event catalogue) are append-only.
- **Migrations:** number yours after `main`'s last when you start; the lead or the prep renumbers them at the merge. Never cite a migration number in code.
- **Documents:** change the lines of the module documents your change makes untrue. `docs/10-status.md`, `docs/11-decisions.md` and `CHANGELOG.md` are the lead's.
- **Usage line:** record your model and effort (Opus 5.6 at high) and your seat in the header.

## Report

### 23-12-2026, seat 6: early check
Points 1 and 2 are built on the server with their tests. Point 3's rule is below, with one question for the lead. The app is unchanged, so its Sign out on the code screen does not reach the office until the next lane.

**Point 1, the sign-out by the phone's refresh token.** `POST /auth/mobile/revoke` takes, with no bearer, the refresh's own body (`refreshToken`, `deviceId`, `appVersion`). With a bearer it is as it was.
- The order is the refresh's: version gate, cap per address, JSON body, cap per phone, then the token under the row's lock. No code is asked.
- The live token ends that phone's row alone. So does the token the last rotation replaced within 120 seconds, which the refresh also takes as the phone's own: a sign-out sent while a refresh's answer was lost still counts.
- Any other token gets the refresh's answer (`refresh_reused`, `device_revoked`, `refresh_expired`) and changes no row. The refresh itself still ends the family on a reused token.
- Files: `packages/contracts/src/api/mobile-auth.ts` and `endpoints.ts`; `apps/web/src/auth/mobile-routes.ts` (`revokeByRefreshToken`) and `mobile-devices.ts` (`signOutByToken`); API §3.1 and SECURITY §2, Mobile. No migration, no new table, no list or search, so no `EXPLAIN`.

**Point 2, the alerts.** The server already stopped them in every way below: a trigger clears the token when a row ends, and `app.notice_phone_targets()` names only live rows within their 30 days. What was missing was the proof end to end. Each way is a case of "no alert reaches a phone whose sign-in ended" in `apps/web/tests/field-push.test.ts`: both of a person's phones hear a first alert, one ends, and a second alert does not go to it.

| How the sign-in ends | The case |
|---|---|
| Signed out in the app (bearer) | `signed out in the app` |
| Signed out on the code screen (refresh token) | `signed out on the code screen` |
| Signed out at the office | `signed out at the office` |
| The account changed: password, role, suspension, authenticator reset or enrolled | `the account changed: <reason>`, five cases |
| An old refresh token used again | `an old refresh token used again` |
| Another person signed in on it | `another person signed in on it` |
| Thirty days without use | `thirty days without use` |

Two cases stay open, both for the app's half:
- A sign-out with no signal never reaches the office today, so the row stays live and the alerts go on. The app must keep the ended sign-in's refresh token and send the sign-out when the signal returns.
- An alert Firebase already holds for a phone that is off or without signal can still arrive after the row ends, since the BOS sets no lifetime on it. It holds a fixed sentence and ids, no name. The app can drop its Firebase token at sign-out.

**Point 3, what stays on the phone.** What the documents say:
- SECURITY §2, Mobile: "when another person signs in on the same phone, the records pulled for the earlier one are deleted before the first sync, and the earlier person's unsent commands stay on the phone, unseen by the other, and are sent only under their own sign-in."
- ADR 0012: "nothing is discarded without the engineer seeing it", and "An engineer offline longer than the refresh window signs in again before pushing; local data stays on the device until then."
- PRD FLD-02: "a device offline for 5 days [...] syncs without data loss or duplicate movements."
- INCIDENTS §20: "a sign-out with work waiting keeps that work on the phone for the same person's next sign-in".
- INCIDENTS §19, a lost phone: "changes and photos the phone had not sent never reach the office", and until the phone's next call "whoever knows the PIN can still read what was pulled onto it".
- I found no line in DP1's run files on the phone's own store.

| Ending | Unsent changes, photos, signatures | Records pulled from the office | Drafts |
|---|---|---|---|
| The person's own sign-out | stay, for their next sign-in | **not settled** | fu-field-jobs' rule: named to the person first |
| Signed out by the office | stay (ADR 0012); **a lost phone is not settled** | **not settled** | **not settled** |
| Too many wrong PINs | stay | **not settled** | **not settled** |

The left column is the documents' rule. The rest is a real choice: they delete pulled records only when another person signs in, and no line asks a phone the office signed out to empty itself. Nothing is built for it.

**Question for the lead (the owner's, if you judge it so):** what leaves the phone at a sign-out?
- My advice: the pulled records leave at every sign-out, all three ways, as soon as the app hears of it. A new sign-in needs the office anyway, so the first sync brings them back; the cost is one full pull. Unsent work stays in all three. Drafts stay too where the person was not asked (the office, wrong PINs), since they are work the office has never seen.
- The choice inside it: unsent work and drafts can name a customer. For a phone reported lost, the office could be given a second action, "Sign out and empty", which removes them as well and says so first. I advise that as a slice of its own, since the same sign-out also serves an engineer who still has the phone.

**Assumptions**
- The brief says a wrong token "changes nothing", while SECURITY has the refresh end the family on a reused one. I followed the brief for the sign-out alone. The try is audited as `auth.mobile.sign_out`, denied, with `refresh_reused`, because the audit page words `auth.mobile.refresh_reused` as a phone signed out.
- The caps are the refresh's numbers under keys of their own (120 per address, 10 per phone, in 15 minutes).
- A bearer and a refresh token together are refused as `validation_failed`. Neither gives `unauthorized`, as before.
- A suspended person can still sign their phone out.

**Tests added: 21.**
- `apps/web/tests/mobile-auth.test.ts`, 9: eight in "a phone signed out by its own refresh token" (from the code screen with no code; tokens that are not the phone's own; the next person on a shared phone; a lost answer; a refresh sent at the same moment; a suspended person; refused shapes and an old app; the cap per phone and no key pair) and the 415 case. The file's last test looks for these tokens and their hashes in the logs and the audit trail too.
- `apps/web/tests/field-push.test.ts`, 12: the eleven ways above, and a refused sign-out that stops nobody's alerts.

**Checks, on the seat, all through the lock**
- `pnpm test:security` in full: db 110 files, 3,555 passed; domain 180 files, 2,743 passed; web 70 files, 800 passed and 3 skipped (the web suite's `skipIf(!realOcr)` cases need the real text reader; none is in a file of this slice).
- Unit tests: `@shakti/contracts` 32 files, 378 passed; `web` 230 files, 1,757 passed, 1 skipped.
- `pnpm typecheck`: 12 of 12. `pnpm build`: passed. `js-budget`: "Every page is within its budget (137 pages)". `pnpm format:check`: clean.
- `eslint --max-warnings 0` on `apps/web/src/auth`, the two suites and `packages/contracts/src/api`: clean.
- `check-doc-links.py`: "bad 1", this run file, which no document links to yet. It said the same before my changes; the link is the lead's to add.

**Not verified:** the whole-repository `pnpm lint`; any journey (no screen changed); the cap per address, which no test drives to its limit; the app against the new body, which is the next lane's, with the offline sign-out and the random run with sign-outs from every state. No skill was loaded: the brief names none.

### 23-12-2026, seat 6: done
The app's half is built, on the lead's decision for point 3. No package was needed: `expo-notifications` drops the Firebase token itself (`unregisterForNotificationsAsync`).

**What a sign-out does on the phone now**
- **Sign out is at once, from every screen.** The phone signs out first and then tells the office with its refresh token, so it needs no bearer and no code, and the person never waits for the office.
- **With no signal** the ended sign-in's refresh token and its end wait in the secure store alone (`shakti.owed_sign_out`). The sign-out goes when the sign-in screen shows (at once, every 30 seconds with no signal, back on the screen), at the app's next start, and before the next person's sign-in. It is forgotten on the office's answer, on that next sign-in, or at the token's own end.
- **The owed token is written before anything is removed**, so an app closed at any step goes on from there at its next start.
- **A refresh answered after the sign-out** puts its newer token in the old one's place, since the office holds the newer one by then.
- **Too many wrong PINs** tell the office as well. Before, the phone signed out here and its row stayed live.
- **The pulled records** leave at every sign-out, with the place reached in the office's changes, so the next sign-in pulls everything again. A sync still on its way writes nothing into the emptied store, and an answer that comes after the sign-in ended is dropped.
- **Unsent changes, photos and signatures** stay in all three ways, unseen by another person and sent only under their own person's sign-in.
- **The Firebase token** is dropped at the sign-out, and tried again until Firebase has heard. The phone never fetches a token for another person before that.

**Files:** `apps/field/src/auth/session.ts`, `api.ts`, `token-store.ts`, `signed-out-work.ts` (new), `src/sync/engine.ts` (`forgetRecords`), `src/sync/loop.ts` (its outcome type), `src/push/alerts.ts` and `alerts-context.tsx`, `app/_layout.tsx`. The rule is in SECURITY §2 (Mobile), INCIDENTS §19 and §20, phase 4's design §7.4 and the ASVS row 8.2.3.

**Tests added: 24 in the app**
- `src/auth/owed-sign-out.test.ts` (11): no signal and then a signal; the app closed at every write of a sign-out, each with the signal there, gone and the answer lost; which answers settle it; the token's end; the next person's sign-in, with a slow office too; the three ways.
- `src/auth/signed-out-work.test.tsx` (12): what leaves and what stays for each of the three ways, with someone else signing in between; no signal; the app closed; the retries; a sync on its way; the Firebase token four ways.
- `src/auth/session.test.ts` (1 new, 4 changed): an answer after the sign-in ended is dropped. The changed cases follow the new order: two on what is sent, two on what crosses a sign-out.
- `src/screens/screens.test.tsx` (1 changed): the sign-out is held at the store, since it no longer waits for a refresh.
- **The random run** now closes the app at any moment, starts it again and signs out by the refresh token, with three new promises: the office hears of every sign-out, it never ends a sign-in the phone still holds, and no token is left on a phone signed out.

**What the random run found.** Two defects of the sign-out, both fixed, each with its own case:
- A refresh begun while the store was being emptied left its new token on the phone, so the next start showed the unlock screen (seed 516).
- A fingerprint read as the last wrong PIN signed the phone out opened the app again.

After the fixes, seeds 1 to 70,000 pass.

**Planted faults.** I put seven faults back one at a time. What found each:

| Fault put back | Seeds that found it | The direct test, seen to fail on it |
|---|---|---|
| A code due opens the code screen on a locked phone | 6 and many more | SR1's "stays locked when the code is found due after five minutes away" |
| An access token that ran out on its way signs the phone out | 5 in 70,000 (10675, 45042, 46433, 48111, 62945) | "refreshes again, signing nobody out", both orders |
| The unlock screen shown after the sign-in ended | 22441, 29599 | SR1's "shows the sign-in screen, never the unlock" |
| A refresh allowed while the phone signs out | 516 and many more | "lets no call use the token while the store is being emptied" |
| The app may open while the phone signs out | none in 70,000 on the days as now played; 14561 on the days before their last change | "is not undone by a fingerprint read as the last wrong PIN signs the phone out" |
| The token owed only after the store is emptied | none | "goes on after the app was closed at any step of it" |
| The next start ignores a sign-out under way | none | the same |

So every guard is needed, and each has a reachable order. The run plays five of the faults' seeds every time. SR1's seed for a Sign out still waiting for the office is gone, because a sign-out no longer waits; its order keeps its case in `session.test.ts`.

**For the prep, when it takes `main` in** (fu-field-jobs is there now, #449; I did not take it). A trial merge conflicts in `src/sync/engine.ts` alone, in three places:
- `syncOnce()`: keep both lines at each of the two places (`emptiedAtStart` and `settleDrafts`; `writePulled(...)` and `sweepDrafts`).
- `claim()`: keep `emptyRecords(database)`. The call of `forgetDrafts` before it needs a decision. A sign-out now leaves the store with no owner, so `claim()` no longer sees who was there before, and drafts stay for their person in all three ways, unseen by others. That is the decision for the office and the wrong PINs.
- For the person's own Sign out, `settings.unsaved` says the work "is lost if someone else signs in on this phone before you do", which is then no longer true. I advise that the drafts stay there too, `claim()` stops calling `forgetDrafts`, and the sentence says the work stays on the phone until they sign in again.

**Known limits**
- The app sends nothing while it is closed: a sign-out with no signal reaches the office when the app is next opened. Until then the phone's row stays live, but no alert reaches the phone once its Firebase token is dropped.
- A phone whose last refresh was answered more than 120 seconds before, with the answer lost, holds a replaced token. By the brief, its sign-out ends nothing, so the row shows as signed in until someone signs in on the phone, the office signs it out or 30 days pass. Letting the token replaced last end its own row at any age would close this. I advise it, as a change to the brief's rule.
- A change waiting for the person's choice keeps the office's version beside it, which can name a customer. It is part of the unsent work, so it stays.

**Assumptions**
- A sign-in waits 10 seconds at most for the sign-out before it, and then goes ahead. One that arrives later ends nothing, since the office took the new sign-in.
- When the same person signs in again before the Firebase token could be dropped, it is kept: the alerts are theirs.
- `giveCode()` and the refresh (SR1's) changed only in what they do with an answer that comes after a sign-out.

**Checks, on the seat, all through the lock**
- Field app: 29 suites, 209 passed; typecheck clean.
- Whole-repository `pnpm lint` and `pnpm format:check`: clean. `check-doc-links.py`: "bad 1", this run file alone, which no document links to yet, as at the early check.
- The security suite, `pnpm build` and `js-budget` were not run again: nothing outside `apps/field` and `docs` changed since the early check, where all three passed.

**Not verified:** the app on a real phone, and the token dropped at a real Firebase project (none exists yet; the tests use a stand-in). No journey was run: no web screen changed. No skill was loaded: the brief names none.

### 23-12-2026, the lead's answer on the drafts (seat 9's finding 2)

**Drafts stay in all three ways, unseen by anybody else, and at most 30 days after the sign-out.** So `forgetDrafts()` leaves `claim()`; a draft whose person has not signed in again on this phone for 30 days is removed with what hangs from it (its photos, a signature), at the app's start or a sync, and the person who comes back later is told that a form was not kept. `settings.unsaved` says what is true: it stays for this person's next sign-in on this phone, 30 days at most. The two tests of `main` change with it. In `syncOnce()` `emptiedAtStart` comes before the wait for the drafts, and `writePulled()` before `sweepDrafts()`, as seat 9 found. Take `main` in (it holds fu-field-jobs) at the start of the fix round, so that the case through the real layout (finding 5) can use `open-app.tsx`.

### 23-12-2026, seat 13: fixes
Every finding of both reviews and the lead's answer on the drafts are built, each with a test seen to fail with its fix taken out.

Seat 6 wrote most of it (`de6368e55` to `a34fa66ee`, with `main` up to #454 taken in) and went silent before its report. This lane compared the copied review with `review/fu-phone-signout-2` (word for word the same), read seat 6's code as a reviewer, took each fix out in turn, and built what was missing. Opus 5.6 at high, in the seat's VM.

**Every finding, its fix and its test**

| Finding | Where | The test that fails without it |
|---|---|---|
| Seat 13, 1: a sign-out with a token replaced long ago | `mobile-tokens.ts` `refreshTokenLedTo`, `mobile-devices.ts` `classify`, `mobile-routes.ts` `SIGN_OUT_ROTATIONS`; SECURITY §2, API §3.1 | `mobile-auth.test.ts`: "with its own token replaced long ago ends the phone..."; "follows a replaced token as far as one phone can refresh in 30 days..."; with any token ending the phone, five cases |
| Seat 13, 2: alerts after a sign-out with no signal | SECURITY §2 | a document line |
| Seat 13, 3: the cap by how an id is spelled | `mobile-routes.ts` `phoneKey` | "counts one phone once however its id is spelled...", for each of the three routes |
| Seat 13, 4: the deadlock | `mobile-devices.ts` `classify`, no lock on the holder for a sign-out | "never blocks two phones that send each other's tokens at once" |
| Seat 13, 5: three corrections | SECURITY §2, API §3.1, the comment of `revokeByRefreshToken` | document lines |
| Seat 13, 6: every way a sign-in ends | `field-push.test.ts`: the real commands for the role change, the suspension and the authenticator reset, and the three ways that were missing | with the trigger and the definer's checks taken out of the database, 14 of the 16 cases fail. The suspension stays quiet, since a suspended person is sent no notice at all; the last is a refused sign-out |
| Seat 13, 7: two guards with no test | `mobile-auth.test.ts` | "waits for the same person's new sign-in under way..."; "is capped per address..." |
| Seat 9, 1: work kept for nobody | `session.ts` (the id from the sign-in's own answer), `_layout.tsx`, `engine.ts` (no engine without an owner) | "knows whose work it is with no signal since the sign-in..."; "keeps work made before the office has once answered under its person..."; "keeps no work for nobody..." |
| Seat 9, 2, with the lead's answer: drafts wait 30 days | `capture/draft-people.ts` (new), `drafts.ts`, `engine.ts`, `not-kept.tsx`, `en.json` | `draft-people.test.ts`, `unsaved-work.test.tsx`, `signed-out-work.test.tsx` (nine faults, below) |
| Seat 9, 3: closed as a refresh crossed the sign-out | `session.ts` `start()` | "goes on at the next start with the token the phone holds..." |
| Seat 9, 4: closed while the store was emptied | `session.ts` `start()` | "leaves nothing of the person on a phone closed at any step..." |
| Seat 9, 5: does the app do the work | (tests only) | `sign-out-app.test.tsx`, "empties the phone from the sign-in screen..."; "goes on trying until the records are off the phone" |
| Seat 9, 6: a push's late yes | `session.ts` `withBearer`, `sync-context.tsx` | "settles a push the office took as the person signed out" |
| Seat 9, 7: the token gone before the sign-out was written down | `session.ts` `keepRefreshToken()` | "is written down before a newer token that crossed it is taken away" |
| Seat 9, 8: rows of photos the office has | `engine.ts` `emptyRecords()` | "leave with the records, but for one a command or an unsaved form still names" |
| Seat 9, 9: a full phone | `session.ts` `keepOwed()` | "goes on when the phone cannot write it down..." |
| Seat 9, 10: a clock put right | `session.ts` `tellOffice()` | "is sent once the clock has been put right by years..." |
| Seat 9, 11: alerts in the tray | `alerts.ts` `clearShownAlerts()` | "takes down the alerts the phone still shows" |
| Seat 9, 12: what the random run counts | `test/phone-days.ts` | the wrong PINs' fault is now found by the run (seed 4225) |

Seat 9's three faults that nothing caught (6, 9 and 10) each have a case too: "never gives a call made before a sign-in the next person's token", "leaves no newer token kept once the phone was already emptied", "ends the access token too".

**What this lane found in the code as pushed, and changed**
- **The seeds of old defects no longer found them.** `session-random.test.ts` plays a list of seeds "that failed before". The session now writes the person's id at the sign-in, which moves the days, so four of the five seeds passed with their defect put back. The list was found again, one defect at a time, and now holds nine: the five orders of before and four of the sign-out.
- **Three guards had no test:** where a sync reads that the store was emptied (it must be before it waits for the drafts, as seat 9 said), the look at whose jobs left coming after the last pull, and the signed-in person's drafts staying when another person's are old. Each has one.
- **A sign-out counts as closing the app:** only the random run saw this guard, and with the moved days not in CI's range. It has its own case: without it, a slow opening of the person signed out opens the app for the next one with no PIN.
- **Taken out:** a write of the person's date at every sync. Nothing depended on it, since the sign-out writes the date.
- **The sentence `settings.unsaved`** read as if the work stayed only on a condition. It now says: "This phone keeps it for you for 30 days after you sign out, and nobody else can see it."

**The drafts, one fault at a time** (each seen to fail): never dropped; not dated at the sign-out; the person not told; read by another person; the signed-in person's dropped; the signature left behind; never looked at by a sync; never looked at by the sign-in screen; kept in the app's memory.

**The random run, on the final code:** seeds 1 to 140,000 pass. Faults put back, over seeds 1 to 20,000 unless named:

| Fault | Seeds that find it | A direct case too |
|---|---|---|
| The PIN left by a sign-out | 8,108 | yes |
| The id not kept at the sign-in | 7,724 | yes |
| A code due opens the code screen on a locked phone | 373 | yes |
| A refresh allowed while the phone signs out | 42 | yes |
| The next start leaves what a closed sign-out left (seat 9, 4) | 22 | yes |
| The unlock screen shown after the sign-in ended | 2 | yes |
| A sign-out not counted as closing the app | 2 | yes, new |
| An access token that ran out on its way signs the phone out | 7 in 1 to 140,000 | yes, both orders |
| Wrong PINs do not tell the office | 1 | yes |
| A newer owed token forgotten with the older one's answer | 1 | yes |
| Ten more: seat 9's findings 3 (two ways) and 7, its faults 1, 4, 6, 9, 10 and 11, and the app opening while it signs out | none | yes, every one |

The run plays no full phone and no wrong clock, so findings 9 and 10 rest on their direct cases.

**Decisions**
- **How far a sign-out follows an old token:** 28,800 rotations, the most the refresh's cap lets one phone make in 30 days. By the brief, a token of another phone, person or sign-in still changes nothing.
- **An owed sign-out past its 30 days by the clock** is still sent until the office gives any answer, so it also waits for a signal.
- **The 30 days of a draft** run from when the app heard of the sign-out, on the phone's clock, and from the day the clock was put back. The drafts go at the app's next start or sync after that, since a closed app does nothing.
- **Work already on a phone under an email** as its owner would not be found under the id. No phone has the app yet, so nothing moves it.

**Checks, on the seat, all through the lock, on the final code (`6976f41af`)**
- The security suite in full on a fresh database (54336), one package after another: db 111 files, 3,588 passed; domain 180 files, 2,778 passed; web 71 files, 826 passed and 3 skipped (the real text reader's).
- Unit tests: field 38 suites, 300 passed; contracts 32 files, 378 passed; web 235 files, 1,925 passed and 1 skipped.
- `pnpm typecheck` (12 of 12), `pnpm lint` (whole repository), `pnpm format:check`, `pnpm copy-lint`, `pnpm build` and `js-budget` ("Every page is within its budget (137 pages)"): exit 0 each.
- `check-doc-links.py`: exit 1, "bad 1", this run file alone, which no document links to yet, as at the early check. The link is the lead's to add.
- No migration, table, list or search, so no `EXPLAIN`.
- Of the tests, this round added 29 in the field app (26 by seat 6, 3 here), 7 in `mobile-auth.test.ts` and 4 ways in `field-push.test.ts`.

**For the prep:** a trial merge with `origin/main` at `809114a64` has no conflict (`git merge-tree`, exit 0). `main` has changed nothing in `apps/field` since #454; SECURITY and phase 4's design are changed on both sides and join by themselves.

**Not verified:** a real phone and a real Firebase project; no journey (no web screen changed). No skill was loaded: the brief names none.

## Review

### 23-12-2026, seat 13: first Tier A review (the office's side)
**Verdict: no critical or high finding, so nothing blocks the merge.** One medium finding should be fixed before the merge all the same: it is a step back from `main` in what a sign-out does about a stolen token, and SECURITY says the opposite of it. Six low ones follow, most of them a line each. Opus 5.6 at high, on commit `04174808c`. The other review was not read.

| # | Severity | Where | What is wrong | What happens | Fix |
|---|---|---|---|---|---|
| 1 | Medium, confirmed *(ran)* | `apps/web/src/auth/mobile-devices.ts:365` (`signOutByToken`), `apps/field/src/auth/session.ts:61` and `:255`; SECURITY §2, Mobile, "nobody holds a token for it" | A sign-out with a refresh token that was replaced over 120 seconds ago ends nothing, and the phone then forgets it. On `main` the app signed out with its bearer, or refreshed first, and both ended the row | A copied refresh token is used once at minute 3; the person signs out at minute 8. The phone is told `refresh_reused` and shows the sign-in page. The office's row stays live, the copy's holder reads `/me` (200) and refreshes (200), and can go on doing so. By the live bearer, or by a refresh with the same old token, the row ended and both calls got 401. The only trace is one refused "Signed out of the field app" | End the phone's row when the token sent is an ancestor of the live one. Each token is made from the one before (`nextRefreshToken`), so the office can walk forward from the token sent to the live hash. I tried the walk: it reached the live token after 4 rotations in 4 steps, never reached it from another phone's token, and took 10 ms for 2,880 steps (30 days). It needs a limit on its steps, keeps the brief's rule that no other phone or person is touched, and closes the known limit of the lost answer too. Failing that, correct the sentence in SECURITY |
| 2 | Low, confirmed *(read; how Firebase delivers was not tried)* | SECURITY §2, Mobile, "so an alert Firebase still holds for it never arrives" | Not so for a sign-out with no signal: neither the office nor Firebase has heard, and the app sends nothing while closed | The person signs out with no signal and closes the app. Until it is next opened with a signal, the row is live and the Firebase token valid, so held and new alerts still show on the phone (a fixed sentence, no name) | Say so beside "the app sends nothing while it is closed" |
| 3 | Low, confirmed *(ran)* | `apps/web/src/auth/mobile-routes.ts:636` | The cap per phone counts the id as it was written, and the contract takes capitals | One phone's id in 40 spellings: 40 of 40 calls passed a cap of 10, and wrote 40 refused rows against its person. The cap per address still holds (429 at call 121). The refresh and the second factor count the same way, as on `main` | `body.deviceId.toLowerCase()` in the key, in all three |
| 4 | Low, confirmed *(ran)* | `apps/web/src/auth/mobile-devices.ts:234` (the holder's `for update`) | A sign-out locks the row of the token's holder too, though it changes nothing there | Two phones sending each other's live tokens at once: 58 of 60 rounds ended in a database deadlock, a 500 and an error line for Sentry. Both phones stayed signed in. The refresh has the same order on `main` | No lock on the holder when `reused` is `leave` |
| 5 | Low, confirmed *(ran)* | SECURITY §2, Mobile; API §3.1; the comment at `mobile-routes.ts:604` | Three small gaps. The caps list leaves out the sign-out's. The known limit on a learnt installation id leaves out that a stranger can use up the sign-out's cap: after ten such calls the phone's own sign-out got 429, and the app tries again later. "Audited when it belongs to someone" is not what happens: a made-up token with a live phone's id is recorded against that phone's person | A reader of the audit trail takes a stranger's call for the person's own | Three short corrections |
| 6 | Low, confirmed *(ran)* | `apps/web/tests/field-push.test.ts:452` | The five "account changed" cases all call the auth store. A role change, a suspension and an authenticator reset really go through `signOutPhones` as `app_user`. Three more ways are not in the table: the person's own phone from Settings › Profile (`profile.phone.sign_out`), a change to a role's permissions, and a refresh by someone who may no longer act | Nothing today: each sets `revoked_at`, and I saw the last one leave no token. The table says "every way" and is not | Use the real commands for the three, and add the three ways |
| 7 | Low, confirmed *(ran)* | `apps/web/tests/mobile-auth.test.ts`, "a phone signed out by its own refresh token" | Two guards have no test that fails without them: the row lock and the cap per address | With the lock taken out, all 53 tests of the file pass, yet a late sign-out ended the same person's new sign-in in 15 of 60 rounds. With the lock it never did. With the address cap taken out the block's 8 tests pass | A case of a sign-out beside the same person's new sign-in, repeated, and one that drives the address cap to its limit |

**Races, run against the real routes with concurrent calls**

| Race | Rounds | Outcome |
|---|---|---|
| Two sign-outs and three refreshes with one token | 60 | The row always ended as `signed_out` and one sign-out always got 200. 63 refreshes were answered with a new pair first, and both tokens of every such pair were refused afterwards |
| Sign-out and another person's sign-in on the phone | 60 | The next person was always signed in, the first always out |
| Sign-out and the same person's new sign-in | 60 | The new sign-in always stood |
| Sign-out and the authenticator code | 6 | Always ended, also when the code was accepted first |
| Sign-out, a new push token, and the office or a password change | 40 | One of them ended the row, and no push token was ever left |

**Checked and sound**
- **Whose row ends:** another phone's token, another person's on the same phone, a made-up one, one past its 30 days and one of a phone already signed out end nothing. A second phone of the same person stays signed in. A token replaced within 120 seconds ends its own row.
- **Logs and the audit trail:** with the database made to fail during a sign-out, the log line held no token, and no hash of the BOS's own making: the query's values are redacted. (My first planted error printed the hash in its own text, which no real error does.) The whole audit row holds ids, address, app and code; no token, hash or name.
- **Alerts:** the trigger and the definer each stop them alone. With both taken out, the 10 ways that end a row fail; with the expiry check taken out, the thirty days fails. All were put back and compared.
- **The other tests bite:** ending on a wrong token, dropping the 120 seconds, the expiry or the phone's id from the update, and leaving out the audit row each fail at least one case.
- **The caps:** 120 per address and 10 per phone, with `Retry-After`; the sign-out's are apart from the refresh's.
- **SECURITY against the app's code (read):** the order of a sign-out, where the owed token waits, when it is sent, what leaves the phone and what stays, and the Firebase token kept from the next person are as written, apart from 1, 2 and 5. INCIDENTS §19 and §20, phase 4 §7.4 and the ASVS row agree with it.
- No migration, new table, new command, copy or web screen, so those checks do not apply.

**Runs, through the lock:** `mobile-auth.test.ts` and `field-push.test.ts`, 75 passed; the field app, 29 suites, 209 passed; the web security suite, 799 passed, 3 skipped (the text reader's) and 1 failed. The one that failed is `orchestrator-scan.test.ts`, "hands on from the start when its time is spent before any project". It expects a project in company 1, and I ran the web suite without the db and domain suites before it: this database holds projects in company 4 alone, where the scan stopped. This slice changes nothing there, and the builder's full run passed it. I did not run it again in the full order

**Not run:** the db and domain security suites (the builder ran them in full at the early check, and only `apps/field` and `docs` changed since); any journey (I read `field-phones.spec.ts`, the one that signs a phone out; no web screen changed); lint, typecheck and build; a real phone or Firebase. The app's half was read for the documents, not probed.

**For the prep:** the branch is behind `main` (fu-field-jobs and fu-finance-speed). A trial merge conflicts in `apps/field/src/sync/engine.ts` alone, as the builder says. SECURITY's list of what stays on the phone does not name drafts, which `main` now has: add them once the prep has settled their rule.

### 23-12-2026, seat 9, second review: the phone's side
**Verdict:** one high finding, to fix before the merge; its cause is older than this slice, but it breaks the slice's own rule. The join with `main` (finding 2) needs the lead's word before the prep. The sign-out itself held: in 54,000 random days on seeds of my own, none of the run's own promises broke.

I did not read the other review. Every finding below comes from a test I ran, now deleted, unless it says "read".

#### Findings
| # | Rank | Where | What happens | Fix |
|---|---|---|---|---|
| 1 | **High**, confirmed; in `main` too | `apps/field/src/auth/session.ts:462`, `apps/field/app/_layout.tsx:125`, `src/sync/engine.ts:370` | A person signs in and the signal goes before they choose the PIN. The app opens with no person known, so everything they record is kept under an empty owner, for as long as the app stays open. **Lost:** after a lock and an unlock with signal, the work is no longer theirs; it is counted as "made by someone else" and never sent. **Sent as another's:** when the next person signs in the same way, they see it as their own waiting change, and it goes to the office under their sign-in. SECURITY §2 says it is "sent only under their own sign-in". | Do not open the app for the first time after a sign-in until `/me` has answered (a sign-in needs signal anyway), or keep the person's own id from the sign-in's answer as the owner. Refuse to keep work with no owner. A case for each half. |
| 2 | **Medium**, confirmed on a trial merge | `src/sync/engine.ts:537` with `main`'s `src/sync/engine.ts:498` | Drafts: see "The join with `main`" below. They stay on the phone for good, while the screen says they are lost when someone else signs in. | The lead decides; my advice is below. |
| 3 | **Medium**, confirmed | `session.ts:499` | `start()` takes a sign-out as under way only when the owed token equals the one held. When a refresh's answer crosses the sign-out, the store holds the new token beside the owed old one. An app closed at that moment starts signed in: the PIN opens it, and the sign-out is forgotten. When the store does not finish its writes in the order asked, it can also ask for a **new** PIN, and any PIN then opens it as the person who signed out. The window is a few milliseconds. | A sign-in forgets the owed sign-out before it keeps its token, so a token beside an owed sign-out always means one under way. Test `owed !== null`, put the held token in the owed one's place, then clear. I tried it: both cases gone; the auth and screen tests and CI's seeds pass. |
| 4 | **Medium**, confirmed | `session.ts:499`, `token-store.ts:187` | An app closed while `clear()` runs starts signed out, and the rest is never cleared: the person's name, email, id, the PIN's hash and the alert token stay until the next sign-in. This holds for all three ways. ASVS 8.2.3 and SECURITY say otherwise. | `start()` clears whenever it finds no refresh token. The same trial closed it. |
| 5 | **Medium**, confirmed | `app/_layout.tsx`, `SignedOut` | No test sees that the app does the signed-out work. With the line `useSignedOutWork(phoneDatabase())` deleted, the auth, push, sync and screen tests all pass, and a phone would keep every record. Hiding a failed emptying in `signed-out-work.ts` is not seen either. | A case through the real layout. `main`'s `src/test/open-app.tsx` can do it, so it fits the prep. |
| 6 | Low, confirmed | `session.ts:407` | A push the office took as the person signed out: its yes is dropped, so the change stays on the phone as unsent, and with it a customer's signature it carries (read). The same person's next sign-in clears it (the office answered "replayed", one effect). If that is over 7 days later, the office has forgotten the key and runs it as new (read, not run). If they never return, it stays. | Let a push's yes through: it touches only that person's own outbox rows. Keep the guard for `/me` and the alert token, which need it. |
| 7 | Low, confirmed | `session.ts`, `keepRefreshToken()` | The same crossing as finding 3, one step later: `forgetRefreshToken()` can remove the token before the sign-out has written it down. An app closed there is signed out, and the office is never told. My trial for 3 does not close this. | Let the sign-out's own `clear()` remove the token, or wait for the sign-out to finish before this check. |
| 8 | Low, confirmed | `engine.ts:327` | The rows of photos the office already has are never deleted. After a sign-out each still holds the person's email, the place and the time. | Delete with the records every photo that has its office id and that no waiting command (or draft) names. |
| 9 | Low, confirmed | `session.ts:212` | When the phone cannot write the owed token (a full phone), Sign out throws: the person stays signed in and the button stays at "Signing out…". The fifth wrong PIN takes the same path (read). | Go on to `clear()` when that write fails. |
| 10 | Low, confirmed | `session.ts:254` | A phone whose clock was wrong and is put right by over 30 days forgets the owed sign-out without sending it once. | Send it once whatever the clock says, then forget. |
| 11 | Low, read | `src/auth/signed-out-work.ts` | Alerts already shown stay in the phone's tray after a sign-out. They hold a fixed sentence and no name. | `dismissAllNotificationsAsync()` beside the token's drop. |
| 12 | Low, confirmed | `src/test/phone-days.ts:560` | The run's promise "the office hears of every sign-out" counts only sign-outs the phone wrote down, and skips those sent with a token replaced over 120 seconds before. So it misses faults 1 and 5 below. | Count every sign-out the person made or caused, and skip only a late token the phone had no way to replace. |

#### The writes of each sign-out, and the app closed after each
I closed the app at every write of the secure store, for all three ways.

| Step | The person's own | By the office | Five wrong PINs |
|---|---|---|---|
| Before the first write | still signed in, behind the PIN | locked; the unlock hears the office's answer and signs out (read) | signed in, tries as counted |
| Wrong tries 1 to 4 | none | none | still locked, the count kept |
| `owed_sign_out` written | signed out; the office told at the next start | not written: the office knows | as the person's own |
| `refresh_token`, `refresh_token_ends`, `pin`, `pin_tries`, `person`, `user_id`, `alert_token` removed, asked for together | signed out; what was not yet removed stays (finding 4) | the same | the same |
| The office answers, `owed_sign_out` removed | sent again; `device_revoked` settles it | none | as the person's own |
| The place in the office's changes, the last sync, the records, then the owner removed from the database | done again from the start | the same | the same |
| Firebase token dropped, `alert_token_of` removed | tried again | the same | the same |

- **The database:** I made the emptying fail at its first two steps and at the store's own batch. The next try, or the next person's first sync, emptied it before anything was pulled.
- **Files:** photos waiting to be sent stay in the app's documents folder, and their rows with them. A photo's file goes once the office has it. The camera's cache copy is deleted as the photo is taken (read). The app downloads no guides and keeps no other cache (read).
- **An upload under way:** the first person's PUT ended after the next person had signed in. No `complete` went out under the next person, and the first person's next sign-in finished it with no second PUT.
- **Alerts:** a Firebase token that arrives after the sign-out is sent to nobody. An alert tapped on the sign-in screen opened Today for the next person.
- **Open screens:** in the merged app the next person starts at Today, not on the screen the first one left.

#### The join with `main` (fu-field-jobs, #449)
The only conflict is `apps/field/src/sync/engine.ts`, in three places. I merged on trial, uncommitted, and undid it.

| Place | This branch | `main` | Join |
|---|---|---|---|
| `claim()` | `:537` `emptyRecords(database)` | `:498` `forgetDrafts(database, current)` before the emptying | the lead's decision, below |
| `syncOnce()`, start | `emptiedAtStart = ...` | `settleDrafts(...)` | both, with **`emptiedAtStart` first**: after the wait for the drafts, a sign-out in between would not be noticed |
| `syncOnce()`, end | `writePulled(...)` of the last sync | `database.write(...)`, then `sweepDrafts(...)` | `writePulled(...)`, then `sweepDrafts(...)` |

- **What breaks:** a sign-out leaves the store with no owner, so `claim()` never sees who was there before. In the whole app, `forgetDrafts` was not reached with either join: the first person's draft was still on the phone after someone else signed in, for their own Sign out and the office's. Nobody else saw it, and nothing was lost.
- **What is then untrue:** `settings.unsaved` in `main`'s `messages/en.json:62` ("It is lost if someone else signs in on this phone before you do"), and the comments in `src/capture/drafts.ts:18`, `src/jobs/unsaved-work.ts:11` and `settings-screen.tsx`.
- **Two of `main`'s tests:** with `forgetDrafts` taken out of `claim()`, `unsaved-work.test.tsx:147` and `:162` fail, and the other 242 I ran pass. With it left in they should pass while the app does the opposite (read), since they never sign out.
- **My advice:** as the builder's, keep drafts in all three ways, take `forgetDrafts` out of `claim()`, change the sentence and those two tests. Add one thing: a limit, since a draft can hold a customer's name and signature and would otherwise stay for good. `main` already drops a draft 30 days after its job left; the same 30 days after a sign-out would do.
- **If the lead wants drafts to go instead:** they must go in `forgetRecords()`, not `claim()`, and the code screen's Sign out must name them first, as Settings does. Today it does not.
- **Draft safety on the way back:** the sweep does not take a sign-out's emptied store for jobs that left, because it waits for the owner and a finished sync (read, and the draft was there at the end).

#### The random run and planted faults
- **Seeds, with no fault planted:** 500001 to 506000 and 510001 to 550000 at 60 steps a day, and 900001 to 908000 at 300 steps: 54,000 days. I added promises of my own. One broke, in 6 days of the first 6,000: finding 4. The run never met finding 3, which a step-by-step test found.
- **Faults:** 18, one at a time. "Mine" is 6,000 seeds from 600001; "CI's" is `session-random.test.ts` as it is; "direct" is the auth, push, sync and screen tests.

| # | Fault | Mine | CI's | Direct |
|---|---|---|---|---|
| 1 | A late refresh token not put in the owed one's place | missed | missed | caught |
| 2 | The sign-out forgotten with no signal | caught | caught | caught |
| 3 | `clear()` takes the owed sign-out too | caught | caught | caught |
| 4 | The sign-in keeps the owed sign-out | missed | missed | caught |
| 5 | Wrong PINs do not tell the office | missed | missed | caught |
| 6 | A sign-in is not counted as a new one | missed | missed | **missed** |
| 7 | A sign-out is not counted as closing the app | caught | caught | missed |
| 8 | A newer owed token forgotten with the older one's answer | caught | caught | missed |
| 9 | The new token left after crossing a sign-out | missed | missed | **missed** |
| 10 | The access token kept in memory after a sign-out | missed | missed | **missed** |
| 11 | A yes heard after the sign-out handed on | missed | missed | caught |
| 12 | The place in the office's changes stays | not run | not run | caught |
| 13 | A late sync writes into the emptied store | not run | not run | caught |
| 14 | Unsent photos leave with the records | not run | not run | caught |
| 15 | The next person given the old Firebase token | not run | not run | caught |
| 16 | The app never runs the signed-out work | not run | not run | **missed** (finding 5) |
| 17 | `clear()` leaves the PIN | missed | missed | caught |
| 18 | A failed emptying reported as done | not run | not run | **missed** (finding 5) |

My promise on what is left in the store was off in these runs. Nothing catches 6, 9 and 10. Fault 10 deserves a case: with it, a call made after a sign-out would still carry the first person's access token.

#### What holds
- The office is told of a sign-out made with no signal, with its answer lost, or with the app closed at each write once the owed token is written, but for findings 7 and 10.
- Pulled records leave in all three ways, and a sync on its way writes nothing back.
- Unsent work with a known owner stays, is not shown to the next person, and goes under its own person, once.

#### Not checked
- **No journey was run:** this session cannot sign in to them. The slice changes no web screen, and no spec in `apps/web/e2e` runs the phone's app.
- The server's half (the route, the caps, the database) is the other review's. I read it only for the 120 seconds and ran none of its suites, nor `pnpm build`, the whole-repository lint or the typecheck of this branch.
- **Only a real phone can show:** whether Firebase really drops the token and an alert held for it; the order in which the Android store finishes writes asked for together (finding 3's worse half); what SQLite leaves in its file after rows are deleted; what the tray shows after a sign-out; and an app Android kills rather than one a test stops.

**Ran, all through the lock:** the field app's whole suite, 29 suites, 209 passed; the trial merge's jobs, sync, auth, screens, capture, push and uploads, 28 suites, 242 passed and 2 failed (above), its app code typechecked clean; my own cases and the runs above. Every planted fault, the trial fix and the trial merge are undone: `git diff` shows no code change, and the commits hold this file only.
