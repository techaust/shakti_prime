import { DomainError, hasGrant, type LeaveWithdrawalDto } from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { CommandContext } from '../command/context';
import { istDay } from '../projects/schedule';
import { holidaysBetween } from './calendar';
import {
  countLeaveDays,
  datesBetween,
  isCalendarDate,
  shortenLeaveDays,
  type LeaveSpan,
} from './leave-days';
import type { LeaveRequestRow } from './rows';

/** The working days of a span for one person: by their shift's days off and the holidays now. */
export async function workingDaysOf(
  tx: RequestTx,
  person: { entityId: number; shiftId: string | null },
  fromDate: string,
  toDate: string,
): Promise<number> {
  return countLeaveDays({ fromDate, toDate, ...(await daysOffOf(tx, person, fromDate, toDate)) });
}

/** What makes a day no working day for a person: their shift's days off, and the holidays. */
export async function daysOffOf(
  tx: RequestTx,
  person: { entityId: number; shiftId: string | null },
  fromDate: string,
  toDate: string,
): Promise<Pick<LeaveSpan, 'weeklyOffDays' | 'holidays'>> {
  let weeklyOffDays: readonly number[] = [];
  if (person.shiftId !== null) {
    const s = schema.shifts;
    const [shift] = await tx
      .select({ weeklyOffDays: s.weeklyOffDays })
      .from(s)
      .where(eq(s.id, person.shiftId))
      .limit(1);
    weeklyOffDays = shift?.weeklyOffDays ?? [];
  }
  return { weeklyOffDays, holidays: await holidaysBetween(tx, person.entityId, fromDate, toDate) };
}

/** Which cancelled days are gone or today, and count as Absent when there is no check-in. */
async function daysAbsentOf(
  tx: RequestTx,
  person: { entityId: number; shiftId: string | null },
  firstCut: string,
  lastCut: string,
  now: Date,
): Promise<LeaveWithdrawalDto['daysAbsent']> {
  const today = istDay(now);
  // Attendance judges nobody without a shift, and no day still to come.
  if (person.shiftId === null || firstCut > today) return 'none';
  const upToToday = lastCut < today ? lastCut : today;
  const all = await workingDaysOf(tx, person, firstCut, upToToday);
  const atToday = lastCut < today ? 0 : await workingDaysOf(tx, person, today, today);
  if (atToday === 0) return all > 0 ? 'gone' : 'none';
  return all > atToday ? 'gone_and_today' : 'today';
}

/**
 * Works out the cancellation of approved leave, for `hr.leave.withdraw` and for the question HR
 * confirms before it, so the figures shown are the command's own (phase5.md §6.4).
 *
 * Cancelled whole, exactly the days still taken go back, never a new count, so a holiday added
 * since the approval leaves none behind. Shortened, the leave keeps the working days up to the last
 * day kept, by the shift and the holidays as they stand now, and everything else of it goes back
 * (`shortenLeaveDays()`).
 */
export async function planLeaveWithdrawal(
  ctx: Pick<CommandContext, 'tx' | 'principal'>,
  leave: LeaveRequestRow,
  lastDayKept: string | null,
  now: Date,
): Promise<LeaveWithdrawalDto> {
  const e = schema.employees;
  const [person] = await ctx.tx
    .select({ entityId: e.entityId, shiftId: e.shiftId })
    .from(e)
    .where(eq(e.id, leave.employeeId))
    .limit(1);
  if (!person) throw new DomainError('internal', `employee ${leave.employeeId} is not readable`);
  const b = schema.leaveBalances;
  const [taken] = await ctx.tx
    .select({ days: sql<string>`coalesce(-sum(${b.days}), 0)` })
    .from(b)
    .where(eq(b.leaveRequestId, leave.id));
  let daysReturned = Number(taken?.days ?? 0);
  let daysKept = 0;
  let firstCut = leave.fromDate;
  if (lastDayKept !== null) {
    if (!isCalendarDate(lastDayKept)) {
      throw new DomainError('validation_failed', 'not a calendar date', {
        reason: 'leave_dates_invalid',
      });
    }
    // Calendar dates written `YYYY-MM-DD` compare as text.
    if (lastDayKept < leave.fromDate) {
      throw new DomainError('validation_failed', 'the last day kept is before the leave', {
        reason: 'leave_last_day_before_first',
      });
    }
    if (lastDayKept >= leave.toDate) {
      throw new DomainError('validation_failed', 'the last day kept is not earlier', {
        reason: 'leave_last_day_not_earlier',
      });
    }
    firstCut = datesBetween(lastDayKept, leave.toDate)[1] ?? leave.toDate;
    const split = shortenLeaveDays(
      Number(leave.days),
      await workingDaysOf(ctx.tx, person, leave.fromDate, lastDayKept),
    );
    if (!split) {
      throw new DomainError('validation_failed', 'no working day would stay leave', {
        reason: 'leave_nothing_left',
      });
    }
    ({ returned: daysReturned, kept: daysKept } = split);
  }
  const [balance] = await ctx.tx
    .select({ days: sql<string>`coalesce(sum(${b.days}), 0)` })
    .from(b)
    .where(and(eq(b.employeeId, leave.employeeId), eq(b.leaveTypeId, leave.leaveTypeId)));
  const schedule = (await ctx.tx.execute(
    sql`select app.leave_on_schedule(${leave.id}::uuid) as on_schedule`,
  )) as unknown as { on_schedule: boolean }[];
  return {
    leaveToDate: leave.toDate,
    cancelledFrom: firstCut,
    cancelledTo: leave.toDate,
    daysAbsent: await daysAbsentOf(ctx.tx, person, firstCut, leave.toDate, now),
    onSchedule: schedule[0]?.on_schedule === true,
    daysReturned,
    daysKept,
    balanceAfter: Number(balance?.days ?? 0) + daysReturned,
    sheetMonths: await sheetMonthsBetween(ctx, leave.entityId, firstCut, leave.toDate),
  };
}

/**
 * The months with a cancelled day whose salary sheet is already made, by their last day. The sheet
 * itself never changes: HR makes its next version. Only a holder of `hr.export` reads the sheets,
 * so anyone else is answered null, never "none".
 */
async function sheetMonthsBetween(
  ctx: Pick<CommandContext, 'tx' | 'principal'>,
  entityId: number,
  firstDay: string,
  lastDay: string,
): Promise<string[] | null> {
  if (!hasGrant(ctx.principal.permissions, 'hr.export', 'all')) return null;
  const s = schema.salarySheets;
  const rows = await ctx.tx
    .selectDistinct({ monthEnd: s.monthEnd })
    .from(s)
    .where(
      and(
        eq(s.entityId, entityId),
        sql`${s.monthEnd} >= ${firstDay}::date
            and ${s.monthEnd} < (date_trunc('month', ${lastDay}::date) + interval '1 month')::date`,
      ),
    )
    .orderBy(asc(s.monthEnd));
  return rows.map((r) => r.monthEnd);
}
