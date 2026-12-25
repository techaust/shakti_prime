import {
  ATTENDANCE_DAY_MARKS,
  type AttendanceDayMark,
  type AttendanceDayOff,
  type AttendanceDayStatus,
  type AttendanceEventType,
  type AttendancePresence,
  type CheckInReviewDecision,
} from '@shakti/contracts';
import { IST_OFFSET_MS } from '../numbering/financial-year';
import { WORKSHOP_DEFAULTS } from '../workshop-defaults';
import { isCalendarDate, isoWeekday } from './leave-days';

// HR2 (docs/03-roadmap-appendix/phase5.md §7.4, PRD HR-01): the one place a day's attendance is
// decided. My attendance, Team attendance and HR4's monthly sheet for the CA all read a day
// through `classifyAttendanceDay()` and a month through `attendanceTotals()`, never a copy. A pure
// function: the same check-ins, decisions and calendar give the same day wherever it is asked.
//
// The person's current shift is used for every day: no history of shifts is kept (HR1).

const MINUTE_MS = 60_000;
const DAY_MINUTES = 1440;

/** The working pattern a day is judged against, as HR1 keeps it (`HH:MM` IST). */
export interface AttendanceShift {
  startTime: string;
  endTime: string;
  /** Kept for the record: lunch is not taken off the time worked (HR-1's "under 4 hours"). */
  lunchMinutes: number;
  graceMinutes: number;
  /** ISO days of the week off, 1 Monday to 7 Sunday. */
  weeklyOffDays: readonly number[];
}

/** A check-in or check-out of the person, with the decision on it when it was under review. */
export interface DayCheckIn {
  id: string;
  type: AttendanceEventType;
  occurredAt: Date;
  needsReview: boolean;
  withinGeofence: boolean;
  /** Sent with no place (the phone's location was off), so nobody knows where it was made. */
  noPlace: boolean;
  /** Made at a job whose site is not entered, so nobody knows how far from it. */
  noJobSite: boolean;
  review: CheckInReviewDecision | null;
}

/** An approved request to correct the day: its times replace the first check-in or last out. */
export interface DayRegularisation {
  id: string;
  checkInAt: Date | null;
  checkOutAt: Date | null;
  decidedAt: Date;
}

export interface AttendanceDayInput {
  /** The calendar day, `YYYY-MM-DD`. */
  date: string;
  /** The person's shift; null when they have none, when HR1's working day stands in. */
  shift: AttendanceShift | null;
  joinedOn: string;
  leftOn: string | null;
  /** A holiday of the person's company or of the group. */
  holiday: boolean;
  /** A day of approved leave. */
  onLeave: boolean;
  /** The person's check-ins; only those inside the day's window belong to it. */
  checkIns: readonly DayCheckIn[];
  /** The day's approved requests, which build on one another (`standingTimes()`). */
  regularisations: readonly DayRegularisation[];
  now: Date;
}

export interface AttendanceDay {
  date: string;
  status: AttendanceDayStatus;
  /**
   * What keeps the person from having to come: approved leave, a holiday or a weekly day off, on a
   * day of theirs on the staff. Known before the day is over, when its status is still `not_due`,
   * and of a day to come.
   */
  dayOff: AttendanceDayOff | null;
  /** The holiday or weekly day off alone, under leave too: a day of no work by the calendar. */
  restDay: Exclude<AttendanceDayOff, 'on_leave'> | null;
  /**
   * Whether the person should have come by now, had the day no reason not to. With no shift nobody
   * can say so until the day is over. Null before they joined and after they left.
   */
  expected: 'by_now' | 'later' | 'no_shift' | null;
  marks: AttendanceDayMark[];
  /**
   * A check-in of the day waits for a decision. On a day off its status is still the day off, as
   * the totals and the salary sheet count it.
   */
  waiting: boolean;
  /** The first check-in counted, or the approved request's. */
  firstInAt: Date | null;
  /** The last check-out counted after the first check-in, or the approved request's. */
  lastOutAt: Date | null;
  /** From the first check-in to the last check-out; null without both. */
  minutesWorked: number | null;
  /** The day's check-ins (every one inside its window), oldest first. */
  checkInIds: string[];
  /** The newest approved request, if any. */
  regularisationId: string | null;
  window: { start: Date; end: Date };
}

/** HR1's working day, for a person with no shift: no weekly day off is known. */
export function defaultShift(): AttendanceShift {
  const hr = WORKSHOP_DEFAULTS.hr;
  return {
    startTime: hr.workdayStart,
    endTime: hr.workdayEnd,
    lunchMinutes: hr.lunchMinutes,
    graceMinutes: hr.graceMinutes,
    weeklyOffDays: [],
  };
}

