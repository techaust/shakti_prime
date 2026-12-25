'use client';

import { DataGrid, EmptyState, type DataGridColumn } from '@shakti/ui';
import Link from 'next/link';
import type { ReportTable } from '../../screens/inventory-reports';

type Row = ReportTable['rows'][number];

/** What each report is opened for, at the right of its rows on a phone; else its last number. */
const FIGURES: ReadonlySet<string> = new Set(['free', 'daysSince', 'qty', 'received']);
/** Beside the numbers, what reads as one word: broken in two it is taken for another. */
const WHOLE: ReadonlySet<string> = new Set(['code', 'serial', 'order', 'receipt']);
/**
 * The columns that stand right after the row's name, in this order, so that what a report is opened
 * for is in sight however narrow the page is; the others may stand further along.
 */
const FIRST: readonly string[] = [
  'free',
  'daysSince',
  'qty',
  'waiting',
  'ordered',
  'received',
  'expected',
];

/**
 * A stock report's table (H4): the server's rows as plain text, quantities in each item's stock
 * unit and money in lakh and crore, a date as `<time>`, an order's number a link to the order.
 * An item goes by its name, any other row by its first column, and the figure the report is opened
 * for stands beside it. The file keeps the order it had.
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
  const given = table.columns.map((column, i) => ({ column, i }));
  const first = FIRST.flatMap((id) => given.filter(({ column }) => column.id === id));
  // What stands before the name but its code, such as the day of a movement, keeps its place.
  const before = given.filter(({ column, i }) => i < named && column.id !== 'code');
  const inOrder = [...new Set([...before, ...given.slice(named, named + 1), ...first, ...given])];
  const columns: DataGridColumn<Row>[] = inOrder.map(({ column, i }) => ({
    id: column.id,
    header: column.heading,
    primary: i === named,
    numeric: column.numeric,
    align: column.numeric ? 'end' : 'start',
    // A long name takes a second line with air around it; a code or a number never breaks.
    className:
      column.numeric || WHOLE.has(column.id)
        ? 'whitespace-nowrap'
        : i === named
          ? 'min-w-40 py-1.5'
          : 'py-1.5',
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
