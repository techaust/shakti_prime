import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { entities } from './entities';
import { expenseReimbursements } from './expense-approval';
import { files } from './files';
import { employees } from './hr';
import { principals } from './principals';

// HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1, PRD HR-04, DATABASE
// §6.8): a company's month of salary inputs, made once per version and never changed, its frozen
// rows, and which month's sheet took each reimbursement run. No request role writes any of them:
// HR4's definers do, as the policies and grants in the custom migration beside this one say. Read
// with `hr.export` for the company alone.

const money = (name: string) => numeric(name, { precision: 14, scale: 2 });
/** A number of days in halves, as HR1 keeps leave. */
const days = (name: string) => numeric(name, { precision: 5, scale: 1 });

/**
 * One version of a company's sheet for a month already over in India. A correction is the next
 * version with its reason; the newest is the one the CA uses. `file_id` names the workbook the BOS
 * made of it, set once when the bytes are stored.
 */
export const salarySheets = pgTable(
  'salary_sheets',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    /** The month's last day (IST), as FN4 and FN5 keep a month. */
    monthEnd: date('month_end', { mode: 'string' }).notNull(),
    version: integer('version').notNull(),
    /** Why a version after the first replaces the one before it; null on the first. */
    reason: text('reason'),
    peopleCount: integer('people_count').notNull(),
    fileId: uuid('file_id'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => principals.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('salary_sheets_id_entity_unique').on(t.id, t.entityId),
    // One sheet per company, month and version; two makers at once give one.
    unique('salary_sheets_version_unique').on(t.entityId, t.monthEnd, t.version),
    // A company's months, newest first, each with its current version first.
    index('salary_sheets_entity_month_idx').on(t.entityId, t.monthEnd.desc(), t.version.desc()),
    foreignKey({
      name: 'salary_sheets_file_fk',
      columns: [t.fileId, t.entityId],
      foreignColumns: [files.id, files.entityId],
    }),
    // A file is one version's.
    uniqueIndex('salary_sheets_file_unique').on(t.fileId),
    index('salary_sheets_created_by_idx').on(t.createdBy),
    check('salary_sheets_version_check', sql`${t.version} >= 1`),
    // The day after a month's last day is the 1st (date arithmetic, so the check is immutable).
    check('salary_sheets_month_end_check', sql`extract(day from ${t.monthEnd} + 1) = 1`),
    check('salary_sheets_people_check', sql`${t.peopleCount} >= 0`),
    // The first version has no reason; every later one says why, in 3 to 300 characters.
    check(
      'salary_sheets_reason_check',
      sql`(${t.version} = 1) = (${t.reason} is null)
       and (${t.reason} is null or char_length(btrim(${t.reason})) between 3 and 300)`,
    ),
  ],
);

/**
 * One person's row of a version, frozen as the sheet was made: who they are as the CA reads it,
 * their days from HR2's classifier (empty for a person paid in the month who was not employed in
 * it), the time beyond their shift, and their money of the month.
 */
