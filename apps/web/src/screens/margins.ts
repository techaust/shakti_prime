// RP1b margins, job-cost variance and incentive statements (docs/03-roadmap-appendix/phase6.md §5,
// docs/runs/phase6/rp1b-margins.md): the variance's address and what it reads from it, and the
// variance and the statements as RP1a's one table of headings and cells, so a page and its file
// read the same. Pure, so the pages, the screens and their tests share it. Every figure is FN6's
// or HR3's as the server answered it: a margin's share is only written in the screen's form.

import type {
  IncentiveStatementsDto,
  JobCostGroupDto,
  JobCostRowDto,
  JobCostVarianceDto,
  JobCostVarianceView,
  Segment,
} from '@shakti/contracts';
import type { Route } from 'next';
import { JOB_COST_VARIANCE_VIEWS, SEGMENTS } from './contract-values';
import { isOneOf } from './customers';
import { marginShareText } from './job-costs';
import type { ReportCell, ReportColumn, ReportTable } from './reports';

/** The variance's address and the report key it answers to. */
export const JOB_COST_VARIANCE_PATH = '/reports/job-cost-variance';

/** The filters the variance's address carries, as its query takes them. */
export interface VarianceFilters {
  from?: string;
  to?: string;
  view?: JobCostVarianceView;
  segment?: Segment | 'none';
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value : '');

/**
 * What `?from=&to=&view=&segment=` asks for: dates in `YYYY-MM-DD` form, a view the report has,
 * and with the `job` view a business line (or `none`). Anything else is left out, so the query's
 * defaults apply (this month so far, each job).
 */
export function varianceFilters(
  query: Record<string, string | string[] | undefined>,
): VarianceFilters {
  const filters: VarianceFilters = {};
  const from = one(query.from);
  const to = one(query.to);
  if (DATE.test(from)) filters.from = from;
  if (DATE.test(to)) filters.to = to;
  const view = one(query.view);
  if (isOneOf(JOB_COST_VARIANCE_VIEWS, view)) filters.view = view;
  const segment = one(query.segment);
  if ((filters.view ?? 'job') === 'job' && (segment === 'none' || isOneOf(SEGMENTS, segment))) {
    filters.segment = segment;
  }
  return filters;
}

/** The variance of one company with the filters given, leaving out what is not set. */
export function varianceHref(entityId: number, filters: VarianceFilters): Route {
  const search = new URLSearchParams({ company: String(entityId) });
  for (const key of ['from', 'to', 'view', 'segment'] as const) {
    const value = filters[key];
    if (value !== undefined && !(key === 'view' && value === 'job')) search.set(key, value);
  }
  return `${JOB_COST_VARIANCE_PATH}?${search.toString()}` as Route;
}

/** The words the variance's table and file use, from the page's catalogue. */
export interface VarianceWords {
  /** A column's heading, by its id. */
  heading: (column: string) => string;
  /** A business line's name; `none` for the jobs with none. */
  segment: (segment: string) => string;
  noEngineer: string;
  /** In place of a customer the viewer does not read. */
  hidden: string;
  /** FN6's flags on a job, and that its order was cancelled. */
  flag: (flag: 'noRevenue' | 'credited' | 'cancelled' | 'budgetIncomplete') => string;
  /** The totals line's name. */
  totals: string;
}

const text = (value: string): ReportCell => ({ kind: 'text', value });
const count = (value: number): ReportCell => ({ kind: 'count', value });
const money = (value: string | null): ReportCell =>
  value === null ? text('') : { kind: 'money', value };
const share = (bp: number | null): ReportCell => text(marginShareText(bp) ?? '');

const JOB_COLUMNS = [
  'order',
  'project',
  'customer',
  'segment',
  'budget',
  'material',
  'variance',
  'labour',
  'expense',
  'warranty',
  'other',
  'cost',
  'revenue',
  'margin',
  'share',
  'notes',
] as const;

const GROUP_FIGURES = [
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
] as const;

/** Columns from their ids, those from `numericFrom` on right-aligned. */
function columns(
  ids: readonly string[],
  words: VarianceWords,
  numericFrom: number,
): ReportColumn[] {
  return ids.map((id, i) => ({
    id,
    heading: words.heading(id),
    numeric: i >= numericFrom && id !== 'notes',
  }));
}

