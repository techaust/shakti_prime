import type { schema } from '@shakti/db';
import { sql } from 'drizzle-orm';
import type { CommandContext } from '../command/context';

/**
 * Tells the schedule's leave worker that each of `people` may have started or stopped going on
 * visits in the company (docs/03-roadmap-appendix/phase5.md §6.4), once per person.
 */
export function emitVisitPeopleChanged(
  ctx: CommandContext,
  entityId: number,
  people: readonly string[],
): void {
  for (const personId of new Set(people)) {
    ctx.emit({
      type: 'projects.visit_people.changed',
      entityId,
      aggregateType: 'user',
      aggregateId: personId,
      payload: { personId },
    });
  }
}

type SlotPeople = Pick<
  typeof schema.scheduleSlots.$inferSelect,
  'entityId' | 'engineerId' | 'crewId'
>;

/**
 * After a visit is made, given to somebody else, cancelled or done: the people on it as it was or
 * as it is who go on visits for no other reason, so that the visit alone puts their leave on the
 * board and takes it off. A Field Engineer's leave, or that of a member of a crew on the board, is
 * there either way, and a usual save raises nothing.
 */
export async function visitPeopleChanged(
  ctx: CommandContext,
  visits: readonly SlotPeople[],
): Promise<void> {
  const [first] = visits;
  if (first === undefined) return;
  const list = (ids: (string | null)[]) => `{${ids.filter((x) => x !== null).join(',')}}`;
  const rows = (await ctx.tx.execute(sql`
    with people as (
      select p.id from unnest(${list(visits.map((v) => v.engineerId))}::uuid[]) as p(id)
      union
      select cm.person_id from crew_members cm
       where cm.crew_id = any (${list(visits.map((v) => v.crewId))}::uuid[])
    )
    select people.id::text as id from people
     where not exists (
       select 1 from user_entity_roles uer
         join roles ro on ro.id = uer.role_id
        where uer.user_id = people.id and uer.entity_id = ${first.entityId}
          and (ro.key = 'field_engineer'
               or exists (select 1 from crew_members cm
                            join crews c on c.id = cm.crew_id
                           where cm.person_id = people.id and c.entity_id = ${first.entityId}
                             and c.archived_at is null)))
     order by people.id`)) as unknown as { id: string }[];
  emitVisitPeopleChanged(
    ctx,
    first.entityId,
    rows.map((r) => r.id),
  );
}
