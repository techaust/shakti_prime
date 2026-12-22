# SR1 part three: 12-hour sessions and the account-wide sign-in cap (Phase 7)

| | |
|---|---|
| Branch | `feat/sr1-sessions-lockout` on GitHub, from `main` `31e56c06`, with `main` `f503ad01` taken in (SR1 part two #348 merged; last migration 0413) |
| Runs on | the PC, worktree `D:/shakti-wt/sr1-sessions-lockout`, Postgres on 54333, the app on 3013 (a PC day, 22-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): the sign-in lock, how long a website session and a phone's sign-in last, the second factor on the phone, and a column only the auth module writes |
| Usage | brief drafted on a seat (brief lane), Opus 5.5 at high, 01-12-2026 14:40 UTC; build Opus 5.5 high, 5h 5→ |
| State | building (the lead read it 01-12-2026: every point marked lead to confirm is confirmed) |
| Next step | the builder builds points 1 to 6 and writes its report; `main` is already taken in |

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

## Review
