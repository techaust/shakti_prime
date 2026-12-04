import type { JobCostRollupDto } from '@shakti/contracts';
import { useTranslations } from 'next-intl';
import { formatRupees } from '../../screens/format';
import { JOB_COST_TYPES } from '../../screens/contract-values';
import { marginShareText } from '../../screens/job-costs';

/**
 * A job's figures as tiles (FN6): its total cost, budget, material against the budget, revenue
 * without GST, margin and the margin's share of revenue. Rendered on the server for the project's
 * Costs tab and inside the job sheet; every figure is the server's.
 */
export function JobFigures({ rollup }: { rollup: JobCostRollupDto }) {
  const t = useTranslations('finance.jobCosts');
  const tiles: [string, string][] = [
    [t('tiles.cost'), formatRupees(rollup.totalCost)],
    [t('tiles.budget'), rollup.budget === null ? t('none') : formatRupees(rollup.budget)],
    [t('tiles.variance'), rollup.variance === null ? t('none') : formatRupees(rollup.variance)],
    [t('tiles.revenue'), formatRupees(rollup.revenue)],
    [t('tiles.margin'), formatRupees(rollup.margin)],
    [t('tiles.share'), marginShareText(rollup.marginShareBp) ?? t('none')],
  ];
  return (
    <dl className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
      {tiles.map(([label, value]) => (
        <div key={label} className="border-border bg-surface flex flex-col rounded-md border p-3">
          <dt className="text-text-muted text-sm">{label}</dt>
          <dd className="font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A job's cost by kind as tiles. */
export function JobCostByType({ costs }: { costs: JobCostRollupDto['costs'] }) {
  const t = useTranslations('finance.jobCosts');
  return (
    <dl className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {JOB_COST_TYPES.map((type) => (
        <div key={type} className="border-border bg-surface flex flex-col rounded-md border p-3">
          <dt className="text-text-muted text-sm">{t(`types.${type}`)}</dt>
          <dd className="font-semibold tabular-nums">{formatRupees(costs[type])}</dd>
        </div>
      ))}
    </dl>
  );
}
