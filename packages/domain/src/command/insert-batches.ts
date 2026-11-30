import { getTableColumns, type Table } from 'drizzle-orm';

/**
 * The most values one statement can bind: postgres.js refuses more than 65,534, inside the
 * protocol's own limit of 65,535.
 */
export const MAX_BIND_VALUES = 65_534;

/**
 * The rows of a multi-row `insert` into `table`, in order, in batches that each stay within
 * `limit` values at any number of rows. Every column takes at most one bound value a row (a
 * column left out or given an SQL default such as `now()` takes none), so a batch holds
 * `floor(limit / columns)` rows. Run one `insert` per batch in the same transaction.
 */
export function insertBatches<T>(
  table: Table,
  rows: readonly T[],
  limit: number = MAX_BIND_VALUES,
): T[][] {
  const size = Math.floor(limit / Object.keys(getTableColumns(table)).length);
  if (size < 1) throw new RangeError('a row of this table binds more values than the limit');
  const batches: T[][] = [];
  for (let start = 0; start < rows.length; start += size) {
    batches.push(rows.slice(start, start + size));
  }
  return batches;
}
