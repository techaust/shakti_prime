import type { AttendanceDayDto, AttendanceDayStatus } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  ATTENDANCE_MONTHS,
  canAskToCorrect,
  dateParam,
  hoursAndMinutes,
  instantOf,
  istTime,
  typedTime,
  offeredMonths,
  officesHref,
  standsAs,
  decisionHref,
  decisionKind,
  teamAttendanceHref,
  teamViewOf,
} from './attendance';

// HR2 (docs/03-roadmap-appendix/phase5.md §7.4): the pure helpers My attendance, Team attendance
// and HR › Offices share.

const TODAY = '2026-12-02';
const RECORD = '01990000-0000-7000-8000-000000000001';

const day = (
  date: string,
  status: AttendanceDayStatus,
  waiting: string | null = null,
  dayOff: AttendanceDayDto['dayOff'] = null,
) => ({ date, status, dayOff, waitingRegularisationId: waiting });

describe('standsAs', () => {
  it('says what is known of a day before it is over, and its status once it is', () => {
    expect(standsAs(day(TODAY, 'not_due'))).toBe('not_due');
    for (const dayOff of ['on_leave', 'holiday', 'weekly_off'] as const) {
      expect(standsAs(day(TODAY, 'not_due', null, dayOff))).toBe(dayOff);
      expect(standsAs(day('2026-12-09', 'not_due', null, dayOff))).toBe(dayOff);
      // Somebody who came in on a day off is in.
      expect(standsAs(day('2026-11-30', 'present', null, dayOff))).toBe('present');
    }
  });
});

describe('canAskToCorrect', () => {
  it('offers a past working day with something to correct', () => {
    for (const status of ['absent', 'half_day', 'late', 'present', 'waiting_review'] as const) {
      expect(canAskToCorrect(day('2026-11-30', status), TODAY)).toBe(true);
    }
  });

  it('never offers a day off, a day of leave, a holiday or a day before joining', () => {
    for (const status of ['on_leave', 'holiday', 'weekly_off', 'not_due'] as const) {
      expect(canAskToCorrect(day('2026-11-30', status), TODAY)).toBe(false);
    }
  });

  it('offers today, even before its window ends, but never a day to come', () => {
    expect(canAskToCorrect(day(TODAY, 'not_due'), TODAY)).toBe(true);
    expect(canAskToCorrect(day(TODAY, 'late'), TODAY)).toBe(true);
    // Nobody is asked about a day they need not come, on the day itself either.
    for (const dayOff of ['on_leave', 'holiday', 'weekly_off'] as const) {
      expect(canAskToCorrect(day(TODAY, 'not_due', null, dayOff), TODAY)).toBe(false);
    }
    expect(canAskToCorrect(day('2026-12-03', 'not_due'), TODAY)).toBe(false);
    expect(canAskToCorrect(day('2026-12-03', 'absent'), TODAY)).toBe(false);
  });

  it('never offers a day with a correction already waiting', () => {
    expect(canAskToCorrect(day('2026-11-30', 'absent', RECORD), TODAY)).toBe(false);
    expect(canAskToCorrect(day(TODAY, 'not_due', RECORD), TODAY)).toBe(false);
  });
});

describe('instantOf', () => {
  it('reads HH:MM as India time on the day', () => {
    expect(instantOf('2026-11-30', '09:30')).toBe('2026-11-30T04:00:00.000Z');
    expect(instantOf('2026-11-30', '00:15')).toBe('2026-11-29T18:45:00.000Z');
    expect(istTime(instantOf('2026-11-30', '18:05') ?? null)).toBe('18:05');
  });

  it('puts a check-out after midnight on the next day', () => {
    expect(instantOf('2026-11-29', '01:30', true)).toBe('2026-11-29T20:00:00.000Z');
    // Across the end of a month, and of a year: 02:00 on 1 January 2027 in India.
    expect(instantOf('2026-11-30', '23:59', true)).toBe('2026-12-01T18:29:00.000Z');
    expect(instantOf('2026-12-31', '02:00', true)).toBe('2026-12-31T20:30:00.000Z');
  });

  it('refuses anything but HH:MM', () => {
    for (const time of ['', '9:30', '24:00', '09:60', '09:30:00', 'nine']) {
      expect(instantOf('2026-11-30', time)).toBeUndefined();
    }
  });
});

describe('a time as it is typed', () => {
  it.each([
    ['0', '0'],
    ['09', '09'],
    ['093', '09:3'],
    ['0930', '09:30'],
    ['930', '09:30'],
    ['9:30', '09:30'],
    ['1:05', '01:05'],
    ['9.30', '09:30'],
    ['18:15', '18:15'],
    ['18:', '18'],
    ['18153', '18:15'],
    ['half past', ''],
  ])('%s becomes %s', (typed, shown) => {
    expect(typedTime(typed)).toBe(shown);
  });
});

describe('the addresses and the values they carry', () => {
  it('names a view of Attendance with its day or month, and HR › Offices', () => {
    expect(teamAttendanceHref({})).toBe('/hr/attendance/team');
    expect(teamAttendanceHref({ view: 'day', company: '2', date: TODAY })).toBe(
      '/hr/attendance/team?view=day&company=2&date=2026-12-02',
    );
    expect(teamAttendanceHref({ view: 'month', month: '2026-11', show: '2' })).toBe(
      '/hr/attendance/team?view=month&month=2026-11&show=2',
    );
    expect(officesHref(3)).toBe('/hr/offices?company=3');
  });

  it('opens the view an address names, and an older one on its day or its month', () => {
    expect(teamViewOf({ view: 'month', date: TODAY })).toBe('month');
    expect(teamViewOf({ date: TODAY, month: '2026-12' })).toBe('day');
    expect(teamViewOf({ month: '2026-12' })).toBe('month');
    expect(teamViewOf({})).toBeUndefined();
    expect(teamViewOf({ view: 'week' })).toBeUndefined();
  });

  it('names what is decided on in words, both ways', () => {
    for (const kind of ['check_in', 'correction'] as const) {
      const href = decisionHref({ kind, id: RECORD }, '2');
      const word = /team\/([a-z-]+)\//.exec(href)?.[1] ?? '';
      expect(decisionKind(word)).toBe(kind);
      expect(href).toBe(`/hr/attendance/team/${word}/${RECORD}?company=2`);
    }
    expect(decisionKind('check_in')).toBeUndefined();
    expect(decisionKind('leave')).toBeUndefined();
  });

  it('reads only a real day', () => {
    expect(dateParam('2026-11-30')).toBe('2026-11-30');
    for (const bad of ['2026-13-01', '2026-11-32', '30-11-2026', undefined, ['2026-11-30']]) {
      expect(dateParam(bad)).toBeUndefined();
    }
  });

  it('offers twelve months, this one first, back across the year', () => {
    const months = offeredMonths('2026-03');
    expect(months).toHaveLength(ATTENDANCE_MONTHS);
    expect(months[0]).toBe('2026-03');
    expect(months[3]).toBe('2025-12');
    expect(months.at(-1)).toBe('2025-04');
  });

  it('splits minutes into hours and minutes', () => {
    expect(hoursAndMinutes(510)).toEqual({ hours: 8, minutes: 30 });
    expect(hoursAndMinutes(59)).toEqual({ hours: 0, minutes: 59 });
  });
});
