# SR1 part two: the hardening fixes (Phase 7)

| | |
|---|---|
| Branch | `feat/sr1-hardening` on GitHub, from `main` (after #325 and #327; last migration 0291) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): sign-in mails, a definer's check, a migration of channel policies |
| Usage | briefed 30-11-2026 07:30 UTC; builder on Opus 5.5 at high effort (the seat's own account), from 30-11-2026 07:32 UTC to the early check, and from 01-12-2026 02:00 UTC to done |
| State | done |
| Next step | the lead: a fresh slot database and `pnpm test:security` (see the done report), then review and integration |

## Brief
Fix the engineering findings of SR1 part one that need no owner decision. The findings, with their evidence and the fix the reviewer proposes, are in `docs/runs/phase7/sr1-security-review.md` (Report, Findings), on `main` once #328 merges and on `origin/feat/sr1-security-review` until then. Read `docs/04-architecture-appendix/asvs-l2.md` for each one's requirement.

1. **M2, mails when sign-in details change:** one mail per event (a password changed or reset, an authenticator app set up or removed, new backup codes), sent after the commit from the after hook that already writes the audit row (`SESSION_EVENTS` in `create-auth.ts`, `onPasswordReset`). Each mail says what changed, when (IST), and what to do if it was not them. The copy goes in `mail.*` of `en.json` and passes copy-lint. Tests on the console mailer.
2. **L8, `app.user_grants(uuid)`:** refuse a call made inside a request context for another person (`app.user_id() is not null and p_user <> app.user_id()`) in a new migration that carries every line of the function's latest definition. Add a security-suite test that a request cannot read another person's grants, and one that sign-in, which has no request context, still works.
3. **L9, JSON routes:** one helper beside `readTextWithin` answers 415 for a `Content-Type` other than `application/json`, used by every JSON route (`/api/v1/sync/push`, `/api/v1/auth/mobile/*`, `/api/v1/ingest/leads` and the rest the reviewer lists), with a test per route. `Content-Disposition: attachment` goes in the API answer helper for JSON answers.
4. **L12, Realtime channel policies:** a migration that creates the policies of `docs/04-architecture-appendix/realtime/realtime-policies.sql` when `realtime.messages` exists (`to_regclass`; a no-op on a Postgres without it, as locally), and drops the spike-only send policy. Add a readiness check that the spike policy is absent, and the channel-policy test the spike describes, where the local database can run it (else say so).
5. **L1, a person's own sessions:** Settings › Profile gains "Where you are signed in": the person's website sessions and phones with a Sign out per row, behind the current password, through commands (audited; people-only). A journey with axe.
6. **L3, the show-password toggle:** on each password field in `packages/ui` (sign-in, set-password, change-password), with a plain strength line (length and the breach check) under new-password fields. Copy in `en.json`.

Not in this slice: M1, M3 and M4 (the owner's), L4 (after LT1's measurements), L10 (with DP1), and L2, L5, L6, L7 and L11 (accepted or later).

Files owned: the mails' hook and copy, the new migrations, the JSON helper, the sessions panel, the password field.

Do not touch: DP1's files (`privacy_*`, Admin › Privacy), being built beside this slice.

Review checklist: each mail sent only after the commit, with no secret or code in it; `user_grants` refuses another person in a request and keeps sign-in working; every JSON route answers 415; the Realtime migration is safe where `realtime` is absent; a session's Sign out needs the current password and is audited.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 7 design](../../03-roadmap-appendix/phase7.md) (§1 to §6, and your slice's lines in §4) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the seven-day push (seats protocol v2, `seats/readme.md` on `ops/seats`). Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
- **Push:** commit as you go, at least every 20 minutes. Push your branch after every commit (`git push origin HEAD`), at least every 10 minutes.
- **Your checks before each report:**
  - `pnpm typecheck`;
  - `pnpm exec eslint --max-warnings 0 <each folder you touched>`;
  - the unit tests of each package you touched;
  - `pnpm test:security` when you touched schema, policies, definers, commands or queries;
  - `pnpm copy-lint` when you touched `en.json`;
  - `pnpm db:docs` and `pnpm --filter @shakti/domain machines:docs` when they apply;
  - `pnpm format:check` (Prettier);
  - `pnpm build` and `pnpm --filter web js-budget`.

  Journeys cannot sign in on a seat. Write your journeys and run them up to the sign-in, then say in the report which were not run. The lead runs them and makes the Linux baselines at integration.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: <slug> <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: <slug> blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0291 on 30-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (from 30-11-2026):** Phase 6's AU1 and Phase 7's DP1, HP1 and LT1, each on its own seat; the integration queue of Phases 3 to 5 merges meanwhile (J3, H3, FN3, J6, FN4, F4, D2, TC3, J9, TC4), so `main` moves under you: touch no file those slices own, and keep to your own files and the shared registration points.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 30-11-2026, seat (cloud VM, worktree `sr1-hardening`, Postgres 54331): early check
Tier A, so this stops at the early check: the migrations, the commands and query, the mails and their tests. Not built yet: L9 (the JSON helper and the routes), the server actions and the "Where you are signed in" panel of L1 with its journey, and L3 (the password field).

**What was built**
- **M2, mails when sign-in details change.** `apps/web/src/auth/create-auth.ts`: `notifyAccountChange()` mails the person after the change is stored: from the after hook (the one that writes the audit row) for a password changed (`/change-password`), new backup codes (`/two-factor/generate-backup-codes`) and an authenticator app set up (the first good code of a signed-in person with no app yet, marked in the before hook in `enrolments`), and from `onPasswordReset` for a password reset by link. A failed send is logged as `auth.mail_failed` and never fails the request. `apps/web/src/auth/mail-copy.ts`: `accountChangeMail()` (what changed, when as `DD-MM-YYYY HH:mm (India time)`, what to do if it was not them; no link, code or secret). Copy: `mail.passwordChanged`, `mail.passwordReset`, `mail.authenticatorSetUp`, `mail.backupCodesNew` in `en.json`.
- **L8, `app.user_grants(uuid)`.** Migration `0292_sr1_user_grants_own.sql`: every line of the latest definition (0046), moved to plpgsql so it can raise; inside a request context (`app.user_id()` set) a call for anyone but the caller raises 42501. Sign-in and the import worker call it outside a request and are unchanged.
- **L12, Realtime channel policies.** Migration `0293_sr1_realtime_policies.sql`: the policies and helpers of `realtime-policies.sql` inside a `do` block that returns when `to_regclass('realtime.messages')` is null (a no-op locally and in CI), every statement through `execute`; it drops `bos_spike_self_send` first. Readiness: `checkRealtimePoliciesReady()` in `packages/db/src/ready.ts` (down while `pg_policies` holds the spike policy), wired into `checkReadiness()` as `realtime_policies` (`ReadyChecks` in `packages/contracts/src/api/health.ts`).
- **L1, a person's own sign-ins (schema, commands, query).** Migration `0294_sr1_own_sessions.sql`: `sessions_end_own` and `mobile_devices_sign_out_own` (a person with `profile.write:own` ends a live row of their own, sessions only as `signed_out_by_user`, phones only as `revoked` with themselves in `revoked_by`). Migration `0295_sr1_session_reason.sql` (generated, widened `NOT VALID`): the new session reason `signed_out_by_user`. Contracts `packages/contracts/src/commands/profile/sign-ins.ts`; commands `profile.session.end` and `profile.phone.sign_out` (`packages/domain/src/commands/profile/sign-ins.ts`: `profile.write` own, `peopleOnly`, audited, registered); query `listOwnSignIns()` (`packages/domain/src/queries/profile/sign-ins.ts`: live sessions, that is not ended, not expired and inside the 7-day limit, and live phones, newest first, the current session marked from the session itself). Activity log labels `ownSessionEnd`, `ownPhoneSignOut`; the admin sessions screen's reason label `signed_out_by_user`.
- Documents: SECURITY §2 (the mails, the own sign-ins, readiness) and §11 item 5; DATABASE §4.1 (`user_grants`) and §6 (`sessions`, `mobile_devices`); API (`/health/ready`); the Realtime spike page and the header of `realtime-policies.sql`; `docs/data` regenerated.

**Tests added or changed** (all on real Postgres unless named)
- `apps/web/tests/auth.test.ts`, 3 new: a change and a reset mailed, the first password and a refused change not; an app set up and new backup codes mailed, a code at sign-in not; a mail that cannot go out keeps the change and logs `auth.mail_failed`. No mail holds a password, link, code or secret.
- `apps/web/src/auth/mail-copy.test.ts` (unit), 1 new: the four mails, IST time across midnight, no placeholder left.
- `packages/db/tests/security/identity-scope.test.ts`, 2 new: a request cannot read another person's grants (an Executive's included) and reads its own; sign-in's `loadUserGrants()` still answers outside a request. One changed: the person's own session written with the administrators' reason is now refused by the policy's check (it updated nothing before).
- `packages/db/tests/security/realtime-policies.test.ts`, 4 new: the migration did nothing here; the channel test of the spike (user A's channel and entity, refused user B, another entity, a near-miss topic, another audience or role, any send), the spike policy dropped and readiness's question finding it before and not after, and a second run changing nothing; readiness ok here; readiness and the spike file name the same policy.
- `packages/db/tests/security/mobile-devices.test.ts` and `user-company-scope.test.ts`, 2 changed: a person's own phone or session written as an administrator would is refused by the new policies' check (before: updated nothing); their own phone signed out under their own name succeeds.
- `packages/domain/tests/commands/own-sign-ins.test.ts`, 8 new: each command refused to an agent, refused for another person's session or phone, the happy path once with its audit row; the query lists only live sign-ins of the caller with no secret; direct writes to another person's rows touch nothing and to one's own with the wrong reason or name are refused.
- `apps/web/tests/ready.test.ts`, 2 new; the agent sweep's `PEOPLE_ONLY_INPUTS` and the reader parity's `QUERIES` gained the new commands and query; `refusal-coverage.test.ts` lists both commands in `REVIEWED` (own rows, no company in the input).

**Checks run**
- `pnpm test:security` through the lock: db "Test Files 76 passed (76), Tests 2354 passed (2354)"; domain "Test Files 129 passed (129), Tests 1817 passed (1817)"; web "Test Files 47 passed (47), Tests 558 passed (558)"; "Tasks: 4 successful, 4 total".
- Unit tests through the lock: `@shakti/db` "Tests 171 passed (171)"; `@shakti/domain` "Tests 1 failed | 3252 passed (3253)", the failure being `refusal-coverage.test.ts` before the two `REVIEWED` entries, then that file rerun alone: "Tests 4 passed (4)"; `@shakti/contracts` "Tests 347 passed (347)"; `web` "Tests 1355 passed | 1 skipped (1356)".
- ESLint `--max-warnings 0` on `packages/db`, `packages/domain/src/commands/profile`, `packages/domain/src/queries/profile`, `packages/domain/src/command`, `packages/domain/tests/commands/own-sign-ins.test.ts`, `packages/contracts/src`, `apps/web/src/auth`, `apps/web/src/screens`, `apps/web/tests/auth.test.ts`, `apps/web/tests/ready.test.ts`: clean.
- `pnpm copy-lint`: "copy-lint: catalogues and templates are clean".
- `pnpm db:docs` and `machines:docs`: regenerated (`docs/data` changed, `docs/state-machines` did not).
- Through the lock: `pnpm typecheck` "Tasks: 12 successful, 12 total"; `pnpm format:check` "All matched files use Prettier code style!"; `pnpm build` "Tasks: 2 successful, 2 total"; `pnpm --filter web js-budget` "Every page is within its budget (87 pages)."
- Not run: the whole-repository `pnpm lint` (the final check at done; every touched folder was linted); journeys (no screen yet).

**`EXPLAIN (ANALYZE)` under RLS** (`app_user`, a person's request context; the local table holds 79 sessions and 10 phones)
- Sessions: `Seq Scan on sessions` (79 rows, 0.136 ms; at this size the planner prefers it); with `enable_seqscan = off`, `Bitmap Index Scan on sessions_user_idx`, 0.129 ms, so the index serves it as the table grows.
- Phones: `Index Scan using mobile_devices_live_device_idx`, 0.152 ms.

**Skills loaded:** `add-command`.

**Assumptions (decisions the brief did not settle)**
- M2: the first password of an invitation is not mailed (nothing anyone had changed). "Authenticator removed": no screen removes one's own app (`/two-factor/disable` is off over HTTP and no action calls it); the only removal is an Executive's reset, which already mails `mail.twoFactorReset`, so no new mail was added for it. A reused authenticator code (ASVS 2.8.5, named in the finding but not in the brief's list) is refused as before but not mailed; the lead may want it added.
- M2: the mails are awaited inside the hook (Better Auth's adapter runs without a transaction, so each write has committed by then), not deferred with `after()`, so the suites can see them; a slow mail lengthens that one answer.
- L8: a refused call raises (42501) rather than answering no rows, so a misuse shows in the logs.
- L12: readiness gained a check, `realtime_policies`, rather than a log line. The migration needs the hosted migrating role to create policies on `realtime.messages` (Supabase's `postgres` role can in the SQL editor; not tried, no hosted access). Locally `realtime` and `auth` are owned by `supabase_admin` and the migrator cannot create in them, so the channel test runs the migration's own text against stand-in schemas in a rolled-back transaction; the spike on the hosted project stays the proof against Supabase's Realtime server.
- L1: a new session reason `signed_out_by_user` (labelled "Signed out by the person" on the administrators' sessions screen); a phone uses the existing `revoked` with the person in `revoked_by` ("Signed out from the website"). No event is emitted: `auth.session.revoked` is the administrators' (its payload says `admin`) and has no subscriber. The current password will be checked in the server action through Better Auth's `verifyPassword` (in-process, capped at 5 a minute per address) before the command, in the next lane.

**Unfinished or uncertain**
- Not built yet (next lane): L9; L1's server actions, the panel on Settings › Profile and its journey with axe; L3.
- The migrations are numbered 0292 to 0295 after `main`'s 0291; the lead renumbers them.

### 01-12-2026, seat (cloud VM, worktree `sr1-hardening`, Postgres 54331, app 3031): done
Continued from `6d7e4f1a0` after the lead read the early check. `main` was not taken in.

**What was built**
- **L9, JSON routes.** `refuseNonJson()` beside `readTextWithin` in `apps/web/src/request-body.ts` (with `saysJson()`): 415, `validation_failed` with the reason `content_type_not_json` (`notJsonFailure()` in `apps/web/src/api-failure.ts`, copy `errors.content_type_not_json`), for any type other than `application/json` (any parameters, any case) or none, asked before the body is read. Used by every route the reviewer lists: `/api/v1/auth/mobile/token`, `/refresh`, `/revoke`, `/api/v1/sync/push` and `/api/v1/ingest/leads`. `apiJson()` in `api-failure.ts` sets `Content-Disposition: attachment`; `apiFailure()` answers through it (every error envelope), and so do the JSON answers of the mobile, sync, ingest, files, Tally connector, voice, ringing, Realtime token, integration health and replay, and health routes.
- **M2, follow-up from the review of the early check:** each account mail's wait is bounded: `ACCOUNT_MAIL_TIMEOUT_MS` = 5 seconds in `create-auth.ts` (the SES client sets no time limit of its own, so this is the bound); past it the answer goes out, the send carries on, and the wait is logged as `auth.mail_failed`, as is a later failure of that send.
- **L1, "Where you are signed in".** Server actions `apps/web/src/actions/sign-ins.ts`: `listOwnSignIns` (the current session marked from the session itself), `endOwnSession` and `signOutOwnPhone`, each checking the current password first through Better Auth's `verifyPassword` (in-process; `/verify-password` is capped at 5 a minute per address by `RATE_LIMIT_RULES`; a wrong one answers `password_incorrect`), then the command; the password is never passed on or recorded (contracts `EndOwnSessionRequest`, `SignOutOwnPhoneRequest`). Ending the current browser is refused (`session_is_current`; the profile menu's Sign out does that). Screens: `components/profile/sign-ins-section.tsx` (server, on Settings › Profile under the password change), `sign-ins-panel.tsx` (browsers with this one marked, then phones, Sign out per row) and `sign-out-form.tsx` (the dialog asking for the password, loaded on first use with the dialog's and toasts' libraries). `useDeviceName` moved to `components/users/device-name.ts` (re-exported from the sessions sheet). Copy `profile.signIns.*`.
- **L3, the password box.** `PasswordInput` in `packages/ui/src/password-input.tsx` (exported from the index and as `@shakti/ui/password-input`): a Show password toggle inside the box on its right, centred on its line, `aria-pressed`, naming the box it controls, drawn once the page runs in the browser; a plain strength line under a new password (characters typed against the minimum, then that the breach check runs on save), read out politely. The field hooks it needs moved to `packages/ui/src/field-control.ts` (re-exported from `field.tsx` and `input.tsx`), so the public pages load no other part of the kit. `apps/web/src/components/auth/password-text-input.tsx` gives the auth forms' look and messages; used on sign-in, set-password (password with the strength line, confirm), change password (current, new with the strength line, confirm) and the authenticator set-up's password; the sign-out dialog uses `PasswordInput` itself. Copy `fields.password.*`.
- Journey `apps/web/e2e/sign-ins.spec.ts` (2 journeys, axe on the sign-in page, the profile with the panel and the open dialog); the seed gives each project a field engineer with one phone signed in (`signInsUsers`, `e2e/setup/seed.ts`, `e2e/support/users.ts`).
- Documents: API §1 (content type), SECURITY §2 (passwords), design system §6 (password box).

**Tests added or changed in this lane**
- `apps/web/src/request-body.test.ts`, 2 new (unit): JSON in any case and with parameters passes; other types or none answer 415 with the envelope and the attachment header.
- `apps/web/tests/mobile-auth.test.ts`, 3 new: token, refresh and revoke answer 415 and sign in, rotate or revoke nothing; a typed JSON body still works.
- `apps/web/tests/sync.test.ts`, 1 new; `apps/web/tests/lead-ingest.test.ts`, 1 new: 415 and nothing applied or recorded; the success answers are attachments.
- `apps/web/tests/auth.test.ts`, 1 new: a mail that hangs does not hold the answer past its bound, and is logged.
- `packages/ui/src/password-input.test.tsx`, 3 new (unit): hidden at first with no toggle in the server's HTML; the field's id, error and description plus the strength line; no strength line unless asked.
- `apps/web/e2e/sign-ins.spec.ts`, 2 journeys.

**Checks run** (all through the lock)
- `pnpm typecheck`: "Tasks: 12 successful, 12 total". `pnpm format:check`: "All matched files use Prettier code style!". `pnpm copy-lint`: "catalogues and templates are clean". Whole-repository `pnpm lint`: exit 0.
- Unit tests: `@shakti/db` "Tests 171 passed (171)"; `@shakti/domain` "Tests 3253 passed (3253)"; `@shakti/contracts` "Tests 347 passed (347)"; `@shakti/ui` "Tests 110 passed (110)"; `web` "Tests 1357 passed | 1 skipped (1358)".
- `pnpm build` and `pnpm --filter web js-budget`: "Every page is within its budget (87 pages)"; `/settings/profile` 197.3 kB of 200, `/sign-in` 168.1 of 175, `/two-factor` 167.1, `/set-password` 166.2. The first build of this lane went over on many pages (a `'use client'` module keeps every export, and the kit's index and `field.tsx` brought `tailwind-merge` to the public pages); the password box's own module, the field hooks' module, the lazy dialog and the device name's module brought every page back under.
- Security suite files of this slice, on the slot database: web `auth`, `ready`, `mobile-auth`, `lead-ingest` "Tests 96 passed (96)" (`sync.test.ts` "Tests 60 passed" with `mobile-auth` and `lead-ingest` earlier in the lane); domain `own-sign-ins`, `agent-refusals`, `reader-parity` "Tests 79 passed (79)"; db `identity-scope`, `realtime-policies`, `mobile-devices`, `user-company-scope`, `grants`, `enum-sync` "Tests 335 passed (335)".
- **The whole `pnpm test:security` is not clean on the slot database now, and needs a fresh one.** First run of the lane (after the journeys' seed): db "1 failed | 2353 passed", `alert-counts.test.ts` refused by the e2e seed's own `agent_configs` row for `agent:copilot` in company 3 (the suite inserts the same scope); a database the seed has not touched does not have it. I then ran `turbo run test:security --continue` without `--concurrency=1`, so the three suites ran at once on one database; that left the domain suites' stock balances on the role × company fixture's bin, and since then `projects`, `schedule` and `role-entity-matrix` fail to clean the fixture (`stock_balances_bin_fk`), with knock-on failures in the domain and web `projects` tests. None of these touches this slice's files. The lead's run on a fresh slot database is the proof; the last whole clean run on a fresh database is the early check's (db 2354, domain 1817, web 558).
- Journeys (`pnpm build`, `pnpm --filter web e2e:seed`, then `playwright test e2e/sign-ins.spec.ts e2e/public.spec.ts e2e/profile.spec.ts e2e/admin.spec.ts`): both sign-ins journeys pass in desktop-light, desktop-dark and phone, with axe; "the sign-in page sends only the words it uses, within its weight (WEB-1)" passes in all three. Every other failure is a screenshot against the baselines, expected on this VM and on pictures this slice changes (sign-in, set-password, two-factor, profile, which is now longer), plus the profile journey's retry, which cannot reuse its first try's authenticator code; no picture is committed. The lead makes the Linux baselines (`sign-ins.spec.ts` takes none).

**For the lead**
- A fresh slot database, then `pnpm test:security` (above).
- L12: the hosted migration on dev is the proof that the migrating role can create the policies on `realtime.messages`.
- `packages/ui/package.json` gains an `exports` entry (`./password-input`); no `scripts` key changed, so it is not a checks change.

**Follow-up, not built:** a mail for a reused authenticator code (ASVS 2.8.5), as the lead decided.

**Assumptions (decisions the brief did not settle)**
- L9 covers the routes the reviewer lists, as the lead's note says. The other routes our own clients call with JSON (`/files/presign`, `/files/{id}/complete`, `/ask`, `/voice/*`, `/realtime/token`, `/connector/tally/*`, `/admin/integrations/replay`) are not checked yet, though every one of their clients sends `application/json`; the QStash workers and the vendors' webhooks keep their own types (LiveKit sends `application/webhook+json`, Exotel a form). Their answers and every error envelope are attachments already.
- 415 is answered with the code `validation_failed` and its own reason rather than a new error code, so `ERROR_CODES` and the published envelope stay as they are.
- A failed password check before a sign-out is not written to the audit trail (it is capped, and the sign-out itself is audited by its command).
- The toggle is drawn only once the page runs in the browser: it does nothing without script, and the public pages stay within their weight.
- The strength line counts characters and says the breach check runs on save; the breach check itself stays on the server.

**Skills loaded:** `add-command` (in the first lane).

