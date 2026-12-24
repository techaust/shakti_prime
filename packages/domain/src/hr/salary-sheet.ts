import type { SalarySheetLineDto } from '@shakti/contracts';
import { fromPaise, moneyFromPaise, toPaise } from '../money/paise';
import {
  attendanceTotals,
  defaultShift,
  type AttendanceDay,
  type AttendanceShift,
} from './attendance-day';
import { isoWeekday } from './leave-days';
import { istCalendarDate } from '../numbering/financial-year';

// HR4 the monthly sheet for the CA (docs/03-roadmap-appendix/phase5.md §9.1, question 9 (a)): the
// pure arithmetic of a person's line. Every day is decided by HR2's `classifyAttendanceDay()`, and
// the counts it gives come from HR2's `attendanceTotals()`; nothing here decides a day again. What
// HR4 adds is only what HR2 does not count: the leave split by the request's type, the working
// days scheduled, the days off worked and the time beyond the shift. No overtime rule, loss-of-pay
// rule or pay figure is worked out: those are HR-1's and the CA's.

const DAY_MINUTES = 1440;

/** Minutes after midnight of `HH:MM` (or `HH:MM:SS`). */
function clockMinutes(value: string): number {
  const [h, m] = value.split(':');
  return Number(h) * 60 + Number(m);
}

/**
 * The length of a shift in minutes, its end less its start (a night shift's end is the next day),
 * as HR2 counts time worked: lunch is not taken off. HR1's working day stands in for no shift.
 */
export function shiftLengthMinutes(shift: AttendanceShift | null): number {
  const rules = shift ?? defaultShift();
  const start = clockMinutes(rules.startTime);
  let end = clockMinutes(rules.endTime);
  if (end <= start) end += DAY_MINUTES;
  return end - start;
}

/**
 * The working days scheduled: the dates within employment that are neither a weekly day off of the
 * person's shift nor a holiday. The days between leaving and being taken back are not within it. A
 * person with no shift has no weekly day off known (HR2).
 */
export function scheduledWorkingDays(
  dates: readonly string[],
  shift: AttendanceShift | null,
  holidays: ReadonlySet<string>,
  joinedOn: string,
  leftOn: string | null,
  away: ReadonlySet<string>,
): number {
  return dates.filter(
    (date) =>
      date >= joinedOn &&
      (leftOn === null || date <= leftOn) &&
      !away.has(date) &&
      !holidays.has(date) &&
      !(shift?.weeklyOffDays.includes(isoWeekday(date)) ?? false),
  ).length;
}

