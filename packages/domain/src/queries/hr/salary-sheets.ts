import {
  CheckSalarySheetMonthInput,
  DomainError,
  ListSalarySheetsInput,
  ListSalarySheetVersionsInput,
  ReadSalarySheetContentInput,
  ReadSalarySheetInput,
  ReadSalarySheetStaffInput,
  SALARY_SHEET_MONTHS_PAGE,
  SALARY_SHEET_PAGE_SIZE,
  SALARY_SHEET_WARNING_NAMES,
  SalarySheetCheckDto,
  SalarySheetContentDto,
  SalarySheetMonthPageDto,
  SalarySheetPageDto,
  SalarySheetStaffDto,
  SalarySheetVersionsDto,
  type AttendanceEventType,
  type CheckInReviewDecision,
  type Principal,
  type SalarySheetClaimDto,
  type SalarySheetDto,
  type SalarySheetLineDto,
  type SalarySheetPayeeDto,
  type SalarySheetWarningsDto,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, asc, desc, eq, gt, inArray, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { markOf } from '../../command/as-read';
import { checkPermission } from '../../command/run-command';
import {
  classifyAttendanceDay,
  type DayCheckIn,
  type DayRegularisation,
} from '../../hr/attendance-day';
import { attendanceShifts } from '../../hr/attendance-load';
import { holidaysBetween } from '../../hr/calendar';
import { datesBetween } from '../../hr/leave-days';
import { needSecondApprover } from '../../hr/leave-second-approver';
import { isOnStaff } from '../../hr/on-staff';
import {
  NOT_EMPLOYED_FIGURES,
  salarySheetChanges,
  salarySheetDayFigures,
  salarySheetMonthClosed,
  salarySheetTotals,
} from '../../hr/salary-sheet';
import { fromPaise, moneyFromPaise, toPaise } from '../../money/paise';
import { istCalendarDate } from '../../numbering/financial-year';
import { monthEndOf } from '../finance/stock-valuation';
import { monthSpan, previousMonth } from './attendance';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';

/**
 * HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1 point 10): the month
 * as it would be made now, a company's months, a month's versions, and one version, a page at a
 * time or in full for its workbook. Each with `hr.export` for the company, the viewer's own grant;
 * the tables' policies ask the same. The month's inputs come through HR4's definers
 * (`app.salary_sheet_people()`, `_attendance()` and `_money()`), which answer only to a holder of
 * `hr.export` and only what the sheet carries: Accounts reads no attendance and the HR Admin no
 * claim, so their own reads would not reach every input. Every day is decided by HR2's
 * `classifyAttendanceDay()`; nothing here decides a day.
 */

export interface SalarySheetReadContext {
  tx: RequestTx;
  principal: Principal;
  entityIds: readonly number[];
}

/** `hr.export` for a company of the request: the only grant that reads a sheet. */
export function salarySheetGuard(ctx: SalarySheetReadContext, entityId: number): void {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'company outside the request scope', {
      reason: 'config_company_scope',
    });
  }
  checkPermission(ctx.principal, 'hr.export', 'all');
}

/** `YYYY-MM-DD` → `YYYY-MM`. */
const monthOf = (date: string) => date.slice(0, 7);

/** An instant as the definers answer it, in UTC to the millisecond. */
const utc = (column: string) =>
  sql.raw(`pg_catalog.to_char(${column} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`);

interface MonthPersonRow {
  id: string;
  name: string;
  office: string | null;
  shift_id: string | null;
  joined_on: string;
  left_on: string | null;
  user_id: string | null;
  employed: boolean;
}

interface AttendanceRow {
  kind: 'check_in' | 'regularisation' | 'waiting' | 'leave' | 'leave_asked';
  id: string;
  employee_id: string;
  at: string | null;
  event_type: string | null;
  needs_review: boolean | null;
  decision: string | null;
  on_date: string | null;
  check_in_at: string | null;
  check_out_at: string | null;
  decided_at: string | null;
  from_date: string | null;
  to_date: string | null;
  is_paid: boolean | null;
}

