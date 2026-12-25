import { hasGrant, type Principal } from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { and, eq, inArray, sql } from 'drizzle-orm';

/**
 * Which of the waiting requests the caller typed for someone else and may not approve: a second
 * person approves them, but where an Executive is the only one there who could. Nothing for a caller
 * who approves no leave, of whom the database's question is refused.
 */
export async function needSecondApprover(
  { tx, principal }: { tx: RequestTx; principal: Principal },
  ids: readonly string[],
): Promise<Set<string>> {
  if (ids.length === 0 || !hasGrant(principal.permissions, 'hr.leave.approve', 'team')) {
    return new Set();
  }
  const r = schema.leaveRequests;
  const rows = await tx
    .select({ id: r.id })
    .from(r)
    .where(
      and(
        inArray(r.id, [...ids]),
        eq(r.requestedBy, principal.id),
        sql`not app.leave_sole_approver(${r.id})`,
      ),
    );
  return new Set(rows.map((row) => row.id));
}
