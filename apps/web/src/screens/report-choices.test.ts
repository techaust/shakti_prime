import { describe, expect, it } from 'vitest';
import {
  dateParam,
  one,
  oneOf,
  periodAsked,
  periodProblem,
  reportAddress,
  type PeriodAsked,
} from './report-choices';

const DATES = (from: string, to: string): PeriodAsked => ({ period: 'dates', from, to });

describe('what a report’s address asks for', () => {
  it('opens on this month, and keeps no dates beside a choice that names its own', () => {
    expect(periodAsked({})).toEqual({ period: 'this_month', from: '', to: '' });
    expect(periodAsked({ period: 'last_month', from: '2026-10-01', to: '2026-10-09' })).toEqual({
      period: 'last_month',
      from: '',
      to: '',
    });
    expect(periodAsked({ period: 'for_ever' }).period).toBe('this_month');
  });

  it('takes a link from before, which had dates and no choice, as chosen dates', () => {
    expect(periodAsked({ from: '2026-04-01', to: '2026-12-23' })).toEqual(
      DATES('2026-04-01', '2026-12-23'),
    );
    expect(periodAsked({ from: '2026-04-01' })).toEqual(DATES('2026-04-01', ''));
  });

  it('reads only a day that exists, and nothing given twice', () => {
    expect(dateParam('2026-02-28')).toBe('2026-02-28');
    for (const wrong of ['2026-02-30', '28-02-2026', '2026-2-8', '', undefined]) {
      expect(dateParam(wrong), String(wrong)).toBe('');
    }
    expect(dateParam(['2026-02-28', '2026-03-01'])).toBe('');
    expect(one(['a', 'b'])).toBe('');
    expect(oneOf(['source', 'campaign'], 'owner')).toBe('source');
    expect(oneOf(['source', 'campaign'], 'campaign')).toBe('campaign');
  });
});

describe('what is wrong with chosen dates', () => {
  it('finds nothing in a period that names its own days, nor in a year', () => {
    expect(periodProblem({ period: 'last_month', from: '', to: '' }, 366)).toBeUndefined();
    expect(periodProblem(DATES('2026-12-23', '2026-12-23'), 366)).toBeUndefined();
    expect(periodProblem(DATES('2025-12-23', '2026-12-23'), 366)).toBeUndefined();
  });

  it('names the box to change: the missing one, the end before the start, the start too early', () => {
    expect(periodProblem(DATES('', '2026-12-23'), 366)).toEqual({ at: 'from', what: 'missing' });
    expect(periodProblem(DATES('2026-12-23', ''), 366)).toEqual({ at: 'to', what: 'missing' });
    expect(periodProblem(DATES('2026-12-23', '2026-12-22'), 366)).toEqual({
      at: 'to',
      what: 'backwards',
    });
    expect(periodProblem(DATES('2025-12-22', '2026-12-23'), 366)).toEqual({
      at: 'from',
      what: 'tooLong',
      earliest: '2025-12-23',
    });
  });

  it('gives an earliest start the report then takes, over a leap day too', () => {
    for (const to of ['2026-12-23', '2028-02-29', '2028-12-31', '2029-03-01']) {
      const problem = periodProblem(DATES('2020-01-01', to), 366);
      if (problem?.what !== 'tooLong') throw new Error('the period is not too long');
      expect(periodProblem(DATES(problem.earliest, to), 366), to).toBeUndefined();
    }
  });
});

describe('the address of what is chosen', () => {
  it('leaves out what is not chosen and what the report opens with', () => {
    expect(reportAddress('/reports/funnel', { company: '', period: 'this_month' })).toBe(
      '/reports/funnel',
    );
    expect(
      reportAddress('/reports/funnel', { company: '2', group: 'caller', period: 'last_month' }),
    ).toBe('/reports/funnel?company=2&group=caller&period=last_month');
  });

  it('keeps dates with chosen dates alone', () => {
    const dates = { from: '2026-10-01', to: '2026-10-09' };
    expect(reportAddress('/r', { period: 'dates', ...dates })).toBe(
      '/r?period=dates&from=2026-10-01&to=2026-10-09',
    );
    expect(reportAddress('/r', { period: 'last_month', ...dates })).toBe('/r?period=last_month');
    expect(reportAddress('/r', { period: 'this_month', ...dates })).toBe('/r');
  });

  it('is read back as it was chosen', () => {
    const address = new URL(
      reportAddress('/r', { period: 'dates', from: '2026-10-01', to: '2026-10-09' }),
      'http://localhost',
    );
    expect(periodAsked(Object.fromEntries(address.searchParams))).toEqual(
      DATES('2026-10-01', '2026-10-09'),
    );
  });
});
