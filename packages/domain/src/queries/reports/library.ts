import {
  hasGrant,
  LIBRARY_REPORTS,
  REPORT_LIBRARY_GROUPS,
  type LibraryReport,
  type PermissionKey,
  type Principal,
  type ReportDates,
  type ReportKey,
  type ReportLibraryDto,
  type ReportLibraryGroup,
  type Scope,
} from '@shakti/contracts';
import { REPORT_ANY_GRANT, REPORT_GRANT } from './shared';

interface Need {
  permission: PermissionKey;
  minScope: Scope;
}

interface Entry {
  group: ReportLibraryGroup;
  dates: ReportDates;
  /** Every one of these. */
  needs: readonly Need[];
  /** One of these at least, when there are any. */
  anyOf?: readonly Need[] | undefined;
}

/** The report library's own grant, which its reports' queries check first (`requireReport()`). */
const LIBRARY: Need = { permission: 'reports.read', minScope: 'team' };
/** The company's stock, which the stock reports' queries check; they ask for no other grant. */
const STOCK: Need = { permission: 'inventory.stock.read', minScope: 'entity' };

/** A report of the library's own, with the grants its query checks. */
const own = (group: ReportLibraryGroup, dates: ReportDates, ...reports: ReportKey[]): Entry => ({
  group,
  dates,
  needs: [LIBRARY, ...reports.flatMap((report) => REPORT_GRANT[report])],
  anyOf: reports.flatMap((report) => REPORT_ANY_GRANT[report] ?? []),
});
const stock = (dates: ReportDates): Entry => ({ group: 'stock', dates, needs: [STOCK] });

const ENTRIES: Readonly<Record<LibraryReport, Entry>> = {
  leads_and_orders: own('sales', 'period', 'funnel', 'ad_roi'),
  quote_to_order: own('sales', 'period', 'quote_to_order'),
  fulfilment: own('sales', 'period', 'fulfilment'),
  stock_on_hand: stock('now'),
  backorders: stock('now'),
  stock_ageing: stock('now'),
  movements: stock('period'),
  // Its page is a stock page for a reader of costs, open without the library's grant.
  stock_valuation: {
    group: 'stock',
    dates: 'day',
    needs: [STOCK, ...REPORT_GRANT.stock_valuation],
  },
  purchase_orders: stock('period'),
  job_cost_variance: own('projects', 'period', 'job_cost_variance'),
  project_cycle: own('projects', 'period', 'project_cycle'),
  subsidy_status: own('projects', 'period', 'subsidy_status'),
  // The payments due by age have a page of their own, whose query checks `finance.read`.
  payments_due: {
    group: 'money',
    dates: 'now',
    needs: [LIBRARY, { permission: 'finance.read', minScope: 'own' }],
  },
  loan_status: own('money', 'period', 'loan_status'),
  incentive_statements: own('people', 'month', 'incentive_statements'),
};

/**
 * The one library's reports for a person's grants (docs/runs/phase7/vs-insight.md point 1), group by
 * group in the library's order; a group with nothing to read is left out. Each report is listed to
 * exactly the holders of the grants its own query checks, so nobody is offered a report that
 * refuses them, and nobody gained or lost one when the stock reports moved in: a reader of the
 * company's stock without `reports.read` (the Store Manager) has the stock reports alone. Pure: what
 * a report shows is decided where it is read.
 */
export function reportLibrary(permissions: Principal['permissions']): ReportLibraryDto {
  const holds = (need: Need) => hasGrant(permissions, need.permission, need.minScope);
  const listed = LIBRARY_REPORTS.filter((report) => {
    const { needs, anyOf = [] } = ENTRIES[report];
    return needs.every(holds) && (anyOf.length === 0 || anyOf.some(holds));
  });
  return REPORT_LIBRARY_GROUPS.map((group) => ({
    group,
    reports: listed
      .filter((report) => ENTRIES[report].group === group)
      .map((report) => ({ report, dates: ENTRIES[report].dates })),
  })).filter((g) => g.reports.length > 0);
}