export const salarySheetLines = pgTable(
  'salary_sheet_lines',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    sheetId: uuid('sheet_id').notNull(),
    employeeId: uuid('employee_id').notNull(),
    name: text('name').notNull(),
    office: text('office'),
    /** The day they joined or left, when it falls in the month. */
    joinedOn: date('joined_on', { mode: 'string' }),
    leftOn: date('left_on', { mode: 'string' }),
    /** False when the person has no shift set (HR1's working day stood in). */
    hasShift: boolean('has_shift').notNull(),
    /** Employed on at least one day of the month; else every day figure is empty. */
    employed: boolean('employed').notNull(),
    scheduledDays: days('scheduled_days'),
    daysPresent: days('days_present'),
    lateDays: days('late_days'),
    halfDays: days('half_days'),
    absentDays: days('absent_days'),
    paidLeaveDays: days('paid_leave_days'),
    unpaidLeaveDays: days('unpaid_leave_days'),
    holidays: days('holidays'),
    weeklyOffDays: days('weekly_off_days'),
    undecidedDays: days('undecided_days'),
    dayOffWorkedDays: days('day_off_worked_days'),
    /** Minutes worked beyond the shift on working days, and every minute on a day off. */
    extraMinutes: integer('extra_minutes'),
    /** Incentives released less withdrawn in the month; negative when more was taken back. */
    incentiveAmount: money('incentive_amount').notNull(),
    claimCount: integer('claim_count').notNull(),
    reimbursedAmount: money('reimbursed_amount').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'salary_sheet_lines_sheet_fk',
      columns: [t.sheetId, t.entityId],
      foreignColumns: [salarySheets.id, salarySheets.entityId],
    }),
    foreignKey({
      name: 'salary_sheet_lines_employee_fk',
      columns: [t.employeeId, t.entityId],
      foreignColumns: [employees.id, employees.entityId],
    }),
    // Each person once on a version; also a version's page by name.
    unique('salary_sheet_lines_person_unique').on(t.sheetId, t.employeeId),
    index('salary_sheet_lines_name_idx').on(t.sheetId, sql`lower(${t.name})`, t.id),
    index('salary_sheet_lines_employee_idx').on(t.employeeId),
    check(
      'salary_sheet_lines_days_check',
      sql`case when ${t.employed}
            then ${t.scheduledDays} is not null and ${t.daysPresent} is not null
                 and ${t.lateDays} is not null and ${t.halfDays} is not null
                 and ${t.absentDays} is not null and ${t.paidLeaveDays} is not null
                 and ${t.unpaidLeaveDays} is not null and ${t.holidays} is not null
                 and ${t.weeklyOffDays} is not null and ${t.undecidedDays} is not null
                 and ${t.dayOffWorkedDays} is not null and ${t.extraMinutes} is not null
            else ${t.scheduledDays} is null and ${t.daysPresent} is null
                 and ${t.lateDays} is null and ${t.halfDays} is null
                 and ${t.absentDays} is null and ${t.paidLeaveDays} is null
                 and ${t.unpaidLeaveDays} is null and ${t.holidays} is null
                 and ${t.weeklyOffDays} is null and ${t.undecidedDays} is null
                 and ${t.dayOffWorkedDays} is null and ${t.extraMinutes} is null end`,
    ),
    check(
      'salary_sheet_lines_figures_check',
      sql`coalesce(${t.scheduledDays}, 0) >= 0 and coalesce(${t.daysPresent}, 0) >= 0
          and coalesce(${t.lateDays}, 0) >= 0 and coalesce(${t.halfDays}, 0) >= 0
          and coalesce(${t.absentDays}, 0) >= 0 and coalesce(${t.paidLeaveDays}, 0) >= 0
          and coalesce(${t.unpaidLeaveDays}, 0) >= 0 and coalesce(${t.holidays}, 0) >= 0
          and coalesce(${t.weeklyOffDays}, 0) >= 0 and coalesce(${t.undecidedDays}, 0) >= 0
          and coalesce(${t.dayOffWorkedDays}, 0) >= 0 and coalesce(${t.extraMinutes}, 0) >= 0
          and ${t.claimCount} >= 0 and ${t.reimbursedAmount} >= 0`,
    ),
    check('salary_sheet_lines_name_check', sql`char_length(${t.name}) between 1 and 120`),
  ],
);

/**
 * Which month's sheet took a reimbursement run: the first sheet made that took it. A run is taken
 * once (`reimbursement_id` unique), so each claim is on one month's sheet; every later version of
 * that month keeps it.
 */
export const salarySheetRuns = pgTable(
  'salary_sheet_runs',
  {
    id: uuid('id').primaryKey(),
    entityId: smallint('entity_id')
      .notNull()
      .references(() => entities.id),
    /** The month of the sheet that took the run, its last day. */
    monthEnd: date('month_end', { mode: 'string' }).notNull(),
    reimbursementId: uuid('reimbursement_id').notNull(),
    sheetId: uuid('sheet_id').notNull(),
  },
  (t) => [
    foreignKey({
      name: 'salary_sheet_runs_reimbursement_fk',
      columns: [t.reimbursementId, t.entityId],
      foreignColumns: [expenseReimbursements.id, expenseReimbursements.entityId],
    }),
    foreignKey({
      name: 'salary_sheet_runs_sheet_fk',
      columns: [t.sheetId, t.entityId],
      foreignColumns: [salarySheets.id, salarySheets.entityId],
    }),
    unique('salary_sheet_runs_reimbursement_unique').on(t.reimbursementId),
    // A month's runs, which every version of it keeps.
    index('salary_sheet_runs_month_idx').on(t.entityId, t.monthEnd),
    index('salary_sheet_runs_sheet_idx').on(t.sheetId),
    check('salary_sheet_runs_month_end_check', sql`extract(day from ${t.monthEnd} + 1) = 1`),
  ],
);
