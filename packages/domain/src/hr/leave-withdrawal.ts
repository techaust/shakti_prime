import { DomainError, hasGrant, type LeaveWithdrawalDto } from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { CommandContext } from '../command/context';
import { holidaysBetween } from './calendar';
import { countLeaveDays, datesBetween, isCalendarDate, shortenLeaveDays } from './leave-days';
import type { LeaveRequestRow } from './rows';

/** The working days of a span for one person: by their shift's days off and the holidays now. */
export async function workingDaysOf(
  tx: RequestTx,
  person: { entityId: number; shiftId: string | null },
  fromDate: string,
  toDate: string,
): Promise<number> {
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
  const holidays = await holidaysBetween(tx, person.entityId, fromDate, toDate);
  return countLeaveDays({ fromDate, toDate, weeklyOffDays, holidays });
}

/** What a cancellation of approved leave comes to, with the last day the leave then has. */
export interface LeaveWithdrawalPlan extends LeaveWithdrawalDto {
  toDate: string;
}

/**
 * Works out the cancellation of approved leave, for `hr.leave.withdraw` and for the question HR
 * confirms before it, so the figures shown are the command's own (phase5.md §6.4).
 *
 * Cancelled whole, exactly the days still taken go back, never a new count, so a holiday added
 * since the approval leaves none behind. Shortened, the working days after the last day kept go
 * back, by the shift and the holidays as they stand now, and the leave keeps the rest.
 */
export async function planLeaveWithdrawal(
  ctx: Pick<CommandContext, 'tx' | 'principal'>,
  leave: LeaveRequestRow,
  lastDayKept: string | null,
): Promise<LeaveWithdrawalPlan> {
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
    const e = schema.employees;
    const [person] = await ctx.tx
      .select({ entityId: e.entityId, shiftId: e.shiftId })
      .from(e)
      .where(eq(e.id, leave.employeeId))
      .limit(1);
    if (!person) throw new DomainError('internal', `employee ${leave.employeeId} is not readable`);
    const split = shortenLeaveDays(
      Number(leave.days),
      await workingDaysOf(ctx.tx, person, firstCut, leave.toDate),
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
  return {
    toDate: lastDayKept ?? leave.toDate,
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
