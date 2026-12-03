// The stock reports' pages (H4, docs/03-roadmap-appendix/phase3.md §8.2, brief point 4): their
// addresses, the filters read from the address, and each answer as a table of plain text, which
// the page shows and the download saves as a CSV file. Pure, so the pages, the download and their
// tests share it; only types come from the contracts.

import type {
  BinKind,
  InventoryReport,
  InventoryReportExportDto,
  ItemCategory,
  PurchaseOrderReportView,
  StockReason,
} from '@shakti/contracts';
import type { Route } from 'next';
import {
  BIN_KINDS,
  INVENTORY_REPORTS,
  ITEM_CATEGORIES,
  PURCHASE_ORDER_REPORT_VIEWS,
  STOCK_REASONS,
} from './contract-values';
import { csvText } from './csv';
import { formatDate, formatDateTime, formatRupees } from './format';

export type { InventoryReport };

/** Each report's address under `/inventory/reports/`. */
export const REPORT_SLUGS: Record<InventoryReport, string> = {
  stock_on_hand: 'stock-on-hand',
  movements: 'movements',
  ageing: 'ageing',
  backorders: 'backorders',
  purchase_orders: 'purchase-orders',
};

/** The report an address names, or undefined. */
export function reportOfSlug(slug: string): InventoryReport | undefined {
  return INVENTORY_REPORTS.find((key) => REPORT_SLUGS[key] === slug);
}

/** A report's address with its query, empty values left out. */
export function reportHref(key: InventoryReport, query: Record<string, string | undefined>): Route {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(name, value);
  }
  const text = params.toString();
  return `/inventory/reports/${REPORT_SLUGS[key]}${text === '' ? '' : `?${text}`}` as Route;
}

type Query = Record<string, string | string[] | undefined>;

const one = (raw: string | string[] | undefined): string | undefined =>
  Array.isArray(raw) ? raw[0] : raw;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function pick<T extends string>(list: readonly T[], raw: string | undefined): T | undefined {
  return list.find((value) => value === raw);
}

/** The filters of a report as its download takes them, read from the page's address. */
export type ReportFilters =
  | {
      report: 'stock_on_hand';
      filters: {
        hubId?: string;
        category?: ItemCategory;
        binKind?: BinKind;
        belowReorder: boolean;
      };
    }
  | { report: 'movements'; filters: { from?: string; to?: string; reason?: StockReason } }
  | { report: 'ageing'; filters: { noMovement: boolean } }
  | { report: 'backorders'; filters: Record<string, never> }
  | {
      report: 'purchase_orders';
      filters: { from?: string; to?: string; view: PurchaseOrderReportView };
    };

/** A report's filters from its address; anything unknown is left out. */
export function reportFilters(key: InventoryReport, query: Query): ReportFilters {
  const date = (name: string) => {
    const value = one(query[name]);
    return value !== undefined && DATE.test(value) ? value : undefined;
  };
  const period = (): { from?: string; to?: string } => {
    const from = date('from');
    const to = date('to');
    return { ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) };
  };
  switch (key) {
    case 'stock_on_hand': {
      const hubId = one(query.hubId);
      const category = pick(ITEM_CATEGORIES, one(query.category));
      const binKind = pick(BIN_KINDS, one(query.binKind));
      const belowReorder = one(query.belowReorder) === '1';
      return {
        report: key,
        filters: {
          ...(hubId !== undefined && UUID.test(hubId) ? { hubId } : {}),
          ...(category === undefined ? {} : { category }),
          // The rules below their level are read by hub and category only.
          ...(binKind === undefined || belowReorder ? {} : { binKind }),
          belowReorder,
        },
      };
    }
    case 'movements': {
      const reason = pick(STOCK_REASONS, one(query.reason));
      return { report: key, filters: { ...period(), ...(reason === undefined ? {} : { reason }) } };
    }
    case 'ageing':
      return { report: key, filters: { noMovement: one(query.noMovement) === '1' } };
    case 'backorders':
      return { report: key, filters: {} };
    case 'purchase_orders': {
      const view = pick(PURCHASE_ORDER_REPORT_VIEWS, one(query.view)) ?? 'vendors';
      // Only the vendors' view reads a period; the home's lists have none.
      return { report: key, filters: view === 'vendors' ? { ...period(), view } : { view } };
    }
  }
}

/** The page's cursor, from its address. */
export function cursorParam(query: Query): string | undefined {
  const cursor = one(query.cursor);
  return cursor !== undefined && cursor.length > 0 && cursor.length <= 512 ? cursor : undefined;
}

/** The words a table needs, as plain text, so the server and the browser build the same table. */
export interface ReportWords {
  columns: Record<ColumnId, string>;
  categories: Record<string, string>;
  units: Record<string, string>;
  reasons: Record<string, string>;
  orderStates: Record<string, string>;
  receiptStates: Record<string, string>;
  yes: string;
}

