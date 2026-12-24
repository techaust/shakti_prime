import { VendorImportRowInput } from '@shakti/contracts';
import { schema, type RequestTx } from '@shakti/db';
import { asc, inArray, sql } from 'drizzle-orm';
import type { BatchRow } from './commit-leads';

// U1: the vendors import's own database steps, run by the commit and the rollback of a vendor
// list through their definers (0236). Kept apart from the rows' commit, which runs the vendor
// commands, so a command that only calls these emits nothing of theirs.

/**
 * Holds these vendors until the transaction ends, taken by id. Adding a vendor list and undoing one
 * both begin so (`lockFileVendors` holds a batch's), since two that took the same vendors in the
 * order of their files would each wait for the other, and the database would turn one away.
 */
export async function lockVendors(tx: RequestTx, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  const v = schema.vendors;
  await tx
    .select({ id: v.id })
    .from(v)
    .where(inArray(v.id, [...new Set(ids)]))
    .orderBy(asc(v.id))
    .for('update');
}

/** Holds the vendors a batch's rows name by GSTIN, by id (`lockVendors`), so each is read as it stays. */
export async function lockFileVendors(tx: RequestTx, rows: readonly BatchRow[]): Promise<void> {
  const gstins = rows.flatMap((row) => VendorImportRowInput.parse(row.input).vendor.gstin ?? []);
  if (gstins.length === 0) return;
  const v = schema.vendors;
  await tx
    .select({ id: v.id })
    .from(v)
    .where(inArray(v.gstin, [...new Set(gstins)]))
    .orderBy(asc(v.id))
    .for('update');
}

/**
 * Undoes the vendors a job added (review M4): the ones nothing refers to and nobody wrote in since
 * are removed, the rest archived (`app.import_vendors_undo()`). Answers how many of each, and which
 * were archived with what somebody wrote in them since.
 */
export async function undoVendorRows(
  tx: RequestTx,
  entityId: number,
  jobId: string,
  ids: readonly string[],
): Promise<{ removed: number; archived: number; written: ReadonlySet<string> }> {
  if (ids.length === 0) return { removed: 0, archived: 0, written: new Set() };
  const [row] = (await tx.execute(sql`
    select removed, archived, written from app.import_vendors_undo(
      ${entityId}::smallint, ${jobId}::uuid,
      array(select jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb))::uuid[])`)) as unknown as {
    removed: number;
    archived: number;
    written: string[];
  }[];
  return {
    removed: row?.removed ?? 0,
    archived: row?.archived ?? 0,
    written: new Set(row?.written),
  };
}

/**
 * Keeps only the mapped columns of a vendor list's rows (review L9), when the person commits it:
 * the sheet's other cells, a supplier's rates among them, are not kept.
 */
export async function keepMappedCells(
  tx: RequestTx,
  entityId: number,
  jobId: string,
  columns: readonly string[],
): Promise<void> {
  await tx.execute(sql`
    select app.import_rows_keep_columns(${entityId}::smallint, ${jobId}::uuid,
      array(select jsonb_array_elements_text(${JSON.stringify(columns)}::jsonb)))`);
}
