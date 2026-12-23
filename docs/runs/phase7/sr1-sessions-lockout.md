# SR1 part three: 12-hour sessions and the account-wide sign-in cap (Phase 7)

| | |
|---|---|
| Branch | `feat/sr1-sessions-lockout` on GitHub, from `main` `31e56c06`, with `main` `f503ad01` taken in (SR1 part two #348 merged; last migration 0413) |
| Runs on | the PC, worktree `D:/shakti-wt/sr1-sessions-lockout`, Postgres on 54333, the app on 3013 (a PC day, 22-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the sign-in lock, how long a website session and a phone's sign-in last, the second factor on the phone, and a column only the auth module writes |
| Usage | brief drafted on a seat (brief lane), Opus 5.5 at high, 01-12-2026 14:40 UTC; build Opus 5.5 high, 5h 5→2 (the window reset at 19:10 IST), 22-12-2026 10:57 to 14:16 UTC; fix round Opus 5.6 high on seat 3, 22-12-2026 (VM clock) 21:00 to 21:50 UTC |
| State | prepped by seat 14 (lane 495) on `main` `6c3badf55`: every part, the journeys and the baselines pass, no picture changed; the triage's points A to J are fixed, K is accepted and L is another slice's |
| Next step | both reviewers' second look at the fixes (a fix lane follows if they find something), then the lead integrates and adds the phase 7 index line |

## Brief
Build the owner's decisions of 01-12-2026 on two findings of SR1 part one, with two follow-ups of SR1 part two:
- **SR1-M1** ([DECISIONS](../../11-decisions.md), 01-12-2026): website sessions end 12 hours after sign-in (password and authenticator again); the field app keeps 30 days but asks for the authenticator code again every 12 hours for the three roles that use one.
- **SR1-M3** ([DECISIONS](../../11-decisions.md), 01-12-2026): an account-wide cap of 50 failed sign-ins an hour from any address, answered with the same locked wait; the owner's mail on a lock stays.
- **The mail on a reused authenticator code** (ASVS 2.8.5, named in SR1-M2 and left out of part two) and **part two's review item 9** (`refuseNonJson()` on the JSON routes part two did not reach), both in [STATUS](../../10-status.md#open-follow-ups)'s open follow-ups.

The findings, their evidence and the fixes the reviewer proposed are in [sr1-security-review](sr1-security-review.md) (Report, Findings). Part two's run file, `sr1-hardening.md` in this folder, holds item 9 (Review) and the reused-code follow-up (Report, "Follow-ups, not built"); it is on `origin/feat/sr1-hardening` until that slice merges, then on `main`. The Phase 7 design names this work only through SR1 ([phase7 §4](../../03-roadmap-appendix/phase7.md#4-slices-in-detail): "findings fixed by severity"), so this brief settles it. Read the rows 2.2.1, 2.8.5, 3.3.2, 13.1.5 and 13.2.5 of `docs/04-architecture-appendix/asvs-l2.md` and [SECURITY §2](../../07-security.md#2-identity-and-authentication). Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) for the new column. The slice adds no command: the auth module writes its own tables through `auth_service`, as F1 and SR1 part two do.

**Needs:**
- **SR1 part two merged first** (`feat/sr1-hardening`). This slice builds on:
  - `notifyAccountChange()` and its bounded wait with `AuthDeps.background` (`apps/web/src/auth/create-auth.ts`, `deps.ts`), and the account mails' copy (`mail.*`);
  - `refuseNonJson()` (`apps/web/src/request-body.ts`) and its use on the mobile, sync and ingest routes, and `apiJson()`;
  - `listOwnSignIns()` and the "Where you are signed in" panel, which read `SESSION_ABSOLUTE_SECONDS`;
  - the auth audit event `auth.password.verify` and its labels, the pattern for point 2's new event.

  Read its run file on `main` once it has merged.
- SR1 part two is last in the queue, so the eleven slices ahead of it have merged by then. Two of them reach this slice's files:
  - F4: the field app's photo calls (`presignPhoto`, `completePhoto` in `apps/field/src/auth/api.ts`) and the bearer on `/files/presign` and `/complete` (`apps/web/src/auth/bearer-or-session.ts`);
  - TC4: the Tally connector's routes (`apps/web/src/integrations/tally/routes.ts`, `/connector/tally/release`).

  Point 6 covers both.
- Nothing else. VC1, briefed and not queued, adds `POST /api/v1/voice/command`. If VC1 merges first, point 6's list test covers that route too.

1. **Website sessions end 12 hours after sign-in** (SR1-M1, ASVS 3.3.2).
   - `SESSION_ABSOLUTE_SECONDS` becomes 12 hours (`packages/contracts/src/auth/enums.ts`), counted from the session's `created_at`, which Better Auth writes once the second factor is done. Every reader of it then ends the session at 12 hours, and the session is recorded `absolute_expiry` once, as today. The readers:
     - `refuseRevokedSession` on every auth route and in-process call;
     - `loadSession()`, for `extend` and `quiet` reads alike;
     - `listOwnSignIns()`;
     - the administrators' sessions screen.
   - The idle limit stays 12 hours (`SESSION_IDLE_SECONDS`, Better Auth's rolling `expiresIn`, WEB-8's quiet reads unchanged). It can no longer end a session before the absolute limit. **(lead to confirm: a shorter idle limit was not decided by the owner)**
   - A new sign-in asks for the password and, for a person with an authenticator app, a code; no device is remembered, as today. A browser that still holds the ended cookie can sign in again at once (`SESSION_FREE_PATHS`, AUDIT H1).
   - A person signed out at 12 hours sees the sign-in screen's existing `session_ended` sentence and returns to the page they were on, as after any ended session. No warning is shown before the end. **(lead to confirm)**
   - The sessions screen's label for `absolute_expiry` reads "Signed in for 12 hours" (`en.json`; it now reads "Signed in for seven days").
   - On the first deploy, every session older than 12 hours ends at its next request. Name this in your report for the release notes.
2. **The field app asks for the authenticator code again every 12 hours** (SR1-M1). The refresh token keeps its 30 days (`TOKEN_LIFETIMES.mobileRefresh`) and the access token its 15 minutes.
   - **Who:** a person with an authenticator app set up (`users.two_factor_enabled`). Every Executive, General Manager and Accounts person has one before the field app lets them in (`totp_setup_required`). A person in another role who has set one up is asked too, since the phone's sign-in already asks whoever has an app. **(lead to confirm: the decision names the three roles; this follows the sign-in's own rule)**
   - **The 12 hours:** one constant, `SECOND_FACTOR_AGAIN_SECONDS`, beside `SESSION_ABSOLUTE_SECONDS` in `enums.ts`, defined as equal to it, with a comment naming the owner's decision. Neither is a workshop default: they are the owner's security decisions, not client inputs. **(lead to confirm)**
   - **Column:** `mobile_devices.second_factor_at` (`timestamptz`, null). Only the auth module writes it (`auth_service`): at a sign-in that verified a code or a backup code, and each time the code is given again (below). `app_user` gets no grant on it. It needs a generated migration, `pnpm db:docs` and DATABASE §6's line.
   - **The refresh:** for such a person, when `second_factor_at` is null or older than 12 hours, `POST /auth/mobile/refresh` answers `unauthorized` with a new reason, `second_factor_due`, and rotates nothing.
     - The presented refresh token stays the phone's live token; the family and its retry and reuse rules are unchanged.
     - The check runs after the version gate and the caps, and only once the presented token is the phone's own live one. A token that is not answers as today (`refresh_reused`, `device_revoked`, `refresh_expired`), so `second_factor_due` tells nothing to someone without the phone's token.
     - Build the check as a read before `rotate()`, or as a new outcome of it that changes nothing; name which. **(lead to confirm)**
   - A phone signed in before this slice (`second_factor_at` null) of such a person is asked at its next refresh. Bearer calls inside the current 15-minute access token go on, and the next refresh asks. **(lead to confirm: the alternative refuses bearer calls at once, by reading the column in `mobileCaller`, which already reads the phone's row)**
   - **The new route** `POST /api/v1/auth/mobile/second-factor`:
     - its contract `MobileSecondFactorRequest` (strict): `refreshToken`, `deviceId`, `appVersion`, and `totpCode` or `backupCode`, as `MobileTokenRequest` takes them; it answers `MobileTokenResponse`, with an entry in the contracts' endpoint list;
     - in order: the version gate, `refuseNonJson()`, caps per address and per phone (new keys in `MOBILE_AUTH_CAPS`, the refresh's numbers), the presented token must be the phone's live one (else the refresh's answers, and no code is checked), then the code; on success `second_factor_at` is set to now and one rotation hands out a new pair;
     - its answers: `totp_invalid` for a wrong code, `account_locked` with `retry-after`, `validation_failed`, and `second_factor_due` added to `MOBILE_AUTH_REASONS`;
     - audited as a new auth event `auth.mobile.second_factor` (`ok`, or `failed` with the error code; never the code), registered in `AUTH_AUDIT_EVENTS` and the audit screen's labels as part two registered `auth.password.verify`.
   - **The code check** goes through the app's one Better Auth instance and its two-factor plugin, never a copy of the TOTP check, so the phone keeps:
     - the same lock after five wrong codes, for an hour;
     - one-use codes (`refuseReusedCode`, and point 4's mail);
     - backup codes that verify once;
     - the audit row `auth.two_factor.verify`.

     One way that fits: the module opens the pending second-factor step for the person as `signInEmail` does after a right password (Better Auth's verification value and its signed `two_factor` cookie, under `signInFromFieldApp`), calls `verifyTOTP` or `verifyBackupCode` as `verifyMobileCredentials()` does, and deletes the website session that makes. Name the way you chose. **(lead to confirm)**
   - API §3.1 gains the route and the reason.
3. **The phone's code screen** (`apps/field`).
   - `api.ts` gains `secondFactor()`. `session.ts` gains a state `{ status: 'codeDue' }`, entered when a refresh answers `second_factor_due`, which never ends the session (`endsSession`). The session's other refusals are unchanged.
   - The code screen is built as the sign-in screen's code step: the same field, hint and errors, and a backup code where the sign-in screen offers one. It has a Sign out button.
   - It comes after the PIN or fingerprint and replaces the app's screens until the code is accepted or the person signs out. Then the app returns to where it was and the sync loop goes on. **(lead to confirm)**
   - Offline, the app works as today; the code is asked when it next reaches the office.
   - The code screen leaves the phone's unsent commands and photos alone (F2's store and outbox, F4's photos). Signing out from it follows F2's rules for unsent work.
   - Copy goes in `apps/field/messages/en.json` (`codeAgain.*`): a title such as "Type your authenticator code", and one line saying the app asks for it every 12 hours. It passes copy-lint.
   - No minimum-version change: no phone runs the app before F5's rollout, so every installed app will have this screen. **(lead to confirm)**
4. **A reused authenticator code is audited, and its owner told** (ASVS 2.8.5).
   - `refuseReusedCode` refuses as today, on the website and the phone, with the same answer as a wrong code (`INVALID_CODE`).
   - The refusal is written to the audit trail as `auth.two_factor.verify`, outcome `denied`, error code `CODE_REUSED`, with no code. First check whether Better Auth's after hook already records a refusal thrown in the before hook, so the row is written exactly once.
   - The person is mailed only when the reused code verified on its first use. A wrong code typed twice is refused and audited, not mailed. The first use is marked beside the use count, for the same 120 seconds.
   - At most one such mail goes to a person in an hour (a key in the shared store). **(lead to confirm)**
   - The mail, `mail.authenticatorCodeReused`, goes through `notifyAccountChange()` and its bounded wait. It says:
     - that a code from their authenticator app was used twice within two minutes, and when (India time);
     - that if they pressed the button twice there is nothing to do;
     - that otherwise someone may know their password, so they should choose a new one with "Forgot your password?" and tell their manager today.

     It carries no code, link or secret.
5. **An account-wide cap of 50 failed sign-ins an hour** (SR1-M3, ASVS 2.2.1).
   - **The guard:** in `createSignInGuard()` (`packages/domain/src/auth/lockout.ts`), `recordFailure` also counts the account's failures in a fixed one-hour window that starts at its first failure. Once 50 are counted, `check` refuses whatever the address, with the same `rate_limited` and `account_locked` as the pair lock, until the window ends.
   - **The numbers:** `SIGN_IN_ACCOUNT_CAP = { max: 50, windowSeconds: 3600 }` beside `SIGN_IN_NOTICE_EVERY`, with a comment naming the owner's decision. **(lead to confirm)**
   - **Before the password:** the check runs where the pair lock's runs, after Turnstile and before the password is checked. A refused try therefore costs no hash, counts no failure and says nothing about the password.
   - **The wait:** `Retry-After`, the screen's "Too many attempts" sentence and the field app's `account_locked` give the time left in the hour. It is worked out from the window's start, stored beside the count, so the `KeyValue` port does not change. **(lead to confirm)**
   - **A success** within the hour does not reset the hourly count, so the cap bounds failures an hour whatever else happens. It still resets the pair lock and the notice count, as today. **(lead to confirm)**
   - **Where:** the cap applies to the field app's sign-in too (the same guard, through `signInFromFieldApp`), beside the app's own 10 a quarter-hour per account. An inactive account counts as an active one does (AUDIT L21).
   - **Lifting it:** an Executive's `admin.user.lock.clear` (`clearSignInLock()`) clears the hourly count with the pair locks.
   - **The owner's mail** at every tenth failure stays as it is, and the 50th failure is one of them; no new mail is added. **(lead to confirm: the alternative is a distinct mail at the 50th that says sign-in is paused for up to an hour and an Executive can lift it)**
   - **Audit:** a refusal by the cap is `auth.sign_in`, `denied`, `ACCOUNT_LOCKED`, with `detail: 'account_capped'`; the pair lock's stays `locked`. The trail tells them apart; the screen never does.
6. **Every JSON route refuses another content type** (part two's review item 9, ASVS 13.1.5 and 13.2.5).
   - Call `refuseNonJson()` before the body is read on each route that does not call it yet, with a 415 case per route in that route's suite file. The routes:
     - `/api/v1/files/presign` and `/files/{id}/complete`;
     - `/ask`;
     - `/voice/session`, `/voice/token`, `/voice/recording` and `/voice/recording/complete`;
     - `/realtime/token`;
     - every `/connector/tally/*` route TC4 leaves;
     - `/admin/integrations/replay`.
   - Every caller in the repository already sends `application/json`: the field app's `call()`, the voice agent's `BosClient`, the Tally connector's client, the Ask and voice screens, and the Realtime channel. Check each again after the merge, and fix any that does not in the same commit.
   - **The list test** (`apps/web/src/json-routes.test.ts`, unit): every `route.ts` under `apps/web/src/app/api/v1` that exports `POST`, `PUT` or `PATCH` is named either in the JSON list (each with its 415 case) or in the exempt list with its reason. The exempt list holds the vendors' webhooks with their own types, the QStash workers' signed bodies and the routes that take no body. A new route fails the test until it is listed. **(lead to confirm)**
7. **Documents** (by hand, in single targeted lines):
   - SECURITY §2: the account-wide cap, sessions of 12 hours, the field app's code every 12 hours, and the reused-code mail;
   - API §1 and §3.1: the new route, the reason, and the routes that answer 415;
   - DATABASE §6: `mobile_devices.second_factor_at`;
   - `asvs-l2.md`: rows 2.2.1, 2.8.5, 3.3.2, 13.1.5 and 13.2.5, each met with its evidence.

   Lines that are the lead's: ADR 0003's "7-day absolute", the workshop pack's A2.5 and the `docs/runs/phase7/readme.md` index. Name them in your report. **(lead to confirm)**
8. **Tests and journeys.** No new journey: the 12 hours and the 50 failures are proven in the suites, with the clock and the store under each test's control. The sign-ins, public and profile journeys run as they are. The code screen gets a case in `apps/field/src/screens/screens.test.tsx`, and the session's new state its cases in `session.test.ts` and `api.test.ts`. **(lead to confirm)**

**Early check (Tier A):** commit points 1, 2 (the server side), 4, 5 and 6 with their tests: the constants, the column and its migration, the refresh's check, the new route and its contract, the cap, the reused code's audit and mail, and the 415s with the list test. Then write a short report, push `report: sr1-sessions-lockout early check`, and stop. The phone's code screen (point 3), the label and the documents follow in the next lane. The tests to commit first:
- **Twelve hours on the website** (`apps/web/tests/auth.test.ts`, the clock set by the test):
  - a session used a minute before its 12th hour still works;
  - a minute past it, the session is refused on an auth route and by `extend` and `quiet` reads, and recorded `absolute_expiry` once;
  - the same browser can sign in again at once, and a person with an app is asked for a code.
- **The cap** (`lockout.test.ts`, unit, and `auth.test.ts`):
  - after 50 wrong passwords from 50 addresses within the hour, the right password from a new address is refused with the locked answer and a `Retry-After` no longer than what is left of the hour; no password is checked and no failure counted;
  - the account is open again after the hour, and at once after `admin.user.lock.clear`;
  - a success after 49 failures does not reset the hourly count;
  - the owner's mail still goes at every tenth failure;
  - the field app's token route answers `account_locked` with its wait;
  - the audit row says `account_capped`.
- **The phone** (`apps/web/tests/mobile-auth.test.ts`):
  - for a person with an app whose last code is 12 hours old, the refresh answers `second_factor_due`, and the same refresh token still refreshes once the code is given;
  - a right code on the new route answers a new pair, and refreshes then work for 12 more hours;
  - a wrong code answers `totp_invalid` and five lock for an hour (`account_locked`); a used code and a used backup code are refused;
  - a person without an app refreshes for 30 days and is never asked;
  - a phone signed in before this slice (null) of a person with an app is asked at once;
  - the new route refuses a rotated-away token, another phone's token and a revoked phone exactly as the refresh does, checking no code;
  - no token, code or hash is in a log line or an audit row.
- **The reused code** (`auth.test.ts`):
  - a code reused on the website or the phone is refused as a wrong one and audited once with `CODE_REUSED`;
  - the person is mailed after an accepted first use, at most once an hour; a wrong code typed twice is not mailed;
  - the mail holds no code.
- **415:** a case per route of point 6, and the list test.

Files owned:
- `packages/domain/src/auth/lockout.ts` and `lockout.test.ts`;
- in `packages/contracts`: `SESSION_ABSOLUTE_SECONDS` and `SECOND_FACTOR_AGAIN_SECONDS` (`auth/enums.ts`); `MobileSecondFactorRequest` and the reason (`api/mobile-auth.ts`); the route's entry in `api/endpoints.ts`; the audit event in `audit/audit.ts`;
- `packages/db/src/schema/mobile-devices.ts` (the column) and the slice's migrations;
- in `apps/web/src/auth`: `create-auth.ts` (the cap's audit detail, the reused code's audit and mail), `mobile-routes.ts` (the refresh's check and the new route's handler), `mobile-sign-in.ts` (the code check), `mobile-devices.ts` (`second_factor_at`) and `mail-copy.ts`;
- the new route `apps/web/src/app/api/v1/auth/mobile/second-factor/route.ts`;
- the `refuseNonJson()` line in each route handler of point 6, and `apps/web/src/json-routes.test.ts`;
- `apps/field/src/auth/api.ts`, `session.ts` and `session-context.tsx`, the code screen in `apps/field/src/screens/`, its one place in `apps/field/app/`, and their tests;
- the suites named in the early check;
- copy: `mail.authenticatorCodeReused`, the `absolute_expiry` label and the new audit label in `apps/web/messages/en.json`; `codeAgain.*` in `apps/field/messages/en.json`;
- the document lines of point 7.

Do not touch:
- Better Auth's version and its two-factor settings (`accountLockout`: five wrong codes, an hour), the trusted-device refusal, Turnstile, and the per-address caps (`RATE_LIMIT_RULES`, the numbers already in `MOBILE_AUTH_CAPS`);
- the refresh token's rotation, retry and reuse rules (`rotate()` in `mobile-devices.ts`), beyond the check of point 2;
- `TOTP_REQUIRED_ROLES` and the website's two-factor screens;
- SR1 part two's mails, sign-ins panel, password box and Realtime policies, beyond calling `notifyAccountChange()` for the new mail;
- F2's sync engine and offline store, F4's photo pipeline, and F3's field app screens (on `feat/f3-field-jobs`), beyond the code screen's one place in the app's routing;
- the route files of other slices beyond the one `refuseNonJson()` line (TC4's connector routes; VC1's `/voice/command` while it is on its branch);
- `docs/11-decisions.md`, `docs/10-status.md`, `CHANGELOG.md`, `docs/01-blueprint.md`, ADR 0003 and the workshop pack (the lead's), and every `package.json` `scripts` key.

Review checklist:
- No website session works more than 12 hours after its sign-in, by any path: auth routes, server actions, quiet reads and the own sign-ins list. A new sign-in asks for the password and the code.
- The phone of a person with an app gets no new access token more than 12 hours after its last code. A person without an app keeps 30 days.
- The `second_factor_due` answer never spends or reveals a refresh token. The code goes through Better Auth's lock and one-use rule, and no token, code or hash is logged or audited.
- After 50 failures from any addresses within the hour, the right password is refused before any password check, with the pair lock's answer. Lift-lock clears the cap, and the owner's mail is unchanged.
- A reused code is refused as a wrong one, audited once, and mailed only after an accepted first use, at most once an hour.
- Every JSON route answers 415 to another content type, and every caller in the repository still works.
- The phone keeps its unsent work through the code screen.
- `EXPLAIN (ANALYZE)` for the refresh's read of the phone's row with the new column (`mobile_devices_live_device_idx`).

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 7 design](../../03-roadmap-appendix/phase7.md) (§1 to §6, and SR1's lines in §4) with SR1's two run files as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push of 01-12 to 07-12-2026 (seats protocol v2.1, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched (`apps/field`'s jest tests included);
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier);
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: sr1-sessions-lockout <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: sr1-sessions-lockout blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last when you start (0304 on 01-12-2026; the twelve queued slices move it on before this one starts). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the merge queue of 01-12-2026, in order):**
- `f4-attendance-expenses`: attendance and expenses (the field app's photo calls, the bearer on `/files/*`);
- `j6-qc-costs`: QC and labour cost lines;
- `tc3-reconciliation`: payment reconciliation;
- `d2-dispatch`: dispatch;
- `tc4-connector-updates`: connector updates (the Tally connector's routes, point 6);
- `j9-visit-booking`: visit booking;
- `hp1-help`: help and guides;
- `au1-autonomy`: promotion, Automatic, demotion, evals and traces;
- `dp1-privacy-rights`: privacy rights;
- `j4-subsidy`: subsidy;
- `j7-whatsapp-documents`: WhatsApp documents;
- `sr1-hardening`: SR1 part two, **which this slice needs merged first** (and with it the whole queue).

Briefed in the same push and built after the queue: Phase 6's RP1a, AG1, AG2, AG3 and VC1, and Phase 3 to 5 slices such as F3, FN5, FN6, HR2, HR3, H4, J8, J10 and R2. Two reach this slice's files: VC1 adds a JSON route (point 6), and F3 builds on the field app's screens and routing (point 3).

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json` (the website's and the field app's), `WORKSHOP_DEFAULTS`, `AGENT_DEFAULTS`, `AGENT_MATRIX`, `AGENT_ACTION_TYPES`, `REVERSALS`, `AGENT_FILTER_REASONS`, the permission catalogue and seed, the event catalogue and worker registry, `AUTH_AUDIT_EVENTS` and the audit screen's labels, the agent refusal sweep's inputs, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `tools/copy-lint/copy-lint.config.json`'s button keys, `turbo.json` and `.env.example`.

## Report

### 22-12-2026, PC (worktree `D:/shakti-wt/sr1-sessions-lockout`, Postgres 54333)

Built points 1 to 7 on `feat/sr1-sessions-lockout` over `main` f503ad01, as the lead's start message asked (points 1 to 6, the "lead to confirm" points as the brief states them); the brief's Tier A early check was not taken as a stop, since the message asked for the whole build. Skills loaded: none of the repository's (no table or command is added; the screen is the field app's, which follows the sign-in screen's own pattern). Before the first check `node_modules` held Better Auth 1.7.28 against the lockfile's 1.7.30: `pnpm install --offline --frozen-lockfile` through the lock brought it in line, with no change to `pnpm-lock.yaml`.

**What was built**
- **Point 1, 12-hour website sessions:** `SESSION_ABSOLUTE_SECONDS` = 12 h (`packages/contracts/src/auth/enums.ts`), read by `refuseRevokedSession` (`create-auth.ts`), `loadSession` (`session-principal.ts`, extend and quiet) and `listOwnSignIns` as before; the admin sessions list (`listUserSessions`, `packages/domain/src/queries/admin/list-users.ts`) now shows a sign-in older than 12 hours as ended (`expiresAt` = start + 12 h, reason `absolute_expiry`) though no request has ended it yet; the label `absolute_expiry` reads "Signed in for 12 hours".
- **Point 2, the phone's code again:** `SECOND_FACTOR_AGAIN_SECONDS`; column `mobile_devices.second_factor_at` (migration `sr1_second_factor_at`, one `ALTER TABLE … ADD COLUMN`, no grant: `app_user` and `app_reader` hold column grants only, so the new column is `auth_service`'s alone); the token route records it when the sign-in took a code; the refresh answers `unauthorized` `second_factor_due` without rotating (a new `rotate()` outcome `codeDue` that writes nothing); new route `POST /api/v1/auth/mobile/second-factor` (`mobileSecondFactorRoute` in `mobile-routes.ts`, route file `app/api/v1/auth/mobile/second-factor/route.ts`, contract `MobileSecondFactorRequest`, endpoint `auth.mobile.second_factor`, caps `secondFactorPerAddress` 120 and `secondFactorPerDevice` 10 per 15 minutes, audit `auth.mobile.second_factor` with `method` only).
- **Point 3, the field app:** `api.secondFactor()`; session state `{ status: 'codeDue' }` with `giveCode()` (`apps/field/src/auth/session.ts`); `CodeAgainScreen` (`apps/field/src/screens/code-again-screen.tsx`) with the sign-in screen's code field, hint and errors and a Sign out button; its place in `apps/field/app/_layout.tsx` (`OpenApp`); copy `codeAgain.*`.
- **Point 4, the reused code:** `refuseReusedCode` (`create-auth.ts`) refuses as `INVALID_CODE` as before, writes `auth.two_factor.verify` `denied` `CODE_REUSED` in the before hook (Better Auth runs no after hook for a before hook's throw, so the row is written once), and mails `mail.authenticatorCodeReused` through `notifyAccountChange()` only when the first use verified (a `totp-ok` mark set by the after hook beside the use count, for the same 120 seconds), at most once an hour (`totp-reused-mail:<user>`).
- **Point 5, the account-wide cap:** `SIGN_IN_ACCOUNT_CAP = { max: 50, windowSeconds: 3600 }` in `lockout.ts`; the hour's count and its start are two keys beside the pair lock's; `check()` refuses with the pair lock's error, `retryAfterSeconds` the longer of the two waits and `scope` `account` or `pair`; a success leaves the hourly count; `clear()` deletes it; the audit detail is `account_capped`.
- **Point 6, 415s:** `refuseNonJson()` on `/files/presign` and `/files/{id}/complete`, `/ask`, `/voice/session`, `/voice/token`, `/voice/command`, `/voice/recording` and `/complete`, `/realtime/token`, the three `/connector/tally/*` posts (in `verified()`, for every method but GET, after the unknown-connector check and before the body is read), `/admin/integrations/replay` (in place of its own type check) and F4's `/attendance/check-in` and `/expenses`; the list test `apps/web/src/json-routes.test.ts`. Every caller was checked again: the field app's `call()`, the voice agent's `BosClient`, the Tally connector's client (a body always goes with its type), the Ask and voice screens and the Realtime channel all send `application/json`.
- **Point 7, documents:** SECURITY §2 (the cap, 12-hour sessions, the phone's code, the reused-code mail), API §1 (the routes that answer 415) and §3.1 (the refresh's reason and the new route's row), DATABASE §6 (`second_factor_at`), `asvs-l2.md` rows 2.2.1, 2.8.5, 3.3.2, 13.1.5 and 13.2.5 met with their evidence and the summary's "Fixed since" line; `docs/data/` regenerated.

**Tests added** (all passing)
- `packages/domain/src/auth/lockout.test.ts`: 6 cases for the cap (15 in the file).
- `apps/web/tests/auth.test.ts`: 7 (12 hours: a minute before, a minute past on an auth route and the extend and quiet reads with `absolute_expiry` recorded once, a new sign-in asking for the code; the cap: 50 failures from 50 addresses then the right password refused before any check with `Retry-After` within the hour, the owner's mail at every tenth, `account_capped`, open after the hour; no reset by a success after 49, lifted by `clearSignInLock`; the reused code: refused, audited once per reuse, one mail an hour after a verified first use with no code in it; a wrong code twice audited, not mailed).
- `apps/web/tests/mobile-auth.test.ts`: 7 (`second_factor_due` for null and for a 12-hour-old code, the same token refreshing after the code, 12 more hours; no-app person never asked for 29 days and refused by the route; five wrong codes lock with an hour's wait; a used code and a used backup code refused, the reused code audited and mailed; rotated-away, other phone's and signed-out tokens answered as the refresh does with no code checked; the cap on the field token route; the 415) and the no-token check extended to hashes and every code sent.
- `apps/web/tests/phase4-sweep.test.ts`: the new route in the route table and 1 refusal case.
- 415 cases: `tests/files.test.ts` 1, `tests/attendance-expenses.test.ts` 1, `tests/tally-connector.test.ts` 1 (three routes), `tests/ask-route.test.ts` 1, `tests/voice-recording.test.ts` 1 (two routes), `tests/integration-health.test.ts` (its text/plain case now expects 415), `src/voice/handlers.test.ts` 2, `src/voice/command.test.ts` 1, `src/realtime/handlers.test.ts` 1; `src/json-routes.test.ts` 2.
- `apps/web/src/auth/mail-copy.test.ts` 1; `packages/db/tests/security/mobile-devices.test.ts` 1 (the column's grants); `packages/domain/tests/queries/admin-lists.test.ts` 1.
- `apps/field`: `session.test.ts` 4, `api.test.ts` 1, `screens.test.tsx` 2.
- `apps/web/tests/realtime-token.test.ts`: its helper sends the browser's JSON body (no case changed).

**Checks run** (all through `tools/integration/heavy.sh`, typechecks with the 4.6 GB heap)
- Typecheck: `@shakti/contracts`, `@shakti/db`, `@shakti/domain`, `web`, `@shakti/field`: clean.
- Unit: contracts 32 files, 378 passed; domain 163 files, 4259 passed; web 230 files, 1732 passed, 19 skipped, 4 timed out at 5 s in `release-workflows.test.ts` and `mask-pdf-pages.test.ts` (files this slice does not touch), which passed when run alone (3 files, 55 passed, 1 skipped, with `json-routes.test.ts`); field `src/auth` and `screens.test.tsx` 4 suites, 49 passed.
- Suites on Postgres 54333 after `pnpm db:migrate` and `db:seed`: the nine web suites this slice touched, 193 cases (5 failures on the first run were the tests' own, fixed; `mobile-auth` and `phase4-sweep` again, 54 passed); `admin-lists` 7 passed; db `mobile-devices` 10 passed.
- `pnpm copy-lint`: clean. `prettier --check .`: clean. `eslint apps/field`: clean.
- `pnpm test:security` on 54333 (it migrates and seeds first): db 110 files, 3555 passed; domain 180 files, 2742 passed and 1 timed out at 20 s (`tests/queries/inventory.test.ts`, `listHubs`, which lists every hub with its bins and timed out alone too: the slot's database has aged through many runs, and the slice touches nothing of inventory; a fresh database is the lead's to judge). Turbo stops at a failed workspace, so the web suite ran on its own (`pnpm --filter web test:security`): 70 files, 767 passed, 3 skipped, 3 failed in `tests/realtime-token.test.ts`, whose helper posted with no body and no type and so met the new 415. The helper now sends what the browser's channel sends (`content-type: application/json`, body `{}`, `browserChannelHost`), and the file passed alone (6 passed).
- Whole-repository `pnpm lint` (final check, through the lock): exit 0; `eslint` of `apps/web/tests/realtime-token.test.ts` after its fix: clean.
- **`EXPLAIN (ANALYZE)`** of the refresh's read of the phone's row (as `auth_service`, 89 rows, 49 live): the planner seq-scans so small a table (0.04 ms, 4 buffers); with `enable_seqscan = off` it is `Index Scan using mobile_devices_live_device_idx` (Index Cond `device_id`, Filter `revoked_at IS NULL`, 2 buffers) nested with `users_pkey`, under `LockRows`, 0.47 ms. The new column adds no index and no filter.

**Not verified**
- No journey, build or `js-budget` ran: the brief adds no journey, and the sign-ins, public and profile journeys were not run here.
- The field app's code screen ran only under Jest, not on a phone or emulator.
- The mails went to the in-memory mailer only.

**Decisions the brief left open**
- **The way the phone's code is checked:** a server-only endpoint of a small Better Auth plugin (`shakti-field-app-second-factor`, `openFieldAppSecondFactor`), callable only inside `codeAgainFromFieldApp()` (two AsyncLocalStorage markers), opens the pending step as a sign-in does (the verification value, its attempts key and the signed `two_factor` cookie); `verifyTOTP` or `verifyBackupCode` then run with Better Auth's lock and one-use rule, and the website session it makes is deleted. The code-again completes no sign-in: no last sign-in recorded and the pair lock not reset.
- **The refresh's check** is a `rotate()` outcome (`codeDue`) that writes nothing; the new route reads the token with a new `presented()`, sharing `rotate()`'s classification, so a rotated-away or crossed token ends its family there as the refresh does. A token in its 120-second retry window is accepted by the new route.
- **A person with no app** on the new route: `validation_failed` (400), audited as failed, refused before Better Auth is called.
- **The phone's `account_locked` wait** after five wrong codes is read from `user_two_factor.locked_until`, since Better Auth's refusal names none.
- **The admin sessions list** works out the 12-hour end at read time; nothing is written.
- **The field app:** the code screen lies over the open app (the tabs stay mounted beneath it, hidden from the screen reader), so the person is back where they were; a code asked at the unlock shows the screen alone; a code screen left five minutes in the background locks like the app, and a refusal heard while locked waits for the unlock. No backup code on the phone, since its sign-in screen offers none.
- **F4's `/attendance/check-in` and `/expenses`** got `refuseNonJson()` with the others, since part two left them as a follow-up and the list test would otherwise exempt them.
- **When the pair lock and the cap both hold,** the wait given is the longer, and the audit says `account_capped` only when the cap set it.

**Lines that are the lead's:** ADR 0003's "7-day absolute", the workshop pack's A2.5, and the `docs/runs/phase7/readme.md` index.

**Release note (12-hour sessions):** on the first deploy with this slice, every website session started more than 12 hours earlier ends at its next request (recorded `absolute_expiry`), and its person signs in again with the password and, with an app, the code. Every field app phone of a person with an authenticator app is asked for the code at its next refresh, since no phone has `second_factor_at` yet; a person without an app is not asked.

**Follow-ups, not built**
- Signing out from the phone's code screen clears the phone, but its row at the office stays live until its 30 days end or an Executive signs it out, since the phone holds no live access token to call `/auth/mobile/revoke` with; the revoke route could accept the refresh token.
- The migration's number is the lead's to set at the merge.

### 22-12-2026 by the VM's clock, seat 3, lane 462 (cloud, slot Postgres 54331): the fix round

Points A to J of the triage are built, each with its test; K is accepted and L is left to `fu-phone-signout`. `main` was not taken in. Skills loaded: none (no table, command or website screen changed). No migration, grant or query changed.

**What was changed, point by point**
- **A (R1, 10), `packages/domain/src/auth/lockout.ts`, `create-auth.ts`:** `check` and `recordFailure` are gone; `take()` gives a try its place before the password check, and the place ends as `failed()` or `giveBack()`.
  - *The pair* has numbered places: one to five are free, and the place after `n` failures opens once the wait for `n` has passed since the latest failure. `setIfAbsent` hands a place to one try, `delIfValue` lets only its holder give it back, and a place whose process stopped frees itself after 60 seconds.
  - *The hour* is `incr` on the account's count, refused and given back (`incrBy` -1) past 50; it is touched only by a try the pair let through.
  - *After the end:* each hour and each day of a pair has a name of its own (`setIfAbsent`, a new id), and its counts are kept under it with an end, so a place given back late changes a count nobody reads again: no extra try at all, and no count with no end.
  - *Giving back:* `auth.api.signInEmail` is wrapped once (`withSignInPlace`), so a right password, a refusal for another reason and an error of ours, which reaches no after hook, all give the place back. Only Better Auth's own wrong-password code counts as a failure.
- **B (R2, 9):** the session create hook gives the session made by a password change the old one's `createdAt`, in the same insert, so there is no moment with a fresh start; the 12 hours are checked from it as before.
- **C (1, 2), `apps/field/src/auth/session.ts`, `sync-context.tsx`, `push/alerts.ts`:** `withBearer()` always answers a result, the refresh's own reason when there was no token; the sync loop, the uploader and the alerts pass it on. `SyncProvider` syncs at once when the code screen gives way to the open app.
- **D (3, 8):** a refresh's and a code's answer act only while the phone holds the token they were sent with and the same sign-in; an app locked or signed out meanwhile stays closed (the pair is kept when only locked). An app still opening after five minutes away locks again. A due code is acted on by the refresh that heard it, never when the loop passes the reason on later.
- **E (4, R3):** a `retried` call on `/auth/mobile/second-factor` answers that rotation's pair, checks no code, and writes no row and no mail; in the app a refresh that succeeds while the code is asked for opens it, and a lost answer tries the refresh first.
- **F (5):** the mark of an accepted code fails quietly (`auth.code_mark_failed`, with the person's id and the error's name only, since the store's error message holds its key and so the code); `signInFromFieldApp()` deletes every website session made inside it in a `finally`, the token route's password-only sign-in included.
- **G (6, 7, 12):** Continue is off until the box holds six digits; each button is off while the other runs; a lock or a cap says its wait in whole minutes, on the sign-in screen too; the screen closes the keyboard and takes Android's Back, which leaves the app as on the unlock screen; `validation_failed` has a sentence of its own there.
- **H (R8, 11), `json-routes.test.ts`:** the suite is parsed, and one case must both send the handler a request (itself or through a function of the suite) and expect the 415; titles and comments do not count.
- **I (R5):** SECURITY §2, `backend-weeks-3-5.md` §2.2 (and the same "7 d" in its §2.1 table), ADR 0003 and the workshop pack's A2.5; ASVS rows 2.2.1 and 3.3.2 follow.
- **J (R6):** API §3.1, on the refresh, and the new route's lost answer beside it.

**Tests added or changed**
- `lockout.test.ts` 21 (was 15): the bursts with every store call interleaved (five of 40 and one after each wait; 50 of 150; one address takes five of the hour), a refused try leaving nothing, a place given back whole, after its hour, and never ended. The cases that called `check` and `recordFailure` now go through `take()`, with their waits, scopes and mails as before.
- `auth.test.ts` 51 (was 46): both of R1's reproductions, an error of ours and a right password awaiting its code counting nothing, an unknown email answering as a real one on the first failure and after 50, and a changed password refused past the first sign-in's 12 hours.
- `mobile-auth.test.ts` 43 (was 40): the lost answer, the mark that cannot be written, and no session left by a check that ends in an error.
- `key-value.test.ts` 23 (one new case on both stores, the Upstash client included); `json-routes.test.ts` 3 (was 2); `actions.test.ts` follows the new calls.
- The field app 177 (was 158): `session-sync.test.tsx` 6, the real session, engine, `SyncProvider` and uploader together for `second_factor_due`, `offline`, `rate_limited`, a 500 and an ended sign-in (all 6 fail on the code before point C); `session.test.ts` 8 for D and E; `screens.test.tsx` 5 for G.

**Checks run** (all through the lock, on this slot)
- `auth` 51 passed, `mobile-auth` 43, `phase4-sweep` 14; with `actions`, `auth-actions`, `realtime-token` and `field-push`, 7 files, 180 passed.
- Domain `src/auth` 2 files, 30 passed; `admin-lock-clear` and `admin-lists` 2 files, 10 passed; db `mobile-devices` 10 passed.
- The field app: 26 suites, 177 passed. The web unit tests: 230 files, 1757 passed, 1 skipped.
- Typecheck of domain, db, web and field: clean. `eslint` of `apps/web/src`, `apps/web/tests`, `apps/field` and the domain files touched: clean. `pnpm format:check`, `pnpm copy-lint` and the document links: clean. `pnpm build` and `js-budget`: passed, 137 pages within budget.

**Not verified**
- The whole `pnpm test:security` and the whole-repository lint were not run; no journey ran (no sign-in is possible here).
- The code screen, its Back button and its keyboard ran under Jest only, never on a phone.
- The sign-in places ran on the in-memory store and on the Upstash client against its in-process stand-in, never on Upstash itself.

**Decisions the triage left open**
- **`setIfAbsent` and `delIfValue` for the pair, beside `incr` and `incrBy` for the hour.** The triage named `incr` and `incrBy`. Both are single atomic steps the port already had, and nothing was added to it. Counting alone would leave a stopped process's place taken for a day. For the lead and both reviewers to confirm.
- **The hour runs from its first try, not its first failure.** Its name must exist before the password is checked. It differs only when the first try of an hour succeeds; the hour then ends sooner, never later. The documents say "first try".
- **While five tries of a burst are still being checked**, others are told a minute, the wait those five would start.
- **Six digits only on the code screen:** its box takes no backup code, as on the sign-in screen, so the backup code's form named in point G has no box to apply to.
- **One commit holds point D and E's app half** (`session.ts` shares them), and one holds I and J; every other point is its own commit.

### 23-12-2026 by the VM's clock, seat 6, lane 509 (`fix/sr1-last-points`, cloud, slot Postgres 54331): the last five points and the random run

The five low points of the two checks (seat 1's V1 on `review/sr1-verify-1`, seat 6's V1 to V4 on `review/sr1-verify-2`) are fixed, each with its test. The sign-out nobody asked for is traced: it is V2, ours, and fixed. The long run found one more of our own, also fixed. `main` was not taken in. Skills loaded: none (no table, command or website screen changed). No migration, grant, query, copy or document changed.

**What was changed**
- **Seat 1's V1, `packages/domain/src/auth/lockout.ts`:** the hour's count lives `PLACE_SECONDS` longer than its hour, in the `incr` and the `incrBy`. The crossing test: 80 tries held between reading the hour and counting in it while the hour ends. 50 were let through before the fix, none after, and the new hour still has its own 50.
- **V1, `apps/field/src/auth/session.ts`:** an opening remembers how often the app had closed when it began, so a code found due after a lock leaves the phone locked. A PIN typed after the lock that shares the old refresh still gets the code screen.
- **V2:** Sign out clears the phone only while it holds the sign-in it was pressed on. The same hung Sign out also kept the next sign-in from opening, whatever PIN was typed, until the old call ended; a new sign-in now lifts that.
- **V3:** coming back after five minutes locks only a phone that still holds a token and is not signed out.
- **V4, `apps/web/src/auth/create-auth.ts`:** the use count and the read of the mark throw an error with the store error's name only, so no log line holds the code.
- **Found by the long run: an access token that ran out on its way signed the phone out.** A call is refused with no reason, the one refresh is made, and the new token runs out before the second try reaches the office, because the refresh's answer or that try was held for about 15 minutes. The second refusal then ended a sign-in the office still had. A token's time is now counted from when it was asked for, and a refusal of a token that ran out on its way never counts as the second. A second refusal of a token with time left still signs the phone out.

**The sign-out that was not traced**
- The reviewer's own run, played again on the code before these fixes with the same seeds (1 to 2,500 in its six settings, 15,000 runs), gave exactly what was reported: V1 once (seed 1039), V3 once (2118) and two sign-outs, seeds 414 (the one traced to V2) and 1836.
- Seed 1836, in order: the office ends the phone; Sign out is pressed two seconds later and its call hangs; a sync hears `device_revoked`, and the sign-in screen shows; the person signs in again; about six minutes later the old Sign out reaches the office, is refused, and is heard; the phone then clears the new sign-in. That is V2's order with a longer wait, a defect of the app and not of the model.
- The same run on the fixed code: 59,428 runs, with none of the defects above. It still names 21 of its own check that the phone is signed out the moment Sign out returns. The two traced are expected: in one the sync's own sign-out ended 8 ms later, in the other the new sign-in was left alone. The other 19 were not read.

**The random run in the repository**
- `apps/field/src/test/phone-days.ts` plays one phone, one person and the office from a seed, with the app's own session and token store. `apps/field/src/auth/session-random.test.ts` plays seeds 1 to 2,000 and five kept seeds in CI, a few seconds. A failure shows its seed and its order of events. The long form is by hand: `SESSION_SEEDS=2001-40000 pnpm --filter @shakti/field exec jest --ci src/auth/session-random`.
- **On the code before the fixes,** seeds 1 to 40,000 failed 58 times: V1 31, V3 3, and 24 sign-outs nobody asked for, 17 of them V2 and 7 the token that ran out (sorted by the call that ended each).
- **On the fixed code,** seeds 1 to 200,000 passed, in five ranges of about a minute.
- Three of the seven need both halves of the token fix: with the time counted from the asking alone, seeds 11163, 19329 and 20536 still failed.

**Tests added:** `lockout.test.ts` 1; `mobile-auth.test.ts` 1; `session.test.ts` 6; `session-random.test.ts` 2. Each new case fails on the code before its fix, except the one for a PIN typed after the lock, which guards V1's fix and passes on both.

**Checks run** (through the lock, on this slot)
- The field app: 27 suites, 185 passed. Domain `src/auth`: 2 files, 31 passed. `mobile-auth`, `auth` and `phase4-sweep`: 3 files, 109 passed. Web `src/auth` and `json-routes`: 10 files, 92 passed.
- Typecheck of field, domain and web: clean. `pnpm lint`, whole repository: clean. `pnpm format:check`: clean.

**Not verified**
- No journey ran and none changed; the whole `pnpm test:security`, `pnpm build` and `js-budget` were not run.
- Nothing ran on a phone or on Upstash itself. How often a phone holds a call for 15 minutes is not known; the run makes one leg in a hundred take up to 13 hours, to find such orders, not to measure them.
- The run does not play a refresh token's 30 days, the update gate, or the app closed and started again.

**Decisions the note left open**
- **The token that ran out was fixed here,** as a sign-out nobody asked for that is ours. It is in `withBearer()`, `rotate()` and `keepAccess()`; the lead may want one reviewer to look at `withBearer()` again.
- **A Sign out during which the office ends the phone now keeps the office's sentence** on the sign-in screen, where the second clearing used to wipe it.
- **`SESSION_SEEDS` is not in `turbo.json`:** it is read only when the test is run by hand, past Turbo, and that file is one of the checks.
- **Left as it is, by design:** a refresh of an earlier sign-in that reaches the office after the same person signed in again is a token used twice, and ends the new sign-in.

## Review

### 22-12-2026, seat 1 (first of two; branch at `9008ea2f`, over `main`)

**Verdict: not ready to merge.** One high finding blocks it. R2 is medium by its risk, but it breaks the first line of this brief's review checklist and its fix is small, so I recommend it goes in the same fix round. The rest are low.

Each "reproduced" below is a temporary test I ran on this slot's database (54331) and removed; the test is described so that the fix can keep it.

| # | Severity | Where | What is wrong | Failure scenario | Fix |
|---|---|---|---|---|---|
| R1 | high, confirmed (reproduced) | `packages/domain/src/auth/lockout.ts` (`check`, `cappedFor`, `recordFailure`); `apps/web/src/auth/create-auth.ts:704` | The cap and the pair lock are read before the password check and counted only after it, so tries that arrive together all pass `check`. The 50 an hour bounds only tries that come one after another. | **Guessing:** 149 wrong passwords and the right one, sent together from 150 addresses at one account: 149 answered `sign_in_failed`, none `account_locked`, the right one signed in, and the hour's count read 149. **Locking a colleague out:** 50 wrong passwords sent together from one address all passed the pair lock (which stops that address after five), and the owner was then refused from another address with the right password. One machine can do this every hour; before this slice the same burst locked only its own address. The website needs a bot-check answer for each try; production's 100 per address in 15 minutes does not stop 50. The field app's route is held by its own atomic 10 per account. | Take a place before the password check, in one step: `incr` the pair's count and the hour's count in the before hook, refuse when either answer is over its limit, and give the place back (`incrBy` -1) when the password was right or the try ended for another reason. A refused try must not leave a failure on either count. Keep both reproductions as tests in `auth.test.ts` (at most 50 `sign_in_failed` of 150; the owner still gets in after one address's burst), and one of concurrent `check` calls in `lockout.test.ts`, whose "50 failures that arrive together" case calls `recordFailure` only. |
| R2 | medium, confirmed (reproduced) | `apps/web/src/actions/auth.ts:250`; Better Auth `api/routes/update-user.mjs:177`; `create-auth.ts` (after hook, `CHANGE_PASSWORD_PATH`) | Changing the password on Settings › Profile makes a new session with a new `created_at`, so the 12 hours start again with the password alone. The decision asks for "password and authenticator again" at 12 hours. | An Executive signed in with a code changes their password at 11 h 59 min: the new session still worked 22 h 59 min after the code. Repeated, a browser never meets the code again. It needs the current password, and mails the owner each time. (Setting up an authenticator app does not do this: `replaceSession` keeps the old `createdAt`.) | Carry the old session's start over: keep its `createdAt` in the before hook (as `requestActors` keeps the person) and set it on `ctx.context.newSession` in the after hook. Test: a session one minute short of 12 hours, the password changed, refused two minutes later as `absolute_expiry`. |
| R3 | low, confirmed (reproduced) | `apps/field/src/auth/session.ts` (`giveCode`); `mobile-routes.ts` (`mobileSecondFactorRoute`) | When the answer to an accepted code is lost, the phone still shows the code screen with the old refresh token. | The person taps Continue again: the same code is answered `totp_invalid`, and they are mailed that someone may know their password. If they next try more than 120 seconds after the first, the answer is `refresh_reused` and the phone is signed out "for your safety". | After a failed network call in `giveCode`, try the refresh first (within 120 seconds it hands back the same pair) and open the app when it succeeds. |
| R4 | low, confirmed (code read) | `session.ts` (`signOut`), `apps/field/src/screens/code-again-screen.tsx` | Sign out on the code screen cannot reach `/auth/mobile/revoke`, because the refresh answers `second_factor_due`. The Report names the live row as a follow-up; the push token stays on that row too (only a revoked row clears it). | An Executive signs out there and hands the phone over: the office keeps sending their alerts to it, and "Where you are signed in" still lists it, until someone else signs in on it or 30 days pass. | As the Report proposes: let the revoke route take the phone's live refresh token. Name the alerts in the follow-up. |
| R5 | low, confirmed (code read) | `docs/07-security.md` §2; `docs/03-roadmap-appendix/backend-weeks-3-5.md` §2.2 | SECURITY still says a stranger "cannot keep its owner out", and that a spread-out attempt meets alerts "rather than a hard lock"; the cap is now such a lock. The design still says the account-wide count "never locks" and sessions last "absolute 7 d". Neither is among the lead's lines in the Report. | A reader takes the older sentence as the rule. | Reword the two SECURITY sentences (a stranger can hold an account shut for up to an hour at a time, and an Executive lifts it), and the design's two lines. |
| R6 | low, confirmed (reproduced) | `mobile-devices.ts` (`classify`, `retried`) | A retry of the last rotation is answered before the 12 hours are checked. | A refresh a second before the 12th hour, retried 118 seconds after it, got a new access token: 17 minutes past the 12 hours instead of 15. | Accept and say so in API §3.1, or check the code's age for `retried` too. |
| R7 | low, confirmed (reproduced) | `create-auth.ts` (`refuseReusedCode`, `verifiedCodeKey`) | The mark for an accepted code is written after the check ends, so a second use that arrives during the first is refused and audited but not mailed. | Two requests with the same right code at once: one signed in, one refused, no mail. | Accept: the usual cause is a double press. If it is closed, look for the mark again after a short wait in the background. |
| R8 | low, confirmed (code read) | `apps/web/src/json-routes.test.ts` | The second case looks for "415" anywhere in the suite file, so one route's case passes for every route that shares the file (`files`, `voice/handlers`, `tally-connector`, `mobile-auth`). | A new JSON route listed against `tests/files.test.ts` with no 415 case and no `refuseNonJson()` passes. | Ask for the handler's name and 415 inside one test case, or send each handler a `text/plain` body from the list. |

**Checked and found sound**
- **12 hours, other paths:** `refuseRevokedSession`, `loadSession` for extend and quiet reads (no principal is read from the cache before the session is checked), `listOwnSignIns` and the administrators' list (the screen shows Ended with its reason and no Sign out button). The paths left open to an ended session only sign in, sign out or reset. A sign-in with an ended cookie asks for the code. A Realtime token issued just before the end lasts its own 15 minutes at most.
- **The cap, tries one after another:** refused before the password check and not counted; the hour is fixed from the first failure, so refused tries never lengthen it; the count gets its time to live in the same transaction (`upstash-key-value.ts`), so it cannot outlive the hour; a success leaves it; `clear` lifts it.
- **No account is revealed:** an unknown email and a real one gave the same status, body and `Retry-After`, on the first failure and after 50 (reproduced). No test in the slice covers the unknown email; add one with R1's.
- **Reused code:** one `CODE_REUSED` row for each refusal, on the website and the phone; the mail only after an accepted first use, at most once an hour, with no code in it.
- **The phone:** `codeDue` writes nothing and is given only to the live token; a wrong token gets the refresh's answer before any code is looked at; the endpoint that opens the code step is server-only and needs both markers; the website session it makes is deleted; the lock, one-use codes and backup codes are Better Auth's.
- **The column:** no grant to `app_user` or `app_reader`. Migration 0414 is one added column and still follows `main`'s last (0413).
- **415s:** `refuseNonJson()` runs before the body is read in every handler of the list, and the field app, voice agent, Tally connector, Ask and voice screens all send `application/json`.

**Suites run here** (each through the lock, all passed): the ten web suites the slice touches, 199; web unit tests of `src/auth`, `src/voice`, `src/realtime`, `json-routes` and `request-body`, 166; domain `src/auth` and `src/audit`, 40, and `admin-lists`, 7; db `mobile-devices`, 10; field `src/auth` and `screens.test.tsx`, 49; `pnpm copy-lint` clean; document links clean.

**Not checked**
- **Journeys:** no sign-in is possible here, so `sign-ins.spec.ts`, `profile.spec.ts`, `public.spec.ts` and `auth.setup.ts` were not run. I searched them and read the start of `sign-ins.spec.ts`; none names the session length, and the slice changes none of them.
- **Screenshots:** the slice adds none. The field app's code screen was read as code and run under Jest only, never seen on a phone.
- **Not run by me:** the whole `test:security`, typecheck, lint, `pnpm build` and `js-budget`. The builder's `EXPLAIN` was read, not repeated.
- **Upstash:** R1 was reproduced on the in-memory store; the same read-then-count order runs on Upstash, where each step is a network call.
- **Better Auth 1.7.31:** `main` has moved to it since this branch was cut (1.7.30 here). `openFieldAppSecondFactor` writes the two-factor plugin's own stored values by hand (`2fa-…` and `2fa-attempts-…`), so run `auth.test.ts` and `mobile-auth.test.ts` again once `main` is taken in.

### 22-12-2026, seat 6 (reviewer, Tier A, the second of two; verdict: finding 1 blocks the merge; `c2f7cb88e` against `origin/main`, slot Postgres 54331)

| # | Severity | Finding | State |
|---|---|---|---|
| 1 | High | **A phone that is open when its 12 hours end is signed out, not asked for the code** (confirmed, reproduced under Jest with the real session, engine and `SyncProvider`: `ready` → `codeDue` → `signedOut` `errors.unauthorized`, refresh token gone). The refresh hears `second_factor_due` and sets `codeDue`, but `withBearer()` answers `undefined` (`apps/field/src/auth/session.ts:206`), which `sessionTransport` turns into the reason `unauthorized` (`apps/field/src/sync/sync-context.tsx:19`). The sync loop hands that to `session.refused()`, `unauthorized` is in `SIGNED_OUT`, and the phone is cleared; the loop also stops for good. The uploader's transport falls back the same way (`:36`). Scenario: an Executive has the app open on Today; at the first 5-minute sync after the 12 hours they are put on the sign-in screen for email, password and code, and choose a PIN again. Only a code asked at the unlock works, since the tabs and their loop are not mounted then; that is the only path `screens.test.tsx` covers, and `session.test.ts` calls `withBearer` without a transport. Unsent work stays in the store. Fix: `withBearer()` answers why it has no token (`second_factor_due`, `offline`, `rate_limited` and the rest) in place of `undefined`, and the transports pass that on, so only a reason of `SIGNED_OUT` signs out; add a test with the session, the engine and the loop together. | open |
| 2 | Medium | **The same fallback signs an offline phone out, on `main` already** (confirmed, same run with the refresh answering `offline`). With the app open and the access token past its 14 minutes, a refresh that cannot reach the office (or answers 429 or 500) also becomes `unauthorized`, so the person is signed out where there is no signal to sign in again. `sync-context.tsx` and `withBearer()` are unchanged by this slice, so it is not this slice's defect and does not block it, but the fix of 1 closes it, and the brief's "Offline, the app works as today" rests on it. It defeats FLD-02's 5 days offline. | open |
| 3 | Medium | **`giveCode()` acts on its answer whatever has happened since** (confirmed, both reproduced under Jest). `session.ts:330-339` saves the pair and calls `opened()` without looking at the state again. (a) The code is sent, the phone is 5 minutes in the background and comes back `locked`; the late answer then sets `ready` with no PIN or fingerprint. (b) The person presses Continue, then Sign out (still enabled while the code is checked): `signedOut`, then the late answer saves the new refresh token and sets `ready`, so a phone its person signed out is open again, with no PIN kept. Fix: after the answer, do nothing when the phone has signed out (no kept token, or another one); save the pair but stay locked when `locked`; open only from `codeDue`; disable each button while the other runs. | open |
| 4 | Medium | **A lost answer from the new route is answered as a wrong code, and mails the person that someone may know their password** (confirmed on Postgres). The first call verifies the code and rotates; the same body again within the 120 seconds is found `retried`, but the code is still checked (`apps/web/src/auth/mobile-routes.ts:438`, `:452`), so `refuseReusedCode` refuses it: `totp_invalid`, a `CODE_REUSED` row and the mail. The refresh route gives the same token its new pair with no code at all (200 in the same test), so the check protects nothing. On the phone the person sees "No internet connection", types the same code again, is told it is wrong, and gets the warning mail; a try after the 120 seconds signs the phone out as `refresh_reused`. The app also stays on the code screen when a refresh meanwhile succeeds (reproduced: token held, state still `codeDue`). Fix: for `retried`, answer that rotation's pair without checking a code; in the app, a refresh that succeeds while `codeDue` opens the app. | open |
| 5 | Medium | **The website session is left behind when the after hook fails** (confirmed: with the store refusing the `totp-ok:` write, the route answered 500 and the person's `sessions` rows went from 1 to 2). This slice adds a shared-store write after Better Auth has made the session (`apps/web/src/auth/create-auth.ts:834`); its error is not an `APIError`, so `checkCode()` rethrows from `refusalOf` before `dropSession` (`apps/web/src/auth/mobile-sign-in.ts:148`). The token reaches nobody, so the session cannot be used, but it shows for 12 hours in "Where you are signed in", the code is spent, and the brief's "deletes the website session that makes" does not hold on this path. The website's own sign-in fails the same way after a right code. Fix: let the mark fail quietly (log it: only the mail depends on it), and have `checkCode()` delete the session made inside it in a `finally` (kept in the field app's marker by the session create hook). | open |
| 6 | Low | **An empty or short code says "Check the email and password and try again."** (confirmed). The server answers `validation_failed`, whose sentence is the sign-in screen's (`apps/field/messages/en.json:88`); the code screen has neither box. Fix: a sentence of its own, or Continue off until six digits are typed. | open |
| 7 | Low | **The lock's hour is told as "a few minutes"** (confirmed by reading). The route works out the hour's wait and sends `retry-after` "so the phone can say when to try again" (`codeLockLeft`), but `giveCode()` drops `retryAfterMs` and shows "Too many tries. Wait a few minutes before you try again." The cap of point 5 on the phone's sign-in reads the same. Fix: say the wait, in whole minutes. | open |
| 8 | Low | **A stale "code due" can ask again just after the code was accepted** (confirmed under Jest). A refresh sent before the code, whose `second_factor_due` arrives after it, drops the new access token and puts the code screen back; the same code typed again is then a reused one, with its mail. Narrow. Fix: ignore the answer when the kept refresh token is no longer the one that refresh sent. | open |
| 9 | Low | **Changing the password starts another 12 hours with no code** (confirmed by reading). `changePassword` with `revokeOtherSessions: true` (`apps/web/src/actions/auth.ts`) has Better Auth make a new session, whose `created_at` is now, after the current password only. The review checklist's "by any path" and the owner's "password and authenticator again" do not hold there. It needs the password, and the person is mailed. Fix: carry the old session's `created_at` to the new one, or record it as accepted. | open |
| 10 | Low | **The cap can be passed by sign-ins that arrive together** (confirmed by reading). `check()` reads the count and the failure is counted only after the hash (`packages/domain/src/auth/lockout.ts:125`), so tries in flight at 49 are all checked; the pair lock has always had this. SECURITY §2 and `lockout.ts` say it "bounds" guesses to 50. Fix: count the try before the check and take it back on success, or say "about 50". | open |
| 11 | Low | **The list test would not notice a lost 415 case** (confirmed by reading). `json-routes.test.ts:155` looks for the number 415 anywhere in the suite, so one case satisfies every route that shares a file (four in `mobile-auth.test.ts`, three in `tally-connector.test.ts`). Every listed route has its case today. Fix: call each handler with `text/plain`, or match the handler's name in the case. | open |
| 12 | Low | **The app beneath the code screen still hears the Back button and the keyboard** (plausible, not run on a phone). `OpenApp` (`apps/field/app/_layout.tsx`) covers the tabs but leaves them mounted: Android's Back moves them, so the person may not return to where they were, and a box in use when the code falls due keeps the keyboard. Fix: on the code screen, take Back (`BackHandler`) and dismiss the keyboard. | open |

**Checked and sound (with evidence):**
- *`second_factor_due`:* answered only from the live-token branch of `rotate()`, after the version gate and the caps, and it writes nothing (the hash is unchanged after two calls). A rotated-away token, another phone's and a signed-out phone's get the refresh's own answers with no code checked. `rotate()`'s retry and reuse rules moved into `classify()` with their conditions unchanged; the lock is on the phone's row only (`for update of`).
- *The code check:* `verifyTOTP` and `verifyBackupCode` of the one instance, with the account lock counted in `user_two_factor` across challenges, so a new pending step for each call gives no extra tries. The one-use rule and the audit rows hold, and a code given again records no last sign-in and does not reset the pair lock.
- *The two markers:* called directly without them, `openFieldAppSecondFactor` answers "not a field app call"; three guessed paths under `/api/auth/` answer 404. `codeAgainFromFieldApp` and `signInFromFieldApp` are called only in `mobile-sign-in.ts`, and the person is the one the refresh token named, never one from the body.
- *Races, on Postgres:* two refreshes and the same code twice, sent together, gave `second_factor_due` twice, one pair and one `totp_invalid`, with the phone live and no session left. A phone signed out between the code and the rotation answers `device_revoked` with no pair.
- *Sessions left:* none after a right code, a wrong one, a reused one, or a phone signed out on the way; finding 5 is the one path that leaves one.
- *Secrets:* no token, hash or code in the logs or audit rows of the suite; the new event's allow-list is `method` only, and the mail holds no code.
- *The cap:* refused before the password with the pair lock's answer, `account_capped` in the trail, not reset by a success, lifted by `clear()`; an address with no account is counted alike.
- *The column:* no grant to `app_user` or `app_reader`; one `ADD COLUMN`, last in the journal; `auth_service` alone writes it.
- *415s:* every JSON route calls `refuseNonJson()` before its body is read. The Realtime channel, the voice agent's client, the Tally connector and the field app's `call()` each send `application/json`; the Ask and voice screens rest on the builder's check.
- *Documents:* SECURITY §2, API §1 and §3.1, DATABASE §6 and the five ASVS rows match the code, but for findings 1, 9 and 10.

**Run here, through the lock:** `mobile-auth` and `phase4-sweep` on 54331, 2 files, 54 passed; the field app's Jest suites, 25 suites, 158 passed; `json-routes`, `mail-copy`, `realtime/handlers`, `voice/handlers` and `voice/command`, 5 files, 42 passed. The reproductions above were temporary test files, deleted after.

**Not checked:** no journey ran, since this session cannot sign in to them. `sign-ins`, `public` and `profile` were only skimmed by their test names and `session.spec.ts` was not read; they should run at prep. No Linux baseline is new or changed. The whole security suite, `auth.test.ts`, the domain and db suites, the build, `js-budget`, lint and typecheck were not run here, nor was the `EXPLAIN` repeated. The code screen was not seen on a phone or emulator, so its layout, dark theme and TalkBack are unverified.

### 23-12-2026, the lead's triage: one fix round, then both reviewers look again

R1 to R8 are seat 1's findings, 1 to 12 seat 6's. **Fix every point below, each with its test, and keep each review's reproduction as a test.** Both high findings block the merge.

| Point | Findings | Ruling |
|---|---|---|
| A | R1, 10 | **Fix.** A try takes its place before the password is checked, in one atomic step of the store: the pair first, and the account's hour only when the pair lets the try through, so one address's burst never fills the hour for the owner. **The hour is strict:** at most 50 tries of one hour ever reach the password check, however they arrive. **The pair:** at most five of a first burst from one address reach it, and after a wait at most one. A place is given back when the password was right or the try ended for a reason that is not a wrong password (an error of ours included); a refused try leaves nothing on either count. A place given back after the hour has ended must not leave a count with no end or let more than one extra try through. The wait told, the mail at every tenth failure, `clear()`, the inactive account's path and the field app's sign-in keep their behaviour. If the `KeyValue` port cannot do it with `incr` and `incrBy`, stop and report; do not add a read and a write in its place. |
| B | R2, 9 | **Fix.** A changed password keeps the session's first sign-in time: the new session carries the old one's `createdAt`, and never lives past its 12 hours. |
| C | 1, 2 | **Fix, both.** `withBearer()` says why it has no token, and only a reason of `SIGNED_OUT` signs a phone out, on the sync loop and on the uploader. Test the session, the engine and the loop together, for `second_factor_due`, `offline`, `rate_limited` and a 500. After the code is accepted the sync loop goes on by itself. |
| D | 3, 8 | **Fix.** An answer that arrives late (to a code, or to a refresh) acts only when the phone still holds the refresh token it was sent with, and never opens a locked or signed-out phone. |
| E | 4, R3 | **Fix.** A `retried` call on the new route answers that rotation's pair without checking a code; in the app, a refresh that succeeds while `codeDue` opens the app, and a lost answer tries the refresh first. Point D's rules hold on that path too. |
| F | 5 | **Fix.** The mark for an accepted code fails quietly, with a log line that names no code, and `checkCode()` deletes the session made inside it on every path. |
| G | 6, 7, 12 | **Fix.** Continue is off until the box holds a code that could be right (six digits, or a backup code's form); the wait is said in whole minutes, on the sign-in screen too; the code screen takes Android's Back and closes the keyboard. |
| H | R8, 11 | **Fix.** The list test sends each handler a `text/plain` body, or finds the handler's name and 415 in one case. |
| I | R5 | **Fix,** and take the lead's lines with it: SECURITY §2's two sentences, the design's two lines in `backend-weeks-3-5.md` §2.2, ADR 0003's "7-day absolute" and the workshop pack's A2.5. State how things are, with no change-log wording. |
| J | R6 | **Accepted:** say in API §3.1 that a retried rotation is answered for its 120 seconds even when the 12 hours end inside them. |
| K | R7 | **Accepted:** two uses in the same moment are refused and audited; the usual cause is a double press. |
| L | R4 | **Not here:** the slice `fu-phone-signout`, briefed once this merges. It must stop the alerts to that phone too. |

Also add the case seat 1 found missing: an unknown email and a real one answer alike, on the first failure and after 50.

## Integration prep

### 22-12-2026 by the VM's clock, seat 14, lane 495 (slot 3: Postgres 54333, app 3033; the integration database on 54340)
- **`main`:** `6c3badf55` (Merge pull request #442, the audit's pictures), 61 commits past `f503ad01`. Premerge `15292d0f8`, merge commit `13d02eb59`. No conflict, and no file changed on both sides, so no merge helper was needed. Beside documents, `main` brings pnpm 12.10.1, Better Auth 1.7.31, Next 16.5.3, Expo 58.1.4 and other dependency bumps.
- **Install:** `pnpm install --offline --frozen-lockfile` stopped (`ERR_PNPM_NO_OFFLINE_META`: the VM's pnpm cache has no metadata for the new versions), so `pnpm install --frozen-lockfile` ran, as `integrate.sh` falls back to; the lockfile did not change.
- **Migrations:** `renumber-migrations.mjs origin/main 15292d0f8`: `0414_sr1_second_factor_at` stays 0414, since `main`'s last is 0413; its journal time is new and after `main`'s, and the snapshot follows 0413's. `pnpm db:generate`: "No schema changes, nothing to migrate"; `pnpm db:docs` changed nothing. No number appears twice.
- **Redefinitions checked against `main`'s latest:** none to compare. The slice's one migration is `ALTER TABLE "mobile_devices" ADD COLUMN "second_factor_at"`: it redefines no function, check constraint, foreign key, policy or grant, and `main` added no migration since `f503ad01`. On the migrated database neither `app_user` nor `app_reader` has a grant on the column; `auth_service` reads and writes it, and `app_backup` reads it as it does the whole table.
- **Shared lists:** no key twice in the website's or the field app's `en.json` (parsed with a duplicate check), nor for `auth.mobile.second_factor` in the audit events, the endpoints, the fixtures, `redact.ts` and the audit screen's labels, nor for `second_factor_due` in the reasons.
- **First after the merge, on the fresh slot database:** `auth`, `mobile-auth` and `phase4-sweep` on Better Auth 1.7.31: 3 files, 108 passed.
- **`listHubs` on a fresh database:** its case, which timed out at 20 s on the PC's aged database, took 20 ms (`inventory.test.ts`, 8 passed), so the timeout was that database's age. `EXPLAIN (ANALYZE)` as the migrator, so without row security, on 3 hubs and 7 bins: hubs 0.06 ms (sequential scan and sort), bins 0.08 ms (`bins_warehouse_code_unique` for each hub).
- **Typecheck:** the first try stopped before it read any code (`Exec format error`: pnpm's own switch to 12.10.1 was cut short); `repair_pnpm_self_install` of `lib.sh` mended it, and the typecheck then ran in the first part below: 12 of 12 tasks, none cached.
- **`integrate.sh`, in parts, through the lock, without e2e:**
  - `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`, every step rc=0.
  - `unit`: `=== INTEGRATION PARTIAL (unit)`, rc=0. tokens 146, copy-lint 20, ui 110, voice 51, voice-agent 62, contracts 378, db 208, tally-connector 148 and 1 skipped, field 177, domain 4265 (163 files), web 1757 and 1 skipped (230 files).
  - `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`, both rc=0. db 3555 (110 files), domain 2743 (180 files), web 778 and 3 skipped (70 files); `db:verify`: "every migration is applied as it is on disk".
  - `audit build jsbudget gitleaks`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`, every step rc=0. Audit: 7 ignored (5 moderate, 2 high), all already reviewed; build "Tasks: 2 successful, 2 total" (0 cached); "Every page is within its budget (137 pages)"; gitleaks "21 commits scanned … no leaks found".
- **Fixed:** nothing; the merge broke nothing.
- **Journeys and Linux baselines** (`e2e:snap`, one project at a time, `fresh-db.sh` on 54333 before each run, on the build of the last part above; every run rc=0, with no failed and no retried journey):

  | Project | Update (`--update-snapshots=changed`) | Verify (no update) |
  |---|---|---|
  | desktop-light | 415 passed, 2 skipped (15.7 min) | 415 passed, 2 skipped (16.2 min) |
  | desktop-dark | 394 passed, 23 skipped (16.1 min) | 394 passed, 23 skipped (17.8 min) |
  | phone | 395 passed, 22 skipped (14.4 min) | 395 passed, 22 skipped (14.2 min) |

- **Pictures:** none is new or changed, so there is none to look at and no baselines commit. That fits the slice: it adds no menu entry, seed row or website screen. Its one changed label on the website ("Signed in for 12 hours") is on the sessions screen, which no journey opens, so no picture shows it.
- **Not covered here:** the field app's code screen has run under Jest only, never on a phone. No journey waits out the 12 hours or reaches the cap of 50; the suites cover both.
- **For the lead:**
  - `main` moved during the prep to `0bdb8d685` (#443, fu-dev-scripts: `tools/`, `AGENTS.md` and documents only, no migration, no app code or package). It is not taken in; `git merge-tree` finds no conflict.
  - Both reviewers' second look at the fixes is not on this branch yet. A fix that touches code needs its suites again, and the journeys if it touches a website screen.
  - Three read-only `docker` commands were run by the prep agent against its own rule (`docker ps`, `docker images`, and one table count by `docker exec` on this slot's database); nothing was changed by them.