/**
 * A cell: its text, the instant it names when it is a date, and the page it opens on the screen
 * (an order's number opens the order; the file holds the text alone).
 */
export interface ReportCell {
  text: string;
  time?: string;
  href?: Route;
}

export interface ReportTable {
  columns: { id: ColumnId; heading: string; numeric: boolean }[];
  rows: { key: string; cells: ReportCell[] }[];
}

export const COLUMN_IDS = [
  'code',
  'item',
  'category',
  'hub',
  'unit',
  'onHand',
  'reserved',
  'free',
  'inQuarantine',
  'reorderLevel',
  'onOrder',
  'reason',
  'movements',
  'items',
  'valueIn',
  'valueOut',
  'movedAt',
  'qty',
  'serial',
  'from',
  'to',
  'value',
  'hubs',
  'lastMoved',
  'daysSince',
  'noMovement',
  'waiting',
  'since',
  'order',
  'expected',
  'vendor',
  'orders',
  'lines',
  'linesReceived',
  'linesPart',
  'linesOpen',
  'overdue',
  'ordered',
  'received',
  'status',
  'receipt',
  'receivedAt',
  'drafted',
] as const;
export type ColumnId = (typeof COLUMN_IDS)[number];

const NUMERIC: ReadonlySet<ColumnId> = new Set<ColumnId>([
  'onHand',
  'reserved',
  'free',
  'inQuarantine',
  'reorderLevel',
  'onOrder',
  'movements',
  'items',
  'valueIn',
  'valueOut',
  'qty',
  'value',
  'daysSince',
  'waiting',
  'orders',
  'lines',
  'linesReceived',
  'linesPart',
  'linesOpen',
  'overdue',
  'ordered',
  'received',
]);

/** A quantity in its stock unit as the ledger keeps it, without trailing zeros, Indian grouping. */
export function formatQty(qty: string): string {
  return Number(qty).toLocaleString('en-IN', { maximumFractionDigits: 3 });
}

const count = (n: number) => n.toLocaleString('en-IN');
const text = (value: string): ReportCell => ({ text: value });
const DASH = '–';
/** An instant or a calendar date, as DD-MM-YYYY in India. */
const date = (iso: string | null): ReportCell =>
  iso === null ? text(DASH) : { text: formatDate(iso), time: iso };
const word = (map: Record<string, string>, key: string) => map[key] ?? key;
/** An order's number, opening the order's sheet. */
const order = (poNo: string, id: string): ReportCell => ({
  text: poNo,
  href: `/procurement/orders/${id}` as Route,
});

