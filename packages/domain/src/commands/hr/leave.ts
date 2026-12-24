import {
  AdjustLeaveInput,
  CancelLeaveInput,
  DecideLeaveInput,
  DomainError,
  hasGrant,
  LEAVE_REQUEST_MAX_DAYS,
  LeaveMovementDto,
  LeaveDecidedDto,
  LeaveRequestDto,
  LeaveWithdrawnDto,
  newId,
  RequestLeaveInput,
  WithdrawLeaveInput,
  type LeaveRequestState,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, isNull, or, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { assertManagesEmployee } from '../../hr/approver-scope';
import { isOnStaff } from '../../hr/on-staff';
import { isCalendarDate, spanDays } from '../../hr/leave-days';
import { mayTakeBackLeave } from '../../hr/leave-rights';
import { planLeaveWithdrawal, workingDaysOf } from '../../hr/leave-withdrawal';
import {
  daysValue,
  type LeaveRequestRow,
  toLeaveMovementDto,
  toLeaveRequestDto,
} from '../../hr/rows';
import { transition } from '../../state-machines/define-machine';
import {
  leaveRequestMachine,
  type LeaveRequestEvent,
} from '../../state-machines/machines/leave-request';

/**
 * Leave (docs/03-roadmap-appendix/phase5.md §5, PRD HR-02). A person asks for their own leave, HR
 * for anyone on the staff; an approver decides in their scope (the people they manage at team
 * scope, the company, every company), never on their own leave and never on a request they typed
 * for someone else; an approval takes the days off the balance once, HR gives days back by
 * cancelling approved leave, and a balance is only ever its movements. No leave rule is filled in
 * for the client: a request is not held against the balance, which the approver sees.
 */

const REQUEST_AUDIT_FIELDS = ['fromDate', 'toDate', 'leaveDays', 'note', 'state'] as const;
const DECISION_AUDIT_FIELDS = ['state', 'leaveDays', 'decisionNoteGiven'] as const;

/**
 * What the approver writes about somebody's leave can be about their health. The words stay on the
 * request, for whoever reads it; the trail, which more people read, says only that a note was given.
 */
const withoutDecisionNote = ({ id }: { id: string }) => ({ id });

function auditedRequest(row: LeaveRequestRow) {
  return {
    employeeId: row.employeeId,
    leaveTypeId: row.leaveTypeId,
    fromDate: row.fromDate,
    toDate: row.toDate,
    leaveDays: Number(row.days),
    note: row.note,
    state: row.state,
  };
}

/** `hr.leave.request`: leave of one type over a span of days. */
export const requestLeave = defineCommand({
  name: 'hr.leave.request',
  permission: 'hr.leave.request',
  minScope: 'own',
  peopleOnly: true,
  input: RequestLeaveInput,
  output: LeaveRequestDto,
  auditFields: REQUEST_AUDIT_FIELDS,
  constraintReasons: { leave_requests_no_overlap: 'leave_overlaps' },
  async handler(ctx, input) {
    const e = schema.employees;
    const [employee] = await ctx.tx.select().from(e).where(eq(e.id, input.employeeId)).limit(1);
    if (!employee) {
      throw new DomainError('not_found', `employee ${input.employeeId} is not readable`, {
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
    if (!isOnStaff(employee.leftOn, ctx.now)) {
      throw new DomainError('conflict', `employee ${employee.id} has left`, {
        reason: 'employee_inactive',
      });
    }
    transition(
      leaveRequestMachine,
      {
        state: null,
        employeeUserId: employee.userId,
        askedByCaller: true,
        soleApprover: false,
        mayTakeBack: true,
      },
      'request',
      { actor: { kind: 'principal', principal: ctx.principal }, now: ctx.now, params: {} },
    );
    if (!isCalendarDate(input.fromDate) || !isCalendarDate(input.toDate)) {
      throw new DomainError('validation_failed', 'not a calendar date', {
        reason: 'leave_dates_invalid',
      });
    }
    const span = spanDays(input.fromDate, input.toDate);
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
    const t = schema.leaveTypes;
    const [type] = await ctx.tx
      .select({ id: t.id })
      .from(t)
      .where(
        and(
          eq(t.id, input.leaveTypeId),
          isNull(t.archivedAt),
          or(isNull(t.entityId), eq(t.entityId, employee.entityId)),
        ),
      )
      .limit(1);
    if (!type) {
      throw new DomainError('validation_failed', `leave type ${input.leaveTypeId} is not offered`, {
        reason: 'leave_type_missing',
      });
    }
    const days = await workingDaysOf(ctx.tx, employee, input.fromDate, input.toDate);
    if (days === 0) {
      throw new DomainError('validation_failed', 'the span holds no working day', {
        reason: 'leave_no_working_days',
      });
    }
    const [row] = await ctx.tx
      .insert(schema.leaveRequests)
      .values({
        id: newId(),
        entityId: employee.entityId,
        employeeId: employee.id,
        leaveTypeId: input.leaveTypeId,
        fromDate: input.fromDate,
        toDate: input.toDate,
        days: daysValue(days),
        note: input.note,
        requestedBy: ctx.principal.id,
      })
      .returning();
    if (!row) throw new DomainError('internal', 'leave request insert returned no row');
    ctx.audit({
      aggregateType: 'leave_request',
      aggregateId: row.id,
      entityId: row.entityId,
      before: null,
      after: auditedRequest(row),
    });
    return toLeaveRequestDto(row);
  },
});

interface LockedRequest {
  row: LeaveRequestRow;
  employeeUserId: string | null;
  managerId: string | null;
}

/** The request with its employee's sign-in and manager, locked for a decision. */
async function lockRequest(ctx: CommandContext, id: string): Promise<LockedRequest> {
  const r = schema.leaveRequests;
  const [row] = await ctx.tx.select().from(r).where(eq(r.id, id)).limit(1).for('update');
  if (!row) {
    throw new DomainError('not_found', `leave request ${id} is not readable`, {
      reason: 'leave_request_missing',
    });
  }
  if (!ctx.entityIds.includes(row.entityId)) {
    throw new DomainError('forbidden', 'company outside the request scope', {
      reason: 'config_company_scope',
    });
  }
  const e = schema.employees;
  const [employee] = await ctx.tx
    .select({ userId: e.userId, managerId: e.managerId })
    .from(e)
    .where(eq(e.id, row.employeeId))
    .limit(1);
  return { row, employeeUserId: employee?.userId ?? null, managerId: employee?.managerId ?? null };
}

/**
 * An approver at team scope decides only for the people they manage: the employee's manager is
 * the caller's own record, in post (the shared rule, `assertManagesEmployee()`).
 */
async function assertApproverScope(ctx: CommandContext, locked: LockedRequest): Promise<void> {
  await assertManagesEmployee(ctx, 'hr.leave.approve', locked.managerId, {
    message: 'the leave is outside the approver scope',
    reason: 'leave_outside_scope',
  });
}

/** Where an event takes the locked request, by the machine and its guards. */
function fire(
  ctx: CommandContext,
  locked: LockedRequest,
  event: Exclude<LeaveRequestEvent, 'request'>,
  soleApprover = false,
): LeaveRequestState {
  return transition(
    leaveRequestMachine,
    {
      state: locked.row.state as LeaveRequestState,
      employeeUserId: locked.employeeUserId,
      askedByCaller: locked.row.requestedBy === ctx.principal.id,
      soleApprover,
      mayTakeBack: mayTakeBackLeave(ctx.principal, {
        requestedBy: locked.row.requestedBy,
        employeeUserId: locked.employeeUserId,
      }),
    },
    event,
    { actor: { kind: 'principal', principal: ctx.principal }, now: ctx.now, params: {} },
  ).to;
}

/** Fires a decision on a locked request and writes it. */
async function decide(
  ctx: CommandContext,
  locked: LockedRequest,
  event: 'approve' | 'reject' | 'cancel',
  note: string | null,
  soleApprover = false,
): Promise<LeaveRequestRow> {
  const to = fire(ctx, locked, event, soleApprover);
  if (event !== 'cancel') await assertApproverScope(ctx, locked);
  const r = schema.leaveRequests;
  const [row] = await ctx.tx
    .update(r)
    .set({
      state: to,
      decidedBy: ctx.principal.id,
      decidedAt: ctx.now,
      decisionNote: note,
      updatedBy: ctx.principal.id,
    })
    .where(eq(r.id, locked.row.id))
    .returning();
  if (!row) throw new DomainError('internal', 'leave request update returned no row');
  ctx.audit({
    aggregateType: 'leave_request',
    aggregateId: row.id,
    entityId: row.entityId,
    before: { state: locked.row.state, leaveDays: Number(locked.row.days) },
    after: {
      state: row.state,
      leaveDays: Number(row.days),
      ...(row.decisionNote === null ? {} : { decisionNoteGiven: true }),
      // An Executive approved a request they typed themselves, as nobody else there could.
      ...(soleApprover ? { onlyApprover: true } : {}),
    },
  });
  return row;
}

/**
 * Whether the caller typed the request and may still approve it: an Executive with nobody else in
 * the company who could (`app.leave_sole_approver()`, since only an admin reads other people's
 * roles). Asked only of a request the caller typed.
 */
async function isSoleApprover(ctx: CommandContext, row: LeaveRequestRow): Promise<boolean> {
  if (row.requestedBy !== ctx.principal.id) return false;
  const [answer] = (await ctx.tx.execute(
    sql`select app.leave_sole_approver(${row.id}::uuid) as sole`,
  )) as unknown as { sole: boolean }[];
  return answer?.sole === true;
}

/** The answer to a decision, without the approver's note: it is kept (`idempotency_keys`). */
const decidedAnswer = (row: LeaveRequestRow): LeaveDecidedDto =>
  LeaveDecidedDto.strip().parse(toLeaveRequestDto(row));

/**
 * `hr.leave.approve`: approves a waiting request and takes its days off the balance, once. Whoever
 * typed a request for someone else does not approve it: a second person does. The
 * `hr.leave.approved` event puts the approved days on the visit schedule as the person's time away
 * (`projects.unavailability.record_leave`).
 */
export const approveLeave = defineCommand({
  name: 'hr.leave.approve',
  permission: 'hr.leave.approve',
  minScope: 'team',
  peopleOnly: true,
  input: DecideLeaveInput,
  output: LeaveDecidedDto,
  auditFields: [...DECISION_AUDIT_FIELDS, 'movementKind', 'onlyApprover'],
  auditInput: withoutDecisionNote,
  constraintReasons: { leave_balances_use_unique: 'leave_request_decided' },
  async handler(ctx, input) {
    const locked = await lockRequest(ctx, input.id);
    const soleApprover = await isSoleApprover(ctx, locked.row);
    const row = await decide(ctx, locked, 'approve', input.note, soleApprover);
    const [movement] = await ctx.tx
      .insert(schema.leaveBalances)
      .values({
        id: newId(),
        entityId: row.entityId,
        employeeId: row.employeeId,
        leaveTypeId: row.leaveTypeId,
        kind: 'use',
        days: daysValue(-Number(row.days)),
        leaveRequestId: row.id,
        createdBy: ctx.principal.id,
      })
      .returning();
    if (!movement) throw new DomainError('internal', 'leave movement insert returned no row');
    ctx.audit({
      aggregateType: 'leave_balance',
      aggregateId: movement.id,
      entityId: movement.entityId,
      before: null,
      after: {
        employeeId: movement.employeeId,
        leaveTypeId: movement.leaveTypeId,
        movementKind: movement.kind,
        leaveDays: Number(movement.days),
      },
    });
    ctx.emit({
      type: 'hr.leave.approved',
      entityId: row.entityId,
      aggregateType: 'leave_request',
      aggregateId: row.id,
      payload: {
        leaveRequestId: row.id,
        employeeId: row.employeeId,
        fromDate: row.fromDate,
        toDate: row.toDate,
      },
    });
    return decidedAnswer(row);
  },
});

/** `hr.leave.reject`: turns down a waiting request; the balance is untouched. */
export const rejectLeave = defineCommand({
  name: 'hr.leave.reject',
  permission: 'hr.leave.approve',
  minScope: 'team',
  peopleOnly: true,
  input: DecideLeaveInput,
  output: LeaveDecidedDto,
  auditFields: DECISION_AUDIT_FIELDS,
  auditInput: withoutDecisionNote,
  async handler(ctx, input) {
    const locked = await lockRequest(ctx, input.id);
    return decidedAnswer(await decide(ctx, locked, 'reject', input.note));
  },
});

/**
 * `hr.leave.cancel`: a waiting request is taken back, by the person who asked or whose leave it is;
 * one somebody else asked for the person, by any HR Admin or Executive.
 */
export const cancelLeave = defineCommand({
  name: 'hr.leave.cancel',
  permission: 'hr.leave.request',
  minScope: 'own',
  peopleOnly: true,
  input: CancelLeaveInput,
  output: LeaveRequestDto,
  auditFields: ['state', 'leaveDays'],
  async handler(ctx, input) {
    const locked = await lockRequest(ctx, input.id);
    return toLeaveRequestDto(await decide(ctx, locked, 'cancel', null));
  },
});

/**
 * `hr.leave.withdraw`: HR cancels approved leave, whole or its days after a last day kept, on any
 * day, one gone by too; never their own. The approval stays as it was made; the days cancelled go
 * back to the balance as one `return` movement; and `hr.leave.changed` brings the person's time
 * away on the visit schedule in line. Attendance follows at its next read. A salary sheet already
 * made never changes: the answer names its months, and HR makes the next version. No visit is
 * moved back.
 */
export const withdrawLeave = defineCommand({
  name: 'hr.leave.withdraw',
  permission: 'hr.employee.write',
  minScope: 'all',
  peopleOnly: true,
  input: WithdrawLeaveInput,
  output: LeaveWithdrawnDto,
  auditFields: ['state', 'toDate', 'leaveDays', 'cancelReasonGiven', 'movementKind'],
  // Why somebody's leave ended can be about their health. The words stay on the leave, for whoever
  // reads it; the trail, which more people read, says only that a reason was given.
  auditInput: ({ id, lastDayKept, seenToDate, seenDaysKept }) => ({
    id,
    lastDayKept,
    seenToDate,
    seenDaysKept,
  }),
  constraintReasons: { leave_balances_return_sum: 'leave_changed' },
  async handler(ctx, input) {
    const locked = await lockRequest(ctx, input.id);
    const before = locked.row;
    const to = fire(ctx, locked, input.lastDayKept === null ? 'withdraw' : 'shorten');
    if (before.toDate !== input.seenToDate) {
      throw new DomainError('conflict', 'the leave ends on another day than the caller saw', {
        reason: 'leave_changed',
      });
    }
    const outcome = await planLeaveWithdrawal(ctx, before, input.lastDayKept, ctx.now);
    if (input.seenDaysKept !== null && input.seenDaysKept !== outcome.daysKept) {
      throw new DomainError('conflict', 'the days that stay leave are not those the caller saw', {
        reason: 'leave_changed',
      });
    }
    const r = schema.leaveRequests;
    const [row] = await ctx.tx
      .update(r)
      .set({
        state: to,
        toDate: input.lastDayKept ?? before.toDate,
        // Leave cancelled whole keeps its days, as the record of what was approved.
        ...(input.lastDayKept === null ? {} : { days: daysValue(outcome.daysKept) }),
        withdrawnBy: ctx.principal.id,
        withdrawnAt: ctx.now,
        withdrawReason: input.reason,
        approvedToDate: before.approvedToDate ?? before.toDate,
        updatedBy: ctx.principal.id,
      })
      .where(eq(r.id, before.id))
      .returning();
    if (!row) throw new DomainError('internal', 'leave request update returned no row');
    ctx.audit({
      aggregateType: 'leave_request',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { state: before.state, toDate: before.toDate, leaveDays: Number(before.days) },
      after: {
        state: row.state,
        toDate: row.toDate,
        leaveDays: Number(row.days),
        cancelReasonGiven: true,
      },
    });
    // Only days off were cancelled: the leave is shorter, and the balance has nothing to take back.
    if (outcome.daysReturned > 0) {
      const [movement] = await ctx.tx
        .insert(schema.leaveBalances)
        .values({
          id: newId(),
          entityId: row.entityId,
          employeeId: row.employeeId,
          leaveTypeId: row.leaveTypeId,
          kind: 'return',
          days: daysValue(outcome.daysReturned),
          leaveRequestId: row.id,
          reason: input.reason,
          createdBy: ctx.principal.id,
        })
        .returning();
      if (!movement) throw new DomainError('internal', 'leave movement insert returned no row');
      ctx.audit({
        aggregateType: 'leave_balance',
        aggregateId: movement.id,
        entityId: movement.entityId,
        before: null,
        after: {
          employeeId: movement.employeeId,
          leaveTypeId: movement.leaveTypeId,
          movementKind: movement.kind,
          leaveDays: Number(movement.days),
        },
      });
    }
    ctx.emit({
      type: 'hr.leave.changed',
      entityId: row.entityId,
      aggregateType: 'leave_request',
      aggregateId: row.id,
      payload: { leaveRequestId: row.id, employeeId: row.employeeId },
    });
    // Without the reason and the approver's note: the answer is kept for a repeated press (`idempotency_keys`).
    const request = LeaveWithdrawnDto.shape.request.strip().parse(toLeaveRequestDto(row));
    return { ...outcome, request };
  },
});

/** `hr.leave.adjust`: HR grants days of a leave type, or corrects a balance, with a reason. */
export const adjustLeave = defineCommand({
  name: 'hr.leave.adjust',
  permission: 'hr.employee.write',
  minScope: 'all',
  peopleOnly: true,
  input: AdjustLeaveInput,
  output: LeaveMovementDto,
  auditFields: ['movementKind', 'leaveDays', 'adjustReason'],
  async handler(ctx, input) {
    const e = schema.employees;
    const [employee] = await ctx.tx
      .select({ id: e.id, entityId: e.entityId })
      .from(e)
      .where(eq(e.id, input.employeeId))
      .limit(1);
    if (!employee) {
      throw new DomainError('not_found', `employee ${input.employeeId} is not readable`, {
        reason: 'employee_missing',
      });
    }
    if (!ctx.entityIds.includes(employee.entityId)) {
      throw new DomainError('forbidden', 'company outside the request scope', {
        reason: 'config_company_scope',
      });
    }
    const t = schema.leaveTypes;
    const [type] = await ctx.tx
      .select({ id: t.id })
      .from(t)
      .where(
        and(eq(t.id, input.leaveTypeId), or(isNull(t.entityId), eq(t.entityId, employee.entityId))),
      )
      .limit(1);
    if (!type) {
      throw new DomainError('validation_failed', `leave type ${input.leaveTypeId} is not offered`, {
        reason: 'leave_type_missing',
      });
    }
    const [row] = await ctx.tx
      .insert(schema.leaveBalances)
      .values({
        id: newId(),
        entityId: employee.entityId,
        employeeId: employee.id,
        leaveTypeId: type.id,
        kind: input.kind,
        days: daysValue(input.days),
        reason: input.reason,
        createdBy: ctx.principal.id,
      })
      .returning();
    if (!row) throw new DomainError('internal', 'leave movement insert returned no row');
    ctx.audit({
      aggregateType: 'leave_balance',
      aggregateId: row.id,
      entityId: row.entityId,
      before: null,
      after: {
        employeeId: row.employeeId,
        leaveTypeId: row.leaveTypeId,
        movementKind: row.kind,
        leaveDays: Number(row.days),
        adjustReason: row.reason,
      },
    });
    return toLeaveMovementDto(row);
  },
});
