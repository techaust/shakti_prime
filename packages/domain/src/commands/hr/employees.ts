import {
  CreateEmployeeInput,
  DeactivateEmployeeInput,
  DomainError,
  EmployeeDto,
  newId,
  ReinstateEmployeeDto,
  ReinstateEmployeeInput,
  UpdateEmployeeInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, asc, eq, gt, isNotNull, isNull, or, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { type EmployeeRow, toEmployeeDto } from '../../hr/rows';
import { istCalendarDate } from '../../numbering/financial-year';
import { addDays } from '../../projects/schedule';

/**
 * The employee directory (docs/03-roadmap-appendix/phase5.md §5, PRD HR-01): HR (and the
 * Executive) keep one record per person and company, with or without a sign-in. People only;
 * the phone never reaches the audit trail, only whether one is on record.
 */

/** Every field an employee's audit rows may carry. */
const EMPLOYEE_AUDIT_FIELDS = [
  'employeeName',
  'phoneOnRecord',
  'office',
  'joinedOn',
  'active',
  'leftOn',
] as const;

function audited(row: EmployeeRow) {
  return {
    employeeName: row.name,
    phoneOnRecord: row.phone !== null,
    managerId: row.managerId,
    shiftId: row.shiftId,
    userId: row.userId,
    office: row.office,
    joinedOn: row.joinedOn,
    active: row.active,
    leftOn: row.leftOn,
  };
}

/**
 * Serialises the manager changes of one company for the rest of the transaction, so two people
 * setting each other's manager at once cannot both pass the loop check (review finding 6).
 */
async function lockManagerChain(ctx: CommandContext, entityId: number): Promise<void> {
  await ctx.tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`hr.employee.manager:${String(entityId)}`}, 0))`,
  );
}

/**
 * What the audit row keeps of an employee's input: whether a phone was given, never its digits
 * (the brief's "no phone digits in values").
 */
function auditedInput<I extends { phone: string | null }>({ phone, ...rest }: I) {
  return { ...rest, phoneOnRecord: phone !== null };
}

/** The employee, locked for a change, or `employee_missing`. */
async function lockEmployee(ctx: CommandContext, id: string): Promise<EmployeeRow> {
  const [row] = await ctx.tx
    .select()
    .from(schema.employees)
    .where(eq(schema.employees.id, id))
    .limit(1)
    .for('update');
  if (!row) {
    throw new DomainError('not_found', `employee ${id} is not readable`, {
      reason: 'employee_missing',
    });
  }
  return row;
}

/** A sign-in may be linked only to a person holding a role in the company. */
async function checkSignIn(ctx: CommandContext, userId: string, entityId: number): Promise<void> {
  const uer = schema.userEntityRoles;
  const [role] = await ctx.tx
    .select({ id: uer.id })
    .from(uer)
    .where(and(eq(uer.userId, userId), eq(uer.entityId, entityId)))
    .limit(1);
  if (!role) {
    throw new DomainError('validation_failed', 'the person has no role in the company', {
      reason: 'employee_user_not_in_company',
    });
  }
}

/** A shift of the company or of the group, in use. */
async function checkShift(ctx: CommandContext, shiftId: string, entityId: number): Promise<void> {
  const s = schema.shifts;
  const [shift] = await ctx.tx
    .select({ id: s.id })
    .from(s)
    .where(
      and(
        eq(s.id, shiftId),
        isNull(s.archivedAt),
        or(isNull(s.entityId), eq(s.entityId, entityId)),
      ),
    )
    .limit(1);
  if (!shift) {
    throw new DomainError('validation_failed', `shift ${shiftId} is not one of the company's`, {
      reason: 'employee_shift_missing',
    });
  }
}

/**
 * A manager on the staff of the same company, in post, who is not the person themselves and does
 * not report to them, however far up.
 */
