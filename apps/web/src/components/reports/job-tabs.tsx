import type { JobCostsAgainstBudgetDto } from '@shakti/contracts';
import { PageTab, PageTabs } from '@shakti/ui/page-tabs';
import { getTranslations } from 'next-intl/server';
import type { ActionResult } from '../../actions/result';
import { formatCount } from '../../screens/format-count';
import { JOB_COST_VARIANCE_PATH } from '../../screens/margins';
import { reportAddress, type Chosen } from '../../screens/report-choices';
import { ViewLink } from './view-link';

/** The tabs, each with its `view` in the address; the page opens on the jobs over budget. */
const TABS = [
  { name: 'over', view: '' },
  { name: 'job', view: 'job' },
  { name: 'bySegment', view: 'segment' },
  { name: 'engineer', view: 'engineer' },
] as const;

interface Counts {
  over: string;
  job: string;
  /** Said to a listener after the count of jobs over budget, when there are any. */
  urgent: string | undefined;
}

/** The tabs of job costs against budget, with how many jobs the first two hold once that is read. */
export async function JobTabs({
  tab,
  chosen,
  counts,
}: {
  /** The `view` of the address. */
  tab: string;
  chosen: Chosen;
  counts?: Counts;
}) {
  const t = await getTranslations('reportPages.tabs');
  const choices = await getTranslations('reportPages.choices');
  const countOf = (name: (typeof TABS)[number]['name']) =>
    counts === undefined || (name !== 'over' && name !== 'job')
      ? {}
      : {
          count: counts[name],
          ...(name === 'over' && counts.urgent !== undefined ? { urgentText: counts.urgent } : {}),
        };
  return (
    <PageTabs label={t('label')}>
      {TABS.map(({ name, view }) => (
        <PageTab key={name} current={view === tab} {...countOf(name)} asChild>
          <ViewLink
            href={reportAddress(JOB_COST_VARIANCE_PATH, {
              ...chosen,
              view,
              // A business line narrows the lists of jobs alone.
              ...(view === 'segment' || view === 'engineer' ? { segment: '' } : {}),
            })}
            offline={choices('offline')}
          >
            {t(name)}
          </ViewLink>
        </PageTab>
      ))}
    </PageTabs>
  );
}

/** The same with their counts, once the report has been read; past its limit they say of how many. */
export async function CountedJobTabs({
  tab,
  chosen,
  reading,
}: {
  tab: string;
  chosen: Chosen;
  reading: Promise<ActionResult<JobCostsAgainstBudgetDto>> | undefined;
}) {
  const report = await reading;
  if (report?.ok !== true || report.data.budget === null) {
    return <JobTabs tab={tab} chosen={chosen} />;
  }
  const t = await getTranslations('reportPages.tabs');
  const { budget, answer } = report.data;
  const read = formatCount(budget.jobs);
  const over = formatCount(budget.over);
  return (
    <JobTabs
      tab={tab}
      chosen={chosen}
      counts={{
        over: answer.truncated ? t('ofFirst', { count: over, read }) : over,
        job: answer.truncated ? t('first', { read }) : read,
        urgent: budget.over === 0 ? undefined : t('overSpoken', { n: budget.over }),
      }}
    />
  );
}
