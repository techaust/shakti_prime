import {
  CrewAsRead,
  CrewDto,
  DomainError,
  newId,
  SaveCrewInput,
  type ScheduleConflictDto,
} from '@shakti/contracts';
import { schema } from '@shakti/db';
import { and, asc, eq, gt, inArray } from 'drizzle-orm';
import { assertAsRead, lastChangeOf } from '../../command/as-read';
import { defineCommand } from '../../command/define-command';
import { requireEntity } from '../crm/opportunity-shared';
import type { CommandContext } from '../../command/context';
import {
  assessVisit,
  auditClashes,
  lockCrews,
  lockPeople,
  overrideFor,
} from './schedule-shared';
import { assignVisitPeople } from './schedule-slots';
import { leaveMeeting, peopleNotGoing } from '../../projects/can-come';
import { emitVisitPeopleChanged } from '../../projects/visit-people';

/** The most visits still to come of one crew that a change of its people is checked against. */
const CREW_VISITS_CHECKED = 200;

/** A visit of a crew kept or confirmed and not over yet. */
interface CrewVisit {
  id: string;
  entityId: number;
  projectId: string;
  state: string;
  startsAt: Date;
  endsAt: Date;
}

/** The crew's visits kept or confirmed and not over yet, by their start. */
function visitsToComeOf(ctx: CommandContext, crewId: string): Promise<CrewVisit[]> {
  const s = schema.scheduleSlots;
  return ctx.tx
    .select({
      id: s.id,
      entityId: s.entityId,
      projectId: s.projectId,
      state: s.state,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
    })
    .from(s)
    .where(
      and(eq(s.crewId, crewId), inArray(s.state, ['proposed', 'confirmed']), gt(s.endsAt, ctx.now)),
    )
    .orderBy(asc(s.startsAt), asc(s.id))
    .limit(CREW_VISITS_CHECKED);
}

/**
 * The clashes the people joining a crew get from its visits to come, each checked by
 * `findScheduleConflicts()` (through `assessVisit()`) with the crew's new members, with every member
 * held until the transaction ends. Their approved leave is named too, though the schedule holds it
 * only once they go on visits (`leaveMeeting()`).
 */
async function joiningConflicts(
  ctx: CommandContext,
  crewId: string,
  visits: readonly CrewVisit[],
  members: readonly string[],
  joining: readonly string[],
): Promise<ScheduleConflictDto[]> {
  if (joining.length === 0) return [];
  await lockPeople(ctx.tx, members);
  const found: ScheduleConflictDto[] = [];
  for (const v of visits) {
    const plan = { ...v, slotId: v.id, engineerId: null, crewId };
    const { conflicts } = await assessVisit(
      ctx.tx,
      plan,
      members,
      await leaveMeeting(ctx.tx, plan, joining),
    );
    found.push(...conflicts.filter((c) => joining.includes(c.personId)));
  }
  return found;
}

/**
 * `projects.crew.save` (J5, docs/03-roadmap-appendix/phase4.md §7.2, §14): a new crew of the
 * company or a change to one, with its name, its lead and its members (each a person who works for
 * the company, the lead among them; the list replaces the one before; whoever joins or comes to lead
 * may sign in, and a member who cannot yet stays until they are taken off). Whoever joins
 * goes on its visits still to come: they are put on the projects of those confirmed and told, and
 * whoever is taken off is told that each is no more theirs. Archived, it leaves the board and takes
 * no new visit; one with visits still to come is not archived, and its own people are not checked
 * then, since somebody who left the company must not keep it on the board. A crew that a colleague
 * changed since its form was opened (`seen`) is not written over. For the company's schedulers;
 * people only.
 */
