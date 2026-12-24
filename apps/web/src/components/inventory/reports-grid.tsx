'use client';

import { DataGrid, EmptyState, type DataGridColumn } from '@shakti/ui';
import Link from 'next/link';
import type { ReportTable } from '../../screens/inventory-reports';

type Row = ReportTable['rows'][number];

/** What each report is opened for, at the right of its rows on a phone; else its last number. */
const FIGURES: ReadonlySet<string> = new Set(['free', 'daysSince', 'qty']);

/**
 * A stock report's table (H4): the server's rows as plain text, quantities in each item's stock
 * unit and money in lakh and crore, a date as `<time>`, an order's number a link to the order.
 * An item goes by its name, with its code after it; any other row by its first column. The file
 * keeps the order it had.
 */
export function InventoryReportGrid({
  table,
  caption,
  empty,
}: {
  table: ReportTable;
  caption: string;
  empty: string;
}) {
  const item = table.columns.findIndex((column) => column.id === 'item');
  const named = item === -1 ? 0 : item;
  const inOrder = table.columns.map((column, i) => ({ column, i }));
  // The name people use stands before the code beside it.
  if (item > 0 && table.columns[item - 1]?.id === 'code') {
    inOrder.splice(item - 1, 0, ...inOrder.splice(item, 1));
  }
  const columns: DataGridColumn<Row>[] = inOrder.map(({ column, i }) => ({
    id: column.id,
    header: column.heading,
    primary: i === named,
    numeric: column.numeric,
    align: column.numeric ? 'end' : 'start',
    ...(FIGURES.has(column.id) ? { phonePlace: 'end' as const } : {}),
    cell: (row) => {
      const cell = row.cells[i];
      if (cell === undefined) return '';
      if (cell.href !== undefined) {
        return (
          <Link
            href={cell.href}
            className="text-accent-text font-medium underline-offset-4 hover:underline"
          >
            {cell.text}
          </Link>
        );
      }
      return cell.time === undefined ? cell.text : <time dateTime={cell.time}>{cell.text}</time>;
    },
  }));
  return (
    <DataGrid
      caption={caption}
      columns={columns}
      rows={table.rows}
      rowKey={(row) => row.key}
      empty={<EmptyState message={empty} />}
    />
  );
}
