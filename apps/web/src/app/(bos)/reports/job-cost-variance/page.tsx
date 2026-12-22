import { hasGrant } from '@shakti/contracts';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { readReport } from '../../../../actions/reports';
import { JobCostVarianceScreen } from '../../../../components/reports/job-cost-variance-screen';
import { VarianceDownload } from '../../../../components/reports/variance-download';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { varianceFilters } from '../../../../screens/margins';
import { REPORT_LIBRARY } from '../../../../screens/reports';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('reports');
  return screenTitle(navRequires('reports'), t('entries.job_cost_variance.title'));
}

/**
 * Job costs against budget (`/reports/job-cost-variance`, RP1b point 5, BLUEPRINT §8.8): one
 * company's jobs confirmed in a period, from FN6's queries under the viewer's own grants:
 * `reports.read` (the library's menu entry), and `finance.cost.read` and `finance.read` for the
 * company, without which the page is not found. `?company=`, `?from=`, `?to=`, `?view=` and
 * `?segment=` choose what is read; the Download needs `reports.export` too and is audited.
 */
export default async function JobCostVariancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { principal, access, activeEntityId } = await screenAccess(navRequires('reports'));
  const entry = REPORT_LIBRARY.find((e) => e.key === 'job_cost_variance');
  if (!entry?.requires.every((g) => hasGrant(principal.permissions, g.key, g.scope))) notFound();
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const t = await getTranslations('reports');
  const names = companyNames(access);
  const filters = varianceFilters(query);
  const report = await readReport({ report: 'job_cost_variance', entityId, filters });
  const title = t('entries.job_cost_variance.title');
  const canExport = hasGrant(principal.permissions, 'reports.export', 'team');
  const answer = report.ok && report.data.report === 'job_cost_variance' ? report.data : null;
  return (
    <Page
      title={title}
      description={t('entries.job_cost_variance.line')}
      actions={
        canExport && answer !== null ? (
          <VarianceDownload
            title={title}
            input={{
              report: 'job_cost_variance',
              entityId,
              filters: {
                from: answer.from,
                to: answer.to,
                view: answer.view,
                ...(answer.segment === null ? {} : { segment: answer.segment }),
              },
            }}
          />
        ) : undefined
      }
    >
      {answer !== null ? (
        <JobCostVarianceScreen
          key={`${String(entityId)}/${JSON.stringify(filters)}`}
          report={answer}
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