interface MoneyRow {
  kind: 'incentive' | 'claim';
  employee_id: string | null;
  user_id: string | null;
  name: string | null;
  amount: string;
  reimbursement_id: string | null;
  claim_id: string | null;
  run_month_end: string | null;
}

/** A company's month as it would be made now. */
export interface SalarySheetMonth {
  monthEnd: string;
  /** Each person once, by name then id. */
  lines: SalarySheetLineDto[];
  warnings: SalarySheetWarningsDto;
  /** The other months a person's claims were paid with, by their record. */
  claimMonths: ReadonlyMap<string, readonly string[]>;
}

/** The month's people, each once, by name then id. */
async function monthPeople(
  tx: RequestTx,
  entityId: number,
  monthEnd: string,
): Promise<MonthPersonRow[]> {
  return (await tx.execute(sql`
    select id, name, office, shift_id, joined_on::text as joined_on, left_on::text as left_on,
           user_id, employed
      from app.salary_sheet_people(${entityId}::smallint, ${monthEnd}::date)`)) as unknown as MonthPersonRow[];
}

/**
 * The month's lines and warnings, from HR4's definers and HR2's classifier: point 3's people each
 * once, their days as HR2 decides them, the time beyond the shift, the incentives released less
 * withdrawn in the month and the claims of the runs the sheet would take.
 */
