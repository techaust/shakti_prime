import type { ImportJobState, ImportKind } from '@shakti/contracts';

// Imports: the contract values browser code reads (see `contract-values.ts`).

/** The import kinds a job may be created for today. */
export const IMPLEMENTED_IMPORT_KINDS = [
  'leads',
  'accounts',
  'pin_codes',
  // U1 vendors.
  'vendors',
  // H1 stock ledger
  'opening_stock',
  // C5: the catalogue's items.
  'items',
  // R3 warranty claims: the installed base.
  'installed_base',
] as const satisfies readonly ImportKind[];

/** The most sites later rows of one customer add to it from one file (`MORE_SITES_MAX`). */
export const MORE_SITES_MAX = 100;

/** The name of a column whose cells stand past the file's headings (`IMPORT_PAST_HEADINGS`). */
export const IMPORT_PAST_HEADINGS = /^No heading \d+/;

export const IMPORT_JOB_STATES = [
  'uploaded',
  'mapped',
  'previewed',
  'committing',
  'committed',
  'rolled_back',
  'failed',
  'discarded',
] as const satisfies readonly ImportJobState[];
