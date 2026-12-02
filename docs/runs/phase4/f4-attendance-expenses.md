# F4 Attendance and expense capture (Phase 4, wave 3)

| | |
|---|---|
| Branch | `feat/f4-attendance-expenses` on GitHub, from `main` `898f389c` (F2 #312 merged) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): capture only (approval, regularisation and the export are Phase 5's), a selfie kept 90 days |
| Usage | briefed at lead 5h 15 %, 29-11-2026 12:40 UTC; built by Opus 5.5 at high on the seat's own account (early check and done 29-11-2026); fix round by Opus 5.5 at high on the seat's own account (29-11-2026) |
| State | ahead-prepped on `prep/f4-attendance-expenses` after D2 (#347): `main` `31e56c06` and D2's head `60a5c8fc5` taken in, migrations 0317 to 0319, every check part and the three projects' baselines green (01-12-2026) |
| Next step | the pull request (it changes `js-budget.json`, so it waits for the owner's `checks-ok`); the phone's cached photo copy is a follow-up waiting on the owner's go-ahead for `expo-file-system` |

## Brief
Build [phase4 §8.5](../../03-roadmap-appendix/phase4.md#85-f4-attendance-and-expense-capture) as written, with question 8 (a) (capture in Phase 4 on the tables DATABASE plans; approval, regularisation and the export are Phase 5's HR2, FN5 and HR4). The contracts are [API §3.2](../../06-api.md)'s `POST /attendance/check-in` and `POST /expenses`. Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands). Points the design leaves to you, settled here:

1. **Tables** (DATABASE §6: `attendance_sites`, `attendance_events`, `expense_claims`, `expense_lines`), each with `entity_id` and fail-closed row security:
   - `attendance_events` and the claims are a person's own: `own` reads and writes them through HR1's `employees` row for the signed-in person (`employee_id`); HR2 and FN5 add the team and Accounts readers, so give no wider reader now except the Executive and HR's `hr.*` read where HR1's policies already name one (say which in the report).
   - `attendance_events` is append-only (a correction is HR2's regularisation). `needs_review` is set outside the geofence or with an accuracy worse than the geofence; the distance to the nearest site is stored.
   - `attendance_sites` (an office or hub with its point and radius, default `WORKSHOP_DEFAULTS.attendance.geofenceMetres` = 200, named default) are kept by holders of an HR or admin permission HR1 already uses (name it); empty until the client gives them (§10).
   - Amounts are `numeric(14,2)` INR; `over_limit` stays false with no limit set (a named default until HR-3), its column and the rule's hook ready.
2. **Commands:** `hr.attendance.check_in` (in or out; a site check-in at the visit's site where `projectId` and `siteId` are given, for the engineer's own assignment only) and the `expense-claim` machine's `create` and `submit` (`MACHINES_IN_USE`), with a draft's lines edited before submit (`finance.expense.claim.update` or within `create`, your call, stated). `submit`'s guard: at least one line, each with its receipt photo. Each idempotent by the client's id (F2's push gives it), audited with no amount in the audit values beyond the claim's total, with its denied, wrong-company and happy-path tests and in the agent refusal sweep.
3. **Routes:** `POST /api/v1/attendance/check-in` and `POST /api/v1/expenses` per API §3.2, with the mobile bearer (F1) and the web session, each through `executeCommand()`. A check-in outside the geofence is recorded for review, never refused.
4. **Sync:** add `attendance_sites` and `expense_claims` (with their lines) to F2's collections registry (`packages/domain/src/sync/collections.ts`), each with its DTO, scope rule and conflict rule (a submitted claim is server-authoritative: `state_changed`), and the app's WatermelonDB schema and models. The check-in and the claim commands go through F2's outbox and push, so both work with no network (FLD-01).
5. **Photos:** the selfie (file purpose `attendance_selfie`, kept 90 days by the retention list and the files sweep, never used for face matching) and the receipt (purpose `expense_receipt`), each a new purpose carried in `app.file_purpose_grant()` and `files_purpose_check` with every purpose of `main`'s latest. The app takes the photo with its place and time, keeps it on the device, and uploads it in the foreground through `/api/v1/files/presign` and `/complete` before the command that names it is pushed (the outbox holds the command until its file has an id). Those two routes accept the mobile bearer from this slice (their auth only, beside the web session, with tests); F5 adds compression, background upload and resume after a restart.
6. **Screens:** the app's Check in (in or out, the selfie, the distance and "marked for review" shown plainly) and My expenses (a draft claim, lines with category, date, amount, project or overhead, the receipt photo, submit; the list with each claim's state); the web's My expenses for office staff (create, add lines with the receipt upload, submit, the list), with its menu entry under the person's own pages and the shared pages' budgets in `js-budget.json` as measured. Journeys: an office person creates and submits a claim on the web, and a submit without a receipt is refused, with axe and snapshots. The app's screens get jest tests, and FLD-01's offline run (F2's LokiJS harness): a check-in and a claim made offline sync once, with no duplicate.
7. **Acceptance:** FLD-01's attendance and expense tasks offline; HR-01's geofence criterion's capture side (outside recorded with the distance and marked for review); the selfie removed after 90 days by the sweep (a test with a moved clock).

**Early check (Tier B):** once the tables, the commands, the two routes and their tests are committed, write a short report and push `report: f4-attendance-expenses early check`, then stop.

Files owned: the four tables and their migrations; `packages/domain/src/commands/hr/attendance*.ts` and `packages/domain/src/commands/finance/expense*.ts` and their queries; the two routes; the app's Check in and My expenses screens; the web's My expenses.

Do not touch: approval, rejection, reimbursement and regularisation (HR2, FN5); the export (HR4); the app's job screens (F3); push notifications and background uploads (F5); HR1's employees, shifts and leave beyond reading them.

Review checklist: a person reads and writes only their own events and claims on both pools; a check-in outside the geofence is recorded and marked, never refused; no duplicate event or claim from a retried push; the selfie's 90 days hold and it reaches no one beyond the person and HR; the mobile bearer on the file routes checks the device and the person as F1's routes do.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 4 design](../../03-roadmap-appendix/phase4.md) (§1, §3, §4, §5, §10, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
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
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>". Commit it with the subject `report: f4-attendance-expenses <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: f4-attendance-expenses blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last (0282 on 29-11-2026). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (29-11-2026):**
- `j5-scheduling` (crews, schedule slots, unavailability; its `schedule_slots` collection in F2's registry), `j6-qc-costs` (checklists and QC; its collections), `j3-documents`, `fn3-collections`, `h3-stock-counts`, `r3-warranty`, `tc2-tally-ingest`, `d2-dispatch`: each may add a file purpose, a collection or a `WORKSHOP_DEFAULTS` block beside yours.

On `main` already: J1 (projects), J2 (loans), F1 (the field app and mobile sign-in), F2 (the sync engine), HR1 (employees, shifts, holidays and leave), H2, U2, FN1.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are `en.json`, `WORKSHOP_DEFAULTS`, the permission catalogue and seed, the event catalogue and worker registry, `MACHINES_IN_USE`, the file purposes, the print registry, the testing lists and the retention list, `nav.ts`, `turbo.json` and `.env.example`.

## Report

### Early check, 29-11-2026, seat (cloud VM, worktree `/home/user/shakti-wt/f4-attendance-expenses`, Postgres 54331)

Skills loaded: `add-table`, `add-command`.

**Built (the tables, the commands, the two routes and their tests):**
- Schema `packages/db/src/schema/attendance-expenses.ts` (`attendance_sites`, `attendance_events`, `expense_claims`, `expense_lines`) and `files.ts` (the two purposes, the selfie sweep's index); migrations `0283_f4_attendance_expenses.sql` (generated; `files_purpose_check` widened `NOT VALID`) and `0284_f4_attendance_expenses_rls.sql` (row security forced on all four, column-by-column update grants, `app_reader` select, the append-only trigger on check-ins, `app.expense_claims_guard()`, the invoker helpers `app.expense_draft_is_mine()` and `app.expense_line_refs_ok()`, `app.file_purpose_grant()` at its latest with the two purposes, and `files_attendance_selfie_hr_read`).
- Permission `hr.attendance.record` (own, every staff role): catalogue, seed, description, role-editor label, SECURITY §3.2 row.
- Contracts: `packages/contracts/src/hr/attendance.ts`, `packages/contracts/src/finance/expenses.ts`; `api/attendance.ts` and `api/expenses.ts` tightened (below); `api/files.ts` purposes and the selfie-is-a-photo rule; `API_ERROR_REASONS`; the endpoint catalogue's auth for the two routes.
- Domain: `commands/hr/attendance.ts` (`hr.attendance.site.set`, `hr.attendance.check_in`), `commands/finance/expenses.ts` (`finance.expense.claim.create`, `.update`, `.submit`), `commands/finance/expense-limits.ts` (`lineOverLimit`), `hr/geofence.ts` (haversine and `measureCheckIn`), `hr/own-employee.ts`, `files/own-upload.ts`, the purposes and upload limits, `WORKSHOP_DEFAULTS.attendance` (200 m, 90 days) and `.expenses` (no limit per category), the `expense_claim` machine in use and stored, the registry and the index.
- Web: `apps/web/src/auth/bearer-or-session.ts` (one front: a call with `Authorization` passes F1's bearer front, any other needs the BOS's own origin and a session), `apps/web/src/field-capture/routes.ts` and `route-deps.ts`, the routes `api/v1/attendance/check-in` and `api/v1/expenses`; `files/routes.ts` and `route-deps.ts` now take the bearer through the same front (auth only); the error sentences, Activity log labels and code groups, `contract-values.ts`.
- Documents: DATABASE §6.7, §6.8 and the purposes list, API §3.2 and §3.2a, SECURITY §3.2 and §8, `docs/data`, `docs/state-machines`.

**Tests added (54):** `packages/db/tests/security/attendance-expenses.test.ts` 15 (own reads on both pools, HR and the Executive, the selfie's and receipt's readers, insert refusals, one check-in per selfie, outside always for review, append-only, HR keeps offices, draft-only claims and lines, the submit guard in the database, no change after submit, nobody else changes a draft); `packages/domain/tests/commands/attendance-expenses.test.ts` 20 (denied, wrong company and happy path for all five commands, no staff record, someone else's or a pending selfie, no office, nearest office inside and outside with distance, a blurred fix, once by id and once per selfie, a site check-in on one's own visit only, a site with no position, no position and no amount in the audit); `apps/web/tests/attendance-expenses.test.ts` 10 (both routes by bearer and session, once by key and by id, a forged token, an old app, a signed-out phone, a missing selfie or receipt, the file routes with the bearer); unit `geofence.test.ts` 8, `expense-limits.test.ts` 2. Extended: the role × company matrix (fixture rows and rules for the four tables and the two purposes), `files.test.ts`, `grants.test.ts` (`NARROWER`), `enum-sync.test.ts`, the agent refusal sweep (`INPUTS` for the five commands), `purposes.test.ts`, `workshop-defaults.test.ts`, `contract-values.test.ts`.

**Checks:**
- `pnpm typecheck`: Tasks 12 successful, 12 total.
- `pnpm exec eslint --max-warnings 0` on every changed TypeScript file: clean.
- Unit: `@shakti/contracts` 347 passed; `@shakti/domain` 3166 passed; `@shakti/db` 171 passed; `web` 1312 passed, 1 skipped.
- `pnpm test:security` (port 54331): db 73 files, 2180 passed; domain 124 files, 1756 passed; web 45 of 46 files, 538 of 539: `outbox-event-route.test.ts` › "the publisher delivers a subscribed event to its worker through the same path" failed under load and passed alone (25 of 25); it emits nothing of this slice.
- `pnpm copy-lint`: clean. `pnpm format:check`: clean. `pnpm db:docs` and `machines:docs`: regenerated and committed.
- `pnpm build`: Tasks 2 successful, 2 total. `pnpm --filter web js-budget`: every page within its budget (82 pages), after raising `/price-master` from 249 to 250 kB as measured (249.2 kB: F4's error sentences ride in the page's error catalogue; `js-budget.json` changes the checks, so the pull request needs the owner's `checks-ok`).

**`EXPLAIN (ANALYZE)`:** no list or search yet; the person's lists (check-ins, claims) come with the screens and their evidence with them.

**Readers until Phase 5 (asked for by the brief):** check-ins: the person, and `hr.attendance.manage:all` (HR, the Executive); claims and lines: the person, and `finance.expense.verify:all` (the Executive only; Accounts holds it for its company, not all). The selfie: the person (`hr.attendance.record`, own only) and `hr.attendance.manage:all`; the receipt: the person (`finance.expense.submit`, own only). Offices and hubs are kept with `hr.employee.write` (HR1's permission for shifts and holidays) and read by everyone acting in the company.

**Decisions the brief did not settle:**
1. The permission is `hr.attendance.record`: the catalogue's keys take no underscore (`permissions.test.ts`), so `hr.attendance.check_in` names the command only.
2. One receipt per line: the contract's `receiptFileIds` (1 to 5) became `receiptFileId`, as DATABASE's `receipt_file_id` and the brief ("each with its receipt photo") have it.
3. `CheckInRequest` names `siteId` and `projectId` for a site check-in and neither for an office one (it took a site with no project before).
4. A draft's lines change through `finance.expense.claim.update`, which takes the whole list (a line left out is removed), so a phone's last edit is the draft.
5. `POST /expenses` runs `create` then `submit`, each with a key of its own derived from the call's `Idempotency-Key` (`stepKey`, a version-8 UUID of the key and the step); a claim already submitted is answered as it is.
6. With no office named yet, or a visit's site with no position, a check-in is recorded with no distance, outside the geofence, for review.
7. The brief's new purposes `attendance_selfie` and `expense_receipt` are added; the older `selfie` and `receipt` (no writer, no reader) stay as they were. Question for the lead: retire them in a later slice?
8. Upload limits: a selfie is a photo, a receipt a photo or a PDF, each up to 15 MB until F5 compresses them.
9. `manager_approved_by` and `approved_by` are on `expense_claims` now, unused, as DATABASE plans, so FN5 adds no column.
10. A person needs an active `employees` row in the company to check in or claim (`own_employee_missing`); the journeys' office person will need one in the seed.
11. An id someone else already used answers `conflict` (`record_id_taken`).

**Not yet built (after `continue`):** the sync collections (`attendance_sites`, `expense_claims` with lines) and the app's WatermelonDB schema, models, outbox holding a command until its file has an id; the app's Check in and My expenses screens with jest tests and FLD-01's offline run; the web's My expenses with its menu entry, `js-budget.json`, journeys; the selfie's 90 days (the retention list, a platform command and definer, the files sweep, a moved-clock test); `EXPLAIN` evidence; phase4 §8.5's "Built (F4)" note.

### Done, 29-11-2026, seat (cloud VM, worktree `/home/user/shakti-wt/f4-attendance-expenses`, Postgres 54331)

Skills loaded: `add-table`, `add-command` (the early check's lane). Main `4a0309a3` (TC2) taken in by a merge commit (slice-integration §5's helpers); this slice's migrations moved to 0285 and 0286 (`pnpm db:generate`: no changes), and 0287 is new. TC2 redefines `app.platform_only_permissions()` only; this slice redefines `app.file_purpose_grant()` and `files_purpose_check` against main's latest (unchanged by TC2) and adds no platform-only grant (the selfies' sweep uses `files.process`).

**Built since the early check:**
- The lead's point on `bearer-or-session.ts`: the session path keeps the existing session routes' check (`Origin` equal to the BOS's own origin, before the session is read). A new test sends a cross-site call carrying a session cookie (another origin, a look-alike host, `null`) to both routes: 403 each time, the session never read, nothing recorded.
- Sync (`packages/domain/src/sync/collections.ts`, `@shakti/contracts` `sync-records.ts`): `attendance_sites` (the request's companies' offices, archived ones marked; pushes `hr.attendance.check_in`; rule `state`) and `expense_claims` (the person's own claims with their lines, every draft and the rest made within `syncCursorDays`; pushes the three claim commands; rule `state`, so a change to a submitted claim answers `state_changed` with the claim).
- The selfie's 90 days: migration 0287 (`app.attendance_selfies_due(bucket, before, limit)` and `app.drop_attendance_selfie(entity, file, before)`, both `files.process`), the worker's command `files.selfie.expire`, the query `dueAttendanceSelfies`, `apps/web/src/workers/files/expire-selfies.ts` run by the hourly files sweep after the calls' upkeep; DATABASE §4.4 and §7, SECURITY §3.3, API §3.6.
- `apps/field`: the store's version 2 with a schema migration (`attendance_sites`, `expense_claims`, `photos`, and the outbox's `photos` column); `addPhoto()` keeps a photo with its place and time; a command naming a photo's local id waits in the outbox, and every later command of its record waits behind it, until the photo is uploaded in the foreground (`/files/presign`, the bytes, `/complete`, keyed by the photo's local id), then is sent with the office's file id; `src/capture/` (the logic, the device's camera and position behind a `Capture` prop, the screens' reads); the Check in screen (office or one of the person's jobs, the selfie, the distance, and "marked for review" said plainly) and My expenses (claims with their state, a draft's spends with category, day, amount, job or office spending and receipt photo, save or send for approval); the two tabs; the catalogue's words and the copy-lint button keys.
- The web's My expenses at `/expenses` (menu entry My expenses, `finance.expense.submit` at own scope; its own client scope), with `getMyExpenses` and the three claim actions, a receipt uploaded per spend through the shared uploader, and a browser UUIDv7 (`screens/client-id.ts`) for the client's ids.
- The journey `apps/web/e2e/expenses.spec.ts` (Accounts starts a claim, is refused sending it without a receipt, adds the receipt and sends it; axe twice; one snapshot with the day masked) and its seed `e2e/setup/expenses.ts` (Accounts on company 1's staff list).
- `EXPLAIN` spike `packages/domain/tests/spike/attendance-expenses-explain.ts`; phase4 §8.5's Built note.

**Tests added since the early check (17):** web `attendance-expenses.test.ts` +3 (the cross-site cookie call, the selfie removed after 90 days with a moved clock and kept a day before, a check-in and a claim pushed offline once, replayed, a late change a `state_changed` conflict, and the pull of one person's claims only); domain `attendance-expenses.test.ts` +3 (`files.selfie.expire`: denied to people, HR included; wrong company; only a selfie, only past its cut-off); app jest `src/capture/capture.test.ts` 5 (the phone's measure, a draft's checks, FLD-01: a check-in and a claim made offline wait with their photos and reach the office once with a lost answer in between, a command waiting for its photo holds its record) and `src/screens/capture-screens.test.tsx` 5 (Check in: the distance, the selfie, the check-in kept; marked for review and still kept; no position; My expenses: refused without a receipt, then the claim and its photo kept; the list's states and a draft reopened); web unit `client-id.test.ts` 1. Extended: the reader-parity sweep (`getMyExpenses`), F2's `sync.test.ts` (its quiet round now reads the project collections only: the company's offices change under other suites).

**Checks (all through `heavy.sh`):**
- `pnpm typecheck`: Tasks 12 successful, 12 total.
- `pnpm lint` (whole repository, the final check): no problem.
- Unit: contracts 347; db 172; domain 3172; web 1315 passed, 1 skipped; field (jest) 62 passed.
- `pnpm test:security`: db 74 files, 2317 passed; domain 125 files, 1781 of 1782 with `reader-parity` › "covers every query" failing on the new `getMyExpenses`, fixed, then that file 8 of 8; web (run alone after) 47 of 48 files, 562 of 563 with F2's `sync.test.ts` quiet round reading the new offices other suites write, fixed, then that file 14 of 14.
- `pnpm copy-lint`: clean. `pnpm format:check`: every file in Prettier style. `pnpm db:docs` and `machines:docs`: regenerated and committed.
- `pnpm build`: Tasks 2 successful, 2 total. `pnpm --filter web js-budget`: every page within its budget (85 pages) after, as measured: `/expenses` 248 (236.4 kB plus 5 %), `/catalogue` 249 (248.3), `/inventory/hubs` 247 (246.5), `/admin/activity` 241 (240.2), each for the shell's new menu entry and the error sentences; `/price-master` holds at main's 250 (249.8). `js-budget.json` changes the checks: the pull request needs the owner's `checks-ok`.
- Journeys: not run (a seat cannot sign in). `expenses.spec.ts` needs `e2e:seed` and its Linux baseline `expenses-new-claim` at integration.

**`EXPLAIN (ANALYZE, BUFFERS)`** on 2,000 people of company 1 with 40,000 claims, 80,000 lines and 40,000 check-ins and selfies (the spike, under the policies):
- My expenses, a person's claims newest first: `employees_user_entity_unique`, then a bitmap on `expense_claims_employee_idx` (20 rows), 0.53 ms; their lines: `expense_lines_claim_idx`, 1.27 ms.
- Sync `expense_claims`: membership 0.32 ms, a full page 0.33 ms, both on `expense_claims_employee_idx`; `attendance_sites`: 0.11 ms and 0.04 ms (empty until HR-1).
- A person's own check-ins newest first: `attendance_events_employee_idx`, 0.16 ms; HR reading one person's: 0.17 ms.
- The selfies' sweep (`app.attendance_selfies_due`, over 90 days): 2.9 ms (on `files_attendance_selfie_kept_idx`).

**Decisions the brief did not settle (since the early check):**
12. The check-in is pushed under `attendance_sites` (the registry needs a collection with a rule that is not `none`); the app keeps its own check-ins and none is pulled back.
13. Claims in the phone's working set: every draft and those made within `syncCursorDays` (30), so the set changes only as claims age out.
14. A photo is uploaded in the foreground at the next sync, keyed by its local id; one that cannot be uploaded holds its command and the later commands of its record (F5 adds compression, the background and resume).
15. The phone shows its own measure of the distance (the visit's site by a 200 m guide, the office's named default); the office's measure is the one recorded.
16. The web's My expenses lives at `/expenses` with a client scope of its own, so the receipt uploader's words do not ride on HR's pages.
17. `attendance_selfies_due()` takes the store's bucket, so the sweep never pages past another store's selfies.
18. F2's `sync.test.ts` quiet-round check now names the project collections it means.

**Unfinished or uncertain:** the journey is unrun and its baseline unmade (above); the app's camera and location run only on a device build (the tests use a stand-in); `selfie` and `receipt` stay for the follow-up the lead named.

### Fix round, 29-11-2026, seat (cloud VM, worktree `/home/user/shakti-wt/f4-attendance-expenses`, Postgres 54331)

Opus 5.5 at high. Branch from `b1db4742`; `main` not taken in. No skill loaded (no new table or command). Every finding is fixed with its test except finding 2's copy and deletion of the photo file, which needs a package the field app does not declare (below).

**Findings:**
1. **High, fixed.** The phone keeps each upload step on the photo: `upload_file_id` once `/files/presign` answered, `sent` once the bytes reached the store, and a `complete_key` made when the photo is taken (columns added to the store's version 2 `photos` table, which is this slice's and on no phone yet). A later try skips presign and the PUT once `sent` is true and goes straight to `complete` with the photo's own `Idempotency-Key`, so a raw selfie is never written back after the checks. A `file_upload_mismatch` clears `sent`, so the bytes go again. The engine drives the three calls (`PhotoTransport`: `presign`, `send`, `complete` in `apps/field/src/sync/engine.ts`; `presignPhoto`, `sendPhoto` and `completePhoto` in `apps/field/src/auth/api.ts`; bound in `sync-context.tsx`), so the tests exercise the real logic and not the fake office's. On the server side, `completeUploadFor()` (`apps/web/src/files/uploads.ts`, shared by the route, the screens' `finishUpload` and the voice route) answers the uploader's repeat of a complete already made with the file as it stands. It changes nothing and does not read the store, because after the checks the store holds the checked copy and a new comparison would refuse it. Anyone else's repeat still goes through the command and is refused. `FileCompleteResponse.status` is now `FileStatusSchema` (`scanning`, or the file's status on a repeat), and API §3.2a says so. The fake office's `complete` is now as strict as the command: it applies once, from `pending`, only with the declared bytes; it replays a repeat that carries the first call's key and refuses any other (`file_upload_transition_not_allowed`). It records every PUT and whether it came after the complete.
2. **High, fixed in part.** Reading the photo is now a separate step from sending it: a photo the phone cannot read, or reads at another size, answers `photo_missing`, never `offline`. A missing photo (or photo row) sends only that command to To check (`rejected`, `photo_missing`, with the new sentence `conflicts.refused.photo_missing`). Later commands on the same record wait behind it, and the rest of the outbox is sent. **Not done:** copying each photo out of expo-camera's cache into the app's document folder, and deleting the local copy once `complete` has answered. Both need `expo-file-system`. It is in the tree as a dependency of `expo` (58.0.14), but `apps/field/package.json` does not declare it, so the app cannot import it. Declaring it is a `package.json` and lockfile change, which this lane may not make. Question for the lead: add `expo-file-system` to `apps/field` (in this slice or in F5, which owns background upload and resume). Until then, a selfie stays in the phone's cache until Android clears it, and a cleared photo now costs only its own record.
3. **Low, fixed.** `checkIn.selfieIntro` now reads "only you, HR and the Executive team can see it", and SECURITY §8 names the holders of `hr.attendance.manage` for every company (HR and the Executive).
4. **Low, fixed.** `attendance_events_pkey` and `expense_claims_pkey` now map to `record_id_taken` in `constraintReasons`.
5. **Low, fixed.** `POST /expenses` now refuses, with `conflict` (`expense_claim_lines_differ`), a claim id already stored with other lines (draft or submitted). A replay with the same lines is still answered as before. The reason is added to `API_ERROR_REASONS`, `en.json` and API §3.2.
6. **Low, fixed.** A check-in dated more than `CHECK_IN_CLOCK_AHEAD_MS` (5 minutes) after the BOS's clock is marked for review. It is still recorded, and an earlier time stays as it is. API §3.2 and DATABASE §6.7 say so.
7. **Low, fixed.** A new domain test has another person (who cannot read the claim: `expense_claim_missing`) and the Executive (who can: `record_id_taken`) each try `update` and `submit` on someone's draft. The draft is unchanged afterwards.
8. **Low, fixed.** `machineRecord()` now takes the claim's person (`claimantId`, from the caller's own `employees` row, which `ownClaim` matched to the claim) rather than the acting principal, as documented for FN5.

**Tests added or extended:**
- Field jest +6:
  - `capture.test.ts` +3: a lost `complete` answer, then one PUT, no PUT after the complete, and the check-in sent once; spoiled bytes sent again; a photo gone from the phone goes to To check while the claim behind it is sent and the sync is not "offline".
  - `api.test.ts` +3: an unreadable or short photo answers `photo_missing`; the PUT goes to the signed address and a failed PUT answers `offline`; `complete` carries the same key on every try.
- Domain +2 tests:
  - A check-in dated ahead of the clock is marked for review.
  - Nobody else changes or submits a claim, the Executive included.
  - Extended: a check-in id reused by someone who cannot read the check-in gets `record_id_taken`; a claim id likewise.
- Web security +1 test: an id already used for a draft with other lines is refused and the draft is left as it was.
- Web security, extended:
  - The submitted claim sent again with fewer lines is refused.
  - In `files.test.ts`, the uploader's repeat after `ready` is answered as the file stands with the key unchanged, and another person's repeat is refused.

**Checks (all through `heavy.sh`):**
- Typecheck, one workspace at a time: `@shakti/field`, `@shakti/contracts`, `@shakti/domain` and `web` clean.
- `pnpm lint` (whole repository): exit 0.
- `pnpm test:security` (54331), on the fix commit `30586a27`:
  - db: 74 files, 2,317 passed.
  - domain: 125 files, 1,784 passed.
  - web: 47 of 48 files, 563 of 564. The failure was my own new assertion in `files.test.ts`: another company-1 Executive cannot see the file at all, so the refusal reason is `file_missing`. I loosened the assertion to a refusal; then `files.test.ts` and `attendance-expenses.test.ts` passed together, 2 files and 47 tests.
- Unit:
  - contracts 347: the first run had 1 failure because API §3.2's error column put the word `id` in backticks; after the fix, 347 passed.
  - domain 3,172 passed.
  - web 1,315 passed, 1 skipped.
  - field (jest) 15 suites, 68 passed.
- `pnpm copy-lint`: exit 0. `pnpm format:check`: every file in Prettier style.
- `pnpm build`: Tasks 2 successful, 2 total. `pnpm --filter web js-budget`: every page within its budget (85 pages), with no budget changed.
- `db:docs` and `machines:docs`: not needed (no schema or machine change).
- Journeys: not run (a seat cannot sign in). No screen of the web changed in this round.

**Decisions the brief did not settle:**
19. A repeat of a complete is answered by the shared `completeUploadFor()`, not only by the field app's route, so the screens' uploader and the voice route answer a double complete the same way. Only the uploader gets that answer.
20. A photo the phone no longer has goes to To check rather than waiting unseen. The person dismisses it and makes the change again with a new photo.
21. The 5-minute allowance for a phone's clock running ahead is a technical tolerance, not client data, so it is a named constant beside the command (`CHECK_IN_CLOCK_AHEAD_MS`) and not a `WORKSHOP_DEFAULTS` entry.

**Unfinished:**
- Finding 2's copy into the document folder and the deletion after upload wait on `expo-file-system` (question above).
- The journey and its Linux baseline remain for integration.

### Fix round 2, 30-11-2026, seat (cloud VM, worktree `/home/user/shakti-wt/f4-attendance-expenses`, Postgres 54331)

Opus 5.5 at high, from `32bd032d`; `main` not taken in. This round meets the re-check's one condition before the merge.

- `apps/field/messages/en.json` `checkIn.selfieIntro` now promises the 90 days for the office's copy only: "Take a photo of yourself. The office keeps it for 90 days and then deletes it. Only you, HR and the Executive team can see it. This phone may keep its own copy until the app clears it." The sentence is in English, as is the rest of the Check in screen's copy.
- SECURITY §8 (F4 paragraph) and DATABASE §7 (check-in selfies) now say the same. The 90 days apply to the store's copy. The phone's copy stays in the camera's cache folder until Android clears it.
- **Follow-up** (finding 2's rest, waiting on the owner's go-ahead for `expo-file-system`): copy each photo into the app's document folder as it is taken, and delete it once `complete` has answered. It goes in this slice or in F5.

**Checks (through `heavy.sh`):** `@shakti/field` jest 15 suites, 68 passed; `pnpm copy-lint` exit 0 (it covers `apps/field/messages`); `pnpm format:check` every file in Prettier style; `pnpm exec eslint --max-warnings 0 apps/field` exit 0.

## Review

### Review, 29-11-2026, reviewer lane (cloud VM, worktree `/home/user/shakti-wt/f4-attendance-expenses`, Postgres 54332), branch at `98d00215e`

Tier B, Opus 5.5 at high. Read: the brief, phase4 §8.5, AGENTS §5, §6 and §10, the diff `origin/main...feat/f4-attendance-expenses` (merge base `4a0309a3`), and the code each finding names end to end. The security suite's result is below.

**Findings**

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| 1 | High | `apps/field/src/auth/api.ts:145` (`uploadPhoto`), `apps/field/src/sync/engine.ts:418` (`withPhotos`), `packages/domain/src/commands/files/complete-upload.ts` (`complete` only from `pending`), `apps/field/src/test/fake-office.ts:368` | A photo's upload is three calls, and only `presign` is idempotent (keyed by the photo's local id). `complete` is sent with no `Idempotency-Key` (API §3.2a lists one), and a second `complete` of a file already `scanning` or `ready` answers `conflict` (`file_upload_transition_not_allowed`). The phone stores the file id only when `complete` answered. The fake office answers the whole upload idempotently by local id, so the FLD-01 test cannot see this. | A phone's `complete` reaches the office but the answer is lost on a weak signal, the case FLD-01 is about. At every later sync `presign` gives back the same slot and a new signed URL for the **original** key, the phone PUTs the raw photo again, and `complete` is refused, so `withPhotos` answers `waiting`. The check-in, or the claim with every later command on its record, never reaches the office. For a JPEG selfie the checker has already moved the file to its `-checked` key and deleted the original, so the PUT writes the raw selfie back under the original key, outside the 90-day sweep (it deletes only `files.key`) and outside the abandoned-uploads sweep (it handles `pending` only). The selfie is kept for good, which breaks the brief's 90 days. | Send `Idempotency-Key` on `complete` (for example `stepKey(localId, 'complete')`) so the office replays its answer. Store the file id on the photo as soon as `presign` answers. On a retry, skip the PUT when the file is past `pending` (have `presign`'s replay give the file's status, or treat `file_upload_transition_not_allowed` on one's own file as done). Make the fake office's `complete` refuse a second call and add a test where the answer to `complete` is lost. | confirmed (code path read end to end) |
| 2 | High | `apps/field/src/capture/device.tsx:67`, `apps/field/src/auth/api.ts:166-177`, `apps/field/src/sync/engine.ts:468` | The phone keeps the `uri` that `takePictureAsync` returns, which points into expo-camera's cache folder, and never copies the photo anywhere else. In `uploadPhoto`, a failure to read the local file (`fetchImpl(photo.uri)`) is caught as `offline`, and `push()` then returns `{ kind: 'offline' }` for the whole outbox, not just that photo's record. | Android clears an app's cache when storage runs low, and "Clear cache" is the usual first support step. If a photo that has not been uploaded disappears, the oldest pending command fails to read it on every sync and the phone stops sending anything: jobs, milestones, sites and every later check-in and claim. It also shows "offline" while it has signal. Uploaded photos (selfies too) are never removed from the phone either. | Copy each photo into the app's document folder as it is taken. Treat a failed local read as that record's problem: hold the record or send it to To check, and let the rest of the outbox go. Delete the local copy once `complete` has answered, so a selfie does not outlive its 90 days on the phone. | confirmed code path; the cache being cleared is plausible |
| 3 | Low | `apps/field/messages/en.json:165` (`checkIn.selfieIntro`), SECURITY §8 (F4 paragraph), `0286` `files_attendance_selfie_hr_read` | The phone tells staff "only you and HR can see it", and SECURITY says the selfie "reaches the person and HR alone". The policy actually lets anyone holding `hr.attendance.manage:all` read every selfie, and the seed gives that grant to the Executive (`{ ...EXEC, hr_admin: 'all' }`). The matrix test confirms the Executive reads them. | A privacy notice shown to staff that is not accurate. | Name the Executive in the sentence and in SECURITY (one line each), or keep the selfie read to `hr_admin` if the owner wants "HR alone". | confirmed |
| 4 | Low | `packages/domain/src/commands/hr/attendance.ts:233`, `packages/domain/src/commands/finance/expenses.ts:171` | When a client id is already taken by a row the caller cannot read, the "already recorded" check finds nothing and the insert fails on `attendance_events_pkey` or `expense_claims_pkey`. Neither key is in `constraintReasons`, so the answer is a bare `conflict` with no reason. `record_id_taken` is reached only by readers who can see the row (HR, the Executive). | A colliding or replayed id from another person gets the generic sentence instead of `record_id_taken`. Nothing is doubled. | Add `attendance_events_pkey` and `expense_claims_pkey: 'record_id_taken'` to `constraintReasons` (one line each). | confirmed |
| 5 | Low | `apps/web/src/field-capture/routes.ts:170`, `expenses.ts:190` | `POST /expenses` with the id of a draft that already exists (one the phone pushed, or one made on the web) ignores the call's lines: `create` answers the stored draft, which is then submitted, and the answer is a success with the stored total. | An API caller sends the full claim under an id it used for a draft with fewer lines. The missing lines are dropped with no error. The app and the web do not call this route today. | Refuse with `conflict` when the stored draft's lines differ from the call's, or document that the id names the stored draft. | confirmed |
| 6 | Low | `packages/domain/src/commands/hr/attendance.ts:279` | `at` (the phone's time) has no upper bound and is not marked for review when it is later than the time the office recorded the check-in. | A phone with a wrong clock, or one set by hand, records a check-in in the future without the review mark. HR2 can still compare it with `recordedAt`. | Mark `needs_review` when `at` is later than `ctx.now` plus a small skew. Earlier times stay as they are, since an offline push legitimately arrives late. | plausible (design gap) |
| 7 | Low | `packages/domain/tests/commands/attendance-expenses.test.ts` | No command-level test has another person `update` or `submit` someone's claim (the lead's question). The database suite covers it ("nobody else changes a person's draft"), and `ownClaim` refuses with `record_id_taken` or `expense_claim_missing`. | A later change to `ownClaim` would not be caught by a command test. | Add the two cases, the Executive included. | confirmed |
| 8 | Low | `packages/domain/src/commands/finance/expenses.ts:164` | `machineRecord` sets `claimantId` to the acting principal, not to the claim's person. No guard reads it for `create` or `submit`, so nothing is wrong today. | If FN5 reuses the helper, `notOwnClaim` would see every approver as the claimant and refuse every approval (it fails closed). | Take the claimant from the claim's `employees.user_id`. | confirmed (follow-up for FN5) |

**Checked and sound**
- Data isolation: all four tables have row security enabled and forced, and every policy fails closed (`entity_id = any(app.entity_ids())` gives no rows when the setting is null). `app_reader` is on every select policy, including `files_attendance_selfie_hr_read`. Lines are scoped through their claim. Check-ins and claims are a person's own through `employees.user_id`. Updates are granted column by column, so no row can change its company, person or claim. Check-ins are append-only (trigger, and no update or delete grant). The four tables are in the testing lists with fixture rows and matrix rules (`OWN_OR`), and `NARROWER` and `enum-sync` are extended.
- Definers: `app.attendance_selfies_due()` and `app.drop_attendance_selfie()` each check `files.process:entity` in their body, set `search_path = ''`, revoke execute from `public` and `readonly_reporter`, and are listed in DATABASE. The two invoker helpers and `expense_claims_guard()` set `search_path = ''`.
- The submit guard is enforced twice: by the machine (at least one line, a receipt on every line) and by the trigger (lines, receipts, total equals the sum, draft to submitted only). `update` and `submit` both lock the claim `FOR UPDATE` before touching lines, so they cannot interleave. One receipt per line and one check-in per selfie are unique indexes, mapped to reasons.
- The mobile bearer on `/files/presign` and `/complete` goes through F1's `withCaller` and `mobileCaller`: the version gate, the token, the device's standing (revoked, or a token older than the current sign-in, gives `device_revoked`), the caps, and `resolveMobilePrincipal` (a suspended person gives `account_suspended`). The person's own grants and `files_insert` and `files_complete` decide the purpose and company. A file begun on a web session and completed with that same person's bearer is their own (`created_by`), and nobody else's.
- The session path keeps the strict same-origin check (`Origin` equal to the BOS's own) before any session is read. A cross-site browser cannot set `Authorization`, so it cannot reach the bearer path either.
- The geofence never refuses: no office, a site with no map point, outside the radius, or a fix less precise than the radius all record the check-in with `needs_review`. Refusals happen only for no staff record, someone else's or a missing selfie, and a site check-in that is not one of the person's own visits (as the brief asks). The check constraint keeps `within_geofence` consistent with the distance.
- A retried push cannot double anything: the push replays by idempotency key, a check-in is once by its id and once per selfie, a claim and its lines are once by their ids, and the web's forms use `useCommand`'s key per form.
- The selfies' 90 days: the hourly sweep deletes the bytes first and then marks the file deleted, a failure waits for the next hour, and the moved-clock test covers 89 and 91 days. The file row and the check-in stay.
- The web layer: reads go through `executeQuery` with a name and writes through `executeCommand`. The page uses `screenAccess(navRequires('my-expenses'))`. Browser code imports only types from `@shakti/contracts`. Nothing opens a connection at import time. `/expenses` is in `BOS_PREFIXES`.
- Audit: no position and no line amount reaches an audit row (`auditInput` keeps the ids and the line count). Activity labels are added. The cost permissions are untouched. All five people's commands are `peopleOnly` and in the refusal sweep's `INPUTS`.
- `EXPLAIN` evidence covers the lists, sync and the sweep. The JavaScript budgets are raised as measured (`js-budget.json` needs the owner's `checks-ok`).
- `en.json` lost no key against the merge base (the large diff is blocks that moved).

**Merge note for the lead:** `main` has moved to `e09d6aa8` (J5 #315), whose migrations take 0285 to 0287. F4's three migrations move to 0288 to 0290. J5 does not redefine `app.file_purpose_grant()`, `files_purpose_check` or `app.platform_only_permissions()`, so there is no hidden clash.

**Suites run (through `heavy.sh`, on this slot's Postgres 54332, migrated and seeded by the suite):**
- `pnpm test:security`: db 74 files and 2,317 tests passed; domain 125 files and 1,782 passed; web 48 files and 563 passed (exit 0). This includes `attendance-expenses` (db 15, domain 23, web 13), `files`, `sync`, the role × company matrix, `grants`, `enum-sync` and the agent refusal sweep.
- `pnpm --filter @shakti/field test` (jest): 15 suites and 62 tests passed. They pass because the fake office hides finding 1.

**Not run or not checked:**
- The journey `apps/web/e2e/expenses.spec.ts` was not run here, so it needs a build and a journey run at integration. I read its spec: it signs in as Accounts, refuses a send without a receipt, sends with the receipt, runs axe three times and takes one snapshot of the new claim, which has no Linux baseline yet. No screenshot exists yet, so layout (check 7) was not looked at.
- The app's camera and location were not checked on a device build.
- Typecheck, lint and the build were not re-run, since the builder's report covers them and I changed no code.

**Verdict:** findings 1 and 2 block the merge. Both are in the field app's photo upload: a lost answer to `complete` strands the record and leaves a raw selfie outside the 90-day sweep, and a photo removed from the phone's cache stops the whole outbox. Findings 3 and 4 are one-line fixes and worth doing in the same round. Findings 5 to 8 are follow-ups.

### Re-check, 30-11-2026, reviewer lane (cloud VM, slot 1, Postgres 54331), fix diff `b1db47426..3dfa61bde`

Opus 5.5 at high. I read the fix diff and the code each finding names. Suites were run through `heavy.sh` on this slot's database, migrated and seeded by the suite:
- `pnpm test:security`: db 74 files and 2,317 tests passed; domain 125 files and 1,784 passed (`attendance-expenses` 25); web 48 files and 564 passed (`attendance-expenses` 14, `files` 33). Exit 0.
- `@shakti/field` jest: 15 suites and 68 tests passed.
- `@shakti/contracts`: 347 tests passed.

| # | Was | Now | Evidence |
|---|---|---|---|
| 1 | High | **Fixed** | The phone keeps each step of an upload on the photo (`upload_file_id`, `sent`, and a `complete_key` made when the photo is taken). Once `sent` is true, a later try skips presign and the PUT and sends `complete` again with the same `Idempotency-Key`, so a raw selfie is never written back after the checks. On the office side, `completeUploadFor()` answers the uploader's repeat of a file already past `pending` as the file stands, with no event and no change; anyone else's repeat is still refused (tested in `files.test.ts`). The fake office now refuses a second `complete` that carries another key, records every PUT, and loses a `complete` answer on request. The new `capture.test.ts` case shows one PUT, none after the complete, and the check-in sent once. Edge I traced: a PUT made after the abandoned-uploads sweep has refused the file lands under that file's `key` with `deleted_at` null, so the 90-day selfie sweep still removes it. |
| 2 | High | **Fixed in part; no longer blocks** | Fixed and tested: a photo the phone cannot read, or reads at another size, answers `photo_missing` and never `offline`. Only that command goes to To check (`rejected`, `photo_missing`, with its sentence), the later commands of its record wait behind it, and the rest of the outbox is sent. The whole-outbox stall that made this high is gone. What remains until `expo-file-system` is declared (the owner's go-ahead): (a) a photo stays in expo-camera's cache folder until upload, so if the cache is cleared first, that one check-in or claim goes to To check and the person makes it again (a lost check-in time is HR2's regularisation); (b) the phone never deletes a photo after upload, so a selfie's phone copy outlives 90 days until Android clears the cache. Neither breaks isolation or the office's 90 days, so both can be a named follow-up (copy each photo into the document folder, delete it after `complete`; this slice or F5). **One condition before merge:** `checkIn.selfieIntro` still says "It is kept for 90 days", which is not true of the copy on the phone. Word it as the office's promise (for example "The office keeps it for 90 days, then removes it, and only you, HR and the Executive team can see it."), and name the phone's cached copy and the follow-up in SECURITY §8 and DATABASE §7. That is one line in `apps/field/messages/en.json` and one line in each document. |
| 3 | Low | **Fixed** | The selfie wording now names HR and the Executive team, and SECURITY §8 names the holders of `hr.attendance.manage` for every company. |
| 4 | Low | **Fixed** | `attendance_events_pkey` and `expense_claims_pkey` map to `record_id_taken`. The domain tests cover an id reused by someone who cannot read the row. |
| 5 | Low | **Fixed** | `POST /expenses` refuses an id stored with other lines, draft or submitted, with `expense_claim_lines_differ` (in the contract list, `en.json` and API §3.2). A replay with the same lines is still answered as before. Tested on the web suite. |
| 6 | Low | **Fixed** | A check-in timed more than `CHECK_IN_CLOCK_AHEAD_MS` (5 minutes) ahead of the office's clock is recorded and marked for review. An earlier time stays as it is. API §3.2 and DATABASE §6.7 say so. Tested. |
| 7 | Low | **Fixed** | Another person (`expense_claim_missing`) and the Executive (`record_id_taken`) are refused `update` and `submit` on someone's draft, and the draft is unchanged afterwards. |
| 8 | Low | **Fixed for this slice** | `machineRecord()` now takes a `claimantId` from `ownClaim`. Within F4's own-claim commands that value is the caller by construction (`ownEmployee` returns `ctx.principal.id`). The comment tells FN5 to take the claim's `employees.user_id`, which its approval commands must read themselves. |

Nothing new found in the fix diff. `FileCompleteResponse.status` widened from `scanning` to the file statuses, and typecheck passed per the builder.

**Verdict:** findings 1 and 3 to 8 are closed. Finding 2's blocking part is closed. Its rest (the cached photo, and no deletion on the phone) is a named follow-up waiting on the owner's go-ahead for `expo-file-system`. The slice can merge once the one-line rewording of `checkIn.selfieIntro` (and the matching note in SECURITY §8 and DATABASE §7) is in, so the 90-day promise is not made for the phone's copy. The journey and its Linux baselines remain for integration, as before.

## Integration

### Integration prep after R3, 30-11-2026, builder (cloud VM, worktree `/home/user/shakti-wt/f4-attendance-expenses`, Postgres 54345, app 3045)

Opus 5.5 at high. `main` `747b63db` (J5 #315, R3 #317, #316, #318, #323 to #328; TC2 was already in) taken in by the merge commit `d39970cd`, from the pre-merge commit `e82263b3`, as slice-integration §5 says: `merge-json.py` on `en.json` (no key changed on both sides; no key of either side lost, checked against both), `merge-copylint.py`, `merge-union.py` on the schema index, the command registry, the machine registry, the agent refusal sweep and `contract-values.ts` (six union hunks, each read), `js-budget.json`'s four conflict hunks resolved to `main`'s entries, `docs/data` regenerated. J3 (#329) was not taken in.

**Migrations:** `pnpm install --frozen-lockfile`, then `renumber-migrations.mjs origin/main e82263b3`: 0285_f4_attendance_expenses → **0292**, 0286_f4_attendance_expenses_rls → **0293**, 0287_f4_selfie_retention → **0294**, journal times 1795954290933, 1795954302075 and 1795962330178, after R3's 0291 (1795883566639). `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` and `machines:docs` rerun; DATABASE §6's four F4 rows now cite 0292 and 0293.

**Redefinitions checked against `main`'s latest:**
- `files_purpose_check` (0292) against U2's 0279: all 22 of `main`'s purposes kept, `attendance_selfie` and `expense_receipt` added, none twice. J5 and R3 change no purpose.
- `app.file_purpose_grant()` (0293) against U2's 0280: every line of `main`'s kept; the only difference is F4's two purposes in each of its two lists.
- Not redefined by F4, so `main`'s latest stands unchanged: `app.platform_only_permissions()` (TC2's 0284), `app.role_may_hold()` (0223), the activities type check, the notification and retention lists, and F2's sync collections registry (unchanged on `main` since F4's base).
- F4's own functions (`app.expense_claims_guard()`, `app.expense_draft_is_mine()`, `app.expense_line_refs_ok()`, `app.attendance_selfies_due()`, `app.drop_attendance_selfie()`) clash with no name on `main`.
- Shared lists grepped for a key used twice: the testing lists, `PERMISSION_KEYS`, the seeded permissions, the event catalogue (same repeats as `main`'s), the command registry, `MACHINES_IN_USE`, `nav.ts` and the copy-lint lists: none.
- Matrix fixture: F4's files use offsets 0xc0 to 0xc3 in `files` and its rows 0xc4 to 0xca in its own tables; TC2's 0xc0 to 0xc6 are in the Tally tables, J5's 0xa0 to 0xa3 in its schedule tables and R3's 0x83 in its claims, so no id is shared within a table. The security suite's matrix passed.
- Typecheck right after the merge: 12 of 12 tasks.

**Fixes the merge needed** (each its own commit):
- `9177dccf` raises `/admin/activity`, `/admin/integrations`, `/inventory/hubs` and `/inventory/serials/[id]` by 1 kB each (measured 241.2, 245.3, 247.3 and 243.2 kB): F4's My expenses entry and error sentences beside J5's and R3's.
- `db87639c` raises the `/leads` document budget from 46 to 47 kB (measured 46.0 kB), for F4's error sentences beside J5's and R3's.

**`integrate.sh` in parts** (through `heavy.sh`, each on a fresh Postgres on 54340):
- `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- `unit`: `=== INTEGRATION PARTIAL (unit)`. Domain 3,264, web 1,356 (1 skipped), contracts 347, db 172, tokens 146, ui 107, tally-connector 68 (1 skipped), voice 49, voice-agent 23, copy-lint 17; `@shakti/field` jest 15 suites, 68 tests.
- `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`. db 76 files, 2,379 tests; domain 129 files, 1,836; web 48 files, 567. `db:verify`: every migration applied as on disk.
- `audit build jsbudget gitleaks`: the first run failed only at `jsbudget` (the four pages above); after `9177dccf`, `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. gitleaks: 29 commits, no leaks.

**Journeys and Linux baselines** (`e2e:snap`, each project on its own fresh database from `fresh-db.sh shakti-pg-f4-attendance-expenses 54345`, update then verify on a second fresh database):

| Project | Update (`--update-snapshots=changed`) | Verify |
|---|---|---|
| desktop-light | 273 passed, 1 failed (the `/leads` document budget, fixed by `db87639c`); 45 pictures changed, 1 new | 274 passed, nothing changed |
| desktop-dark | 259 passed, 15 skipped; 45 changed, 1 new | 259 passed, 15 skipped, nothing changed |
| phone | 259 passed, 15 skipped; 9 changed, 1 new | 259 passed, 15 skipped, nothing changed |

Each changed picture was measured against its old one and the larger ones opened. Committed in `e677fd1b` (102 files):
- New: `expenses.spec.ts/expenses-new-claim.png` in each project (the web's My expenses form; the day field and the menu masked).
- The menu's mask one entry (34 px) taller, for the My expenses entry, and nothing else (7,582 pixels in the menu column on each), in 36 desktop pictures per theme: `access` not-found, `admin` design, `agents` (2), `calling`, `catalogue`, `click-to-dial`, `converting` (2), `customers` (3), `finance` (2), `hr` (2), `imports` (2), `integrations`, `knowledge`, `leads` (4), `messages`, `notifications` settings, `pipelines`, `price-master`, `procurement`, `projects` (3), `schedule`, `targets`, `walk-in` and `warranty`.
- The home pages' "Where to go" cards gain a My expenses card, which moves the cards after it along and, where it starts a row, makes the page longer (20 px on the Executive's and 108 px on Accounts' desktop page; 110 px on every phone home): `targets.spec.ts`'s seven home pictures and `notifications.spec.ts`'s notification centre (whose home page shows behind it), in all three projects.
- `roles.spec.ts/roles.png`: each role's permission count one higher (F4's `finance.expense.submit` and `hr.attendance.record` grants), in all three projects.

**Not done here:** J3 (#329) is not taken in, and the e2e step of `integrate.sh` was not run (the three `e2e:snap` projects ran every journey instead). `js-budget.json` is changed, so the pull request waits for the owner's `checks-ok`.

### Integration prep after 339, 01-12-2026, seat (cloud VM, worktree `/home/user/shakti-wt/f4-attendance-expenses`, Postgres 54331, app 3031)

Opus 5.5 at high. `main` `06d9c373` (J3 #329, LT1 #333, FN3 #335, #334, #331, #336, DR1 #338, #339) was taken in by the merge commit `d5b08caf`, from the pre-merge commit `c7658bd2`, as slice-integration §5 says. The VM restarted after part 2, and the prep went on from the pushed branch.
- `merge-union.py` ran before `git add` on the schema index, the command registry, `contracts/src/finance/index.ts`, `session-gate.ts` and the journey seed. It reported five union hunks and left none, and I read each one: F4's lines sit beside FN3's, J5's and J3's.
- `merge-json.py` on `en.json`: no key changed on both sides. `merge-copylint.py` on the copy-lint config.
- By hand: `js-budget.json` (`main`'s entries, then the fix below); DATABASE's `files` row (`main`'s row, with J3's `account_id`, plus F4's two purposes); SECURITY §8 (F4's paragraph and FN3's both kept).
- The 25 conflicted pictures were taken from `main` and remade below. `docs/data` was regenerated.

**Migrations:** `pnpm install --offline --frozen-lockfile` ran first (the lockfile is unchanged on `main`), then `renumber-migrations.mjs origin/main c7658bd2`:
- 0292_f4_attendance_expenses → **0300**
- 0293_f4_attendance_expenses_rls → **0301**
- 0294_f4_selfie_retention → **0302**

Their journal times are 1796078177417, 1796078178417 and 1796078179417, after #339's 0299 (1796078176417). `pnpm db:generate` reported "No schema changes, nothing to migrate". `pnpm db:docs` and `machines:docs` were rerun, and DATABASE §6's four F4 rows now cite 0300 and 0301. If FN4 (#337, 0300 and 0301) merges first, a light re-take moves these three by two.

**Redefinitions checked against `main`'s latest:**
- `files_purpose_check` (0300) against U2's 0279, still the latest: all 22 of `main`'s purposes kept, `attendance_selfie` and `expense_receipt` added, none twice. J3 adds its own `files_account_check` and does not touch this one.
- `app.file_purpose_grant()` (0301) against J3's 0293: **a clash with no marker.** F4's definition was built on U2's and dropped J3's `when 'customer_document' then 'documents.write:own'`. `fb61db54` puts the line back in the moved migration after the renumber. The function now differs from J3's only by F4's two purposes in each list, and the security suite's `purposes` and `files` tests pass with it.
- Not redefined by F4, so `main`'s latest stands: `app.platform_only_permissions()` (FN3's `finance.reminders.process`), `app.role_may_hold()`, `app.next_document_no()`, `document_sequences_doc_type_check`, the notification and activity checks, and the retention list. No F4 migration names any of them.
- F4's own functions (`app.expense_claims_guard()`, `app.expense_draft_is_mine()`, `app.expense_line_refs_ok()`, `app.attendance_selfies_due()`, `app.drop_attendance_selfie()`) share no name with a function on `main`.
- Matrix fixture offsets:
  - `files` ids on `main`: 0x0b, 0x13 to 0x19, 0x54, 0x7a, 0x82, 0x90, 0xa0, 0xa4 (FN1), 0xa5 and 0xa6 (J3). F4's 0xc0 to 0xc3 clash with none of them.
  - FN3's 0xc0 is in `payment_reminders`, and TC2's 0xc0 to 0xc6 are in the Tally tables.
  - F4's rows 0xc4 to 0xca are in its own four tables, and it reuses HR1's employees at 0xb3 and 0xb4 on purpose. No id is shared within a table.
- Shared lists grepped for a key used twice, and none found:
  - `BOS_PREFIXES` (29) and `CLIENT_SCOPES` (32 keys, and within each scope);
  - the testing lists (`ENTITY_TABLES` 114);
  - `nav.ts` ids and hrefs (53), the copy-lint lists, and both `en.json` files (by raw parse);
  - the command registry (308);
  - `MACHINES_IN_USE`, the sync collections (6) and the journey users (18);
  - the permission catalogue, the role grants and the event catalogue (the same repeats as `main`'s, from their several lists).
- Typecheck right after the merge: 12 of 12 tasks.

**Fixes the merge needed** (each its own commit):
- `fb61db54`: `app.file_purpose_grant()` keeps J3's `customer_document` line (above).
- `0f551d17`: the lead asked that F4's suites use #334's `testTag()` and `inLetters()` in place of `newId().slice(-N)`, as #334 did across the repository. The changed cases are the site names given to `hr.attendance.site.set`, the security suite's office name, the domain suite's order and project numbers, and the web suite's file store name. F4's tests make no phone number or GSTIN, so #336's helpers have nothing to replace.
- `791bf6c8`: `js-budget.json`. Taking `main`'s file whole had dropped F4's own `/expenses` entry, which the `jsbudget` step reported as "no budget". The entry is back from the slice's commit (248 kB; measured 237.0 kB). `/catalogue` is raised 250 → 251 kB (measured 250.2 kB, over). Three pages within 0.1 kB of their budgets are raised by 1 kB each: `/price-master` 252 → 253 (251.9), `/calling` 209 → 210 (209.0) and `/imports/new` 205 → 206 (204.9).
- `.env` (not committed): the four keys `.env.example` has and `.env` lacked (`FIELD_MIN_APP_VERSION`, `FIELD_LATEST_APP_VERSION`, `MOBILE_JWT_PRIVATE_KEY`, `MOBILE_JWT_PUBLIC_KEY`) were added empty, again after the VM restart. Every URL stays on 54331.

**`integrate.sh` in parts** (through `heavy.sh`, each on a fresh Postgres on 54340; every part ran after `0f551d17`):
- `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- `unit`: `=== INTEGRATION PARTIAL (unit)`. Domain 133 files, 3,270 tests; web 183 files, 1,364 (1 skipped); contracts 349; db 189; tokens 146; ui 107; tally-connector 68 (1 skipped); voice 49; voice-agent 23; copy-lint 17. `@shakti/field` jest: 15 suites, 68 tests.
- `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`. db 78 files, 2,443 tests; domain 132 files, 1,880; web 50 files, 583 (2 skipped: J3's `customer-documents.test.ts` cases that need the real OCR, `describe.skipIf(!realOcr)`). `db:verify`: every migration is applied as it is on disk.
- `audit build jsbudget gitleaks`: the first run failed only at `jsbudget` (the two pages above). After `791bf6c8` it gave `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. gitleaks: 34 commits, no leaks.
- The e2e step was not run; the three `e2e:snap` projects below ran every journey.

**Journeys and Linux baselines** (`e2e:snap -- --project=<project>`, each run on its own fresh database from `fresh-db.sh shakti-pg-f4-attendance-expenses 54331`, then `db:migrate` and `db:seed`; the update run used `--update-snapshots=changed`, and the verify run used a second fresh database):

| Project | Update | Verify |
|---|---|---|
| desktop-light | 280 passed, 1 flaky, 1 skipped; 16 pictures changed | 281 passed, 1 skipped, nothing changed |
| desktop-dark | 266 passed, 16 skipped; 16 changed | 266 passed, 16 skipped, nothing changed |
| phone | 266 passed, 16 skipped; 4 changed | 266 passed, 16 skipped, nothing changed |

- The flaky case is `click-to-dial.spec.ts:140` (desktop-light update run). The recent activity showed one "Outcome: Not reachable" where it expects two within 15 s, and the case passed on retry and in the verify run. The merge did not cause it; it is a screen F4 does not touch.
- The skipped case on desktop-light is J3's `documents.spec.ts:48` upload, which is skipped as on `main`.

Each changed picture was measured against its committed one, and I opened crops of the home pages and the menu:
- **The menu's mask one entry (34 px) taller**, for My expenses, and nothing else (7,582 pixels in the menu column on each), in the same 12 desktop pictures per theme: `admin` design, `agents` admin-agents, `converting` board and quote, `finance` order payments for Accounts and for the converter, `imports` identity-left-out and job, `integrations` health, `leads` new for the team lead, `pipelines` settings and `targets` targets. `main` changed each of these for J3's or FN3's menu entry, so the merge carried `main`'s picture without F4's entry, by a conflict I resolved to `main`'s side or with no conflict at all.
- **The home pages' Where to go cards gain the My expenses card** beside J3's Document requirements and FN3's Payments due by age. The cards after it move along, and where the card starts a new row the page grows: 108 px on the Executive's and the team lead's desktop pages, the Accounts and General Manager pages the same length, and 110 px on every phone home. These are `targets.spec.ts`'s four home pictures in all three projects.
- Nothing in any changed picture shows today's date, a notice or another value that changes from run to run. The verify runs confirm it.
- Committed per project as "test(e2e): f4-attendance-expenses's Linux baselines": desktop-light `343cca1a`, desktop-dark `82a8caf0` and phone `c8788f33`.

**The re-check's condition and the field app:** `checkIn.selfieIntro` still words the 90 days as the office's promise, as fix round 2 left it. The field workspace's jest ran in the unit part (15 suites, 68 tests).

**Not done here:** the pull request (`js-budget.json` is changed, so it waits for the owner's `checks-ok`). The phone's cached photo copy remains the named follow-up that waits on the owner's go-ahead for `expo-file-system`.

### Integration prep after 346, 01-12-2026, prep lane (cloud VM, worktree `/home/user/shakti-wt/f4-attendance-expenses`, Postgres 54332, app 3032)

Opus 5.5 at high. `main` `31e56c06` (FN4 #337, H3 #343, #340, #341, #344, #345 and #346; the lead's note named `825793f6`, and #346 after it is documents only) was taken in by the merge commit `f710c135`, from the pre-merge commit `fcbbc1da`, as slice-integration §5 says. 40 files conflicted (25 pictures, the journal and three snapshots, 11 others):
- `merge-union.py` before `git add` on the schema index, the command registry, `contracts/src/finance/index.ts` and `contract-values.ts`. It reported five union hunks and left none. I read each: F4's lines sit beside FN4's and H3's.
- `session-gate.ts` by hand: F4's `/expenses` kept, with `main`'s FN3 and FN4 comment line.
- `merge-json.py` on `en.json`: no key changed on both sides. `merge-copylint.py` on the copy-lint config.
- `js-budget.json`: `main`'s file, with F4's own `/expenses` entry put back. F4's earlier raises of `/price-master` and `/imports/new` were dropped and measured again (below); `main` already holds `/calling` 210 and `/catalogue` 251.
- `docs/runs/phase4/readme.md`: `main`'s line. `docs/data` was regenerated.
- The 25 conflicted pictures were taken from `main` and remade below.
- The code files that merged with no marker, where both sides changed the file, were read: the journey seed, `nav.ts`, `client-namespaces.ts`, `audit.ts`, the role grants, the testing lists, the matrix fixture, `enum-sync`, `grants`, `reader-parity`, the agent refusal sweep and `MACHINES_IN_USE`. F4's lines are whole in each, and none takes a line of `main`'s.

**Migrations:** `pnpm install --offline --frozen-lockfile` ran first (the lockfile is `main`'s), then `renumber-migrations.mjs origin/main fcbbc1da`:
- 0300_f4_attendance_expenses → **0305**
- 0301_f4_attendance_expenses_rls → **0306**
- 0302_f4_selfie_retention → **0307**

Their journal times are 1796078182417, 1796078183417 and 1796078184417, after H3's 0304 (1796078181417). Each moved SQL file is byte for byte the slice's, so the `customer_document` line `fb61db54` restored is in 0306. `pnpm db:generate` reported "No schema changes, nothing to migrate". `pnpm db:docs` and `machines:docs` were rerun, and DATABASE §6's four F4 rows now cite 0305 and 0306.

**Redefinitions checked against `main`'s latest:**
- `files_purpose_check` (0305) against U2's 0279, still the latest (FN4 and H3 add no purpose): all 22 of `main`'s purposes kept, `attendance_selfie` and `expense_receipt` added, none twice.
- `app.file_purpose_grant()` (0306) against J3's 0293, still the latest: every line of `main`'s kept, J3's `customer_document` among them. The only difference is F4's two purposes in each of its two lists.
- F4's migrations redefine nothing else. They alter only their own four tables and `files` (the purpose check), and add triggers only on their own tables. So `main`'s latest stands for `app.platform_only_permissions()`, `app.role_may_hold()`, the activity and notification checks and the retention list. FN4's and H3's migrations name no F4 object.
- F4's own functions (`app.expense_claims_guard()`, `app.expense_draft_is_mine()`, `app.expense_line_refs_ok()`, `app.attendance_selfies_due()`, `app.drop_attendance_selfie()`) share no name with a function on `main`.
- Matrix fixture offsets: H3's counts use 0x84 and 0x85 and FN4's valuation checks 0xe4, each in its own tables. F4's files 0xc0 to 0xc3 and its rows 0xc4 to 0xca do not clash with them. The security suite's matrix passed.
- Shared lists grepped for a key used twice, and none found:
  - the command registry (315 entries) and the command names;
  - `BOS_PREFIXES` (`/home` once), `nav.ts` ids and hrefs, `CLIENT_SCOPES` (the same repeats as `main`'s);
  - the testing lists, `MACHINES_IN_USE`, the journey users (18);
  - `audit.ts`'s actions, code groups, field kinds and state groups;
  - `en.json` (by raw parse), the copy-lint lists;
  - the permission catalogue and the event catalogue: the same repeats as `main`'s, plus `hr.attendance.record` in the key list and in the scopes map, as every key is.
- Typecheck right after the merge: 12 of 12 tasks.

**Fixes the merge needed** (each its own commit):
- `23362295`: `js-budget.json` raises three pages that were over without a raise, each by 1 kB: `/price-master` 252 → 253 (measured 252.2 kB), `/imports/new` 205 → 206 (205.1) and `/inventory/stock/[entityId]/[itemId]` 251 → 252 (251.0). No other page is raised. Two pages pass 0.1 kB under their budgets: `/admin/integrations` (245.9 of 246) and `/inventory/hubs` (247.9 of 248). CI may measure them slightly higher.
- `1ab97f2f`: the `/leads` document budget 47 → 48 kB. The desktop-light update run measured 47.2 kB (`leads.spec.ts:66`, WEB-1), for F4's error sentences and the shell's My expenses entry beside FN4's and H3's.

**`integrate.sh` in parts** (through `heavy.sh`, each on a fresh Postgres on 54340; each part wrote its own log, `<worktree>.int.log`, `.int2.log`, `.int3.log` and `.int4b.log`):
- `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- `unit`: `=== INTEGRATION PARTIAL (unit)`. Domain 134 files, 3,332 tests; web 185 files, 1,381 (1 skipped); contracts 349; db 190; tokens 146; ui 107; tally-connector 68 (1 skipped); voice 49; voice-agent 23; copy-lint 17. `@shakti/field` jest: 15 suites, 68 tests.
- `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`. db 80 files, 2,479 tests; domain 134 files, 1,905; web 50 files, 583 (2 skipped, J3's real-OCR cases, as on `main`). `db:verify`: every migration is applied as it is on disk.
- `audit build jsbudget gitleaks`: the first run failed only at `jsbudget` (the three pages above). After `23362295` it gave `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`: every page within its budget (95 pages), and gitleaks found no leaks in 36 commits.
- The e2e step was not run; the three `e2e:snap` projects below ran every journey.

**Journeys and Linux baselines** (`e2e:snap -- --project=<project>`, each run on its own fresh database from `fresh-db.sh shakti-pg-f4-attendance-expenses 54332`, then `db:migrate` and `db:seed`; the update run used `--update-snapshots=changed`, and the verify run used a second fresh database):

| Project | Update | Verify |
|---|---|---|
| desktop-light | 286 passed, 1 failed (the `/leads` document budget, fixed by `1ab97f2f`), 1 skipped; 19 pictures changed | 287 passed, 1 skipped, nothing changed |
| desktop-dark | 272 passed, 16 skipped; 19 changed | 272 passed, 16 skipped, nothing changed |
| phone | 272 passed, 16 skipped; 4 changed | 272 passed, 16 skipped, nothing changed |

The skipped case on desktop-light is J3's `documents.spec.ts:48` upload, skipped as on `main`.

Each changed picture was measured against its committed one. I opened the home pages, the roles list, the walk-in form and the catalogue's one change outside the menu:
- **The menu's mask one entry (34 px) taller**, for My expenses, and nothing else (7,582 pixels in the menu column), in 15 desktop pictures per theme: `admin` design, `agents` admin-agents, `catalogue` read-only, `finance` order payments for Accounts, `imports` identity-left-out and job, `integrations` health, `inventory` stock-hubs, `pipelines` settings, `procurement` vendors, `projects` project page, `schedule` board day, `stock-counts` count-to-count, `warranty` list, and `walk-in`, where the mask reaches the picture's foot and grows by 18 px (4,014 pixels). `main` changed these for FN4's or H3's menu entry, so the merge carried `main`'s picture without F4's entry.
- A few pixels outside the menu change in three of them, at most 5 in a pixel's colour sum: 40 pixels on the catalogue's category box (light), 110 on imports-job and 102 on pipelines settings (dark). This is anti-aliasing, not content.
- **The home pages' Where to go cards gain the My expenses card** beside FN4's Stock valuation and Month-end stock check and H3's Stock counts. The cards after it move along:
  - desktop: the Accounts page grows by 108 px and the General Manager's by 108 px. The Executive's is 20 px shorter, since its last row fills and the rows above take shorter cards.
  - phone: every home page grows by 110 px.
  - These are `targets.spec.ts`'s three home pictures in all three projects.
- **`roles.spec.ts/roles.png`**: each role's permission count is one higher (F4's grants), in all three projects. `main`'s picture, taken in the conflict, lacked them.
- Nothing in any changed picture shows today's date, a notice or another value that changes from run to run. The verify runs confirm it.
- Committed per project as "test(e2e): f4-attendance-expenses's Linux baselines": desktop-light `50abd8b7`, desktop-dark `8d2baf69` and phone `16b0ee97`.

**Not done here:** the pull request (`js-budget.json` is changed, so it waits for the owner's `checks-ok`). The phone's cached photo copy remains the named follow-up that waits on the owner's go-ahead for `expo-file-system`.

### Integration prep after D2 (ahead-prep), 01-12-2026, prep lane (cloud VM, worktree `/home/user/shakti-wt/f4-ahead`, branch `prep/f4-attendance-expenses`, Postgres 54332, app 3032)

Opus 5.5 at high. Ahead-prep (slice-integration §5) for F4 to merge right after D2 (#347).

**The two merges**, from the pre-merge commit `0cdb2a10d`:
- `main` `31e56c066` (#346): already in, by `f710c135` (the prep after 346). `git merge origin/main` said "Already up to date", so it made no commit.
- D2's head `60a5c8fc5` (`origin/feat/d2-dispatch`, the commit the lead named): taken in by the merge commit `e6faa658e`. 40 files conflicted (19 pictures, the journal and three snapshots, 17 others):
  - `merge-union.py` before `git add` on `contract-values.ts`, `contracts/src/api/files.ts`, `files/limits.ts`, `files/purposes.ts`, `files/purposes.test.ts`, the state-machine registry, the matrix fixture, `files.test.ts` and `role-entity-matrix.test.ts`. It reported 11 union hunks and left none; I read each. F4's lines sit beside D2's.
  - `schema/files.ts`'s purpose check and DATABASE §6's `files` row by hand: D2's list, then F4's two purposes.
  - `merge-json.py` on `en.json`: no key changed on both sides. D2's removal of `errors.eway_bill_missing` stands, since no code reads it.
  - The copy-lint config: `merge-copylint.py`'s union, run from a copy whose marker reads `>>>>>>> 60a5c8fc5` in place of `origin/main`. Every button key from both sides is kept (358).
  - `js-budget.json`: D2's file, with F4's own `/expenses` entry added. F4's earlier raises were dropped (`/inventory/stock/[entityId]/[itemId]` 252, `/imports/new` 206), and each page was measured again (below). D2 already holds `/price-master` 253 and the `/leads` document 48.
  - `docs/data` came from D2 and was regenerated. The 19 conflicted pictures came from D2 and were remade below.
  - Every other file both sides changed merged with no marker. A script checked that every line either side added is in the result: 85 files, none lost.

**Migrations:** `pnpm install --offline --frozen-lockfile` ran first, then `renumber-migrations.mjs origin/feat/d2-dispatch 0cdb2a10d`:
- 0305_f4_attendance_expenses → **0317**
- 0306_f4_attendance_expenses_rls → **0318**
- 0307_f4_selfie_retention → **0319**

Their journal times are 1796078194417, 1796078195417 and 1796078196417, after D2's 0316 (1796078193417). `pnpm db:generate` reported "No schema changes, nothing to migrate". `pnpm db:docs` and `machines:docs` were rerun. DATABASE §6's four F4 rows now cite 0317 and 0318.

**Redefinitions checked against D2's latest**, each edited after the renumbering:
- `files_purpose_check` (0317) against D2's 0305, the only other redefinition (D2's 0314 changes only the `files_dispatch_people` policy). It now holds all 24 of D2's purposes, `arrival_photo` and `challan_pdf` among them, then F4's `attendance_selfie` and `expense_receipt`: 26, none twice. The schema and the last snapshot hold the same list.
- `app.file_purpose_grant()` (0318) against D2's 0306. D2's two lines are added in both lists (`arrival_photo` → `inventory.dispatch.write:entity` / `inventory.stock.read`, `challan_pdf` → `files.process:entity` / `inventory.stock.read`). A diff with D2's function now shows only F4's two purposes in each list.
- The lead named three more:
  - `app.platform_only_permissions()` (D2's 0310);
  - the notification and milestone checks (D2's 0309);
  - D2's `files_dispatch_people` policy (0311, 0314).
  F4 redefines none of them, so D2's versions stand. F4 adds no platform-only key. D2's restrictive policy reads only `challan_pdf` and `arrival_photo` files, so it does not reach F4's selfie or receipt.
- F4's own functions (`app.expense_claims_guard()`, `app.expense_draft_is_mine()`, `app.expense_line_refs_ok()`, `app.attendance_selfies_due()`, `app.drop_attendance_selfie()`) share no name with any of D2's.
- Matrix fixture ids: no two `files` rows share an id. F4's files are 0xc0 to 0xc3 and D2's are 0xc8 and 0xc9. D2's dispatch rows also use 0xc0 to 0xc6, but each in its own table, and many existing ids are already shared across tables this way. The security suite's matrix passed.
- I grepped the shared lists for a key used twice and found none:
  - command names (324);
  - `nav.ts` ids and hrefs (56);
  - `MACHINES_IN_USE` (24);
  - the purpose lists in contracts, `contract-values.ts`, the schema, 0317, `purposes.ts` and `limits.ts`;
  - the testing lists (125 entity tables) and the journey users (18);
  - `PERMISSION_KEYS`;
  - `en.json` (parsed raw).
- Typecheck right after the merge: 12 of 12 tasks.

**Fixes the merge needed** (each its own commit):
- `d558b79a4` raises five pages by 1 kB each. They were over without F4's dropped raises, measured beside D2's Dispatch menu entry:
  - `/inventory/stock/[entityId]/[itemId]` 251 → 252 (251.4 kB);
  - `/inventory/hubs` 248 → 249 (248.1);
  - `/admin/integrations` 246 → 247 (246.1);
  - `/inventory/serials/[id]` 244 → 245 (244.3);
  - `/imports/new` 205 → 206 (205.2).
  `/price-master` passes at D2's 253 (251.9 kB).
- `39a391623`: the `/leads` document budget 48 → 49 kB. The desktop-light update run measured 48.1 kB (`leads.spec.ts:66`, WEB-1).

**`integrate.sh` in parts** (through `heavy.sh`, each on a fresh Postgres on 54340; logs `<worktree>.int.log`, `.int2.log`, `.int3.log`, `.int4.log` and `.int4b.log`):
- `install lint format copylint generated typecheck`: `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)`.
- `unit`: `=== INTEGRATION PARTIAL (unit)`, with no task taken from the cache.

  | Workspace | Files | Tests |
  |---|---|---|
  | domain | 134 | 3,363 |
  | web | 186 | 1,384 (1 skipped) |
  | contracts | 27 | 349 |
  | db | 16 | 191 |
  | tokens | 3 | 146 |
  | ui | 11 | 107 |
  | tally-connector | 11 | 68 (1 skipped) |
  | voice | 5 | 49 |
  | voice-agent | 5 | 23 |
  | copy-lint | 1 | 17 |
  | `@shakti/field` (jest) | 15 suites | 68 |

- `security dbverify`: `=== INTEGRATION PARTIAL (security dbverify)`.
  - db: 81 files, 2,523 tests.
  - domain: 135 files, 1,937 tests.
  - web: 50 files, 583 tests (2 skipped, J3's real-OCR cases, as on `main`).
  - `db:verify`: every migration is applied as it is on disk.
- `audit build jsbudget gitleaks`:
  - The first run (`.int4.log`) failed only at `jsbudget`, on the five pages above.
  - After `d558b79a4`, `.int4b.log` gave `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`: every page within its budget (98 pages), and gitleaks found no leaks in 93 commits.
- The e2e step was not run; the three `e2e:snap` projects below ran every journey.

**Journeys and Linux baselines.** Each project ran `e2e:snap -- --project=<project>` on its own fresh database, made by `fresh-db.sh shakti-pg-f4-ahead 54332` and then `db:migrate` and `db:seed`. The update run used `--update-snapshots=changed`; the verify run used a second fresh database.

| Project | Update | Verify |
|---|---|---|
| desktop-light | 290 passed, 1 failed (the `/leads` document budget, fixed by `39a391623`), 1 skipped; 21 pictures changed | 291 passed, 1 skipped, nothing changed |
| desktop-dark | 276 passed, 16 skipped; 21 changed | 276 passed, 16 skipped, nothing changed |
| phone | 276 passed, 16 skipped; 3 changed | 276 passed, 16 skipped, nothing changed |

The skipped case on desktop-light is J3's `documents.spec.ts:48` upload, skipped as on `main`.

I measured each changed picture against its committed one. I opened the Accounts and Executive home pages (light), the Accounts home page (dark), the phone's Accounts home page and D2's dispatch list.
- **The menu's mask is one entry (34 px) taller, for My expenses, and nothing else changed** (7,582 pixels in the menu column). This holds in 18 desktop pictures per theme:
  - `admin` design;
  - `agents` admin-agents;
  - `catalogue` read-only;
  - D2's three `dispatch` pictures (list, picking, sheet);
  - `finance` order payments for Accounts;
  - `imports` identity-left-out and job;
  - `integrations` health;
  - `inventory` stock-hubs;
  - `notifications` settings;
  - `pipelines` settings;
  - `procurement` vendors;
  - `projects` project page;
  - `schedule` board day;
  - `stock-counts` count-to-count;
  - `warranty` list.
  D2 made or changed these with its Dispatch entry, so the merge carried D2's picture without F4's entry.
- Outside the menu, a few pixels change in four of them, by at most 4 in a pixel's colour sum. This is anti-aliasing, not content:
  - light: 57 pixels on agents, 82 on the catalogue's category box and 104 on imports-job;
  - dark: 44 on the catalogue;
  - dark Accounts home page: 29 on the Open dealer credit button.
- **The home pages' Where to go cards gain My expenses**, after Leave and before Activity log for Accounts, beside D2's Dispatch card. The cards after it move along:
  - desktop: the Accounts page grows by 20 px and the Executive's by 108 px; the General Manager's stays the same height;
  - phone: every home page grows by 110 px.
  These are `targets.spec.ts`'s three home pictures in all three projects.
- Nothing in any changed picture shows today's date, a notice or another value that changes from run to run, and the verify runs confirm it. `roles.png` and the walk-in form did not change: D2 left both pictures alone, so F4's versions stand.
- Committed per project as "test(e2e): f4-attendance-expenses's Linux baselines": desktop-light `abad5b117`, desktop-dark `ac64d7d8f`, phone `2147685df`.

**The checked tree:** `2ee37c634a46f01a6afa1b3af656bf9e10fbcd52` (`git rev-parse HEAD^{tree}` at `2147685df`, before this entry). Once D2 merges, `main` is merged into `feat/f4-attendance-expenses` and this branch's resolution is taken (`git checkout prep/f4-attendance-expenses -- .`). If that tree, with this run file left out, equals this one, the checks above stand.

**Not done here:** the pull request. It waits for D2 to merge and, since `js-budget.json` changes, for the owner's `checks-ok`. The phone's cached photo copy remains the named follow-up, waiting on the owner's go-ahead for `expo-file-system`.
