import { DomainError, hasGrant, LEAVE_REQUEST_MAX_DAYS } from '@shakti/contracts';
import { schema, type RequestContext, type RequestTx } from '@shakti/db';
import { and, eq, isNull, or } from 'drizzle-orm';
import { holidaysBetween } from './calendar';
import { countLeaveDays, isCalendarDate, spanDays } from './leave-days';

// What asking for leave checks and counts, in one place for `hr.leave.request` and for the figures
// shown before it is sent (`readLeavePreview`), so the days shown are the days stored.

type AskContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * The person leave is asked for: the caller themselves, or anyone on the staff for a holder of
 * `hr.employee.write`; in one of the request's companies, and still there.
 */
export async function personAskedFor(
  ctx: AskContext,
  employeeId: string,
): Promise<typeof schema.employees.$inferSelect> {
  const e = schema.employees;
  const [employee] = await ctx.tx.select().from(e).where(eq(e.id, employeeId)).limit(1);
  if (!employee) {
    throw new DomainError('not_found', `employee ${employeeId} is not readable`, {
      reason: 'employee_missing',
    });
  }
  if (!ctx.entityIds.includes(employee.entityId)) {
    throw new DomainError('forbidden', 'company outside the request scope', {
      reason: 'config_company_scope',
    });
  }
  if (
    employee.userId !== ctx.principal.id &&
    !hasGrant(ctx.principal.permissions, 'hr.employee.write', 'all')
  ) {
    throw new DomainError('forbidden', 'leave for someone else is asked for by HR', {
      reason: 'leave_for_someone_else',
    });
  }
  if (!employee.active) {
    throw new DomainError('conflict', `employee ${employee.id} has left`, {
      reason: 'employee_inactive',
    });
  }
  return employee;
}

/** Two real days, the last not before the first, no longer apart than one request may be. */
export function assertLeaveSpan(fromDate: string, toDate: string): void {
  if (!isCalendarDate(fromDate) || !isCalendarDate(toDate)) {
    throw new DomainError('validation_failed', 'not a calendar date', {
      reason: 'leave_dates_invalid',
    });
  }
  const span = spanDays(fromDate, toDate);
  if (span === 0) {
    throw new DomainError('validation_failed', 'the last day is before the first', {
      reason: 'leave_dates_backwards',
    });
  }
  if (span > LEAVE_REQUEST_MAX_DAYS) {
    throw new DomainError('validation_failed', 'the span is longer than a year', {
      reason: 'leave_span_too_long',
    });
  }
}

/** A leave type in use, of the person's company or of the group. */
export async function assertLeaveTypeOffered(
  tx: RequestTx,
  entityId: number,
  leaveTypeId: string,
): Promise<void> {
  const t = schema.leaveTypes;
  const [type] = await tx
    .select({ id: t.id })
    .from(t)
    .where(
      and(
        eq(t.id, leaveTypeId),
        isNull(t.archivedAt),
        or(isNull(t.entityId), eq(t.entityId, entityId)),
      ),
    )
    .limit(1);
  if (!type) {
    throw new DomainError('validation_failed', `leave type ${leaveTypeId} is not offered`, {
      reason: 'leave_type_missing',
    });
  }
}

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
