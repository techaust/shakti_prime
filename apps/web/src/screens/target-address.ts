// The address of the Targets page (docs/runs/phase7/vs-insight.md point 9): the company, how long a
// target runs, and this period or the next. Pure, so the page, its choices and the tests share it.

import type { TargetPeriod } from '@shakti/contracts';
import { TARGET_PERIODS } from './contract-values';
import { one, reportAddress, type Query } from './report-choices';

export interface TargetsChosen {
  /** The company's id; empty for a person of one company. */
  company: string;
  period: TargetPeriod;
  which: 'current' | 'next';
}

/** The length of the targets and their period, as an address asks: each month and this one, or as named. */
export function targetsAsked(query: Query): Pick<TargetsChosen, 'period' | 'which'> {
  return {
    period: TARGET_PERIODS.find((p) => p === one(query.each)) ?? 'month',
    which: one(query.when) === 'next' ? 'next' : 'current',
  };
}

/** The page's address with what is chosen; what it opens with anyway is left out. */
export const targetsAddress = ({ company, period, which }: TargetsChosen) =>
  reportAddress('/targets', {
    company,
    each: period === 'month' ? '' : period,
    when: which === 'next' ? 'next' : '',
  });
