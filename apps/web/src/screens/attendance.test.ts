import type { AttendanceDayStatus } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  ATTENDANCE_MONTHS,
  attendanceCursor,
  canAskToCorrect,
  dateParam,
  hoursAndMinutes,
  instantOf,
  istTime,
  myAttendanceHref,
  offeredMonths,
  officesHref,
  teamAttendanceHref,
} from './attendance';

// HR2 (docs/03-roadmap-appendix/phase5.md §7.4): the pure helpers My attendance, Team attendance
// and HR › Offices share.

const TODAY = '2026-12-02';
const RECORD = '01990000-0000-7000-8000-000000000001';

const day = (date: string, status: AttendanceDayStatus, waiting: string | null = null) => ({
  date,
  status,
  waitingRegularisationId: waiting,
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

describe('the addresses and the values they carry', () => {
  it('names My attendance with its record and its corrections’ page', () => {
    expect(myAttendanceHref('2026-11')).toBe('/hr/attendance?month=2026-11');
    expect(myAttendanceHref('2026-11', RECORD)).toBe(
      `/hr/attendance?month=2026-11&record=${RECORD}`,
    );
    expect(myAttendanceHref('2026-11', undefined, 'abc_1-2')).toBe(
      '/hr/attendance?month=2026-11&requestCursor=abc_1-2',
    );
    expect(myAttendanceHref('2026-11', undefined, null)).toBe('/hr/attendance?month=2026-11');
  });

  it('names Team attendance with each list at its own page, and HR › Offices', () => {
    expect(teamAttendanceHref({ company: 1, date: TODAY, month: '2026-12' })).toBe(
      '/hr/attendance/team?company=1&date=2026-12-02&month=2026-12',
    );
    expect(
      teamAttendanceHref({
        company: 2,
        date: TODAY,
        month: '2026-12',
        dayCursor: null,
        reviewCursor: 'r1',
        requestCursor: 'q1',
      }),
    ).toBe(
      '/hr/attendance/team?company=2&date=2026-12-02&month=2026-12&reviewCursor=r1&requestCursor=q1',
    );
    expect(officesHref(3)).toBe('/hr/offices?company=3');
  });

  it('reads only a real day and a cursor of the list’s own characters', () => {
    expect(dateParam('2026-11-30')).toBe('2026-11-30');
    for (const bad of ['2026-13-01', '2026-11-32', '30-11-2026', undefined, ['2026-11-30']]) {
      expect(dateParam(bad)).toBeUndefined();
    }
    expect(attendanceCursor('abc_1-2')).toBe('abc_1-2');
    for (const bad of ['a b', '', 'a/b', undefined, ['abc']]) {
      expect(attendanceCursor(bad)).toBeNull();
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
