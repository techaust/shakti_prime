import {
  hasGrant,
  UserStatusSchema,
  type LeftSignInDto,
  type PersonNeed,
  type UserStatus,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, desc, eq, gt, gte, inArray, isNull, notExists, or, sql } from 'drizzle-orm';
import { LOCKOUT_MAX_WAIT_SECONDS } from '../../auth/lockout';
import { openLeadsByPerson } from '../crm/open-leads';
import { peopleWithoutTeam } from './teams';

type AdminContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** What the needs of a person are read from, beside the audit trail and their leads. */
export interface PersonFacts {
  id: string;
  status: UserStatus;
  lastLoginAt: Date | null;
  createdAt: Date;
}

/** The columns of `PersonFacts`, for the select that reads them. */
export const personFactColumns = {
  id: schema.users.id,
  status: schema.users.status,
  lastLoginAt: schema.users.lastLoginAt,
  createdAt: schema.users.createdAt,
};

export function toPersonFacts(row: Omit<PersonFacts, 'status'> & { status: string }): PersonFacts {
  return { ...row, status: UserStatusSchema.parse(row.status) };
}

/** Someone who may sign in; the others are refused whatever the sign-in lock says. */
const maySignIn = (p: PersonFacts) => p.status === 'active' || p.status === 'invited';

/**
 * What each of these people needs of an administrator (`PersonNeedSchema`), the one rule for the
 * list, its counts and a person's own page, so the three never disagree. A person who needs
 * nothing has no entry. `left` is who left and can still sign in (`listLeftSignIns()`): whoever no
 * company has on its staff list is not asked a team or a way in for, but to be suspended.
 */
export async function personNeeds(
  ctx: AdminContext,
  people: readonly PersonFacts[],
  left: readonly LeftSignInDto[],
  now: Date,
): Promise<Map<string, PersonNeed[]>> {
  // A sign-in taken off a staff record may be of somebody who still works here.
  const goneForGood = new Set(
    left.filter((p) => !p.onStaffElsewhere && !p.takenOff).map((p) => p.userId),
  );
  const staying = people.filter((p) => maySignIn(p) && !goneForGood.has(p.id));
  const refused = await lastRefusedByLock(
    ctx,
    staying.map((p) => p.id),
    now,
  );
  const leads = await openLeadsLeft(ctx, people);
  const gaps = new Map<string, PersonNeed[]>();
  const alone = await peopleWithoutTeam(
    ctx,
    staying.map((p) => p.id),
  );
  for (const { userId, entityId, gap } of alone) {
    if (gap === 'may_do_without') continue;
    gaps.set(userId, [...(gaps.get(userId) ?? []), { kind: 'needs_team', entityId, gap }]);
  }
  return new Map(
    people.flatMap((p) => {
      const needs: PersonNeed[] = [];
      const at = refused.get(p.id);
      if (at !== undefined) needs.push({ kind: 'sign_in_refused', at: at.toISOString() });
      const leadsLeft = leads.get(p.id) ?? 0;
      if (leadsLeft > 0) needs.push({ kind: 'leaves_open_leads', leads: leadsLeft });
      if (p.status === 'invited' && p.lastLoginAt === null && !goneForGood.has(p.id)) {
        needs.push({ kind: 'never_signed_in', since: p.createdAt.toISOString() });
      }
      needs.push(...(gaps.get(p.id) ?? []));
      return needs.length === 0 ? [] : [[p.id, needs] as const];
    }),
  );
}

/**
 * How many open leads each of these people owns where they do not work: every one of somebody
 * suspended or gone, and those of somebody still at work in a company where they have no role, whom
 * nobody would otherwise be told of. Nobody has an entry for a reader without every lead.
 */
