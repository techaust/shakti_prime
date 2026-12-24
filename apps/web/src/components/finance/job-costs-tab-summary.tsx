import type { JobCostRollupDto } from '@shakti/contracts';
import { BarChart } from '@shakti/ui/bar-chart';
import { Figure, Figures, type FigureComparison } from '@shakti/ui/figure';
import { Section } from '@shakti/ui/section';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { getJobCost } from '../../actions/job-costs';
import { JOB_COST_TYPES } from '../../screens/contract-values';
import { formatRupees } from '../../screens/format';
import { jobCostHref, marginShareText } from '../../screens/job-costs';
import { firstFailure } from '../../screens/result';
import { ReadFailed } from '../projects/read-failed';

const isLoss = (amount: string) => amount.startsWith('-');
const size = (amount: string) => (isLoss(amount) ? amount.slice(1) : amount);
const isNothing = (amount: string) => Number(amount) === 0;

/**
 * The job's money above its charges on a project's Costs tab (FN6; docs/runs/phase7/
 * vs-projects.md, point 18): what it has cost beside its budget, what it brings in and the profit
 * or the loss, then the cost by kind. The figures are the order's with all its projects, read by
 * the query of the job sheet, and the page says so when it has more than one. It is shown only to
 * a holder of `finance.read` as well as `finance.cost.read`, which the query asks.
 */
export async function JobCostsTabSummary({
  entityId,
  orderId,
}: {
  entityId: number;
  orderId: string;
}) {
  const t = await getTranslations('finance.jobCosts');
  const sheet = await getJobCost({ entityId, orderId });
  if (!sheet.ok) return <ReadFailed failure={firstFailure(sheet)} />;
  const { rollup, projects } = sheet.data;
  const kinds = JOB_COST_TYPES.filter((type) => !isNothing(rollup.costs[type]));
  const [first, ...others] = kinds;
  const largest = others.reduce(
    (most, type) => (Number(rollup.costs[type]) > Number(rollup.costs[most ?? type]) ? type : most),
    first,
  );
  return (
    <div className="flex min-w-0 flex-col gap-6">
      {projects.length > 1 ? (
        <p className="text-text-muted">
          {t('costsTab.severalProjects', { count: projects.length })}
        </p>
      ) : null}
      <Money rollup={rollup} words={t} />
      <Section
        title={t('costsTab.byKind')}
        link={<Link href={jobCostHref(entityId, orderId)}>{t('costsTab.open')}</Link>}
      >
        <BarChart
          caption={t('costsTab.byKindSummary', { amount: formatRupees(rollup.totalCost) })}
          summary={
            largest === undefined
              ? null
              : t('costsTab.largest', {
                  kind: t(`types.${largest}`),
                  amount: formatRupees(rollup.costs[largest]),
                })
          }
          nameLabel={t('costsTab.kind')}
          valueLabel={t('costsTab.amount')}
          emptyText={t('costsTab.noCost')}
          bars={kinds.map((type) => ({
            id: type,
            name: t(`types.${type}`),
            value: Math.max(0, Number(rollup.costs[type])),
            text: formatRupees(rollup.costs[type]),
          }))}
        />
      </Section>
    </div>
  );
}

/** The three figures, each with what it is measured against, a loss said as a loss. */
function Money({
  rollup,
  words: t,
}: {
  rollup: JobCostRollupDto;
  words: Awaited<ReturnType<typeof getTranslations<'finance.jobCosts'>>>;
}) {
  const { variance, margin } = rollup;
  const budget: FigureComparison =
    rollup.budget === null || variance === null
      ? { text: t('costsTab.noBudget'), sense: 'same' }
      : isNothing(variance)
        ? { text: t('costsTab.onBudget'), sense: 'same' }
        : isLoss(variance)
          ? {
              text: t('costsTab.underBudget', { amount: formatRupees(size(variance)) }),
              sense: 'better',
            }
          : { text: t('costsTab.overBudget', { amount: formatRupees(variance) }), sense: 'worse' };
  const share = marginShareText(rollup.marginShareBp);
  return (
    <Figures>
      <Figure
        label={t('costsTab.cost')}
        value={formatRupees(rollup.totalCost)}
        comparison={budget}
      />
      <Figure
        label={t('costsTab.revenue')}
        value={formatRupees(rollup.revenue)}
        comparison={{
          text: t(rollup.noRevenue ? 'costsTab.noRevenue' : 'costsTab.withoutGst'),
          sense: 'same',
        }}
      />
      <Figure
        label={t(isLoss(margin) ? 'costsTab.loss' : 'costsTab.profit')}
        value={formatRupees(size(margin))}
        comparison={{
          text:
            share === null
              ? t('costsTab.noShare')
              : t(isLoss(margin) ? 'costsTab.lossShare' : 'costsTab.profitShare', {
                  share: share.replace('-', ''),
                }),
          sense: isLoss(margin) ? 'worse' : isNothing(margin) ? 'same' : 'better',
        }}
      />
    </Figures>
  );
}
