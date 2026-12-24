import type { StockCheckTallySource } from '@shakti/contracts';

// Tally's stock figure against ours: the contract values browser code reads (see `contract-values.ts`).

// FN4 stock valuation reconciliation: where Tally's figure came from, and the note and reason
// limits.
export const STOCK_CHECK_TALLY_SOURCES = [
  'entered',
  'connector',
] as const satisfies readonly StockCheckTallySource[];

export const STOCK_CHECK_NOTE_MAX = 500;

export const STOCK_CHECK_REASON_MAX = 300;
