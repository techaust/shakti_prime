# SR1 Internal security review (ASVS L2) and fixes, pentest scope pack (Phase 7)

| | |
|---|---|
| Branch | `feat/sr1-security-review` on GitHub, from `main` `4534c16e` (last migration 0291) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)) |
| Usage | briefed 30-11-2026 06:45 UTC; builder on Opus 5.5 at high effort, started and at its early check on 30-11-2026, in the lead's cloud VM (worktree `sr1-security-review`, Postgres 54333) |
| State | merged: part one #328 (30-11-2026), part two #348 (22-12-2026) |
| Next step | none here; M1 and M3 are `sr1-sessions-lockout`'s, and M4 waits on the owner ([STATUS](../../10-status.md#waiting-on-the-owner)) |

## Brief
Build [phase7 §4 SR1](../../03-roadmap-appendix/phase7.md#4-slices-in-detail) with question 3 as decided, in two parts. This lane is part one: the review.

1. **The walk:** OWASP ASVS 4.0.3 Level 2, every requirement, over `main` as it stands: every route under `apps/web/src/app/api`, every server action, every command and query in `packages/domain`, the workers, the proxy, auth, the field app's API, the Tally connector's routes and the voice agent.
   - For each requirement record: met, not met or not applicable, with evidence (a file and line, a test, or a document section).
   - Add SECURITY §9's and §11's deferred items, the dependency scan (`pnpm audit`, the lockfile) and the secret scan's state.
   - Write it to `docs/04-architecture-appendix/asvs-l2.md` (docs are edited by hand, no Prettier).
2. **Findings** are ranked high, medium or low, each with its evidence and the fix you would make, in the run file's Report section.
   - Prove each high with a failing test committed under `packages/db/tests/security`, `packages/domain/tests` or `apps/web/tests`, marked `.fails` so CI stays green and the fix flips it.
   - Fix nothing in this part. Fixes come in their own lanes after the lead's triage, since ten slices merge meanwhile.
3. **The pentest scope pack**, `docs/13-client-packs/pentest-scope.md`, for the owner's CERT-In empanelled auditor:
   - the environments (staging only);
   - the roles and the test accounts to create on staging (named, never with passwords);
   - what is out of scope (production, the vendors' own systems);
   - the rules of engagement;
   - how findings come back.
4. The phases still being built (the queue of ten) are not reviewed here. List them as "after the queue" so part two walks them.

**Early check (Tier A), which ends this lane:** the walk, the findings with their `.fails` tests and the scope pack committed, then push `report: sr1-security-review early check` and stop.

Files owned: the ASVS page, the scope pack, the `.fails` tests.

Do not touch: any source file outside tests.

Review checklist: every ASVS L2 requirement has a verdict and evidence; each high has a failing test; nothing fixed in part one; no secret or password written anywhere.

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

**Built beside you (from 30-11-2026):** Phase 6's AU1 and Phase 7's DP1, HP1, LT1 and SR1, each on its own seat; the integration queue of Phases 3 to 5 merges meanwhile (J3, H3, FN3, J6, FN4, F4, D2, TC3, J9, TC4), so `main` moves under you: touch no file those slices own, and keep to your own files and the shared registration points.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### 30-11-2026, the lead's cloud VM: early check
Part one only: the review, the findings and the scope pack. Nothing in the source was changed.

**What was built**
- `docs/04-architecture-appendix/asvs-l2.md`: every ASVS 4.0.3 Level 1 and Level 2 requirement over `main` `4534c16e` with its verdict and evidence; SECURITY §9's and §11's deferred items with their state; the dependency and secret scans; the slices left for part two ("After the queue").
- `docs/13-client-packs/pentest-scope.md`: the scope pack for the CERT-In empanelled auditor (staging only, what is in scope with how each caller proves itself, 14 test accounts by role and company and three machine credentials, all named and none with a password, what is out of scope, the rules of engagement, how findings come back, and the steps before the test).
- No test: no finding is high, so there is no `.fails` test to commit (the brief asks one per high).

**How the walk was done**
- Read every route under `apps/web/src/app/api` and the `(bos)` PDF route, the proxy, the CSP and headers, the auth module (`create-auth.ts`, the mobile token, bearer, refresh and sync routes, the voice and Realtime tokens), the webhook checks, the QStash checks, the Tally connector's signature path, the ingest route, the file routes, and the voice agent's logging.
- Listed all 295 registered commands with permission, scope, `peopleOnly` and `alsoRequires`, and looked for writes guarded by a read or self-service permission; checked that every exported server action reaches `signedIn()` (directly or through its file's helper) before a command or query.
- Migrated and seeded the slot's database, then queried it: all 147 `public` tables have row security enabled and forced; the only `true` policies are the auth module's and the outbox publisher's own roles; every definer the application can call (of 285) is a trigger, checks a permission or a platform principal in its body (through `app.has_perm`, `app.scope_ok` or the `require_*` helpers), or answers only the caller's own rows (`app.hr_own_manager_name`, `app.project_is_mine`), with the one exception below (SR1-L8); every definer that touches a cost table checks its cost or platform permission; Supabase's `anon` and `authenticated` roles reach no table and no non-extension function.
- Probed for the usual highs and found each closed: open redirects (`safeReturnPath`, Better Auth's origin check on the set-password link), SSRF (push endpoints allow-listed, the renderer blocks the network, no fetch of a person's address), SQL injection (`sql.raw` only with constants), XSS sinks (none), CSRF on cookie routes (origin checks or a JSON body), token checks (algorithm, issuer, audience pinned), signature checks (constant time, empty secret refused), dev-only routes (refused on every hosted runtime), zip bombs (`zip-guard.ts`), the sync push's dated fields (the server's time wins), and the cost tables (Tally purchase vouchers, PO rates, receipt rates, warranty costs, movement costs all gated).

**Findings**

No high.

| # | Severity | ASVS | Finding and evidence | The fix I would make |
|---|---|---|---|---|
| SR1-M1 | medium | 3.3.2 | A website session lives 12 hours idle and 7 days in all (`packages/contracts/src/auth/enums.ts:34`, `:35`); Level 2 asks for 12 hours in all or 30 minutes idle. The field app's refresh token lives 30 days. | Ask for the password and second factor again every 12 hours (absolute 12 hours, or a fresh second factor at 12 hours that keeps the session); keep the phone's 30 days but ask for the authenticator code again at 12 hours for the three roles that need one. An owner's decision if the working day needs longer, recorded in DECISIONS. |
| SR1-M2 | medium | 2.2.3, 2.5.5, 2.8.5 | Nobody is told when their own sign-in details change: no mail after a password change or reset, an authenticator app set up, new backup codes, or a reused authenticator code. The only such mail is the Executive's reset (`mail.twoFactorReset`); the catalogue's mails are `setPassword`, `resetPassword`, `signInAttempts`, `twoFactorReset`, `purchaseOrder`. | One mail per event, sent after the commit from the after hook that already writes the audit row (`SESSION_EVENTS`, `create-auth.ts:61`, and `onPasswordReset`), saying what changed, when, and what to do if it was not them; copy in `mail.*` of `en.json`. |
| SR1-M3 | medium | 2.2.1 | The website's sign-in lock counts one account from one address; across addresses the account-wide count only mails the owner every tenth failure (`docs/07-security.md` §2, an accepted trade-off). With Turnstile solved per try and many addresses, failures on one account are not held under Level 2's 100 an hour. The field app's sign-in holds it (10 per account per 15 minutes, `mobile-routes.ts:67`). | An account-wide cap of failed sign-ins in the shared store (for example 50 an hour), answering the same "locked" wait whatever the address, so a stranger can slow an account down but not open it; the owner's mail stays. The owner weighs this against the lock-out risk SECURITY §2 names. |
| SR1-M4 | medium | 1.14.5 | No Supabase network restriction on any environment (SECURITY §9, a target before production): the database answers any address that has a role's password. | Before production: Supabase's network restrictions to Vercel's and the workers' egress, or, since Vercel's egress is not fixed, Supavisor in transaction mode only with SSL enforced and the direct port closed; the owner's settings, with the address list recorded in DEPLOY. |
| SR1-M5 | medium | 8.3.2, 8.3.3 | People cannot ask for their data or its erasure, and there is no privacy notice with a grievance contact. | DP1, being built beside this slice (the Phase 7 design, question 4). |
| SR1-L1 | low | 3.3.4 | A person cannot see or end their own website sessions or phones; only an Executive sees a person's phones (`apps/web/src/actions/field.ts`), and a password change can end the other sessions. | A "Where you are signed in" list on Settings › Profile with "Sign out" per session and phone, behind the current password. |
| SR1-L2 | low | 8.3.1, 13.1.3 | The Exotel inbound secret is a path segment (`/api/v1/webhooks/exotel/incoming/[secret]`, the applet signs nothing), so it sits in Vercel's request log; the set-password link carries its token in the address (one use, an hour, `no-referrer`). | Keep both (vendor and email constraints); rotate `EXOTEL_INCOMING_SECRET` on the 6-monthly schedule and limit who reads Vercel's logs; record the acceptance in DECISIONS. |
| SR1-L3 | low | 2.1.8, 2.1.12 | No strength meter and no "show password" control on the set-password, change-password and sign-in forms (`apps/web/src/components/auth/*.tsx`). | A show-password toggle on each password field in `packages/ui`, and a plain strength line (length and the breach check) under new-password fields. |
| SR1-L4 | low | 8.1.4, 11.1.2 to 11.1.4, 12.1.3 | Caps exist for sign-in, the field app, ingest, the connector and Realtime only; server actions and queries have none per person, and uploads have no quota per person. | A per-person cap in `toResult()` (for example 120 actions a minute, `rate_limited` above), and a daily upload count per person in `files.upload.begin`; numbers as named defaults after LT1 measures real use. |
| SR1-L5 | low | 2.3.2 | No security key (FIDO2, passkey) option beside the authenticator app. | Better Auth's passkey plugin as a second factor the person may choose; after go-live. |
| SR1-L6 | low | 2.4.5 | Password hashes have no secret pepper. | An HMAC of the password under a KMS-held key before Argon2id, applied at each person's next sign-in. |
| SR1-L7 | low | 6.4.2 | The signing secrets (`BETTER_AUTH_SECRET`, `MOBILE_JWT_PRIVATE_KEY`, `BOS_JWT_CURRENT_KEY`, `WHATSAPP_BUTTON_SECRET`) live in the function's environment; only field sealing uses KMS. | Accept for now (Vercel's encrypted variables); move the JWT signing to KMS asymmetric keys if the auditor asks. |
| SR1-L8 | low | 4.1.3 | `app.user_grants(uuid)` is executable by `app_user` and answers any person's name, email, authenticator state and grants without a check (DATABASE §4.1 lists it as an exception because it runs before a request context exists). No request path passes it another person's id. | Refuse a call made inside a request context for another person (`app.user_id() is not null and p_user <> app.user_id()`), and a security-suite test that a request cannot read another person's grants. |
| SR1-L9 | low | 13.1.5, 13.2.5, 14.4.2 | JSON routes parse the body without checking `Content-Type` (`/api/v1/sync/push`, `/api/v1/auth/mobile/*`, `/api/v1/ingest/leads`), and API answers carry no `Content-Disposition: attachment`. All are bearer, key or signature routes, so no CSRF follows. | One helper beside `readTextWithin` that answers 415 for a type other than `application/json`, used by every JSON route; `Content-Disposition: attachment` in the API answer helper. |
| SR1-L10 | low | 8.3.5 | Reads of personal data are not audited (writes are; so are recordings played and tokens issued). | An audit row for the reads that matter under DPDP (a customer's 360 view, the data export DP1 builds), keyed by request id, with no personal value. |
| SR1-L11 | low | 10.3.3 | No review on record of the DNS of `shaktiprime.com` for dangling records. | The owner lists the records; the pentest checks them (scope pack §3). |
| SR1-L12 | low | §11 item 5 | The Realtime channel policies are a hand-run SQL file (`docs/04-architecture-appendix/realtime/realtime-policies.sql`), not a migration, and the spike-only send policy is dropped by hand. Private broadcasts fail closed without a policy, and the payload is ids only (`app.ringing_wake`), so the risk is drift, not a leak today. | A migration that creates the policies when `realtime.messages` exists (`to_regclass`), a readiness check that the spike policy is absent, and the channel-policy test the spike describes. |

Informational, for the pentest: the caller's address is the first `x-forwarded-for` hop (`apps/web/src/auth/client-address.ts`), which is safe only while Vercel overwrites that header; the sign-in lock and every per-address cap depend on it.

**Tests added:** 0 (no high finding).

**Checks run**
- `pnpm audit` (all workspaces): "All found vulnerabilities were already reviewed and decided to be ignored", 3 ignored, 3 moderate.
- A pattern search of all 3,610 commits' patches for key-shaped strings: none. gitleaks was not run (no Docker here); CI runs it.
- The slot database: `pnpm db:migrate` and `pnpm db:seed` through the lock ("db: migrations applied", "db: seeds applied"), then the catalogue queries above.
- `pnpm format:check` through the lock: "All matched files use Prettier code style!"
- `tools/integration/check-doc-links.py`: "bad 6", all six in `docs/runs/phase3/r3-warranty.md` and `docs/runs/phase5/tc2-tally-ingest.md` as they are on `main`; none in this slice's files.
- `pnpm typecheck` through the lock: "Tasks: 12 successful, 12 total".
- Not run, nothing they check changed: lint (no code folder touched), unit tests, `pnpm test:security` (no schema, policy, definer, command or query touched), `copy-lint` (no `en.json` change), `db:docs` and `machines:docs`, `build` and `js-budget`, journeys (no screen).
- `EXPLAIN (ANALYZE)`: none; no list or search was added.

**Skills loaded:** none; the brief names none, and the slice adds no command, table or screen.

**Assumptions (decisions the brief did not settle)**
- Level 2 means every requirement marked L1 or L2 in ASVS 4.0.3; L3-only and deleted requirements are left out. Backups (8.1.5, 8.1.6) are L3, so they are not a finding; DR1 owns them and the §9 table names them.
- Verdicts are three: met, not met, n/a. A partial gap is "not met" with the finding that names it.
- Severity: high is a path an outsider or a signed-in person can use today to reach another company's data, cost data, another person's account or code execution; medium is an unmet Level 2 requirement with a plausible path, or a control SECURITY names as due before production; low is hardening and defence in depth.
- SR1-L12 was medium until `app.ringing_wake` showed private, fail-closed broadcasts carrying ids only.
- The scope pack names the test accounts by display name, role and company; the owner chooses the mailbox the invitations reach.
- The two new pages have no row yet in `docs/04-architecture-appendix/readme.md`, `docs/13-client-packs/readme.md` or `docs/00-start-here.md`, which are outside this slice's files; one line each at integration.

**Unfinished or uncertain**
- Hosted settings were not read (the lane forbids it): Vercel's preview protection, Realtime's "Allow public access", the DNS, Vercel's handling of `x-forwarded-for`, and whether the hosted projects' `anon` and `authenticated` roles reach as little as the local database's. Each is in the scope pack.
- Part two walks the queue (J3, H3, FN3, J6, FN4, F4, D2, TC3, J9, TC4) and the slices built beside this one (AU1, DP1, HP1, LT1) once they merge.

### 21-12-2026, the lead on the PC: part two (#348) takes `main` through #427
- `main` taken in by `b6df33191` (the move to stack A, #416 to #427); `main` added no migration after 0409, so 0410 to 0413 keep their numbers and `pnpm db:generate` reports no changes. Conflicts resolved by hand: `js-budget.json` (`/customers` takes `main`'s 246 kB; `/settings/profile` 206 kB, measured 203.8 kB with the sign-ins panel and `main`'s libraries), the health route's two imports, and the readiness check's Realtime policies kept in the API, DEPLOY and INCIDENTS text `main` rewrote for Amplify; one comment naming Vercel made general.
- Passed: install, lint (whole repository), format, copy lint, generated files, typecheck, `db:verify`, audit, build with `.env` aside, the JavaScript budget, the secret scan over the branch's commits, and the journeys of profile, sign-ins, public, schedule and visits on the host. Unit tests, each workspace alone: domain 4,252, web 1,729 (19 skipped), db 208, tally-connector 145 (4 skipped), field 151, contracts 377, tokens 146, ui 110, voice-agent 62, voice 51, copy-lint 20. Security suite: web 750 (3 skipped); domain 2,741 of 2,742 in the full run, its `orders.test.ts` failing only between 18:30 and 24:00 UTC (the midnight-in-India follow-up) and passing whole after it; db 3,552 of 3,554 in the full run, the two misses 20-second timeouts in the Phase 4 and Phase 5 definer sweeps on the loaded PC, each passing alone.
- Typecheck and build need `NODE_OPTIONS=--max-old-space-size=4608` on the PC: the first integration run ran out of heap on both.
- Ten Linux baselines remade, one project at a time on a fresh database, and looked at: the desktop profile (light and dark: the sign-ins panel), the schedule board's day (desktop light and dark: the three E2E sign-ins engineers' rows), the visit clash dialog and the free-times booking dialog (all three projects: the same engineers in the list, and the masks follow the page behind). A run without updating then passed 35 of 35 in each project.
- CI's run on `c77c74be6` failed the clash and free-times dialogs in every project: the masks over the page behind each dialog sit where the whole journey set's rows put them, which five journeys alone do not. Remade from a run of every journey, one project at a time on a fresh database, with `--update-snapshots=changed`: the clash dialogs came out identical to CI's own, and the free-times dialogs one pixel shorter than CI's, so those three are CI's own pictures (the same on its retry). The later pictures of both journeys (the board's day, time away, the assistant's proposal) passed in that run. The PC's other failures in it (HR, margins, stock, sign-in steps, customers) were timeouts on the loaded PC that CI's run passed, and the two pictures they rewrote were put back.
- CI's run on `87b15fc0f` then failed only the free-times dialogs, CI's own picture now one pixel shorter than its earlier one: `snap()` grew the screen to the length of the page behind a dialog taller than the screen, which other journeys change, and a top at half a pixel made the picture one pixel taller or shorter from run to run. `snap()` takes `screenHeight`, and the clash and free-times dialogs are pictured on a 1,400-pixel screen; their six pictures were remade from a second run of every journey, one project at a time on a fresh database, where both journeys passed at the first try in every project. The PC's other failures in that run were again timeouts on the loaded PC, and the four pictures they rewrote were put back.