function jobCells(row: JobCostRowDto, words: VarianceWords): ReportCell[] {
  const r = row.rollup;
  const flags = [
    ...(row.state === 'cancelled' ? [words.flag('cancelled')] : []),
    // No revenue is still to come for an order that was cancelled.
    ...(r.credited
      ? [words.flag('credited')]
      : r.noRevenue && row.state !== 'cancelled'
        ? [words.flag('noRevenue')]
        : []),
    ...(r.budgetIncomplete ? [words.flag('budgetIncomplete')] : []),
  ];
  return [
    text(row.soNo),
    text(row.projectNo ?? ''),
    text(row.customerName ?? words.hidden),
    text(words.segment(row.segment ?? 'none')),
    money(r.budget),
    money(r.costs.material),
    money(r.variance),
    money(r.costs.labour),
    money(r.costs.expense),
    money(r.costs.warranty),
    money(r.costs.other),
    money(r.totalCost),
    money(r.revenue),
    money(r.margin),
    share(r.marginShareBp),
    text(flags.join('; ')),
  ];
}

/** A group's figures, in `GROUP_FIGURES`' order. */
function groupFigures(g: JobCostGroupDto): ReportCell[] {
  return [
    count(g.jobs),
    money(g.budget),
    money(g.budgetedMaterial),
    money(g.variance),
    money(g.totalCost),
    money(g.revenue),
    money(g.margin),
    share(g.marginShareBp),
    count(g.noRevenueJobs),
    count(g.budgetIncompleteJobs),
  ];
}

/**
 * The variance as one table: with the `job` view a row per job and a totals line under the job's
 * own columns (the costs by kind and the totals of every job of the period); with a grouping a
 * row per business line or engineer and the totals line. The totals are FN6's, never the rows'.
 */
export function varianceTable(report: JobCostVarianceDto, words: VarianceWords): ReportTable {
  const t = report.totals;
  if (report.view === 'job') {
    return {
      columns: columns(JOB_COLUMNS, words, 4),
      rows: report.rows.map((row) => ({ key: row.orderId, cells: jobCells(row, words) })),
      totals: [
        text(words.totals),
        text(''),
        text(''),
        text(''),
        money(t.budget),
        money(t.costs.material),
        money(t.variance),
        money(t.costs.labour),
        money(t.costs.expense),
        money(t.costs.warranty),
        money(t.costs.other),
        money(t.totalCost),
        money(t.revenue),
        money(t.margin),
        share(t.marginShareBp),
        text(''),
      ],
    };
  }
  const name = (g: JobCostGroupDto) =>
    report.view === 'segment'
      ? words.segment(g.key)
      : g.key === 'none'
        ? words.noEngineer
        : (g.name ?? words.hidden);
  return {
    columns: columns([report.view, ...GROUP_FIGURES], words, 1),
    rows: report.groups.map((g) => ({ key: g.key, cells: [text(name(g)), ...groupFigures(g)] })),
    totals: [text(words.totals), ...groupFigures(t)],
  };
}

/** The incentive statements' columns, in the file's order. */
export const STATEMENT_COLUMNS = [
  'payee',
  'kind',
  'leftOn',
  'earned',
  'released',
  'waiting',
  'withdrawn',
] as const;

/** The words the incentive statements' file uses. */
export interface StatementWords {
  heading: (column: string) => string;
  kind: (kind: 'person' | 'partner') => string;
  /** In place of a name the reader may not see. */
  unnamed: string;
  /** A calendar date as the screens write it. */
  date: (iso: string) => string;
}

/**
 * The incentive statements as one table: a row per payee, as HR3 lists them, with no totals line
 * (HR3 answers none for a month, and none is added up here).
 */
export function statementsTable(
  report: IncentiveStatementsDto,
  words: StatementWords,
): ReportTable {
  return {
    columns: STATEMENT_COLUMNS.map((id, i) => ({
      id,
      heading: words.heading(id),
      numeric: i >= 3,
    })),
    rows: report.rows.map((r) => ({
      key: `${r.kind}:${r.id}`,
      cells: [
        text(r.name ?? words.unnamed),
        text(words.kind(r.kind)),
        text(r.leftOn === null ? '' : words.date(r.leftOn)),
        money(r.totals.earned),
        money(r.totals.released),
        money(r.totals.waiting),
        money(r.totals.withdrawn),
      ],
    })),
    totals: null,
  };
}

/** The totals of every job of the period, figure by figure, for the page's tiles (FN6's own). */
export function varianceTotals(
  report: JobCostVarianceDto,
  words: VarianceWords,
): { id: string; heading: string; cell: ReportCell }[] {
  const cells = groupFigures(report.totals);
  return GROUP_FIGURES.map((id, i) => ({
    id,
    heading: words.heading(id),
    cell: cells[i] ?? text(''),
  }));
}
