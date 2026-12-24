import type { AttendanceEventType } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  workingDaysIn,
  attendanceDayWindow,
  attendancePresence,
  attendanceTotals,
  classifyAttendanceDay,
  type AttendanceDay,
  type AttendanceDayInput,
  type AttendanceShift,
  type DayCheckIn,
} from './attendance-day';
import { datesBetween } from './leave-days';

// Monday 23-11-2026 to Sunday 29-11-2026; the day shift has Sunday off.
const MONDAY = '2026-11-23';
const SUNDAY = '2026-11-29';
const DAY_SHIFT: AttendanceShift = {
  startTime: '09:30',
  endTime: '18:00',
  lunchMinutes: 30,
  graceMinutes: 10,
  weeklyOffDays: [7],
};
const NIGHT_SHIFT: AttendanceShift = {
  startTime: '22:00',
  endTime: '06:00',
  lunchMinutes: 30,
  graceMinutes: 10,
  weeklyOffDays: [],
};

/** An instant written in IST. */
function ist(date: string, time: string): Date {
  return new Date(`${date}T${time.length === 5 ? `${time}:00` : time}+05:30`);
}

let seq = 0;
function event(
  type: AttendanceEventType,
  at: Date,
  more: Partial<Omit<DayCheckIn, 'type' | 'occurredAt'>> = {},
): DayCheckIn {
  seq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    type,
    occurredAt: at,
    needsReview: false,
    withinGeofence: true,
    noPlace: false,
    review: null,
    ...more,
  };
}

function day(over: Partial<AttendanceDayInput>): AttendanceDayInput {
  return {
    date: MONDAY,
    shift: DAY_SHIFT,
    joinedOn: '2026-01-01',
    leftOn: null,
    holiday: false,
    onLeave: false,
    checkIns: [],
    regularisations: [],
    now: ist('2026-12-01', '12:00'),
    ...over,
  };
}

const worked = (inAt: string, outAt: string | null, date = MONDAY) => [
  event('office_in', ist(date, inAt)),
  ...(outAt === null ? [] : [event('office_out', ist(date, outAt))]),
];

describe('the day window', () => {
  it('is the shift with half its hours off on each side, 24 hours in all', () => {
    const w = attendanceDayWindow(MONDAY, DAY_SHIFT);
    expect(w.start.toISOString()).toBe(ist(MONDAY, '01:45').toISOString());
    expect(w.end.toISOString()).toBe(ist('2026-11-24', '01:45').toISOString());
  });

  it('runs a night shift from one afternoon to the next', () => {
    const w = attendanceDayWindow(MONDAY, NIGHT_SHIFT);
    expect(w.start.toISOString()).toBe(ist(MONDAY, '14:00').toISOString());
    expect(w.end.toISOString()).toBe(ist('2026-11-24', '14:00').toISOString());
  });

  it('uses the working day of HR1 for a person with no shift', () => {
    expect(attendanceDayWindow(MONDAY, null)).toEqual(attendanceDayWindow(MONDAY, DAY_SHIFT));
  });
});

