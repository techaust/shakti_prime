// HR2 attendance review (docs/03-roadmap-appendix/phase5.md §7.4): the pages' addresses, the
// statuses' tones, the months offered and the times of a day, in India. Pure, so the pages, the
// screens and their tests share them. A day's status is never worked out here: every day comes
// decided from the server (`classifyAttendanceDay()`).

import type {
  AttendanceDayDto,
  AttendanceDayStatus,
  AttendanceDecisionKind,
  RegularisationState,
} from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';
import { withQuery } from './grown-list';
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

/**
 * How a day stands: its status, or before it is over, today and to come, the leave, the holiday or
 * the day off already known of it.
 */
export const standsAs = (day: Pick<AttendanceDayDto, 'status' | 'dayOff'>): AttendanceDayStatus =>
  day.status === 'not_due' ? (day.dayOff ?? 'not_due') : day.status;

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
  day: Pick<AttendanceDayDto, 'date' | 'status' | 'dayOff' | 'waitingRegularisationId'>,
  today: string,
): boolean {
  return (
    day.date <= today &&
    day.waitingRegularisationId === null &&
    (CORRECTABLE.has(day.status) || (standsAs(day) === 'not_due' && day.date === today))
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
 * A time of the day as it is typed, in 24 hours, with the colon put in on the way: "0930", "930"
 * and "9:30" all become "09:30".
 */
export function typedTime(text: string): string {
  const [hours = '', rest] = text.replaceAll('.', ':').split(':');
  const digits = `${hours}${rest ?? ''}`.replaceAll(/\D/g, '');
  const oneDigitHour = digits > '3' || (rest !== undefined && hours.length === 1);
  const four = `${oneDigitHour ? '0' : ''}${digits}`.slice(0, 4);
  return four.length > 2 ? `${four.slice(0, 2)}:${four.slice(2)}` : four;
}

/** The three views of Attendance for whoever leads or runs HR. */
export const TEAM_VIEWS = ['decide', 'day', 'month'] as const;
export type TeamView = (typeof TEAM_VIEWS)[number];

/**
 * The view an address names. One from before the views, with a day or a month alone, still opens
 * on that day or month.
 */
export function teamViewOf(query: {
  view?: string | string[] | undefined;
  date?: string | string[] | undefined;
  month?: string | string[] | undefined;
}): TeamView | undefined {
  const named = TEAM_VIEWS.find((view) => view === query.view);
  if (named !== undefined) return named;
  if (query.date !== undefined) return 'day';
  return query.month === undefined ? undefined : 'month';
}

/** Attendance of the people a person leads, or of the company: a view, with its day or month. */
export const teamAttendanceHref = (place: {
  view?: TeamView | undefined;
  company?: string | undefined;
  date?: string | undefined;
  month?: string | undefined;
  show?: string | undefined;
}): Route => withQuery('/hr/attendance/team', { ...place });

/** The words of the address for what a decision is about. */
const DECISION_WORD = {
  check_in: 'check-in',
  correction: 'correction',
} as const satisfies Record<AttendanceDecisionKind, string>;

/** The page one check-in or correction is decided on. */
export const decisionHref = (
  row: { kind: AttendanceDecisionKind; id: string },
  company?: string,
): Route =>
  withQuery(`/hr/attendance/team/${DECISION_WORD[row.kind]}/${row.id}` as Route, { company });

/** What an address names a decision about, if it names one. */
export const decisionKind = (word: string): AttendanceDecisionKind | undefined =>
  word === DECISION_WORD.check_in
    ? 'check_in'
    : word === DECISION_WORD.correction
      ? 'correction'
      : undefined;

/** HR › Offices for a company. */
export function officesHref(company: number): Route {
  return `/hr/offices?company=${String(company)}` as Route;
}
