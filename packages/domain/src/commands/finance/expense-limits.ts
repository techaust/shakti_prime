import type { ExpenseCategory } from '@shakti/contracts';
import { toPaise } from '../../money/paise';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';

/**
 * Whether one expense line claims more than its category's policy limit
 * (docs/03-roadmap-appendix/phase4.md §8.5, HR-3). The approver sees such a line flagged; it is
 * never refused. With no limit for the category, the named default until HR-3 answers, no line is
 * over it.
 */
export function lineOverLimit(
  category: ExpenseCategory,
  amount: string,
  limits: Readonly<Record<ExpenseCategory, string | null>> = WORKSHOP_DEFAULTS.expenses
    .categoryLimits,
): boolean {
  const limit = limits[category];
  return limit !== null && toPaise(amount) > toPaise(limit);
}
