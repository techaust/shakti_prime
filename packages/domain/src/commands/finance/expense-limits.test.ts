import { describe, expect, it } from 'vitest';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { lineOverLimit } from './expense-limits';

describe('lineOverLimit', () => {
  it('flags no line while HR-3 has given no limit', () => {
    expect(Object.values(WORKSHOP_DEFAULTS.expenses.categoryLimits)).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(lineOverLimit('fuel', '999999999999.99')).toBe(false);
  });

  it('flags a line above its category’s limit, never one at it', () => {
    const limits = { travel: null, fuel: '500.00', food: null, site_purchase: null };
    expect(lineOverLimit('fuel', '500.00', limits)).toBe(false);
    expect(lineOverLimit('fuel', '500.01', limits)).toBe(true);
    expect(lineOverLimit('travel', '5000.00', limits)).toBe(false);
  });
});
