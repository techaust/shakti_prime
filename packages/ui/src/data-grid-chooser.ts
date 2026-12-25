import { canHideColumn, visibleColumns, type GridColumnShape } from './data-grid-state';

// Apart from `data-grid-state.ts`, which every list downloads: only the open column chooser needs it.

/**
 * The hidden list after the chooser ticks or unticks `id`. A column the chooser may not hide is
 * left as it is, and the last visible column is never hidden.
 */
export function toggleColumn<T>(
  columns: readonly GridColumnShape<T>[],
  hidden: readonly string[],
  id: string,
): string[] {
  const column = columns.find((c) => c.id === id);
  if (column === undefined || !canHideColumn(column, columns)) return [...hidden];
  if (hidden.includes(id)) return hidden.filter((h) => h !== id);
  if (visibleColumns(columns, hidden).length <= 1) return [...hidden];
  return [...hidden, id];
}
