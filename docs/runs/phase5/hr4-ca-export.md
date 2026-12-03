# HR4 The monthly export for the CA (Phase 5, wave 4)

| | |
|---|---|
| Branch | `feat/hr4-ca-export` on GitHub, from `main` `31e56c06` (the brief only); the build starts once HR2, HR3 and FN5 have all merged, with `main` taken in by a merge commit first |
| Runs on | a seat (seats protocol v2.1) or the lead's session; the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): pay inputs for every employee, incentive and reimbursement money read across three slices' tables through new definers, a stored file of pay data, and row security on all of it |
| Usage | brief drafted 01-12-2026 14:40 UTC by a brief lane (Opus 5.5 at high); built to the early check 03-12-2026 by build lanes in the lead's cloud VM (Opus 5.5 at high) |
| State | briefed (the lead read it 01-12-2026: every point marked lead to confirm is confirmed) |
| Next step | the build lane opens once HR2, HR3 and FN5 have merged and the cap allows; the builder takes main in by a merge commit first |

## Brief
Build [phase5 §9.1](../../03-roadmap-appendix/phase5.md#91-hr4-the-monthly-export-for-the-ca) as written, with question 9 (a) of [§2](../../03-roadmap-appendix/phase5.md#2-decisions-for-the-owner): inputs only (days, leave, overtime, released incentives and approved reimbursements, per employee and month); PF, ESI, TDS and pay are the CA's; the export is an `.xlsx` through the audited export path. The requirement is PRD HR-04: "the export for a month lists each employee once with salary inputs, released incentives and approved reimbursements"; §13's tests are "each employee once; each claim and incentive once". BLUEPRINT §8.9's last line is the scope. Follow [AGENTS §6](../../../AGENTS.md#6-database-changes) and [AGENTS §5](../../../AGENTS.md#5-domain-commands).

**What this slice needs first, and waits for.** None of these is on `main` yet. Do not start before **all three** have merged; then take `main` into this branch by a merge commit (never a rebase) and build on their code as merged. Where a merged slice named a thing differently from its brief, use the merged name and say so in the report.
- **HR2** (`feat/hr2-attendance-review`, run file `hr2-attendance-review.md` on that branch; it waits for F4): the pure `classifyAttendanceDay()` in `packages/domain/src/hr/attendance-day.ts`, the only place a day's attendance is decided; the month totals it exports for HR4 (present with late, late, half days, absent, leave, holidays, weekly off, waiting for review; a half day counts 0.5); `regularisations`, `attendance_event_reviews`, `hr.attendance.read`. Its point 5 leaves to HR4 what happens once a month's sheet exists (point 8 below).
- **HR3** (`feat/hr3-incentives`, run file `hr3-incentives.md` on that branch; it waits for TC3): `incentive_accruals` (append-only, `kind` `accrue`, `release`, `withdraw` or `cancel`, `user_id` for staff, `partner_id` for partners), where a release counts in its own IST month and a withdrawal after the month's export shows as a minus in the month it happens; `hr.incentive.read`.
- **FN5** (`feat/fn5-expense-approval`, run file `fn5-expense-approval.md` on that branch; it waits for F4): `expense_reimbursements` (one run per company and month, unique on `(entity_id, month_end)`), `expense_claims.reimbursement_id`, `approved_at` and the `reimbursed` state. Its point 7 leaves the `.xlsx` to HR4.
- Through them, **F4** (`attendance_events`, `expense_claims`, `ownEmployee()`) and **TC3** (`finance.order.paid`) are needed too.
- On `main` already: HR1's `employees` (`entity_id`, `user_id`, `name`, `office`, `shift_id`, `joined_on`, `left_on`, `active`), `shifts`, `holidays`, `leave_types.is_paid`, `leave_requests`; the permission `hr.export` (scope `all`; Executive, Accounts and HR Admin; SECURITY §3.2), with no user yet; `WORKSHOP_DEFAULTS.hr.workingDaysPerMonth` (26, "for the CA's monthly sheet"); FN4's month conventions (`YYYY-MM`, stored as the month's last day, `monthEndOf()`, a month already over in India); FN3's audited export command (`finance.ageing.export`); `exceljs` in `@shakti/domain`'s dependencies (only the import parser uses it today); the render worker's stored files (`files.document.record`, `uploadKey()`), the precedent for a file the BOS makes itself.

Points the design leaves open, settled here:

1. **Who makes and reads the sheet: `hr.export` alone** (lead to confirm).
   - The sheet is made, read and downloaded with `hr.export` for the company (scope `all`, so a request covering the company): the Executive, Accounts and the HR Admin. No new permission; `reports.export` is not asked for, since `hr.export` is the export's own key.
   - The holders' own reads do not reach every input: Accounts reads no attendance and no other person's incentive, and the HR Admin reads no expense claim. So the sheet's inputs come through HR4's own definers (point 5), which answer only to holders of `hr.export` and return what the sheet carries and nothing more. This widens nothing beyond what SECURITY §3.2 already gives `hr.export` ("Export salary and incentive sheets").
   - The alternative, if the lead prefers: only the HR Admin and the Executive make the sheet (`hr.export` with `hr.attendance.manage`), and Accounts only downloads the sheets made. The definers are needed either way, for the reimbursements.
   - No agent holds `hr.export`; every command is people only and in the agent refusal sweep.
2. **One sheet per company and month, versioned** (lead to confirm).
   - A sheet is for one company (the employing company, `employees.entity_id`) and one month already over in India. The current month and later months are refused (`salary_sheet_month_open`).
   - It is made once and never changed. A correction is the next version, with a reason of 3 to 300 characters, and replaces the one before for the CA; the newest version is the current one. This is FN4's `stock_valuation_checks` pattern.
   - The person making a version names the version they last saw (0 for none). A version made meanwhile refuses theirs (`salary_sheet_changed`, "Someone made this month's sheet just now. Check the month again."); two makers at once give one version (the unique key, mapped through `constraintReasons`).
   - Any month may get a new version, not only the newest (lead to confirm).
3. **Who is on the sheet: each employee once.**
   - Everyone on the company's staff list employed on at least one day of the month (`joined_on` on or before the month's last day, and `left_on` empty or on or after its first day), active or not.
   - Also anyone on the company's staff list with money in the month (a released or withdrawn incentive, or a reimbursed claim the sheet takes) who was not employed in it, such as a person paid after leaving (HR3's "Left on …"). Their attendance columns are empty.
   - A person with released incentive money in the month and no staff record in the company: making the sheet is refused, and the month page names them so HR adds them to the staff list first (`salary_sheet_payee_not_on_staff`) (lead to confirm; the alternative is to list them in a block of their own by their sign-in name).
   - Referral partners are not on the sheet: they are not employees, and their names and phones are read only with `hr.incentive.manage` (HR3 point 8) (lead to confirm).
   - One row per person, enforced by a unique key on the sheet and the employee. Ordered by name, then id.
