import {
  JOB_COST_PAGE_SIZE,
  JobCostVarianceDto,
  JobCostVarianceInput,
  REPORT_ROWS_MAX,
  type JobCostGroupDto,
  type JobCostRowDto,
} from '@shakti/contracts';
import { checkPerson } from '../../command/run-command';
import { listJobCosts, readJobCostSummary } from '../finance/job-costs';
import { parseQueryInput } from '../parse-input';
import { capRows, reportPeriod, requireReport, type ReportCtx } from './shared';

/** A group with no job, for a business line the period has none of. */
function noJobs(key: string): JobCostGroupDto {
  const nil = '0.00';
  return {
    key,
    name: null,
    jobs: 0,
    costs: { material: nil, labour: nil, expense: nil, warranty: nil, other: nil },
    totalCost: nil,
    budget: nil,
    budgetedMaterial: nil,
    variance: nil,
    revenue: nil,
    margin: nil,
    marginShareBp: null,
    noRevenueJobs: 0,
    creditedJobs: 0,
    budgetIncompleteJobs: 0,
  };
}

/**
 * Job-cost variance (RP1b point 5, BLUEPRINT §8.8 "margin by project, segment, entity and
 * engineer"): one company's orders confirmed in the period, with their budget, material used,
 * variance, costs by kind, revenue and margin. Every figure is FN6's, called under the viewer's own
 * grants: the `job` view pages through `listJobCosts` by its own keyset, newest first, up to
 * `REPORT_ROWS_MAX.job_cost_variance` jobs (one more read tells whether more matched); the
 * `segment` and `engineer` views are `readJobCostSummary`'s groups. The totals are always
 * `readJobCostSummary`'s for the same company and period (the chosen business line's group with
 * the `job` view), so they count every job past the cap. Gated by RP1a's `requireReport()`
 * (`reports.read`, `finance.cost.read` and `finance.read` for the company); FN6's queries check
 * the last two again and row security decides every row.
 */
export async function readJobCostVariance(
  ctx: ReportCtx,
  raw: unknown,
  now: Date = new Date(),
): Promise<JobCostVarianceDto> {
  const input = parseQueryInput(JobCostVarianceInput, raw, 'reports.job_cost_variance');
  requireReport(ctx, input.entityId, 'job_cost_variance');
  // FN6 refuses anyone without `finance.cost.read`, which no agent or voice session holds; a
  // margin is read by people only all the same.
  checkPerson(ctx.principal, 'reports.job_cost_variance');
  const { from, to } = reportPeriod(input, now);
  const max = REPORT_ROWS_MAX.job_cost_variance;
  // A business line narrows the job list only, as FN6's list takes it.
  const segment = input.view === 'job' ? (input.segment ?? null) : null;
  const base = { entityId: input.entityId, from, to };

  if (input.view !== 'job') {
    const summary = await readJobCostSummary(ctx, { ...base, by: input.view }, now);
    const capped = capRows(summary.groups, max);
    return JobCostVarianceDto.parse({
      report: 'job_cost_variance',
      ...base,
      truncated: capped.truncated,
      view: input.view,
      segment: null,
      rows: [],
      groups: capped.rows,
      totals: summary.total,
    });
  }

  const jobs: JobCostRowDto[] = [];
  let cursor: string | null = null;
  // One job past the cap is enough to know the download would be cut.
  do {
    const page = await listJobCosts(
      ctx,
      {
        ...base,
        ...(segment === null ? {} : { segment }),
        ...(cursor === null ? {} : { cursor }),
        limit: JOB_COST_PAGE_SIZE,
      },
      now,
    );
    jobs.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor !== null && jobs.length <= max);
  const capped = capRows(jobs, max);
  const summary = await readJobCostSummary(ctx, { ...base, by: 'segment' }, now);
  const totals =
    segment === null
      ? summary.total
      : (summary.groups.find((g) => g.key === segment) ?? noJobs(segment));
  return JobCostVarianceDto.parse({
    report: 'job_cost_variance',
    ...base,
    truncated: capped.truncated,
    view: 'job',
    segment,
    rows: capped.rows,
    groups: [],
    totals,
  });
}
