// The figures of job costs against budget that its page works out from the ones the report gives
// (docs/runs/phase7/vs-insight.md point 7): a job's costs besides its material, and its material for
// each ₹100 of budget. Pure; in paise, so nothing is rounded but the ₹100 share.

import type { JobCostGroupDto, JobCostRollupDto } from '@shakti/contracts';

const paiseOf = (amount: string) => Math.round(Number(amount) * 100);

/** Every cost of a job, or of jobs added up, that is not material. */
export const otherCosts = ({
  totalCost,
  costs,
}: Pick<JobCostRollupDto | JobCostGroupDto, 'totalCost' | 'costs'>): string =>
  ((paiseOf(totalCost) - paiseOf(costs.material)) / 100).toFixed(2);

/**
 * The material used for each ₹100 of budget, to the nearest rupee, but never exactly 100 for a job
 * that is a little over or a little under. Null for a job without a full budget, whose budget is
 * smaller than the job, or with a budget of nothing.
 */
export function usedOfHundred({
  budget,
  budgetIncomplete,
  costs,
}: Pick<JobCostRollupDto, 'budget' | 'budgetIncomplete' | 'costs'>): number | null {
  if (budget === null || budgetIncomplete || paiseOf(budget) === 0) return null;
  const used = paiseOf(costs.material);
  const share = Math.round((used / paiseOf(budget)) * 100);
  if (share !== 100 || used === paiseOf(budget)) return share;
  return used > paiseOf(budget) ? 101 : 99;
}
