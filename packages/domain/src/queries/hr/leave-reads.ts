import {
  DaysOffDto,
  DomainError,
  hasGrant,
  LEAVE_AWAY_DAYS_MAX,
  LEAVE_AWAY_PEOPLE_MAX,
  LeaveAwayDto,
  LeavePreviewDto,
  LeavePreviewInput,
  ReadDaysOffInput,
  ReadLeaveAwayInput,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { assertLeaveSpan, assertLeaveTypeOffered, personAskedFor } from '../../hr/leave-asking';
import { approvedAway } from '../../hr/leave-away';
import { datesBetween, isoWeekday, spanDays } from '../../hr/leave-days';
import { daysOffOf, workingDaysOf } from '../../hr/leave-withdrawal';
import { parseQueryInput } from '../parse-input';

/**
 * What asking for leave and deciding it show beside HR1's leave screen
 * (docs/runs/phase7/vs-people.md points 14 and 17), under the caller's own row security.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * Leave before it is asked for: the working days it takes and what is then left. It refuses whom,
 * dates and kinds `hr.leave.request` refuses and counts with the same function, so what is shown is
 * what is stored. A span with no working day is answered with 0, and leave the person already has on
 * one of the days with that leave; both the command refuses when it is sent.
 */
export async function readLeavePreview(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<LeavePreviewDto> {
  const input = parseQueryInput(LeavePreviewInput, rawInput, 'hr.leave.preview');
  checkPermission(ctx.principal, 'hr.leave.request', 'own');
  const person = await personAskedFor(ctx, input.employeeId, now);
  assertLeaveSpan(input.fromDate, input.toDate);
  await assertLeaveTypeOffered(ctx.tx, person.entityId, input.leaveTypeId);
  const days = await workingDaysOf(ctx.tx, person, input.fromDate, input.toDate);
  const [held] = (await ctx.tx.execute(sql`
    select (select coalesce(sum(b.days), 0) from leave_balances b
             where b.employee_id = ${person.id} and b.leave_type_id = ${input.leaveTypeId})::text
             as balance,
           (select coalesce(sum(r.days), 0) from leave_requests r
             where r.employee_id = ${person.id} and r.leave_type_id = ${input.leaveTypeId}
               and r.state = 'requested')::text as waiting`)) as unknown as {
    balance: string;
    waiting: string;
  }[];
  const [overlaps] = (await ctx.tx.execute(sql`
    select r.from_date::text as "fromDate", r.to_date::text as "toDate", r.state
      from leave_requests r
     where r.employee_id = ${person.id} and r.state in ('requested', 'approved')
       and r.from_date <= ${input.toDate}::date and r.to_date >= ${input.fromDate}::date
     order by r.from_date
     limit 1`)) as unknown as { fromDate: string; toDate: string; state: string }[];
  const balance = Number(held?.balance ?? 0);
  return LeavePreviewDto.parse({
    days,
    balance,
    leftAfter: balance - days,
    waitingDays: Number(held?.waiting ?? 0),
    overlaps: overlaps ?? null,
  });
}

/**
 * The days between two that are no working day for a person, by the shift they have now and the
 * holidays kept: what the calendar they pick leave on shows, and what the preview leaves out.
 */
export async function readDaysOff(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<DaysOffDto> {
  const input = parseQueryInput(ReadDaysOffInput, rawInput, 'hr.leave.days_off');
  checkPermission(ctx.principal, 'hr.leave.request', 'own');
  const person = await personAskedFor(ctx, input.employeeId, now);
  assertLeaveSpan(input.fromDate, input.toDate);
  const off = await daysOffOf(ctx.tx, person, input.fromDate, input.toDate);
  return DaysOffDto.parse({
    days: datesBetween(input.fromDate, input.toDate).flatMap((date) =>
      off.holidays.has(date)
        ? [{ date, kind: 'holiday' }]
        : off.weeklyOffDays.includes(isoWeekday(date))
          ? [{ date, kind: 'weekly_off' }]
          : [],
    ),
  });
}

/**
 * Who is on approved leave in one company between two days, for whoever decides leave: only of the
 * people whose leave the caller reads, which `wholeCompany` tells apart from everyone.
 */
export async function readLeaveAway(ctx: Ctx, rawInput: unknown): Promise<LeaveAwayDto> {
  const input = parseQueryInput(ReadLeaveAwayInput, rawInput, 'hr.leave.away');
  checkPermission(ctx.principal, 'hr.leave.approve', 'team');
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'company outside the request scope', {
      reason: 'config_company_scope',
    });
  }
  assertLeaveSpan(input.fromDate, input.toDate);
  if (spanDays(input.fromDate, input.toDate) > LEAVE_AWAY_DAYS_MAX) {
    throw new DomainError('validation_failed', 'too many days at once', {
      max: LEAVE_AWAY_DAYS_MAX,
    });
  }
  const away = await approvedAway(ctx.tx, [input.entityId], input.fromDate, input.toDate);
  const onDay = new Map<string, number>();
  for (const a of away) {
    // Nobody has two approved requests on one day (leave_requests_no_overlap).
    for (const d of datesBetween(a.fromDate, a.toDate)) onDay.set(d, (onDay.get(d) ?? 0) + 1);
  }
  return LeaveAwayDto.parse({
    wholeCompany: hasGrant(ctx.principal.permissions, 'hr.leave.approve', 'entity'),
    days: datesBetween(input.fromDate, input.toDate).map((date) => ({
      date,
      people: onDay.get(date) ?? 0,
    })),
    peopleCount: new Set(away.map((a) => a.employeeId)).size,
    people: away.slice(0, LEAVE_AWAY_PEOPLE_MAX).map((a) => ({
      employeeId: a.employeeId,
      name: a.name,
      fromDate: a.fromDate,
      toDate: a.toDate,
    })),
  });
}
