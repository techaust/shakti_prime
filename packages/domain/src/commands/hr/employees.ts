import {
  CancelLeavingInput,
  CreateEmployeeInput,
  DeactivateEmployeeInput,
  DomainError,
  EmployeeDto,
  EmployeeFormFacts,
  newId,
  ReinstateEmployeeInput,
  UpdateEmployeeInput,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, isNull, or, sql } from 'drizzle-orm';
import { assertAsRead, lastChangeOf } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { isOnStaff, onStaffSql } from '../../hr/on-staff';
import { type EmployeeRow, toEmployeeDto } from '../../hr/rows';
import { istCalendarDate } from '../../numbering/financial-year';
import { lastDayVisitsChanged } from '../../projects/visit-people';
import { assertVisitsAsRead } from '../../projects/visits-in-the-way';
import { lockSignInChanges } from '../admin/shared';
import { lockPeople } from '../projects/schedule-shared';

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
 * (the brief's "no phone digits in values"). What the form was opened with (`seen`) holds the
 * number too, so it is left out whole.
 */
function auditedInput<I extends { phone: string | null }>({ phone, ...rest }: I) {
  return { ...rest, phoneOnRecord: phone !== null, seen: undefined };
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

/**
 * A person who left does not put their own sign-in back on a staff list, by any of the ways there
 * are: while it is open, a record of theirs that ended is what the Executives are told by.
 */
function ownReturn(): DomainError {
  return new DomainError('forbidden', 'a person who left does not put themselves back', {
    reason: 'employee_own_return',
  });
}

function isOwn(ctx: CommandContext, row: EmployeeRow): boolean {
  return row.userId === ctx.principal.id || row.formerUserId === ctx.principal.id;
}

/**
 * Whether a staff record of the caller's own has a last day on it, one their sign-in was taken off
 * included: through a definer, since the request shows its own companies' records alone.
 */
async function callerHasLeft(ctx: CommandContext): Promise<boolean> {
  const [row] = (await ctx.tx.execute(sql`select app.caller_has_left() as "left"`)) as unknown as {
    left: boolean;
  }[];
  return row?.left !== false;
}

/** A sign-in may be linked only to a person holding a role in the company. */
async function checkSignIn(ctx: CommandContext, userId: string, entityId: number): Promise<void> {
  if (userId === ctx.principal.id && (await callerHasLeft(ctx))) throw ownReturn();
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
      .select({ managerId: e.managerId, entityId: e.entityId, active: onStaffSql(e.leftOn) })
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
    return toEmployeeDto(row, ctx.now);
  },
});

/** What a record keeps of the sign-in taken off it: nothing once it is that person's again. */
function formerSignIn(ctx: CommandContext, before: EmployeeRow, userId: string | null) {
  if (userId === before.userId) return {};
  if (before.userId !== null) {
    return { formerUserId: before.userId, formerUserOn: istCalendarDate(ctx.now) };
  }
  return userId === before.formerUserId ? { formerUserId: null, formerUserOn: null } : {};
}

/**
 * `hr.employee.update`: every field HR keeps, of a person still on the staff, held to what the
 * form was opened with, since it writes them all. A sign-in linked,
 * corrected or taken away moves the person's approved leave on the visit schedule
 * (`hr.employee.sign_in_changed`). The record keeps whose sign-in was taken off it last, and when:
 * if it ends within 30 days the Executives are told of that person too (`app.left_staff()`).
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
    if (!isOnStaff(before.leftOn, ctx.now)) {
      throw new DomainError('conflict', `employee ${input.id} has left`, {
        reason: 'employee_inactive',
      });
    }
    // Every fact is of this one row, whose lock is taken: no second read is needed.
    await assertAsRead(ctx, {
      seen: input.seen,
      now: before,
      dto: EmployeeFormFacts,
      by: lastChangeOf([before]),
    });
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
    // A last day still to come stays after the day they joined, as when it was given.
    if (before.leftOn !== null && before.leftOn < input.joinedOn) {
      throw new DomainError('validation_failed', 'left before joining', {
        reason: 'employee_left_before_joining',
      });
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
    const [row] = await ctx.tx
      .update(schema.employees)
      .set({
        userId: input.userId,
        ...formerSignIn(ctx, before, input.userId),
        name: input.name,
        phone: input.phone,
        managerId: input.managerId,
        shiftId: input.shiftId,
        office: input.office,
        joinedOn: input.joinedOn,
        updatedBy: ctx.principal.id,
      })
      .where(eq(schema.employees.id, before.id))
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
    return toEmployeeDto(row, ctx.now);
  },
});

/**
 * `hr.employee.deactivate`: the person's last day; their record and leave history stay. Until that
 * day is over in India they are on the staff list and work as before, and it may be given another
 * day, never by themselves; from the day after, by the date alone, they are not. Their sign-in stays
 * open, which HR does not close: `hr.employee.left` has the Executives of the company told once the
 * last day has come, while the person can still sign in. The visits after that day are named in the
 * question first and sent back with it (`seen`); they stay, and wait on the schedule for somebody
 * else to go.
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
    if (!isOnStaff(before.leftOn, ctx.now)) {
      throw new DomainError('conflict', `employee ${input.id} has already left`, {
        reason: 'employee_inactive',
      });
    }
    if (before.leftOn !== null && isOwn(ctx, before)) throw ownReturn();
    if (input.leftOn < before.joinedOn) {
      throw new DomainError('validation_failed', 'left before joining', {
        reason: 'employee_left_before_joining',
      });
    }
    if (before.userId !== null) {
      // Whoever books them a visit at this moment waits, and is then told of the last day.
      await lockPeople(ctx.tx, [before.userId]);
      await assertVisitsAsRead(
        ctx,
        { by: 'last_day', employeeId: before.id, day: input.leftOn },
        input.seen,
        'visits_after_last_day',
      );
    }
    const [row] = await ctx.tx
      .update(schema.employees)
      .set({ active: false, leftOn: input.leftOn, updatedBy: ctx.principal.id })
      .where(eq(schema.employees.id, before.id))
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
    // The earlier of the two days: a later one gives visits back.
    const earlier = [before.leftOn, input.leftOn].flatMap((day) => day ?? []).sort()[0];
    await lastDayVisitsChanged(ctx, row, earlier ?? input.leftOn);
    return toEmployeeDto(row, ctx.now);
  },
});

/**
 * `hr.employee.reinstate`: a person marked as left goes back on the staff list, a slip of HR's or
 * somebody who returns: the same record, from a day after their last one and not still to come, with
 * the reason in the trail. A last day not over yet is taken back by `hr.employee.leaving.cancel`.
 * Leave and incentives of the days between stay as they are, and nothing the leaving ended comes back
 * by itself: a sign-in closed meanwhile is an Executive's to open.
 * It takes the lock of every change of a sign-in first, so the night's closing and a person put back
 * never pass each other. Nobody puts themselves back.
 */
