import type { JobCostGrouping, JobCostSource, JobCostType } from '@shakti/contracts';

// Job costs: the contract values browser code reads (see `contract-values.ts`).

// FN6 job costing: the kinds of cost, the summary's groupings, what wrote an entry, the longest
// period a list or summary covers, and the most costs a job sheet lists.
export const JOB_COST_TYPES = [
  'material',
  'labour',
  'expense',
  'warranty',
  'other',
] as const satisfies readonly JobCostType[];

export const JOB_COST_GROUPINGS = [
  'company',
  'segment',
  'engineer',
] as const satisfies readonly JobCostGrouping[];

export const JOB_COST_SOURCES = [
  'stock_movement',
  'project_cost_line',
  'expense_line',
  'warranty_replacement',
  'warranty_credit',
] as const satisfies readonly JobCostSource[];

export const JOB_COST_PERIOD_MAX_DAYS = 366;

export const JOB_COST_SHEET_ENTRIES_MAX = 2000;
