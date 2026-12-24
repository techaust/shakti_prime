'use client';

import { PlainTable } from '@shakti/ui/plain-table';
import type { ReactNode } from 'react';

export interface RowsColumn {
  id: string;
  label: string;
  numeric?: boolean;
}

export interface RowsItem {
  key: string;
  /** The row's name: the first cell of the table, the card's title on a phone. */
  title: ReactNode;
  cells: Readonly<Record<string, ReactNode>>;
  actions?: ReactNode;
}

/**
 * Rows given as one list of columns and their cells, drawn by the kit's plain table, and a card each
 * on a phone (docs/08-design-system.md §5).
 */
export function RowsTable({
  caption,
  titleLabel,
  columns,
  rows,
  actionsLabel,
}: {
  caption: string;
  titleLabel: string;
  columns: readonly RowsColumn[];
  rows: readonly RowsItem[];
  actionsLabel: string;
}) {
  return (
    <PlainTable
      caption={caption}
      columns={[
        { id: 'title', header: titleLabel, primary: true, cell: (row: RowsItem) => row.title },
        ...columns.map(({ id, label, numeric }) => ({
          id,
          header: label,
          cell: (row: RowsItem) => row.cells[id],
          ...(numeric === true ? { numeric, align: 'end' as const } : {}),
        })),
      ]}
      rows={rows}
      rowKey={(row) => row.key}
      {...(rows.some((row) => row.actions !== undefined)
        ? { actions: { label: actionsLabel, cell: (row: RowsItem) => row.actions } }
        : {})}
    />
  );
}
