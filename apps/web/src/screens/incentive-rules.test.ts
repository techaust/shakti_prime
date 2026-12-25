import { describe, expect, it } from 'vitest';
import {
  effectFrom,
  inOrder,
  monthsToChoose,
  newRuleHref,
  paidWithOrder,
  percentFromTyped,
  plainNumber,
  readLevels,
  rulesHref,
} from './incentive-rules';

// HR › Incentive rules (docs/03-roadmap-appendix/phase5.md §8.3). Every rate is a test value.

describe('the months a rule can start from', () => {
  it('are this one and those to the end of the year after next', () => {
    const months = monthsToChoose('2026-11');
    expect(months.slice(0, 3)).toEqual(['2026-11', '2026-12', '2027-01']);
    expect(months.at(-1)).toBe('2028-12');
    expect(months).toHaveLength(26);
    expect(monthsToChoose('2026-01')).toHaveLength(36);
  });
});

describe('a level as typed', () => {
  it('takes a percentage with two decimals and its sign, up to the limit', () => {
    expect(percentFromTyped(' 80 ')).toBe('80');
    expect(percentFromTyped('112.5 %')).toBe('112.5');
    expect(percentFromTyped('0')).toBe('0');
    expect(percentFromTyped('1000')).toBe('1000');
    for (const wrong of ['', '-5', '1000.01', '80.123', 'eighty', '8 0']) {
      expect(percentFromTyped(wrong)).toBeUndefined();
    }
  });

  it('writes a number without the zeros nobody writes', () => {
    expect(['80.00', '112.50', '100', '0'].map(plainNumber)).toEqual(['80', '112.5', '100', '0']);
  });

  it('says what is wrong with each box, and gives no list while any is', () => {
    expect(
      readLevels([
        { id: 1, fromPct: '80', perUnit: '500' },
        { id: 2, fromPct: '80.0', perUnit: '' },
        { id: 3, fromPct: '', perUnit: '1,200.50' },
      ]),
    ).toEqual({
      problems: {
        2: { fromPct: 'percentTwice', perUnit: 'amountMissing' },
        3: { fromPct: 'percentMissing' },
      },
      slabs: undefined,
    });
  });

  it('names the two decimals when they alone are wrong (finding 11)', () => {
    const { problems, slabs } = readLevels([
      { id: 1, fromPct: '80.123', perUnit: '1.234' },
      { id: 2, fromPct: '90.555 %', perUnit: '₹1,200.505' },
      { id: 3, fromPct: '1000.5', perUnit: 'ten' },
    ]);
    const fine = { fromPct: 'percentDecimals', perUnit: 'amountDecimals' };
    expect(problems).toEqual({
      1: fine,
      2: fine,
      3: { fromPct: 'percentMissing', perUnit: 'amountMissing' },
    });
    expect(slabs).toBeUndefined();
  });

  it('gives the list once every level is right, read from the lowest up', () => {
    const { problems, slabs } = readLevels([
      { id: 1, fromPct: '100', perUnit: '1,200.50' },
      { id: 2, fromPct: '80', perUnit: '₹500' },
    ]);
    expect(problems).toEqual({});
    expect(inOrder(slabs ?? [])).toEqual([
      { fromPct: '80', perUnit: '500.00' },
      { fromPct: '100', perUnit: '1200.50' },
    ]);
  });
});

describe('what a rule is for', () => {
  it('waits for a customer’s payment for orders and kW alone', () => {
    expect((['calls', 'qualified', 'orders', 'kw'] as const).filter(paidWithOrder)).toEqual([
      'orders',
      'kw',
    ]);
  });

  it('goes by an address that keeps the company', () => {
    expect(rulesHref(3)).toBe('/hr/incentive-rules?company=3');
    expect(newRuleHref(3)).toBe('/hr/incentive-rules/new?company=3');
    expect(newRuleHref(3, 'x1')).toBe('/hr/incentive-rules/new?company=3&from=x1');
  });
});

describe('the effect of a rule from a month', () => {
  const first = { from: '2026-12', replaces: null, neverBegin: [] };
  const later = {
    from: '2027-04',
    replaces: { month: '2027-03', stops: false },
    neverBegin: [],
  };
  const effects = { 'accounts orders': [first, later] };

  it('is the one that stands from the last change in or before it', () => {
    expect(effectFrom(effects, 'accounts', 'orders', '2027-03')).toBe(first);
    expect(effectFrom(effects, 'accounts', 'orders', '2027-04')).toBe(later);
    expect(effectFrom(effects, 'accounts', 'orders', '2028-12')).toBe(later);
  });

  it('is none where the role has no rule for what is counted', () => {
    expect(effectFrom(effects, 'accounts', 'kw', '2027-04')).toBeUndefined();
    expect(effectFrom(effects, 'store_manager', 'orders', '2027-04')).toBeUndefined();
  });
});
