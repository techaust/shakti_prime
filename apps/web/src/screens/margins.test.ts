import type {
  IncentiveStatementsDto,
  JobCostGroupDto,
  JobCostRowDto,
  JobCostVarianceDto,
} from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  statementsTable,
  varianceFilters,
  varianceHref,
  varianceTable,
  varianceTotals,
  type StatementWords,
  type VarianceWords,
} from './margins';
import { reportCsv } from './reports';

// RP1b's pure helpers (docs/runs/phase6/rp1b-margins.md point 10): each view's columns, cells and
// totals line stay in step, so no amount moves under another heading on the page or in the file;
// the address carries only what the report takes. Every figure here is made up for the test.

const words: VarianceWords = {
  heading: (column) => `[${column}]`,
  segment: (segment) => `<${segment}>`,
  noEngineer: 'No engineer',
  hidden: 'Hidden',
  flag: (flag) => `!${flag}`,
  totals: 'Every job',
};

const costs = {
  material: '9000.00',
  labour: '1000.00',
  expense: '0.00',
  warranty: '0.00',
  other: '0.00',
};

const row: JobCostRowDto = {
  orderId: '01990000-0000-7000-8000-000000000001',
  entityId: 1,
  soNo: 'SO/1',
  state: 'confirmed',
  confirmedAt: '2026-06-02T05:00:00.000Z',
  projectId: null,
  projectNo: null,
  customerName: null,
  segment: null,
  rollup: {
    costs,
    totalCost: '14000.00',
    budget: '8000.00',
    variance: '1000.00',
    revenue: '10000.00',
    margin: '-4000.00',
    marginShareBp: -4000,
    noRevenue: false,
    credited: false,
    budgetIncomplete: true,
  },
};

const group = (key: string, name: string | null): JobCostGroupDto => ({
  key,
  name,
  jobs: 2,
  costs,
  totalCost: '14000.00',
  budget: '8000.00',
  budgetedMaterial: '9000.00',
  variance: '1000.00',
  revenue: '10000.00',
  margin: '-4000.00',
  marginShareBp: -4000,
  noRevenueJobs: 0,
  creditedJobs: 0,
  budgetIncompleteJobs: 1,
});

const report = (view: JobCostVarianceDto['view']): JobCostVarianceDto => ({
  report: 'job_cost_variance',
  entityId: 1,
  from: '2026-06-01',
  to: '2026-06-30',
  truncated: false,
  view,
  segment: null,
  rows: view === 'job' ? [row] : [],
  groups:
    view === 'job'
      ? []
      : view === 'segment'
        ? [group('farmer_pumps', null), group('none', null)]
        : [group('01990000-0000-7000-8000-0000000000e1', 'An engineer'), group('none', null)],
  totals: group('total', null),
});

