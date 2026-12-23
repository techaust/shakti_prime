// RP1a the report library (docs/03-roadmap-appendix/phase6.md §5, PRD RPT-01 and RPT-02): which
// reports the library lists and what each needs, the filters a report's address carries, and each
// report as one table of headings and cells, so its page and its downloaded file read the same.
// Pure, so the pages, the screens and their tests share it. Amounts and counts go to the file as
// plain numbers, which a spreadsheet adds up.

import type {
  FunnelGroup,
  PermissionGrant,
  QuoteOrderGroup,
  ReportDto,
  ReportKey,
  Segment,
  StockValuationDto,
  SubsidyGateKey,
  SubsidyStage,
} from '@shakti/contracts';
import { csvText } from './csv';
import { FUNNEL_GROUPS, QUOTE_ORDER_GROUPS, REPORT_PERIOD_DAYS_MAX } from './contract-values';

/** The reports read over a period, each on its own page at `/reports/<key>`. */
export const PERIOD_REPORTS = [
  'funnel',
  'ad_roi',
  'quote_to_order',
  'fulfilment',
  'project_cycle',
  'loan_status',
  'subsidy_status',
] as const satisfies readonly ReportKey[];
export type PeriodReportKey = (typeof PERIOD_REPORTS)[number];

/** A report of the library's: its period reports, and the two views that have their own pages. */
export type LibraryKey =
  | PeriodReportKey
  | 'stock_valuation'
  | 'ageing'
  // RP1b: the job-cost variance's own page, and HR3's incentives.
  | 'job_cost_variance'
  | 'incentive_statements';

export interface LibraryEntry {
  key: LibraryKey;
  href: string;
  /** Every grant the report needs besides `reports.read`, as its query checks them. */
  requires: readonly PermissionGrant[];
  /** One of these at least, besides `requires` (RP1b's incentive statements). */
  anyOf?: readonly PermissionGrant[];
}

/**
 * The library in its order (BLUEPRINT §8.10). The stock valuation and the payments due by age
 * are their own screens, listed with the grants their menu entries need.
 */
export const REPORT_LIBRARY: readonly LibraryEntry[] = [
  { key: 'funnel', href: '/reports/funnel', requires: [{ key: 'crm.lead.read', scope: 'own' }] },
  { key: 'ad_roi', href: '/reports/ad_roi', requires: [{ key: 'crm.lead.read', scope: 'own' }] },
  {
    key: 'quote_to_order',
    href: '/reports/quote_to_order',
    requires: [{ key: 'crm.lead.read', scope: 'own' }],
  },
  {
    key: 'fulfilment',
    href: '/reports/fulfilment',
    // The orders, opened as loan status opens them, and their dispatches as the Dispatch tab
    // lists them.
    requires: [
      { key: 'crm.account.read', scope: 'own' },
      { key: 'crm.lead.read', scope: 'own' },
      { key: 'inventory.stock.read', scope: 'own' },
    ],
  },
  {
    key: 'project_cycle',
    href: '/reports/project_cycle',
    requires: [{ key: 'projects.read', scope: 'own' }],
  },
  {
    key: 'loan_status',
    href: '/reports/loan_status',
    // The loans, and the customer orders they belong to, opened with their leads.
    requires: [
      { key: 'crm.account.read', scope: 'own' },
      { key: 'crm.lead.read', scope: 'own' },
    ],
  },
  {
    key: 'subsidy_status',
    href: '/reports/subsidy_status',
    // The applications, read with their projects as the Subsidy tab reads them.
    requires: [{ key: 'projects.read', scope: 'own' }],
  },
  {
    key: 'stock_valuation',
    href: '/inventory/valuation',
    requires: [
      { key: 'inventory.stock.read', scope: 'entity' },
      { key: 'finance.cost.read', scope: 'entity' },
    ],
  },
  { key: 'ageing', href: '/finance/ageing', requires: [{ key: 'finance.read', scope: 'own' }] },
  // RP1b: the job-cost variance (FN6's queries need both grants for the company), and the
  // incentive statements, HR3's screen, for a reader of every payee's (the Executive and HR).
  {
    key: 'job_cost_variance',
    href: '/reports/job-cost-variance',
    requires: [
      { key: 'finance.cost.read', scope: 'entity' },
      { key: 'finance.read', scope: 'entity' },
    ],
  },
  {
    key: 'incentive_statements',
    href: '/hr/incentives',
    requires: [],
    anyOf: [
      { key: 'hr.incentive.read', scope: 'all' },
      { key: 'hr.incentive.manage', scope: 'all' },
    ],
  },
];

