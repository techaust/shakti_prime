import type { JobCostGroupDto, JobCostSummaryDto } from '@shakti/contracts';
import { toPaise } from '@shakti/domain';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { isOneOf } from '../../screens/customers';
import { SEGMENTS } from '../../screens/contract-values';
import { formatCount, formatRupees } from '../../screens/format';
import { jobCostsHref, type JobCostPlace } from '../../screens/job-costs';
import { Margin, type Billing } from './jobs-list';

/**
 * The period's jobs added up by business line, by engineer or by company: each group's name opens
 * its jobs. A job not billed yet, or credited in full, counts in its group with its costs, and the
 * row says how many are.
 */
export async function JobTotals({
  view,
  summary,
  company,
  place,
  companies,
}: {
  view: 'segment' | 'engineer' | 'company';
  summary: JobCostSummaryDto;
  /** The company as the address holds it. */
  company: string | undefined;
  place: JobCostPlace;
  /** The companies' names, by id. */
  companies: Record<number, string>;
}) {
  const [t, lines] = await Promise.all([
    getTranslations('jobCosts'),
    getTranslations('finance.terms.segments'),
  ]);
  const nameOf = ({ key, name }: JobCostGroupDto): string => {
    if (view === 'company') return companies[Number(key)] ?? t('hidden');
    if (view === 'engineer') return key === 'none' ? t('noEngineer') : (name ?? t('hidden'));
    return isOneOf(SEGMENTS, key) ? lines(key) : t('noSegment');
  };
  /** The jobs behind a row, in All jobs. */
  const jobsOf = ({ key }: JobCostGroupDto) => {
    const jobs = { view: 'jobs' as const, period: place.period };
    if (view === 'company') return jobCostsHref(key, jobs);
    if (view === 'engineer') return jobCostsHref(company, { ...jobs, engineerId: key });
    return jobCostsHref(company, {
      ...jobs,
      segment: isOneOf(SEGMENTS, key) ? key : ('none' as const),
    });
  };
  const { total } = summary;
  return (
    <div className="flex flex-col gap-3">
      <PlainTable
        caption={t(`caption.${view}`)}
        rows={summary.groups}
        rowKey={(group) => group.key}
        columns={[
          {
            id: 'group',
            header: t(`groups.${view}`),
            primary: true,
            cell: (group) => (
              <Link href={jobsOf(group)} prefetch={false} className="font-semibold hover:underline">
                {nameOf(group)}
              </Link>
            ),
          },
          {
            id: 'jobs',
            header: t('columns.jobs'),
            align: 'end',
            numeric: true,
            cell: (group) => (
              <span className="flex flex-col @md:items-end">
                {formatCount(group.jobs)}
                {(
                  [
                    ['notBilledJobs', group.noRevenueJobs - group.creditedJobs],
                    ['creditedJobs', group.creditedJobs],
                  ] as const
                ).map(([key, count]) =>
                  count === 0 ? null : (
                    <span key={key} className="text-text-muted text-body-dense">
                      {t(key, { count, shown: formatCount(count) })}
                    </span>
                  ),
                )}
              </span>
            ),
          },
          {
            id: 'cost',
            header: t('columns.cost'),
            align: 'end',
            numeric: true,
            cell: (group) => formatRupees(group.totalCost),
          },
          {
            id: 'budget',
            header: t('columns.budget'),
            align: 'end',
            numeric: true,
            cell: (group) => <Budgets group={group} />,
          },
          {
            id: 'billed',
            header: t('columns.billed'),
            align: 'end',
            numeric: true,
            cell: (group) => formatRupees(group.revenue),
          },
          {
            id: 'margin',
            header: t('columns.billedMargin'),
            align: 'end',
            numeric: true,
            cell: (group) => (
              <Margin margin={group.margin} share={group.marginShareBp} billed={billing(group)} />
            ),
          },
        ]}
        foot={{
          label: t('allJobs'),
          values: {
            jobs: formatCount(total.jobs),
            cost: formatRupees(total.totalCost),
            budget: <Budgets group={total} />,
            billed: formatRupees(total.revenue),
            margin: (
              <Margin margin={total.margin} share={total.marginShareBp} billed={billing(total)} />
            ),
          },
        }}
      />
      <p className="text-text-muted text-body-dense">
        {t('totalsNote')}
        {view === 'engineer' ? ` ${t('engineerNote')}` : ''}
      </p>
    </div>
  );
}

/** Whether a group's jobs are billed: some are, some may be yet, or all were credited in full. */
const billing = ({ jobs, noRevenueJobs, creditedJobs }: JobCostGroupDto): Billing =>
  noRevenueJobs < jobs ? 'billed' : creditedJobs === jobs ? 'credited' : 'notYet';

/**
 * The budgets of a group's jobs that have a full one, with how the material of those same jobs
 * stands to them. The other jobs stand beside it by their number: they are in neither sum.
 */
async function Budgets({ group }: { group: JobCostGroupDto }) {
  const t = await getTranslations('jobCosts.budget');
  const { budget, variance, budgetIncompleteJobs: incomplete } = group;
  const none = toPaise(budget) === 0n;
  const by = toPaise(variance);
  const note = 'text-text-muted text-body-dense';
  return (
    <span className="flex flex-col @md:items-end">
      {none ? <span className="text-text-muted">{t('none')}</span> : formatRupees(budget)}
      {none ? null : (
        <span className={by > 0n ? 'text-danger text-body-dense' : note}>
          {by === 0n
            ? t('on')
            : t(by > 0n ? 'over' : 'under', { by: formatRupees(variance.replace('-', '')) })}
        </span>
      )}
      {incomplete === 0 ? null : (
        <span className={note}>
          {t('incompleteJobs', { count: incomplete, shown: formatCount(incomplete) })}
        </span>
      )}
    </span>
  );
}
