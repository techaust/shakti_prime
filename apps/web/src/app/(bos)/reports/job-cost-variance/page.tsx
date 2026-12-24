import { istCalendarDate } from '@shakti/domain';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { readJobCostsAgainstBudget } from '../../../../actions/reports';
import { CountedJobTabs, JobTabs } from '../../../../components/reports/job-tabs';
import { JobsReport } from '../../../../components/reports/jobs-report';
import {
  chosenOf,
  companySelect,
  periodChoices,
  readAsked,
  ReportAbout,
  ReportPage,
} from '../../../../components/reports/report-page';
import { ReportOf } from '../../../../components/reports/report-parts';
import { VarianceDownload } from '../../../../components/reports/variance-download';
import { PageMessages } from '../../../../i18n/client-messages';
import { JOB_COST_VARIANCE_PATH, varianceFilters } from '../../../../screens/margins';
import { one, reportAddress, type Query } from '../../../../screens/report-choices';
import { opensReport } from '../../../../screens/report-library';
import { reportsAccess, reportsTitle } from '../../../../screens/reports-access';
import { REPORT_SEGMENTS } from '../../../../screens/reports';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const { principal } = await reportsAccess();
  const t = await getTranslations('reportPages.library.reports');
  // The tab names it to a reader of costs alone, as the library does.
  return opensReport(principal.permissions, 'job_cost_variance')
    ? reportsTitle(t('job_cost_variance.name'))
    : {};
}

/**
 * Job costs against budget (docs/runs/phase7/vs-insight.md point 7, BLUEPRINT §8.8): one company's
 * jobs confirmed in the days chosen, for a reader of costs alone. Without `reports.read`,
 * `finance.cost.read` and `finance.read` for the company the page is not found, and the query
 * refuses on its own. Its tabs count what the read answered, so they stand without counts until it
 * has.
 */
export default async function JobCostsAgainstBudgetPage({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const screen = await reportsAccess();
  const query = await searchParams;
  const asked = readAsked(screen, 'job_cost_variance', query);
  const { days, entityId } = asked;
  const t = await getTranslations('reportPages');
  const names = await getTranslations('reports');
  const { view, segment } = varianceFilters(query);
  const tab = view ?? '';
  const grouped = view === 'segment' || view === 'engineer';
  const title = t('library.reports.job_cost_variance.name');
  const chosen = chosenOf(asked, { view: tab, segment: segment ?? '' });
  const filters = {
    view: view ?? 'job',
    ...(segment === undefined ? {} : { segment }),
  } as const;
  // Read once, for the figures and for the counts beside the tabs; the page waits for neither.
  const reading =
    days === undefined
      ? undefined
      : readJobCostsAgainstBudget({
          entityId,
          period: asked.asked.period,
          today: istCalendarDate(asked.now),
          filters: {
            ...filters,
            ...(asked.asked.period === 'dates' ? { from: days.from, to: days.to } : {}),
          },
        });
  return (
    <PageMessages page="/reports/job-cost-variance">
      <ReportPage
        title={title}
        about={<ReportAbout company={asked.company} days={days} jobs />}
        tabs={
          <Suspense fallback={<JobTabs tab={tab} chosen={chosen} />}>
            <CountedJobTabs tab={tab} chosen={chosen} reading={reading} />
          </Suspense>
        }
        {...(screen.can('reports.export', 'team') && days !== undefined
          ? {
              download: (
                <VarianceDownload
                  title={title}
                  input={{
                    report: 'job_cost_variance',
                    entityId,
                    filters: { ...filters, from: days.from, to: days.to },
                  }}
                />
              ),
            }
          : {})}
        choices={{
          path: JOB_COST_VARIANCE_PATH,
          chosen,
          selects: [
            ...(await companySelect(asked)),
            ...(grouped
              ? []
              : [
                  {
                    param: 'segment',
                    label: t('choices.segment'),
                    options: [
                      { value: '', label: t('choices.allSegments') },
                      ...REPORT_SEGMENTS.map((value) => ({
                        value,
                        label: names(`segments.${value}`),
                      })),
                      { value: 'none', label: names('jobCostVariance.noSegment') },
                    ],
                  },
                ]),
          ],
          period: await periodChoices(asked),
        }}
        usable={days !== undefined}
      >
        <Jobs
          reading={reading}
          onlyOver={tab === ''}
          allRows={one(query.rows) === 'all'}
          allRowsHref={reportAddress(JOB_COST_VARIANCE_PATH, { ...chosen, rows: 'all' })}
          allJobsHref={reportAddress(JOB_COST_VARIANCE_PATH, { ...chosen, view: 'job' })}
        />
      </ReportPage>
    </PageMessages>
  );
}

async function Jobs({
  reading,
  ...page
}: { reading: ReturnType<typeof readJobCostsAgainstBudget> | undefined } & Omit<
  Parameters<typeof JobsReport>[0],
  'report'
>) {
  if (reading === undefined) return null;
  return (
    <ReportOf answer={await reading}>
      {(report) => <JobsReport report={report} {...page} />}
    </ReportOf>
  );
}
