import { describe, expect, it } from 'vitest';
import { chosenPeriod, comparedPeriod } from './shared';

// The days a report reads for each choice, and the earlier days set beside them
// (docs/runs/phase7/vs-insight.md point 4), all calendar dates in India.

/** Noon in India on a date, unless a time is given. */
const at = (date: string, time = '12:00') => new Date(`${date}T${time}:00+05:30`);

const pair = (
  choice: Parameters<typeof chosenPeriod>[0],
  now: Date,
  dates: { from?: string; to?: string } = {},
) => {
  const period = chosenPeriod(choice, dates, now);
  const before = comparedPeriod(choice, period);
  return [`${period.from} to ${period.to}`, `${before.from} to ${before.to}`];
};

describe('this month, to today', () => {
  it('is set beside last month, to the same day of the month', () => {
    expect(pair('this_month', at('2026-12-23'))).toEqual([
      '2026-12-01 to 2026-12-23',
      '2026-11-01 to 2026-11-23',
    ]);
    expect(pair('this_month', at('2026-12-01'))).toEqual([
      '2026-12-01 to 2026-12-01',
      '2026-11-01 to 2026-11-01',
    ]);
  });

  it('stops at the last day of a shorter month', () => {
    expect(pair('this_month', at('2026-12-31'))[1]).toBe('2026-11-01 to 2026-11-30');
    // March beside February, in a common year and in a leap year.
    expect(pair('this_month', at('2027-03-31'))[1]).toBe('2027-02-01 to 2027-02-28');
    expect(pair('this_month', at('2027-03-29'))[1]).toBe('2027-02-01 to 2027-02-28');
    expect(pair('this_month', at('2028-03-31'))[1]).toBe('2028-02-01 to 2028-02-29');
    expect(pair('this_month', at('2027-03-28'))[1]).toBe('2027-02-01 to 2027-02-28');
  });

  it('crosses a year', () => {
    expect(pair('this_month', at('2027-01-15'))).toEqual([
      '2027-01-01 to 2027-01-15',
      '2026-12-01 to 2026-12-15',
    ]);
  });

  it('goes by the day in India, not in UTC', () => {
    // 00:10 on 1 December in India is still 30 November in UTC.
    expect(pair('this_month', at('2026-12-01', '00:10'))).toEqual([
      '2026-12-01 to 2026-12-01',
      '2026-11-01 to 2026-11-01',
    ]);
    expect(pair('last_month', at('2026-12-01', '00:10'))[0]).toBe('2026-11-01 to 2026-11-30');
  });
});

describe('last month', () => {
  it('is the whole month, set beside the whole month before it', () => {
    expect(pair('last_month', at('2026-12-23'))).toEqual([
      '2026-11-01 to 2026-11-30',
      '2026-10-01 to 2026-10-31',
    ]);
    expect(pair('last_month', at('2027-03-31'))).toEqual([
      '2027-02-01 to 2027-02-28',
      '2027-01-01 to 2027-01-31',
    ]);
    expect(pair('last_month', at('2027-01-31'))).toEqual([
      '2026-12-01 to 2026-12-31',
      '2026-11-01 to 2026-11-30',
    ]);
  });
});

describe('last 3 months', () => {
  it('is this month and the two before it, set beside the 3 months before to the same day', () => {
    expect(pair('last_3_months', at('2026-12-23'))).toEqual([
      '2026-10-01 to 2026-12-23',
      '2026-07-01 to 2026-09-23',
    ]);
    expect(pair('last_3_months', at('2026-12-31'))[1]).toBe('2026-07-01 to 2026-09-30');
    expect(pair('last_3_months', at('2027-02-10'))).toEqual([
      '2026-12-01 to 2027-02-10',
      '2026-09-01 to 2026-11-10',
    ]);
  });
});

describe('chosen dates', () => {
  it('are set beside the same number of days just before', () => {
    expect(pair('dates', at('2026-12-23'), { from: '2026-12-10', to: '2026-12-16' })).toEqual([
      '2026-12-10 to 2026-12-16',
      '2026-12-03 to 2026-12-09',
    ]);
    // A whole month chosen by its dates is a number of days, not a month.
    expect(pair('dates', at('2026-12-23'), { from: '2026-03-01', to: '2026-03-31' })[1]).toBe(
      '2026-01-29 to 2026-02-28',
    );
    expect(pair('dates', at('2027-02-01'), { from: '2027-01-01', to: '2027-01-10' })[1]).toBe(
      '2026-12-22 to 2026-12-31',
    );
  });

  it('of one day are set beside the day before', () => {
    expect(pair('dates', at('2026-12-23'), { from: '2026-03-01', to: '2026-03-01' })).toEqual([
      '2026-03-01 to 2026-03-01',
      '2026-02-28 to 2026-02-28',
    ]);
  });

  it('run to today when only the first day is named, and are refused as a report refuses them', () => {
    expect(pair('dates', at('2026-12-23'), { from: '2026-12-20' })[0]).toBe(
      '2026-12-20 to 2026-12-23',
    );
    expect(() =>
      chosenPeriod('dates', { from: '2026-12-10', to: '2026-12-01' }, at('2026-12-23')),
    ).toThrow(expect.objectContaining({ details: { reason: 'report_period_backwards' } }));
    expect(() =>
      chosenPeriod('dates', { from: '2025-01-01', to: '2026-12-01' }, at('2026-12-23')),
    ).toThrow(expect.objectContaining({ details: { reason: 'report_period_too_long' } }));
  });
});

it('bounds both by midnight in India', () => {
  const period = chosenPeriod('this_month', {}, at('2026-12-23'));
  expect(comparedPeriod('this_month', period)).toMatchObject({
    start: '2026-11-01T00:00:00+05:30',
    end: '2026-11-24T00:00:00+05:30',
  });
});
