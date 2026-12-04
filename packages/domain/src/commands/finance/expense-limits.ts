import type { ExpenseCategory, StaffRoleKey } from '@shakti/contracts';
import { moneyFromPaise, toPaise } from '../../money/paise';
import { WORKSHOP_DEFAULTS, type WorkshopDefaults } from '../../workshop-defaults';

type ExpenseLimits = Pick<WorkshopDefaults['expenses'], 'categoryLimits' | 'roleLimits'>;

/**
 * FN5 (docs/03-roadmap-appendix/phase5.md §8.1, HR-3): the policy limit of a line of `category`
 * claimed by a person in `roleKeys` (their roles in the claim's company): the highest any of the
 * roles has for the category; with none, the category's limit for anyone; with neither, no limit
 * (null). None until HR-3 answers.
 */
export function linePolicyLimit(
  category: ExpenseCategory,
  roleKeys: readonly StaffRoleKey[],
  limits: ExpenseLimits = WORKSHOP_DEFAULTS.expenses,
): string | null {
  let highest: bigint | null = null;
  for (const role of roleKeys) {
    const limit = limits.roleLimits[role]?.[category];
    if (limit === undefined) continue;
    const paise = toPaise(limit);
    if (highest === null || paise > highest) highest = paise;
  }
  if (highest !== null) return moneyFromPaise(highest);
  const fallback = limits.categoryLimits[category];
  return fallback === null ? null : moneyFromPaise(toPaise(fallback));
}

/**
 * Whether one expense line claims more than its policy limit (docs/03-roadmap-appendix/phase4.md
 * §8.5, HR-3). The approver sees such a line flagged; it is never refused. With no limit (null),
 * no line is over it. FN5: the limit is the one `linePolicyLimit()` gave the line, kept on it.
 */
export function lineOverLimit(amount: string, limit: string | null): boolean {
  return limit !== null && toPaise(amount) > toPaise(limit);
}