export async function salarySheetMonth(
  { tx, principal }: Pick<SalarySheetReadContext, 'tx' | 'principal'>,
  entityId: number,
  month: string,
  now: Date,
): Promise<SalarySheetMonth> {
  const monthEnd = monthEndOf(month);
  const { from, to } = monthSpan(month);
  const people = await monthPeople(tx, entityId, monthEnd);
  const facts = (await tx.execute(sql`
    select kind, id, employee_id, ${utc('at')} as at, event_type, needs_review, decision,
           on_date::text as on_date, ${utc('check_in_at')} as check_in_at,
           ${utc('check_out_at')} as check_out_at, ${utc('decided_at')} as decided_at,
           from_date::text as from_date, to_date::text as to_date, is_paid
      from app.salary_sheet_attendance(${entityId}::smallint, ${monthEnd}::date)`)) as unknown as AttendanceRow[];
  const moneyRows = (await tx.execute(sql`
    select kind, employee_id, user_id, name, amount::text as amount, reimbursement_id, claim_id,
           run_month_end::text as run_month_end
      from app.salary_sheet_money(${entityId}::smallint, ${monthEnd}::date)`)) as unknown as MoneyRow[];

  const checkIns = new Map<string, DayCheckIn[]>();
  const regularisations = new Map<string, DayRegularisation[]>();
  const paidLeave = new Map<string, Map<string, boolean>>();
  const corrections = new Map<string, string[]>();
  const leaveAsked = new Map<string, string[]>();
  for (const f of facts) {
    if (f.kind === 'check_in' && f.at !== null) {
      const list = checkIns.get(f.employee_id) ?? [];
      list.push({
        id: f.id,
        type: f.event_type as AttendanceEventType,
        occurredAt: new Date(f.at),
        needsReview: f.needs_review === true,
        // Only the day's marks read it, and the sheet shows none of them but a day off worked.
        withinGeofence: true,
        noPlace: false,
        noJobSite: false,
        review: (f.decision ?? null) as CheckInReviewDecision | null,
      });
      checkIns.set(f.employee_id, list);
    } else if (f.kind === 'regularisation' && f.on_date !== null && f.decided_at !== null) {
      const key = `${f.employee_id}/${f.on_date}`;
      const list = regularisations.get(key) ?? [];
      list.push({
        id: f.id,
        checkInAt: f.check_in_at === null ? null : new Date(f.check_in_at),
        checkOutAt: f.check_out_at === null ? null : new Date(f.check_out_at),
        decidedAt: new Date(f.decided_at),
      });
      regularisations.set(key, list);
    } else if (f.kind === 'waiting') {
      corrections.set(f.employee_id, [...(corrections.get(f.employee_id) ?? []), f.id]);
    } else if (f.kind === 'leave_asked') {
      leaveAsked.set(f.employee_id, [...(leaveAsked.get(f.employee_id) ?? []), f.id]);
    } else if (f.kind === 'leave' && f.from_date !== null && f.to_date !== null) {
      const days = paidLeave.get(f.employee_id) ?? new Map<string, boolean>();
      // A day two approved requests cover is paid when either of them is of a paid type.
      for (const d of datesBetween(f.from_date, f.to_date)) {
        days.set(d, days.get(d) === true || f.is_paid === true);
      }
      paidLeave.set(f.employee_id, days);
    }
  }

  const incentives = new Map<string, bigint>();
  const payeesNotOnStaff: Omit<SalarySheetPayeeDto, 'employeeId'>[] = [];
  const claims = new Map<string, { count: number; total: bigint }>();
  const claimMonths = new Map<string, string[]>();
  for (const m of moneyRows) {
    if (m.kind === 'incentive') {
      if (m.employee_id === null) {
        if (m.user_id !== null) payeesNotOnStaff.push({ userId: m.user_id, name: m.name ?? '' });
      } else {
        incentives.set(m.employee_id, toPaise(m.amount));
      }
    } else if (m.employee_id !== null) {
      const c = claims.get(m.employee_id) ?? { count: 0, total: 0n };
      claims.set(m.employee_id, { count: c.count + 1, total: c.total + toPaise(m.amount) });
      const paidWith = m.run_month_end === null ? month : monthOf(m.run_month_end);
      const months = claimMonths.get(m.employee_id) ?? [];
      if (paidWith !== month && !months.includes(paidWith)) {
        claimMonths.set(m.employee_id, [...months, paidWith].sort());
      }
    }
  }

  const shifts = await attendanceShifts(
    tx,
    people.flatMap((p) => (p.employed && p.shift_id !== null ? [p.shift_id] : [])),
  );
  const holidays = await holidaysBetween(tx, entityId, from, to);
  const dates = datesBetween(from, to);
  const inMonth = (d: string | null) => (d !== null && d >= from && d <= to ? d : null);

  /** Whoever has a check-in or check-out not decided on a day of theirs, and whether it counts. */
  const undecidedOf = new Map<string, { counted: boolean }>();

  /** Whoever was due on a day of the month and stands in it with no check-in and no correction. */
  const neverIn = new Set<string>();
  const monthOver = salarySheetMonthClosed(monthEnd, now);

  const lines = people.map((p): SalarySheetLineDto => {
    const shift = p.shift_id === null ? null : (shifts.get(p.shift_id) ?? null);
    const own = checkIns.get(p.id) ?? [];
    const leave = paidLeave.get(p.id) ?? new Map<string, boolean>();
    const days = p.employed
      ? dates.map((date) =>
          classifyAttendanceDay({
            date,
            shift,
            joinedOn: p.joined_on,
            leftOn: p.left_on,
            holiday: holidays.has(date),
            onLeave: leave.has(date),
            checkIns: own,
            regularisations: regularisations.get(`${p.id}/${date}`) ?? [],
            now,
          }),
        )
      : [];
    // Whatever the day's status: one that waits on a day off, or beside a day that counts, may
    // still change the hours, the half day or the day off worked.
    const waits = days.filter((d) => d.expected !== null && d.waiting);
    if (waits.length > 0) {
      undecidedOf.set(p.id, { counted: waits.every((d) => d.status !== 'waiting_review') });
    }
    if (
      monthOver &&
      p.shift_id !== null &&
      days.some((d) => d.expected !== null && d.dayOff === null) &&
      days.every((d) => d.checkInIds.length === 0 && d.regularisationId === null)
    ) {
      neverIn.add(p.id);
    }
    const figures = p.employed
      ? salarySheetDayFigures({
          dates,
          days,
          shift,
          holidays,
          joinedOn: p.joined_on,
          leftOn: p.left_on,
          paidLeave: leave,
        })
      : NOT_EMPLOYED_FIGURES;
    const claim = claims.get(p.id);
    return {
      employeeId: p.id,
      name: p.name,
      office: p.office,
      joinedOn: inMonth(p.joined_on),
      leftOn: inMonth(p.left_on),
      hasShift: p.shift_id !== null,
      employed: p.employed,
      ...figures,
      incentiveAmount: fromPaise(incentives.get(p.id) ?? 0n),
      claimCount: claim?.count ?? 0,
      reimbursedAmount: moneyFromPaise(claim?.total ?? 0n),
    };
  });

  // What the viewer may not decide: their own, and a correction or leave they asked for in the
  // person's name (the rule Leave to decide has). Only somebody who reads the request finds one; to
  // anyone else none is theirs to decide.
  const theirs = new Set(people.flatMap((p) => (p.user_id === principal.id ? [p.id] : [])));
  const askedFor = await correctionsAskedBy(tx, principal.id, [...corrections.values()].flat());
  const secondPerson = await needSecondApprover({ tx, principal }, [...leaveAsked.values()].flat());

  // Each warning's people, in the lines' order (by name).
  const undecided = lines.filter((l) => undecidedOf.has(l.employeeId));
  const noShift = lines.filter((l) => l.employed && !l.hasShift);
  const waiting = lines.filter((l) => corrections.has(l.employeeId));
  const asking = lines.filter((l) => leaveAsked.has(l.employeeId));
  const neverSeen = lines.filter((l) => neverIn.has(l.employeeId));
  const named = (of: readonly SalarySheetLineDto[]) =>
    of.slice(0, SALARY_SHEET_WARNING_NAMES).map(({ employeeId, name }) => ({ employeeId, name }));

  return {
    monthEnd,
    lines,
    claimMonths,
    warnings: {
      undecidedPeople: undecided.length,
      noShiftPeople: noShift.length,
      waitingPeople: waiting.length,
      waitingRegularisations: [...corrections.values()].flat().length,
      leaveAskedPeople: asking.length,
      neverInPeople: neverSeen.length,
      undecided: named(undecided).map((p) => ({
        ...p,
        counted: undecidedOf.get(p.employeeId)?.counted === true,
        forOthers: theirs.has(p.employeeId),
      })),
      noShift: named(noShift),
      neverIn: named(neverSeen),
      waiting: named(waiting).map((p) => ({
        ...p,
        forOthers:
          theirs.has(p.employeeId) ||
          (corrections.get(p.employeeId) ?? []).every((id) => askedFor.has(id)),
      })),
      leaveAsked: named(asking).map((p) => ({
        ...p,
        forOthers:
          theirs.has(p.employeeId) ||
          (leaveAsked.get(p.employeeId) ?? []).every((id) => secondPerson.has(id)),
      })),
      payeesNotOnStaff: payeesNotOnStaff
        .map((payee) => ({ ...payee, employeeId: recordOf(people, payee.name, now) }))
        .sort((a, b) => a.name.localeCompare(b.name) || a.userId.localeCompare(b.userId)),
    },
  };
}

