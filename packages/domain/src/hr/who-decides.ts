import type { PermissionKey } from '@shakti/contracts';
import type { RequestTx } from '@shakti/db';
import { sql } from 'drizzle-orm';

/** Somebody a request goes to now. */
export interface Decider {
  userId: string;
  name: string;
}

/** What a person asks for that somebody else decides, by the permission that decides it. */
export type Decided = Extract<PermissionKey, 'hr.leave.approve' | 'finance.expense.approve'>;

/**
 * Who decides the requests of these people now, by staff record: their manager, where that role may
 * decide and the manager is at work, else the General Manager, else an Executive; what HR asks for
 * themselves, an Executive. The rule is the database's one (`app.who_decides()`), and it gives no
 * right: whoever may decide by their role may still. A record the caller may not ask about has none.
 */
export async function whoDecides(
  tx: RequestTx,
  permission: Decided,
  employeeIds: readonly string[],
): Promise<ReadonlyMap<string, readonly Decider[]>> {
  const ids = [...new Set(employeeIds)];
  if (ids.length === 0) return new Map();
  const rows = (await tx.execute(sql`
    select d.employee_id::text as employee_id, d.user_id::text as user_id, d.name
      from app.deciders_of(${permission}, ${`{${ids.join(',')}}`}::uuid[]) d`)) as unknown as {
    employee_id: string;
    user_id: string;
    name: string;
  }[];
  const found = new Map<string, Decider[]>();
  for (const row of rows) {
    const those = found.get(row.employee_id) ?? [];
    those.push({ userId: row.user_id, name: row.name });
    found.set(row.employee_id, those);
  }
  return found;
}