4. **The columns** (lead to confirm the list and its order). Every heading, the sheet names and the file name come from `en.json`.
   - **The header block:** the company, the month, the version, made on and by whom, "Standard working days in a month: 26" from `WORKSHOP_DEFAULTS.hr.workingDaysPerMonth`, and for a version after the first, "Replaces version n" with its reason.
   - **Per person:** name; office; joined on and left on (when either falls in the month); "No shift set" when the person has none.
   - **Days, from HR2's classifier only:** working days scheduled (the month's days that are neither a weekly day off nor a holiday, within employment); days present (a half day counts 0.5, late days included); late days; half days; absent days; paid leave days and unpaid leave days (the classifier's leave days, split by the request's `leave_types.is_paid`); holidays; weekly days off; days not yet decided (the classifier's `waiting_review`).
   - **Overtime:** HR-1 gives no overtime rule, so the sheet reports the facts and computes no pay. "Time beyond the shift" in hours and minutes: on a working day, the minutes worked beyond the shift's own length (its end less its start, as HR2 counts time worked without taking lunch off); on a weekly day off or a holiday, every minute worked. "Days worked on a day off" counts HR2's `worked_on_day_off` mark. No threshold and no named default until HR-1 gives the rule, which then replaces this in one place (lead to confirm).
   - **Money:** incentives released in the month (HR3's `release` rows of the IST month less its `withdraw` rows, staff only, `numeric(14,2)`); claims reimbursed (count) and amount reimbursed, from the reimbursement runs the sheet takes (point 6).
   - **No loss-of-pay or paid-days figure:** how late days, half days and unpaid leave turn into pay is HR-1's rule and the CA's work (question 9 (a)).
   - A totals row closes the sheet.
   - A second worksheet, "Reimbursed claims": one row per claim the sheet takes, with the person, the claim's submitted and approved days, the run's month and the claim's total, so the CA sees each claim once. Not its lines, categories or receipts.
   - Never on the sheet, its rows, the audit trail or a DTO: a phone, a selfie, a position or distance, a regularisation's or claim's reason, a claim line, an order, a partner, a rate or a slab.
5. **Database rules.** All in HR4's custom migration, under comments naming HR4.
   - **`salary_sheets`** (DATABASE §6.8 plans it with `period` and `file_id`): `entity_id`; `month_end` (the month's last day, as FN4 and FN5 store a month); `version` (unique with the company and month); `reason` (on every version after the first, and only those, a check); `people_count`; `file_id` (a composite foreign key to the file with the company, null until the file is stored, set once and never changed); `created_by`, `created_at`. Index `(entity_id, month_end desc, version desc)`.
   - **`salary_sheet_lines`**: the frozen rows of one version. `entity_id`, `sheet_id` and `employee_id` (composite foreign keys with the company), the figures of point 4 (days as `numeric(5,1)`, counts as integers, minutes as an integer, money as `numeric(14,2)`), unique on `(sheet_id, employee_id)`.
   - **`salary_sheet_runs`**: which month's sheet took each reimbursement run. `entity_id`, `month_end`, `reimbursement_id` (a composite foreign key to FN5's run with the company, **unique**), and the sheet that first took it.
   - All three are append-only (`UPDATE` and `DELETE` revoked; `file_id`'s one setting goes through the definer below), with row security forced and failing closed, read with `hr.export` for the company on both pools, and readable by no other role and not by the reporting role. **No request role inserts:** every row is written by HR4's definers (lead to confirm).
   - **The definers** (`search_path = ''`, each checking `hr.export` for the company in its body, revoked from `public` and `readonly_reporter`, executable by `app_user`, and the reads by `app_reader` too):
     - `app.salary_sheet_people(entity, month_end)`: point 3's people, with `id`, `name`, `office`, `shift_id`, `joined_on`, `left_on`, `user_id`; never the phone or the manager.
     - `app.salary_sheet_attendance(entity, month_end)`: for those people, only what HR2's classifier needs: each check-in's time and type and whether it counts (it needed no review, or its review accepted it), each approved regularisation's day and times, and each approved leave span's days with whether its type is paid. Never a position, distance, selfie, site, note or reason. The window is the month plus the days on each side that HR2's day windows reach.
     - `app.salary_sheet_money(entity, month_end)`: per person, the incentives released less withdrawn in the IST month (staff only), and the reimbursement runs not yet taken by any sheet with `month_end` on or before the month's, with each run's claims (claim, employee, submitted and approved days, total).
     - `app.salary_sheet_issue(entity, month_end, seen_version, reason, lines jsonb)`: in one transaction, refuses a month not over, a stale `seen_version` and a payee not on the staff list; takes the runs of `app.salary_sheet_money()`, inserts the sheet, its lines and its `salary_sheet_runs` rows; and **checks in SQL** that the lines name exactly point 3's people, each once, and that each line's incentive and reimbursement money equals the ledgers' sums for that person, so the money's "each once" holds in the database whatever the caller sends. Attendance figures come from the command's TypeScript (HR2's classifier), which the database cannot recompute.
     - `app.salary_sheet_attach_file(sheet, file_id, key, size, sha256)`: inserts the `files` row as `ready` (purpose `salary_sheet`, the key `<company>/salary_sheet/<file id>.xlsx` as `uploadKey()` makes it, `scanResult` naming a file the BOS made) and sets the sheet's `file_id` once.
   - **A new file purpose, `salary_sheet`:** no request uploads it (`write: null`), read with `hr.export` (`read: 'hr.export'` in `FILE_PURPOSE_RULES`). Redefine `app.file_purpose_grant()` and widen `files_purpose_check` (`NOT VALID`) from `main`'s latest text at your merge, keeping every purpose of it: F4, J6 and other queued slices redefine both. The upload sweep never touches a `salary_sheet` file.
   - **Indexes** for the definers' reads that `EXPLAIN (ANALYZE)` shows are needed (point 11); in HR4's migration, never by changing another slice's.
   - **The registration lists:** the testing lists (`ENTITY_TABLES`), a fixture row per company and a rule in the role × company matrix, `app_reader` grants, `NARROWER`, `enum-sync` for any list check, the reader definer list, the file purposes' test (`purposes.test.ts`), DATABASE §6.8 rows and §4.1 definers, and the purposes list.
   - **Retention:** no rule until FIN-2 gives the CA's periods; the sheets are kept (lead to confirm).
6. **Each claim and each incentive once, across months and versions.**
   - **Reimbursements by run:** a run belongs to the first sheet that takes it (the unique `reimbursement_id`). The sheet of month M takes every run of the company not yet taken whose `month_end` is on or before M's; a later version of M keeps M's runs and adds any run made since that no sheet has taken. A run made late for an earlier month goes to the next sheet made. A claim is in exactly one run (FN5), so in exactly one month's sheet.
   - **Incentives by month:** a `release` or `withdraw` row counts in its own IST month, and once that month is over no row lands in it, so every version of a month gives the same figure and no movement is counted twice. A withdrawal of money already sent shows as a minus in the month it happens (HR3 point 4).
   - **Attendance** is read live at each version, so a version made after a correction carries it.
7. **The file: made by the BOS, kept with the sheet** (lead to confirm).
   - `salarySheetWorkbook()` in `packages/domain/src/hr/salary-sheet-file.ts` (where `exceljs` already is) builds the workbook from a version's frozen lines and its claims, with the headings passed in from `en.json` by the web layer. Money as numbers in an Indian rupee format, days and counts as numbers, every text cell a plain string (never a formula, so a name such as `=1+1` stays text).
   - **The flow, in the server action:** (1) `hr.salary_sheet.issue` freezes the version in one transaction and answers its lines; (2) the action builds the workbook from those lines and puts it in the file store under the sheet's key (the store keeps the first bytes put under a key); (3) `hr.salary_sheet.file.record` records the stored bytes' size and SHA-256 through `app.salary_sheet_attach_file()`, as the render worker records a PDF.
   - If step 2 or 3 fails, the version stands without a file, and the month page offers "Make the file again", which rebuilds the workbook from the frozen lines and repeats steps 2 and 3. A version's file therefore always holds that version's lines.
   - **Download:** a route under `/hr/salary-sheets` (as U2's purchase order PDF route) runs `hr.salary_sheet.download`, then reads the bytes from the store and answers them as an attachment with `cache-control: private, no-store`. Each download is audited (lead to confirm).
   - The file's name: the company's short name, "salary inputs", the month and the version, from `en.json`.
8. **A correction after the sheet went to the CA** (HR2's point 5 left it to HR4) (lead to confirm).
   - Nothing is locked: a regularisation or a check-in review for a day of a month with a sheet is still allowed, because the record must be right, and HR4 changes nothing in HR2's guard or tables.
   - The month page's check (point 10) marks each person whose figures differ from the current version ("Changed since version n"). HR or Accounts then makes the next version with a reason, and sends it to the CA in place of the earlier one.
9. **Commands.** People only, audited with ids, the company, the month, the version and counts (people, runs, claims), never an amount, a name or a reason's text beyond the version's reason; each with its denied, wrong-company and happy-path tests, and in the agent refusal sweep.
   - `hr.salary_sheet.issue` (`hr.export`): input the company, the month (`YYYY-MM`, FN4's schema), the version seen and the reason. It reads the definers, classifies each person's days with HR2's classifier, works out point 4's figures with HR4's pure functions, and calls `app.salary_sheet_issue()`.
   - `hr.salary_sheet.file.record` (`hr.export`): records a version's stored file once; a second record of the same bytes answers unchanged.
   - `hr.salary_sheet.download` (`hr.export`): answers the version's stored file's key, audited with the sheet, the company, the month and the version.
   - No event is emitted, since no worker consumes one.
   - The pure functions in `packages/domain/src/hr/salary-sheet.ts`, each tested: the person's line from HR2's day results (the leave split, the time beyond the shift, the days worked on a day off, the scheduled working days), and the difference between a check and a version. **No day is classified again outside HR2's classifier.** If HR2's month totals exist only as a query under the viewer's permissions, call its pure classifier per day and add the totals HR4 needs in HR4's file, never a copy of HR2's rules.
10. **Queries** in `packages/domain/src/queries/hr/salary-sheets.ts`, each under the viewer's own permissions and in the reader-parity sweep:
    - `checkSalarySheetMonth` (the month as it would be made now: the lines, the warnings, and the people whose figures differ from the current version);
    - `listSalarySheets` (a company's months over, newest first, the last 12 at first with more on demand, each with its current version, who made it and when, the people count and whether its file is stored);
    - `readSalarySheet` (one version: its header and a page of 50 lines by name, keyset).
    - The warnings: days not yet decided, people with no shift set, regularisations still waiting for the month, and payees not on the staff list. None refuses the sheet except the last (lead to confirm).
11. **Measures.** `EXPLAIN (ANALYZE)` under row security at volume, on 2,000 people of one company with 31 days of four check-ins each (5 % under review), 500 regularisations, 200 approved leave spans, 20,000 incentive movements and 40,000 claims in 24 runs: each definer, `listSalarySheets`, `readSalarySheet`'s page, and the whole of `hr.salary_sheet.issue` timed end to end (under 10 seconds at that size, or say what it took and why). Extend HR2's or F4's spike, or add `packages/domain/tests/spike/salary-sheet-explain.ts`.
12. **Screens** (web only).
    - **HR › Salary sheet for the CA, `/hr/salary-sheets`:** a menu entry for `hr.export` at `all` scope. A company picker and the months over, newest first, from `listSalarySheets`, with "Make the sheet" on a month without one.
    - **The month, `/hr/salary-sheets/[month]`** (the company as a search parameter, as the other company-picked pages do):
      - "Check the month" runs `checkSalarySheetMonth`: the warnings, then the people, 50 to a page, with point 4's figures and, where a version exists, the "Changed since version n" mark.
      - "Make the sheet" (or "Make version n") opens a confirmation, with the reason in the dialog's field for a later version.
      - The versions, newest first, each with who made it, when, its reason and Download; "Make the file again" on a version without its file.
    - The page helpers in `apps/web/src/screens/salary-sheets.ts`; every word in `en.json` (`hr.salarySheets.*`), with new button keys in `copy-lint.config.json`.
    - The pages' budgets in `js-budget.json` as measured. It is a checks file, so the pull request needs the owner's `checks-ok`. Drop any shared page's raise if the menu-rendering slice (`fix/shell-menu-budget`, DECISIONS 01-12-2026) has merged.
13. **Journeys** (`apps/web/e2e/salary-sheet.spec.ts`, with axe and snapshots, seeded by `e2e/setup/salary-sheet.ts` as the table owner, on a past month and people of its own per project, so the three projects never make the same sheet). The seed gives one person a late day, an absent day, a day of paid leave, a day of unpaid leave and a holiday; a released incentive; and a reimbursed claim in a run.
    1. The HR Admin opens Salary sheet for the CA, picks the company and the month, checks it (the person once, with the seeded figures), makes the sheet and downloads the file (its name and that it is a workbook; the figures are asserted by the suites, not the journey).
    2. Accounts opens the same month and downloads the same version.
    3. The setup approves a regularisation for that month. The HR Admin checks the month again, sees the person marked changed, and makes version 2 with a reason.
    4. A Sales Lead has no menu entry and gets not-found on `/hr/salary-sheets`.

    Mask every date and month in the snapshots.
14. **Documents.**
    - phase5 §9.1's "Built (HR4)" note.
    - DATABASE §6.8 (the three tables, `salary_sheets` from Planned to Built), §4.1 (the five definers), §5 (the append-only tables) and §4.4's list of who creates and reads a file of each purpose.
    - SECURITY §8's uploads line (the `salary_sheet` purpose) and §4's isolation line for the sheets; §3.2 unchanged.
    - PRD HR-04's test row.
    - `pnpm db:docs` regenerated.

**Early check (Tier A):** once the three tables, the policies, the definers, the file purpose, the pure functions, the three commands and their tests are committed, write a short report and push `report: hr4-ca-export early check`, then stop. The tests to commit first:
- **Each employee once.** On real Postgres, a month with people who joined and left in it, a person who left before it but was paid an incentive in it, and a person in two companies: each company's sheet names each of its people once. A line set that leaves a person out, names one twice or adds someone else is refused by `app.salary_sheet_issue()`. A released incentive for someone not on the staff list refuses the sheet.
- **Each claim once.** Across two months, a run made after its month's sheet goes into the next sheet made; version 2 of a month keeps version 1's runs; two makers of one month at once give one version; no run is on two months' sheets; each line's reimbursement money equals its runs' claims, and the database refuses a line that differs.
- **Each incentive once.** A release in one month and its withdrawal in the next show as plus and minus in their own months; version 2 of a month gives the same incentive figures; partners are on no sheet; the database refuses a line whose incentive money differs from the ledger.
- **The days equal HR2's.** For the same people and month, as the HR Admin (who reads both), the sheet's days present, late, half days, absent, leave, holidays, weekly off and not yet decided equal HR2's month totals. Unit tests of the pure functions: the leave split, the time beyond the shift on a working day, a weekly day off and a night shift, and the scheduled working days for a person who joined mid-month.
- **Who reads what, on both pools.** The Executive, Accounts and the HR Admin read the company's sheets, lines, runs and files; every other role, every agent and the reporting role read nothing and run no definer; another company's holder reads nothing. The tables are append-only even to `hr.export` holders, and `file_id` is set once. A month not over is refused.
- **Nothing private.** No phone, position, selfie, reason, claim line, partner or rate in a line, a definer's answer, an audit row or a DTO.
- **The file.** `salarySheetWorkbook()` read back with `exceljs`: one row per line in order, the totals row, the claims sheet with each claim once, and a name beginning with `=` kept as text.

Files owned:
- The migrations for `salary_sheets`, `salary_sheet_lines`, `salary_sheet_runs`, their policies, the five definers, the `salary_sheet` purpose in `app.file_purpose_grant()` and `files_purpose_check`, and any index point 11 needs.
- `packages/domain/src/hr/salary-sheet.ts` and `salary-sheet-file.ts`.
- `packages/domain/src/commands/hr/salary-sheets*.ts` and `packages/domain/src/queries/hr/salary-sheets.ts`.
- `packages/contracts/src/hr/salary-sheets.ts`.
- `apps/web/src/app/(bos)/hr/salary-sheets`, its route and actions, `apps/web/src/screens/salary-sheets.ts`.
- `apps/web/e2e/salary-sheet.spec.ts` and its setup.

Do not touch:
- HR2's classifier, regularisations, reviews, their guard and policies (call the classifier; point 9's exception only if its totals are a query).
- HR3's ledger, rules, close, workers and statements (read `incentive_accruals` through HR4's definer only).
- FN5's claims, runs, its guard and its CSV export (read through HR4's definer only).
- F4's check-ins and claims capture; HR1's `employees` policies and `app.hr_manages()`.
- `files.document.record` and the render worker (HR4 records its file through its own definer).
- RP1a's and RP1b's reports.

Review checklist:
- Each employee is on a company's sheet once; nobody employed in the month is left out.
- Each claim and each incentive movement is counted once, across months, versions and two makers at once, and the database checks the money, not only the command.
- The days come from HR2's classifier only, and equal HR2's totals.
- No sheet, line, run, file or definer answer reaches anyone without `hr.export` for the company, on either pool, nor any agent or the reporting role.
- No phone, selfie, position, reason, claim line, partner, rate or slab reaches the sheet, the audit trail or a DTO.
- A version is never changed; a correction is the next version with a reason; a version's file holds that version's lines.
- Every making and every download is audited, with no amount.
- Nothing is invented: no overtime rule, no loss-of-pay rule, no pay figure.
- `app.file_purpose_grant()` and `files_purpose_check` keep every purpose of `main`'s latest.

## How this slice runs
- **Your role:** you are this slice's builder (or, in a review lane, its reviewer), not the lead. Read `.claude/agents/slice-builder.md` (or `slice-reviewer.md`) and follow it as your rules, with this file as your brief and [the Phase 5 design](../../03-roadmap-appendix/phase5.md) (§1, §2, §3, §4, §5, §10, §13, §14 and your slice's section) as its source. `CLAUDE.md` calls every session the lead; that does not apply to you. Never run the `start-session` or `end-session` skills, open or merge a pull request, push to `main` or `ops/seats`, touch a hosted service or GitHub workflow, delete a branch, force-push, or install a package.
- **Where:** a seat of the push of 01-12 to 07-12-2026 (seats protocol v2.1, `seats/readme.md` on `ops/seats`), or the lead's session. Your seat gives you a worktree of this branch with its own Postgres and app port, and its lane prompt names them. Work only there. Put every heavy command through `bash tools/integration/heavy.sh`, and also every lint, typecheck and test while another agent runs in the VM.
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

  Run your own journeys through the lock (`pnpm --filter web e2e:seed && pnpm --filter web exec playwright test e2e/salary-sheet.spec.ts --ignore-snapshots`) and say in the report which ran. A seat's integration prep runs the whole journey set and makes the Linux baselines (DECISIONS, 28-11 and 01-12-2026), so make no baseline yourself.
- **Reporting:** write each report into this file's Report section, under a heading with the date and "seat <n>" (or "lead's session"). Commit it with the subject `report: hr4-ca-export <stage>` and push. The stages are `early check`, `done`, `fixes` and `blocked`. The lead reads only the branch.
- **Questions:** nobody answers in the session. For a minor gap, take the reasonable call, record it under "Assumptions" and continue. When no reasonable call exists (an owner's or client's decision, a missing package, a refused tool), push `report: hr4-ca-export blocked` with the question and stop.
- **Migrations:** number yours after `main`'s last at the time you take `main` in (0304 on 01-12-2026; F4's, TC3's, HR2's, FN5's, HR3's and the other queued slices' come before yours once they merge). The lead renumbers them at the merge. Never cite a migration number in code.
- **Never:** a live vendor or hosted call in a test; a `package.json` script change, a new package or a lockfile edit; an edit to a file another slice owns.
- **Usage line:** record your model and effort at the start and end in the header's Usage line (Opus 5.5 at high, on the seat's own account).

**Built beside you (the queue of 01-12-2026, [STATUS](../../10-status.md#in-progress)):**
- `f4-attendance-expenses`: check-ins and expense claims. HR2 and FN5 wait for it, so HR4 does too.
- `tc3-reconciliation`: `payments` and `finance.order.paid`. HR3 waits for it, so HR4 does too.
- `j6-qc-costs`: redefines `app.file_purpose_grant()` and `files_purpose_check`; keep its purposes at your merge.
- `d2-dispatch`, `tc4-connector-updates`, `j9-visit-booking`, `hp1-help`, `au1-autonomy` (the agent refusal sweep and autonomy), `dp1-privacy-rights`, `j4-subsidy`, `j7-whatsapp-documents` and `sr1-hardening`: none shares an object with HR4 beyond the registration points below. Any of them that adds a file purpose redefines the same function and check.
- `chore/chromium-158`: no shared file.
- Briefed and waiting beside you, **three of them needed first:**
  - `hr2-attendance-review`: **needed.** The classifier and the month totals.
  - `fn5-expense-approval`: **needed.** The reimbursement runs.
  - `hr3-incentives`: **needed.** The incentive ledger.
  - `fn6-job-costing`, `rp1a-reports` and `fix/shell-menu-budget` (the menu's budget): no shared object. RP1b's incentive statements read HR3's ledger, not HR4's sheets.

Whichever of you merges second renumbers its migrations and keeps the other's lines in every function, check and list both redefine.

Shared registration points take one line or one block each, kept together under a comment naming your slice; the lead merges them. They are:
- `en.json`, `nav.ts` and `copy-lint.config.json`;
- `WORKSHOP_DEFAULTS` (HR4 adds none);
- the permission catalogue and seed (HR4 adds none);
- the file purposes (`FILE_PURPOSES`, `FILE_PURPOSE_RULES`, `app.file_purpose_grant()`, `files_purpose_check`);
- the event catalogue and worker registry (HR4 adds none);
- the testing lists and the retention list;
- `turbo.json` and `.env.example`.

## Report

### 03-12-2026, lead's session (cloud VM, build lanes), early check
Built on `main` `0e0856ac` (HR2, HR3 and FN5 merged; taken in by the merge commit 9697af7eb; `main` has not moved since). Migrations 0358 to 0361 follow HR3's 0357, journal times after `main`'s.

**What is built** (the early check's whole list):
- **Schema and migrations:** `packages/db/src/schema/salary-sheets.ts`; `0358_hr4_salary_sheets.sql` (the three tables, their checks, composite foreign keys and indexes; `files_purpose_check` widened `NOT VALID` from J10's latest list with `salary_sheet`); `0359_hr4_salary_sheets_rls.sql` (append-only triggers, `file_id` set once by `app.salary_sheets_guard()`, forced row security on both pools with `hr.export` for the company, `app.file_purpose_grant()` from J10's 0354 body with one line added, a restrictive policy so only `hr.export` reads a `salary_sheet` file, and the definers); `0360_hr4_salary_sheet_claims.sql` (`app.salary_sheet_claims(sheet)` for the claims worksheet; a restrictive policy so no request role inserts a `salary_sheet` file); `0361_hr4_salary_sheet_months.sql` (`app.salary_sheet_first_month(company)`). `app.platform_only_permissions()` is not redefined (HR4 adds no permission).
- **Definers** (each `search_path = ''`, checking `hr.export` for the company in its body through `app.salary_sheet_caller()`, revoked from `public` and `readonly_reporter`): `app.salary_sheet_people`, `app.salary_sheet_attendance`, `app.salary_sheet_money`, `app.salary_sheet_issue` (refuses a month not over, a stale version and a payee not on staff; checks in SQL that the lines name exactly the month's people once each and that each line's incentive and reimbursement money equal the ledgers'), `app.salary_sheet_attach_file`, and the two above (`salary_sheet_claims`, `salary_sheet_first_month`). The month's people, runs, claims and incentives are worked out once in internal functions (`app.salary_sheet_month_*`) no request role runs, so the read definers and the issue definer count the same way.
- **File purpose `salary_sheet`:** `FILE_PURPOSES`, `FILE_PURPOSE_RULES` (`write: null`, `read: 'hr.export'`), the SQL grant, the check, `contract-values.ts` and the purpose's label in `en.json`.
- **Pure functions:** `packages/domain/src/hr/salary-sheet.ts` (shift length, scheduled working days, time beyond the shift per day, the line's day figures from HR2's day results with the leave split, the totals, and the check's difference against a version); `salary-sheet-file.ts` (`salarySheetWorkbook()` with `exceljs`). No day is classified outside HR2's `classifyAttendanceDay()`; HR2's `attendanceMonthTotals()` is a query under the viewer's permissions, so HR4 calls the classifier per day and sums in its own file (point 9's exception).
- **Contracts:** `packages/contracts/src/hr/salary-sheets.ts`.
- **Commands** (`packages/domain/src/commands/hr/salary-sheets.ts`, people only, `hr.export`, in the registry and the agent refusal sweep): `hr.salary_sheet.issue`, `hr.salary_sheet.file.record`, `hr.salary_sheet.download`. Audited with the month, the version, the version's reason and the counts; never an amount or a name.
- **Queries** (`packages/domain/src/queries/hr/salary-sheets.ts`, in the reader-parity sweep): `checkSalarySheetMonth`, `listSalarySheets`, `listSalarySheetVersions`, `readSalarySheet` (50 a page by name, keyset), `readSalarySheetContent` (a version's lines and claims in full, for the file).
- **Registration lists:** `ENTITY_TABLES`, the role × company fixture rows and matrix rule, `grants.test.ts` (no insert or update by `app_user`; the reader definers), `files.test.ts`, `unmasked-fields.test.ts`, the audit labels (`screens/audit.ts`, `en.json`), the error sentences (`errors.salary_sheet_*`), DATABASE §6.8's three rows and `pnpm db:docs` (docs/data regenerated). The data-docs test used `salary_sheets` as its example of a planned table; it now uses `business_calendar`.

**Tests added** (case counts as written; the db suite's loops run each role and pool):
- `packages/db/tests/security/salary-sheets.test.ts`: 17 cases (who reads what on both pools, the reporting role, every definer refused without `hr.export` for the company and on the read-only pool, append-only even to the owner, `file_id` once, only `hr.export` reads the file and not the file checks, the SQL checks of people and money, a stale version, a month not over, a payee not on staff, nothing private in a definer's answer or a line, each person once with the leaver paid after leaving).
- `packages/domain/tests/commands/salary-sheets.test.ts`: 22 cases (denied, agent and wrong company for each command; each employee once, two companies; the audit row; payee not on staff; each incentive once with a release and its withdrawal in their own months and partners on no sheet; each claim once across two months, version 2 keeping version 1's runs, two makers at once, a stale view; the days equal HR2's totals as the HR Admin reads them; changed since a version and version 2; file record once and download audited for HR, Accounts and the Executive; the month list; no phone, position, selfie or request reason in any DTO).
- `packages/domain/src/hr/salary-sheet.test.ts`: 18 cases; `salary-sheet-file.test.ts`: 5 cases (read back with `exceljs`: rows in order, totals, the claims sheet once each, `=` kept as text, rupee format).

**Checks run** (this lane, after the restart; the slot database migrated and seeded first):
- `pnpm typecheck`: Tasks 12 successful, 12 total.
- `pnpm exec eslint --max-warnings 0` on `packages/contracts`, `packages/db`, `packages/domain`, `apps/web/src/screens`: clean.
- Unit tests: `@shakti/domain` 146 files, 3725 passed; `@shakti/contracts` 29 files, 355 passed; `@shakti/db` 16 files, 202 passed; `web` 200 files, 1482 passed, 1 skipped.
- `pnpm test:security`: db 92 of 93 files passed, 2910 of 2911 cases; the one failure was `fail-closed.test.ts` "pin_codes returns zero rows when the context has an empty entity scope" (it needs a PIN code row another file's fixture writes; the restarted database had none), which passed alone (360 of 360). domain 150 of 151 files (2281 of 2282): `reader-parity` "covers every query the domain exports" failed because `checkSalarySheetMonth` is not a `list…`/`read…` name; moved to `OTHER_READS` as J5's `checkScheduleVisit` is, then 8 of 8 passed. web 54 files, 604 passed, 2 skipped. HR4's own files again after the last test: domain `salary-sheets.test.ts` 22 of 22; db `salary-sheets`, `files`, `grants`, `role-entity-matrix` 543 of 543.
- `pnpm copy-lint`: passed. `pnpm format:check`: passed.

**Not yet done** (the build after the early check): the screens, the action that stores the workbook, the download route, the menu entry, the journeys and their setup, `EXPLAIN (ANALYZE)` at volume (point 11) and the timing of `hr.salary_sheet.issue`, the remaining documents (DATABASE §4.1, §4.4, §5; SECURITY §4 and §8; PRD HR-04; phase5 §9.1's Built note), `pnpm build` and `js-budget`.

**Decisions the brief did not settle:**
- Points marked "lead to confirm" are built as the brief's first choice: `hr.export` alone makes and reads; any month may get a new version; a payee with released incentive money and no staff record refuses the sheet; partners are not on it; no retention rule.
- Two definers beyond the brief's five: `app.salary_sheet_claims(sheet)` (a version's claims for the "Reimbursed claims" worksheet and "Make the file again", read from the frozen runs) and `app.salary_sheet_first_month(company)` (the earliest `joined_on`, where the month list begins). Both check `hr.export` for the company and answer nothing else.
- Two queries beyond the brief's three: `listSalarySheetVersions` (a month's versions for its page) and `readSalarySheetContent` (a version's lines and claims in full, to build its file).
- A refusal beyond the brief's: `salary_sheet_inputs_changed` ("The month's figures changed while the sheet was being made. Check the month again."), the sentence for `app.salary_sheet_issue()`'s SQL checks (people or money differing from the ledgers) and for a run another month's sheet took meanwhile (`salary_sheet_runs_reimbursement_unique`), through `constraintReasons`: from the command, either means something moved between its read and the write.
- `salary_sheet_lines` freezes the person's name, office, joined and left days and whether a shift is set, and an `employed` flag (a person paid after leaving has no day figures, held by a check), so a version and its file never change when the staff record does.
- The audit row carries the version's reason (`sheetReason`), as the brief allows; nothing else of text.
- A `salary_sheet` file is closed by two restrictive policies: only `hr.export` for the company reads one (not the file checks, `files.process`), and no request role inserts one.

## Review
