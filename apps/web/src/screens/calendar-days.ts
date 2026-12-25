// A month as weeks and the names of its days and months, for the calendars of My work and for the
// sentences that name a day. Pure, in calendar days (`2026-12-23`) and months (`2026-12`): no clock
// and no time zone.

import { formatDate } from './format';

const WEEKDAY = {
  short: new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }),
  long: new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }),
};
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

const at = (day: string) => new Date(`${day}T00:00:00Z`);

/** "Wed 23-12-2026", for a table; "Wednesday 23-12-2026" for a sentence. */
export function dayWithName(day: string, name: 'short' | 'long' = 'short'): string {
  return `${WEEKDAY[name].format(at(day))} ${formatDate(day)}`;
}

/** "December 2026". */
export function monthName(month: string): string {
  return MONTH.format(at(`${month}-01`));
}

/** The names over the columns, Monday first: "Mon" to see and "Monday" to hear. */
export const WEEKDAYS: readonly { short: string; long: string }[] = Array.from(
  { length: 7 },
  // Monday 05-01-1970 and the six days after it.
  (_, i) => {
    const day = new Date(Date.UTC(1970, 0, 5 + i));
    return { short: WEEKDAY.short.format(day), long: WEEKDAY.long.format(day) };
  },
);

/** The day a number of days later, or earlier. */
export function daysLater(day: string, days: number): string {
  return new Date(at(day).getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

/** The month a number of months later, or earlier. */
export function monthsLater(month: string, months: number): string {
  const [year = 0, number = 1] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + months, 1)).toISOString().slice(0, 7);
}

export const monthOfDay = (day: string): string => day.slice(0, 7);

/** The last day of a month. */
export const lastDayOf = (month: string): string => daysLater(`${monthsLater(month, 1)}-01`, -1);

/** A month's days in weeks from Monday to Sunday; null where another month's days would stand. */
export function weeksOf(month: string): (string | null)[][] {
  const days = Number(lastDayOf(month).slice(8));
  const before = (at(`${month}-01`).getUTCDay() + 6) % 7;
  const cells = [
    ...Array.from({ length: before }, () => null),
    ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}

/** The Monday of a day's week. */
export function mondayOf(day: string): string {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return daysLater(day, -((weekday + 6) % 7));
}
