import type {
  BinKind,
  EditableBinKind,
  SerialState,
  StockAdjustment,
  StockCountLineState,
  StockCountScope,
  StockCountState,
  StockItemsOnly,
  StockReason,
  WarehouseKind,
} from '@shakti/contracts';

// Hubs, bins, serials and stock counts: the contract values browser code reads (see `contract-values.ts`).

// H1 stock ledger
/** A hub's kinds, in the order the hub form offers them. */
export const WAREHOUSE_KINDS = [
  'godown',
  'factory',
  'transit',
] as const satisfies readonly WarehouseKind[];

/** A bin's kinds. */
export const BIN_KINDS = [
  'storage',
  'receiving',
  'dispatch',
  'quarantine',
  'surplus',
  'transit',
] as const satisfies readonly BinKind[];

/** The kinds a person gives a bin. */
export const EDITABLE_BIN_KINDS = [
  'storage',
  'quarantine',
  'surplus',
] as const satisfies readonly EditableBinKind[];

/** The states of a serial. */
export const SERIAL_STATES = [
  'in_stock',
  'reserved',
  'picked',
  'in_transit',
  'with_customer',
  'faulty',
  'with_supplier',
  'scrapped',
] as const satisfies readonly SerialState[];

/** Why stock moved. */
export const STOCK_REASONS = [
  'opening',
  'receipt',
  'transfer',
  'pick',
  'issue',
  'return_customer',
  'return_supplier',
  'adjust_gain',
  'adjust_loss',
  'damage',
  'count',
  'warranty_replacement',
  'surplus_in',
  'surplus_out',
  'reversal',
] as const satisfies readonly StockReason[];

/** The adjustments the Adjust dialog offers. */
export const STOCK_ADJUSTMENTS = [
  'gain',
  'loss',
  'damage',
] as const satisfies readonly StockAdjustment[];

// H3 stock counts
/** A stock count's states (the `stock-count` machine), in the order a count moves. */
export const STOCK_COUNT_STATES = [
  'open',
  'counting',
  'review',
  'posted',
  'cancelled',
] as const satisfies readonly StockCountState[];

/** What a count covers. */
export const STOCK_COUNT_SCOPES = [
  'hub',
  'bins',
  'items',
] as const satisfies readonly StockCountScope[];

/** What the overview counts of the items a company holds, each a filter of All items. */
export const STOCK_ITEMS_ONLY = [
  'to_put_away',
  'no_movement',
  'in_quarantine',
] as const satisfies readonly StockItemsOnly[];

/** Where an item in a bin stands for its counter. */
export const STOCK_COUNT_LINE_STATES = [
  'to_count',
  'counted',
  'recount',
] as const satisfies readonly StockCountLineState[];
