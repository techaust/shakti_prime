'use client';

import { DataGrid, EmptyState, type DataGridColumn } from '@shakti/ui';
import type { ReportTable } from '../../screens/inventory-reports';

type Row = ReportTable['rows'][number];

/**
 * A stock report's table (H4): the server's rows as plain text, quantities in each item's stock
 * unit and money in lakh and crore, a date as `<time>`. The first column names the row.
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
  const columns: DataGridColumn<Row>[] = table.columns.map((column, i) => ({
    id: column.id,
    header: column.heading,
    primary: i === 0,
    numeric: column.numeric,
    align: column.numeric ? 'end' : 'start',
    cell: (row) => {
      const cell = row.cells[i];
      if (cell === undefined) return '';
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