/** Which of these waiting corrections the viewer asked for, of those they may read. */
async function correctionsAskedBy(
  tx: RequestTx,
  principalId: string,
  ids: readonly string[],
): Promise<ReadonlySet<string>> {
  if (ids.length === 0) return new Set();
  const r = schema.regularisations;
  const rows = await tx
    .select({ id: r.id })
    .from(r)
    .where(and(inArray(r.id, [...ids]), eq(r.requestedBy, principalId)));
  return new Set(rows.map((row) => row.id));
}

/** The one record on the staff now in this name with no sign-in linked, or null. */
function recordOf(people: readonly MonthPersonRow[], name: string, now: Date): string | null {
  const plain = (words: string) => words.trim().replace(/\s+/g, ' ').toLowerCase();
  const found = people.filter(
    (p) => p.user_id === null && isOnStaff(p.left_on, now) && plain(p.name) === plain(name),
  );
  return found.length === 1 ? (found[0]?.id ?? null) : null;
}

/**
 * The people a company employs in a month who have a sign-in, with their days there. The action puts two companies' beside
 * each other, each read as the viewer in that company, so nobody learns of a staff they may not read.
 */
export async function readSalarySheetStaff(
  ctx: SalarySheetReadContext,
  rawInput: unknown,
): Promise<SalarySheetStaffDto> {
  const input = parseQueryInput(ReadSalarySheetStaffInput, rawInput, 'hr.salary_sheet.staff');
  salarySheetGuard(ctx, input.entityId);
  const { from, to } = monthSpan(input.month);
  const people = await monthPeople(ctx.tx, input.entityId, monthEndOf(input.month));
  return SalarySheetStaffDto.parse({
    people: people.flatMap(
      ({ id, name, user_id: userId, employed, joined_on: joined, left_on: left }) =>
        employed && userId !== null
          ? [
              {
                employeeId: id,
                name,
                userId,
                from: joined > from ? joined : from,
                to: left !== null && left < to ? left : to,
              },
            ]
          : [],
    ),
  });
}

