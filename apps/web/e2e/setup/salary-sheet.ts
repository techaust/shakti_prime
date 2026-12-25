// HR4's journey fixtures (`e2e/salary-sheet.spec.ts`), written by the seed on the host as the table
// owner. Per project, in a company and a month of its own (`support/salary-sheet.ts`), a person on
// the staff list from that month's first day, on a shift with Sunday off that no list shows (archived),
// with one late day, a day of paid leave, a day of unpaid leave and a holiday of the company, one
// correction of an absent day waiting for HR's decision, a released incentive and one claim paid in
// the month's reimbursement run. Every seed starts the month afresh: the sheets the journeys made
// of it, with their lines, runs and files, and everything the seed wrote before, are removed in one
// transaction (the append-only triggers set aside for it alone), then written again. Every name,
// figure and day is a test value for the journeys alone, never a client figure.
import { newId } from '@shakti/contracts';
import { asMigrator } from '@shakti/db/testing';
import {
  journeyDays,
  journeyMonth,
  SALARY_SHEET_FIGURES as F,
  SALARY_SHEET_JOURNEY,
} from '../support/salary-sheet';
import { PROJECTS, type ProjectName } from '../support/users';

const SHA = 'c'.repeat(64);

/** The fixed rows of each project: its person's sign-in, its shift, leave types, rule and run. */
function idsOf(project: ProjectName) {
  const n = PROJECTS.indexOf(project) + 1;
  const id = (k: number) => `01990000-0000-7000-8000-00000000e4${String(n)}${String(k)}`;
  return {
    user: id(1),
    shift: id(2),
    paidType: id(3),
    unpaidType: id(4),
    rule: id(5),
    run: id(6),
    ruleStop: id(7),
  };
}

const selfiePrefix = (project: ProjectName) => `journeys/salary-sheet/${project}/`;