/** The first day of the month after the month ending on `monthEnd` (`YYYY-MM-DD`). */
function dayAfter(monthEnd: string): string {
  const day = new Date(`${monthEnd}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

/**
 * Whether the month ending on `monthEnd` is closed for its sheet at `now`: every one of HR2's day
 * windows of its last day has ended, so no day of it is still judged as running. A day's window
 * (`attendanceDayWindow()`) is 24 hours centred on the middle of the shift, and a shift's middle
 * falls before 36:00 of its day (it starts before midnight and lasts at most a day), so every
 * window of a day ends before 00:00 IST of the day after next. A month therefore closes as the 2nd
 * of the next month begins in India, whatever the shifts; the sheet, its check and the list of
 * months all take this one rule, and `app.salary_sheet_issue()` holds the same.
 */
export function salarySheetMonthClosed(monthEnd: string, now: Date): boolean {
  return dayAfter(monthEnd) < istCalendarDate(now);
}

/** The statuses of a working day with time recorded, whose minutes beyond the shift count. */
const WORKING = new Set<AttendanceDay['status']>(['present', 'late', 'half_day']);

/** The days off whose every minute worked is time beyond the shift (brief point 4). */
const EVERY_MINUTE = new Set<AttendanceDay['status']>(['weekly_off', 'holiday']);

/**
 * The time beyond the shift on one classified day (phase5 §9.1 point 4): on a working day, the
 * minutes worked beyond the shift's length; on a weekly day off or a holiday the person worked,
 * every minute worked; otherwise none. A day of approved leave counts none even when the person
 * checked in: point 4 names only the weekly day off and the holiday, and HR-1 gives no rule for
 * leave (the day still counts among the days worked on a day off, HR2's `worked_on_day_off`). A
 * day without both a check-in and a check-out has no minutes worked, so none beyond the shift.
 */
export function extraMinutesOfDay(
  day: Pick<AttendanceDay, 'status' | 'marks' | 'minutesWorked'>,
  shift: AttendanceShift | null,
): number {
  const worked = day.minutesWorked ?? 0;
  if (EVERY_MINUTE.has(day.status)) return day.marks.includes('worked_on_day_off') ? worked : 0;
  if (WORKING.has(day.status)) return Math.max(0, worked - shiftLengthMinutes(shift));
  return 0;
}

/** One person's month as HR2's classifier decided its days, with the facts HR4 adds. */
export interface SalarySheetDaysInput {
  /** Every date of the month, first to last. */
  dates: readonly string[];
  /** The same dates, each classified by `classifyAttendanceDay()`. */
  days: readonly Pick<AttendanceDay, 'date' | 'status' | 'marks' | 'minutesWorked'>[];
  shift: AttendanceShift | null;
  holidays: ReadonlySet<string>;
  joinedOn: string;
  leftOn: string | null;
  /** The dates between leaving and being taken back on the staff list. */
  away: ReadonlySet<string>;
  /** The dates of approved leave, each with whether its leave type is paid. */
  paidLeave: ReadonlyMap<string, boolean>;
}

/** The day figures of a line. */
export type SalarySheetDayFigures = Pick<
  SalarySheetLineDto,
  | 'scheduledDays'
  | 'daysPresent'
  | 'lateDays'
  | 'halfDays'
  | 'absentDays'
  | 'paidLeaveDays'
  | 'unpaidLeaveDays'
  | 'holidays'
  | 'weeklyOffDays'
  | 'undecidedDays'
  | 'dayOffWorkedDays'
  | 'extraMinutes'
>;

/** The figures of a person not employed in the month: every day figure empty. */
export const NOT_EMPLOYED_FIGURES: SalarySheetDayFigures = {
  scheduledDays: null,
  daysPresent: null,
  lateDays: null,
  halfDays: null,
  absentDays: null,
  paidLeaveDays: null,
  unpaidLeaveDays: null,
  holidays: null,
  weeklyOffDays: null,
  undecidedDays: null,
  dayOffWorkedDays: null,
  extraMinutes: null,
};

/**
 * A person's day figures for the month: HR2's totals of the classified days, the leave split by
 * the type of the approved request that covers each day on leave, the scheduled working days, the
 * days off worked and the time beyond the shift.
 */
export function salarySheetDayFigures(input: SalarySheetDaysInput): SalarySheetDayFigures {
  const totals = attendanceTotals(input.days);
  const onLeave = input.days.filter((d) => d.status === 'on_leave');
  const paidLeaveDays = onLeave.filter((d) => input.paidLeave.get(d.date) === true).length;
  return {
    scheduledDays: scheduledWorkingDays(
      input.dates,
      input.shift,
      input.holidays,
      input.joinedOn,
      input.leftOn,
      input.away,
    ),
    daysPresent: totals.daysPresent,
    lateDays: totals.late,
    halfDays: totals.halfDays,
    absentDays: totals.absent,
    paidLeaveDays,
    unpaidLeaveDays: totals.onLeave - paidLeaveDays,
    holidays: totals.holidays,
    weeklyOffDays: totals.weeklyOff,
    undecidedDays: totals.waitingReview,
    dayOffWorkedDays: input.days.filter((d) => d.marks.includes('worked_on_day_off')).length,
    extraMinutes: input.days.reduce((sum, d) => sum + extraMinutesOfDay(d, input.shift), 0),
  };
}

/** The figures compared between a check and a version: everything the CA reads of a person. */
const COMPARED = [
  'name',
  'office',
  'joinedOn',
  'leftOn',
  'hasShift',
  'employed',
  'scheduledDays',
  'daysPresent',
  'lateDays',
  'halfDays',
  'absentDays',
  'paidLeaveDays',
  'unpaidLeaveDays',
  'holidays',
  'weeklyOffDays',
  'undecidedDays',
  'dayOffWorkedDays',
  'extraMinutes',
  'claimCount',
] as const satisfies readonly (keyof SalarySheetLineDto)[];

/**
 * True when a person's line as the month stands now differs from the version's ("Changed since
 * version n"), or the person is on one of them alone. Money compares by its value in paise.
 */
export function salarySheetLineChanged(
  now: SalarySheetLineDto | undefined,
  version: SalarySheetLineDto | undefined,
): boolean {
  if (now === undefined || version === undefined) return now !== version;
  return (
    COMPARED.some((k) => now[k] !== version[k]) ||
    toPaise(now.incentiveAmount) !== toPaise(version.incentiveAmount) ||
    toPaise(now.reimbursedAmount) !== toPaise(version.reimbursedAmount)
  );
}

/** The ids of the people whose lines differ between the month now and a version. */
export function salarySheetChanges(
  now: readonly SalarySheetLineDto[],
  version: readonly SalarySheetLineDto[],
): Set<string> {
  const before = new Map(version.map((l) => [l.employeeId, l]));
  const after = new Map(now.map((l) => [l.employeeId, l]));
  const changed = new Set<string>();
  for (const id of new Set([...before.keys(), ...after.keys()])) {
    if (salarySheetLineChanged(after.get(id), before.get(id))) changed.add(id);
  }
  return changed;
}

/** The totals row that closes the sheet: each column's sum over every line. */
export type SalarySheetTotals = Omit<
  SalarySheetLineDto,
  'employeeId' | 'name' | 'office' | 'joinedOn' | 'leftOn' | 'hasShift' | 'employed'
>;

const DAY_KEYS = [
  'scheduledDays',
  'daysPresent',
  'lateDays',
  'halfDays',
  'absentDays',
  'paidLeaveDays',
  'unpaidLeaveDays',
  'holidays',
  'weeklyOffDays',
  'undecidedDays',
  'dayOffWorkedDays',
] as const;

/** The sheet's totals. Days are summed in halves, so a total of half days stays exact. */
export function salarySheetTotals(lines: readonly SalarySheetLineDto[]): SalarySheetTotals {
  const halves = (k: (typeof DAY_KEYS)[number]) =>
    lines.reduce((sum, l) => sum + Math.round((l[k] ?? 0) * 2), 0) / 2;
  const days = Object.fromEntries(DAY_KEYS.map((k) => [k, halves(k)])) as Record<
    (typeof DAY_KEYS)[number],
    number
  >;
  return {
    ...days,
    extraMinutes: lines.reduce((sum, l) => sum + (l.extraMinutes ?? 0), 0),
    incentiveAmount: fromPaise(lines.reduce((sum, l) => sum + toPaise(l.incentiveAmount), 0n)),
    claimCount: lines.reduce((sum, l) => sum + l.claimCount, 0),
    reimbursedAmount: moneyFromPaise(
      lines.reduce((sum, l) => sum + toPaise(l.reimbursedAmount), 0n),
    ),
  };
}
