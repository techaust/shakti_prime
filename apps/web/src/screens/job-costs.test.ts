import {
  JOB_COST_GROUPINGS,
  JOB_COST_PERIOD_MAX_DAYS,
  JOB_COST_SHEET_ENTRIES_MAX,
  JOB_COST_SOURCES,
  JOB_COST_TYPES,
} from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  JOB_COST_GROUPINGS as GROUPINGS_WEB,
  JOB_COST_PERIOD_MAX_DAYS as PERIOD_MAX_WEB,
  JOB_COST_SHEET_ENTRIES_MAX as ENTRIES_MAX_WEB,
  JOB_COST_SOURCES as SOURCES_WEB,
  JOB_COST_TYPES as TYPES_WEB,
} from './contract-values';
import {
  entrySourceKey,
  jobCostHref,
  jobCostPlace,
  jobCostsHref,
  jobPeriod,
  marginShareText,
  namesDays,
  periodDays,
  periodMonths,
} from './job-costs';

const TODAY = '2026-12-24';
const ENGINEER = '01990000-0000-7000-8000-0000000000aa';

describe('the job costs page', () => {
  it('mirrors the contract’s values for the browser', () => {
    expect(TYPES_WEB).toEqual(JOB_COST_TYPES);
    expect(GROUPINGS_WEB).toEqual(JOB_COST_GROUPINGS);
    expect(SOURCES_WEB).toEqual(JOB_COST_SOURCES);
    expect(PERIOD_MAX_WEB).toBe(JOB_COST_PERIOD_MAX_DAYS);
    expect(ENTRIES_MAX_WEB).toBe(JOB_COST_SHEET_ENTRIES_MAX);
  });

  it('reads what the address asks for, and leaves out what it cannot use', () => {
    expect(
      jobCostPlace(
        {
          view: 'engineer',
          period: '2026-11',
          segment: 'farmer_pumps',
          engineer: ENGINEER,
          state: 'dispatched',
        },
        false,
        TODAY,
      ),
    ).toEqual({
      view: 'engineer',
      period: { key: '2026-11', from: '2026-11-01', to: '2026-11-30' },
      segment: 'farmer_pumps',
      engineerId: ENGINEER,
      state: 'dispatched',
    });
    // The jobs over their budget come first; totals by company are for a reader of every company.
    expect(jobCostPlace({}, true, TODAY).view).toBe('over');
    expect(jobCostPlace({ view: 'jobs' }, true, TODAY).view).toBe('jobs');
    expect(jobCostPlace({ view: 'company' }, false, TODAY).view).toBe('over');
    expect(jobCostPlace({ view: 'company' }, true, TODAY).view).toBe('company');
    expect(jobCostPlace({ view: 'nonsense' }, true, TODAY).view).toBe('over');
    expect(
      jobCostPlace({ segment: 'shops', engineer: 'x', state: 'lost', period: 'ever' }, true, TODAY),
    ).toMatchObject({
      period: undefined,
      segment: undefined,
      engineerId: undefined,
      state: undefined,
    });
    expect(jobCostPlace({ segment: 'none', engineer: 'none' }, true, TODAY)).toMatchObject({
      segment: 'none',
      engineerId: 'none',
    });
  });

  it('answers an older link that names two days', () => {
    // A period longer than a year, reversed, or with one day only falls back to this month.
    for (const days of [
      { from: '2025-01-01', to: '2026-01-02' },
      { from: '2026-02-01', to: '2026-01-01' },
      { from: '2026-02-01' },
      { from: 'yesterday', to: '2026-01-01' },
    ]) {
      expect(jobCostPlace(days, true, TODAY).period).toBeUndefined();
    }
    const old = { view: 'segment', from: '2025-01-01', to: '2026-01-01' };
    expect(namesDays(old)).toBe(true);
    const place = jobCostPlace(old, true, TODAY);
    expect(place.period).toMatchObject({ from: '2025-01-01', to: '2026-01-01' });
    // Its new address names the same days and is not an older one any more.
    const href = jobCostsHref('2', place);
    expect(href).toBe('/finance/job-costs?company=2&view=segment&period=2025-01-01_2026-01-01');
    const query = Object.fromEntries(new URL(href, 'http://localhost').searchParams);
    expect(namesDays(query)).toBe(false);
    expect(jobCostPlace(query, true, TODAY)).toEqual(place);
  });

  it('offers periods the server takes', () => {
    expect(periodMonths('2026-02-10').slice(0, 3)).toEqual(['2026-01', '2025-12', '2025-11']);
    expect(jobPeriod('last3', TODAY)).toMatchObject({ from: '2026-10-01', to: TODAY });
    expect(jobPeriod('last12', TODAY)).toMatchObject({ from: '2026-01-01', to: TODAY });
    expect(jobPeriod('2026-02', TODAY)).toMatchObject({ from: '2026-02-01', to: '2026-02-28' });
    expect(jobPeriod('2024-02', TODAY)).toBeUndefined();
    // The last day of a month of a leap year, when the running year is at its longest.
    const longest = jobPeriod('last12', '2028-02-29');
    expect(periodDays(longest?.from ?? '', longest?.to ?? '')).toBeLessThanOrEqual(
      JOB_COST_PERIOD_MAX_DAYS,
    );
  });

  it('writes the addresses back', () => {
    expect(jobCostsHref('2', { view: 'jobs', segment: 'none' })).toBe(
      '/finance/job-costs?company=2&view=jobs&segment=none',
    );
    expect(jobCostsHref(undefined, { view: 'over' })).toBe('/finance/job-costs');
    expect(jobCostsHref(undefined, { view: 'engineer', period: jobPeriod('2026-11', TODAY) })).toBe(
      '/finance/job-costs?view=engineer&period=2026-11',
    );
    expect(jobCostHref(1, ENGINEER)).toBe(`/finance/job-costs/${ENGINEER}?company=1`);
  });

  it('writes a margin’s share from basis points', () => {
    expect(marginShareText(4028)).toBe('40.28%');
    expect(marginShareText(-1250)).toBe('-12.50%');
    expect(marginShareText(5)).toBe('0.05%');
    expect(marginShareText(-30_000_000)).toBe('-3,00,000.00%');
    expect(marginShareText(null)).toBeNull();
  });

  it('names each source of an entry', () => {
    const entry = { chargeKind: null, reversal: false };
    expect(entrySourceKey({ ...entry, source: 'stock_movement' })).toBe('dispatch');
    expect(
      entrySourceKey({ source: 'project_cost_line', chargeKind: 'labour', reversal: false }),
    ).toBe('labour');
    expect(
      entrySourceKey({ source: 'project_cost_line', chargeKind: 'contractor', reversal: false }),
    ).toBe('contractor');
    expect(
      entrySourceKey({ source: 'project_cost_line', chargeKind: 'other_direct', reversal: false }),
    ).toBe('otherDirect');
    expect(
      entrySourceKey({ source: 'project_cost_line', chargeKind: 'labour', reversal: true }),
    ).toBe('reversal');
    expect(entrySourceKey({ ...entry, source: 'expense_line' })).toBe('expense');
    expect(entrySourceKey({ ...entry, source: 'warranty_replacement' })).toBe(
      'warrantyReplacement',
    );
    expect(entrySourceKey({ ...entry, source: 'warranty_credit' })).toBe('warrantyCredit');
  });
});
