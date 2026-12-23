import type {
  IncentiveMode,
  IncentiveRelease,
  StaffRoleKey,
  TargetMetric,
} from '@shakti/contracts';

// Incentives and the monthly salary sheet: the contract values browser code reads (see `contract-values.ts`).

// HR3 incentives: how slabs pay, what releases an accrual, the metrics a payment releases, the
// roles a rule is for, and the limits of a rule's slabs and of a cancel's reason.
export const INCENTIVE_MODES = ['flat', 'stepped'] as const satisfies readonly IncentiveMode[];

export const INCENTIVE_RELEASES = [
  'order_paid',
  'month_confirmed',
] as const satisfies readonly IncentiveRelease[];

export const INCENTIVE_ORDER_METRICS = ['orders', 'kw'] as const satisfies readonly TargetMetric[];

export const INCENTIVE_ROLE_KEYS = [
  'executive',
  'general_manager',
  'sales_team_lead',
  'tele_caller_cc',
  'tele_caller_lc',
  'store_manager',
  'inventory_manager',
  'project_manager',
  'field_engineer',
  'accounts',
  'hr_admin',
] as const satisfies readonly StaffRoleKey[];

export const INCENTIVE_SLABS_MAX = 12;

export const INCENTIVE_SLAB_PCT_MAX = 1000;

export const INCENTIVE_REASON_MAX = 500;

// HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1).
/** Why a version after the first replaces the one before it (`SALARY_SHEET_REASON_MIN`, `_MAX`). */
export const SALARY_SHEET_REASON_MIN = 3;

export const SALARY_SHEET_REASON_MAX = 300;
