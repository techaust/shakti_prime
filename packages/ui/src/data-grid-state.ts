import type { ReactNode } from 'react';

export type SortDirection = 'asc' | 'desc';

/** The order a grid shows its rows in: one column, up or down. */
export interface GridSort {
  columnId: string;
  direction: SortDirection;
}

export type GridDensity = 'comfortable' | 'compact';

/** The parts of a column the state helpers read; `DataGridColumn` extends it. */
export interface GridColumnShape<T> {
  id: string;
  header: ReactNode;
  /** The column's name in the column chooser, when the header is not plain text. */
  label?: string;
  primary?: boolean;
  /** False keeps the column on screen: the chooser does not offer it. */
  hideable?: boolean;
  /** The header becomes a sort button. Implied by `sortValue`. */
  sortable?: boolean;
  /** What `sortRows` orders the loaded rows by; null sorts last in either direction. */
  sortValue?: (row: T) => string | number | null;
}

/** The column that titles a phone card and can never be hidden: the one marked, or the first. */
export function primaryColumn<C extends { primary?: boolean }>(
  columns: readonly C[],
): C | undefined {
  return columns.find((c) => c.primary === true) ?? columns[0];
}

/** The name the chooser shows: the label, or the header when it is plain text. */
export function columnLabel<T>(column: GridColumnShape<T>): string | undefined {
  if (column.label !== undefined) return column.label;
  return typeof column.header === 'string' ? column.header : undefined;
}

/**
 * Whether the chooser may hide a column: never the primary column, never one marked
 * `hideable: false`, and never one without a name to show in the menu (an actions column).
 */
export function canHideColumn<T>(
  column: GridColumnShape<T>,
  columns: readonly GridColumnShape<T>[],
): boolean {
  return (
    column !== primaryColumn(columns) &&
    column.hideable !== false &&
    columnLabel(column) !== undefined
  );
}

/** The columns on screen: every column except the hidden ones the chooser may hide. */
export function visibleColumns<C extends GridColumnShape<never>>(
  columns: readonly C[],
  hidden: readonly string[],
): C[] {
  const shown = columns.filter((c) => !hidden.includes(c.id) || !canHideColumn(c, columns));
  // At least one column always stays, whatever a saved view asks for.
  const first = columns[0];
  return shown.length === 0 && first !== undefined ? [first] : shown;
}

/** A sortable header's next order: up first, then down, then back to the list's own order. */
export function nextSort(current: GridSort | null | undefined, columnId: string): GridSort | null {
  if (current?.columnId !== columnId) return { columnId, direction: 'asc' };
  return current.direction === 'asc' ? { columnId, direction: 'desc' } : null;
}

export function isSortable<T>(column: GridColumnShape<T>): boolean {
  return column.sortable ?? column.sortValue !== undefined;
}

/** The selection with one row ticked or unticked. */
export function toggleRowSelection(selected: ReadonlySet<string>, key: string): Set<string> {
  const next = new Set(selected);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

/** Select all: ticks every loaded row, or unticks them all when every one is already ticked. */
export function toggleAllSelection(
  selected: ReadonlySet<string>,
  keys: readonly string[],
): Set<string> {
  const next = new Set(selected);
  const all = keys.length > 0 && keys.every((k) => next.has(k));
  for (const key of keys) {
    if (all) next.delete(key);
    else next.add(key);
  }
  return next;
}

/** How many of the loaded rows are ticked, for the header checkbox. */
export function selectionState(
  selected: ReadonlySet<string>,
  keys: readonly string[],
): 'none' | 'some' | 'all' {
  const count = keys.filter((k) => selected.has(k)).length;
  if (count === 0) return 'none';
  return count === keys.length ? 'all' : 'some';
}
