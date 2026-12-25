import type { IncentiveRuleDto } from '@shakti/contracts';
import { newVersionEffect } from '@shakti/domain';
import { describe, expect, it } from 'vitest';
import { effectFrom, monthsToChoose } from './incentive-rules';
import { newestVersions, ruleEffects } from './rule-effects';

// What the form and the question before a stop look up is what the domain's rule answers, for
// every month they offer. Every rate is a test value.

let made = 0;
const rule = (
  effectiveFrom: string,
  version: number,
  over: Partial<IncentiveRuleDto> = {},
): IncentiveRuleDto => ({
  id: `01990000-0000-7000-8000-${String(++made).padStart(12, '0')}`,
  entityId: 1,
  roleKey: 'accounts',
  metric: 'orders',
  version,
  effectiveFrom,
  archived: false,
  mode: 'flat',
  releaseOn: 'order_paid',
  slabs: [{ fromPct: '80', perUnit: '500.00' }],
  ...over,
});

const rules = [
  rule('2026-06', 1),
  rule('2027-03', 2, { slabs: [{ fromPct: '80', perUnit: '650.00' }] }),
  rule('2027-05', 3, { archived: true }),
  rule('2026-12', 1, { roleKey: 'store_manager', metric: 'kw' }),
];

it('the newest version of each role and measure is the one a rule is published after', () => {
  expect(newestVersions(rules)).toEqual({ 'accounts orders': 3, 'store_manager kw': 1 });
  expect(newestVersions([])).toEqual({});
});

describe('the effects handed to the browser', () => {
  const months = monthsToChoose('2026-12');
  const effects = ruleEffects(rules, months);

  it('say for every month what the domain’s rule says', () => {
    for (const { roleKey, metric } of rules) {
      for (const month of months) {
        const { replaces, neverBegin } = newVersionEffect(rules, {
          roleKey,
          metric,
          effectiveFrom: month,
        });
        const looked = effectFrom(effects, roleKey, metric, month);
        expect(looked?.replaces?.month).toBe(replaces?.effectiveFrom);
        expect(looked?.neverBegin).toEqual(
          neverBegin.map((r) => ({ month: r.effectiveFrom, stops: r.archived })),
        );
      }
    }
  });

  it('hold a step only where something changes', () => {
    expect(effects['accounts orders']?.map((step) => step.from)).toEqual([
      '2026-12',
      '2027-04',
      '2027-06',
    ]);
    expect(Object.keys(effects)).toHaveLength(2);
  });
});