/** Writes each project's month afresh. */
export async function ensureSalarySheetJourneys(ids: { executive: string }): Promise<void> {
  for (const project of PROJECTS) {
    const j = SALARY_SHEET_JOURNEY[project];
    const fixed = idsOf(project);
    const month = journeyMonth(j.monthsBack);
    const days = journeyDays(month);
    const company = j.entityId;
    const by = ids.executive;
    await asMigrator((m) =>
      m.begin(async (tx) => {
        await tx`set local session_replication_role = replica`;

        // The person's sign-in (no role, so no list of people shows it) and staff record.
        await tx`insert into principals (id, kind, display_name)
                 values (${fixed.user}, 'user', ${j.person}) on conflict (id) do nothing`;
        await tx`insert into users (id, name, email, status)
                 values (${fixed.user}, ${j.person}, ${`e2e-salary-sheet-${project}@shakti.test`},
                         'invited')
                 on conflict (id) do nothing`;
        await tx`insert into shifts (id, entity_id, name, start_time, end_time, lunch_min, grace_min,
                                     weekly_off_days, archived_at, created_by)
                 values (${fixed.shift}, ${company}, ${`Salary sheet journeys ${project}`}, '09:30',
                         '18:00', 30, 10, '{7}', now(), ${by})
                 on conflict (id) do nothing`;
        await tx`insert into leave_types (id, entity_id, name, days_per_year, carries_forward,
                                          is_paid, archived_at, created_by) values
          (${fixed.paidType}, ${company}, ${`Salary sheet journeys paid ${project}`}, 12, false,
           true, now(), ${by}),
          (${fixed.unpaidType}, ${company}, ${`Salary sheet journeys unpaid ${project}`}, 12,
           false, false, now(), ${by})
          on conflict (id) do nothing`;
        // The incentive's rule, in force in the journey's month alone (stopped from the next), so no
        // other month's close finds it; both move with the month.
        await tx`insert into incentive_rules (id, entity_id, role_key, metric, version,
                                              effective_from, mode, release_on, published_by)
          select ${fixed.rule}, ${company}, 'tele_caller_lc', 'calls',
                 coalesce(max(version), 0) + 1, ${days.first}, 'flat', 'month_confirmed', ${by}
            from incentive_rules where entity_id = ${company} and role_key = 'tele_caller_lc'
             and metric = 'calls'
          on conflict (id) do update set effective_from = excluded.effective_from`;
        await tx`insert into incentive_rules (id, entity_id, role_key, metric, version,
                                              effective_from, archived, published_by)
          select ${fixed.ruleStop}, ${company}, 'tele_caller_lc', 'calls', max(version) + 1,
                 ${days.next}, true, ${by}
            from incentive_rules where entity_id = ${company} and role_key = 'tele_caller_lc'
             and metric = 'calls'
          on conflict (id) do update set effective_from = excluded.effective_from`;
        const [found] = await tx<{ id: string }[]>`
          select id from employees where entity_id = ${company} and user_id = ${fixed.user}`;
        const employee = found?.id ?? newId();
        if (found === undefined) {
          await tx`insert into employees (id, entity_id, user_id, name, office, shift_id, joined_on,
                                          left_on, active, created_by)
                   values (${employee}, ${company}, ${fixed.user}, ${j.person}, 'Head office',
                           ${fixed.shift}, ${days.first}, null, true, ${by})`;
        } else {
          await tx`update employees set shift_id = ${fixed.shift}, joined_on = ${days.first},
                                         left_on = null, active = true
                   where id = ${employee}`;
        }

        // The month afresh: the sheets the journeys made of it, then what the seed wrote before.
        const sheets = await tx<{ id: string; file_id: string | null }[]>`
          select id, file_id from salary_sheets
           where entity_id = ${company} and month_end = ${days.last}`;
        if (sheets.length > 0) {
          const sheetIds = sheets.map((s) => s.id);
          await tx`delete from salary_sheet_runs where sheet_id in ${tx(sheetIds)}`;
          await tx`delete from salary_sheet_lines where sheet_id in ${tx(sheetIds)}`;
          await tx`delete from salary_sheets where id in ${tx(sheetIds)}`;
          const files = sheets.flatMap((s) => (s.file_id === null ? [] : [s.file_id]));
          if (files.length > 0) await tx`delete from files where id in ${tx(files)}`;
        }
        await tx`delete from salary_sheet_runs where reimbursement_id = ${fixed.run}`;
        await tx`delete from expense_claims where employee_id = ${employee}`;
        await tx`delete from expense_reimbursements where id = ${fixed.run}`;
        await tx`delete from incentive_accruals where entity_id = ${company} and user_id = ${fixed.user}`;
        await tx`delete from regularisations where employee_id = ${employee}`;
        await tx`delete from leave_balances where employee_id = ${employee}`;
        await tx`delete from leave_requests where employee_id = ${employee}`;
        await tx`delete from attendance_events where employee_id = ${employee}`;
        await tx`delete from files where key like ${`${selfiePrefix(project)}%`}`;
        await tx`delete from holidays where entity_id = ${company} and on_date = ${days.holiday}`;

        // The late day: in at 10:00 and out at 18:30, each check-in with a selfie of its own.
        for (const [type, time] of [
          ['office_in', F.lateIn],
          ['office_out', F.lateOut],
        ] as const) {
          const selfie = newId();
          await tx`insert into files (id, entity_id, purpose, bucket, key, name, content_type, size,
                                      sha256, status, created_by)
                   values (${selfie}, ${company}, 'attendance_selfie', 'journeys',
                           ${`${selfiePrefix(project)}${selfie}`}, 'selfie.jpg', 'image/jpeg', 1,
                           ${SHA}, 'ready', ${fixed.user})`;
          await tx`insert into attendance_events (id, entity_id, employee_id, type, occurred_at, lat,
                                                  lng, accuracy_m, distance_m, within_geofence,
                                                  needs_review, selfie_file_id, created_by)
                   values (${newId()}, ${company}, ${employee}, ${type},
                           ${`${days.late}T${time}:00+05:30`}, 28.0229, 73.3119, 12, 20, true,
                           false, ${selfie}, ${fixed.user})`;
        }
        await tx`insert into holidays (id, entity_id, on_date, name, created_by)
                 values (${newId()}, ${company}, ${days.holiday}, 'Salary sheet journeys holiday',
                         ${by})`;
        const [paid, unpaid] = [newId(), newId()];
        await tx`insert into leave_requests (id, entity_id, employee_id, leave_type_id, from_date,
                                             to_date, days, state, requested_by, decided_by,
                                             decided_at) values
          (${paid}, ${company}, ${employee}, ${fixed.paidType}, ${days.paidLeave},
           ${days.paidLeave}, 1, 'approved', ${fixed.user}, ${by}, ${`${days.first}T12:00:00+05:30`}),
          (${unpaid}, ${company}, ${employee}, ${fixed.unpaidType}, ${days.unpaidLeave},
           ${days.unpaidLeave}, 1, 'approved', ${fixed.user}, ${by}, ${`${days.first}T12:00:00+05:30`})`;
        // Each approval took its day off the balance, so a cancellation gives it back.
        await tx`insert into leave_balances (id, entity_id, employee_id, leave_type_id, kind, days,
                                             leave_request_id, created_by) values
          (${newId()}, ${company}, ${employee}, ${fixed.paidType}, 'use', -1, ${paid}, ${by}),
          (${newId()}, ${company}, ${employee}, ${fixed.unpaidType}, 'use', -1, ${unpaid}, ${by})`;
        // A correction of an absent day, waiting for HR's decision in the third journey.
        await tx`insert into regularisations (id, entity_id, employee_id, on_date, check_in_at,
                                              check_out_at, reason, state, requested_by)
                 values (${newId()}, ${company}, ${employee}, ${days.corrected},
                         ${`${days.corrected}T${F.correctionIn}:00+05:30`},
                         ${`${days.corrected}T${F.correctionOut}:00+05:30`},
                         'Was at a customer site all day', 'requested', ${fixed.user})`;
        // The month's incentive, released on its 20th.
        const accrual = newId();
        await tx`insert into incentive_accruals (id, entity_id, seq, kind, state, outcome, user_id,
                                                 rule_id, month, metric, measure, amount,
                                                 created_by, created_at)
                 values (${accrual}, ${company}, 0, 'accrue', 'accrued', 'earned', ${fixed.user},
                         ${fixed.rule}, ${`${month}-01`}, 'calls', 10, ${F.incentive}, ${by},
                         ${`${month}-15T12:00:00+05:30`})`;
        await tx`insert into incentive_accruals (id, entity_id, accrual_id, seq, kind, state,
                                                 user_id, rule_id, amount, created_by, created_at)
                 values (${newId()}, ${company}, ${accrual}, 1, 'release', 'released',
                         ${fixed.user}, ${fixed.rule}, ${F.incentive}, ${by},
                         ${`${month}-20T12:00:00+05:30`})`;
        // One claim, paid in the month's reimbursement run.
        await tx`insert into expense_reimbursements (id, entity_id, month_end, claim_count, total,
                                                     created_by, created_at)
                 values (${fixed.run}, ${company}, ${days.last}, 1, ${F.claim}, ${by},
                         ${`${days.last}T18:00:00+05:30`})`;
        await tx`insert into expense_claims (id, entity_id, employee_id, state, total, submitted_at,
                                             manager_approved_by, manager_approved_at, approved_by,
                                             approved_at, reimbursed_at, reimbursement_id,
                                             created_by)
                 values (${newId()}, ${company}, ${employee}, 'reimbursed', ${F.claim},
                         ${`${days.late}T19:00:00+05:30`}, ${by},
                         ${`${days.paidLeave}T10:00:00+05:30`}, ${by},
                         ${`${days.unpaidLeave}T10:00:00+05:30`},
                         ${`${days.last}T18:00:00+05:30`}, ${fixed.run}, ${fixed.user})`;
      }),
    );
  }
}