export const reinstateEmployee = defineCommand({
  name: 'hr.employee.reinstate',
  permission: 'hr.employee.write',
  minScope: 'all',
  peopleOnly: true,
  input: ReinstateEmployeeInput,
  output: EmployeeDto,
  auditFields: [...EMPLOYEE_AUDIT_FIELDS, 'backFrom', 'reason'],
  async handler(ctx, input) {
    await lockSignInChanges(ctx);
    const before = await lockEmployee(ctx, input.id);
    if (isOnStaff(before.leftOn, ctx.now) || before.leftOn === null) {
      throw new DomainError('conflict', `employee ${input.id} is on the staff list`, {
        reason: 'employee_on_staff',
      });
    }
    if (isOwn(ctx, before)) throw ownReturn();
    if (input.backFrom <= before.leftOn) {
      throw new DomainError('validation_failed', 'back before the last day', {
        reason: 'employee_back_before_leaving',
        issues: [{ path: 'backFrom' }],
      });
    }
    if (input.backFrom > istCalendarDate(ctx.now)) {
      throw new DomainError('validation_failed', 'back on a day still to come', {
        reason: 'employee_back_ahead',
        issues: [{ path: 'backFrom' }],
      });
    }
    const [row] = await ctx.tx
      .update(schema.employees)
      .set({ active: true, leftOn: null, updatedBy: ctx.principal.id })
      .where(eq(schema.employees.id, before.id))
      .returning();
    if (!row) throw new DomainError('internal', 'employee update returned no row');
    ctx.audit({
      aggregateType: 'employee',
      aggregateId: row.id,
      entityId: row.entityId,
      before: audited(before),
      after: { ...audited(row), backFrom: input.backFrom, reason: input.reason },
    });
    ctx.emit({
      type: 'hr.employee.reinstated',
      entityId: row.entityId,
      aggregateType: 'employee',
      aggregateId: row.id,
      payload: { employeeId: row.id },
    });
    await lastDayVisitsChanged(ctx, row, before.leftOn);
    return toEmployeeDto(row, ctx.now);
  },
});

/**
 * `hr.employee.leaving.cancel`: a last day that is not over yet is taken back, and the person stays
 * on the staff list as if it had never been set. Once it is over, `hr.employee.reinstate` puts them
 * back. It takes the lock of every change of a sign-in first, as that does, and nobody takes back
 * their own.
 */
export const cancelLeaving = defineCommand({
  name: 'hr.employee.leaving.cancel',
  permission: 'hr.employee.write',
  minScope: 'all',
  peopleOnly: true,
  input: CancelLeavingInput,
  output: EmployeeDto,
  auditFields: EMPLOYEE_AUDIT_FIELDS,
  async handler(ctx, input) {
    await lockSignInChanges(ctx);
    const before = await lockEmployee(ctx, input.id);
    if (before.leftOn === null) {
      throw new DomainError('conflict', `employee ${input.id} has no last day`, {
        reason: 'employee_on_staff',
      });
    }
    if (!isOnStaff(before.leftOn, ctx.now)) {
      throw new DomainError('conflict', `employee ${input.id} has already left`, {
        reason: 'employee_leaving_over',
      });
    }
    if (isOwn(ctx, before)) throw ownReturn();
    const [row] = await ctx.tx
      .update(schema.employees)
      .set({ active: true, leftOn: null, updatedBy: ctx.principal.id })
      .where(eq(schema.employees.id, before.id))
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
      type: 'hr.employee.reinstated',
      entityId: row.entityId,
      aggregateType: 'employee',
      aggregateId: row.id,
      payload: { employeeId: row.id },
    });
    await lastDayVisitsChanged(ctx, row, before.leftOn);
    return toEmployeeDto(row, ctx.now);
  },
});