// The versions, read under the tables' own policies (hr.export for the company).

const t = schema.salarySheets;
const maker = alias(schema.principals, 'maker');
const sheetColumns = {
  id: t.id,
  entityId: t.entityId,
  monthEnd: t.monthEnd,
  version: t.version,
  reason: t.reason,
  peopleCount: t.peopleCount,
  fileId: t.fileId,
  createdAt: t.createdAt,
  madeByName: maker.displayName,
};
interface SheetRow {
  id: string;
  entityId: number;
  monthEnd: string;
  version: number;
  reason: string | null;
  peopleCount: number;
  fileId: string | null;
  createdAt: Date;
  madeByName: string | null;
}

function toSheetDto(row: SheetRow): SalarySheetDto {
  return {
    id: row.id,
    entityId: row.entityId,
    month: monthOf(row.monthEnd),
    version: row.version,
    reason: row.reason,
    peopleCount: row.peopleCount,
    fileStored: row.fileId !== null,
    madeAt: row.createdAt.toISOString(),
    madeByName: row.madeByName,
  };
}

/** A company's versions of a month, newest first. */
async function monthVersions(
  tx: RequestTx,
  entityId: number,
  monthEnd: string,
): Promise<SheetRow[]> {
  return tx
    .select(sheetColumns)
    .from(t)
    .leftJoin(maker, eq(maker.id, t.createdBy))
    .where(and(eq(t.entityId, entityId), eq(t.monthEnd, monthEnd)))
    .orderBy(desc(t.version));
}

/** One version of the company's, or not found. */
async function oneSheet(tx: RequestTx, entityId: number, sheetId: string): Promise<SheetRow> {
  const [row] = await tx
    .select(sheetColumns)
    .from(t)
    .leftJoin(maker, eq(maker.id, t.createdBy))
    .where(and(eq(t.id, sheetId), eq(t.entityId, entityId)));
  if (row === undefined) {
    throw new DomainError('not_found', `salary sheet ${sheetId} not found`, {
      reason: 'salary_sheet_missing',
    });
  }
  return row;
}

