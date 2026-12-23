import type {
  FunnelGroup,
  JobCostVarianceView,
  QuoteOrderGroup,
  ReportKey,
} from '@shakti/contracts';

// The report library: the contract values browser code reads (see `contract-values.ts`).

// RP1a the report library (docs/03-roadmap-appendix/phase6.md §5).
/** The library's reports, in the order the library lists them (`REPORT_KEYS`). */
export const REPORT_KEYS = [
  'funnel',
  'ad_roi',
  'quote_to_order',
  'fulfilment',
  'project_cycle',
  'loan_status',
  'subsidy_status',
  'stock_valuation',
  // RP1b: job-cost variance and incentive statements.
  'job_cost_variance',
  'incentive_statements',
] as const satisfies readonly ReportKey[];

/** How the funnel groups its leads (`FUNNEL_GROUPS`). */
export const FUNNEL_GROUPS = [
  'source',
  'campaign',
  'caller',
  'segment',
] as const satisfies readonly FunnelGroup[];

/** How quote to order groups its quotes (`QUOTE_ORDER_GROUPS`). */
export const QUOTE_ORDER_GROUPS = [
  'segment',
  'caller',
] as const satisfies readonly QuoteOrderGroup[];

/** How the job-cost variance shows its jobs (`JOB_COST_VARIANCE_VIEWS`, RP1b). */
export const JOB_COST_VARIANCE_VIEWS = [
  'job',
  'segment',
  'engineer',
] as const satisfies readonly JobCostVarianceView[];

/**
 * Every grouping a report offers, as the Activity log names them; RP1b's variance records its
 * view as its grouping (`job`, `engineer`).
 */
export const REPORT_GROUPS = [
  'source',
  'campaign',
  'caller',
  'segment',
  'job',
  'engineer',
] as const;

/** The longest period a report reads, in days (`REPORT_PERIOD_DAYS_MAX`). */
export const REPORT_PERIOD_DAYS_MAX = 366;

/** The most rows each report keeps (`REPORT_ROWS_MAX`). */
export const REPORT_ROWS_MAX = {
  funnel: 500,
  ad_roi: 500,
  quote_to_order: 500,
  fulfilment: 10,
  project_cycle: 200,
  loan_status: 20,
  subsidy_status: 20,
  stock_valuation: 2000,
  // RP1b
  job_cost_variance: 500,
  incentive_statements: 500,
} as const satisfies Record<ReportKey, number>;