describe('classifyAttendanceDay', () => {
  it('is present on time, with the minutes from the first check-in to the last check-out', () => {
    const d = classifyAttendanceDay(day({ checkIns: worked('09:35', '18:05') }));
    expect(d.status).toBe('present');
    expect(d.marks).toEqual([]);
    expect(d.minutesWorked).toBe(510);
    expect(d.firstInAt?.toISOString()).toBe(ist(MONDAY, '09:35').toISOString());
    expect(d.lastOutAt?.toISOString()).toBe(ist(MONDAY, '18:05').toISOString());
  });

  it('is late one minute past the grace, and on time up to it', () => {
    expect(classifyAttendanceDay(day({ checkIns: worked('09:40', '18:00') })).status).toBe(
      'present',
    );
    expect(classifyAttendanceDay(day({ checkIns: worked('09:40:59', '18:00') })).status).toBe(
      'present',
    );
    const late = classifyAttendanceDay(day({ checkIns: worked('09:41', '18:00') }));
    expect(late.status).toBe('late');
    expect(late.marks).toEqual(['late']);
  });

  it('is a half day under four hours worked, lunch not taken off', () => {
    expect(classifyAttendanceDay(day({ checkIns: worked('09:30', '13:29') })).status).toBe(
      'half_day',
    );
    expect(classifyAttendanceDay(day({ checkIns: worked('09:30', '13:30') })).status).toBe(
      'present',
    );
    const lateHalf = classifyAttendanceDay(day({ checkIns: worked('11:00', '13:00') }));
    expect(lateHalf.status).toBe('half_day');
    expect(lateHalf.marks).toEqual(['late']);
  });

  it('counts a check-in with no check-out as the named default, marked', () => {
    const d = classifyAttendanceDay(day({ checkIns: worked('09:30', null) }));
    expect(d.status).toBe('half_day');
    expect(d.marks).toEqual(['no_check_out']);
    expect(d.minutesWorked).toBeNull();
  });

  it('is absent with nothing recorded, and a check-out alone is no check-in', () => {
    expect(classifyAttendanceDay(day({})).status).toBe('absent');
    expect(
      classifyAttendanceDay(day({ checkIns: [event('office_out', ist(MONDAY, '18:00'))] })).status,
    ).toBe('absent');
  });

  it('puts leave, a holiday and a weekly day off over check-ins, marked as worked', () => {
    const checkIns = worked('09:30', '18:00');
    const leave = classifyAttendanceDay(day({ onLeave: true, holiday: true, checkIns }));
    expect(leave.status).toBe('on_leave');
    expect(leave.marks).toEqual(['worked_on_day_off']);
    expect(classifyAttendanceDay(day({ holiday: true, checkIns })).status).toBe('holiday');
    const sunday = classifyAttendanceDay(
      day({ date: SUNDAY, checkIns: worked('09:30', '18:00', SUNDAY) }),
    );
    expect(sunday.status).toBe('weekly_off');
    expect(sunday.marks).toEqual(['worked_on_day_off']);
    expect(classifyAttendanceDay(day({ date: SUNDAY })).status).toBe('weekly_off');
    expect(classifyAttendanceDay(day({ holiday: true })).marks).toEqual([]);
  });

  it('takes a night shift across midnight as one day', () => {
    const checkIns = [
      event('office_in', ist(MONDAY, '22:05')),
      event('office_out', ist('2026-11-24', '06:00')),
    ];
    const monday = classifyAttendanceDay(day({ shift: NIGHT_SHIFT, checkIns }));
    expect(monday.status).toBe('present');
    expect(monday.minutesWorked).toBe(475);
    const tuesday = classifyAttendanceDay(
      day({ date: '2026-11-24', shift: NIGHT_SHIFT, checkIns }),
    );
    expect(tuesday.status).toBe('absent');
    expect(tuesday.checkInIds).toEqual([]);
  });

  it('is not due before joining or after leaving, whatever was recorded', () => {
    const checkIns = worked('09:30', '18:00');
    expect(classifyAttendanceDay(day({ joinedOn: '2026-11-24', checkIns })).status).toBe('not_due');
    expect(classifyAttendanceDay(day({ leftOn: '2026-11-22', checkIns })).status).toBe('not_due');
    // The day they joined and the day they left are working days.
    expect(classifyAttendanceDay(day({ joinedOn: MONDAY, checkIns })).status).toBe('present');
    expect(classifyAttendanceDay(day({ leftOn: MONDAY })).status).toBe('absent');
  });

  it('counts a check-in under review only once accepted, and never once rejected', () => {
    const outside = { needsReview: true, withinGeofence: false } as const;
    const pair = (review: 'accepted' | 'rejected' | null) => [
      event('office_in', ist(MONDAY, '09:30'), { ...outside, review }),
      event('office_out', ist(MONDAY, '18:00'), { ...outside, review }),
    ];
    const waiting = classifyAttendanceDay(day({ checkIns: pair(null) }));
    expect(waiting.status).toBe('waiting_review');
    expect(waiting.marks).toEqual(['outside_geofence']);
    expect(waiting.firstInAt).toBeNull();
    expect(classifyAttendanceDay(day({ checkIns: pair('accepted') })).status).toBe('present');
    const rejected = classifyAttendanceDay(day({ checkIns: pair('rejected') }));
    expect(rejected.status).toBe('absent');
    expect(rejected.checkInIds).toHaveLength(2);
  });

  it('marks a check-in sent with no place as that, never as away from the office', () => {
    const at = ist(MONDAY, '09:30');
    const unplaced = { needsReview: true, withinGeofence: false, noPlace: true } as const;
    const none = classifyAttendanceDay(day({ checkIns: [event('office_in', at, unplaced)] }));
    expect(none).toMatchObject({ status: 'waiting_review', marks: ['no_place'] });
    // Accepted, the day still says so; one of the same day that was away says that too.
    const both = classifyAttendanceDay(
      day({
        checkIns: [
          event('office_in', at, { ...unplaced, review: 'accepted' }),
          event('office_out', ist(MONDAY, '18:00'), { ...unplaced, noPlace: false }),
        ],
      }),
    );
    expect(both.marks).toEqual(['no_check_out', 'outside_geofence', 'no_place']);
  });

  it('takes an approved request’s times in place of the check-ins, the newest counting', () => {
    const corrected = classifyAttendanceDay(
      day({
        regularisations: [
          {
            id: 'r1',
            checkInAt: ist(MONDAY, '09:30'),
            checkOutAt: ist(MONDAY, '18:00'),
            decidedAt: ist(MONDAY, '20:00'),
          },
        ],
      }),
    );
    expect(corrected.status).toBe('present');
    expect(corrected.marks).toEqual(['regularised']);
    expect(corrected.regularisationId).toBe('r1');
    // Only the check-out given: the day's own check-in stays, the check-out is the request's.
    const outOnly = classifyAttendanceDay(
      day({
        checkIns: worked('09:50', null),
        regularisations: [
          {
            id: 'r2',
            checkInAt: null,
            checkOutAt: ist(MONDAY, '18:00'),
            decidedAt: ist(MONDAY, '20:00'),
          },
        ],
      }),
    );
    expect(outOnly.status).toBe('late');
    expect(outOnly.marks).toEqual(['late', 'regularised']);
    expect(outOnly.minutesWorked).toBe(490);
    const two = classifyAttendanceDay(
      day({
        checkIns: worked('09:50', '18:00'),
        regularisations: [
          {
            id: 'old',
            checkInAt: ist(MONDAY, '11:00'),
            checkOutAt: null,
            decidedAt: ist(MONDAY, '21:00'),
          },
          {
            id: 'new',
            checkInAt: ist(MONDAY, '09:30'),
            checkOutAt: null,
            decidedAt: ist(MONDAY, '22:00'),
          },
        ],
      }),
    );
    expect(two.regularisationId).toBe('new');
    expect(two.status).toBe('present');
  });

  it('judges today by its check-ins so far, and leaves a day to come not due', () => {
    const now = ist(MONDAY, '12:00');
    expect(classifyAttendanceDay(day({ now })).status).toBe('not_due');
    const atWork = classifyAttendanceDay(day({ now, checkIns: worked('09:45', null) }));
    expect(atWork.status).toBe('late');
    expect(atWork.marks).toEqual(['late']);
    expect(classifyAttendanceDay(day({ now: ist(MONDAY, '01:00'), checkIns: [] })).status).toBe(
      'not_due',
    );
    const waiting = [event('office_in', ist(MONDAY, '09:30'), { needsReview: true })];
    expect(classifyAttendanceDay(day({ now, checkIns: waiting })).status).toBe('waiting_review');
  });

  it('never marks a person with no shift absent; a day they worked is judged by HR1’s day', () => {
    expect(classifyAttendanceDay(day({ shift: null })).status).toBe('not_due');
    expect(classifyAttendanceDay(day({ shift: null, date: SUNDAY })).status).toBe('not_due');
    expect(
      classifyAttendanceDay(day({ shift: null, checkIns: worked('09:45', '18:00') })).status,
    ).toBe('late');
  });
});

