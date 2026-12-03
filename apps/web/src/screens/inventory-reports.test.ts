import type { InventoryReportExportDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  COLUMN_IDS,
  formatQty,
  reportCsv,
  reportFilters,
  reportHref,
  reportOfSlug,
  reportTable,
  type ReportWords,
} from './inventory-reports';

const WORDS: ReportWords = {
  columns: Object.fromEntries(COLUMN_IDS.map((id) => [id, `[${id}]`])) as ReportWords['columns'],
  categories: { pump: 'Pump' },
  units: { nos: 'Piece', metre: 'Metre' },
  reasons: { opening: 'Opening stock' },
  orderStates: { sent: 'Sent' },
  yes: 'Yes',
};

const ID = '01a23b21-3f68-72e3-b63d-930f36132ad1';
const HUB = '01a23b21-3f68-72e3-b63d-7bd2710db02c';

describe('the stock reports’ addresses and filters (H4)', () => {
  it('names each report by its address', () => {
    expect(reportOfSlug('stock-on-hand')).toBe('stock_on_hand');
    expect(reportOfSlug('purchase-orders')).toBe('purchase_orders');
    expect(reportOfSlug('valuation')).toBeUndefined();
    expect(reportHref('ageing', { company: '1', noMovement: '1', cursor: undefined })).toBe(
      '/inventory/reports/ageing?company=1&noMovement=1',
    );
  });

  it('reads only known filters, and no bin kind below reorder level', () => {
    expect(
      reportFilters('stock_on_hand', {
        hubId: HUB,
        category: 'pump',
        binKind: 'quarantine',
        belowReorder: '0',
      }),
    ).toEqual({
      report: 'stock_on_hand',
      filters: { hubId: HUB, category: 'pump', binKind: 'quarantine', belowReorder: false },
    });
    expect(
      reportFilters('stock_on_hand', {
        hubId: 'x',
        category: 'cars',
        binKind: 'quarantine',
        belowReorder: '1',
      }),
    ).toEqual({ report: 'stock_on_hand', filters: { belowReorder: true } });
    expect(
      reportFilters('movements', { from: '2026-11-01', to: 'later', reason: 'opening' }),
    ).toEqual({ report: 'movements', filters: { from: '2026-11-01', reason: 'opening' } });
    expect(reportFilters('purchase_orders', { view: 'overdue', from: '2026-11-01' })).toEqual({
      report: 'purchase_orders',
      filters: { view: 'overdue' },
    });
    expect(reportFilters('purchase_orders', {})).toEqual({
      report: 'purchase_orders',
      filters: { view: 'vendors' },
    });
  });
});

describe('a report as a table and a file', () => {
  it('shows quantities in the stock unit without trailing zeros, in Indian grouping', () => {
    expect(formatQty('17.000')).toBe('17');
    expect(formatQty('2.500')).toBe('2.5');
    expect(formatQty('125000.125')).toBe('1,25,000.125');
  });

  it('has value columns only when the answer carries values', () => {
    const base = {
      report: 'movements',
      entityId: 1,
      from: '2026-11-01',
      to: '2026-11-30',
      view: 'reasons',
    } as const;
    const plain = reportTable(
      { ...base, withValues: false, rows: [{ reason: 'opening', movements: 1200, items: 3 }] },
      WORDS,
    );
    expect(plain.columns.map((c) => c.id)).toEqual(['reason', 'movements', 'items']);
    expect(plain.rows[0]?.cells.map((c) => c.text)).toEqual(['Opening stock', '1,200', '3']);
    const valued = reportTable(
      {
        ...base,
        withValues: true,
        rows: [
          { reason: 'opening', movements: 1, items: 1, valueIn: '125000.00', valueOut: '0.00' },
        ],
      },
      WORDS,
    );
    expect(valued.columns.map((c) => c.id)).toEqual([
      'reason',
      'movements',
      'items',
      'valueIn',
      'valueOut',
    ]);
    expect(valued.rows[0]?.cells.map((c) => c.text)).toEqual([
      'Opening stock',
      '1',
      '1',
      '₹1,25,000.00',
      '₹0.00',
    ]);
  });

  it('keeps dates as instants for the page and words for the file', () => {
    const answer: InventoryReportExportDto = {
      report: 'backorders',
      entityId: 1,
      nextCursor: null,
      rows: [
        {
          id: ID,
          itemId: ID,
          sku: 'PMP-5HP',
          itemName: 'Submersible pump 5 HP',
          unit: 'nos',
          category: 'pump',
          waiting: '2.000',
          queuedAt: '2026-11-30T20:00:00.000Z',
          salesOrderId: null,
          soNo: null,
          expectedOn: '2026-12-15',
        },
      ],
    };
    const table = reportTable(answer, WORDS);
    expect(table.rows[0]?.cells).toEqual([
      { text: 'PMP-5HP' },
      { text: 'Submersible pump 5 HP' },
      { text: 'Piece' },
      { text: '2' },
      { text: '01-12-2026', time: '2026-11-30T20:00:00.000Z' },
      { text: '–' },
      { text: '15-12-2026', time: '2026-12-15' },
    ]);
    expect(reportCsv(table)).toBe(
      '[code],[item],[unit],[waiting],[since],[order],[expected]\r\n' +
        'PMP-5HP,Submersible pump 5 HP,Piece,2,01-12-2026,–,15-12-2026\r\n',
    );
  });
});
