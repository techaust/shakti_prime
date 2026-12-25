import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ColumnId, ReportTable } from '../../screens/inventory-reports';
import { InventoryReportGrid } from './reports-grid';

/** The headings of a report's table in the order the page shows them, from the file's own order. */
function shown(ids: readonly ColumnId[], numbers: readonly ColumnId[]): string[] {
  const table: ReportTable = {
    columns: ids.map((id) => ({ id, heading: id, numeric: numbers.includes(id) })),
    rows: [{ key: 'one', cells: ids.map((id) => ({ text: `a ${id}` })) }],
  };
  const html = renderToStaticMarkup(
    <InventoryReportGrid table={table} caption="Stock" empty="None" />,
  );
  return [...html.matchAll(/<th [^>]*>([^<]+)<\/th>/g)].map(([, heading]) => heading ?? '');
}

describe('a stock report on the page', () => {
  it('has the figure it is opened for right after the name, and the rest in the order of the file (N3)', () => {
    expect(
      shown(
        ['code', 'item', 'category', 'hub', 'unit', 'onHand', 'reserved', 'free', 'inQuarantine'],
        ['onHand', 'reserved', 'free', 'inQuarantine'],
      ),
    ).toEqual([
      'item',
      'free',
      'code',
      'category',
      'hub',
      'unit',
      'onHand',
      'reserved',
      'inQuarantine',
    ]);
    expect(
      shown(
        ['code', 'item', 'category', 'unit', 'onHand', 'hubs', 'lastMoved', 'daysSince'],
        ['onHand', 'daysSince'],
      ).slice(0, 3),
    ).toEqual(['item', 'daysSince', 'code']);
    // The day of a movement leads, as it does in the file.
    expect(shown(['movedAt', 'code', 'item', 'unit', 'qty'], ['qty'])).toEqual([
      'movedAt',
      'item',
      'qty',
      'code',
      'unit',
    ]);
    expect(
      shown(['code', 'item', 'unit', 'waiting', 'since', 'order', 'expected'], ['waiting']),
    ).toEqual(['item', 'waiting', 'expected', 'code', 'unit', 'since', 'order']);
  });

  it('names a row without an item by its first column', () => {
    expect(shown(['reason', 'movements', 'items'], ['movements', 'items'])).toEqual([
      'reason',
      'movements',
      'items',
    ]);
    expect(
      shown(
        ['vendor', 'orders', 'overdue', 'ordered', 'received'],
        ['orders', 'overdue', 'received'],
      ),
    ).toEqual(['vendor', 'ordered', 'received', 'orders', 'overdue']);
  });
});
