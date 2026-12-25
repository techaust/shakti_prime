import {
  VISITS_IN_THE_WAY_MAX,
  VisitsAsRead,
  VisitsInTheWayDto,
  type VisitInTheWayDto,
} from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, asc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { assertAsRead } from '../command/as-read';
import type { CommandContext } from '../command/context';
import { projectCustomers } from '../commands/projects/schedule-shared';

/**
 * The visits to come of a person that a decision about them would leave without them
 * (docs/runs/phase7/fu-booked-and-away.md). The question before the decision names them, the answer
 * sends back what it showed, and the command reads them again once the person's schedule is held
 * (`lockPeople()`), so a visit booked while the question stood open is named before anything is saved.
 * Which visits they are comes from a definer that checks who asks; what is said of each, from the
 * visit's own policy: one the reader may not read is only counted.
 */
export type VisitsOf =
  | { by: 'leave'; requestId: string }
  | { by: 'last_day'; employeeId: string; day: string }
  | { by: 'role'; userId: string; entityIds: readonly number[] }
  | { by: 'project'; entityId: number; projectId: string; people: readonly string[] };

/** The visits' ids; of `project`, whose people are named by a reader of the company's projects. */
function idsOf(of: VisitsOf): SQL {
  switch (of.by) {
    case 'leave':
      return sql`select slot_id::text as id from app.visits_in_leave(${of.requestId}::uuid)`;
    case 'last_day':
      return sql`select slot_id::text as id
                   from app.visits_after_last_day(${of.employeeId}::uuid, ${of.day}::date)`;
    case 'role':
      return sql`select slot_id::text as id
                   from app.visits_of_role(${of.userId}::uuid,
                                           ${`{${of.entityIds.join(',')}}`}::smallint[])`;
    case 'project': {
      const people = sql`${`{${of.people.join(',')}}`}::uuid[]`;
      // A time that is only kept put nobody on the project.
      return sql`select s.id::text as id from schedule_slots s
                  where s.project_id = ${of.projectId}::uuid and s.entity_id = ${of.entityId}
                    and s.state = 'confirmed' and s.ends_at > now()
                    and (s.engineer_id = any (${people})
                         or exists (select 1 from crew_members cm
                                     where cm.crew_id = s.crew_id and cm.person_id = any (${people})))`;
    }
  }
}

export async function visitsInTheWay(tx: RequestTx, of: VisitsOf): Promise<VisitsInTheWayDto> {
  const ids = ((await tx.execute(idsOf(of))) as unknown as { id: string }[]).map((r) => r.id);
  if (ids.length === 0) return { visits: [], others: 0 };
  const s = schema.scheduleSlots;
  const rows = await tx
    .select({
      id: s.id,
      entityId: s.entityId,
      projectId: s.projectId,
      startsAt: s.startsAt,
      endsAt: s.endsAt,
      state: s.state,
    })
    .from(s)
    // Its project too: a visit whose project the reader may not open has no customer to name.
    .innerJoin(
      schema.projects,
      and(eq(schema.projects.id, s.projectId), eq(schema.projects.entityId, s.entityId)),
    )
    .where(inArray(s.id, ids))
    .orderBy(asc(s.startsAt), asc(s.id))
    .limit(VISITS_IN_THE_WAY_MAX);
  const customers = await projectCustomers(
    tx,
    rows.map((r) => r.projectId),
  );
  return VisitsInTheWayDto.parse({
    visits: rows.map((r): VisitInTheWayDto => ({
      id: r.id,
      entityId: r.entityId,
      startsAt: r.startsAt.toISOString(),
      endsAt: r.endsAt.toISOString(),
      state: r.state as VisitInTheWayDto['state'],
      customerName: customers.get(r.projectId)?.customerName ?? null,
      village: customers.get(r.projectId)?.village ?? null,
    })),
    others: ids.length - rows.length,
  });
}

/** The sentence of a decision whose question did not name the visits as they stand now. */
export type VisitsReason =
  'visits_in_the_leave' | 'visits_after_last_day' | 'visits_without_role' | 'visits_of_project';

/**
 * Refuses the decision unless its question showed the visits as they stand now. One that sent
 * nothing showed none, so no way in passes over a visit in silence.
 */
export async function assertVisitsAsRead(
  ctx: CommandContext,
  of: VisitsOf,
  seen: VisitsAsRead | undefined,
  reason: VisitsReason,
): Promise<void> {
  const now = await visitsInTheWay(ctx.tx, of);
  // Who booked a visit is not told: the reader may not read it.
  await assertAsRead(ctx, {
    seen: seen ?? { visits: [], others: 0 },
    now: { ...now },
    dto: VisitsAsRead,
    by: {},
    reason,
  });
}
