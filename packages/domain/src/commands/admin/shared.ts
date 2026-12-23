import {
  DomainError,
  newId,
  type EntityRoleInput,
  type MobileAccountChangeReason,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, inArray, isNull, or, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';

/** What the team trigger answers when a team was archived or moved under this very change. */
export const ROLE_TEAM_REASONS = {
  user_entity_roles_team_company: 'team_missing',
  user_entity_roles_team_live: 'team_missing',
};

/**
 * A role row as it is written, and as it was read before the change, with the role's key and the
 * team's name of that moment beside their ids: the audit row keeps both, so the Activity log says
 * which team somebody left or joined, whatever is renamed later.
 */
export interface EntityRoleRow {
  entityId: number;
  roleId: string;
  roleKey: string;
  teamId: string | null;
  teamName: string | null;
}

/** A person's roles in the request's companies, in the order of the companies. */
export async function readEntityRoles(
  ctx: CommandContext,
  userId: string,
): Promise<EntityRoleRow[]> {
  const uer = schema.userEntityRoles;
  const r = schema.roles;
  const t = schema.teams;
  return ctx.tx
    .select({
      entityId: uer.entityId,
      roleId: uer.roleId,
      roleKey: r.key,
      teamId: uer.teamId,
      teamName: t.name,
    })
    .from(uer)
    .innerJoin(r, eq(r.id, uer.roleId))
    .leftJoin(t, eq(t.id, uer.teamId))
    .where(and(eq(uer.userId, userId), inArray(uer.entityId, [...ctx.entityIds])))
    .orderBy(uer.entityId);
}

/**
 * Resolves role keys to ids and checks that every entity is in the caller's scope and every team is
 * a live one of its entity (or is shared). The team is held until the command commits, so it cannot
 * be archived under the person joining it. A role sent with no word on the team keeps the team the
 * person is in there now (`current`); null takes them out of it. Shared by invite and role-set.
 */
export async function resolveEntityRoles(
  ctx: CommandContext,
  entityRoles: readonly EntityRoleInput[],
  current: readonly EntityRoleRow[] = [],
): Promise<EntityRoleRow[]> {
  const outside = entityRoles.filter((r) => !ctx.entityIds.includes(r.entityId));
  if (outside.length > 0) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      reason: 'entity_outside_scope',
      entityIds: outside.map((r) => r.entityId),
    });
  }
  const keys = [...new Set(entityRoles.map((r) => r.roleKey))];
  const roleRows = await ctx.tx
    .select({ id: schema.roles.id, key: schema.roles.key })
    .from(schema.roles)
    .where(and(inArray(schema.roles.key, keys), isNull(schema.roles.archivedAt)));
  const roleIds = new Map(roleRows.map((r) => [r.key, r.id]));

  const resolved: EntityRoleRow[] = [];
  for (const [index, r] of entityRoles.entries()) {
    const roleId = roleIds.get(r.roleKey);
    if (roleId === undefined) {
      throw new DomainError('validation_failed', `role ${r.roleKey} is not available`, {
        reason: 'role_missing',
      });
    }
    const teamId =
      r.teamId === undefined
        ? (current.find((c) => c.entityId === r.entityId)?.teamId ?? null)
        : r.teamId;
    let teamName: string | null = null;
    if (teamId !== null) {
      const [team] = await ctx.tx
        .select({ name: schema.teams.name })
        .from(schema.teams)
        .where(
          and(
            eq(schema.teams.id, teamId),
            isNull(schema.teams.archivedAt),
            or(isNull(schema.teams.entityId), eq(schema.teams.entityId, r.entityId)),
          ),
        )
        .limit(1)
        .for('share');
      if (!team) {
        throw new DomainError('validation_failed', 'team is not a live one of the entity', {
          reason: 'team_missing',
          // Which of the roles it is, so the form names the company it is about.
          issues: [{ path: `entityRoles.${String(index)}` }],
        });
      }
      teamName = team.name;
    }
    resolved.push({ entityId: r.entityId, roleId, roleKey: r.roleKey, teamId, teamName });
  }
  return resolved;
}

/**
 * Refuses a target who holds a role in an entity outside the request scope. Users and their
 * sessions belong to no single entity, so acting on one reaches every company they work in; an
 * admin role held in one company must not reach the others (fix P, AUDIT H2). The read policy on
 * `user_entity_roles` shows only the request's companies, so the definer
 * `app.user_roles_outside_request()` answers which other companies the person works in (0049).
 */
export async function assertUserInScope(ctx: CommandContext, userId: string): Promise<void> {
  const [row] = (await ctx.tx.execute(
    sql`select app.user_roles_outside_request(${userId}::uuid) as outside`,
  )) as unknown as { outside: number[] | null }[];
  const outside = row?.outside ?? [];
  if (outside.length > 0) {
    throw new DomainError('conflict', 'user holds roles outside the request scope', {
      reason: 'user_roles_outside_scope',
      entityIds: outside,
    });
  }
}

/** Active Executives across the group, through a definer: RLS shows the request's companies only. */
async function countActiveExecutives(ctx: CommandContext): Promise<number> {
  const [row] = (await ctx.tx.execute(
    sql`select app.active_executive_count() as count`,
  )) as unknown as { count: number }[];
  return row?.count ?? 0;
}

