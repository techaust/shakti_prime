import type { FulfilmentDto, FunnelDto, LoanStatusDto, QuoteToOrderDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { navRequires } from '../nav';
import {
  isPeriodReport,
  periodProblem,
  REPORT_LIBRARY,
  reportCsv,
  reportFilters,
  reportTable,
  type ReportWords,
} from './reports';
import { REPORT_KEYS } from './contract-values';

const words: ReportWords = {
  heading: (column) => `[${column}]`,
  groupName: (group) => `<${group}>`,
  noneOf: (group) => `no ${group}`,
  segment: (segment) => `segment ${segment}`,
  loanState: (state) => `loan ${state}`,
  step: (step) => step.title ?? `step ${step.key}`,
  totals: 'All',
};

const funnel: FunnelDto = {
  report: 'funnel',
  entityId: 1,
  from: '2026-11-01',
  to: '2026-11-30',
  groupBy: 'campaign',
  segment: null,
  truncated: false,
  rows: [
    { key: '=SUM(A1)', name: '=SUM(A1)', leads: 3, qualified: 2, quoted: 1, won: 1, lost: 0 },
    { key: null, name: null, leads: 1, qualified: 0, quoted: 0, won: 0, lost: 1 },
  ],
  totals: { leads: 4, qualified: 2, quoted: 1, won: 1, lost: 1 },
};

describe('the report library', () => {
  it('lists every report of the contract, and the two views with their own menu grants', () => {
    const keys = REPORT_LIBRARY.map((e) => e.key);
    for (const key of REPORT_KEYS) expect(keys).toContain(key);
    const valuation = REPORT_LIBRARY.find((e) => e.key === 'stock_valuation');
    expect(valuation?.requires).toEqual(navRequires('inventory-valuation'));
    const ageing = REPORT_LIBRARY.find((e) => e.key === 'ageing');
    expect(ageing?.requires).toEqual(navRequires('finance-ageing'));
    expect(navRequires('reports')).toEqual([{ key: 'reports.read', scope: 'team' }]);
  });

  it('names every report in plain words', () => {
    const entries: Record<string, { title: string; line: string }> = en.reports.entries;
    for (const entry of REPORT_LIBRARY) {
      expect(entries[entry.key]?.title, entry.key).toBeTruthy();
      expect(entries[entry.key]?.line, entry.key).toBeTruthy();
    }
    expect(isPeriodReport('funnel')).toBe(true);
    expect(isPeriodReport('stock_valuation')).toBe(false);
  });
});

describe('reportFilters', () => {
  it('keeps the dates, a grouping the report offers and a business line', () => {
    expect(
      reportFilters('funnel', {
        from: '2026-11-01',
        to: '2026-11-30',
        group: 'caller',
        segment: 'farmer_pumps',
      }),
    ).toEqual({ from: '2026-11-01', to: '2026-11-30', groupBy: 'caller', segment: 'farmer_pumps' });
  });

  it('leaves out what the report does not take', () => {
    expect(
      reportFilters('loan_status', { from: '1-11-2026', group: 'caller', segment: 'farmer_pumps' }),
    ).toEqual({});
    expect(reportFilters('quote_to_order', { group: 'campaign', segment: ['x'] })).toEqual({});
  });
});

describe('periodProblem', () => {
  it('refuses an end before the start and a period over a year', () => {
    expect(periodProblem('2026-11-02', '2026-11-01')).toBe('backwards');
    // 1-11-2025 to 1-11-2026 is 366 days, both ends counted; a day more is too long.
    expect(periodProblem('2025-10-31', '2026-11-01')).toBe('tooLong');
    expect(periodProblem('2025-11-01', '2026-11-01')).toBeUndefined();
    expect(periodProblem('2026-11-01', '2026-11-01')).toBeUndefined();
  });
});

describe('reportTable and reportCsv', () => {
  it('writes the funnel as the page shows it, with no cell read as a formula', () => {
    const table = reportTable(funnel, words);
    expect(table.columns.map((c) => c.heading)).toEqual([
      '<campaign>',
      '[leads]',
      '[qualified]',
      '[quoted]',
      '[won]',
      '[lost]',
    ]);
    expect(reportCsv(table)).toBe(
      [
        '<campaign>,[leads],[qualified],[quoted],[won],[lost]',
        "'=SUM(A1),3,2,1,1,0",
        'no campaign,1,0,0,0,1',
        'All,4,2,1,1,1',
        '',
      ].join('\r\n'),
    );
  });

  it('names segments and callers in quote to order, and leaves an empty rate empty', () => {
    const report: QuoteToOrderDto = {
      report: 'quote_to_order',
      entityId: 1,
      from: '2026-11-01',
      to: '2026-11-30',
      groupBy: 'segment',
      segment: null,
      truncated: false,
      rows: [
        { key: 'farmer_pumps', name: null, quotes: 4, accepted: 3, orders: 2, ratePercent: 50 },
      ],
      totals: { quotes: 0, accepted: 0, orders: 0, ratePercent: null },
    };
    const csv = reportCsv(reportTable(report, words));
    expect(csv).toContain('segment farmer_pumps,4,3,2,50');
    expect(csv).toContain('All,0,0,0,\r\n');
  });

  it('writes fulfilment time per business line, an order none delivered leaving its days empty', () => {
    const report: FulfilmentDto = {
      report: 'fulfilment',
      entityId: 1,
      from: '2026-11-01',
      to: '2026-11-30',
      truncated: false,
      rows: [
        {
          segment: 'farmer_pumps',
          orders: 3,
          delivered: 2,
          open: 1,
          medianDays: 4.5,
          p90Days: 6.5,
          oldestOpenDays: 12,
        },
        {
          segment: 'dealer_wholesale',
          orders: 1,
          delivered: 0,
          open: 1,
          medianDays: null,
          p90Days: null,
          oldestOpenDays: 3,
        },
      ],
      totals: {
        orders: 4,
        delivered: 2,
        open: 2,
        medianDays: 4.5,
        p90Days: 6.5,
        oldestOpenDays: 12,
      },
    };
    const table = reportTable(report, words);
    expect(table.columns.map((c) => c.heading)).toEqual([
      '<segment>',
      '[orders]',
      '[delivered]',
      '[medianDays]',
      '[p90Days]',
      '[openOrders]',
      '[oldestOpenDays]',
    ]);
    const csv = reportCsv(table);
    expect(csv).toContain('segment farmer_pumps,3,2,4.5,6.5,1,12');
    expect(csv).toContain('segment dealer_wholesale,1,0,,,1,3');
    expect(csv).toContain('All,4,2,4.5,6.5,2,12');
  });

  it('totals the loans with the longest wait', () => {
    const report: LoanStatusDto = {
      report: 'loan_status',
      entityId: 1,
      from: '2026-11-01',
      to: '2026-11-30',
      truncated: false,
      loans: 3,
      rows: [
        { state: 'applied', loans: 2, oldestDays: 4 },
        { state: 'rejected', loans: 1, oldestDays: 9 },
      ],
    };
    expect(reportTable(report, words).totals).toEqual([
      { kind: 'text', value: 'All' },
      { kind: 'count', value: 3 },
      { kind: 'decimal', value: 9 },
    ]);
  });
});
