import {
  RoleChangeDto,
  RoleChangeInput,
  type PermissionKey,
  type PersonStandingDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { visitsInTheWay } from '../../projects/visits-in-the-way';
import { readPersonStanding } from '../hr/leaving';
import { parseQueryInput } from '../parse-input';

type AdminContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** A person's role in a company, by its key. */
interface RoleIn {
  entityId: number;
  roleKey: string;
}

/** What a role opens: its permissions, whatever their reach. */
async function permissionsOf(
  ctx: Pick<AdminContext, 'tx'>,
  roleKeys: readonly string[],
): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
  const r = schema.roles;
  const rp = schema.rolePermissions;
  const rows = await ctx.tx
    .select({ role: r.key, permission: rp.permissionKey })
    .from(rp)
    .innerJoin(r, eq(r.id, rp.roleId))
    .where(and(inArray(r.key, [...new Set(roleKeys)]), isNull(r.archivedAt)));
  const held = new Map<string, Set<string>>();
  for (const { role, permission } of rows) {
    const keys = held.get(role) ?? new Set<string>();
    held.set(role, keys.add(permission));
  }
  return held;
}

/** The companies of the request whose role changes, with the role before and after; null for none. */
function changedCompanies(
  ctx: Pick<AdminContext, 'entityIds'>,
  before: readonly RoleIn[],
  after: readonly RoleIn[],
): { entityId: number; had: string | null; has: string | null }[] {
  const roleIn = (rows: readonly RoleIn[], entityId: number) =>
    rows.find((row) => row.entityId === entityId)?.roleKey ?? null;
  return ctx.entityIds
    .map((entityId) => ({
      entityId,
      had: roleIn(before, entityId),
      has: roleIn(after, entityId),
    }))
    .filter(({ had, has }) => had !== has);
}

/**
 * The companies whose projects the person can open no more with their new roles, and so whose visits
 * they cannot go on (`app.who_cannot_come()`).
 */
export async function companiesClosedTo(
  ctx: Pick<AdminContext, 'tx' | 'entityIds'>,
  before: readonly RoleIn[],
  after: readonly RoleIn[],
): Promise<number[]> {
  const changed = changedCompanies(ctx, before, after);
  if (changed.length === 0) return [];
  const held = await permissionsOf(
    ctx,
    changed.flatMap(({ has }) => has ?? []),
  );
  return changed
    .filter(({ has }) => held.get(has ?? '')?.has('projects.read') !== true)
    .map(({ entityId }) => entityId);
}

/** What opens or decides each part of what stands in a person's name. */
const NEEDS: Readonly<Record<Exclude<keyof PersonStandingDto, 'teams' | 'visits'>, PermissionKey>> =
  {
    openLeads: 'crm.lead.read',
    projects: 'projects.read',
    chats: 'messaging.send',
    leaveToDecide: 'hr.leave.approve',
    correctionsToDecide: 'hr.attendance.read',
    claimsToDecide: 'finance.expense.approve',
  };

/**
 * What the question before a change of roles says (`admin.users.write` for every company, as
 * `admin.user.role.set`): what stands in the person's name that the role chosen cannot open or
 * decide, in each company whose role changes. Nothing where nothing does.
 */
export async function readRoleChange(ctx: AdminContext, rawInput: unknown): Promise<RoleChangeDto> {
  const input = parseQueryInput(RoleChangeInput, rawInput, 'admin.user.role.change');
  checkPermission(ctx.principal, 'admin.users.write', 'all');
  const uer = schema.userEntityRoles;
  const before = await ctx.tx
    .select({ entityId: uer.entityId, roleKey: schema.roles.key })
    .from(uer)
    .innerJoin(schema.roles, eq(schema.roles.id, uer.roleId))
    .where(and(eq(uer.userId, input.userId), inArray(uer.entityId, [...ctx.entityIds])));
  const changed = changedCompanies(ctx, before, input.entityRoles);
  const held = await permissionsOf(
    ctx,
    changed.flatMap(({ has }) => has ?? []),
  );
  const closed = await companiesClosedTo(ctx, before, input.entityRoles);
  const standing = await readPersonStanding(ctx, { userId: input.userId });
  const lost = <T extends { entityId: number }>(
    rows: T[] | null,
    keeps: (role: string) => boolean,
  ) =>
    rows?.filter((row) => {
      const company = changed.find((one) => one.entityId === row.entityId);
      return company !== undefined && (company.has === null || !keeps(company.has));
    }) ?? null;
  const part = (kind: keyof typeof NEEDS) =>
    lost(standing[kind], (role) => held.get(role)?.has(NEEDS[kind]) === true);
  return RoleChangeDto.parse({
    visits:
      closed.length === 0
        ? { visits: [], others: 0 }
        : await visitsInTheWay(ctx.tx, { by: 'role', userId: input.userId, entityIds: closed }),
    standing: {
      openLeads: part('openLeads'),
      projects: part('projects'),
      // Named one by one beside them.
      visits: [],
      chats: part('chats'),
      leaveToDecide: part('leaveToDecide'),
      correctionsToDecide: part('correctionsToDecide'),
      claimsToDecide: part('claimsToDecide'),
      teams: lost(standing.teams, (role) => role === 'sales_team_lead'),
    },
  });
}
