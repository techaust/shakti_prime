import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { listJobCosts, readJobCostSummary } from '../../../../actions/job-costs';
import { JobCostsScreen, type JobCostsData } from '../../../../components/finance/job-costs-screen';
import { FailureMessage } from '../../../../components/screens/failure';
import { Page } from '../../../../components/shell/page';
import { navRequires } from '../../../../nav';
import { companyNames, screenAccess, screenTitle } from '../../../../screens/access';
import { companyParam } from '../../../../screens/customers';
import { jobCostParams } from '../../../../screens/job-costs';
import { firstFailure } from '../../../../screens/result';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return screenTitle(
    navRequires('finance-job-costs'),
    (await getTranslations('finance.jobCosts'))('title'),
  );
}

/**
 * Finance › Job costs (FN6, docs/03-roadmap-appendix/phase5.md §8.2): the guard asks
 * `finance.cost.read` and `finance.read` for a company, so no cost or margin reaches anyone else.
 * `?company=` chooses the company; `?view=` the jobs (default) or the totals by `segment`,
 * `company` (a reader of every company at `all` scope) or `engineer`; `?from=` and `?to=` the
 * period (this month in India when left out); `?segment=`, `?engineer=` and `?state=` filter the
 * jobs; `?cursor=` pages them.
 */
export default async function JobCostsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const guard = screenAccess(navRequires('finance-job-costs'));
  const { principal, access, activeEntityId, can } = await guard;
  const query = await searchParams;
  const asked = companyParam(query.company);
  if (asked !== undefined && !principal.entityIds.includes(asked)) notFound();
  const entityId = asked ?? activeEntityId ?? principal.entityIds[0];
  if (entityId === undefined) notFound();
  const readsEveryCompany = can('finance.cost.read', 'all') && can('finance.read', 'all');
  const params = jobCostParams(query, readsEveryCompany);
  const period = params.from === undefined ? {} : { from: params.from, to: params.to };
  const t = await getTranslations('finance.jobCosts');
  const names = companyNames(access);
  let data: JobCostsData | undefined;
  let failure;
  if (params.view === 'jobs') {
    const page = await listJobCosts({
      entityId,
      ...period,
      ...(params.segment === undefined ? {} : { segment: params.segment }),
      ...(params.engineerId === undefined ? {} : { engineerId: params.engineerId }),
      ...(params.state === undefined ? {} : { state: params.state }),
      ...(params.cursor === undefined ? {} : { cursor: params.cursor }),
    });
    if (page.ok) data = { view: 'jobs', page: page.data };
    else failure = firstFailure(page);
  } else {
    const summary = await readJobCostSummary({
      ...(params.view === 'company' ? {} : { entityId }),
      ...period,
      by: params.view,
    });
    if (summary.ok) data = { view: params.view, summary: summary.data };
    else failure = firstFailure(summary);
  }
  return (
    <Page title={t('title')} description={t('intro')}>
      {data === undefined ? (
        <FailureMessage failure={failure} />
      ) : (
        <JobCostsScreen
          key={`${String(entityId)}/${JSON.stringify(params)}`}
          entityId={entityId}
          companies={Object.fromEntries(
            principal.entityIds.map((id) => [id, names[id] ?? String(id)]),
          )}
          params={params}
          readsEveryCompany={readsEveryCompany}
          data={data}
        />
      )}
    </Page>
  );
}
