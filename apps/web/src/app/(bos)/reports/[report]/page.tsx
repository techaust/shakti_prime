import { hasGrant } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound, redirect } from 'next/navigation';
import {
  PeriodReportPage,
  type PageReport,
} from '../../../../components/reports/period-report-page';
import { StockReportPage } from '../../../../components/reports/stock-report-page';
import { reportOfSlug } from '../../../../screens/inventory-reports';
import { movedReportAddress } from '../../../../screens/report-addresses';
import type { Query } from '../../../../screens/report-choices';
import { opensReport } from '../../../../screens/report-library';
import { reportsAccess, reportsTitle } from '../../../../screens/reports-access';
import { isPeriodReport } from '../../../../screens/reports';

export const dynamic = 'force-dynamic';

/** The library's name of each report read here. */
const NAMES = {
  funnel: 'leads_and_orders',
  quote_to_order: 'quote_to_order',
  fulfilment: 'fulfilment',
  project_cycle: 'project_cycle',
  loan_status: 'loan_status',
  subsidy_status: 'subsidy_status',
  stock_on_hand: 'stock_on_hand',
  movements: 'movements',
  ageing: 'stock_ageing',
  backorders: 'backorders',
  purchase_orders: 'purchase_orders',
} as const;

/** Which report an address names: one over a period, one of the stock, or none. */
function reportAt(slug: string) {
  const stock = reportOfSlug(slug);
  if (stock !== undefined) return { kind: 'stock' as const, report: stock };
  if (isPeriodReport(slug) && slug !== 'ad_roi') {
    return { kind: 'period' as const, report: slug satisfies PageReport };
  }
  return undefined;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ report: string }>;
}): Promise<Metadata> {
  const found = reportAt((await params).report);
  if (found === undefined) return {};
  const { principal } = await reportsAccess();
  const name = NAMES[found.report];
  // The tab names a report to whoever may read it, as the library does.
  if (!opensReport(principal.permissions, name)) return {};
  const t = await getTranslations('reportPages.library.reports');
  return reportsTitle(t(`${name}.name`));
}

/**
 * One report of the library (`/reports/<report>`, docs/runs/phase7/vs-insight.md): the reports over a
 * period and the five of the stock, each for whoever its own grants open it to. An address that has
 * moved sends the person on with the choices of the link kept.
 */
export default async function ReportRoute({
  params,
  searchParams,
}: {
  params: Promise<{ report: string }>;
  searchParams: Promise<Query>;
}) {
  const screen = await reportsAccess();
  const [{ report: slug }, query] = await Promise.all([params, searchParams]);
  const moved = movedReportAddress(`/reports/${slug}`, query);
  if (moved !== undefined) redirect(moved);
  const found = reportAt(slug);
  if (found === undefined) notFound();
  return found.kind === 'stock' ? (
    <StockReportPage
      report={found.report}
      screen={screen}
      mayExport={(entityId) =>
        hasGrant(
          screen.access.entities.find((e) => e.entityId === entityId)?.grants ?? [],
          'reports.export',
          'entity',
        )
      }
      query={query}
    />
  ) : (
    <PeriodReportPage report={found.report} screen={screen} query={query} />
  );
}
