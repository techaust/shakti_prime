import type { Principal } from '@shakti/contracts';
import type { RequestTx } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';

/**
 * The companies that hold approved leave of a person (`app.person_leave_companies()`), for the
 * schedule's leave worker: a visit, a crew or a role of one company decides whether the person goes
 * on visits, and their leave in every company follows it. Company ids alone, for the platform.
 */
export async function personLeaveCompanies(
  ctx: { tx: RequestTx; principal: Principal },
  personId: string,
): Promise<number[]> {
  checkPermission(ctx.principal, 'projects.unavailability.process', 'entity');
  const rows = (await ctx.tx.execute(
    sql`select entity_id from app.person_leave_companies(${personId}::uuid)`,
  )) as unknown as { entity_id: number }[];
  return rows.map((r) => r.entity_id);
}
