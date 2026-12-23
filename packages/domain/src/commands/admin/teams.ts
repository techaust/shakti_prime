import {
  ArchiveTeamInput,
  CreateTeamInput,
  DomainError,
  newId,
  RenameTeamInput,
  TeamDto,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, eq, inArray, isNull, or, ne, sql } from 'drizzle-orm';
import type { CommandContext } from '../../command/context';
import { defineCommand } from '../../command/define-command';

type TeamRow = typeof schema.teams.$inferSelect;

/** Two people giving one name at once: the second loses on the unique index, with this answer. */
const TEAM_NAME_REASON = { teams_live_name_unique: 'team_name_taken' };

function toTeamDto(row: TeamRow): TeamDto {
  return TeamDto.parse({
    id: row.id,
    entityId: row.entityId,
    name: row.name,
    archivedAt: row.archivedAt?.toISOString() ?? null,
  });
}

/**
 * A live team of a company of the request, locked for this transaction: whoever is putting a person
 * in it (`resolveEntityRoles()`) finishes first, or waits. A team of no company is not one of these
 * commands' teams.
 */
async function lockTeam(ctx: CommandContext, teamId: string): Promise<TeamRow> {
  const t = schema.teams;
  const [row] = await ctx.tx
    .select()
    .from(t)
    .where(and(eq(t.id, teamId), isNull(t.archivedAt), inArray(t.entityId, [...ctx.entityIds])))
    .limit(1)
    .for('update');
  if (!row) {
    throw new DomainError('not_found', `team ${teamId} is not open to change`, {
      reason: 'team_gone',
    });
  }
  return row;
}

/**
 * `admin.team.create`: a team of one company of the request, with nobody in it yet; people join it
 * through the role they are given (`admin.user.invite`, `admin.user.role.set`). Who leads it is
 * whoever holds a team lead's role in it, so `lead_principal_id` stays empty: a second answer could
 * disagree with the first.
 */
export const createTeam = defineCommand({
  name: 'admin.team.create',
  permission: 'admin.users.write',
  minScope: 'all',
  peopleOnly: true,
  input: CreateTeamInput,
  output: TeamDto,
  auditFields: ['name'],
  constraintReasons: TEAM_NAME_REASON,
  async handler(ctx, input) {
    if (!ctx.entityIds.includes(input.entityId)) {
      throw new DomainError('forbidden', 'the company is outside the request scope', {
        reason: 'team_outside_scope',
      });
    }
    const [row] = await ctx.tx
      .insert(schema.teams)
      .values({
        id: newId(),
        entityId: input.entityId,
        name: input.name,
        createdBy: ctx.principal.id,
      })
      .returning();
    if (!row) throw new DomainError('internal', 'team insert returned no row');
    ctx.audit({
      aggregateType: 'team',
      aggregateId: row.id,
      entityId: input.entityId,
      after: { name: row.name },
    });
    ctx.emit({
      type: 'admin.team.created',
      entityId: input.entityId,
      aggregateType: 'team',
      aggregateId: row.id,
      payload: {},
    });
    return toTeamDto(row);
  },
});

/**
 * `admin.team.rename`: past targets, and everything else that names the team, show the new name too,
 * since they name it by its id. The name it already has changes nothing and is not recorded.
 */
export const renameTeam = defineCommand({
  name: 'admin.team.rename',
  permission: 'admin.users.write',
  minScope: 'all',
  peopleOnly: true,
  input: RenameTeamInput,
  output: TeamDto,
  auditFields: ['name'],
  constraintReasons: TEAM_NAME_REASON,
  async handler(ctx, input) {
    const team = await lockTeam(ctx, input.teamId);
    if (team.name === input.name) return toTeamDto(team);
    const [row] = await ctx.tx
      .update(schema.teams)
      .set({ name: input.name, updatedBy: ctx.principal.id })
      .where(eq(schema.teams.id, team.id))
      .returning();
    if (!row?.entityId) throw new DomainError('internal', 'team rename returned no row');
    ctx.audit({
      aggregateType: 'team',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { name: team.name },
      after: { name: row.name },
    });
    ctx.emit({
      type: 'admin.team.renamed',
      entityId: row.entityId,
      aggregateType: 'team',
      aggregateId: row.id,
      payload: {},
    });
    return toTeamDto(row);
  },
});

/**
 * `admin.team.archive`: refused while anybody is in the team, suspended people included, with how
 * many; then while an open lead is on it, since somebody taken out of the company or who has left
 * leaves their leads behind (Move all leads gives them on); then while a task or an inbox item is
 * still open on it. So no person, no lead and nothing to do is left where no team lead reads it. An
 * archived team is offered nowhere, takes nobody and
 * no new target, still names its past targets, and frees its name. There is no undo: a new team can
 * take the name.
 */
export const archiveTeam = defineCommand({
  name: 'admin.team.archive',
  permission: 'admin.users.write',
  minScope: 'all',
  peopleOnly: true,
  input: ArchiveTeamInput,
  output: TeamDto,
  auditFields: ['name', 'archivedAt'],
  // The triggers hold the same rules, for a person put in between the count and the write.
  constraintReasons: {
    teams_archive_empty: 'team_has_people',
    teams_archive_no_leads: 'team_has_leads',
    teams_archive_no_work: 'team_has_work',
  },
  async handler(ctx, input) {
    const team = await lockTeam(ctx, input.teamId);
    const uer = schema.userEntityRoles;
    const u = schema.users;
    const [inTeam] = await ctx.tx
      .select({ people: sql<number>`count(*)::int` })
      .from(uer)
      .leftJoin(u, eq(u.id, uer.userId))
      .where(and(eq(uer.teamId, team.id), or(isNull(u.status), ne(u.status, 'offboarded'))));
    const people = inTeam?.people ?? 0;
    if (people > 0) {
      throw new DomainError('conflict', `${String(people)} people are still in the team`, {
        reason: 'team_has_people',
        inTheWay: people,
      });
    }
    const [left] = (await ctx.tx.execute(
      sql`select leads, other_work as "otherWork" from app.team_work_left(${team.id}::uuid)`,
    )) as unknown as { leads: number; otherWork: number }[];
    if (left === undefined) throw new DomainError('internal', 'the work of a team was not counted');
    if (left.leads > 0) {
      throw new DomainError('conflict', `${String(left.leads)} open leads are still on the team`, {
        reason: 'team_has_leads',
        inTheWay: left.leads,
      });
    }
    if (left.otherWork > 0) {
      throw new DomainError('conflict', `${String(left.otherWork)} tasks or items are still open`, {
        reason: 'team_has_work',
        inTheWay: left.otherWork,
      });
    }
    const [row] = await ctx.tx
      .update(schema.teams)
      .set({ archivedAt: ctx.now, updatedBy: ctx.principal.id })
      .where(eq(schema.teams.id, team.id))
      .returning();
    if (!row?.entityId) throw new DomainError('internal', 'team archive returned no row');
    ctx.audit({
      aggregateType: 'team',
      aggregateId: row.id,
      entityId: row.entityId,
      before: { name: row.name, archivedAt: null },
      after: { archivedAt: ctx.now.toISOString() },
    });
    ctx.emit({
      type: 'admin.team.archived',
      entityId: row.entityId,
      aggregateType: 'team',
      aggregateId: row.id,
      payload: {},
    });
    return toTeamDto(row);
  },
});
