import {
  DomainError,
  LeftSignInFacts,
  ReactivateUserInput,
  SuspendUserInput,
  UserDto,
  type UserStatus,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { assertAsRead } from '../../command/as-read';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';
import { istCalendarDate } from '../../numbering/financial-year';
import { loadUserDto, peopleOnStaff } from '../../queries/admin/user-dto';
import {
  assertAnExecutiveRemains,
  assertUserInScope,
  lockExecutiveChanges,
  revokeUserSessions,
} from './shared';

/** The target's status, after checking it exists and lies inside the request scope. */
async function targetStatus(ctx: CommandContext, userId: string): Promise<string> {
  const [user] = await ctx.tx
    .select({ status: schema.users.status })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  if (!user) {
    throw new DomainError('not_found', 'user is not visible', { reason: 'user_missing' });
  }
  await assertUserInScope(ctx, userId);
  return user.status;
}

/** Whether a sign-in is closed: suspended, or closed because the person left (`offboarded`). */
const isClosed = (status: string) => status === 'suspended' || status === 'offboarded';

/** Whether the person has left: no company in use has them on its staff list any more. */
async function hasLeft(ctx: CommandContext, userId: string): Promise<boolean> {
  const [row] = (await ctx.tx.execute(
    sql`select app.person_has_left(${userId}::uuid, ${istCalendarDate(ctx.now)}::date) as "left"`,
  )) as unknown as { left: boolean }[];
  return row?.left === true;
}

/**
 * Refuses a press from the list of who left once a staff list has the person back: whoever puts one
 * back holds the same lock (`hr.employee.reinstate`), so nobody comes back between this and the
 * suspension. Who did it is not said: the company may be one the request leaves out.
 */
async function assertStillGone(
  ctx: CommandContext,
  userId: string,
  seen: LeftSignInFacts,
): Promise<void> {
  const onStaff = await peopleOnStaff(ctx.tx, [userId], ctx.now);
  await assertAsRead(ctx, {
    seen,
    now: { onStaffElsewhere: onStaff.has(userId) },
    dto: LeftSignInFacts,
    by: {},
  });
}

/**
 * `admin.user.suspend`: sign-in stops and every session is revoked. Reversible. The status says
 * why: `offboarded` (Left) for a person whom no company has on its staff list any more, their last
 * day reached, and `suspended` for anybody else. The audit row, which an Executive of any one
 * company reads, says that they left and never the day, which HR's own row holds. Suspending a user whose sign-in is closed already
 * answers their current record, so a repeated click is harmless. Pressed beside somebody who left
 * (`seen`), it is refused once they are back on a staff list. A person's own act: the platform
 * closes only the sign-in of somebody who left (`hr.sign_in.close_left`).
 */
export const suspendUser = defineCommand({
  name: 'admin.user.suspend',
  permission: 'admin.users.write',
  minScope: 'all',
  peopleOnly: true,
  input: SuspendUserInput,
  output: UserDto,
  auditFields: ['status', 'revokedSessions', 'personLeft'],
  async handler(ctx, input) {
    if (input.userId === ctx.principal.id) {
      throw new DomainError('validation_failed', 'a user cannot suspend themselves', {
        reason: 'self_suspend',
      });
    }
    const reachBefore = await lockExecutiveChanges(ctx);
    const status = await targetStatus(ctx, input.userId);
    if (input.seen !== undefined) await assertStillGone(ctx, input.userId, input.seen);
    if (isClosed(status)) {
      ctx.audit({ aggregateType: 'user', aggregateId: input.userId, entityId: null });
      return loadUserDto(ctx.tx, input.userId);
    }
    const left = await hasLeft(ctx, input.userId);
    const closed: UserStatus = left ? 'offboarded' : 'suspended';
    await ctx.tx
      .update(schema.users)
      .set({ status: closed, updatedBy: ctx.principal.id })
      .where(eq(schema.users.id, input.userId));
    await assertAnExecutiveRemains(ctx, reachBefore);
    const revoked = await revokeUserSessions(ctx, input.userId, 'suspended');
    ctx.audit({
      aggregateType: 'user',
      aggregateId: input.userId,
      entityId: null,
      before: { status },
      after: {
        status: closed,
        revokedSessions: revoked.length,
        ...(left ? { personLeft: true } : {}),
      },
    });
    const dto = await loadUserDto(ctx.tx, input.userId);
    for (const r of dto.entityRoles) {
      ctx.emit({
        type: 'admin.user.suspended',
        entityId: r.entityId,
        aggregateType: 'user',
        aggregateId: input.userId,
        payload: { revokedSessions: revoked.length },
      });
    }
    return dto;
  },
});

/**
 * Takes a person who comes back out of a team archived while they were gone, which somebody who
 * left does not hold back (`app.teams_people()`): they come back in no team, as they are shown.
 */
async function leaveArchivedTeams(ctx: CommandContext, userId: string): Promise<number> {
  const uer = schema.userEntityRoles;
  const t = schema.teams;
  const rows = await ctx.tx
    .update(uer)
    .set({ teamId: null, updatedBy: ctx.principal.id })
    .where(
      and(
        eq(uer.userId, userId),
        inArray(uer.teamId, ctx.tx.select({ id: t.id }).from(t).where(isNotNull(t.archivedAt))),
      ),
    )
    .returning({ id: uer.id });
  return rows.length;
}

/**
 * `admin.user.reactivate`: opens a closed sign-in, and gives back what it was: active for a person
 * who has set a password, invited for one who never did, who then uses their invitation or is sent
 * a fresh one (`admin.user.invite`). Read from the password itself (`app.user_has_password()`), so
 * an invitation used while the sign-in was closed counts. Anyone whose sign-in is open is answered
 * as is. Whatever sign-in or phone of theirs is still open ends first: a website sign-in under way
 * while the suspension was saved leaves one behind, which would open with the person's sign-in. The
 * sign-in of a person still marked as left closes again that night, but an Executive's
 * (`hr.sign_in.close_left`).
 */
export const reactivateUser = defineCommand({
  name: 'admin.user.reactivate',
  permission: 'admin.users.write',
  minScope: 'all',
  peopleOnly: true,
  input: ReactivateUserInput,
  output: UserDto,
  auditFields: ['status', 'revokedSessions', 'leftTeams'],
  async handler(ctx, input) {
    await lockExecutiveChanges(ctx);
    const before = await targetStatus(ctx, input.userId);
    if (!isClosed(before)) {
      ctx.audit({ aggregateType: 'user', aggregateId: input.userId, entityId: null });
      return loadUserDto(ctx.tx, input.userId);
    }
    const [password] = (await ctx.tx.execute(
      sql`select app.user_has_password(${input.userId}::uuid) as set`,
    )) as unknown as { set: boolean }[];
    const opened: UserStatus = password?.set === true ? 'active' : 'invited';
    const leftTeams = await leaveArchivedTeams(ctx, input.userId);
    const revoked = await revokeUserSessions(ctx, input.userId, 'suspended');
    await ctx.tx
      .update(schema.users)
      .set({ status: opened, updatedBy: ctx.principal.id })
      .where(eq(schema.users.id, input.userId));
    ctx.audit({
      aggregateType: 'user',
      aggregateId: input.userId,
      entityId: null,
      before: { status: before },
      after: {
        status: opened,
        ...(revoked.length === 0 ? {} : { revokedSessions: revoked.length }),
        ...(leftTeams === 0 ? {} : { leftTeams }),
      },
    });
    const dto = await loadUserDto(ctx.tx, input.userId);
    for (const r of dto.entityRoles) {
      ctx.emit({
        type: 'admin.user.reactivated',
        entityId: r.entityId,
        aggregateType: 'user',
        aggregateId: input.userId,
        payload: {},
      });
    }
    return dto;
  },
});