describe('varianceTable', () => {
  for (const view of ['job', 'segment', 'engineer'] as const) {
    it(`keeps the ${view} view's columns, cells and totals line in step`, () => {
      const table = varianceTable(report(view), words);
      expect(table.columns.length).toBe(view === 'job' ? 16 : 11);
      expect(table.rows.length).toBeGreaterThan(0);
      for (const r of table.rows) expect(r.cells).toHaveLength(table.columns.length);
      expect(table.totals).toHaveLength(table.columns.length);
      expect(table.totals?.[0]).toEqual({ kind: 'text', value: 'Every job' });
      // The figures sit under their own headings.
      const at = (id: string) => table.columns.findIndex((c) => c.id === id);
      const first = table.rows[0]?.cells ?? [];
      expect(first[at('margin')]).toEqual({ kind: 'money', value: '-4000.00' });
      expect(first[at('budget')]).toEqual({ kind: 'money', value: '8000.00' });
      expect(table.totals?.[at('revenue')]).toEqual({ kind: 'money', value: '10000.00' });
      expect(table.totals?.[at('share')]).toEqual({ kind: 'text', value: '-40.00%' });
    });
  }

  it('names each job by its order with its flags, and a hidden customer and no line in words', () => {
    const table = varianceTable(report('job'), words);
    const cells = table.rows[0]?.cells ?? [];
    expect(table.columns.map((c) => c.id).slice(0, 4)).toEqual([
      'order',
      'project',
      'customer',
      'segment',
    ]);
    expect(cells.slice(0, 4)).toEqual([
      { kind: 'text', value: 'SO/1' },
      { kind: 'text', value: '' },
      { kind: 'text', value: 'Hidden' },
      { kind: 'text', value: '<none>' },
    ]);
    expect(cells.at(-1)).toEqual({ kind: 'text', value: '!budgetIncomplete' });
    expect(table.columns.find((c) => c.id === 'notes')?.numeric).toBe(false);
  });

  it('tells a job credited in full from one not invoiced yet', () => {
    const notesOf = (rollup: Partial<JobCostRowDto['rollup']>) => {
      const base = report('job');
      const rows = [{ ...row, rollup: { ...row.rollup, budgetIncomplete: false, ...rollup } }];
      return varianceTable({ ...base, rows }, words).rows[0]?.cells.at(-1);
    };
    expect(notesOf({ noRevenue: true })).toEqual({ kind: 'text', value: '!noRevenue' });
    expect(notesOf({ noRevenue: true, credited: true })).toEqual({
      kind: 'text',
      value: '!credited',
    });
  });

  it('says that a job was cancelled, and never that its revenue is still to come', () => {
    const notesOf = (rollup: Partial<JobCostRowDto['rollup']>) => {
      const rows = [
        {
          ...row,
          state: 'cancelled' as const,
          rollup: { ...row.rollup, budgetIncomplete: false, ...rollup },
        },
      ];
      return varianceTable({ ...report('job'), rows }, words).rows[0]?.cells.at(-1);
    };
    expect(notesOf({ noRevenue: true })).toEqual({ kind: 'text', value: '!cancelled' });
    expect(notesOf({ noRevenue: true, credited: true })).toEqual({
      kind: 'text',
      value: '!cancelled; !credited',
    });
  });

  it('names the groups: a business line by its words, an engineer by name, none as none', () => {
    const lines = varianceTable(report('segment'), words).rows.map((r) => r.cells[0]);
    expect(lines).toEqual([
      { kind: 'text', value: '<farmer_pumps>' },
      { kind: 'text', value: '<none>' },
    ]);
    const engineers = varianceTable(report('engineer'), words).rows.map((r) => r.cells[0]);
    expect(engineers).toEqual([
      { kind: 'text', value: 'An engineer' },
      { kind: 'text', value: 'No engineer' },
    ]);
  });

  it('writes a loss as a number in the file, never as text', () => {
    const csv = reportCsv(varianceTable(report('segment'), words));
    expect(csv).toContain(',-4000.00,');
    expect(csv).not.toContain("'-4000.00");
  });

  it('gives the totals tiles one figure per heading', () => {
    const tiles = varianceTotals(report('job'), words);
    expect(tiles.map((t) => t.id)).toEqual([
      'jobs',
      'budget',
      'budgetedMaterial',
      'variance',
      'cost',
      'revenue',
      'margin',
      'share',
      'noRevenueJobs',
      'budgetIncompleteJobs',
    ]);
    expect(tiles[0]?.cell).toEqual({ kind: 'count', value: 2 });
  });
});

describe('statementsTable', () => {
  const statementWords: StatementWords = {
    heading: (column) => column,
    kind: (kind) => `(${kind})`,
    unnamed: 'Unnamed',
    date: (iso) => `on ${iso}`,
  };
  const dto: IncentiveStatementsDto = {
    report: 'incentive_statements',
    entityId: 1,
    month: '2026-05',
    truncated: false,
    rows: [
      {
        kind: 'person',
        id: '01990000-0000-7000-8000-0000000000a1',
        name: null,
        leftOn: '2026-05-20',
        totals: { earned: '500.00', released: '500.00', waiting: '0.00', withdrawn: '0.00' },
      },
    ],
  };

  it('has a line per payee, no totals line and no phone column', () => {
    const table = statementsTable(dto, statementWords);
    expect(table.totals).toBeNull();
    expect(table.columns.map((c) => c.id)).toEqual([
      'payee',
      'kind',
      'leftOn',
      'earned',
      'released',
      'waiting',
      'withdrawn',
    ]);
    expect(table.rows[0]?.cells).toHaveLength(7);
    expect(table.rows[0]?.cells.slice(0, 3)).toEqual([
      { kind: 'text', value: 'Unnamed' },
      { kind: 'text', value: '(person)' },
      { kind: 'text', value: 'on 2026-05-20' },
    ]);
  });
});

describe('varianceFilters', () => {
  it('keeps dates, a view and with each job a business line', () => {
    expect(
      varianceFilters({ from: '2026-04-01', to: '2026-04-30', view: 'job', segment: 'none' }),
    ).toEqual({ from: '2026-04-01', to: '2026-04-30', view: 'job', segment: 'none' });
    expect(varianceFilters({ segment: 'farmer_pumps' })).toEqual({ segment: 'farmer_pumps' });
  });

  it('drops bad dates, an unknown view and a business line outside the job view', () => {
    expect(
      varianceFilters({ from: '01-04-2026', to: ['2026-04-30'], view: 'company', segment: 'x' }),
    ).toEqual({});
    expect(varianceFilters({ view: 'engineer', segment: 'farmer_pumps' })).toEqual({
      view: 'engineer',
    });
  });
});

describe('varianceHref', () => {
  it('names the company and leaves out what is not set, and the default view', () => {
    expect(varianceHref(1, {})).toBe('/reports/job-cost-variance?company=1');
    expect(varianceHref(2, { from: '2026-04-01', to: '2026-12-04', view: 'job' })).toBe(
      '/reports/job-cost-variance?company=2&from=2026-04-01&to=2026-12-04',
    );
    expect(varianceHref(1, { view: 'engineer' })).toBe(
      '/reports/job-cost-variance?company=1&view=engineer',
    );
  });
});