/**
 * Serialises every change that can remove an Executive, so two Executives acting on each other
 * at once cannot both succeed (AUDIT L7). Held until the transaction ends. Answers how many
 * active Executives there are before the change.
 */
export async function lockExecutiveChanges(ctx: CommandContext): Promise<number> {
  await ctx.tx.execute(sql`select pg_advisory_xact_lock(hashtext('admin.executives'))`);
  return countActiveExecutives(ctx);
}

/**
 * Refuses a change that took the group from at least one active Executive to none. A change that
 * touches no Executive passes, whatever the count, so a new system is never stuck.
 */
export async function assertAnExecutiveRemains(
  ctx: CommandContext,
  executivesBefore: number,
): Promise<void> {
  if (executivesBefore > 0 && (await countActiveExecutives(ctx)) === 0) {
    throw new DomainError('conflict', 'the change would leave no active Executive', {
      reason: 'last_executive',
    });
  }
}

/**
 * Marks every live session of a user revoked, and signs every phone of theirs out of the field app
 * with the same reason (SECURITY §2: a change that signs a person out everywhere reaches their
 * phones too); returns the sessions' ids so the caller can drop caches. The phones' next calls are
 * refused with `device_revoked`.
 */
export async function revokeUserSessions(
  ctx: CommandContext,
  userId: string,
  reason: MobileAccountChangeReason,
): Promise<string[]> {
  const s = schema.sessions;
  const rows = await ctx.tx
    .update(s)
    .set({ revokedAt: ctx.now, revokedReason: reason })
    .where(and(eq(s.userId, userId), isNull(s.revokedAt)))
    .returning({ id: s.id });
  await signOutPhones(ctx, [userId], reason);
  return rows.map((r) => r.id);
}

/**
 * Signs every phone of the people out of the field app in the command's transaction, with the
 * reason their website sessions end with (SECURITY §2), and answers how many were signed in. The
 * phones' update policy mirrors the sessions', so it holds back a person who also works in a
 * company outside the request; a caller that must reach every phone compares the answer with
 * `livePhoneCount`.
 */
export async function signOutPhones(
  ctx: CommandContext,
  userIds: readonly string[],
  reason: MobileAccountChangeReason,
): Promise<number> {
  if (userIds.length === 0) return 0;
  const d = schema.mobileDevices;
  const rows = await ctx.tx
    .update(d)
    .set({ revokedAt: ctx.now, revokedReason: reason, revokedBy: ctx.principal.id })
    .where(and(inArray(d.userId, [...userIds]), isNull(d.revokedAt)))
    .returning({ id: d.id });
  return rows.length;
}

/** How many phones of the people are signed in to the field app, as the caller can see them. */
export async function livePhoneCount(
  ctx: CommandContext,
  userIds: readonly string[],
): Promise<number> {
  if (userIds.length === 0) return 0;
  const d = schema.mobileDevices;
  const [row] = await ctx.tx
    .select({ n: sql<number>`count(*)::int` })
    .from(d)
    .where(and(inArray(d.userId, [...userIds]), isNull(d.revokedAt)));
  return row?.n ?? 0;
}

export async function insertEntityRoles(
  ctx: CommandContext,
  userId: string,
  rows: readonly EntityRoleRow[],
): Promise<void> {
  await ctx.tx.insert(schema.userEntityRoles).values(
    rows.map((r) => ({
      id: newId(),
      userId,
      entityId: r.entityId,
      roleId: r.roleId,
      teamId: r.teamId,
      createdBy: ctx.principal.id,
    })),
  );
}

/** How much of a person's work took their new team (`app.move_work_to_team()`). */
export interface MovedWork {
  leads: number;
  customers: number;
  tasks: number;
  inboxItems: number;
}

/**
 * A person's work follows them into their team: in each company given, the leads they own, the
 * customers they look after and their open tasks and inbox items take the team their role row now
 * names, or none. The definer reads that row itself and moves whatever differs, so saving a
 * person's roles unchanged puts right work written meanwhile. Nothing is written on a lead's
 * timeline and its last change stays as it was; the counts go on the command's one audit row.
 * Call it after the role rows are written.
 */
export async function moveWorkToTeam(
  ctx: CommandContext,
  userId: string,
  entityIds: readonly number[],
): Promise<MovedWork> {
  const total: MovedWork = { leads: 0, customers: 0, tasks: 0, inboxItems: 0 };
  for (const entityId of [...entityIds].sort((a, b) => a - b)) {
    const [moved] = (await ctx.tx.execute(
      sql`select leads, customers, tasks, inbox_items as "inboxItems"
            from app.move_work_to_team(${userId}::uuid, ${entityId}::smallint)`,
    )) as unknown as MovedWork[];
    if (moved === undefined) throw new DomainError('internal', 'the work of a person did not move');
    total.leads += moved.leads;
    total.customers += moved.customers;
    total.tasks += moved.tasks;
    total.inboxItems += moved.inboxItems;
  }
  return total;
}
