// What a report's address chooses (docs/runs/phase7/vs-insight.md point 2): the company, the
// period, the tab and the other choices, as its page reads them, and the addresses its row of
// choices and its tabs lead to. Pure, so the pages, the row in the browser and the tests share it.

import type { ReportPeriodChoice } from '@shakti/contracts';
import type { Route } from 'next';
import { REPORT_PERIODS } from './contract-values';

/** A page's address as Next hands it over. */
export type Query = Readonly<Record<string, string | string[] | undefined>>;
/** What is chosen, by its name in the address; an empty value is not chosen. */
export type Chosen = Readonly<Record<string, string>>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

/** One value of an address; none for a name given twice. */
export const one = (value: string | string[] | undefined): string =>
  typeof value === 'string' ? value : '';

/** `value` when it is one of `list`, or else the first of the list. */
export function oneOf<T extends string>(list: readonly [T, ...T[]], value: string): T {
  return list.find((v) => v === value) ?? list[0];
}

/** A date an address may hold: written `YYYY-MM-DD`, and a day that exists. */
export function dateParam(value: string | string[] | undefined): string {
  const date = one(value);
  if (!DATE.test(date)) return '';
  const at = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().startsWith(date) ? date : '';
}

export interface PeriodAsked {
  period: ReportPeriodChoice;
  /** The dates of the address, for chosen dates alone; empty where it has none that can be read. */
  from: string;
  to: string;
}

/**
 * The period an address asks for. One with dates and no choice (a link kept from before, or one of
 * another page) asks for those dates; one with neither asks for this month.
 */
export function periodAsked(query: Query): PeriodAsked {
  const from = dateParam(query.from);
  const to = dateParam(query.to);
  const named = REPORT_PERIODS.find((p) => p === one(query.period));
  const period = named ?? (from !== '' || to !== '' ? 'dates' : 'this_month');
  return period === 'dates' ? { period, from, to } : { period, from: '', to: '' };
}

/** What is wrong with chosen dates, and which of the two boxes is to be changed. */
export type PeriodProblem =
  | { at: 'from' | 'to'; what: 'missing' }
  | { at: 'to'; what: 'backwards' }
  /** `earliest` is the first day the report can start on and still reach its last. */
  | { at: 'from'; what: 'tooLong'; earliest: string };

/**
 * What the server would refuse in chosen dates, so the page can say it beside the date: a date that
 * is not there, an end before the start, or more than `daysMax` days, both ends counted.
 */
export function periodProblem(
  { period, from, to }: PeriodAsked,
  daysMax: number,
): PeriodProblem | undefined {
  if (period !== 'dates') return undefined;
  if (from === '') return { at: 'from', what: 'missing' };
  if (to === '') return { at: 'to', what: 'missing' };
  if (to < from) return { at: 'to', what: 'backwards' };
  const last = Date.parse(`${to}T00:00:00Z`);
  const earliest = new Date(last - (daysMax - 1) * DAY_MS).toISOString().slice(0, 10);
  return from < earliest ? { at: 'from', what: 'tooLong', earliest } : undefined;
}

/**
 * The address of a report with what is chosen, in one order, so two links to the same figures are
 * the same address. What a report opens with anyway (this month) is left out.
 */
export function reportAddress(path: string, chosen: Chosen): Route {
  const params = new URLSearchParams();
  // Dates belong to chosen dates alone; the other periods name their own.
  const named = chosen.period !== undefined && chosen.period !== 'dates';
  for (const [name, value] of Object.entries(chosen)) {
    if (value === '' || (name === 'period' && value === 'this_month')) continue;
    if (named && (name === 'from' || name === 'to')) continue;
    params.set(name, value);
  }
  const search = params.toString();
  return `${path}${search === '' ? '' : `?${search}`}` as Route;
}
