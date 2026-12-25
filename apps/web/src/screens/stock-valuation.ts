// The month-end stock check's months (FN4, docs/03-roadmap-appendix/phase5.md §7.3). Pure
// functions, so the screen and its tests share them; a month is `YYYY-MM`, as the contract takes it.

import { istDay } from './ist';

/** How many years back the record form offers, the current year included. */
export const STOCK_CHECK_YEARS = 5;

/** The month a moment falls in, in India. */
export function istMonth(now: Date): string {
  return istDay(now).slice(0, 7);
}

/** The month before `month`. */
export function previousMonth(month: string): string {
  const [year = 0, mon = 1] = month.split('-').map(Number);
  return mon === 1
    ? `${String(year - 1)}-12`
    : `${String(year)}-${String(mon - 1).padStart(2, '0')}`;
}

/** `2026` and `10` as `2026-10`. */
export function monthOf(year: number, month: number): string {
  return `${String(year)}-${String(month).padStart(2, '0')}`;
}

/** The year and month number of `2026-10`. */
export function monthParts(month: string): { year: number; month: number } {
  const [year = 0, mon = 1] = month.split('-').map(Number);
  return { year, month: mon };
}

/** The day a month can be closed from: the first of the next, `2027-01-01` for `2026-12`. */
export function firstDayAfter(month: string): string {
  const { year, month: mon } = monthParts(month);
  return mon === 12 ? `${String(year + 1)}-01-01` : `${monthOf(year, mon + 1)}-01`;
}

/** The last day of a month: `2026-02-28` for `2026-02`. */
export function lastDayOf(month: string): string {
  const { year, month: mon } = monthParts(month);
  return new Date(Date.UTC(year, mon, 0)).toISOString().slice(0, 10);
}

/** Whether `month` has ended by `current` (the month it is now in India). */
export function monthIsOver(month: string, current: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month < current;
}

/** The years the record form offers, newest first. */
export function offeredYears(current: string): number[] {
  const { year } = monthParts(current);
  return Array.from({ length: STOCK_CHECK_YEARS }, (_, i) => year - i);
}

/** The catalogue key of a month's name, `stockValuation.months.<key>`. */
export const MONTH_KEYS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
] as const;
export type MonthKey = (typeof MONTH_KEYS)[number];

/** The catalogue key of `2026-10`'s month name: `october`. */
export function monthKey(month: string): MonthKey {
  return MONTH_KEYS[monthParts(month).month - 1] ?? 'january';
}

/** The `?month=` of the address when it names a month, else undefined. */
export function monthParam(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : undefined;
}

/** A money string (`1234.50`) in paise, for a difference shown while a person types. */
const paiseOf = (money: string) => BigInt(money.replace('.', ''));

/**
 * How the stock's value here stands to Tally's, both as money strings: more, less or the same, and
 * by how much. The record keeps the server's own figure; this one is said beside the box.
 */
export function stockDifference(
  here: string,
  tally: string,
): { stands: 'more' | 'less' | 'same'; by: string } {
  const paise = paiseOf(here) - paiseOf(tally);
  const digits = String(paise < 0n ? -paise : paise).padStart(3, '0');
  return {
    stands: paise === 0n ? 'same' : paise > 0n ? 'more' : 'less',
    by: `${digits.slice(0, -2)}.${digits.slice(-2)}`,
  };
}

/** The months the form offers, the newest first: those over, of the years it goes back. */
export function offeredMonths(current: string): string[] {
  const oldest = `${String(offeredYears(current).at(-1) ?? 0)}-01`;
  const months: string[] = [];
  for (let month = previousMonth(current); month >= oldest; month = previousMonth(month)) {
    months.push(month);
  }
  return months;
}
