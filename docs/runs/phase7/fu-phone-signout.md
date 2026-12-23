# Signing out a phone, from every screen

| | |
|---|---|
| Branch | `fix/fu-phone-signout` on GitHub, from `main` |
| Runs on | a seat of the push from 23-12-2026 (seats protocol v2.2) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): ending a phone's sign-in, and what stays on it |
| Usage | briefed by the lead on the PC, Opus 5.6 at high, 23-12-2026; build to the early check on seat 6, Opus 5.6 at high, 23-12-2026 |
| State | early check: points 1 and 2 on the server, point 3's rule and its question |
| Next step | the lead reads the early check and answers point 3's question, then the app's half |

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

## Review