const l = schema.salarySheetLines;
const lineColumns = {
  id: l.id,
  employeeId: l.employeeId,
  name: l.name,
  office: l.office,
  joinedOn: l.joinedOn,
  leftOn: l.leftOn,
  hasShift: l.hasShift,
  employed: l.employed,
  scheduledDays: l.scheduledDays,
  daysPresent: l.daysPresent,
  lateDays: l.lateDays,
  halfDays: l.halfDays,
  absentDays: l.absentDays,
  paidLeaveDays: l.paidLeaveDays,
  unpaidLeaveDays: l.unpaidLeaveDays,
  holidays: l.holidays,
  weeklyOffDays: l.weeklyOffDays,
  undecidedDays: l.undecidedDays,
  dayOffWorkedDays: l.dayOffWorkedDays,
  extraMinutes: l.extraMinutes,
  incentiveAmount: l.incentiveAmount,
  claimCount: l.claimCount,
  reimbursedAmount: l.reimbursedAmount,
};
const days = (value: string | null) => (value === null ? null : Number(value));

function toLineDto(row: {
  employeeId: string;
  name: string;
  office: string | null;
  joinedOn: string | null;
  leftOn: string | null;
  hasShift: boolean;
  employed: boolean;
  scheduledDays: string | null;
  daysPresent: string | null;
  lateDays: string | null;
  halfDays: string | null;
  absentDays: string | null;
  paidLeaveDays: string | null;
  unpaidLeaveDays: string | null;
  holidays: string | null;
  weeklyOffDays: string | null;
  undecidedDays: string | null;
  dayOffWorkedDays: string | null;
  extraMinutes: number | null;
  incentiveAmount: string;
  claimCount: number;
  reimbursedAmount: string;
}): SalarySheetLineDto {
  return {
    employeeId: row.employeeId,
    name: row.name,
    office: row.office,
    joinedOn: row.joinedOn,
    leftOn: row.leftOn,
    hasShift: row.hasShift,
    employed: row.employed,
    scheduledDays: days(row.scheduledDays),
    daysPresent: days(row.daysPresent),
    lateDays: days(row.lateDays),
    halfDays: days(row.halfDays),
    absentDays: days(row.absentDays),
    paidLeaveDays: days(row.paidLeaveDays),
    unpaidLeaveDays: days(row.unpaidLeaveDays),
    holidays: days(row.holidays),
    weeklyOffDays: days(row.weeklyOffDays),
    undecidedDays: days(row.undecidedDays),
    dayOffWorkedDays: days(row.dayOffWorkedDays),
    extraMinutes: row.extraMinutes,
    incentiveAmount: row.incentiveAmount,
    claimCount: row.claimCount,
    reimbursedAmount: row.reimbursedAmount,
  };
}

/** Every line of a version, by name then id (the index on the version, name and id). */
async function allLines(tx: RequestTx, sheetId: string): Promise<SalarySheetLineDto[]> {
  const rows = await tx
    .select(lineColumns)
    .from(l)
    .where(eq(l.sheetId, sheetId))
    .orderBy(asc(sql`lower(${l.name})`), asc(l.id));
  return rows.map(toLineDto);
}

const LineCursor = z.object({ name: z.string(), id: z.string() }).strict();
/** A check's page: the last person shown and where they stood in the month's order. */
const CheckCursor = z.object({ id: z.string(), at: z.number().int().min(0) }).strict();

/**
 * `/hr/salary-sheets/[month]`, Check the month: the month as it would be made now, a page of 50 by
 * name, each person marked where the figures differ from the current version; the warnings; and
 * how many people differ. Works for a month still running too, for a look before it ends; making
 * the sheet waits for the month to be over.
 */
