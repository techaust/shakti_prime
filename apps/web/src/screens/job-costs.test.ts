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
  jobCostParams,
  jobCostsHref,
  marginShareText,
} from './job-costs';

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
      jobCostParams(
        {
          view: 'engineer',
          from: '2026-11-01',
          to: '2026-11-30',
          segment: 'farmer_pumps',
          engineer: ENGINEER,
          state: 'dispatched',
          cursor: 'abc',
        },
        false,
      ),
    ).toEqual({
      view: 'engineer',
      from: '2026-11-01',
      to: '2026-11-30',
      segment: 'farmer_pumps',
      engineerId: ENGINEER,
      state: 'dispatched',
      cursor: 'abc',
    });
    // Totals by company are for a reader of every company only.
    expect(jobCostParams({ view: 'company' }, false).view).toBe('jobs');
    expect(jobCostParams({ view: 'company' }, true).view).toBe('company');
    expect(jobCostParams({ view: 'nonsense' }, true).view).toBe('jobs');
    // A period longer than a year, reversed, or with one day only falls back to this month.
    for (const period of [
      { from: '2025-01-01', to: '2026-01-02' },
      { from: '2026-02-01', to: '2026-01-01' },
      { from: '2026-02-01' },
      { from: 'yesterday', to: '2026-01-01' },
    ]) {
      const read = jobCostParams(period, true);
      expect(read.from).toBeUndefined();
      expect(read.to).toBeUndefined();
    }
    expect(jobCostParams({ from: '2025-01-01', to: '2026-01-01' }, true)).toMatchObject({
      from: '2025-01-01',
      to: '2026-01-01',
    });
    expect(jobCostParams({ segment: 'shops', engineer: 'x', state: 'lost' }, true)).toMatchObject({
      segment: undefined,
      engineerId: undefined,
      state: undefined,
    });
    expect(jobCostParams({ segment: 'none', engineer: 'none' }, true)).toMatchObject({
      segment: 'none',
      engineerId: 'none',
    });
  });

  it('writes the addresses back', () => {
    expect(jobCostsHref(2, { view: 'jobs', segment: 'none' })).toBe(
      '/finance/job-costs?company=2&segment=none',
    );
    expect(jobCostsHref(1, { view: 'engineer', from: '2026-11-01', to: '2026-11-30' })).toBe(
      '/finance/job-costs?company=1&view=engineer&from=2026-11-01&to=2026-11-30',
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
