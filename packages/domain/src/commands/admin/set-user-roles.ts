import { DomainError, SetUserRolesInput, UserDto } from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, inArray } from 'drizzle-orm';
import { defineCommand } from '../../command/define-command';
import { assertVisitsAsRead } from '../../projects/visits-in-the-way';
import { loadUserDto } from '../../queries/admin/user-dto';
import { companiesClosedTo } from '../../queries/admin/role-change';
import { lockPeople } from '../projects/schedule-shared';
import {
  assertAnExecutiveRemains,
  assertUserInScope,
  insertEntityRoles,
  lockExecutiveChanges,
  moveWorkToTeam,
  readEntityRoles,
  resolveEntityRoles,
  revokeUserSessions,
  ROLE_TEAM_REASONS,
} from './shared';

/**
 * `admin.user.role.set`: replaces the user's roles in the companies of the request and signs them
 * out everywhere, so the next request resolves the new grants (docs/07-security.md §2, rotation on
 * privilege change). The caller's request scope must cover every entity the user holds today; a
 * caller narrowed to one company is told to switch to all companies first. Everything is read after
 * the lock, so a role given in another company meanwhile is seen, and the replacement touches
 * only rows in the request's companies, so a role elsewhere is never removed. Nobody edits their
 * own roles. Changes that could remove an Executive are serialised and refused when none would
 * remain, since two Executives could otherwise demote each other at once. A role sent with no word
 * on the team keeps the team the person is in; their leads, customers and open work in each company
 * then take the team the new row names (`moveWorkToTeam()`), while a company whose role is taken
 * away keeps the work on its team, for the team lead to give to somebody else. The roles of a
 * closed sign-in change too, so somebody who comes back in another role never opens with the old
 * one first; the sign-in stays closed. Visits to come in the person's name where the new role opens
 * no project are named in the question first and sent back with it (`seen`): they stay, and wait on
 * the schedule for somebody else to go.
 */
export const setUserRoles = defineCommand({
  name: 'admin.user.role.set',
  permission: 'admin.users.write',
  minScope: 'all',
  peopleOnly: true,
  input: SetUserRolesInput,
  output: UserDto,
  auditFields: [
    'entityRoles',
    'revokedSessions',
    'movedLeads',
    'movedCustomers',
    'movedTasks',
    'movedInboxItems',
  ],
  constraintReasons: ROLE_TEAM_REASONS,
  async handler(ctx, input) {
    if (input.userId === ctx.principal.id) {
      throw new DomainError('validation_failed', 'a user cannot change their own roles', {
        reason: 'self_role_change',
      });
    }
    // Every change to an existing person's roles or sign-in takes this lock first, so nothing read
    // below, the caller's own access included, can be overtaken before this command writes.
    const reachBefore = await lockExecutiveChanges(ctx);
    const [user] = await ctx.tx
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.id, input.userId))
      .limit(1);
    if (!user) {
      throw new DomainError('not_found', 'user is not visible', { reason: 'user_missing' });
    }
    await assertUserInScope(ctx, input.userId);

    const uer = schema.userEntityRoles;
    const inRequest = and(eq(uer.userId, input.userId), inArray(uer.entityId, [...ctx.entityIds]));
    const before = await readEntityRoles(ctx, input.userId);
    const rows = await resolveEntityRoles(ctx, input.entityRoles, before);
    // Whoever books them a visit at this moment waits, and then finds the new role.
    await lockPeople(ctx.tx, [input.userId]);
    const closed = await companiesClosedTo(ctx, before, rows);
    if (closed.length > 0) {
      await assertVisitsAsRead(
        ctx,
        { by: 'role', userId: input.userId, entityIds: closed },
        input.seen,
        'visits_without_role',
      );
    }
    await ctx.tx.delete(uer).where(inRequest);
    await insertEntityRoles(ctx, input.userId, rows);
    const moved = await moveWorkToTeam(
      ctx,
      input.userId,
      rows.map((r) => r.entityId),
    );
    await assertAnExecutiveRemains(ctx, reachBefore);
    await ctx.tx
      .update(schema.users)
      .set({ updatedBy: ctx.principal.id })
      .where(eq(schema.users.id, input.userId));
    const revoked = await revokeUserSessions(ctx, input.userId, 'role_changed');
    ctx.audit({
      aggregateType: 'user',
      aggregateId: input.userId,
      entityId: null,
      before: { entityRoles: before },
      after: {
        entityRoles: rows,
        revokedSessions: revoked.length,
        ...(moved.leads > 0 ? { movedLeads: moved.leads } : {}),
        ...(moved.customers > 0 ? { movedCustomers: moved.customers } : {}),
        ...(moved.tasks > 0 ? { movedTasks: moved.tasks } : {}),
        ...(moved.inboxItems > 0 ? { movedInboxItems: moved.inboxItems } : {}),
      },
    });

    for (const r of rows) {
      ctx.emit({
        type: 'admin.user.roles_changed',
        entityId: r.entityId,
        aggregateType: 'user',
        aggregateId: input.userId,
        payload: { roleId: r.roleId, revokedSessions: revoked.length },
      });
    }
    // A new role in a company, or none there any more, may start or stop the person's visits: the
    // schedule holds the leave only of people who go on visits.
    for (const entityId of ctx.entityIds) {
      const had = before.find((r) => r.entityId === entityId)?.roleId;
      const has = rows.find((r) => r.entityId === entityId)?.roleId;
      if (had === has) continue;
      ctx.emit({
        type: 'projects.visit_people.changed',
        entityId,
        aggregateType: 'user',
        aggregateId: input.userId,
        payload: { personId: input.userId },
      });
    }
    return loadUserDto(ctx.tx, input.userId);
  },
});