async function checkManager(
  ctx: CommandContext,
  managerId: string,
  entityId: number,
  employeeId: string,
): Promise<void> {
  const e = schema.employees;
  const seen = new Set<string>([employeeId]);
  let next: string | null = managerId;
  let first = true;
  while (next !== null) {
    if (seen.has(next)) {
      throw new DomainError('validation_failed', 'the manager reports to the person', {
        reason: 'employee_manager_cycle',
      });
    }
    seen.add(next);
    const [row] = await ctx.tx
      .select({ managerId: e.managerId, entityId: e.entityId, active: e.active })
      .from(e)
      .where(eq(e.id, next))
      .limit(1);
    if (first && !(row?.entityId === entityId && row.active)) {
      throw new DomainError('validation_failed', `manager ${managerId} is not on the staff`, {
        reason: 'employee_manager_missing',
      });
    }
    first = false;
    next = row?.managerId ?? null;
  }
}

/** `hr.employee.create`: a person on the staff of one company. */
export const createEmployee = defineCommand({
  name: 'hr.employee.create',
  permission: 'hr.employee.write',
  minScope: 'all',
  peopleOnly: true,
  input: CreateEmployeeInput,
  output: EmployeeDto,
  auditFields: EMPLOYEE_AUDIT_FIELDS,
  auditInput: auditedInput,
  constraintReasons: { employees_user_entity_unique: 'employee_user_taken' },
  async handler(ctx, input) {
    if (!ctx.entityIds.includes(input.entityId)) {
      throw new DomainError('forbidden', 'company outside the request scope', {
        reason: 'config_company_scope',
      });
    }
    const id = newId();
    if (input.userId !== null) await checkSignIn(ctx, input.userId, input.entityId);
    if (input.shiftId !== null) await checkShift(ctx, input.shiftId, input.entityId);
    if (input.managerId !== null) {
      await lockManagerChain(ctx, input.entityId);
      await checkManager(ctx, input.managerId, input.entityId, id);
    }
    const [row] = await ctx.tx
      .insert(schema.employees)
      .values({
        id,
        entityId: input.entityId,
        userId: input.userId,
        name: input.name,
        phone: input.phone,
        managerId: input.managerId,
        shiftId: input.shiftId,
        office: input.office,
        joinedOn: input.joinedOn,
        createdBy: ctx.principal.id,
      })
      .returning();
    if (!row) throw new DomainError('internal', 'employee insert returned no row');
    ctx.audit({
      aggregateType: 'employee',
      aggregateId: row.id,
      entityId: row.entityId,
      before: null,
      after: audited(row),
    });
    return toEmployeeDto(row);
  },
});

/**
 * `hr.employee.update`: every field HR keeps, of a person still on the staff. A sign-in linked,
 * corrected or taken away moves the person's approved leave on the visit schedule
 * (`hr.employee.sign_in_changed`). The record keeps a sign-in taken off it and the day: whoever
 * leaves within 30 days of it is told of as if it were still linked.
 */
