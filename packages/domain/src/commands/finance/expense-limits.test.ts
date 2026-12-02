import { describe, expect, it } from 'vitest';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { lineOverLimit, linePolicyLimit } from './expense-limits';

const NO_CATEGORY_LIMITS = { travel: null, fuel: null, food: null, site_purchase: null };

describe('lineOverLimit', () => {
  it('flags no line while HR-3 has given no limit', () => {
    expect(Object.values(WORKSHOP_DEFAULTS.expenses.categoryLimits)).toEqual([
      null,
      null,
      null,
      null,
    ]);
    expect(WORKSHOP_DEFAULTS.expenses.roleLimits).toEqual({});
    const limit = linePolicyLimit('fuel', ['field_engineer']);
    expect(limit).toBeNull();
    expect(lineOverLimit('999999999999.99', limit)).toBe(false);
  });

  it('flags a line above its limit, never one at it', () => {
    expect(lineOverLimit('500.00', '500.00')).toBe(false);
    expect(lineOverLimit('500.01', '500.00')).toBe(true);
    expect(lineOverLimit('5000.00', null)).toBe(false);
  });
});

describe('linePolicyLimit (FN5)', () => {
  const limits = {
    categoryLimits: { ...NO_CATEGORY_LIMITS, fuel: '500.00' },
    roleLimits: {
      field_engineer: { fuel: '800.00', travel: '1200.50' },
      project_manager: { fuel: '1500.00' },
    },
  };

  it('takes the category’s limit for a role with none of its own', () => {
    expect(linePolicyLimit('fuel', ['tele_caller_cc'], limits)).toBe('500.00');
    expect(linePolicyLimit('fuel', [], limits)).toBe('500.00');
  });

  it('takes the role’s own limit over the category’s, the highest of several roles', () => {
    expect(linePolicyLimit('fuel', ['field_engineer'], limits)).toBe('800.00');
    expect(linePolicyLimit('fuel', ['field_engineer', 'project_manager'], limits)).toBe('1500.00');
    expect(linePolicyLimit('travel', ['field_engineer'], limits)).toBe('1200.50');
  });

  it('gives no limit where neither the role nor the category has one', () => {
    expect(linePolicyLimit('food', ['field_engineer'], limits)).toBeNull();
    expect(linePolicyLimit('travel', ['project_manager'], limits)).toBeNull();
  });
});