export function isPeriodReport(key: string): key is PeriodReportKey {
  return (PERIOD_REPORTS as readonly string[]).includes(key);
}

const SEGMENTS = [
  'farmer_pumps',
  'residential_rooftop',
  'commercial_epc',
  'dealer_wholesale',
] as const satisfies readonly Segment[];

/** The business lines a report may be narrowed to. */
export const REPORT_SEGMENTS = SEGMENTS;

/** The groupings a report offers; none for a report that is not grouped. */
export function reportGroups(key: PeriodReportKey): readonly (FunnelGroup | QuoteOrderGroup)[] {
  if (key === 'funnel') return FUNNEL_GROUPS;
  if (key === 'quote_to_order') return QUOTE_ORDER_GROUPS;
  return [];
}

/** Whether a report may be narrowed to one business line. */
export function hasSegment(key: PeriodReportKey): boolean {
  return key === 'funnel' || key === 'quote_to_order';
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');

/**
 * The filters a report's address carries (`?from=&to=&group=&segment=`), as the report's query
 * takes them: a date in `YYYY-MM-DD` form, a grouping the report offers and a business line.
 * Anything else is left out, so the query's own defaults apply (this month, its first grouping).
 */
export function reportFilters(
  key: PeriodReportKey,
  query: Record<string, string | string[] | undefined>,
): Record<string, string> {
  const filters: Record<string, string> = {};
  const from = one(query.from);
  const to = one(query.to);
  if (DATE.test(from)) filters.from = from;
  if (DATE.test(to)) filters.to = to;
  const group = one(query.group);
  if ((reportGroups(key) as readonly string[]).includes(group)) filters.groupBy = group;
  const segment = one(query.segment);
  if (hasSegment(key) && (SEGMENTS as readonly string[]).includes(segment)) {
    filters.segment = segment;
  }
  return filters;
}

const DAY_MS = 86_400_000;

/**
 * What is wrong with a period a person typed, before it is asked for: an end before the start, or
 * longer than a report reads. The query refuses both too.
 */
export function periodProblem(from: string, to: string): 'backwards' | 'tooLong' | undefined {
  if (to < from) return 'backwards';
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS + 1;
  return days > REPORT_PERIOD_DAYS_MAX ? 'tooLong' : undefined;
}

/** One cell of a report: its words, a count, an amount in rupees, or a number with decimals. */
export type ReportCell =
  | { kind: 'text'; value: string }
  | { kind: 'count'; value: number }
  | { kind: 'money'; value: string }
  | { kind: 'decimal'; value: number | null };

export interface ReportColumn {
  id: string;
  heading: string;
  numeric: boolean;
}

export interface ReportTable {
  columns: ReportColumn[];
  rows: { key: string; cells: ReportCell[] }[];
  /** The totals line, under the rows; null for a report without one. */
  totals: ReportCell[] | null;
  /**
   * A second table under the first, with columns of its own: project cycle's subsidy gates (J4).
   * Absent for a report without one, and for project cycle when no project of the period has any.
   */
  second?: ReportTable;
}

/** The words a report's table needs, from the page's catalogue. */
export interface ReportWords {
  /** A column's heading, by its id (`group` is named by `groupName`). */
  heading: (column: string) => string;
  /** The heading of the first column for a grouping. */
  groupName: (group: FunnelGroup | QuoteOrderGroup) => string;
  /** What a group with no key is called: no source, no campaign, nobody assigned. */
  noneOf: (group: 'source' | 'campaign' | 'caller') => string;
  segment: (segment: string) => string;
  loanState: (state: string) => string;
  /** A stage of the PM Surya Ghar flow, and one of its gates (J4). */
  stage: (stage: SubsidyStage) => string;
  gate: (gate: SubsidyGateKey) => string;
  step: (step: { key: string; title: string | null }) => string;
  /** The totals line's name. */
  totals: string;
}

const text = (value: string): ReportCell => ({ kind: 'text', value });
const count = (value: number): ReportCell => ({ kind: 'count', value });
const money = (value: string): ReportCell => ({ kind: 'money', value });
const decimal = (value: number | null): ReportCell => ({ kind: 'decimal', value });

/** A period report's answer: the reports this file lays out as one table. */
export type PeriodReportDto = Extract<ReportDto, { report: PeriodReportKey }>;
type PeriodReport = PeriodReportDto;

/** Whether an answer is a period report's (not the stock valuation's or RP1b's). */
export function isPeriodAnswer(report: ReportDto): report is PeriodReportDto {
  return isPeriodReport(report.report);
}

/** A report as one table, in the page's order and words. */
export function reportTable(report: PeriodReport, words: ReportWords): ReportTable {
  const columns = (ids: string[], numericFrom: number): ReportColumn[] =>
    ids.map((id, i) => ({ id, heading: words.heading(id), numeric: i >= numericFrom }));
  switch (report.report) {
    case 'funnel': {
      const group = report.groupBy;
      const name = (key: string | null, label: string | null) =>
        group === 'segment'
          ? words.segment(key ?? '')
          : key === null
            ? words.noneOf(group)
            : (label ?? key);
      const figures = (r: typeof report.totals) => [
        count(r.leads),
        count(r.qualified),
        count(r.quoted),
        count(r.won),
        count(r.lost),
      ];
      return {
        columns: [
          { id: 'group', heading: words.groupName(group), numeric: false },
          ...columns(['leads', 'qualified', 'quoted', 'won', 'lost'], 0),
        ],
        rows: report.rows.map((r) => ({
          key: r.key ?? '',
          cells: [text(name(r.key, r.name)), ...figures(r)],
        })),
        totals: [text(words.totals), ...figures(report.totals)],
      };
    }
    case 'ad_roi': {
      const figures = (r: typeof report.totals) => [
        count(r.leads),
        count(r.won),
        count(r.orders),
        money(r.ordersValue),
      ];
      return {
        columns: columns(['source', 'campaign', 'leads', 'won', 'orders', 'ordersValue'], 2),
        rows: report.rows.map((r) => ({
          key: `${r.sourceId ?? ''}/${r.campaign ?? ''}`,
          cells: [
            text(r.sourceId === null ? words.noneOf('source') : (r.sourceName ?? '')),
            text(r.campaign ?? words.noneOf('campaign')),
            ...figures(r),
          ],
        })),
        totals: [text(words.totals), text(''), ...figures(report.totals)],
      };
    }
    case 'quote_to_order': {
      const group = report.groupBy;
      const name = (key: string | null, label: string | null) =>
        group === 'segment'
          ? words.segment(key ?? '')
          : key === null
            ? words.noneOf('caller')
            : (label ?? key);
      const figures = (r: typeof report.totals) => [
        count(r.quotes),
        count(r.accepted),
        count(r.orders),
        decimal(r.ratePercent),
      ];
      return {
        columns: [
          { id: 'group', heading: words.groupName(group), numeric: false },
          ...columns(['quotes', 'accepted', 'orders', 'rate'], 0),
        ],
        rows: report.rows.map((r) => ({
          key: r.key ?? '',
          cells: [text(name(r.key, r.name)), ...figures(r)],
        })),
        totals: [text(words.totals), ...figures(report.totals)],
      };
    }
    case 'fulfilment': {
      const figures = (r: typeof report.totals) => [
        count(r.orders),
        count(r.delivered),
        decimal(r.medianDays),
        decimal(r.p90Days),
        count(r.open),
        decimal(r.oldestOpenDays),
      ];
      return {
        columns: [
          { id: 'segment', heading: words.groupName('segment'), numeric: false },
          ...columns(
            ['orders', 'delivered', 'medianDays', 'p90Days', 'openOrders', 'oldestOpenDays'],
            0,
          ),
        ],
        rows: report.rows.map((r) => ({
          key: r.segment,
          cells: [text(words.segment(r.segment)), ...figures(r)],
        })),
        totals: [text(words.totals), ...figures(report.totals)],
      };
    }
    case 'project_cycle':
      return {
        columns: columns(['step', 'done', 'skipped', 'open', 'medianDays'], 1),
        rows: report.rows.map((r) => ({
          key: r.key,
          cells: [
            text(words.step({ key: r.key, title: r.title })),
            count(r.done),
            count(r.skipped),
            count(r.open),
            decimal(r.medianDays),
          ],
        })),
        totals: null,
        ...(report.gates.length === 0
          ? {}
          : {
              second: {
                columns: columns(
                  ['gate', 'approved', 'returned', 'waiting', 'notSent', 'answerDays'],
                  1,
                ),
                rows: report.gates.map((g) => ({
                  key: g.gate,
                  cells: [
                    text(words.gate(g.gate)),
                    count(g.approved),
                    count(g.returned),
                    count(g.waiting),
                    count(g.notSent),
                    decimal(g.medianDays),
                  ],
                })),
                totals: null,
              },
            }),
      };
    case 'loan_status':
      return {
        columns: columns(['state', 'loans', 'oldestDays'], 1),
        rows: report.rows.map((r) => ({
          key: r.state,
          cells: [text(words.loanState(r.state)), count(r.loans), decimal(r.oldestDays)],
        })),
        totals: [text(words.totals), count(report.loans), decimal(oldestOf(report.rows))],
      };
    case 'subsidy_status':
      return {
        columns: columns(['stage', 'applications', 'oldestDays'], 1),
        rows: report.rows.map((r) => ({
          key: r.stage,
          cells: [text(words.stage(r.stage)), count(r.applications), decimal(r.oldestDays)],
        })),
        totals: [text(words.totals), count(report.applications), decimal(oldestOf(report.rows))],
      };
  }
}

/** The oldest wait of a report's rows, for its totals line; null when none has one. */
function oldestOf(rows: readonly { oldestDays: number | null }[]): number | null {
  return rows.reduce<number | null>(
    (oldest, r) =>
      r.oldestDays === null ? oldest : Math.max(oldest ?? r.oldestDays, r.oldestDays),
    null,
  );
}

/** A cell as the downloaded file writes it: plain numbers, an empty field for none. */
function fileValue(cell: ReportCell): string {
  switch (cell.kind) {
    case 'text':
    case 'money':
      return cell.value;
    case 'count':
      return String(cell.value);
    case 'decimal':
      return cell.value === null ? '' : String(cell.value);
  }
}

/** A table's lines in the file: the headings, a line per row, then the totals. */
function fileLines(table: ReportTable): string[][] {
  return [
    table.columns.map((c) => c.heading),
    ...table.rows.map((r) => r.cells.map(fileValue)),
    ...(table.totals === null ? [] : [table.totals.map(fileValue)]),
  ];
}

/**
 * The download: the headings, a line per row, then the totals; a second table follows after an
 * empty line, with its own headings.
 */
export function reportCsv(table: ReportTable): string {
  return csvText([
    ...fileLines(table),
    ...(table.second === undefined ? [] : [[], ...fileLines(table.second)]),
  ]);
}

export interface ValuationCsvLabels {
  hub: string;
  category: string;
  qty: string;
  avgCost: string;
  value: string;
  categoryName: (category: string) => string;
  totals: string;
}

/** The stock valuation's download, in its screen's order: a line per hub and category, then the total. */
export function valuationCsv(valuation: StockValuationDto, label: ValuationCsvLabels): string {
  return csvText([
    [label.hub, label.category, label.qty, label.avgCost, label.value],
    ...valuation.rows.map((r) => [
      r.hubName,
      label.categoryName(r.category),
      r.qty,
      r.avgCost,
      r.value,
    ]),
    [label.totals, '', '', '', valuation.total],
  ]);
}
