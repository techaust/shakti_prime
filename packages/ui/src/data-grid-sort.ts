import type { GridColumnShape, GridSort } from './data-grid-state';

// Apart from `data-grid-state.ts`, which every list downloads: most lists ask their query for an
// order and never sort their rows here.

const collator = new Intl.Collator('en-IN', { numeric: true, sensitivity: 'base' });

/**
 * The loaded rows in the grid's order, for a list whose query has no order of its own to offer:
 * a stable sort on the column's `sortValue`, names compared the way people read them ("Pump 2"
 * before "Pump 10"), empty values last in either direction. Without a sort, or for a column with
 * no `sortValue`, the rows keep the query's order.
 */
export function sortRows<T>(
  rows: readonly T[],
  columns: readonly GridColumnShape<T>[],
  sort: GridSort | null | undefined,
): T[] {
  if (sort == null) return [...rows];
  const value = columns.find((c) => c.id === sort.columnId)?.sortValue;
  if (value === undefined) return [...rows];
  const sign = sort.direction === 'asc' ? 1 : -1;
  return rows
    .map((row, index) => ({ row, index, key: value(row) }))
    .sort((a, b) => {
      if (a.key === null || b.key === null) {
        if (a.key === b.key) return a.index - b.index;
        return a.key === null ? 1 : -1;
      }
      const order =
        typeof a.key === 'number' && typeof b.key === 'number'
          ? a.key - b.key
          : collator.compare(String(a.key), String(b.key));
      return order === 0 ? a.index - b.index : sign * order;
    })
    .map((entry) => entry.row);
}
