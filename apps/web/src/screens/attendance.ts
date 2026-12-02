// HR2 attendance review (docs/03-roadmap-appendix/phase5.md §7.4): the pages' addresses, the
// statuses' tones, the months offered and the times of a day, in India. Pure, so the pages, the
// screens and their tests share them. A day's status is never worked out here: every day comes
// decided from the server (`classifyAttendanceDay()`).

import type { AttendanceDayStatus, RegularisationState } from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';
import { IST_OFFSET_MS, istDay } from './ist';
import { previousMonth } from './stock-valuation';

/** How many months back My attendance and Team attendance offer, the current one included. */
export const ATTENDANCE_MONTHS = 12;

/** A day's status as a badge's tone. */
export const DAY_STATUS_TONE: Readonly<Record<AttendanceDayStatus, StatusTone>> = {
  not_due: 'neutral',
  on_leave: 'info',
  holiday: 'info',
  weekly_off: 'neutral',
  waiting_review: 'warning',
  absent: 'danger',
  half_day: 'warning',
  late: 'warning',
  present: 'success',
};

/** A request's state as a badge's tone. */
export const REGULARISATION_STATE_TONE: Readonly<Record<RegularisationState, StatusTone>> = {
  requested: 'warning',
  approved: 'success',
  rejected: 'danger',
  cancelled: 'neutral',
};

/** The statuses of a day there is something to correct on. */
const CORRECTABLE: ReadonlySet<AttendanceDayStatus> = new Set([
  'absent',
  'half_day',
  'late',
  'present',
  'waiting_review',
]);

/** Whether a day may be asked to be corrected: a working day up to today, none waiting. */
export function canAskToCorrect(
  day: { date: string; status: AttendanceDayStatus; waitingRegularisationId: string | null },
  today: string,
): boolean {
  return (
    day.date <= today &&
    day.waitingRegularisationId === null &&
    (CORRECTABLE.has(day.status) || (day.status === 'not_due' && day.date === today))
  );
}

/** The months offered, this one first. */
export function offeredMonths(current: string): string[] {
  const months = [current];
  while (months.length < ATTENDANCE_MONTHS) months.push(previousMonth(months.at(-1) ?? current));
  return months;
}

/** The `?date=` of the address when it names a day, else undefined. */
export function dateParam(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value)
    ? value
    : undefined;
}

/** A list's `?…cursor=` of the address, or null. */
export function attendanceCursor(value: string | string[] | undefined): string | null {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,400}$/.test(value) ? value : null;
}

/** `HH:MM` in India of an instant, or empty. */
export function istTime(value: string | null): string {
  if (value === null) return '';
  return new Date(new Date(value).getTime() + IST_OFFSET_MS).toISOString().slice(11, 16);
}

/** The day in India of an instant. */
export function istDate(value: string): string {
  return istDay(new Date(value));
}

/**
 * The instant of `HH:MM` in India on `date`, or on the day after when `nextDay` (a check-out
 * after midnight); undefined when the time is not `HH:MM`.
 */
export function instantOf(date: string, time: string, nextDay = false): string | undefined {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return undefined;
  const at = new Date(`${date}T${time}:00+05:30`);
  if (nextDay) at.setUTCDate(at.getUTCDate() + 1);
  return at.toISOString();
}

/** Hours and minutes of a number of minutes. */
export function hoursAndMinutes(minutes: number): { hours: number; minutes: number } {
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 };
}

/**
 * My attendance for a month, one of the caller's records in another company, and the page of
 * the caller's corrections after `requestCursor`.
 */
export function myAttendanceHref(
  month: string,
  record?: string,
  requestCursor?: string | null,
): Route {
  const params = new URLSearchParams({ month });
  if (record !== undefined) params.set('record', record);
  if (requestCursor !== undefined && requestCursor !== null) {
    params.set('requestCursor', requestCursor);
  }
  return `/hr/attendance?${params.toString()}` as Route;
}

export interface TeamAttendanceView {
  company: number;
  date: string;
  month: string;
  dayCursor?: string | null;
  monthCursor?: string | null;
  reviewCursor?: string | null;
  requestCursor?: string | null;
}

/** Team attendance for a company, a day and a month, each list at its own page. */
export function teamAttendanceHref(view: TeamAttendanceView): Route {
  const params = new URLSearchParams({
    company: String(view.company),
    date: view.date,
    month: view.month,
  });
  for (const key of ['dayCursor', 'monthCursor', 'reviewCursor', 'requestCursor'] as const) {
    const value = view[key];
    if (value !== undefined && value !== null) params.set(key, value);
  }
  return `/hr/attendance/team?${params.toString()}` as Route;
}

/** HR › Offices for a company. */
export function officesHref(company: number): Route {
  return `/hr/offices?company=${String(company)}` as Route;
}
