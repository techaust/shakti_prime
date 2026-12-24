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

/**
 * The people on these visits, by name or in their crew, who go on visits for no other reason
 * (`app.visit_only_people()`), so that the visit alone puts their leave on the board and takes it
 * off. The leave of a Field Engineer, or of a member of a crew on the board, is there either way,
 * and a usual save raises nothing.
 */
export async function peopleOfVisitsAlone(
  ctx: CommandContext,
  entityId: number,
  slotIds: readonly string[],
): Promise<string[]> {
  if (slotIds.length === 0) return [];
  const rows = (await ctx.tx.execute(
    sql`select person_id::text as person_id
          from app.visit_only_people(${entityId}::smallint, ${`{${slotIds.join(',')}}`}::uuid[])`,
  )) as unknown as { person_id: string }[];
  return rows.map((r) => r.person_id);
}

/** After visits of a company are made, cancelled or done: tells of the people on them. */
export async function visitPeopleChanged(
  ctx: CommandContext,
  entityId: number,
  slotIds: readonly string[],
): Promise<void> {
  emitVisitPeopleChanged(ctx, entityId, await peopleOfVisitsAlone(ctx, entityId, slotIds));
}
