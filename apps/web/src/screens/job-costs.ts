// FN6 job costing (docs/03-roadmap-appendix/phase5.md §8.2): the page's address and what it reads
// from it, a margin's share in the screen's form, and the words that name an entry's source. Pure,
// so the pages, the screens and their tests share them; every amount is the server's.

import type { JobCostEntryDto, SalesOrderState, Segment } from '@shakti/contracts';
import type { Route } from 'next';
import {
  JOB_COST_PERIOD_MAX_DAYS,
  SALES_ORDER_STATES,
  SEARCH_MIN_CHARS,
  SEGMENTS,
} from './contract-values';
import { isOneOf } from './customers';
import { searchParam, withQuery } from './grown-list';
import { firstDayAfter, monthOf, monthParts, previousMonth } from './stock-valuation';

/** The tabs of `/finance/job-costs`: the jobs over their budget, every job, and the totals. */
export const JOB_COST_VIEWS = ['over', 'jobs', 'segment', 'engineer', 'company'] as const;
export type JobCostView = (typeof JOB_COST_VIEWS)[number];

/** A period as the address holds it, with its first and last IST days. */
export interface JobPeriod {
  key: string;
  from: string;
  to: string;
}

export interface JobCostPlace {
  view: JobCostView;
  /** The period chosen; none for this month. */
  period?: JobPeriod | undefined;
  segment?: Segment | 'none' | undefined;
  /** An engineer's id, or `none` for the jobs no engineer visited. */
  engineerId?: string | undefined;
  state?: SalesOrderState | undefined;
  /** Part of the order's number or of the customer's name. */
  q?: string | undefined;
  /** How many steps the list has grown by (`stepsParam`). */
  show?: string | undefined;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const one = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** The days of a period, both included; NaN when either is not a date. */
export function periodDays(from: string, to: string): number {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
}

/** The periods that end today, by how many months they hold, this one included. */
export const RUNNING_PERIODS = { last3: 3, last12: 12 } as const;

/** The month `count` months before `month`. */
function monthsBefore(month: string, count: number): string {
  let at = month;
  for (let i = 0; i < count; i += 1) at = previousMonth(at);
  return at;
}

/** The months offered by name, the newest first: those before this one, back to a year ago. */
export function periodMonths(today: string): string[] {
  const { year, month } = monthParts(today.slice(0, 7));
  return Array.from({ length: 11 }, (_, i) => monthsBefore(monthOf(year, month), i + 1));
}

/** Two days as a period's key, for an older link that names them (`?from=&to=`). */
const daysKey = (from: string, to: string) => `${from}_${to}`;

/** The period of a key: two days, the first not after the last and at most a year apart. */
function daysPeriod(key: string): JobPeriod | undefined {
  const [from = '', to = '', ...rest] = key.split('_');
  const days = periodDays(from, to);
  return rest.length === 0 &&
    DAY.test(from) &&
    DAY.test(to) &&
    days >= 1 &&
    days <= JOB_COST_PERIOD_MAX_DAYS
    ? { key, from, to }
    : undefined;
}

/** The period of a choice, or none for one there is not. */
export function jobPeriod(key: string, today: string): JobPeriod | undefined {
  const now = today.slice(0, 7);
  if (key === 'last3' || key === 'last12') {
    return { key, from: `${monthsBefore(now, RUNNING_PERIODS[key] - 1)}-01`, to: today };
  }
  if (!periodMonths(today).includes(key)) return daysPeriod(key);
  const next = new Date(`${firstDayAfter(key)}T00:00:00Z`);
  const last = new Date(next.getTime() - 86_400_000).toISOString().slice(0, 10);
  return { key, from: `${key}-01`, to: last };
}

/**
 * What the address asks for, `today` being the day it is in India. The period is one of those
 * offered, or the two days of an older link; else this month is shown. The totals by company are for a reader of every company.
 */
export function jobCostPlace(
  query: Record<string, string | string[] | undefined>,
  readsEveryCompany: boolean,
  today: string,
): JobCostPlace {
  const asked = one(query.view) ?? 'over';
  const view =
    isOneOf(JOB_COST_VIEWS, asked) && (asked !== 'company' || readsEveryCompany) ? asked : 'over';
  const from = one(query.from);
  const to = one(query.to);
  const key =
    one(query.period) ?? (from !== undefined && to !== undefined ? daysKey(from, to) : undefined);
  const segment = one(query.segment);
  const engineer = one(query.engineer);
  const state = one(query.state);
  return {
    view,
    period: key === undefined ? undefined : jobPeriod(key, today),
    segment:
      segment !== undefined && (segment === 'none' || isOneOf(SEGMENTS, segment))
        ? segment
        : undefined,
    engineerId:
      engineer !== undefined && (engineer === 'none' || UUID.test(engineer)) ? engineer : undefined,
    state: state !== undefined && isOneOf(SALES_ORDER_STATES, state) ? state : undefined,
    q: searchParam(query.q, SEARCH_MIN_CHARS),
  };
}

/** Whether the address is an older one, which names its two days apart from the choices. */
export const namesDays = (query: Record<string, string | string[] | undefined>) =>
  query.period === undefined && query.from !== undefined && query.to !== undefined;

/** `/finance/job-costs` at a place (`company` undefined for the usual one). */
export function jobCostsHref(company: string | undefined, place: Partial<JobCostPlace>): Route {
  return withQuery('/finance/job-costs', {
    company,
    view: place.view === 'over' ? undefined : place.view,
    period: place.period?.key,
    segment: place.segment,
    engineer: place.engineerId,
    state: place.state,
    q: place.q,
    show: place.show,
  });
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

/** The message key under `jobCosts.sources` that names an entry's source. */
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
