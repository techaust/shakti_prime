import {
  JobCostsAgainstBudgetDto,
  JobCostsAgainstBudgetInput,
  type JobCostRowDto,
} from '@shakti/contracts';
import { overBudget } from '../../finance/job-cost';
import { fromPaise, toPaise } from '../../money/paise';
import { parseQueryInput } from '../parse-input';
import { readJobCostVariance } from './job-cost-variance';
import { chosenPeriod, dayAsked, type ReportCtx } from './shared';

/** How far over its budget a job is, in paise; null for one within it or without a full budget. */
function overBy({ rollup }: JobCostRowDto): bigint | null {
  const variance = rollup.variance === null ? null : toPaise(rollup.variance);
  return overBudget({ variance, budgetIncomplete: rollup.budgetIncomplete }) ? variance : null;
}

/**
 * Job costs against budget (docs/runs/phase7/vs-insight.md point 5): the variance report for the
 * chosen days with the jobs over budget first, the furthest over first, then the rest as the report
 * lists them (newest first), and what the rows come to for the page's one sentence. A job without a
 * full budget is in neither count. The rows are the report's own (up to its cap; past it they are
 * the newest, and `answer.truncated` says so), and its download keeps its order. Every figure, the
 * counts too, is the cost report's: `readJobCostVariance()` refuses anyone without `reports.read`,
 * `finance.cost.read` and `finance.read` for the company, and anyone who is not a person, before
 * anything is counted.
 */
export async function readJobCostsAgainstBudget(
  ctx: ReportCtx,
  raw: unknown,
  now: Date = new Date(),
): Promise<JobCostsAgainstBudgetDto> {
  const input = parseQueryInput(
    JobCostsAgainstBudgetInput,
    raw,
    'reports.job_costs_against_budget',
  );
  const { from, to } = chosenPeriod(input.period, input.filters, dayAsked(input.today, now));
  const answer = await readJobCostVariance(
    ctx,
    { ...input.filters, entityId: input.entityId, from, to },
    now,
  );
  if (answer.view !== 'job') return JobCostsAgainstBudgetDto.parse({ answer, budget: null });
  const over = answer.rows
    .flatMap((row) => {
      const by = overBy(row);
      return by === null ? [] : [{ row, by }];
    })
    .sort((x, y) => (x.by === y.by ? 0 : x.by > y.by ? -1 : 1));
  const rest = answer.rows.filter((row) => overBy(row) === null);
  return JobCostsAgainstBudgetDto.parse({
    answer: { ...answer, rows: [...over.map((j) => j.row), ...rest] },
    budget: {
      jobs: answer.rows.length,
      over: over.length,
      overBy: fromPaise(over.reduce((sum, j) => sum + j.by, 0n)),
      withoutFullBudget: answer.rows.filter((r) => r.rollup.budgetIncomplete).length,
    },
  });
}