/** A report's answer as the table its page shows and its file holds, in that order. */
export function reportTable(report: InventoryReportExportDto, words: ReportWords): ReportTable {
  const columns = (ids: readonly ColumnId[]) =>
    ids.map((id) => ({ id, heading: words.columns[id], numeric: NUMERIC.has(id) }));
  const item = (r: { sku: string; itemName: string; unit: string }) => [
    text(r.sku),
    text(r.itemName),
  ];
  switch (report.report) {
    case 'stock_on_hand': {
      const below = report.rows.some((r) => r.reorderLevel !== null);
      return {
        columns: columns([
          'code',
          'item',
          'category',
          'hub',
          'unit',
          'onHand',
          'reserved',
          'free',
          'inQuarantine',
          ...(below ? (['reorderLevel', 'onOrder'] as const) : []),
        ]),
        rows: report.rows.map((r) => ({
          key: `${r.itemId}/${r.hubId}`,
          cells: [
            ...item(r),
            text(word(words.categories, r.category)),
            text(r.hubName),
            text(word(words.units, r.unit)),
            text(formatQty(r.onHand)),
            text(formatQty(r.reserved)),
            text(formatQty(r.free)),
            text(formatQty(r.inQuarantine)),
            ...(below
              ? [
                  text(r.reorderLevel === null ? DASH : formatQty(r.reorderLevel)),
                  text(r.onOrder === null ? DASH : formatQty(r.onOrder)),
                ]
              : []),
          ],
        })),
      };
    }
    case 'movements': {
      if (report.view === 'reasons') {
        return {
          columns: columns([
            'reason',
            'movements',
            'items',
            ...(report.withValues ? (['valueIn', 'valueOut'] as const) : []),
          ]),
          rows: report.rows.map((r) => ({
            key: r.reason,
            cells: [
              text(word(words.reasons, r.reason)),
              text(count(r.movements)),
              text(count(r.items)),
              ...('valueIn' in r
                ? [text(formatRupees(r.valueIn)), text(formatRupees(r.valueOut))]
                : []),
            ],
          })),
        };
      }
      return {
        columns: columns([
          'movedAt',
          'code',
          'item',
          'unit',
          'qty',
          'serial',
          'from',
          'to',
          ...(report.withValues ? (['value'] as const) : []),
        ]),
        rows: report.rows.map((r) => ({
          key: r.id,
          cells: [
            date(r.movedAt),
            ...item(r),
            text(word(words.units, r.unit)),
            text(formatQty(r.qty)),
            text(r.serialNo ?? DASH),
            text(r.from ?? DASH),
            text(r.to ?? DASH),
            ...('value' in r ? [text(formatRupees(r.value))] : []),
          ],
        })),
      };
    }
    case 'ageing':
      return {
        columns: columns([
          'code',
          'item',
          'category',
          'unit',
          'onHand',
          'hubs',
          'lastMoved',
          'daysSince',
          'noMovement',
          ...(report.withValues ? (['value'] as const) : []),
        ]),
        rows: report.rows.map((r) => ({
          key: r.itemId,
          cells: [
            ...item(r),
            text(word(words.categories, r.category)),
            text(word(words.units, r.unit)),
            text(formatQty(r.onHand)),
            text(r.hubCodes.join(', ')),
            date(r.lastMovedAt),
            text(r.daysSince === null ? DASH : count(r.daysSince)),
            text(r.noMovement ? words.yes : ''),
            ...('value' in r ? [text(r.value === null ? DASH : formatRupees(r.value))] : []),
          ],
        })),
      };
    case 'backorders':
      return {
        columns: columns(['code', 'item', 'unit', 'waiting', 'since', 'order', 'expected']),
        rows: report.rows.map((r) => ({
          key: r.id,
          cells: [
            ...item(r),
            text(word(words.units, r.unit)),
            text(formatQty(r.waiting)),
            date(r.queuedAt),
            text(r.soNo ?? DASH),
            date(r.expectedOn),
          ],
        })),
      };
    case 'purchase_orders':
      if (report.view === 'reorder_alerts' || report.view === 'awaiting_approval') {
        return {
          columns: columns(['order', 'vendor', 'hub', 'expected', 'lines', 'drafted']),
          rows: report.rows.map((r) => ({
            key: r.id,
            cells: [
              order(r.poNo, r.id),
              text(r.vendorName),
              text(r.hubName),
              date(r.expectedAt),
              text(count(r.lines)),
              date(r.createdAt),
            ],
          })),
        };
      }
      if (report.view === 'received_today') {
        return {
          columns: columns(['receipt', 'order', 'vendor', 'hub', 'receivedAt', 'lines', 'status']),
          rows: report.rows.map((r) => ({
            key: r.id,
            cells: [
              text(r.grnNo),
              order(r.poNo, r.purchaseOrderId),
              text(r.vendorName),
              text(r.hubName),
              { text: formatDateTime(r.receivedAt), time: r.receivedAt },
              text(count(r.lines)),
              text(word(words.receiptStates, r.state)),
            ],
          })),
        };
      }
      if (report.view === 'overdue') {
        return {
          columns: columns([
            'order',
            'vendor',
            'hub',
            'status',
            'expected',
            'lines',
            'linesReceived',
          ]),
          rows: report.rows.map((r) => ({
            key: r.id,
            cells: [
              order(r.poNo, r.id),
              text(r.vendorName),
              text(r.hubName),
              text(word(words.orderStates, r.state)),
              date(r.expectedAt),
              text(count(r.lines)),
              text(count(r.linesReceived)),
            ],
          })),
        };
      }
      if (report.view !== 'vendors') return assertNever(report);
      return {
        columns: columns([
          'vendor',
          'orders',
          'lines',
          'linesReceived',
          'linesPart',
          'linesOpen',
          'overdue',
          ...(report.withValues ? (['ordered', 'received'] as const) : []),
        ]),
        rows: report.rows.map((r) => ({
          key: r.vendorId,
          cells: [
            text(r.vendorName),
            text(count(r.orders)),
            text(count(r.lines)),
            text(count(r.linesReceived)),
            text(count(r.linesPart)),
            text(count(r.linesOpen)),
            text(count(r.overdue)),
            ...('ordered' in r
              ? [text(formatRupees(r.ordered)), text(formatRupees(r.received))]
              : []),
          ],
        })),
      };
  }
}

function assertNever(value: never): never {
  throw new Error(`a report this page does not draw: ${JSON.stringify(value)}`);
}

/** A table as a CSV file's text: its headings, then its rows. */
export function reportCsv(table: ReportTable): string {
  return csvText([
    table.columns.map((c) => c.heading),
    ...table.rows.map((row) => row.cells.map((cell) => cell.text)),
  ]);
}
