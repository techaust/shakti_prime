import {
  CountOpenLeadsInput,
  DomainError,
  ListTeamPeopleInput,
  OpenLeadsDto,
  STAFF_ROLE_KEYS,
  StaffRoleKeySchema,
  TeamOptionsDto,
  TeamPersonDto,
  TeamsScreenDto,
  type PermissionGrant,
  type StaffRoleKey,
  type TeamGap,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { needsTeam } from '../../auth/needs-team';
import { checkPermission } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';

type AdminContext = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** Every team screen reads other people's roles, as Team members does. */
function checkAdministrator(ctx: AdminContext): void {
  checkPermission(ctx.principal, 'admin.users.write', 'all');
}

/**
 * What a staff role loses without a team, from its grants of today, which an Executive can edit:
 * the reach over colleagues (`needsTeam`), or, for a role that takes calls as its own work, a
 * target. A role with neither needs no team.
 */
function teamGap(grants: readonly PermissionGrant[]): TeamGap | undefined {
  if (needsTeam(grants)) return 'sees_own_work';
  return grants.some((g) => g.key === 'calls.log' && g.scope === 'own') ? 'no_target' : undefined;
}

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
      const gap = teamGap(rows.filter((x) => x.roleKey === key) as PermissionGrant[]);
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
  const gaps = await gapsByRole(ctx);
  return TeamOptionsDto.parse({
    teams: teams.map((row) => ({ ...row, archivedAt: row.archivedAt?.toISOString() ?? null })),
    rolesNeedingTeam: [...gaps].filter(([, gap]) => gap === 'sees_own_work').map(([key]) => key),
  });
}

/**
 * Admin › Teams (`admin.users.write` at group scope): the teams of the request's companies in one
 * query, each with who leads it and how many are in it, and the people who can sign in whose role
 * wants a team and who have none, those who see only their own work first. A person who has left
 * counts nowhere, as the archive counts them.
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
      leads: sql<string[]>`coalesce(
        json_agg(${u.name} order by ${u.name}) filter (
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

  const gaps = await gapsByRole(ctx);
  const without =
    gaps.size === 0
      ? []
      : await ctx.tx
          .select({
            userId: u.id,
            displayName: u.name,
            entityId: uer.entityId,
            roleKey: r.key,
          })
          .from(uer)
          .innerJoin(u, and(eq(u.id, uer.userId), inArray(u.status, ['invited', 'active'])))
          .innerJoin(r, eq(r.id, uer.roleId))
          .where(
            and(
              isNull(uer.teamId),
              inArray(uer.entityId, entities),
              inArray(r.key, [...gaps.keys()]),
            ),
          )
          .orderBy(asc(uer.entityId), asc(u.name), asc(u.id));
  const withGap = without.map((row) => ({
    ...row,
    gap: gaps.get(StaffRoleKeySchema.parse(row.roleKey)),
  }));
  return TeamsScreenDto.parse({
    teams: teams.map((row) => ({ ...row, archivedAt: row.archivedAt?.toISOString() ?? null })),
    withoutTeam: [
      ...withGap.filter((row) => row.gap === 'sees_own_work'),
      ...withGap.filter((row) => row.gap === 'no_target'),
    ],
  });
}

/** The people in one team of the request's companies, whoever leads it first, then by name. */
export async function listTeamPeople(
  ctx: AdminContext,
  rawInput: unknown,
): Promise<TeamPersonDto[]> {
  const input = parseQueryInput(ListTeamPeopleInput, rawInput, 'admin.teams.people');
  checkAdministrator(ctx);
  const t = schema.teams;
  const [team] = await ctx.tx
    .select({ id: t.id })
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
  const rows = await ctx.tx
    .select({ userId: u.id, displayName: u.name, roleKey: r.key, status: u.status })
    .from(uer)
    .innerJoin(u, and(eq(u.id, uer.userId), ne(u.status, 'offboarded')))
    .innerJoin(r, eq(r.id, uer.roleId))
    .where(eq(uer.teamId, team.id))
    .orderBy(sql`${r.key} <> 'sales_team_lead'`, asc(u.name), asc(u.id));
  return rows.map((row) => TeamPersonDto.parse(row));
}

/**
 * How many open leads a person has in each company of the request, those set aside for later
 * included, as Move all leads counts them: what Change roles says goes along to a new team. A
 * company where they have none is left out.
 */
export async function countOpenLeads(
  ctx: AdminContext,
  rawInput: unknown,
): Promise<OpenLeadsDto[]> {
  const input = parseQueryInput(CountOpenLeadsInput, rawInput, 'admin.teams.open_leads');
  checkAdministrator(ctx);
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