describe('attendancePresence', () => {
  const at = new Date('2026-11-23T04:00:00Z');
  it.each([
    ['present', [], at, 'in'],
    ['late', ['late'], at, 'late'],
    ['half_day', ['late'], at, 'late'],
    // In on a Sunday or a holiday is in, not a day off.
    ['weekly_off', ['worked_on_day_off'], at, 'in'],
    ['weekly_off', [], null, 'day_off'],
    ['holiday', [], null, 'day_off'],
    ['on_leave', [], null, 'away'],
    ['waiting_review', ['outside_geofence'], null, 'waiting'],
    ['absent', [], null, 'not_in'],
  ] as [AttendanceDay['status'], AttendanceDay['marks'], Date | null, string][])(
    '%s with %j is told as it is',
    (status, marks, firstInAt, presence) => {
      expect(attendancePresence({ status, marks, firstInAt })).toBe(presence);
    },
  );
});

/** A small seeded generator, so a failing case is the same on every run. */
function generator(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe('classifyAttendanceDay, properties', () => {
  const random = generator(20261123);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)] as T;
  const hhmm = (minutes: number) =>
    `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  const dates = datesBetween('2026-11-01', '2026-12-31');

  function randomShift(): AttendanceShift {
    const start = Math.floor(random() * 96) * 15;
    const length = 240 + Math.floor(random() * 33) * 15;
    return {
      startTime: hhmm(start),
      endTime: hhmm(start + length),
      lunchMinutes: 30,
      graceMinutes: Math.floor(random() * 30),
      weeklyOffDays: random() < 0.7 ? [7] : [],
    };
  }

  function randomDay(): AttendanceDayInput {
    const shift = random() < 0.1 ? null : randomShift();
    const date = pick(dates);
    const w = attendanceDayWindow(date, shift);
    const span = w.end.getTime() - w.start.getTime();
    const checkIns = Array.from({ length: Math.floor(random() * 5) }, () =>
      event(
        pick(['office_in', 'office_out', 'site_in', 'site_out'] as const),
        new Date(w.start.getTime() + Math.floor(random() * span)),
        {
          needsReview: random() < 0.3,
          withinGeofence: random() < 0.8,
          review: pick([null, 'accepted', 'rejected'] as const),
        },
      ),
    );
    return day({
      date,
      shift,
      holiday: random() < 0.05,
      onLeave: random() < 0.05,
      checkIns,
      now: new Date(w.start.getTime() + Math.floor(random() * 3 * span)),
    });
  }

  it('tiles time: each day’s window starts where the day before ends', () => {
    for (let i = 0; i < 200; i += 1) {
      const shift = randomShift();
      const i0 = Math.floor(random() * (dates.length - 1));
      const [a, next] = dates.slice(i0, i0 + 2) as [string, string];
      expect(attendanceDayWindow(a, shift).end.getTime()).toBe(
        attendanceDayWindow(next, shift).start.getTime(),
      );
    }
  });

  it('never lets a rejected check-in change a day', () => {
    for (let i = 0; i < 500; i += 1) {
      const input = randomDay();
      const w = attendanceDayWindow(input.date, input.shift);
      const rejected = event(
        pick(['office_in', 'office_out'] as const),
        new Date(w.start.getTime() + 1),
        {
          needsReview: true,
          withinGeofence: true,
          review: 'rejected',
        },
      );
      const before = classifyAttendanceDay(input);
      const after = classifyAttendanceDay({ ...input, checkIns: [...input.checkIns, rejected] });
      expect({ ...after, checkInIds: [] }).toEqual({ ...before, checkInIds: [] });
    }
  });

  it('lets a waiting check-in change only a day with nothing counted', () => {
    for (let i = 0; i < 500; i += 1) {
      const input = randomDay();
      const w = attendanceDayWindow(input.date, input.shift);
      const waiting = event('office_in', new Date(w.start.getTime() + 1), {
        needsReview: true,
        withinGeofence: true,
        review: null,
      });
      const before = classifyAttendanceDay(input);
      const after = classifyAttendanceDay({ ...input, checkIns: [...input.checkIns, waiting] });
      if (after.status !== before.status) {
        // A day with nothing counted: waiting for review, or (today) the day off it is.
        expect(['absent', 'not_due']).toContain(before.status);
        expect(['waiting_review', 'on_leave', 'holiday', 'weekly_off']).toContain(after.status);
      }
      expect(after.firstInAt).toEqual(before.firstInAt);
    }
  });

  it('never marks a person with no shift absent, nor anyone outside their days on the staff', () => {
    for (let i = 0; i < 500; i += 1) {
      const input = randomDay();
      if (input.shift === null) expect(classifyAttendanceDay(input).status).not.toBe('absent');
      expect(classifyAttendanceDay({ ...input, joinedOn: '2027-01-01' }).status).toBe('not_due');
    }
  });

  it('adds up a month: every day once, a half day as half', () => {
    const days = Array.from({ length: 31 }, () => classifyAttendanceDay(randomDay()));
    const t = attendanceTotals(days);
    const notDue = days.filter((d) => d.status === 'not_due').length;
    expect(
      t.present +
        t.halfDays +
        t.absent +
        t.onLeave +
        t.holidays +
        t.weeklyOff +
        t.waitingReview +
        notDue,
    ).toBe(31);
    expect(t.daysPresent).toBe(t.present + t.halfDays / 2);
    expect(t.late).toBeLessThanOrEqual(t.present);
  });
});

describe('workingDaysIn', () => {
  it('counts every day there was work, present or not, and no day off or day to come', () => {
    const statuses = [
      'present',
      'late',
      'half_day',
      'absent',
      'on_leave',
      'waiting_review',
      'holiday',
      'weekly_off',
      'not_due',
    ] as const;
    expect(workingDaysIn(attendanceTotals(statuses.map((status) => ({ status }))))).toBe(6);
  });
});