export const updateEmployee = defineCommand({
  name: 'hr.employee.update',
  permission: 'hr.employee.write',
  minScope: 'all',
  peopleOnly: true,
  input: UpdateEmployeeInput,
  output: EmployeeDto,
  auditFields: EMPLOYEE_AUDIT_FIELDS,
  auditInput: auditedInput,
  constraintReasons: { employees_user_entity_unique: 'employee_user_taken' },
  async handler(ctx, input) {
    const before = await lockEmployee(ctx, input.id);
    if (!before.active) {
      throw new DomainError('conflict', `employee ${input.id} has left`, {
        reason: 'employee_inactive',
      });
    }
    // Unlinking one's own sign-in would make one's own leave look like that of staff with no
    // sign-in, which one could then approve oneself (review finding 4).
    if (input.userId !== before.userId && before.userId === ctx.principal.id) {
      throw new DomainError(
        'forbidden',
        'a person does not change the sign-in of their own record',
        {
          reason: 'employee_own_sign_in',
        },
      );
    }
    if (input.userId !== null && input.userId !== before.userId) {
      await checkSignIn(ctx, input.userId, before.entityId);
    }
    if (input.shiftId !== null && input.shiftId !== before.shiftId) {
      await checkShift(ctx, input.shiftId, before.entityId);
    }
    // A manager kept as it was is not checked again: one who has since left stays until HR
    // chooses another (review finding 1).
    if (input.managerId !== null && input.managerId !== before.managerId) {
      await lockManagerChain(ctx, before.entityId);
      await checkManager(ctx, input.managerId, before.entityId, before.id);
    }
    const e = schema.employees;
    const [row] = await ctx.tx
      .update(e)
      .set({
        userId: input.userId,
        ...(input.userId === before.userId
          ? {}
          : {
              unlinkedUserIds: sql`array_remove(array_append(array_remove(${e.unlinkedUserIds}, ${before.userId}::uuid), ${before.userId}::uuid), ${input.userId}::uuid)`,
              ...(before.userId === null ? {} : { unlinkedOn: istCalendarDate(ctx.now) }),
            }),
        name: input.name,
        phone: input.phone,
        managerId: input.managerId,
        shiftId: input.shiftId,
        office: input.office,
        joinedOn: input.joinedOn,
        updatedBy: ctx.principal.id,
      })
      .where(eq(e.id, before.id))
      .returning();
    if (!row) throw new DomainError('internal', 'employee update returned no row');
    ctx.audit({
      aggregateType: 'employee',
      aggregateId: row.id,
      entityId: row.entityId,
      before: audited(before),
      after: audited(row),
    });
    if (row.userId !== before.userId) {
      ctx.emit({
        type: 'hr.employee.sign_in_changed',
        entityId: row.entityId,
        aggregateType: 'employee',
        aggregateId: row.id,
        payload: { employeeId: row.id },
      });
    }
    return toEmployeeDto(row);
  },
});

/**
 * `hr.employee.deactivate`: the person left on a day; their record and leave history stay. Their
 * sign-in stays open, which HR does not close: `hr.employee.left` has the Executives of the company
 * told once the last day has come, while the person can still sign in.
 */
export const deactivateEmployee = defineCommand({
  name: 'hr.employee.deactivate',
  permission: 'hr.employee.write',
  minScope: 'all',
  peopleOnly: true,
  input: DeactivateEmployeeInput,
  output: EmployeeDto,
  auditFields: EMPLOYEE_AUDIT_FIELDS,
  async handler(ctx, input) {
    const before = await lockEmployee(ctx, input.id);
    if (!before.active) {
      throw new DomainError('conflict', `employee ${input.id} has already left`, {
        reason: 'employee_inactive',
      });
    }
    if (input.leftOn < before.joinedOn) {
      throw new DomainError('validation_failed', 'left before joining', {
        reason: 'employee_left_before_joining',
      });
    }
    const e = schema.employees;
    const [away] = await ctx.tx
      .select({ on: sql<boolean>`${e.awayDays} @> ${input.leftOn}::date` })
      .from(e)
      .where(eq(e.id, before.id));
    if (away?.on === true) {
      throw new DomainError('validation_failed', 'the person was not on the staff that day', {
        reason: 'employee_left_while_away',
      });
    }
    const [row] = await ctx.tx
      .update(e)
      .set({
        active: false,
        leftOn: input.leftOn,
        // Days away after this last day are days after they left, like any other.
        awayDays: sql`${e.awayDays} * datemultirange(daterange(null, ${input.leftOn}::date, '[]'))`,
        updatedBy: ctx.principal.id,
      })
      .where(eq(e.id, before.id))
      .returning();
    if (!row) throw new DomainError('internal', 'employee update returned no row');
    ctx.audit({
      aggregateType: 'employee',
      aggregateId: row.id,
      entityId: row.entityId,
      before: audited(before),
      after: audited(row),
    });
    ctx.emit({
      type: 'hr.employee.left',
      entityId: row.entityId,
      aggregateType: 'employee',
      aggregateId: row.id,
      payload: { employeeId: row.id },
    });
    return toEmployeeDto(row);
  },
});

