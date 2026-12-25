import {
  CountOpenLeadsInput,
  DomainError,
  hasGrant,
  ListTeamPeopleInput,
  OpenLeadsDto,
  STAFF_ROLE_KEYS,
  StaffRoleKeySchema,
  TeamOptionsDto,
  TeamPeopleDto,
  TeamsScreenDto,
  type PermissionGrant,
  type StaffRoleKey,
  type TeamGap,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, eq, inArray, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { needsTeam } from '../../auth/needs-team';
import { checkPermission } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';

type AdminContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** Every team screen reads other people's roles, as People does. */
function checkAdministrator(ctx: AdminContext): void {
  checkPermission(ctx.principal, 'admin.users.write', 'all');
}

/**
 * Whether the caller reads every lead of the request's companies. The leads they do not read are not
 * counted, so anyone else is given no number, never a smaller one: it would send an administrator
 * away while leads are still in the way.
 */
function countsEveryLead(ctx: AdminContext): boolean {
  return hasGrant(ctx.principal.permissions, 'crm.lead.read', 'entity');
}

/** The roles whose work is to call. Others hold the same rights beside other work. */
const CALLER_ROLES: readonly StaffRoleKey[] = ['tele_caller_cc', 'tele_caller_lc'];

/**
 * What a staff role loses without a team, from its grants of today, which an Executive can edit:
 * the reach over colleagues (`needsTeam`), or a target of its own, for a role that logs its own
 * calls. A caller needs that; a Store Manager, whose shop need not be part of a sales team, may do
 * without. Any other role needs no team.
 */
function teamGap(role: StaffRoleKey, grants: readonly PermissionGrant[]): TeamGap | undefined {
  if (needsTeam(grants)) return 'sees_own_work';
  if (!grants.some((g) => g.key === 'calls.log' && g.scope === 'own')) return undefined;
  return CALLER_ROLES.includes(role) ? 'no_target' : 'may_do_without';
}

/** The order the people without a team are listed in: who loses most first. */
const GAP_ORDER: readonly TeamGap[] = ['sees_own_work', 'no_target', 'may_do_without'];

/** The staff roles that lose something without a team, and what. */
async function gapsByRole(ctx: AdminContext): Promise<Map<StaffRoleKey, TeamGap>> {
  const r = schema.roles;
  const rp = schema.rolePermissions;
  const rows = await ctx.tx
    .select({ roleKey: r.key, key: rp.permissionKey, scope: rp.scope })
    .from(rp)
    .innerJoin(r, eq(r.id, rp.roleId))
    .where(and(inArray(r.key, [...STAFF_ROLE_KEYS]), isNull(r.archivedAt)));
  return new Map(
    STAFF_ROLE_KEYS.flatMap((key) => {
      const gap = teamGap(key, rows.filter((x) => x.roleKey === key) as PermissionGrant[]);
      return gap === undefined ? [] : [[key, gap] as const];
    }),
  );
}

const teamColumns = {
  id: schema.teams.id,
  entityId: schema.teams.entityId,
  name: schema.teams.name,
  archivedAt: schema.teams.archivedAt,
};

/** Live teams before archived ones, then by company and name. */
const teamOrder = [
  sql`${schema.teams.archivedAt} is not null`,
  asc(schema.teams.entityId),
  sql`lower(${schema.teams.name})`,
  asc(schema.teams.id),
];

/**
 * The teams to choose from in the invitation and Change roles, and the roles that need one
 * (`admin.users.write` at group scope). A company has a handful of teams, so none is cut off.
 */
export async function listTeamOptions(ctx: AdminContext): Promise<TeamOptionsDto> {
  checkAdministrator(ctx);
  const t = schema.teams;
  const teams = await ctx.tx
    .select(teamColumns)
    .from(t)
    .where(inArray(t.entityId, [...ctx.entityIds]))
    .orderBy(...teamOrder);
  const uer = schema.userEntityRoles;
  const u = schema.users;
  const r = schema.roles;
  const led = await ctx.tx
    .selectDistinct({ teamId: uer.teamId })
    .from(uer)
    .innerJoin(r, and(eq(r.id, uer.roleId), eq(r.key, 'sales_team_lead')))
    .innerJoin(u, and(eq(u.id, uer.userId), eq(u.status, 'active')))
    .where(and(inArray(uer.entityId, [...ctx.entityIds]), isNotNull(uer.teamId)));
  const hasLead = new Set(led.map((row) => row.teamId));
  const gaps = await gapsByRole(ctx);
  return TeamOptionsDto.parse({
    teams: teams.map((row) => ({
      ...row,
      archivedAt: row.archivedAt?.toISOString() ?? null,
      hasLead: hasLead.has(row.id),
    })),
    rolesNeedingTeam: [...gaps].filter(([, gap]) => gap === 'sees_own_work').map(([key]) => key),
    rolesNeedingTarget: [...gaps].filter(([, gap]) => gap === 'no_target').map(([key]) => key),
  });
}

/**
 * An open lead, one set aside for later included, whose owner is not in the lead's team: the owner
 * lost their role in the company or has left, or nobody has it. No change of roles takes it along.
 */
const leftOnItsTeam = and(
  inArray(schema.opportunities.state, ['open', 'nurture']),
  isNull(schema.opportunities.archivedAt),
  sql`not exists (
    select 1 from ${schema.userEntityRoles} uer
      join ${schema.users} u on u.id = uer.user_id and u.status <> 'offboarded'
     where uer.user_id = ${schema.opportunities.ownerId}
       and uer.team_id = ${schema.opportunities.teamId})`,
);

/** Someone at work whose role wants a team in this company, and who has none there. */
interface WithoutTeam {
  userId: string;
  displayName: string;
  entityId: number;
  roleKey: StaffRoleKey;
  gap: TeamGap;
}

/** The query `peopleWithoutTeam` runs, unexecuted, so the plan can be read. */
export function withoutTeamQuery(
  ctx: AdminContext,
  roleKeys: readonly StaffRoleKey[],
  userIds?: readonly string[],
) {
  const uer = schema.userEntityRoles;
  const u = schema.users;
  const r = schema.roles;
  return ctx.tx
    .select({ userId: u.id, displayName: u.name, entityId: uer.entityId, roleKey: r.key })
    .from(uer)
    .innerJoin(u, and(eq(u.id, uer.userId), inArray(u.status, ['invited', 'active'])))
    .innerJoin(r, eq(r.id, uer.roleId))
    .where(
      and(
        isNull(uer.teamId),
        inArray(uer.entityId, [...ctx.entityIds]),
        inArray(r.key, [...roleKeys]),
        userIds === undefined ? undefined : inArray(u.id, [...userIds]),
      ),
    )
    .orderBy(asc(uer.entityId), asc(u.name), asc(u.id));
}

/**
 * Who works without the team their role wants, a row for each company of the request, by company
 * and name: the one answer for Admin › Teams and for what a person needs in Admin › People.
 * Somebody suspended or gone needs none. `userIds` narrows it to these people.
 */
export async function peopleWithoutTeam(
  ctx: AdminContext,
  userIds?: readonly string[],
): Promise<WithoutTeam[]> {
  const gaps = await gapsByRole(ctx);
  if (gaps.size === 0 || userIds?.length === 0) return [];
  const rows = await withoutTeamQuery(ctx, [...gaps.keys()], userIds);
  return rows.flatMap((row) => {
    const roleKey = StaffRoleKeySchema.parse(row.roleKey);
    const gap = gaps.get(roleKey);
    return gap === undefined ? [] : [{ ...row, roleKey, gap }];
  });
}

/**
 * Admin › Teams (`admin.users.write` at group scope): the teams of the request's companies in one
 * query, each with who leads it and how many are in it; the open leads left on a team by people who
 * are not in it, which keep it from being archived; and the people whose role wants a team and who
 * have none, those who see only their own work first. A person who has left counts nowhere, as the
 * archive counts them; a team lead who never signed in is marked as invited. The leads left behind
 * are null for a reader who does not see every lead (`countsEveryLead()`).
 */
export async function teamsScreen(ctx: AdminContext): Promise<TeamsScreenDto> {
  checkAdministrator(ctx);
  const t = schema.teams;
  const uer = schema.userEntityRoles;
  const u = schema.users;
  const r = schema.roles;
  const entities = [...ctx.entityIds];
  const teams = await ctx.tx
    .select({
      ...teamColumns,
      people: sql<number>`count(${uer.id}) filter (where ${u.status} is distinct from 'offboarded')::int`,
      leads: sql<{ displayName: string; invited: boolean }[]>`coalesce(
        json_agg(json_build_object('displayName', ${u.name}, 'invited', ${u.status} = 'invited')
                 order by ${u.name}) filter (
          where ${r.key} = 'sales_team_lead' and ${u.status} in ('invited', 'active')),
        '[]')`,
    })
    .from(t)
    .leftJoin(uer, eq(uer.teamId, t.id))
    .leftJoin(u, eq(u.id, uer.userId))
    .leftJoin(r, eq(r.id, uer.roleId))
    .where(inArray(t.entityId, entities))
    .groupBy(t.id)
    .orderBy(...teamOrder);

  const o = schema.opportunities;
  const leftRows = countsEveryLead(ctx)
    ? await ctx.tx
        .select({ teamId: o.teamId, openLeads: sql<number>`count(*)::int` })
        .from(o)
        .where(and(inArray(o.entityId, entities), isNotNull(o.teamId), leftOnItsTeam))
        .groupBy(o.teamId)
    : null;
  const left = leftRows && new Map(leftRows.map((row) => [row.teamId, row.openLeads]));

  const withGap = await peopleWithoutTeam(ctx);
  return TeamsScreenDto.parse({
    teams: teams.map((row) => ({
      ...row,
      archivedAt: row.archivedAt?.toISOString() ?? null,
      leadsLeft: left && (left.get(row.id) ?? 0),
    })),
    withoutTeam: GAP_ORDER.flatMap((gap) => withGap.filter((row) => row.gap === gap)),
  });
}

/**
 * The people in one team of the request's companies, whoever leads it first, then by name, and
 * whose open leads are still on it though they are not in it, so the leads can be moved; null in
 * place of those for a reader who does not see every lead (`countsEveryLead()`).
 */
export async function listTeamPeople(ctx: AdminContext, rawInput: unknown): Promise<TeamPeopleDto> {
  const input = parseQueryInput(ListTeamPeopleInput, rawInput, 'admin.teams.people');
  checkAdministrator(ctx);
  const t = schema.teams;
  const [team] = await ctx.tx
    .select({ id: t.id, entityId: t.entityId })
    .from(t)
    .where(and(eq(t.id, input.teamId), inArray(t.entityId, [...ctx.entityIds])))
    .limit(1);
  if (!team) {
    throw new DomainError('not_found', `team ${input.teamId} is not visible`, {
      reason: 'team_gone',
    });
  }
  const uer = schema.userEntityRoles;
  const u = schema.users;
  const r = schema.roles;
  const people = await ctx.tx
    .select({ userId: u.id, displayName: u.name, roleKey: r.key, status: u.status })
    .from(uer)
    .innerJoin(u, and(eq(u.id, uer.userId), ne(u.status, 'offboarded')))
    .innerJoin(r, eq(r.id, uer.roleId))
    .where(eq(uer.teamId, team.id))
    .orderBy(sql`${r.key} <> 'sales_team_lead'`, asc(u.name), asc(u.id));
  if (!countsEveryLead(ctx)) return TeamPeopleDto.parse({ people, leadsLeft: null });
  const o = schema.opportunities;
  const p = schema.principals;
  const leadsLeft = await ctx.tx
    .select({
      userId: o.ownerId,
      displayName: p.displayName,
      openLeads: sql<number>`count(*)::int`,
    })
    .from(o)
    .leftJoin(p, eq(p.id, o.ownerId))
    .where(and(eq(o.entityId, team.entityId ?? 0), eq(o.teamId, team.id), leftOnItsTeam))
    .groupBy(o.ownerId, p.displayName)
    .orderBy(sql`${o.ownerId} is null`, asc(p.displayName), asc(o.ownerId));
  return TeamPeopleDto.parse({ people, leadsLeft });
}

/**
 * How many open leads a person has in each company of the request, those set aside for later
 * included, as Move all leads counts them: what Change roles says goes along to a new team. A
 * company where they have none is left out. Null for a reader who does not see every lead
 * (`countsEveryLead()`).
 */
export async function countOpenLeads(
  ctx: AdminContext,
  rawInput: unknown,
): Promise<OpenLeadsDto[] | null> {
  const input = parseQueryInput(CountOpenLeadsInput, rawInput, 'admin.teams.open_leads');
  checkAdministrator(ctx);
  if (!countsEveryLead(ctx)) return null;
  const o = schema.opportunities;
  const rows = await ctx.tx
    .select({ entityId: o.entityId, openLeads: sql<number>`count(*)::int` })
    .from(o)
    .where(
      and(
        inArray(o.entityId, [...ctx.entityIds]),
        eq(o.ownerId, input.userId),
        inArray(o.state, ['open', 'nurture']),
        isNull(o.archivedAt),
      ),
    )
    .groupBy(o.entityId)
    .orderBy(asc(o.entityId));
  return rows.map((row) => OpenLeadsDto.parse(row));
}
