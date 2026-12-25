import type { JobCostRollupDto, JobCostRowDto } from '@shakti/contracts';
import { LimitBar } from '@shakti/ui/limit-bar';
import { PlainTable } from '@shakti/ui/plain-table';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { formatRupees } from '../../screens/format';
import { jobCostHref, marginShareText } from '../../screens/job-costs';

/** A sum as a chart's length; its words come from the money string. */
const lengthOf = (money: string) => Math.max(0, Number(money));

/**
 * A job's material against the budget taken when its order was confirmed, as a bar with its words.
 * A job without a budget, or with one that lacks a cost, says so and is never over it.
 */
export async function MaterialAgainstBudget({
  rollup,
}: {
  rollup: Pick<JobCostRollupDto, 'costs' | 'budget' | 'variance' | 'budgetIncomplete'>;
}) {
  const t = await getTranslations('jobCosts.material');
  const { costs, budget, variance, budgetIncomplete } = rollup;
  if (budget === null || budgetIncomplete) {
    return (
      <span className="flex flex-col">
        <span>{formatRupees(costs.material)}</span>
        <span className="text-text-muted text-body-dense">
          {t(budget === null ? 'noBudget' : 'incomplete')}
        </span>
      </span>
    );
  }
  return (
    <div className="@md:min-w-44">
      <LimitBar
        label={formatRupees(costs.material)}
        text={t('ofBudget', { budget: formatRupees(budget) })}
        value={lengthOf(costs.material)}
        limit={lengthOf(budget)}
        overText={t('over', { by: formatRupees(variance ?? '0.00') })}
      />
    </div>
  );
}

/** Whether anything is billed: it is, not yet, or credit notes took all of it back. */
export type Billing = 'billed' | 'notYet' | 'credited';

/** A margin with its share of what was billed; none before anything is, or once nothing is. */
export async function Margin({
  margin,
  share,
  billed,
}: {
  margin: string;
  share: number | null;
  billed: Billing;
}) {
  const t = await getTranslations('jobCosts');
  if (billed !== 'billed') {
    return (
      <span className="text-text-muted">
        {t(billed === 'credited' ? 'nothingBilled' : 'onceBilled')}
      </span>
    );
  }
  return (
    <span className="flex flex-col @md:items-end">
      <span className="font-semibold">{formatRupees(margin)}</span>
      {share === null ? null : (
        <span className="text-text-muted text-body-dense">{marginShareText(share)}</span>
      )}
    </span>
  );
}

/** The jobs of a tab, each with its material against its budget, its cost, what was billed and its margin. */
export async function JobsList({
  caption,
  rows,
}: {
  caption: string;
  rows: readonly JobCostRowDto[];
}) {
  const [t, lines] = await Promise.all([
    getTranslations('jobCosts'),
    getTranslations('finance.terms.segments'),
  ]);
  return (
    <PlainTable
      caption={caption}
      rows={rows}
      rowKey={(job) => job.orderId}
      columns={[
        {
          id: 'job',
          header: t('columns.job'),
          primary: true,
          cell: (job) => (
            <span className="flex min-w-0 flex-col">
              <Link
                href={jobCostHref(job.entityId, job.orderId)}
                prefetch={false}
                className="font-semibold hover:underline"
              >
                {job.customerName ?? t('hidden')}
              </Link>
              <span className="text-text-muted text-body-dense font-normal">
                {[job.soNo, job.projectNo].filter((n) => n !== null).join(', ')}
              </span>
              <span className="text-text-muted text-body-dense font-normal">
                {job.segment === null ? t('noSegment') : lines(job.segment)}
              </span>
              {job.state === 'cancelled' ? (
                <span className="text-body-dense">{t('states.cancelled')}</span>
              ) : null}
            </span>
          ),
        },
        {
          id: 'material',
          header: t('columns.material'),
          phonePlace: 'own',
          cell: (job) => <MaterialAgainstBudget rollup={job.rollup} />,
        },
        {
          id: 'cost',
          header: t('columns.cost'),
          align: 'end',
          numeric: true,
          cell: (job) => formatRupees(job.rollup.totalCost),
        },
        {
          id: 'billed',
          header: t('columns.billed'),
          align: 'end',
          numeric: true,
          cell: (job) =>
            job.rollup.noRevenue ? (
              <span className="text-text-muted">
                {t(
                  job.rollup.credited
                    ? 'credited'
                    : job.state === 'cancelled'
                      ? 'nothingBilled'
                      : 'notBilled',
                )}
              </span>
            ) : (
              formatRupees(job.rollup.revenue)
            ),
        },
        {
          id: 'margin',
          header: t('columns.margin'),
          align: 'end',
          numeric: true,
          cell: (job) => (
            <Margin
              margin={job.rollup.margin}
              share={job.rollup.marginShareBp}
              billed={
                !job.rollup.noRevenue
                  ? 'billed'
                  : job.rollup.credited || job.state === 'cancelled'
                    ? 'credited'
                    : 'notYet'
              }
            />
          ),
        },
      ]}
    />
  );
}
