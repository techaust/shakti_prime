import type { RequestTx } from '@shakti/db';
import { sql } from 'drizzle-orm';

/**
 * Which of the assistant's replies, by their actions, are about a visit whose project has ended
 * since (`app.visit_replies_of_ended_projects()`): their cards say why they cannot be sent. The
 * viewer need not read the project; the command looks again when they press.
 */
export async function repliesOfEndedVisits(
  tx: RequestTx,
  actionIds: readonly (string | null)[],
): Promise<Set<string>> {
  const ids = actionIds.filter((v): v is string => v !== null);
  if (ids.length === 0) return new Set();
  const rows = (await tx.execute(
    sql`select action_id::text as action_id
          from app.visit_replies_of_ended_projects(${`{${ids.join(',')}}`}::uuid[])`,
  )) as unknown as { action_id: string }[];
  return new Set(rows.map((r) => r.action_id));
}
