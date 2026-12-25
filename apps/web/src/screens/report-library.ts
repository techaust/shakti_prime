// The one library of reports as its page lists it (docs/runs/phase7/vs-insight.md point 1): where each
// report opens, and which of them a person may read. Read on the server, where the grants are.

import type { LibraryReport, Principal } from '@shakti/contracts';
import { reportLibrary } from '@shakti/domain';
import type { Route } from 'next';
import { REPORT_SLUGS } from './inventory-reports';
import { JOB_COST_VARIANCE_PATH } from './margins';

/** Each report's address; the last three are pages of their own areas. */
export const REPORT_PATHS = {
  leads_and_orders: '/reports/funnel',
  quote_to_order: '/reports/quote_to_order',
  fulfilment: '/reports/fulfilment',
  stock_on_hand: `/reports/${REPORT_SLUGS.stock_on_hand}`,
  backorders: `/reports/${REPORT_SLUGS.backorders}`,
  stock_ageing: `/reports/${REPORT_SLUGS.ageing}`,
  movements: `/reports/${REPORT_SLUGS.movements}`,
  purchase_orders: `/reports/${REPORT_SLUGS.purchase_orders}`,
  job_cost_variance: JOB_COST_VARIANCE_PATH,
  project_cycle: '/reports/project_cycle',
  subsidy_status: '/reports/subsidy_status',
  loan_status: '/reports/loan_status',
  stock_valuation: '/inventory/valuation',
  payments_due: '/finance/ageing',
  incentive_statements: '/hr/incentives',
} as const satisfies Record<LibraryReport, string>;

export const reportPath = (report: LibraryReport) => REPORT_PATHS[report] as Route;

/** Whether a person's grants open a report, as the library lists it to them. */
export const opensReport = (permissions: Principal['permissions'], report: LibraryReport) =>
  reportLibrary(permissions).some((g) => g.reports.some((r) => r.report === report));