export const saveCrew = defineCommand({
  name: 'projects.crew.save',
  permission: 'projects.schedule.write',
  minScope: 'entity',
  peopleOnly: true,
  input: SaveCrewInput,
  output: CrewDto,
  auditFields: [
    'crewName',
    'memberIds',
    'crewArchived',
    'overrideReason',
    'conflicts',
    'assigneeIds',
  ],
  constraintReasons: { crews_entity_name_unique: 'crew_name_taken' },
  async handler(ctx, input) {
    requireEntity(ctx, input.entityId);
    const c = schema.crews;
    const m = schema.crewMembers;
    const archivedAt = input.archived ? ctx.now : null;
    let crew: typeof c.$inferSelect;
    let before: {
      crewName: string;
      leadId: string;
      memberIds: string[];
      crewArchived: boolean;
    } | null = null;
    if (input.crewId === null) {
      const [made] = await ctx.tx
        .insert(c)
        .values({
          id: newId(),
          entityId: input.entityId,
          name: input.name,
          leadId: input.leadId,
          archivedAt,
          createdBy: ctx.principal.id,
        })
        .returning();
      if (!made) throw new DomainError('internal', 'crew insert returned no row');
      crew = made;
    } else {
      // Held with whoever books or moves a visit for it, so neither is missed by the other.
      await lockCrews(ctx.tx, [input.crewId]);
      const [current] = await ctx.tx
        .select()
        .from(c)
        .where(and(eq(c.id, input.crewId), eq(c.entityId, input.entityId)))
        .limit(1)
        .for('update');
      if (!current)
        throw new DomainError('not_found', 'crew not found', { reason: 'crew_missing' });
      const members = await ctx.tx
        .select({ personId: m.personId })
        .from(m)
        .where(eq(m.crewId, current.id))
        .orderBy(asc(m.personId));
      before = {
        crewName: current.name,
        leadId: current.leadId,
        memberIds: members.map((r) => r.personId),
        crewArchived: current.archivedAt !== null,
      };
      if (input.seen !== undefined) {
        // Every change of the members writes the crew too, so its row says who made the last.
        await assertAsRead(ctx, {
          seen: input.seen,
          now: {
            name: before.crewName,
            leadId: before.leadId,
            memberIds: before.memberIds,
            archived: before.crewArchived,
          },
          dto: CrewAsRead,
          by: lastChangeOf([current]),
        });
      }
      const [changed] = await ctx.tx
        .update(c)
        .set({
          name: input.name,
          leadId: input.leadId,
          // An archived crew keeps the day it was archived.
          archivedAt: input.archived ? (current.archivedAt ?? ctx.now) : null,
          updatedBy: ctx.principal.id,
        })
        .where(eq(c.id, current.id))
        .returning();
      if (!changed)
        throw new DomainError('not_found', 'crew not found', { reason: 'crew_missing' });
      crew = changed;
    }
    const had = before?.memberIds ?? [];
    const leaving = had.filter((id) => !input.memberIds.includes(id));
    const joining = input.memberIds.filter((id) => !had.includes(id));
    // Whoever left stays in no crew that is saved. A member who cannot sign in yet stays in theirs,
    // and is given nothing new: they neither join a crew nor come to lead one.
    // Read once their schedules are held, so a role or a last day given at this moment is not missed.
    await lockPeople(ctx.tx, input.memberIds);
    const gone = await peopleNotGoing(ctx.tx, crew.entityId, input.memberIds);
    const given = [...joining, ...(before?.leadId === input.leadId ? [] : [input.leadId])];
    if ((input.archived ? joining : input.memberIds).some((id) => gone.get(id) === 'left')) {
      throw new DomainError('validation_failed', 'a person who does not go for the company', {
        reason: 'crew_person_outside',
      });
    }
    if (given.some((id) => gone.get(id) === 'no_sign_in')) {
      throw new DomainError('validation_failed', 'a person who cannot sign in yet', {
        reason: 'crew_person_no_sign_in',
      });
    }
    const visits = before === null ? [] : await visitsToComeOf(ctx, crew.id);
    if (input.archived && before?.crewArchived === false && visits.length > 0) {
      throw new DomainError('conflict', 'the crew has visits to come', {
        reason: 'crew_has_visits',
        inTheWay: visits.length,
      });
    }
    // A person joining a crew joins its visits still to come: their clashes are named and saved
    // over only with a person's reason, as for a visit (question 6 (a)).
    const conflicts = await joiningConflicts(ctx, crew.id, visits, input.memberIds, joining);
    const overrideReason = overrideFor(ctx, conflicts, input, 'crew_schedule_conflict');
    if (leaving.length > 0) {
      await ctx.tx.delete(m).where(and(eq(m.crewId, crew.id), inArray(m.personId, leaving)));
    }
    if (joining.length > 0) {
      await ctx.tx.insert(m).values(
        joining.map((personId) => ({
          id: newId(),
          entityId: crew.entityId,
          crewId: crew.id,
          personId,
          createdBy: ctx.principal.id,
        })),
      );
    }
    const memberIds = [...input.memberIds].sort();
    ctx.audit({
      aggregateType: 'crew',
      aggregateId: crew.id,
      entityId: crew.entityId,
      before,
      after: {
        crewName: crew.name,
        leadId: crew.leadId,
        memberIds,
        crewArchived: crew.archivedAt !== null,
        ...(conflicts.length === 0 ? {} : { overrideReason, conflicts: auditClashes(conflicts) }),
      },
    });
    if (joining.length > 0 || leaving.length > 0) {
      for (const visit of visits) {
        // Nobody was told of a time that is only kept, nor was anybody put on its project.
        if (visit.state !== 'confirmed') continue;
        await assignVisitPeople(ctx, visit);
        ctx.emit({
          type: 'projects.visit.people_changed',
          entityId: visit.entityId,
          aggregateType: 'schedule_slot',
          aggregateId: visit.id,
          payload: {
            projectId: visit.projectId,
            startsAt: visit.startsAt.toISOString(),
            left: leaving,
            joined: joining,
          },
        });
      }
    }
    // Whoever joined or left the crew, or was in it when it left or came back to the board, may
    // have started or stopped going on visits: the schedule holds the leave only of people who do.
    const boardChanged = (before?.crewArchived ?? false) !== (crew.archivedAt !== null);
    emitVisitPeopleChanged(ctx, crew.entityId, [
      ...joining,
      ...leaving,
      ...(boardChanged ? input.memberIds : []),
    ]);
    return CrewDto.parse({
      id: crew.id,
      entityId: crew.entityId,
      name: crew.name,
      leadId: crew.leadId,
      memberIds,
      archivedAt: crew.archivedAt?.toISOString() ?? null,
    });
  },
});
