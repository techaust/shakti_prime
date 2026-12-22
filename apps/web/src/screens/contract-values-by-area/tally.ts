import type { TallyCompanyProblem, TallyConnectorAlert } from '@shakti/contracts';

// The Tally connector: the contract values browser code reads (see `contract-values.ts`).

// TC2 Tally ingest.
/** Why a connector is not reading a Tally company, from its heartbeat. */
export const TALLY_COMPANY_PROBLEMS = [
  'no_books_from',
  'tally_behind_bos',
  'waiting_on_bos',
  'snapshot_too_large',
] as const satisfies readonly TallyCompanyProblem[];

/** The alerts the jobs check raises about a connector. */
export const TALLY_CONNECTOR_ALERTS = [
  'silent',
  'rows_held',
] as const satisfies readonly TallyConnectorAlert[];

/** A daily Tally snapshot's states. */
export const TALLY_SNAPSHOT_STATES = [
  'receiving',
  'applied',
  'held',
  'confirmed',
  'superseded',
] as const;
