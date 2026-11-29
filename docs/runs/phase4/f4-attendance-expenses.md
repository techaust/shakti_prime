# F4 Attendance and expense capture (Phase 4, wave 3)

| | |
|---|---|
| Branch | `feat/f4-attendance-expenses` on GitHub, from `main` `898f389c` (F2 #312 merged) |
| Runs on | a seat (seats protocol v2); the lead integrates in the cloud (owner, 27-11-2026, the seven-day push) |
| Tier | B ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): capture only (approval, regularisation and the export are Phase 5's), a selfie kept 90 days |
| Usage | briefed at lead 5h 15 %, 29-11-2026 12:40 UTC |
| State | briefed |
| Next step | the builder |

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
