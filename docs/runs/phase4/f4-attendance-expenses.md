# F4 Attendance and expense capture (Phase 4, wave 3)

| | |
|---|---|
| Branch | `feat/f4-attendance-expenses` on GitHub, from `main` `898f389c` (F2 #312 merged) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): capture only (approval, regularisation and the export are Phase 5's), a selfie kept 90 days |
| Usage | briefed at lead 5h 15 %, 29-11-2026 12:40 UTC; built by Opus 5.5 at high on the seat's own account (early check 29-11-2026) |
| State | early check |
| Next step | the lead reads the early check's diff, then `continue` for the sync, the screens and the selfie sweep |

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
