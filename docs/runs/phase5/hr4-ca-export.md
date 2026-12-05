# HR4 The monthly export for the CA (Phase 5, wave 4)

| | |
|---|---|
| Branch | `feat/hr4-ca-export` on GitHub, from `main` `31e56c06` (the brief only); the build starts once HR2, HR3 and FN5 have all merged, with `main` taken in by a merge commit first |
| Runs on | a seat (seats protocol v2.1) or the lead's session; the lead integrates in the cloud (owner, 01-12-2026, the push of 01-12 to 07-12-2026) |
| Tier | A ([models-and-usage §2](../../runbooks/models-and-usage.md#2-slice-tiers)): pay inputs for every employee, incentive and reimbursement money read across three slices' tables through new definers, a stored file of pay data, and row security on all of it |
| Usage | brief drafted 01-12-2026 14:40 UTC by a brief lane (Opus 5.5 at high); built to the early check 03-12-2026 by build lanes in the lead's cloud VM (Opus 5.5 at high); built to done 03-12 to 04-12-2026 by build lanes in the lead's cloud VM, the last resumed after a VM restart (Opus 5.5 at high) |
| State | built, review fixes done, prepped after J8 (Integration prep, 04-12-2026); clash-checked on the chain tip RP1b on `early/hr4-ca-export`, five pages 0.1 kB over their budgets (Integration prep, clash check, 04-12-2026); ahead-prepped on R2's prep head on `prep/hr4-ca-export`, blocked at 16 pages over their budgets, then (after the lead's raise) at the `/leads` document budget, 53.9 kB of 53; ahead-prepped after the lead's two raises, every check, journey and Linux baseline passing on `5b99a36b`; on R2's final head with HR4's two budget sentences, part 4 and the leads journeys passing on the final tree `94ee9522` (Integration ahead-prep, 05-12-2026) |
| Next step | the lead reads the fix round, then integrates (the owner's `checks-ok` for `js-budget.json` and `copy-lint.config.json`) |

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

### 04-12-2026, lead's session (cloud VM, build lanes), done
The lead accepted the early check on 03-12 with every decision as made. Built on the early check's base (`main` `0e0856ac`, by the merge commit 9697af7eb); `main` was not taken in again. A VM restart at about 00:45 UTC on 04-12 stopped the lane after 4da7f64d6; this lane resumed from there, migrated and seeded the recreated slot database (54332), and ran every check below on this tree.

**What is built after the early check:**
- **Actions** `apps/web/src/actions/salary-sheets.ts`: the reads through `executeQuery()` (`listSalarySheets`, `listSalarySheetVersions`, `checkSalarySheetMonth`, `readSalarySheetContent`) and the writes through `executeCommand()`. Making a version runs `hr.salary_sheet.issue`, builds the workbook with `salarySheetWorkbook()` from the lines the command answers, puts it in the file store under the version's key, then runs `hr.salary_sheet.file.record`. "Make the file again" rebuilds the workbook from the frozen lines and claims (`readSalarySheetContent`) and repeats the store and record steps.
- **Download route** `apps/web/src/app/(bos)/hr/salary-sheets/[month]/file/route.ts`: runs `hr.salary_sheet.download`, then answers the stored bytes as an attachment (`content-disposition` with the `en.json` file name) with `cache-control: private, no-store`. A signed-out request gets 401; a refusal, another company, an unknown version or one not stored yet gets a 404 with no file.
- **Pages** `apps/web/src/app/(bos)/hr/salary-sheets/page.tsx` and `[month]/page.tsx` (each with `loading.tsx`), both behind `screenAccess(navRequires('hr-salary-sheets'))`. The screens are `apps/web/src/components/hr/salary-sheets-screen.tsx` (the company picker and the months grid, 12 first with more on demand), `salary-sheet-month-screen.tsx` (Check the month: the warnings, then the people 50 to a page with the figures and "Changed since version n"; the versions newest first with Download and Make the file again) and `salary-sheet-dialog.tsx` (the confirmation, with the reason field for a later version). The page helpers are in `apps/web/src/screens/salary-sheets.ts`, and the reason limits are mirrored in `screens/contract-values.ts`.
- **Menu:** `nav.ts` entry `hr-salary-sheets` (HR › Salary sheet for the CA, `hr.export` at `all` scope).
- **Copy:** `en.json` `hr.salarySheets.*` (the screens, the workbook's headings, sheet names and file name) and the menu label. New button keys `make`, `makeVersion` and `makeFile` are in `copy-lint.config.json`.
- **Journeys:** `apps/web/e2e/salary-sheet.spec.ts` (the brief's four journeys, with axe on every screen and dialog, and snapshots of the dialog and the versions region with the month and times masked), `e2e/setup/salary-sheet.ts` (per project its own company and month, 2, 3 and 4 months back, and a person with a late day, paid and unpaid leave, a holiday, a waiting correction, a released incentive and a claim in the month's run) and `e2e/support/salary-sheet.ts`. The setup is called from `e2e/setup/seed.ts`.
- **Budgets:** `js-budget.json` `/hr/salary-sheets` 233 kB (measured 221.8 kB on 03-12-2026, plus 5 %) and `/hr/salary-sheets/[month]` 234 kB (measured 222.3 kB, plus 5 %). Each measure is in its reason.
- **The spike** `packages/domain/tests/spike/salary-sheet-explain.ts` (point 11).
- **Documents:** phase5 §9.1's "Built (HR4)" note. DATABASE §4.1 (the seven definers), §4.4 (the `salary_sheet` purpose), §5 (the three append-only tables) and §6.8 (the three tables Built). SECURITY §4's isolation line and §8's uploads line (the `salary_sheet` purpose, added in this lane). The PRD trace's HR-04 row. `docs/data` was regenerated at the early check, and the schema has not changed since.
- **Test fixes after the early check:** the domain suite removes its own incentive rule, and the journeys' rule holds for its month alone (cef25d3e4). The partner check looks for the partner's amount rather than any `999` that an id may hold (4da7f64d6).

**Tests added after the early check:** `apps/web/src/screens/salary-sheets.test.ts`, 9 cases. `contract-values.test.ts` gained 1 expectation pair (the reason limits). The journeys have 4 cases per project, 12 in all. The early check's suites are unchanged in count: db `salary-sheets.test.ts` 17, domain `salary-sheets.test.ts` 22, `salary-sheet.test.ts` 18 and `salary-sheet-file.test.ts` 5.

**`EXPLAIN (ANALYZE, BUFFERS)` at volume** (`pnpm --filter @shakti/domain exec tsx tests/spike/salary-sheet-explain.ts`, local slot database, 04-12-2026). The data: 2,000 people of one company, 248,000 check-ins (31 days of four, 5 % under review), 500 corrections, 200 approved leave spans, 20,000 incentive movements and 40,000 claims in 24 runs. Run as the HR Admin under row security:
- `app.salary_sheet_people()`: 2,000 rows, 6.3 ms.
- `app.salary_sheet_attendance()`: 248,700 rows, 155.8 ms (2,595 temp blocks for the function's result set).
- `app.salary_sheet_money()`: 42,000 rows, 66.7 ms.
- `app.salary_sheet_claims()` (a version's claims, for its file): 40,000 rows, 400.4 ms.
- `listSalarySheets` (the current version of each of 12 months): a sort over `salary_sheets` filtered by company and months, 0.057 ms.
- `readSalarySheet`, a page of 50 by name half way down: a bitmap index scan on `salary_sheet_lines_name_idx` (`sheet_id`), then a top-N sort of the 553 rows after the keyset, 1.8 ms (70 buffers).
- `hr.salary_sheet.issue` end to end (the definers, HR2's classifier for every person's 31 days, and the SQL checks and inserts): 2,107 ms for 2,000 people and 40,000 claims, under the brief's 10 seconds.
- `checkSalarySheetMonth` (the whole month worked out, a page of 50): 817 ms.

No index was added beyond the early check's.

**Checks run** (this lane, on this tree, every one through `heavy.sh`):
- `pnpm db:migrate` and `pnpm db:seed` on the recreated slot database: applied.
- Journeys: `pnpm --filter web e2e:seed && pnpm --filter web exec playwright test e2e/salary-sheet.spec.ts --ignore-snapshots`, 31 passed (19 sign-in setups, then the 4 journeys in each of desktop-light, desktop-dark and phone, with axe). No Linux baselines were made; they are the lead's prep.
- `pnpm test:security`, run three times on the same database:
  - **db:** 93 of 93 files, 2,911 of 2,911 cases, on the second and third runs. The first run's one failure was `alert-counts.test.ts`, which inserts an `agent:copilot` config for company 3 that the journeys' seed (run just before) had already made. I deleted the seed's three copilot cap rows (`0199e2e0-…a000` to `a002`; the seed makes them again) and ran the suite again.
  - **domain:** 151 of 151 files, 2,283 of 2,283 cases, on the third run. The second run had 3 failures:
    - J9's known `visits.test.ts` race ("takes one of two picks of different places made at once"). It passed on the third run.
    - Two `attendance-review.test.ts` cases (HR2's), which expect a late day on 2026-10-06 in company 2, where this slice's journey seed had made a company holiday. I deleted the three journey holidays and ran the suite again. See "Uncertain" below.
  - **web:** 53 of 54 files, 603 passed, 1 failed and 2 skipped. The failure is `sync.test.ts` "pages a round and carries on from each page, then sends only what changed" ("the pull never finished"); it fails again when run alone. The database has aged: it holds 381 active stocked items, nearly all made by today's three suite runs, and the test pulls 3 a page for at most 99 pages. HR4 touches neither sync nor items. The early check's run on a younger database passed this file (604 passed). It wants a run on a fresh database at integration.
- `pnpm typecheck`: Tasks 12 successful, 12 total.
- `pnpm test` (unit, every workspace): domain 146 files, 3,725 passed; web 201 files, 1,491 passed, 1 skipped; db 202; contracts 355; ui 107; tokens 146; voice 51; voice-agent 36; tally-connector 68 passed, 1 skipped; copy-lint 17. Tasks 12 of 12.
- `pnpm copy-lint`: catalogues and templates are clean. `pnpm format:check`: all matched files use Prettier code style.
- `pnpm lint` (whole repository, the final lint): passed with no output.
- `pnpm exec turbo run build --force`: Tasks 2 of 2, 0 cached. The routes `/hr/salary-sheets`, `/hr/salary-sheets/[month]` and `/hr/salary-sheets/[month]/file` are built. The earlier lane's build with no `.env` passed on the same application code (only tests and documents changed since).
- `pnpm --filter web js-budget`: every page is within its budget (114 pages). `/hr/salary-sheets/[month]` is 222.3 of 234 kB and `/hr/salary-sheets` 221.8 of 233 kB.
- `check-doc-links.py`: nothing of this slice. The 4 it names are pre-existing: two path-with-line links in `docs/runs/phase6/vc1-voice-command.md`, and the run files listed as orphans.

**Unfinished or uncertain:**
- The web suite's `sync.test.ts` paging case was not seen passing on this database (above). A run of `pnpm test:security` on a fresh database at integration settles it.
- The journey seed's company holiday (one working day of the journey's month, in companies 2, 3 and 4, 2 to 4 months back) is a company-wide row. On a database where the journeys ran before the security suite, it collides with suites that fix a date in that month. Today that is HR2's `attendance-review.test.ts` on 2026-10-06; the date moves with the clock. CI and `integrate.sh` run the suite before the journeys, on their own databases, so neither meets it. The alternative, if the lead prefers: put the holiday in a month no suite fixes, at the cost of the journey's month showing more months back in the list.

**Decisions after the early check that the brief did not settle:**
- The journeys' companies and months are per project: Shakti Motor Pumps 2 months back (Accounts downloads), Agro Solar Hub 3 months back and RCREF 4 months back (the Executive downloads, as the journeys have no Accounts user there). Each seed removes and rewrites its month, including the sheets the journeys made, with the append-only triggers set aside for that one transaction.
- The download route's file name is ASCII in `filename` and in full in `filename*`.
- The spike times `checkSalarySheetMonth` and `app.salary_sheet_claims()` as well as the brief's list, since the month page and Make the file again run them.

### 04-12-2026, lead's session (cloud VM, build lanes), fixes
This round fixes the six findings of the review of 04-12 (seat 1, 15deca8b1), as the lead marked them. `main` was not taken in. The slot database (54332) was recreated empty, then migrated and seeded before any suite.

**Fixes:**
- **M1, one set of runs per version.**
  - The new custom migration `packages/db/migrations/0362_hr4_salary_sheet_issue_window.sql` redefines `app.salary_sheet_issue()` from 0359's text with two changes (M1 here, L4 below), and re-states its grants.
  - Right after its per-company advisory lock, it runs `lock table public.expense_reimbursements in share mode`. A run FN5's `app.expense_reimburse_month()` is making is waited for, and a new run waits until the version commits. Under READ COMMITTED, the people check, the money check and the `salary_sheet_runs` insert then all read the same runs.
  - No deadlock: the issue only reads claims, and FN5 touches none of HR4's tables.
  - A run made meanwhile now waits for the version, and the version for a run in flight. Both are bounded by the app roles' `lock_timeout` of 10 s, against 2.1 s for a version at 2,000 people.
  - Test, in `packages/db/tests/security/salary-sheets.test.ts`: a run and its claim are held open in a migrator transaction while HR makes the month from lines read before the run. The test confirms the issue waits on the lock (`pg_stat_activity`). After the commit, those lines are refused (`salary_sheet_money_differs`), and no `salary_sheet_runs` row names the run. Made again from the month as it stands, the version takes the run with the claim on the person's line.
- **L1, no time beyond the shift on a day of leave.**
  - `extraMinutesOfDay()` (`packages/domain/src/hr/salary-sheet.ts`) gives every minute worked only on a `weekly_off` or `holiday` day with HR2's `worked_on_day_off` mark. It gives none on `on_leave`.
  - The rule, as brief point 4 names it: on a working day, the minutes beyond the shift's own length; on a weekly day off or a holiday, every minute worked; on a day of approved leave, none. HR-1 gives no rule for leave.
  - The day still counts among "Days off worked", which brief point 4 takes from HR2's mark as it stands.
  - The contract's comment on `extraMinutes` says the same. Test: a leave day worked for two hours gives 0 minutes and 1 day off worked.
- **L2, two more pictures** in `apps/web/e2e/salary-sheet.spec.ts`, journey 1, taken on every project (desktop-light, desktop-dark, phone):
  - `salary-sheet-months`: the journey month's row of the months list, with its Make the sheet button, and the month's name masked.
  - `salary-sheet-check-person`: the person's row of the check, a table row on the desktops and a card on the phone. The joining day and the three counts that follow the month's length (working days, absent, weekly days off) are masked.
  - Each picture is of one row rather than the whole grid, since the number of months listed moves with the seed's joining dates and the clock. Linux baselines were not made; they are the lead's prep.
- **L3, the download's month.**
  - `DownloadSalarySheetInput` now carries `month` (`SalarySheetMonthSchema`). The route passes the address's `[month]` segment.
  - `hr.salary_sheet.download` answers not found (`salary_sheet_missing`) for a version of another month before it audits, so a wrong address leaves nothing on the trail.
  - Test: another month's address is refused, and the trail still holds exactly the three downloads. The agent refusal sweep's input carries a month. The optional bucket check and the audit's order against the store read are unchanged.
- **L4, a month closes once its last day's windows have ended.**
  - `salarySheetMonthClosed(monthEnd, now)` in `packages/domain/src/hr/salary-sheet.ts` is exported from the domain. The month closes as the 2nd of the next month begins in India.
  - It derives from HR2's own `attendanceDayWindow()`: a window is 24 hours centred on the shift's middle, and a shift's middle falls before 36:00 of its day, so every window of a day ends before 00:00 IST of the day after next. No named default is needed.
  - Users: the command, `checkSalarySheetMonth`'s `monthOver`, `listSalarySheets` (on the 1st the list begins with the month before the one just ended), the month page (`monthOver`, from the domain; the web helper `salarySheetMonthOver` is removed) and `app.salary_sheet_issue()` (`p_month_end + 1 >= today in India` refuses, migration 0362).
  - The two sentences say when a sheet can be made: `errors.salary_sheet_month_open` and `hr.salarySheets.monthRunning`.
  - Tests: unit cases at the turn of the 1st and the 2nd, a leap February, and HR2's window of the last day for the day, night, 23:59 to 23:58, 23:00 to 07:00 and all-day shifts and no shift, each ending no later than the close. Domain cases: the command refused and the check not over on the 1st at 23:00 IST, the check over at 00:00 on the 2nd, and the list's newest month on the 1st and the 2nd.
  - The SQL refusal on the 1st itself is not tested on real Postgres, since `now()` cannot be set; the SQL holds the same rule in one line.
- **L5, Make the sheet in the months list** (`apps/web/src/components/hr/salary-sheets-screen.tsx`), as brief point 12 says.
  - A month without a sheet has Make the sheet in its row, named "Make the sheet for <month>" for screen readers. It opens the same confirmation as the month page (`MakeSheetDialog`, loaded on first use), as version 1.
  - Once made, it shows the same notice and opens the month's page with its versions.
  - New `en.json` keys: `hr.salarySheets.makeLabel` and `hr.salarySheets.columns.make` (the column's hidden heading; `make` is already a button key in `copy-lint.config.json`). Journey 1 checks that the button is in the row.
- **Documents:** DATABASE §4.1's `app.salary_sheet_issue()` row (the close, the lock, migration 0362). Phase5 §9.1's Built note (the close, the rule for time beyond the shift, Make the sheet in the list). `pnpm db:docs` regenerated (0362). The `js-budget.json` reason of `/hr/salary-sheets` now gives the new measure (222.2 kB on 04-12-2026; the limit of 233 kB is unchanged and still the measure plus 5 %).

**Tests** (case counts as written now; changes against the done report):

| File | Cases | Change |
|---|---|---|
| db `salary-sheets.test.ts` | 18 | +1, M1 |
| domain `tests/commands/salary-sheets.test.ts` | 24 | +2, L4 (the wrong month of L3 sits inside the download case) |
| `src/hr/salary-sheet.test.ts` | 21 | +3, L1 and L4 |
| web `screens/salary-sheets.test.ts` | 8 | −1, the removed helper's case |

**Checks run** (this round, on this tree, every one through `heavy.sh`):
- `pnpm db:migrate` (0362 applied) and `pnpm db:seed` on the recreated slot database.
- The touched suites:
  - domain `src/hr/salary-sheet*`: 26 of 26;
  - web `screens/salary-sheets.test.ts`: 8 of 8;
  - db `salary-sheets.test.ts`: 18 of 18;
  - domain `salary-sheets.test.ts` with `agent-refusals.test.ts`: 97 of 97.
- `pnpm test:security`, first run, no rerun: db 93 of 93 files, 2,912 cases; domain 151 of 151 files, 2,285 cases; web 54 of 54 files, 604 passed, 2 skipped (the `sync.test.ts` case of the done report passes on this fresh database). Tasks 4 of 4.
- `pnpm typecheck`: Tasks 12 of 12.
- `pnpm test` (unit, every workspace), Tasks 12 of 12, after `pnpm db:docs`; its first run had failed `data-docs.test.ts` on the new migration until the documents were regenerated. Domain 3,728 passed; web 1,490 passed, 1 skipped; db 202; contracts 355; the other workspaces as before.
- `pnpm copy-lint`: clean. `pnpm format:check`: all matched files use Prettier code style.
- `pnpm build`: Tasks 2 of 2. `pnpm --filter web js-budget`: every page is within its budget (114 pages). `/hr/salary-sheets` is 222.2 of 233 kB and `/hr/salary-sheets/[month]` 222.3 of 234 kB.
- Journeys, on the host after the security suite: `pnpm --filter web e2e:seed && pnpm --filter web exec playwright test e2e/salary-sheet.spec.ts --ignore-snapshots`, 31 passed (19 sign-in setups and the 4 journeys on each of the 3 projects, with axe). The new pictures were taken but not compared.
- `pnpm lint` (whole repository): passed.

**Decisions this round:**
- M1 by the lock rather than one array of run ids: the people and money functions already read the runs through `app.salary_sheet_month_runs()`, and the lock keeps every read of them the same set without reshaping those functions.
- L3 checks the month in the command rather than the route, so a mismatch is refused before the audit row.
- L4's close is derived from HR2's window, not a named default. It is the same for every company and shift, so a sheet made on the 2nd never meets a day still running.

### Integration prep after J8, 04-12-2026, the lead's cloud VM (worktree on Postgres 54332, app on 3032)
Opus 5.5 at high, a prep lane. It took `main` `42c7617c0` (J8 #371) into the branch at `507e8ced4` (the fix round, accepted by the lead) by a merge commit, following slice-integration §5 and §10.

**The merge** (`5e709930d`, `chore: merge main (J8 #371) into hr4-ca-export; its migrations move to 0360 to 0364`)
- Conflicts: `en.json` (`merge-json.py`: no key changed on both sides), `copy-lint.config.json` (`merge-copylint.py`), `docs/data/*` (taken from `main`, then regenerated by `pnpm db:docs`), and the journal and the 0358/0359 snapshots (restored to `main`'s by the renumbering). Every other file merged without a marker.
- `pnpm install --offline --frozen-lockfile`: the lockfile is up to date. Then `node tools/integration/renumber-migrations.mjs origin/main 507e8ced4`, with `main`'s last migration at 0359:

| Before | After |
|---|---|
| 0358_hr4_salary_sheets | 0360_hr4_salary_sheets |
| 0359_hr4_salary_sheets_rls | 0361_hr4_salary_sheets_rls |
| 0360_hr4_salary_sheet_claims | 0362_hr4_salary_sheet_claims |
| 0361_hr4_salary_sheet_months | 0363_hr4_salary_sheet_months |
| 0362_hr4_salary_sheet_issue_window (the fix round's) | 0364_hr4_salary_sheet_issue_window |

- Each moved SQL file is byte for byte the slice's own (`cmp`). The journal times run after `main`'s last (`1796218362184`). The 0358 and 0359 snapshots are `main`'s.
- The fix migration stays separate rather than folded into 0361; the lead's note allows either, and keeping it leaves every file as reviewed.
- `pnpm db:generate`: "No schema changes, nothing to migrate". `pnpm db:docs` wrote `docs/data/`.
- DATABASE's HR4 numbers are corrected: §4.1's seven definer rows now cite 0361, with 0364 for `app.salary_sheet_issue()`, 0362 for `app.salary_sheet_claims()` and 0363 for `app.salary_sheet_first_month()`. §5's three tables now cite 0360 and 0361. No code cites a number.
- `pnpm typecheck` right after the merge (through `heavy.sh`): 12 of 12 tasks successful.

**Redefinitions against `main`'s latest** (bodies extracted and compared with `diff`)
- `app.file_purpose_grant()`: `main`'s latest is J10's 0354. HR4's 0361 keeps every line and adds only `when 'salary_sheet' then 'hr.export'` under an HR4 comment. J8's migrations do not touch file purposes.
- `files_purpose_check`: `main`'s latest is J10's 0353. HR4's 0360 keeps every purpose and adds only `'salary_sheet'`.
- `app.platform_only_permissions()` (HR3's 0357): HR4 does not redefine it and adds no permission, so `main`'s definition stands.
- HR2's and HR3's objects: HR4 redefines none of them. Its definers only read their tables. J8's 0358/0359 change only serials, dispatch and subsidy objects (`app.dispatch_gate()`, `app.dispatch_depart()`, `app.subsidy_applications_guard()`, the `dcr_*` helpers and the serials trigger), none of which HR4 reads.
- FN5's reimbursement objects and the lock order: `app.expense_reimburse_month()` is defined only in FN5's 0333. It locks the company's approved claims `for update` in id order, reads `expense_reimbursements` with a plain select, inserts the run (row exclusive on `expense_reimbursements`) and then updates the claims. It takes no advisory lock, no row lock on an existing run, and nothing on HR4's tables. FN5's claims guard reads `expense_reimbursements` with plain selects only.
- HR4's `app.salary_sheet_issue()` (0364) takes its per-company advisory lock, then `expense_reimbursements` in share mode. It reads the claims without a row lock and then writes its own tables. The foreign keys of `salary_sheet_runs` take key-share locks on runs that are already committed, which FN5 never row-locks. Its one other row lock is `app.salary_sheet_attach_file()`'s `for update` on its own `salary_sheets` row.
- So the waits go one way only: the issue waits for a run being made to commit, or a run waits for the issue. Neither holds a lock the other then waits for, so the order does not invert.
- HR4's two new restrictive policies on `files` (`files_salary_sheet_only`, `files_salary_sheet_no_insert`) have names that `main` does not use.
- Shared lists, checked for a key used twice: `en.json` and `copy-lint.config.json` (duplicate keys and list entries, parsed), the journey seed's user `key`s, `packages/db/src/testing/index.ts`, the command registry, the contracts index and the event catalogue. Each holds the same repeats as `main` and no new one.

**`integrate.sh`** (through `heavy.sh`, in the foreground, at `5e709930d`; each run on a fresh Postgres on 54340, `urls_not_on_54340=0`)

| Part | Verdict line | Steps |
|---|---|---|
| install lint format copylint generated typecheck | `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)` | every step rc=0 |
| unit | `=== INTEGRATION PARTIAL (unit)` | rc=0, 12 of 12 tasks |
| security dbverify | `=== INTEGRATION PARTIAL (security dbverify)` | rc=0; `db: every migration is applied as it is on disk` |
| audit build jsbudget gitleaks | `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)` | rc=0; audit "5 ignored: 5 moderate" (all reviewed); "Every page is within its budget (114 pages)"; gitleaks "29 commits scanned … no leaks found" |

- Unit counts: tokens 146, copy-lint 17, voice 51, ui 107, voice-agent 36, contracts 355, db 202, tally-connector 68 (1 skipped), domain 3738 (147 files) and web 1490 (1 skipped, 201 files).
- Security counts: db 2927 (94 files), domain 2307 (152 files) and web 604 (2 skipped, 54 files). No known flake fired, so nothing was rerun.
- The JavaScript budget: `/hr/salary-sheets` measured 222.2 kB (budget 233) and `/hr/salary-sheets/[month]` 222.3 kB (budget 234). Both are the measures already written in `js-budget.json`, so the file is unchanged.
- The `/leads` document check (51 kB) passed in all six journey runs, so its budget is not raised.

**Journeys and Linux baselines** (every journey in the Linux image; before each run `fresh-db.sh shakti-pg-hr4-ca-export 54332`, then `heavy.sh pnpm --filter web e2e:snap -- --project=<project>`; the seed migrates and seeds; the build is part 4's)

| Project | Update (`--update-snapshots=changed`) | Verify (no update) |
|---|---|---|
| desktop-light | 347 passed, 1 skipped; 9 pictures changed, 4 new | 347 passed, 1 skipped; nothing written, no failure, nothing flaky |
| desktop-dark | 330 passed, 18 skipped; 9 changed, 4 new | 330 passed, 18 skipped; nothing written, no failure, nothing flaky |
| phone | 330 passed, 18 skipped; 2 changed, 4 new | 330 passed, 18 skipped; nothing written, no failure, nothing flaky |

- I opened every changed and new picture and compared each changed one with `main`'s.
- The new menu entry (Salary sheets, for the roles that hold `hr.export`), in desktop-light and desktop-dark: `admin/design`, `agents/admin-agents`, `finance/finance-order-payments-accounts`, `hr/hr-leave-types`, `hr/hr-shifts`, `integrations/integration-health` and `pipelines/settings-pipelines`. In each the only difference is one 223 × 34 px row at the foot of the menu's mask, as it grows by one entry (7,582 pixels, 0.05 % to 0.74 %).
- The new home card "Salary sheet for the CA" under "Where to go", in all three projects: `targets/home-accounts` (+20 px on desktop, +110 px on phone) and `targets/home-executive` (+108 px on desktop, +110 px on phone). On desktop, the menu's mask grows by one row as well.
- The slice's own pictures (`salary-sheet.spec.ts`, new in each project): `salary-sheet-months`, `salary-sheet-versions`, `salary-sheet-make-dialog` and `salary-sheet-check-person`.
- Commits: `815cc21c1` (desktop-light), `617593c51` (desktop-dark) and `5f6c26a35` (phone, "test(e2e): hr4-ca-export's Linux baselines").

**For the lead (not a merge break, not fixed here)**
- On desktop, the `salary-sheet-check-person` picture of the check's people grid (in both themes) shows the row's figures crowded. "₹1,500.00" under Incentives runs into the next column's "1" (Claims paid). "₹750.00" (Amount reimbursed) is cut at the row's right edge. The person's name wraps one word per line, and the first word is cut ("Bhanwa / Lal / Saini").
- The journey passes; it checks each figure's text, not its layout. The merge changed no file of the grid, the HR screens or the UI kit (its screen files are J8's dispatch, serial and receive screens), so this is the slice's own layout.
- The pictures are committed as the screen draws today. Whether to widen the grid's money columns or let the table scroll before the pull request is the lead's call. The phone's card view of the same row is clean.
- The desktop-dark `salary-sheet-versions` picture shows People 4 and desktop-light's 1. Each project's journey makes its own month, and both values held from update to verify.

**Final tree** of the commit before this report (`5f6c26a35`): `60e6ce64161f04e17e9c346543f54e7144431bd3`. The report commit after it changes only this file.

### Integration prep (clash check on the chain tip), 04-12-2026, the lead's cloud VM (worktree on Postgres 54331, app on 3031)
Opus 5.5 at high, a prep lane, on the scratch branch `early/hr4-ca-export` (made from `feat/hr4-ca-export` at `0e971b291`, which is untouched). A clash check on the chain's furthest prepped head, not the final prep: the journeys and the Linux baselines were skipped as the lane's note says (no `fresh-db.sh`, no `e2e:snap`); the final re-take after F5 and DP1b makes them.

**The two merges** (slice-integration §5 and §10, each with the merge helpers)
- `f545793f0`, `chore: merge main (AG1, FN6, F3, DP1, #378) into hr4-ca-export; its migrations move to 0373 to 0377`: `main` `de62def1f` taken in.
  - `merge-json.py` (no key changed on both sides) and `merge-copylint.py`. By hand: `contract-values.ts` (HR4's reason limits and F3's survey fields, both kept), `files.ts` (`privacy_export` and `salary_sheet`), `files.test.ts` (F3's and DP1's purposes and HR4's `salary_sheet` and `NOT_THE_WORKER`), `unmasked-fields.test.ts` (both SHA-256 fields), PRD §13 (HR4's own HR-04 row and `main`'s RPT-01) and DATABASE (both sides' definer rows; the `files` row takes `main`'s with `discom_pack_pdf` and `salary_sheet` kept).
  - `docs/data/*`, the journal and snapshots and 15 conflicting baselines taken from `main`; `pnpm install --offline --frozen-lockfile`; `renumber-migrations.mjs origin/main 0e971b291`; `pnpm db:generate`: "No schema changes"; `pnpm db:docs`.
- `ecf5d7e8c`, `chore: merge the chain tip prep/rp1b-margins (HP1, J11, AG2, RP1b) into hr4-ca-export; its migrations move to 0384 to 0388`: `origin/prep/rp1b-margins` `0530bd165` taken in.
  - `merge-json.py` (no key changed on both sides). `merge-copylint.py` matches only a `>>>>>>> origin/main` hunk, so its own code was run with the tip's marker: 454 button keys, none twice. By hand: `files.ts` (the tip's list with `salary_sheet` last), `purposes.ts` (J11's `handover_kit_pdf` and HR4's `salary_sheet`), PRD §13 (HR4's rows and the tip's RPT-01 and RPT-02) and DATABASE's `files` row (the tip's with `discom_pack_pdf` and `salary_sheet`).
  - `js-budget.json` merged without a marker: the tip's file plus HR4's two pages (`/hr/salary-sheets` 233, `/hr/salary-sheets/[month]` 234); no raise of the slice's was dropped.
  - `docs/data/*`, the journal and snapshots and 4 conflicting baselines taken from the tip; `pnpm install`; `renumber-migrations.mjs origin/prep/rp1b-margins f545793f0`; `pnpm db:generate`: "No schema changes"; `pnpm db:docs`.
- Baselines taken from the other side, which the final re-take remakes with HR4's menu entry and home card: from `main` desktop-dark `admin/design`, `agents/admin-agents`, `integrations/integration-health`, `pipelines/settings-pipelines`, `targets/home-accounts`, `targets/home-executive`; desktop-light the same six and `finance/finance-order-payments-accounts`; phone `targets/home-accounts`, `targets/home-executive`; from the tip `hr/hr-leave-types` and `hr/hr-shifts` in both desktop themes. HR4's own `salary-sheet.spec.ts` pictures are unchanged.

**The migrations' new numbers** (after the tip's last, `0383_ag2_orchestrator_rls`; journal times after its `1796316429166`)

| As built | After `main` | After the tip |
|---|---|---|
| 0360_hr4_salary_sheets | 0373 | 0384_hr4_salary_sheets |
| 0361_hr4_salary_sheets_rls | 0374 | 0385_hr4_salary_sheets_rls |
| 0362_hr4_salary_sheet_claims | 0375 | 0386_hr4_salary_sheet_claims |
| 0363_hr4_salary_sheet_months | 0376 | 0387_hr4_salary_sheet_months |
| 0364_hr4_salary_sheet_issue_window | 0377 | 0388_hr4_salary_sheet_issue_window |

- 0386 to 0388 are byte for byte the slice's own (`cmp`). 0384 and 0385 differ only by the two redefinitions below, made after the last renumbering (§10). DATABASE §4.1's seven definer rows and §5's three tables now cite 0384 to 0388; no code cites a number.

**Redefinitions against the tip's latest bodies** (extracted and compared with `diff`)
- `files_purpose_check`: the tip's latest is J11's 0377 (HP1's 0375 with `handover_kit_pdf`). HR4's check (as built on J10's) dropped `privacy_export`, `role_guide` and `handover_kit_pdf`. **Fixed** in 0384: J11's list whole, with `salary_sheet` last; it equals 0377's but for that one purpose.
- `app.file_purpose_grant()`: the tip's latest is J11's 0378 (HP1's 0376 plus J11). HR4's body (J10's) lacked F3's `survey_photo` and `signature` (write and read), the later `arrival_photo` write (`inventory.dispatch.arrive:own`), HP1's `role_guide` (write and read) and J11's `handover_kit_pdf` write. **Fixed** in 0385: J11's body whole plus HR4's one read line (`when 'salary_sheet' then 'hr.export'`); the `diff` against 0378 is that line and its comment. The comment above it now names J11's definition.
- The notice type checks (AG2's 0382, 27 kinds), `app.platform_only_permissions()` (DP1's 0367) and `agent_note_reversal` (AU1's 0321 and AG1's case): HR4's migrations touch none of them (`grep`) and add no permission or notice kind, so the tip's definitions stand.
- Foreign keys: HR4's keys point at `entities`, `principals`, `employees`, `expense_reimbursements`, `files` and its own tables. No migration of `main` or the tip deletes rows of those tables (DP1's erasure included), so no key of HR4's blocks one.
- The policies on `files`: HR4's two restrictive ones (`files_salary_sheet_only`, `files_salary_sheet_no_insert`) have names no other migration uses. The other restrictive ones (D2's dispatch, F3's signature, J3's documents, H1's opening cost) each name their own purposes.
- Shared lists, checked for a key used twice: `en.json`, `copy-lint.config.json` and `js-budget.json` (parsed for duplicate keys), the e2e users' `key`s, the command registry, the contracts, domain, schema and testing indexes, the permissions and the event catalogue. Each holds the same repeats as the tip and no new one.
- `pnpm typecheck` right after the second merge (through `heavy.sh`): 12 of 12 tasks.

**What the merge broke, fixed**
- `b75625cbe`, `docs(help): the Salary sheet for the CA screen's help, which HP1's registry asks of every menu screen`: HP1's registry test failed on HR4's menu item (`hr-salary-sheets` has no help file). `apps/web/help/hr-salary-sheets.md` is written only from HR4's own screen copy in `en.json` (the intro, the month rule, versions, the payee refusal, the waiting check-ins, the activity log), with one link, to People. The help tests (12), `copy-lint` and Prettier pass on it. It is new user-facing copy no review has read.
- `32db3586a`, `fix(test): RP1b's margins fixture takes the next free incentive rule version, beside HR4's rule in company 4`: both RP1b files (`margins.test.ts`, `reports-margins-export.test.ts`) failed in `beforeAll` on `incentive_rules_version_unique`. HR4's db security suite (`salary-sheets.test.ts`, company 4, run before the domain suite) leaves a `tele_caller_lc` `calls` rule, and RP1b's fixture inserted version 1 of the same rule in company 4. The fixture now takes `coalesce(max(version), 0) + 1`, as HR3's and HR4's suites do; its clean-up removes the rule by its drawn year, unchanged. This edits RP1b's file; the lead may prefer to move HR4's db test to another company instead.

**`integrate.sh`** (each part through `heavy.sh`, in the background, on a fresh Postgres on 54340, `urls_not_on_54340=0`)

| Part | At | Verdict line | Steps |
|---|---|---|---|
| install lint format copylint generated typecheck | `ecf5d7e8c` | `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)` | every step rc=0 |
| unit | `b75625cbe` | `=== INTEGRATION PARTIAL (unit)` | rc=0 (the first run, at `ecf5d7e8c`, failed on the help registry: 2 tests) |
| security dbverify | `32db3586a` | `=== INTEGRATION PARTIAL (security dbverify)` | rc=0; "db: every migration is applied as it is on disk" (the first run, at `b75625cbe`, failed on the two margins files; the whole suite was run again) |
| audit build jsbudget gitleaks | `32db3586a` | `=== INTEGRATION FAILED` | audit rc=0 ("5 ignored: 5 moderate", all reviewed); build rc=0 (2 of 2 tasks); **jsbudget rc=1**; gitleaks rc=0 ("187 commits scanned", "no leaks found") |

- Part 1 ran before the two fix commits; each was checked on its own (the help file: help tests, `copy-lint`, Prettier; the fixture: the domain typecheck, `eslint packages/domain/tests/fixtures --max-warnings 0`, Prettier), not by a whole-repository lint.
- Unit counts: copy-lint 20, tokens 146, ui 107, voice 51, voice-agent 36, contracts 355, db 207, tally-connector 68 (1 skipped), domain 3991 and web 1548 (1 skipped, 212 files).
- Security counts: db 3109 (99 files), domain 2458 (162 files) and web 634 (2 skipped, 59 files).

**The JavaScript budget: five pages over, stopped here for the lead** (`js-budget.json` not edited). 118 pages ok, 5 over, each by 0.1 kB or less:

| Page | Gzip kB | Budget kB |
|---|---|---|
| `/admin/integrations` | 252.1 | 252 |
| `/admin/users` | 246.1 | 246 |
| `/projects/cmc` | 219.0 | 219 |
| `/projects/subsidy` | 195.0 | 195 |
| `/reports` | 195.0 | 195 |

- HR4 touches none of these pages; its only page files are its two salary-sheet pages. `/admin/integrations` is still over (252.1 against the tip's 252), the same measure TC4's clash check found on the tip, so HR4 adds nothing measurable to it. The other four sit at their budgets' edge; whether HR4's menu entry (shared by every staff page) or the tip alone puts them over is not measured here.
- HR4's own pages are within budget: `/hr/salary-sheets` 231.6 (233) and `/hr/salary-sheets/[month]` 231.7 (234), up from 222.2 and 222.3 with HP1's help panel (as RP1b's prep found on every staff page); their entries' "Measured" lines are now stale.

**For the lead**
- The five pages over their budgets (above): the lead's raise.
- The help file and the RP1b fixture change, each a new line no review has read.
- DATABASE's `files` row on the tip lists no `handover_kit_pdf` (J11's purpose is in the schema and the check); not a merge break, left as it is.
- The 19 baselines listed above wait for the final re-take.

**Final tree** of the commit before this report (`32db3586a`): `7d023cc4eca4b40da8fa9034efe5e73bc5e769b6`. The report commit after it changes only this file.

### Integration ahead-prep on R2's prep head, 05-12-2026, the lead's cloud VM (worktree on Postgres 54331, app on 3031): blocked at the JavaScript budget
Opus 5.5 at high, a prep lane, on the scratch branch `prep/hr4-ca-export` (made by the lead from the clash check's `9eb18c53f`, so its fixes stand: `files_purpose_check` and `app.file_purpose_grant()` with every later purpose, the help file and the margins fixture). `feat/hr4-ca-export` and `early/hr4-ca-export` are untouched. The run stopped at part 4's JavaScript budget, as the lane's note says; the journeys and the Linux baselines were not run.

**The three merges** (slice-integration §5 and §10, each with the merge helpers)
- `2a341c229`, `chore: merge main (HP1, J11, AG2, RP1b, F5, #383) into hr4-ca-export; its migrations move to 0386 to 0390`: `main` `4628e32d7` taken in (#385 had not merged).
  - `merge-json.py` on `en.json` (no key changed on both sides) and `merge-copylint.py`. `docs/data/*`, the journal and the 0384/0385 snapshots taken from `main`; no other conflict.
  - `pnpm install --offline --frozen-lockfile` (lockfile up to date), `renumber-migrations.mjs origin/main 9eb18c53f` (after F5's `0385_f5_uploads_push_rls`), `pnpm db:generate`: "No schema changes, nothing to migrate"; `pnpm db:docs`.
- `60c4de9a1`, `chore: merge fix/glob-advisory (#385) into hr4-ca-export`: `origin/fix/glob-advisory` `231ca4cb6` (its one change, `pnpm-workspace.yaml`) merged without a conflict.
- `fddb5c03f`, `chore: merge prep/r2-returns-surplus (DP1b, AG3, H4, R2) into hr4-ca-export; its migrations move to 0392 to 0396`: `origin/prep/r2-returns-surplus` `3d14f1e69` taken in.
  - `merge-json.py` (no key changed on both sides). `merge-copylint.py` matches only a `>>>>>>> origin/main` hunk, so the head's marker was renamed to it first: 466 button keys, none twice, the union of both sides' 459 and 463.
  - By hand: PRD §13 (HR4's `HR-02, HR-03` and `HR-04` rows, and the head's `RPT-01` to `RPT-03` rows with H4's tests, a superset of HR4's side); DATABASE's `files` row (the head's, with `salary_sheet` after `role_guide`); `packages/db/src/docs/data-docs.test.ts` (the planned tables now `org_locations` and `business_calendar`; `surplus_pool` and `salary_sheets` built; the ERD's planned-to-built relation is now `org_locations }o--o| entities : "entity_id"`, since `salary_sheets` is no longer planned).
  - `docs/data/*`, the journal and the 0386 to 0390 snapshots taken from the head; `pnpm install`; `renumber-migrations.mjs origin/prep/r2-returns-surplus 60c4de9a1`; `pnpm db:generate`: "No schema changes, nothing to migrate"; `pnpm db:docs` after DATABASE's citations were corrected.
  - `js-budget.json` merged without a marker: HR4's two entries (`/hr/salary-sheets` 233, `/hr/salary-sheets/[month]` 234) are there once, beside the head's; no other entry was edited.
  - The margins fixture (`packages/domain/tests/fixtures/margins-data.ts`): the head has not changed it, so the clash check's next-free-version insert stands, safe for both.
  - The help file `apps/web/help/hr-salary-sheets.md` is kept as the clash check wrote it. It is new copy no review has read, for the lead's reading.

**The migrations' new numbers** (journal times after R2's `0391` at `1796377817981`)

| Clash check | After `main` | After R2's head | Journal time |
|---|---|---|---|
| 0384_hr4_salary_sheets | 0386 | 0392_hr4_salary_sheets | 1796377818981 |
| 0385_hr4_salary_sheets_rls | 0387 | 0393_hr4_salary_sheets_rls | 1796377819981 |
| 0386_hr4_salary_sheet_claims | 0388 | 0394_hr4_salary_sheet_claims | 1796377820981 |
| 0387_hr4_salary_sheet_months | 0389 | 0395_hr4_salary_sheet_months | 1796377821981 |
| 0388_hr4_salary_sheet_issue_window | 0390 | 0396_hr4_salary_sheet_issue_window | 1796377822981 |

- Each moved file is byte for byte the clash check's (`cmp`). 397 SQL files, 397 journal entries and 397 snapshots. DATABASE §4.1's seven HR4 definer rows now cite 0393 to 0396 and §5's three tables 0392 and 0393; no code cites a number.

**Redefinitions against the head's latest bodies** (extracted and compared with `diff`)
- `files_purpose_check`: the latest other than HR4's is still J11's 0377 (F5, DP1b, AG3, H4 and R2 add no purpose). HR4's 0392 is J11's 30 purposes in order plus `salary_sheet` last.
- `app.file_purpose_grant()`: the latest other than HR4's is still J11's 0378. The `diff` of HR4's 0393 against it is the one line `when 'salary_sheet' then 'hr.export'` and its comment.
- The notice type checks (AG3's 0387), `app.role_may_hold()` (AG3's 0388), `app.platform_only_permissions()` (DP1's 0367) and DP1b's 0386 definers (`app.erase_privacy_subject()`, the four `app.erase_privacy_*` helpers, `app.privacy_export_records()`): HR4's migrations touch none of them (`grep`) and add no permission or notice kind, so the head's definitions stand.
- Foreign keys: HR4's point at `entities`, `principals`, `employees`, `expense_reimbursements`, `files` and its own tables. DP1b's erasure deletes none of those rows (it marks files deleted with an `update`), so no key of HR4's blocks it.
- Shared lists, checked for a key used twice: `en.json` and `js-budget.json` (parsed for duplicate keys), `copy-lint.config.json` (466 keys, none twice), the e2e seed's user `key`s, the command registry, the contracts, domain, schema and testing indexes, the permissions, the event catalogue and the menu. Each holds the same repeats as the head and no new one.
- `pnpm typecheck` right after the third merge (through `heavy.sh`): 12 of 12 tasks.

**What the merge broke, fixed** (`a5844231d`, `fix(privacy): HR4's three tables and its salary sheet file in DP1b's privacy register, with fixture rows`)
- DP1b's guard needs an entry for every table and file purpose. In `packages/contracts/src/privacy/coverage.ts`, in name order and in `FILE_PURPOSES` order:
  - `salary_sheet_lines`: a salary sheet holds staff pay. The staff side is kept with the staff record (`staffRecord`, reason `staff_records`), left out of the person's copy (`work_record`): the copy already lists the attendance, claims and incentives a line is drawn from. `name` is under `keeps` (the name as the month's sheet froze it).
  - `salary_sheet_runs` and `salary_sheets`: `holds`, with no side. A sheet holds a company, month, version, people count, reason and file; a run links a reimbursement run to a sheet. Neither has a person's column.
  - The `salary_sheet` file purpose: staff side kept with the staff record, never in a copy (every person's month in one workbook).
- `packages/db/src/testing/privacy-subjects.ts`: each fixture employee (subject and control) gets a salary sheet in its own reimbursement run's month, with its workbook file, its line (not employed in the month, so no day figures) and the run it took. The staff erasure then proves the line and the workbook are kept unchanged and named.
- **For the lead: this is less than DP1b's point 5 row for HR4**, which proposes a record of its own (`salary_sheets`, kept for `pay_records`) and a staff copy part (their own lines: month, version, days, incentive and reimbursed amounts). That needs a new HR4 migration restating DP1b's `app.erase_privacy_people()` (the staff kept counts) and `app.privacy_export_records()` (the copy), new `privacy.*` sentences in `en.json` and `PRIVACY_EXPORT_COLUMNS` entries. It is new behaviour and new copy, not a merge fix, so it is not built here. Today an employee's erasure answer counts the line under their staff record, and their copy leaves the line out.
- The contracts test `src/privacy` (13 tests), `eslint packages/contracts/src/privacy packages/db/src/testing` and Prettier pass; the db guard `privacy-coverage.test.ts` (8) and the domain coverage test (8) pass in part 3.

**`integrate.sh`** (each part through `heavy.sh`, in the background, at `a5844231d`, on a fresh Postgres on 54340, `urls_not_on_54340=0`)

| Part | Verdict line | Steps |
|---|---|---|
| install lint format copylint generated typecheck | `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)` | every step rc=0 |
| unit | `=== INTEGRATION PARTIAL (unit)` | rc=0, 12 of 12 tasks |
| security dbverify | `=== INTEGRATION PARTIAL (security dbverify)` | rc=0; "db: every migration is applied as it is on disk" |
| audit build jsbudget gitleaks | `=== INTEGRATION FAILED` | audit rc=0 ("6 ignored: 6 moderate", all reviewed); build rc=0; **jsbudget rc=1**; gitleaks rc=0 ("160 commits scanned", "no leaks found") |

- Unit counts: tokens 146, copy-lint 20, ui 107, voice 51, voice-agent 36, contracts 369, db 208, tally-connector 68 (1 skipped), domain 4201 (162 files) and web 1579 (1 skipped, 217 files).
- Security counts: db 3155 (102 files), domain 2547 (169 files) and web 650 (2 skipped, 61 files). No known flake fired, so nothing was rerun.

**The JavaScript budget: 16 pages over, stopped here for the lead** (`js-budget.json` not edited). 115 pages ok:

| Page | Gzip kB | Budget kB |
|---|---|---|
| `/catalogue` | 257.0 | 257 |
| `/leads` | 256.1 | 256 |
| `/admin/integrations` | 253.1 | 253 |
| `/inventory/serials/[id]` | 242.1 | 242 |
| `/admin/agents` | 242.0 | 242 |
| `/projects/[entityId]/[projectId]` | 238.0 | 238 |
| `/inventory/dispatch/[id]` | 224.7 | 224 |
| `/messages` | 210.0 | 210 |
| `/imports/new` | 209.1 | 209 |
| `/settings/pipelines` | 206.0 | 206 |
| `/inventory/warranty/[id]` | 204.0 | 204 |
| `/admin/roles/[roleKey]` | 203.1 | 203 |
| `/settings/whatsapp-templates` | 203.0 | 203 |
| `/inventory/reports` | 195.1 | 195 |
| `/projects/subsidy` | 195.1 | 195 |
| `/reports` | 195.1 | 195 |

- 15 of them are over by 0.1 kB or less: staff pages at their budgets' edge, where HR4's menu entry (in the shell every staff page shares) adds about 0.1 kB. HR4's own page files are only its two salary-sheet pages.
- `/inventory/dispatch/[id]` is over by 0.7 kB, more than a menu entry. It is one of R2's dispatch pages, whose budget the lead's note says R2's seat is looking into; HR4 changes no dispatch file.
- HR4's own pages are within budget: `/hr/salary-sheets` 231.7 (233) and `/hr/salary-sheets/[month]` 231.8 (234).

**R2's head moved during the run:** `origin/prep/r2-returns-surplus` is now `fbc082bef` (from `3d14f1e69`). The new commits change only pictures and H4's run file (`git diff --name-only`), no code or budget, so they are not taken in here; the next prep takes them with any budget raise.

**Final tree** of the commit before this report (`a5844231d`): `b3bbe6a273865152a17910eb02eec957a3f42495`. The report commit after it changes only this file.

**Continued after the lead's budget raise** (`0dad29648`, the 15 shell pages by 1 kB each and `/inventory/dispatch/[id]` to 225): blocked again, at the `/leads` document budget
- Part 4 again at `0dad29648`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. Audit rc=0 ("6 ignored: 6 moderate"), build rc=0, jsbudget rc=0 ("Every page is within its budget (131 pages)"; `/inventory/dispatch/[id]` 224.7 of 225, `/hr/salary-sheets` 231.7 of 233, `/hr/salary-sheets/[month]` 231.8 of 234), gitleaks rc=0 ("162 commits scanned", "no leaks found").
- `8ee0d10e9`, `chore: merge prep/r2-returns-surplus (fbc082bef: R2's and H4's pictures, H4's report) into hr4-ca-export`: R2's head `fbc082bef` taken in without a conflict. It changes 73 pictures and `docs/runs/phase3/h4-inventory-home.md` only, no code or budget, so parts 1 to 4 were not run again. Its desktop-dark pictures are seat 1's unverified wip ("before verify"); this prep's own runs remake what differs.
- desktop-light, on a fresh database (`fresh-db.sh shakti-pg-hr4-ca-export 54331`), with `--update-snapshots=changed` after deleting the nine desktop pictures HR4's menu entry and home card change (`admin/design`, `agents/admin-agents`, `finance/finance-order-payments-accounts`, `hr/hr-leave-types`, `hr/hr-shifts`, `integrations/integration-health`, `pipelines/settings-pipelines`, `targets/home-accounts`, `targets/home-executive`): 403 passed, 2 skipped, **1 failed**, the same on its retry:
  - `leads.spec.ts:66` "the leads list sends only the words its screen uses, within its weight (WEB-1)": "/leads sends 53.9 kB of HTML (gzip), over its document budget of 53 kB" (`js-budget.json`'s `documents./leads`).
  - The first-visit HTML carries the shell's words and every staff page's error sentences, so HR4's menu entry and its sentences add to it, on top of what the chain's earlier slices added since the last raise. `js-budget.json` is not edited; the raise is the lead's.
- Stopped here: no verify run, no desktop-dark or phone run. The update run rewrote ten desktop-light pictures (the nine above and `inventory/stock-hubs`). They are left uncommitted in the worktree, since no verify run has passed; the next run remakes them.

**Final tree** of the commit before this report (`8ee0d10e9`): `502ce3c0d6db5eff38544572252856443b76348e`. The report commit after it changes only this file.

**Continued after the lead's `/leads` raise** (`3c126cef0`, `documents./leads` to 54 kB): ahead-prepped
- Two more merges of R2's head, each by a merge commit:
  - `da141f8aa`, `chore: merge prep/r2-returns-surplus (3f58b248e: R2's pictures) into hr4-ca-export`: 12 phone pictures, which were seat 1's unverified wip ("before verify") at that point, and nothing else. This prep's own phone runs verified them on the merged tree.
  - `c37e78f2c`, `chore: merge prep/r2-returns-surplus (5bc6a6a4a: R2's budgets and report) into hr4-ca-export`: R2's report, after which every one of its pictures was verified on its side. `js-budget.json` conflicted on two entries, both at the same figure on each side: `/inventory/dispatch/[id]` (225) and `documents./leads` (54). I took R2's entry whole for each, as the lane's note says. R2 also took `/inventory/dispatch/[id]/pick` from 216 down to 215 (measured here 214.9). Every other entry is as the lead left it: the 15 shell raises and HR4's two pages.
- Since that merge changed a budget, parts 1 to 4 were run again, through `heavy.sh` in the background, at `c37e78f2c` on a fresh Postgres on 54340 (`urls_not_on_54340=0`):

| Part | Verdict line | Steps |
|---|---|---|
| install lint format copylint generated typecheck | `=== INTEGRATION PARTIAL (install lint format copylint generated typecheck)` | every step rc=0 |
| unit | `=== INTEGRATION PARTIAL (unit)` | rc=0, 12 of 12 tasks |
| security dbverify | `=== INTEGRATION PARTIAL (security dbverify)` | rc=0; "db: every migration is applied as it is on disk" |
| audit build jsbudget gitleaks | `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)` | audit rc=0 ("6 ignored: 6 moderate", all reviewed); build rc=0; jsbudget rc=0, "Every page is within its budget (131 pages)"; gitleaks rc=0 ("169 commits scanned", "no leaks found") |

  - Unit counts: tokens 146, copy-lint 20, ui 107, voice 51, voice-agent 36, contracts 369, db 208, tally-connector 68 (1 skipped), domain 4201 and web 1579 (1 skipped).
  - Security counts: db 3155 (102 files), domain 2547 (169 files) and web 650 (2 skipped, 61 files). No known flake fired.
  - Budget measures: `/hr/salary-sheets` 231.7 (233), `/hr/salary-sheets/[month]` 231.8 (234), `/inventory/dispatch/[id]` 224.7 (225), `/inventory/dispatch/[id]/pick` 214.9 (215).

**Journeys and Linux baselines** (every journey in the Linux image; before each run `fresh-db.sh shakti-pg-hr4-ca-export 54331`, then `heavy.sh pnpm --filter web e2e:snap -- --project=<project>`; the build is part 4's)

| Project | Update (`--update-snapshots=changed`) | Verify (no update) |
|---|---|---|
| desktop-light (at `da141f8aa`) | 404 passed, 2 skipped | 404 passed, 2 skipped; nothing written, no failure, nothing flaky |
| desktop-dark (at `c37e78f2c`) | 378 passed, 21 skipped, 1 failed (below) | 385 passed, 21 skipped; nothing written, no failure, nothing flaky |
| phone (at `c37e78f2c`) | 386 passed, 20 skipped | 386 passed, 20 skipped; nothing written, no failure, nothing flaky |

- The `/leads` document check (54 kB) passed in all six runs. On the earlier desktop-light run it measured 53.9 kB.
- desktop-light ran before the `c37e78f2c` merge. That merge changed only `js-budget.json` and R2's run file, so the desktop-light pictures stand on the final tree.
- The desktop-dark update run's one failure was R2's `returns.spec.ts:41` "records a customer return, receives it into quarantine and decides each serial":
  - The second serial's Write off dialog stayed open with "This serial number can't be returned here", and the retry timed out on the same journey's data.
  - The journey clicks `Decide <pump>` again right after the first serial's dialog closes, so it can reach the row already decided before the list refreshes.
  - HR4 changes no return, serial or dispatch file. The journey passed in the desktop-dark verify run on a fresh database and in both phone runs, so I treated it as a timing flake of R2's journey and fixed nothing. It is R2's to look at.
- Pictures HR4 changes. Before each update run I deleted them, so each is remade exactly; I opened each one and compared it with the old one:
  - The menu entry (Salary sheets), in desktop-light and desktop-dark: `admin/design`, `agents/admin-agents`, `finance/finance-order-payments-accounts`, `hr/hr-leave-types`, `hr/hr-shifts`, `integrations/integration-health`, `inventory/stock-hubs` (new to this list: H4's and R2's menu now shows it to that role) and `pipelines/settings-pipelines`. In each picture the only difference is the menu's mask growing by one 223 × 34 px row (7,582 pixels).
  - The home card "Salary sheet for the CA" under "Where to go", in all three projects:
    - desktop `targets/home-accounts`: 1834 to 1922 px tall;
    - desktop `targets/home-executive`: 4655 to 4763 px;
    - phone `targets/home-accounts`: 4526 to 4636 px;
    - phone `targets/home-executive`: 11002 to 11112 px.
    The cards after it move one place along.
  - HR4's own `salary-sheet.spec.ts` pictures and every other picture held, unchanged, in each verify run.
- Commits, each made after its verify run passed: `190d47cd4` (desktop-light), `98d8996ea` (desktop-dark) and `bba88d692` (phone), each "test(e2e): hr4-ca-export's Linux baselines".
- R2's head was fetched again before the desktop-dark and phone runs and after them, and is still `5bc6a6a4a`.

**For the lead**
- The privacy register question above (DP1b's point 5 row for HR4: a `salary_sheets` record kept for `pay_records`, and a staff copy part) stays open; it is not built here.
- The help file `apps/web/help/hr-salary-sheets.md` is new copy for your reading.
- R2's returns journey flake (above).

**Merge commits on this branch:** `2a341c229` (`main` `4628e32d7`), `60c4de9a1` (`fix/glob-advisory` `231ca4cb6`), `fddb5c03f` (`prep/r2-returns-surplus` `3d14f1e69`), `8ee0d10e9` (`fbc082bef`), `da141f8aa` (`3f58b248e`) and `c37e78f2c` (`5bc6a6a4a`). The migrations are `0392_hr4_salary_sheets` to `0396_hr4_salary_sheet_issue_window`, as above.

**Final tree** of the commit before this report (`bba88d692`): `5b99a36bb39679c7f8b3d50130cee57da59439e3`. The report commit after it changes only this file.

**On R2's final head** (lane 383): R2's tip is still `5bc6a6a4a` ("report: r2-returns-surplus ahead-prepped"), already taken in by `c37e78f2c`, so no further merge was made.
- `32a1ee577`, `chore(budget): HR4's measures beside R2's reasons for the delivered sheet and the leads list's document`. At the lead's word, two entries of `js-budget.json` now end with HR4's sentence after R2's reason, at the same figures; no other entry was touched:
  - `/inventory/dispatch/[id]` (225): "With HR4's menu entry, 224.7 kB on R2's head, under the same 225."
  - `documents./leads` (54): "With HR4's eight error sentences and the shell's Salary sheet for the CA entry, 53.9 kB on the desktop-light run on R2's head, under the same 54."
  - The JSON parses, and Prettier's check passes on the file.
- Part 4 again at `32a1ee577`: `=== INTEGRATION PARTIAL (audit build jsbudget gitleaks)`. Audit rc=0 ("6 ignored: 6 moderate"), build rc=0, jsbudget rc=0 ("Every page is within its budget (131 pages)"; `/inventory/dispatch/[id]` 224.7 of 225, the salary-sheet pages 231.7 of 233 and 231.8 of 234), gitleaks rc=0 ("171 commits scanned", "no leaks found").
- `leads.spec.ts` on each project, each on a fresh database (`fresh-db.sh shakti-pg-hr4-ca-export 54331`, then `heavy.sh pnpm --filter web e2e:snap -- --project=<project> e2e/leads.spec.ts`, no update): desktop-light, desktop-dark and phone each 29 passed, with the `/leads` document check among them, and no picture written. No picture or code changed, so the full journeys were not run again.

**Final tree** of the commit before this report (`32a1ee577`): `94ee95229976f84a3b241e9812ec40e063fbee43`. The report commit after it changes only this file.

## Review

### 04-12-2026, review lane (seat 1), done
Reviewed `feat/hr4-ca-export` at f259b7be0 against `origin/main` (merge base `0e0856ac`) with the slice-reviewer checklist, phase5 §9.1 and §2 question 9 (a), PRD HR-04 and AGENTS §5, §6 and §10 (Opus 5.5 at high). **No critical or high finding; the slice can merge once M1 (a one-line fix) is in.**

**Findings**

| # | Severity | Where | What is wrong | Failure scenario | Fix | Status |
|---|---|---|---|---|---|---|
| M1 | medium | `packages/db/migrations/0359_hr4_salary_sheets_rls.sql` 371 to 452 (`app.salary_sheet_issue()`) | The month's runs are read three times, in separate statements: the people check (388), the money check (402 to 423) and the `salary_sheet_runs` insert (449 to 452). Under READ COMMITTED each statement of a volatile function takes a new snapshot, and FN5's `app.expense_reimburse_month()` takes no lock the issue holds (the advisory lock serialises only HR4's makers). A run FN5 commits after the money check is taken by the version though none of its claims is on a line. The database's "each claim once, the money checked in SQL" then fails for that version. | On the 1st of the month Accounts pays October's claims while HR makes October's sheet; FN5's run commits while the lines are inserted (hundreds of ms at 2,000 people). Version 1 records the run as taken, its lines show none of its money, its file's "Reimbursed claims" worksheet (`app.salary_sheet_claims()`, which reads the taken runs) lists the claims, so the two worksheets disagree, and no later month's sheet takes the run. Only a check of October ("Changed since version 1") and a version 2 bring it back. | Right after the advisory lock (372), add `lock table public.expense_reimbursements in share mode;`: it waits for a run in flight to commit, then holds new runs back until the version commits, so every later statement sees one set of runs (no deadlock: the issue only reads claims). Alternatively, collect the run ids once into an array and use only those in the checks and the insert. A test with a run held open in a second session would pin it. | confirmed (read end to end: the function, FN5's function, the isolation level, which is the default READ COMMITTED with no override in `packages/db`) |
| L1 | low | `packages/domain/src/hr/salary-sheet.ts` 67 to 72 (`extraMinutesOfDay`) | Every minute worked on a day of approved leave counts as time beyond the shift, because HR2's `worked_on_day_off` mark covers leave days too. Brief point 4 gives every minute only for a weekly day off or a holiday. The contract's comment says "weekly, holiday or leave", so the extension is deliberate but not recorded under the report's decisions. | A person on paid leave who checks in for two hours shows 2:00 of time beyond the shift, which the CA may read as overtime. | Either record it as a decision for the lead (it uses HR2's mark as the brief's "days worked on a day off" does), or count every minute only on `weekly_off` and `holiday` and none on `on_leave`. | confirmed |
| L2 | low | `apps/web/e2e/salary-sheet.spec.ts` 161 and 171 | Snapshots cover only the make dialog and the versions region. The months list (`/hr/salary-sheets`) and the check's people grid (20 columns on a wide screen, cards at phone width), the widest new screen, have axe but no picture. Checklist points 6 and 7 ask for snapshots of the new screens. | A column that overflows or a card field that runs past its box at phone width ships unseen. | Add a `snap` of the months grid (months masked) and of the check section's first rows (dates and months masked). | confirmed |
| L3 | low | `apps/web/src/app/(bos)/hr/salary-sheets/[month]/file/route.ts` 37, 51 and 67 | The `[month]` segment is only format-checked, never compared with the version's month, so any month's address answers any version of the company. The download is audited inside the command before the bytes are read, so a missing object answers 404 after an audit row saying it was downloaded. | `/hr/salary-sheets/2020-01/file?company=2&sheet=<October's id>` saves October's file. No access widens: `hr.export` for the company is still checked. | Compare the month with the version's (`file.monthEnd` in the download DTO, or read it in the route). Optionally check the store's bucket as the purchase order route does. | confirmed |
| L4 | low | `packages/db/migrations/0359_hr4_salary_sheets_rls.sql` 363 and `packages/domain/src/commands/hr/salary-sheets.ts` 79 | A month counts as over at 00:00 IST on the 1st, but HR2's day window of the month's last day ends later (01:45 IST for a 09:30 to 18:00 shift, the next afternoon for a night shift). Until it closes, `classifyAttendanceDay()` treats the day as still running: nothing recorded is `not_due`, not absent, and a check-in without its check-out is judged so far. | A sheet made on the morning of the 1st counts a night-shift person's absent last day as nothing. The next check marks them changed. | Treat the month as over only once the latest window of its last day has closed (from the 2nd of the month in India is the simple form). Or keep it and add a warning on the check page while the last day is still open. | confirmed (classifier read) |
| L5 | low | `apps/web/src/components/hr/salary-sheets-screen.tsx` | Brief point 12 puts "Make the sheet" on a month without one in the months list. The list links to the month page, which offers it, and the report does not record the deviation. | None beyond one more click. | Record it as a decision, or add the button. | confirmed |

**Checked and sound**
- **Who makes and reads:** `hr.export` at all scope for a company of the request, in each command (`requireEntity`, `minScope: 'all'`, `peopleOnly`), each query (`salarySheetGuard()`), each definer (`app.salary_sheet_caller()`: a person, no agent, no platform, no voice session) and each policy on both pools. The reporting role is revoked from the tables and the definers. Every command is in the agent refusal sweep, every query in the reader-parity sweep, and the read definers are in the reader list of `grants.test.ts`.
- **The `salary_sheet` file:** `files_salary_sheet_only` (restrictive select) closes it to everyone without `hr.export`, the file checks included; `files_salary_sheet_no_insert` (restrictive insert) keeps every request role from inserting one. `files_process`'s update cannot reach one, since the restrictive select hides the row from the update's WHERE. The upload sweep runs under row security and touches only pending uploads. `app.file_purpose_grant()` and `files_purpose_check` keep every purpose of J10's 0354, which is still `main`'s latest: J8's 0358 and 0359, merged since the base, redefine neither. The S3 put is once per key (`IfNoneMatch`), so a version's file holds the first bytes, built from its frozen lines.
- **Frozen figures:** the lines keep the name, office, joined and left days, shift and `employed`. The three tables are append-only (triggers, no insert or update grant), `file_id` is set once (`app.salary_sheets_guard()`), and the claims worksheet takes the person's name from the version's line. A claim is fixed once its run paid it (FN5's guard), so "Make the file again" rebuilds the same content.
- **The database checks the people and the money:** exactly the month's people, each once (count, distinct and membership, case-safe), and each line's incentive, claim count and amount against `app.salary_sheet_month_incentives()` and `_claims()`. Releases and withdrawals land only in the current month, so a month that is over is immutable on the incentive side; only the runs can race (M1). Partners are excluded (`user_id is not null`), `cancel` carries no money (HR3's machine), and `employees_user_entity_unique` keeps an incentive on one line. Two makers of one company are serialised by the advisory lock and the version check (tested); runs taken across months by the unique key, mapped to `salary_sheet_inputs_changed`.
- **The days are HR2's:** HR4's per-day input matches HR2's `loadAttendanceDays()` (the same check-in window reach, approved and decided corrections, approved leave as `app.attendance_leave_days()` reads it, company and group holidays, readable shifts). The totals come from HR2's `attendanceTotals()`, and the domain test compares the line with `attendanceMonthTotals()` as the HR Admin reads it.
- **Nothing invented:** no pay, loss-of-pay or overtime rule. The only default is `WORKSHOP_DEFAULTS.hr.workingDaysPerMonth`, named in the header. Money is paise in TypeScript and `numeric(14,2)` in the database. Months are IST throughout (definer bounds, claim days, month-over checks).
- **Audit and privacy:** the audit rows carry ids, the month, the version, `sheetReason` and counts (test asserts the keys and the absence of an amount, a name and a phone). Every key is labelled in `screens/audit.ts`. No definer, line or DTO carries a phone, position, selfie, reason, claim line, partner or rate (db and domain tests).
- **Web layer:** reads go through named `executeQuery()` calls, writes through `executeCommand()`, and both pages use `screenAccess(navRequires('hr-salary-sheets'))`. Client components import only types from `@shakti/contracts`, and nothing reads a secret at import. The route answers `private, no-store` as an attachment and maps refusals to 404. Every word is in `en.json`, with the new button keys in `copy-lint.config.json`. The workbook writes text as plain strings (a `=` name stays text, tested).
- **Documents:** DATABASE §4.1 (seven definers), §4.4, §5 and §6.8, SECURITY §4 and §8, phase5 §9.1's Built note and the PRD trace's HR-04 row all match the code.
- **Suites, this lane, slot database 54331, through `heavy.sh`:** `pnpm test:security` passed on the first run: db 93 of 93 files (2,911 cases, `salary-sheets.test.ts` 17), domain 151 of 151 (2,283, `salary-sheets.test.ts` 22), web 54 of 54 (604 passed, 2 skipped). The `sync.test.ts` paging case the builder saw failing passed here. Unit tests: domain `src/hr/salary-sheet*` 23 of 23, web `screens/salary-sheets` 9 of 9.

**Not checked**
- The journeys: this session cannot sign in, so none of `e2e/salary-sheet.spec.ts`'s four journeys (twelve across the three projects) was run. Their spec was read: axe runs on every screen and dialog, the snapshots mask the month and times, and the Sales Lead journey checks the missing menu entry and the not-found screen.
- The Linux baselines (not made yet; the lead's prep), so no screenshot was looked at for layout.
- `pnpm build` and `js-budget` were not rerun (the builder's figures: 221.8 of 233 kB and 222.3 of 234 kB), and neither was the EXPLAIN spike. Its output was read from the report: each definer, the list, the page, and an issue of 2.1 s at 2,000 people, under the brief's 10 s.

**Notes for the lead**
- The four companies share one team, so a person employed by one company who earns an incentive in another refuses that company's sheet until HR adds them to its staff list (point 3, built as confirmed). Once added, they are employed there too, with absent days if a shift is set. Worth the owner's eye before the first real month.
- At the merge, HR4's 0358 to 0361 renumber after J8's 0358 and 0359. J8 redefines none of HR4's shared functions or checks.
- The PRD trace row HR4 split still shows `HR-02, HR-03 | 5 | — | —`, though HR2 and HR3 have merged (outside this brief).