/** Minutes after midnight of `HH:MM` (or `HH:MM:SS`). */
function clockMinutes(value: string): number {
  const [h, m] = value.split(':');
  return Number(h) * 60 + Number(m);
}

/** 00:00 IST of a calendar date, in milliseconds. */
function istMidnight(date: string): number {
  if (!isCalendarDate(date)) throw new RangeError(`not a calendar date: ${date}`);
  return Date.parse(`${date}T00:00:00Z`) - IST_OFFSET_MS;
}

/**
 * The span of time whose check-ins belong to a day: the shift's hours with half its hours off on
 * each side, 24 hours in all. For 09:30 to 18:00 it runs from 01:45 IST to 01:45 the next day; a
 * night shift's day ends the next afternoon. The windows of consecutive days meet end to start.
 */
export function attendanceDayWindow(
  date: string,
  shift: AttendanceShift | null,
): { start: Date; end: Date } {
  const rules = shift ?? defaultShift();
  const start = clockMinutes(rules.startTime);
  let end = clockMinutes(rules.endTime);
  if (end <= start) end += DAY_MINUTES;
  const half = (DAY_MINUTES - (end - start)) / 2;
  const from = istMidnight(date) + (start - half) * MINUTE_MS;
  return { start: new Date(from), end: new Date(from + DAY_MINUTES * MINUTE_MS) };
}

/** The instant the shift starts on `date`. */
function shiftStart(date: string, shift: AttendanceShift): number {
  return istMidnight(date) + clockMinutes(shift.startTime) * MINUTE_MS;
}

const isIn = (c: DayCheckIn) => c.type === 'office_in' || c.type === 'site_in';
const isOut = (c: DayCheckIn) => c.type === 'office_out' || c.type === 'site_out';

/** A check-in counts once it needed no review, or once it was accepted; never while it waits. */
export function checkInCounts(c: Pick<DayCheckIn, 'needsReview' | 'review'>): boolean {
  return !c.needsReview || c.review === 'accepted';
}

/**
 * The times the day's approved requests leave standing. Each builds on the ones before it: a time
 * it gives takes the place of an earlier one, and a time it leaves out stays as accepted. The
 * newest decided is the latest, by its id when two tie.
 */
export function standingTimes(
  approved: readonly DayRegularisation[],
): Pick<DayRegularisation, 'id' | 'checkInAt' | 'checkOutAt'> | null {
  const newestFirst = [...approved].sort(
    (a, b) => b.decidedAt.getTime() - a.decidedAt.getTime() || (a.id < b.id ? 1 : -1),
  );
  const [newest] = newestFirst;
  if (newest === undefined) return null;
  return {
    id: newest.id,
    checkInAt: newestFirst.find((r) => r.checkInAt !== null)?.checkInAt ?? null,
    checkOutAt: newestFirst.find((r) => r.checkOutAt !== null)?.checkOutAt ?? null,
  };
}

