import {
  DomainError,
  hasGrant,
  newId,
  RegularisationDecidedDto,
  RegularisationDto,
  RegularisationIdInput,
  RejectRegularisationInput,
  RequestRegularisationInput,
  type RegularisationState,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { eq } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { assertManagesEmployee } from '../../hr/approver-scope';
import { attendanceDayWindow } from '../../hr/attendance-day';
import {
  attendancePerson,
  attendanceShifts,
  loadAttendanceDays,
  type AttendancePerson,
} from '../../hr/attendance-load';
import { istCalendarDate } from '../../numbering/financial-year';
import { transition } from '../../state-machines/define-machine';
import {
  regularisationMachine,
  type RegularisationEvent,
} from '../../state-machines/machines/regularisation';

/**
 * Regularisation (docs/03-roadmap-appendix/phase5.md §7.4, PRD HR-01): a request to correct one
 * day of a person's attendance, which changes the day only once approved. A person asks for their
 * own day, HR for anyone on the staff; a decider decides in their scope (HR and the Executive for
 * anyone, anyone else for the people they manage), never on their own day or a request they asked
 * for; the person who asked takes it back while it waits. The check-ins never change. People only;
 * no event (no worker consumes one).
 */

type RegularisationRow = typeof schema.regularisations.$inferSelect;

const AUDIT_FIELDS = [
  'onDate',
  'checkInAt',
  'checkOutAt',
  'askReason',
  'state',
  'decisionNote',
] as const;

function audited(row: RegularisationRow) {
  return {
    employeeId: row.employeeId,
    onDate: row.onDate,
    checkInAt: row.checkInAt?.toISOString() ?? null,
    checkOutAt: row.checkOutAt?.toISOString() ?? null,
    askReason: row.reason,
    state: row.state,
    decisionNote: row.decisionNote,
  };
}

function toDto(row: RegularisationRow): RegularisationDto {
  return {
    id: row.id,
    entityId: row.entityId,
    employeeId: row.employeeId,
    onDate: row.onDate,
    checkInAt: row.checkInAt?.toISOString() ?? null,
    checkOutAt: row.checkOutAt?.toISOString() ?? null,
    reason: row.reason,
    state: row.state as RegularisationState,
    requestedAt: row.createdAt.toISOString(),
    decidedAt: row.decidedAt?.toISOString() ?? null,
    decisionNote: row.decisionNote,
  };
}

function refuse(code: 'validation_failed' | 'conflict', message: string, reason: string): never {
  throw new DomainError(code, message, { reason });
}

/** The person, read through their attendance: the caller's own, or one their grant covers. */
async function personOf(ctx: CommandContext, employeeId: string): Promise<AttendancePerson> {
  const person = await attendancePerson(ctx.tx, employeeId);
  if (person === undefined) {
    throw new DomainError('not_found', `employee ${employeeId} is not readable`, {
      reason: 'employee_missing',
    });
  }
  if (!ctx.entityIds.includes(person.entityId)) {
    throw new DomainError('forbidden', 'company outside the request scope', {
      reason: 'config_company_scope',
    });
  }
  return person;
}

/**
 * The day the request would make, checked before it is asked: a past or present day on the staff,
 * a working day, times inside the day's window and not ahead of now, and a check-in time once
 * the request is applied.
 */
async function assertCorrectable(
  ctx: CommandContext,
  person: AttendancePerson,
  input: { onDate: string; checkInAt: Date | null; checkOutAt: Date | null },
): Promise<void> {
  if (input.onDate > istCalendarDate(ctx.now)) {
    refuse('validation_failed', 'a day to come is not corrected', 'regularisation_future_day');
  }
  if (input.onDate < person.joinedOn || (person.leftOn !== null && input.onDate > person.leftOn)) {
    refuse(
      'validation_failed',
      'the day is outside the person’s days on the staff',
      'regularisation_outside_staff_days',
    );
  }
  const shift =
    person.shiftId === null
      ? null
      : ((await attendanceShifts(ctx.tx, [person.shiftId])).get(person.shiftId) ?? null);
  const window = attendanceDayWindow(input.onDate, shift);
  for (const at of [input.checkInAt, input.checkOutAt]) {
    if (at === null) continue;
    if (at.getTime() < window.start.getTime() || at.getTime() >= window.end.getTime()) {
      refuse('validation_failed', 'a time outside the day', 'regularisation_time_outside_day');
    }
    if (at.getTime() > ctx.now.getTime()) {
      refuse('validation_failed', 'a time still to come', 'regularisation_time_ahead');
    }
  }
  if (
    input.checkInAt !== null &&
    input.checkOutAt !== null &&
    input.checkInAt.getTime() >= input.checkOutAt.getTime()
  ) {
    refuse(
      'validation_failed',
      'the check-out is before the check-in',
      'regularisation_times_backwards',
    );
  }
  const { days } = await loadAttendanceDays(ctx.tx, [person], input.onDate, input.onDate, ctx.now, {
    proposed: {
      id: 'proposed',
      employeeId: person.id,
      onDate: input.onDate,
      checkInAt: input.checkInAt,
      checkOutAt: input.checkOutAt,
      decidedAt: ctx.now,
    },
  });
  const day = days.get(person.id)?.[0];
  if (day === undefined) throw new DomainError('internal', 'the day was not classified');
  if (day.status === 'on_leave' || day.status === 'holiday' || day.status === 'weekly_off') {
    refuse('validation_failed', 'a day off has nothing to correct', 'regularisation_day_off');
  }
  if (day.firstInAt === null) {
    refuse('validation_failed', 'the day would have no check-in', 'regularisation_needs_check_in');
  }
  if (day.lastOutAt !== null && day.minutesWorked === null) {
    refuse(
      'validation_failed',
      'the check-out is before the check-in',
      'regularisation_times_backwards',
    );
  }
}

/** `hr.regularisation.request`: the times one day should have had, with a reason. */
export const requestRegularisation = defineCommand({
  name: 'hr.regularisation.request',
  permission: 'hr.attendance.record',
  minScope: 'own',
  peopleOnly: true,
  input: RequestRegularisationInput,
  output: RegularisationDto,
  auditFields: AUDIT_FIELDS,
  constraintReasons: { regularisations_one_waiting: 'regularisation_waiting' },
  async handler(ctx, input) {
    const person = await personOf(ctx, input.employeeId);
    if (
      person.userId !== ctx.principal.id &&
      !hasGrant(ctx.principal.permissions, 'hr.attendance.manage', 'all')
    ) {
      throw new DomainError('forbidden', 'a correction for someone else is asked for by HR', {
        reason: 'regularisation_for_someone_else',
      });
    }
    if (person.userId === ctx.principal.id && !person.active) {
      refuse('conflict', `employee ${person.id} has left`, 'employee_inactive');
    }
    transition(
      regularisationMachine,
      { state: null, employeeUserId: person.userId, callerAsked: true },
      'request',
      { actor: { kind: 'principal', principal: ctx.principal }, now: ctx.now, params: {} },
    );
    const checkInAt = input.checkInAt === null ? null : new Date(input.checkInAt);
    const checkOutAt = input.checkOutAt === null ? null : new Date(input.checkOutAt);
    await assertCorrectable(ctx, person, { onDate: input.onDate, checkInAt, checkOutAt });
    const [row] = await ctx.tx
      .insert(schema.regularisations)
      .values({
        id: newId(),
        entityId: person.entityId,
        employeeId: person.id,
        onDate: input.onDate,
        checkInAt,
        checkOutAt,
        reason: input.reason,
        requestedBy: ctx.principal.id,
      })
      .returning();
    if (!row) throw new DomainError('internal', 'regularisation insert returned no row');
    ctx.audit({
      aggregateType: 'regularisation',
      aggregateId: row.id,
      entityId: row.entityId,
      before: null,
      after: audited(row),
    });
    return toDto(row);
  },
});

interface Found {
  row: RegularisationRow;
  person: AttendancePerson;
}

/** The request with its person, as the caller reads them. */
async function findRequest(ctx: CommandContext, id: string): Promise<Found> {
  const r = schema.regularisations;
  const [row] = await ctx.tx.select().from(r).where(eq(r.id, id)).limit(1);
  if (!row) {
    throw new DomainError('not_found', `regularisation ${id} is not readable`, {
      reason: 'regularisation_missing',
    });
  }
  if (!ctx.entityIds.includes(row.entityId)) {
    throw new DomainError('forbidden', 'company outside the request scope', {
      reason: 'config_company_scope',
    });
  }
  return { row, person: await personOf(ctx, row.employeeId) };
}

/**
 * Refuses an approval that would turn the day round: a correction accepted since this one was
 * asked can leave a check-in after its check-out. The refusal says the times the day would have.
 */
async function assertDayRunsForward(ctx: CommandContext, { row, person }: Found): Promise<void> {
  const { days } = await loadAttendanceDays(ctx.tx, [person], row.onDate, row.onDate, ctx.now, {
    proposed: {
      id: row.id,
      employeeId: person.id,
      onDate: row.onDate,
      checkInAt: row.checkInAt,
      checkOutAt: row.checkOutAt,
      decidedAt: ctx.now,
    },
  });
  const day = days.get(person.id)?.[0];
  if (day === undefined) throw new DomainError('internal', 'the day was not classified');
  const { firstInAt, lastOutAt } = day;
  if (firstInAt === null || lastOutAt === null || firstInAt < lastOutAt) return;
  throw new DomainError('conflict', 'the day would end before it starts', {
    reason: 'regularisation_times_backwards',
    dayTimes: { checkInAt: firstInAt.toISOString(), checkOutAt: lastOutAt.toISOString() },
  });
}

/** Fires a move on a request and writes it, the request locked. */
async function decide(
  ctx: CommandContext,
  found: Found,
  event: Exclude<RegularisationEvent, 'request'>,
  note: string | null,
): Promise<RegularisationRow> {
  const fire = (state: string) =>
    transition(
      regularisationMachine,
      {
        state: state as RegularisationState,
        employeeUserId: found.person.userId,
        callerAsked: found.row.requestedBy === ctx.principal.id,
      },
      event,
      { actor: { kind: 'principal', principal: ctx.principal }, now: ctx.now, params: {} },
    );
  fire(found.row.state);
  if (event !== 'cancel') {
    // The shared team rule: HR and the Executive decide for anyone; anyone else only for the
    // people whose manager is their own record, in post.
    await assertManagesEmployee(ctx, 'hr.attendance.manage', found.person.managerId, {
      message: 'the regularisation is outside the decider scope',
      reason: 'regularisation_outside_scope',
    });
  }
  const r = schema.regularisations;
  const [locked] = await ctx.tx
    .select({ state: r.state })
    .from(r)
    .where(eq(r.id, found.row.id))
    .limit(1)
    .for('update');
  if (!locked) {
    throw new DomainError('forbidden', 'the regularisation is outside the decider scope', {
      reason: 'regularisation_outside_scope',
    });
  }
  // Decided meanwhile: the move is checked again against the state it has now.
  const { to } = fire(locked.state);
  if (event === 'approve') await assertDayRunsForward(ctx, found);
  const [row] = await ctx.tx
    .update(r)
    .set({
      state: to,
      decidedBy: ctx.principal.id,
      decidedAt: ctx.now,
      decisionNote: note,
      updatedBy: ctx.principal.id,
    })
    .where(eq(r.id, found.row.id))
    .returning();
  if (!row) throw new DomainError('internal', 'regularisation update returned no row');
  ctx.audit({
    aggregateType: 'regularisation',
    aggregateId: row.id,
    entityId: row.entityId,
    before: audited(found.row),
    after: audited(row),
  });
  return row;
}

/** The request as decided, without the approver's note (`RegularisationDecidedDto`). */
const decidedAnswer = (row: RegularisationRow): RegularisationDecidedDto =>
  RegularisationDecidedDto.strip().parse(toDto(row));

/**
 * `hr.regularisation.approve`: the day takes the request's times from now on. Refused, with the
 * request still waiting, when the day would then end before it starts.
 */
export const approveRegularisation = defineCommand({
  name: 'hr.regularisation.approve',
  permission: 'hr.attendance.read',
  minScope: 'team',
  peopleOnly: true,
  input: RegularisationIdInput,
  output: RegularisationDecidedDto,
  auditFields: AUDIT_FIELDS,
  async handler(ctx, input) {
    return decidedAnswer(await decide(ctx, await findRequest(ctx, input.id), 'approve', null));
  },
});

/** `hr.regularisation.reject`: turns a waiting request down with a note; the day is untouched. */
export const rejectRegularisation = defineCommand({
  name: 'hr.regularisation.reject',
  permission: 'hr.attendance.read',
  minScope: 'team',
  peopleOnly: true,
  input: RejectRegularisationInput,
  output: RegularisationDecidedDto,
  auditFields: AUDIT_FIELDS,
  async handler(ctx, input) {
    return decidedAnswer(await decide(ctx, await findRequest(ctx, input.id), 'reject', input.note));
  },
});

/** `hr.regularisation.cancel`: the person who asked takes a waiting request back. */
export const cancelRegularisation = defineCommand({
  name: 'hr.regularisation.cancel',
  permission: 'hr.attendance.record',
  minScope: 'own',
  peopleOnly: true,
  input: RegularisationIdInput,
  output: RegularisationDto,
  auditFields: AUDIT_FIELDS,
  async handler(ctx, input) {
    return toDto(await decide(ctx, await findRequest(ctx, input.id), 'cancel', null));
  },
});