/**
 * `hr.employee.reinstate`: a person marked as left by mistake, or who comes back, on the staff list
 * again from a day on, on the record they had. The days between stay days they were not on the
 * staff, in attendance and on the salary sheet, and nothing of them changes: not their leave, nor
 * their balance or incentives. Approved leave after the last day that was cancelled is named and
 * stays cancelled. The sign-in stays as it is, closed or open: only an Executive opens one, and the
 * answer says whether the person has to ask. Nobody takes themselves back, or whoever left with
 * HR's rights could put away what the Executives are told of them. The night's closing of sign-ins
 * holds the same record, so whichever comes second finds what the first did.
 */
export const reinstateEmployee = defineCommand({
  name: 'hr.employee.reinstate',
  permission: 'hr.employee.write',
  minScope: 'all',
  peopleOnly: true,
  input: ReinstateEmployeeInput,
  output: ReinstateEmployeeDto,
  auditFields: [...EMPLOYEE_AUDIT_FIELDS, 'backOn', 'reason'],
  async handler(ctx, input) {
    const before = await lockEmployee(ctx, input.id);
    if (before.leftOn === null) {
      throw new DomainError('conflict', `employee ${input.id} is on the staff list`, {
        reason: 'employee_on_staff',
      });
    }
    if (before.userId === ctx.principal.id) {
      throw new DomainError('forbidden', 'nobody takes themselves back on the staff list', {
        reason: 'employee_own_reinstate',
      });
    }
    const dayAfterLast = addDays(before.leftOn, 1);
    if (input.backOn < dayAfterLast) {
      throw new DomainError('validation_failed', 'back on or before the last day', {
        reason: 'employee_back_before_left',
      });
    }
    if (input.backOn > dayAfterLast && input.backOn > istCalendarDate(ctx.now)) {
      throw new DomainError('validation_failed', 'the first day back is still to come', {
        reason: 'employee_back_ahead',
      });
    }
    const e = schema.employees;
    const [row] = await ctx.tx
      .update(e)
      .set({
        active: true,
        leftOn: null,
        awayDays: sql`${e.awayDays} + datemultirange(daterange(${dayAfterLast}::date, ${input.backOn}::date))`,
        updatedBy: ctx.principal.id,
      })
      .where(eq(e.id, before.id))
      .returning();
    if (!row) throw new DomainError('internal', 'employee update returned no row');
    ctx.audit({
      aggregateType: 'employee',
      aggregateId: row.id,
      entityId: row.entityId,
      before: audited(before),
      after: { ...audited(row), backOn: input.backOn, reason: input.reason },
    });
    return {
      employee: toEmployeeDto(row),
      canSignIn: row.userId === null ? null : await canSignIn(ctx, row.id),
      leaveStillCancelled: await leaveCancelledAfter(ctx, row.id, before.leftOn),
    };
  },
});

async function canSignIn(ctx: CommandContext, employeeId: string): Promise<boolean> {
  const [row] = (await ctx.tx.execute(
    sql`select can_sign_in as yes from app.employee_sign_in(${employeeId}::uuid)`,
  )) as unknown as { yes: boolean }[];
  return row?.yes === true;
}

/** The days of approved leave after a last day that HR cancelled, the earliest first. */
async function leaveCancelledAfter(ctx: CommandContext, employeeId: string, lastDay: string) {
  const r = schema.leaveRequests;
  const t = schema.leaveTypes;
  const from = sql<string>`greatest(case when ${r.state} = 'cancelled' then ${r.fromDate} else ${r.toDate} + 1 end, ${lastDay}::date + 1)`;
  return ctx.tx
    .select({
      leaveTypeName: t.name,
      fromDate: sql<string>`${from}::text`,
      toDate: sql<string>`${r.approvedToDate}::text`,
    })
    .from(r)
    .innerJoin(t, eq(t.id, r.leaveTypeId))
    .where(
      and(eq(r.employeeId, employeeId), isNotNull(r.withdrawnAt), gt(r.approvedToDate, lastDay)),
    )
    .orderBy(asc(r.fromDate), asc(r.id));
}