/** The day's attendance: its status, the first that applies, and the marks beside it. */
export function classifyAttendanceDay(input: AttendanceDayInput): AttendanceDay {
  const rules = input.shift ?? defaultShift();
  const window = attendanceDayWindow(input.date, input.shift);
  const [from, to] = [window.start.getTime(), window.end.getTime()];
  const ofDay = input.checkIns
    .filter((c) => c.occurredAt.getTime() >= from && c.occurredAt.getTime() < to)
    .sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime() || (a.id < b.id ? -1 : 1));
  const counted = ofDay.filter(checkInCounts);
  const waiting = ofDay.some((c) => c.needsReview && c.review === null);
  const regularisation = standingTimes(input.regularisations);

  const firstIn = regularisation?.checkInAt ?? counted.find(isIn)?.occurredAt ?? null;
  const lastCountedOut =
    firstIn === null
      ? undefined
      : counted.filter((c) => isOut(c) && c.occurredAt.getTime() > firstIn.getTime()).at(-1);
  const lastOut = regularisation?.checkOutAt ?? lastCountedOut?.occurredAt ?? null;
  const minutesWorked =
    firstIn !== null && lastOut !== null && lastOut.getTime() > firstIn.getTime()
      ? Math.floor((lastOut.getTime() - firstIn.getTime()) / MINUTE_MS)
      : null;

  const marks = new Set<AttendanceDayMark>();
  if (regularisation !== null) marks.add('regularised');
  if (ofDay.some((c) => c.noPlace)) marks.add('no_place');
  if (ofDay.some((c) => c.noJobSite)) marks.add('no_job_site');
  if (ofDay.some((c) => !c.withinGeofence && !c.noPlace && !c.noJobSite)) {
    marks.add('outside_geofence');
  }

  const now = input.now.getTime();
  const onStaff =
    input.date >= input.joinedOn && (input.leftOn === null || input.date <= input.leftOn);
  const restDay = !onStaff
    ? null
    : input.holiday
      ? 'holiday'
      : input.shift?.weeklyOffDays.includes(isoWeekday(input.date)) === true
        ? 'weekly_off'
        : null;
  const dayOff = onStaff && input.onLeave ? 'on_leave' : restDay;

  const day = (status: AttendanceDayStatus): AttendanceDay => ({
    date: input.date,
    status,
    dayOff,
    restDay,
    expected: !onStaff
      ? null
      : input.shift === null
        ? now < to
          ? 'no_shift'
          : 'by_now'
        : now < shiftStart(input.date, input.shift)
          ? 'later'
          : 'by_now',
    marks: ATTENDANCE_DAY_MARKS.filter((m) => marks.has(m)),
    waiting,
    firstInAt: firstIn,
    lastOutAt: lastOut,
    minutesWorked,
    checkInIds: ofDay.map((c) => c.id),
    regularisationId: regularisation?.id ?? null,
    window,
  });

  const open = now < to;
  if (!onStaff || now < from || (open && firstIn === null && !waiting)) return day('not_due');
  if (dayOff !== null) {
    if (firstIn !== null) marks.add('worked_on_day_off');
    return day(dayOff);
  }
  if (firstIn === null) {
    if (waiting) return day('waiting_review');
    // With no shift no days off are known, so a day with nothing recorded is never absent.
    return day(input.shift === null ? 'not_due' : 'absent');
  }
  const lateBy = Math.floor((firstIn.getTime() - shiftStart(input.date, rules)) / MINUTE_MS);
  const late = lateBy > rules.graceMinutes;
  if (late) marks.add('late');
  if (lastOut === null) {
    // Today, still at work: judged by the check-in so far.
    if (open) return day(late ? 'late' : 'present');
    marks.add('no_check_out');
    return day(WORKSHOP_DEFAULTS.hr.missingCheckOut);
  }
  if (minutesWorked === null || minutesWorked < WORKSHOP_DEFAULTS.hr.halfDayUnderHours * 60) {
    return day('half_day');
  }
  return day(late ? 'late' : 'present');
}

/**
 * Where the person is on a classified day, null before they joined and after they left: the one
 * rule of My work, the team's day, the staff list and Home. Whoever came in is in, on a day off
 * too; else a check-in waits, there too; else what keeps them from having to come, on the day itself as after
 * it. Not in is only somebody whose shift has begun and of whom nothing is recorded.
 */
export function attendancePresence(
  day: Pick<AttendanceDay, 'waiting' | 'marks' | 'firstInAt' | 'dayOff' | 'expected'>,
): AttendancePresence | null {
  if (day.expected === null) return null;
  if (day.firstInAt !== null) return day.marks.includes('late') ? 'late' : 'in';
  if (day.waiting) return 'waiting';
  if (day.dayOff !== null) return day.dayOff === 'on_leave' ? 'away' : 'day_off';
  return day.expected === 'by_now' ? 'not_in' : day.expected;
}

/** A person's month in numbers, which HR4's sheet for the CA reads. */
export interface AttendanceTotals {
  /** Present and late days, with a half day as 0.5. */
  daysPresent: number;
  /** Days present, late ones included. */
  present: number;
  late: number;
  halfDays: number;
  absent: number;
  onLeave: number;
  holidays: number;
  weeklyOff: number;
  waitingReview: number;
}

/** How many of a set of days were working days, for the sentences about a month. */
export interface WorkingDays {
  /** Present or not: all but holidays, days off and days to come. */
  workingDays: number;
  /** Those of them on leave. */
  leaveDays: number;
}

/**
 * The working days in a set of days by the person's own shift and the holidays, as leave is counted
 * when it is asked for: a Sunday inside a leave is no working day. `attendanceTotals()`, which the
 * CA's sheet reads, counts every day of the leave.
 */
export function workingDaysIn(
  days: readonly Pick<AttendanceDay, 'status' | 'restDay'>[],
): WorkingDays {
  const { present, halfDays, absent, waitingReview } = attendanceTotals(days);
  const leaveDays = days.filter((d) => d.status === 'on_leave' && d.restDay === null).length;
  return { workingDays: present + halfDays + absent + waitingReview + leaveDays, leaveDays };
}

/** The totals of a set of classified days, a person's month for HR4. */
export function attendanceTotals(days: readonly Pick<AttendanceDay, 'status'>[]): AttendanceTotals {
  const count = (s: AttendanceDayStatus) => days.filter((d) => d.status === s).length;
  const late = count('late');
  const present = count('present') + late;
  const halfDays = count('half_day');
  return {
    daysPresent: present + halfDays / 2,
    present,
    late,
    halfDays,
    absent: count('absent'),
    onLeave: count('on_leave'),
    holidays: count('holiday'),
    weeklyOff: count('weekly_off'),
    waitingReview: count('waiting_review'),
  };
}
