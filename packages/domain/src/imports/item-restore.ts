import { schema, type RequestTx } from '@shakti/db';
import { and, eq, inArray, sql } from 'drizzle-orm';

/** Items asked about per statement. */
const CHUNK = 1000;

/**
 * Which of these items are out of sale because the undo of an items file took them out, so a file
 * sent again brings them back; an item a person took out is never among them, before or after an
 * undo. The undo keeps on its row the moment it took the item out (`import_rows.undo_json`), and an
 * item brought back since and taken out by a person carries another moment.
 */
export async function archivedByUndo(
  tx: RequestTx,
  itemIds: readonly string[],
): Promise<ReadonlySet<string>> {
  const found = new Set<string>();
  const i = schema.items;
  for (let start = 0; start < itemIds.length; start += CHUNK) {
    const rows = await tx
      .select({ id: i.id })
      .from(i)
      .where(
        and(
          inArray(i.id, itemIds.slice(start, start + CHUNK)),
          sql`exists (select 1 from import_rows r
                       where r.created_id = ${i.id} and r.created_type = 'item'
                         and r.state = 'rolled_back'
                         and (r.undo_json ->> 'archivedAt')::timestamptz = ${i.archivedAt})`,
        ),
      );
    for (const row of rows) found.add(row.id);
  }
  return found;
}

/** Keeps on the rows of a job that added these items when its undo took them out of sale. */
export async function keepWhenArchived(
  tx: RequestTx,
  jobId: string,
  itemIds: readonly string[],
  archivedAt: Date,
): Promise<void> {
  if (itemIds.length === 0) return;
  const r = schema.importRows;
  await tx
    .update(r)
    .set({ undoJson: { archivedAt: archivedAt.toISOString() } })
    .where(and(eq(r.jobId, jobId), eq(r.createdType, 'item'), inArray(r.createdId, [...itemIds])));
}