async function openLeadsLeft(
  ctx: AdminContext,
  people: readonly PersonFacts[],
): Promise<Map<string, number>> {
  const byOwner = await openLeadsOf(
    ctx,
    people.map((p) => p.id),
  );
  if (byOwner === null || byOwner.size === 0) return new Map();
  const uer = schema.userEntityRoles;
  const held = await ctx.tx
    .select({ userId: uer.userId, entityId: uer.entityId })
    .from(uer)
    .where(
      and(inArray(uer.userId, [...byOwner.keys()]), inArray(uer.entityId, [...ctx.entityIds])),
    );
  const worksAt = new Set(held.map((r) => `${r.userId}:${String(r.entityId)}`));
  return new Map(
    people.flatMap((p) => {
      const left = (byOwner.get(p.id) ?? [])
        .filter((row) => !maySignIn(p) || !worksAt.has(`${p.id}:${String(row.entityId)}`))
        .reduce((total, row) => total + row.leads, 0);
      return left === 0 ? [] : [[p.id, left] as const];
    }),
  );
}

/**
 * The open leads each of these people looks after, by company, or null for a reader who does not
 * see every lead of the companies: a count of fewer leads than there are would send an
 * administrator away too soon.
 */
export async function openLeadsOf(
  ctx: AdminContext,
  ownerIds: readonly string[],
): Promise<Map<string, { entityId: number; leads: number }[]> | null> {
  if (!hasGrant(ctx.principal.permissions, 'crm.lead.read', 'entity')) return null;
  const byOwner = new Map<string, { entityId: number; leads: number }[]>();
  if (ownerIds.length === 0) return byOwner;
  for (const { ownerId, ...row } of await openLeadsByPerson(ctx, { ownerIds })) {
    byOwner.set(ownerId, [...(byOwner.get(ownerId) ?? []), row]);
  }
  return byOwner;
}

/**
 * When the sign-in lock last refused each of these people within the past hour, the longest one
 * refusal can stand, unless they have signed in or an administrator has let them in again since.
 * The lock itself is kept per account and address outside the database, so the audit trail is what
 * can say this (docs/07-security.md §2). Its rows name no company: `audit_logs_read` shows them to
 * `audit.read:all` alone, and anyone else is told of nobody.
 */
async function lastRefusedByLock(
  ctx: AdminContext,
  userIds: readonly string[],
  now: Date,
): Promise<Map<string, Date>> {
  if (userIds.length === 0 || !hasGrant(ctx.principal.permissions, 'audit.read', 'all')) {
    return new Map();
  }
  const rows = await refusedByLockQuery(ctx, userIds, now);
  return new Map(rows.map((row) => [row.userId, row.at]));
}

/** The query `lastRefusedByLock` runs, unexecuted, so the plan can be read. */
export function refusedByLockQuery(ctx: AdminContext, userIds: readonly string[], now: Date) {
  const u = schema.users;
  const l = schema.auditLogs;
  const since = new Date(now.getTime() - LOCKOUT_MAX_WAIT_SECONDS * 1000);
  // One look-up a person, so an account with thousands of refused tries joins as one row.
  const refusal = ctx.tx
    .select({ at: sql<Date>`${l.createdAt}`.mapWith(l.createdAt).as('refused_at') })
    .from(l)
    .where(
      and(
        eq(l.actorPrincipalId, u.id),
        gt(l.createdAt, since),
        eq(l.command, 'auth.sign_in'),
        eq(l.outcome, 'denied'),
        // The two details of a refusal by the lock: from one address, and of the whole account.
        inArray(sql`${l.inputJson} ->> 'detail'`, ['locked', 'account_capped']),
      ),
    )
    .orderBy(desc(l.createdAt))
    .limit(1)
    .as('refusal');
  const lift = ctx.tx
    .select({ one: sql`1` })
    .from(l)
    .where(
      and(
        eq(l.aggregateType, 'user'),
        eq(l.aggregateId, sql`${u.id}::text`),
        eq(l.command, 'admin.user.lock.clear'),
        eq(l.outcome, 'ok'),
        gte(l.createdAt, refusal.at),
        // Follows from the line above, and keeps the older months of the trail unread.
        gt(l.createdAt, since),
      ),
    );
  return ctx.tx
    .select({ userId: u.id, at: refusal.at })
    .from(u)
    .innerJoinLateral(refusal, sql`true`)
    .where(
      and(
        inArray(u.id, [...userIds]),
        or(isNull(u.lastLoginAt), gt(refusal.at, u.lastLoginAt)),
        notExists(lift),
      ),
    );
}
