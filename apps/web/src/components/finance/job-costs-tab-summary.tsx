import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { getJobCost } from '../../actions/job-costs';
import { jobCostHref } from '../../screens/job-costs';
import { firstFailure } from '../../screens/result';
import { FailureMessage } from '../screens/failure';
import { JobCostByType, JobFigures } from './job-figures';

/**
 * FN6's summary above J6's charges on the project's Costs tab: the figures of the project's order
 * with every project of it (cost by kind, budget and the material against it, revenue and margin),
 * read by the same query as the job sheet, with a link to the sheet. The page shows it only to a
 * holder of `finance.read` as well as `finance.cost.read`, which the query asks.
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
  return (
    <section aria-labelledby="job-costs-tab" className="flex flex-col gap-3">
      <h2 id="job-costs-tab" className="text-h2">
        {t('costsTab.title')}
      </h2>
      {sheet.ok ? (
        <>
          <p className="text-text-muted text-sm">{t('costsTab.intro')}</p>
          <JobFigures rollup={sheet.data.rollup} />
          <JobCostByType costs={sheet.data.rollup.costs} />
          <p>
            <Link
              href={jobCostHref(entityId, orderId)}
              className="text-accent-text text-sm hover:underline"
            >
              {t('costsTab.open')}
            </Link>
          </p>
        </>
      ) : (
        <FailureMessage failure={firstFailure(sheet)} />
      )}
    </section>
  );
}
