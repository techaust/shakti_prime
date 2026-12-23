import {
  hasGrant,
  STAFF_ROLE_KEYS,
  type FulfilmentDto,
  type FunnelDto,
  type LibraryReport,
  type LoanStatusDto,
  type PermissionGrant,
  type ProjectCycleDto,
  type QuoteToOrderDto,
  type SubsidyStatusDto,
} from '@shakti/contracts';
import { grantsForRole } from '@shakti/db/testing';
import { reportLibrary } from '@shakti/domain';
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
  type LibraryKey,
  type ReportWords,
} from './reports';
import { REPORT_SLUGS } from './inventory-reports';
import { REPORT_KEYS } from './contract-values';

const words: ReportWords = {
  heading: (column) => `[${column}]`,
  groupName: (group) => `<${group}>`,
  noneOf: (group) => `no ${group}`,
  segment: (segment) => `segment ${segment}`,
  loanState: (state) => `loan ${state}`,
  stage: (stage) => `stage ${stage}`,
  gate: (gate) => `gate ${gate}`,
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

// docs/runs/phase7/vs-insight.md point 1: `/reports` and `/inventory/reports` become one library,
// offered from the domain's list. Until the pages read it, this holds the two together.
describe('the one library of the domain', () => {
  const MOVED: Partial<Record<LibraryKey, LibraryReport>> = {
    funnel: 'leads_and_orders',
    ad_roi: 'leads_and_orders',
    ageing: 'payments_due',
  };

  it('offers each role exactly what its two libraries offered it', () => {
    for (const role of STAFF_ROLE_KEYS) {
      const grants = grantsForRole(role);
      const holds = (g: PermissionGrant) => hasGrant(grants, g.key, g.scope);
      const before = new Set<LibraryReport>();
      if (navRequires('reports').every(holds)) {
        for (const { key, requires, anyOf } of REPORT_LIBRARY) {
          if (!requires.every(holds) || (anyOf !== undefined && !anyOf.some(holds))) continue;
          before.add(MOVED[key] ?? (key as LibraryReport));
        }
      }
      // The second library's pages, and the stock valuation's own, for the roles that open them.
      if (navRequires('inventory-home').every(holds)) {
        for (const key of Object.keys(REPORT_SLUGS) as (keyof typeof REPORT_SLUGS)[]) {
          before.add(key === 'ageing' ? 'stock_ageing' : key);
        }
      }
      if (navRequires('inventory-valuation').every(holds)) before.add('stock_valuation');
      const now = reportLibrary(grants).flatMap((g) => g.reports.map((r) => r.report));
      expect([...now].sort(), role).toEqual([...before].sort());
    }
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

  it('names the business lines of the funnel, never their codes', () => {
    const table = reportTable(
      {
        ...funnel,
        groupBy: 'segment',
        rows: [
          { key: 'farmer_pumps', name: null, leads: 4, qualified: 2, quoted: 1, won: 1, lost: 1 },
        ],
      },
      words,
    );
    expect(table.columns[0]?.heading).toBe('<segment>');
    expect(table.rows[0]?.cells[0]).toEqual({ kind: 'text', value: 'segment farmer_pumps' });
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
      withoutSentTime: 0,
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

  it('counts the subsidy applications by stage, with the longest wait in the totals (J4)', () => {
    const report: SubsidyStatusDto = {
      report: 'subsidy_status',
      entityId: 1,
      from: '2026-11-01',
      to: '2026-11-30',
      truncated: false,
      applications: 3,
      rows: [
        { stage: 'feasibility', applications: 2, oldestDays: 6 },
        { stage: 'cancelled', applications: 1, oldestDays: 2 },
      ],
    };
    const table = reportTable(report, words);
    expect(table.columns.map((c) => c.heading)).toEqual([
      '[stage]',
      '[applications]',
      '[oldestDays]',
    ]);
    expect(table.second).toBeUndefined();
    const csv = reportCsv(table);
    expect(csv).toBe(
      '[stage],[applications],[oldestDays]\r\nstage feasibility,2,6\r\nstage cancelled,1,2\r\nAll,3,6\r\n',
    );
  });

  it('writes project cycle’s subsidy gates as a second table after its steps (J4)', () => {
    const report: ProjectCycleDto = {
      report: 'project_cycle',
      entityId: 1,
      from: '2026-11-01',
      to: '2026-11-30',
      truncated: false,
      kind: null,
      projects: 2,
      rows: [
        {
          key: 'site_survey',
          title: null,
          position: 1,
          done: 2,
          skipped: 0,
          open: 0,
          medianDays: 1.5,
          p90Days: 3.5,
          waitingNow: 1,
        },
      ],
      gates: [
        {
          gate: 'portal_registration',
          approved: 2,
          returned: 0,
          waiting: 0,
          notSent: 0,
          medianDays: 2,
        },
        {
          gate: 'net_metering',
          approved: 0,
          returned: 0,
          waiting: 1,
          notSent: 1,
          medianDays: null,
        },
      ],
    };
    const table = reportTable(report, words);
    expect(table.second?.columns.map((c) => c.heading)).toEqual([
      '[gate]',
      '[approved]',
      '[returned]',
      '[waiting]',
      '[notSent]',
      '[answerDays]',
    ]);
    expect(reportCsv(table)).toBe(
      [
        '[step],[done],[skipped],[open],[medianDays]',
        'step site_survey,2,0,0,1.5',
        '',
        '[gate],[approved],[returned],[waiting],[notSent],[answerDays]',
        'gate portal_registration,2,0,0,0,2',
        'gate net_metering,0,0,1,1,',
        '',
      ].join('\r\n'),
    );
    // A period with no PM Surya Ghar project has no second table.
    expect(reportTable({ ...report, gates: [] }, words).second).toBeUndefined();
  });
});
