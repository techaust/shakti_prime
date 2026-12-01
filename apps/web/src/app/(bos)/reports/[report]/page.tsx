import { hasGrant, type ExportReportInput } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { readReport } from '../../../../actions/reports';
import { DownloadReport } from '../../../../components/reports/download-report';
import { ReportScreen } from '../../../../components/reports/report-screen';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { isPeriodReport, REPORT_LIBRARY, reportFilters } from '../../../../screens/reports';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ report: string }>;
}): Promise<Metadata> {
  const { report } = await params;
  if (!isPeriodReport(report)) return {};
  const t = await getTranslations('reports');
  return screenTitle(navRequires('reports'), t(`entries.${report}.title`));
}

/**
 * One report of the library (`/reports/<report>`, RP1a): `reports.read` and the report's own
 * grant, one company over a period of dates in India. `?company=`, `?from=`, `?to=` and, where
 * the report has them, `?group=` and `?segment=` choose what is read; the Download needs
 * `reports.export` too and is audited.
 */
export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ report: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, activeEntityId } = await screenAccess(navRequires('reports'));
  const { report: key } = await params;
  if (!isPeriodReport(key)) notFound();
  const entry = REPORT_LIBRARY.find((e) => e.key === key);
  if (!entry?.requires.every((g) => hasGrant(principal.permissions, g.key, g.scope))) notFound();
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const t = await getTranslations('reports');
  const names = companyNames(access);
  const filters = reportFilters(key, query);
  const report = await readReport({ report: key, entityId, filters });
  const title = t(`entries.${key}.title`);
  const canExport = hasGrant(principal.permissions, 'reports.export', 'team');
  return (
    <Page
      title={title}
      description={t(`entries.${key}.line`)}
      actions={
        canExport && report.ok && report.data.report !== 'stock_valuation' ? (
          <DownloadReport
            title={title}
            input={
              {
                report: key,
                entityId,
                filters: { ...filters, from: report.data.from, to: report.data.to },
              } as ExportReportInput
            }
          />
        ) : undefined
      }
    >
      {key === 'ad_roi' ? <p className="text-text-muted text-sm">{t('noSpend')}</p> : null}
      {report.ok && report.data.report !== 'stock_valuation' ? (
        <ReportScreen
          key={`${String(entityId)}/${JSON.stringify(filters)}`}
          report={report.data}
          companies={Object.fromEntries(
            principal.entityIds.map((id) => [id, names[id] ?? String(id)]),
          )}
        />
      ) : (
        <FailureMessage failure={firstFailure(report)} />
      )}
    </Page>
  );
}
