// FN6 job costing (docs/03-roadmap-appendix/phase5.md §8.2): the page's address and what it reads
// from it, a margin's share in the screen's form, and the words that name an entry's source. Pure,
// so the pages, the screens and their tests share them; every amount is the server's.

import type { JobCostEntryDto, SalesOrderState, Segment } from '@shakti/contracts';
import type { Route } from 'next';
import { JOB_COST_PERIOD_MAX_DAYS, SALES_ORDER_STATES, SEGMENTS } from './contract-values';
import { isOneOf } from './customers';

/** What `/finance/job-costs` shows: the jobs, or their totals by one grouping. */
export const JOB_COST_VIEWS = ['jobs', 'segment', 'company', 'engineer'] as const;
export type JobCostView = (typeof JOB_COST_VIEWS)[number];

export interface JobCostParams {
  view: JobCostView;
  /** The period's first and last IST days; none for this month. */
  from?: string | undefined;
  to?: string | undefined;
  segment?: Segment | 'none' | undefined;
  /** An engineer's id, or `none` for the jobs no engineer visited. */
  engineerId?: string | undefined;
  state?: SalesOrderState | undefined;
  cursor?: string | undefined;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const one = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** The days of a period, both included; NaN when either is not a date. */
export function periodDays(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
}

/**
 * What the address asks for. A period must name both days, the first not after the last, at most
 * a year apart, else this month is shown; the totals by company are for a reader of every company.
 */
export function jobCostParams(
  query: Record<string, string | string[] | undefined>,
  readsEveryCompany: boolean,
): JobCostParams {
  const rawView = one(query.view) ?? 'jobs';
  const view =
    isOneOf(JOB_COST_VIEWS, rawView) && (rawView !== 'company' || readsEveryCompany)
      ? rawView
      : 'jobs';
  const from = one(query.from);
  const to = one(query.to);
  const days = from !== undefined && to !== undefined ? periodDays(from, to) : Number.NaN;
  const period =
    from !== undefined &&
    to !== undefined &&
    DAY.test(from) &&
    DAY.test(to) &&
    days >= 1 &&
    days <= JOB_COST_PERIOD_MAX_DAYS
      ? { from, to }
      : {};
  const segment = one(query.segment);
  const engineer = one(query.engineer);
  const state = one(query.state);
  const cursor = one(query.cursor);
  return {
    view,
    ...period,
    segment:
      segment !== undefined && (segment === 'none' || isOneOf(SEGMENTS, segment))
        ? segment
        : undefined,
    engineerId:
      engineer !== undefined && (engineer === 'none' || UUID.test(engineer)) ? engineer : undefined,
    state: state !== undefined && isOneOf(SALES_ORDER_STATES, state) ? state : undefined,
    cursor: cursor !== undefined && cursor.length <= 200 ? cursor : undefined,
  };
}

/** `/finance/job-costs` for a company and what to show, leaving out what is not set. */
export function jobCostsHref(entityId: number, params: Partial<JobCostParams>): Route {
  const search = new URLSearchParams({ company: String(entityId) });
  for (const [key, value] of [
    ['view', params.view === 'jobs' ? undefined : params.view],
    ['from', params.from],
    ['to', params.to],
    ['segment', params.segment],
    ['engineer', params.engineerId],
    ['state', params.state],
    ['cursor', params.cursor],
  ] as const) {
    if (value !== undefined) search.set(key, value);
  }
  return `/finance/job-costs?${search.toString()}` as Route;
}

/** One job's sheet. */
export function jobCostHref(entityId: number, orderId: string): Route {
  return `/finance/job-costs/${orderId}?company=${String(entityId)}` as Route;
}

/**
 * A margin's share of revenue as the screens write it, from basis points: `4028` → `40.28%`,
 * `-1250` → `-12.50%`; none while there is no revenue.
 */
export function marginShareText(bp: number | null): string | null {
  if (bp === null) return null;
  const abs = Math.abs(bp);
  const whole = Math.trunc(abs / 100);
  const part = String(abs % 100).padStart(2, '0');
  return `${bp < 0 ? '-' : ''}${new Intl.NumberFormat('en-IN').format(whole)}.${part}%`;
}

/** The message key under `finance.jobCosts.sources` that names an entry's source. */
export function entrySourceKey(
  entry: Pick<JobCostEntryDto, 'source' | 'chargeKind' | 'reversal'>,
):
  | 'dispatch'
  | 'labour'
  | 'contractor'
  | 'otherDirect'
  | 'reversal'
  | 'expense'
  | 'warrantyReplacement'
  | 'warrantyCredit' {
  switch (entry.source) {
    case 'stock_movement':
      return 'dispatch';
    case 'project_cost_line':
      if (entry.reversal) return 'reversal';
      return entry.chargeKind === 'contractor'
        ? 'contractor'
        : entry.chargeKind === 'other_direct'
          ? 'otherDirect'
          : 'labour';
    case 'expense_line':
      return 'expense';
    case 'warranty_replacement':
      return 'warrantyReplacement';
    case 'warranty_credit':
      return 'warrantyCredit';
  }
}