export async function checkSalarySheetMonth(
  ctx: SalarySheetReadContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<SalarySheetCheckDto> {
  const input = parseQueryInput(CheckSalarySheetMonthInput, rawInput, 'hr.salary_sheet.check');
  salarySheetGuard(ctx, input.entityId);
  const month = await salarySheetMonth(ctx, input.entityId, input.month, now);
  const [current] = await monthVersions(ctx.tx, input.entityId, month.monthEnd);
  const changed =
    current === undefined
      ? new Set<string>()
      : salarySheetChanges(month.lines, await allLines(ctx.tx, current.id));
  // The month is worked out whole each time, in the definer's order (by name, then id); a page
  // starts after the person the previous one ended with, where they still are.
  const after = input.cursor === null ? undefined : decodeCursor(CheckCursor, input.cursor);
  const found = after === undefined ? -1 : month.lines.findIndex((x) => x.employeeId === after.id);
  const start = after === undefined ? 0 : found >= 0 ? found + 1 : after.at;
  const page = month.lines.slice(start, start + SALARY_SHEET_PAGE_SIZE);
  const totals = salarySheetTotals(month.lines);
  const last = page.at(-1);
  const more = start + SALARY_SHEET_PAGE_SIZE < month.lines.length;
  return SalarySheetCheckDto.parse({
    entityId: input.entityId,
    month: input.month,
    currentVersion: current?.version ?? 0,
    monthOver: salarySheetMonthClosed(month.monthEnd, now),
    peopleCount: month.lines.length,
    changedCount: changed.size,
    totals: { incentives: totals.incentiveAmount, claims: totals.reimbursedAmount },
    figures: markOf(month.lines),
    warnings: month.warnings,
    lines: page.map((x) => ({
      ...x,
      changed: current !== undefined && changed.has(x.employeeId),
      claimMonths: [...(month.claimMonths.get(x.employeeId) ?? [])],
    })),
    nextCursor:
      more && last !== undefined
        ? encodeCursor({ id: last.employeeId, at: start + page.length })
        : null,
  });
}

const DAY_MS = 86_400_000;

const MonthCursor = z.string().regex(/^\d{4}-\d{2}$/);

/**
 * `/hr/salary-sheets`: a company's months over in India, newest first, 12 to a page, each with its
 * current version, who made it and when, the people on it and whether its file is stored. The
 * months begin with the month the company's earliest person joined.
 */
export async function listSalarySheets(
  ctx: SalarySheetReadContext,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<SalarySheetMonthPageDto> {
  const input = parseQueryInput(ListSalarySheetsInput, rawInput, 'hr.salary_sheet.list');
  salarySheetGuard(ctx, input.entityId);
  const [first] = (await ctx.tx.execute(sql`
    select app.salary_sheet_first_month(${input.entityId}::smallint)::text as first_day`)) as unknown as {
    first_day: string | null;
  }[];
  const firstMonth = first?.first_day == null ? null : monthOf(first.first_day);
  // The newest month closed for its sheet (salarySheetMonthClosed): the month before yesterday's in
  // India, so on the 1st the month just ended waits for its last day's check-ins.
  const lastOver = previousMonth(monthOf(istCalendarDate(new Date(now.getTime() - DAY_MS))));
  const start =
    input.cursor === null ? lastOver : previousMonth(decodeCursor(MonthCursor, input.cursor));
  const months: string[] = [];
  if (firstMonth !== null) {
    for (let m = start; m >= firstMonth && months.length <= SALARY_SHEET_MONTHS_PAGE;) {
      months.push(m);
      m = previousMonth(m);
    }
  }
  const page = months.slice(0, SALARY_SHEET_MONTHS_PAGE);
  const rows =
    page.length === 0
      ? []
      : await ctx.tx
          .selectDistinctOn([t.monthEnd], sheetColumns)
          .from(t)
          .leftJoin(maker, eq(maker.id, t.createdBy))
          .where(and(eq(t.entityId, input.entityId), inArray(t.monthEnd, page.map(monthEndOf))))
          .orderBy(desc(t.monthEnd), desc(t.version));
  const current = new Map(rows.map((r) => [monthOf(r.monthEnd), toSheetDto(r)]));
  const last = page.at(-1);
  return SalarySheetMonthPageDto.parse({
    items: page.map((month) => ({ month, current: current.get(month) ?? null })),
    nextCursor:
      months.length > SALARY_SHEET_MONTHS_PAGE && last !== undefined ? encodeCursor(last) : null,
  });
}

/** `/hr/salary-sheets/[month]`: the month's versions, newest first. */
export async function listSalarySheetVersions(
  ctx: SalarySheetReadContext,
  rawInput: unknown,
): Promise<SalarySheetVersionsDto> {
  const input = parseQueryInput(ListSalarySheetVersionsInput, rawInput, 'hr.salary_sheet.versions');
  salarySheetGuard(ctx, input.entityId);
  const rows = await monthVersions(ctx.tx, input.entityId, monthEndOf(input.month));
  return SalarySheetVersionsDto.parse({ month: input.month, versions: rows.map(toSheetDto) });
}

/** One version: its header and a page of 50 lines by name (keyset on the name and the line). */
export async function readSalarySheet(
  ctx: SalarySheetReadContext,
  rawInput: unknown,
): Promise<SalarySheetPageDto> {
  const input = parseQueryInput(ReadSalarySheetInput, rawInput, 'hr.salary_sheet.read');
  salarySheetGuard(ctx, input.entityId);
  const sheet = await oneSheet(ctx.tx, input.entityId, input.sheetId);
  const after = input.cursor === null ? undefined : decodeCursor(LineCursor, input.cursor);
  const rows = await ctx.tx
    .select(lineColumns)
    .from(l)
    .where(
      and(
        eq(l.sheetId, sheet.id),
        after === undefined
          ? undefined
          : or(
              gt(sql`lower(${l.name})`, after.name.toLowerCase()),
              and(eq(sql`lower(${l.name})`, after.name.toLowerCase()), gt(l.id, after.id)),
            ),
      ),
    )
    .orderBy(asc(sql`lower(${l.name})`), asc(l.id))
    .limit(SALARY_SHEET_PAGE_SIZE + 1);
  const page = rows.slice(0, SALARY_SHEET_PAGE_SIZE);
  const last = page.at(-1);
  return SalarySheetPageDto.parse({
    sheet: toSheetDto(sheet),
    lines: page.map(toLineDto),
    nextCursor:
      rows.length > SALARY_SHEET_PAGE_SIZE && last !== undefined
        ? encodeCursor({ name: last.name, id: last.id })
        : null,
  });
}

interface ClaimRow {
  claim_id: string;
  employee_id: string;
  name: string;
  submitted_on: string;
  approved_on: string;
  run_month_end: string;
  total: string;
}

/**
 * A version in full, as its workbook is built: every line by name and every claim it takes
 * (`app.salary_sheet_claims()`), each once.
 */
export async function readSalarySheetContent(
  ctx: SalarySheetReadContext,
  rawInput: unknown,
): Promise<SalarySheetContentDto> {
  const input = parseQueryInput(ReadSalarySheetContentInput, rawInput, 'hr.salary_sheet.content');
  salarySheetGuard(ctx, input.entityId);
  const sheet = await oneSheet(ctx.tx, input.entityId, input.sheetId);
  const claimRows = (await ctx.tx.execute(sql`
    select claim_id, employee_id, name, submitted_on::text as submitted_on,
           approved_on::text as approved_on, run_month_end::text as run_month_end,
           total::text as total
      from app.salary_sheet_claims(${sheet.id}::uuid)`)) as unknown as ClaimRow[];
  const claims: SalarySheetClaimDto[] = claimRows.map((c) => ({
    claimId: c.claim_id,
    employeeId: c.employee_id,
    name: c.name,
    submittedOn: c.submitted_on,
    approvedOn: c.approved_on,
    runMonth: monthOf(c.run_month_end),
    total: moneyFromPaise(toPaise(c.total)),
  }));
  return SalarySheetContentDto.parse({
    sheet: toSheetDto(sheet),
    lines: await allLines(ctx.tx, sheet.id),
    claims,
  });
}
