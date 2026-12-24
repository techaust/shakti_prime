import type { AttendanceEventType, SalarySheetLineDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  attendanceDayWindow,
  attendanceTotals,
  classifyAttendanceDay,
  type AttendanceShift,
  type DayCheckIn,
} from './attendance-day';
import { datesBetween } from './leave-days';
import {
  extraMinutesOfDay,
  salarySheetChanges,
  salarySheetDayFigures,
  salarySheetLineChanged,
  salarySheetMonthClosed,
  salarySheetTotals,
  scheduledWorkingDays,
  shiftLengthMinutes,
} from './salary-sheet';

// November 2026: Sunday 1st to Monday 30th; the day shift has Sunday off (1, 8, 15, 22, 29).
const DATES = datesBetween('2026-11-01', '2026-11-30');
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
const NOW = new Date('2026-12-05T06:00:00Z');

const ist = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`);

let seq = 0;
function event(type: AttendanceEventType, at: Date): DayCheckIn {
  seq += 1;
  return {
    id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    type,
    occurredAt: at,
    needsReview: false,
    withinGeofence: true,
    noPlace: false,
    review: null,
  };
}

/** The month classified by HR2's classifier, as the sheet takes it. */
function month(opts: {
  shift: AttendanceShift | null;
  joinedOn?: string;
  leftOn?: string | null;
  away?: string[];
  holidays?: string[];
  leave?: Record<string, boolean>;
  checkIns?: DayCheckIn[];
}) {
  const holidays = new Set(opts.holidays ?? []);
  const leave = new Map(Object.entries(opts.leave ?? {}));
  const joinedOn = opts.joinedOn ?? '2026-01-01';
  const leftOn = opts.leftOn ?? null;
  const away = new Set(opts.away ?? []);
  const days = DATES.map((date) =>
    classifyAttendanceDay({
      date,
      shift: opts.shift,
      joinedOn,
      leftOn,
      away: away.has(date),
      holiday: holidays.has(date),
      onLeave: leave.has(date),
      checkIns: opts.checkIns ?? [],
      regularisations: [],
      now: NOW,
    }),
  );
  return {
    days,
    figures: salarySheetDayFigures({
      dates: DATES,
      days,
      shift: opts.shift,
      holidays,
      joinedOn,
      leftOn,
      away,
      paidLeave: leave,
    }),
  };
}

/** The day of `date` among classified days. */
function dayOn<D extends { date: string }>(days: readonly D[], date: string): D {
  const day = days.find((d) => d.date === date);
  if (day === undefined) throw new Error(`no day ${date}`);
  return day;
}

/** A worked day: in and out at these IST times. */
const worked = (date: string, inAt: string, outAt: string, outDate = date) => [
  event('office_in', ist(date, inAt)),
  event('office_out', ist(outDate, outAt)),
];

describe('shiftLengthMinutes', () => {
  it('is the shift end less its start, lunch included, and a night shift ends the next day', () => {
    expect(shiftLengthMinutes(DAY_SHIFT)).toBe(510);
    expect(shiftLengthMinutes(NIGHT_SHIFT)).toBe(480);
  });

  it("uses HR1's working day for a person with no shift", () => {
    expect(shiftLengthMinutes(null)).toBeGreaterThan(0);
  });
});

describe('scheduledWorkingDays', () => {
  const NONE = new Set<string>();

  it('counts the days that are neither a weekly day off nor a holiday', () => {
    // 30 days, 5 Sundays, one holiday on a Wednesday.
    expect(
      scheduledWorkingDays(DATES, DAY_SHIFT, new Set(['2026-11-11']), '2026-01-01', null, NONE),
    ).toBe(24);
  });

  it('counts only the days within employment, for a person who joined mid-month', () => {
    // Monday 16th to Monday 30th: 15 days, Sundays 22 and 29 off.
    expect(scheduledWorkingDays(DATES, DAY_SHIFT, new Set(), '2026-11-16', null, NONE)).toBe(13);
    // Sunday 1st to Tuesday 10th: 10 days, Sundays 1 and 8 off.
    expect(
      scheduledWorkingDays(DATES, DAY_SHIFT, new Set(), '2025-01-01', '2026-11-10', NONE),
    ).toBe(8);
  });

  it('leaves out the days between leaving and being taken back, which are not absent either', () => {
    // Left on Friday the 6th, back on Monday the 16th: 7 of the 25 working days fall between.
    const away = DATES.filter((d) => d > '2026-11-06' && d < '2026-11-16');
    expect(scheduledWorkingDays(DATES, DAY_SHIFT, NONE, '2026-01-01', null, new Set(away))).toBe(
      18,
    );
    const { figures } = month({ shift: DAY_SHIFT, away });
    expect(figures).toMatchObject({ scheduledDays: 18, absentDays: 18, weeklyOffDays: 3 });
  });

  it('has no weekly day off for a person with no shift', () => {
    expect(
      scheduledWorkingDays(DATES, null, new Set(['2026-11-11']), '2026-01-01', null, NONE),
    ).toBe(29);
  });
});

describe('extraMinutesOfDay', () => {
  it('on a working day counts only the minutes beyond the shift', () => {
    const day = dayOn(
      month({
        shift: DAY_SHIFT,
        checkIns: worked('2026-11-02', '09:30', '19:15'),
      }).days,
      '2026-11-02',
    );
    expect(day.status).toBe('present');
    expect(day.minutesWorked).toBe(585);
    expect(extraMinutesOfDay(day, DAY_SHIFT)).toBe(75);
  });

  it('counts none on a working day shorter than the shift', () => {
    const day = dayOn(
      month({
        shift: DAY_SHIFT,
        checkIns: worked('2026-11-02', '09:30', '17:00'),
      }).days,
      '2026-11-02',
    );
    expect(extraMinutesOfDay(day, DAY_SHIFT)).toBe(0);
  });

  it('on a weekly day off counts every minute worked', () => {
    const day = dayOn(
      month({
        shift: DAY_SHIFT,
        checkIns: worked('2026-11-08', '10:00', '13:00'),
      }).days,
      '2026-11-08',
    );
    expect(day.status).toBe('weekly_off');
    expect(day.marks).toContain('worked_on_day_off');
    expect(extraMinutesOfDay(day, DAY_SHIFT)).toBe(180);
  });

  it('on a holiday counts every minute worked', () => {
    const day = dayOn(
      month({
        shift: DAY_SHIFT,
        holidays: ['2026-11-11'],
        checkIns: worked('2026-11-11', '09:30', '18:00'),
      }).days,
      '2026-11-11',
    );
    expect(day.status).toBe('holiday');
    expect(extraMinutesOfDay(day, DAY_SHIFT)).toBe(510);
  });

  it('counts none on a day of leave the person worked, which still counts as a day off worked', () => {
    const { days, figures } = month({
      shift: DAY_SHIFT,
      leave: { '2026-11-12': true },
      checkIns: worked('2026-11-12', '10:00', '12:00'),
    });
    const day = dayOn(days, '2026-11-12');
    expect(day.status).toBe('on_leave');
    expect(day.marks).toContain('worked_on_day_off');
    expect(extraMinutesOfDay(day, DAY_SHIFT)).toBe(0);
    expect(figures.extraMinutes).toBe(0);
    expect(figures.dayOffWorkedDays).toBe(1);
  });

  it('on a night shift measures the shift across midnight', () => {
    // In at 22:00 on the 3rd, out at 07:30 on the 4th: 570 minutes, 90 beyond the 480 of the shift.
    const day = dayOn(
      month({
        shift: NIGHT_SHIFT,
        checkIns: worked('2026-11-03', '22:00', '07:30', '2026-11-04'),
      }).days,
      '2026-11-03',
    );
    expect(day.status).toBe('present');
    expect(extraMinutesOfDay(day, NIGHT_SHIFT)).toBe(90);
  });

  it('counts none on a day without a check-out', () => {
    expect(
      extraMinutesOfDay({ status: 'half_day', marks: ['no_check_out'], minutesWorked: null }, null),
    ).toBe(0);
  });
});

describe('salarySheetMonthClosed', () => {
  it('closes a month as the 2nd of the next month begins in India, not on the 1st', () => {
    expect(salarySheetMonthClosed('2026-11-30', new Date('2026-11-30T18:29:59Z'))).toBe(false);
    // 00:00 to 23:59 IST on 1 December: a night shift's 30 November is still running.
    expect(salarySheetMonthClosed('2026-11-30', new Date('2026-11-30T18:30:00Z'))).toBe(false);
    expect(salarySheetMonthClosed('2026-11-30', new Date('2026-12-01T18:29:59Z'))).toBe(false);
    expect(salarySheetMonthClosed('2026-11-30', new Date('2026-12-01T18:30:00Z'))).toBe(true);
    expect(salarySheetMonthClosed('2026-12-31', new Date('2027-01-01T18:30:00Z'))).toBe(true);
    expect(salarySheetMonthClosed('2028-02-29', new Date('2028-03-01T12:00:00Z'))).toBe(false);
  });

  it("is never earlier than the end of HR2's window of the month's last day, for any shift", () => {
    const shifts: AttendanceShift[] = [
      DAY_SHIFT,
      NIGHT_SHIFT,
      { ...DAY_SHIFT, startTime: '23:59', endTime: '23:58' },
      { ...DAY_SHIFT, startTime: '23:00', endTime: '07:00' },
      { ...DAY_SHIFT, startTime: '00:00', endTime: '23:59' },
    ];
    const opens = new Date('2026-12-01T18:30:00Z');
    for (const shift of [...shifts, null]) {
      const window = attendanceDayWindow('2026-11-30', shift);
      expect(window.end.getTime(), shift?.startTime ?? 'no shift').toBeLessThanOrEqual(
        opens.getTime(),
      );
    }
    expect(salarySheetMonthClosed('2026-11-30', opens)).toBe(true);
  });
});

describe('salarySheetDayFigures', () => {
  it("takes HR2's totals and splits the leave by the type of each day's request", () => {
    const { days, figures } = month({
      shift: DAY_SHIFT,
      holidays: ['2026-11-11'],
      leave: { '2026-11-12': true, '2026-11-13': false, '2026-11-14': true },
      checkIns: [
        ...worked('2026-11-02', '09:30', '18:00'),
        // Late beyond the grace.
        ...worked('2026-11-03', '10:00', '18:30'),
        // A half day.
        ...worked('2026-11-04', '09:30', '12:00'),
      ],
    });
    const hr2 = attendanceTotals(days);
    expect(figures).toMatchObject({
      daysPresent: hr2.daysPresent,
      lateDays: hr2.late,
      halfDays: hr2.halfDays,
      absentDays: hr2.absent,
      holidays: hr2.holidays,
      weeklyOffDays: hr2.weeklyOff,
      undecidedDays: hr2.waitingReview,
    });
    expect(figures.daysPresent).toBe(2.5);
    expect(figures.lateDays).toBe(1);
    expect(figures.halfDays).toBe(1);
    expect(figures.paidLeaveDays).toBe(2);
    expect(figures.unpaidLeaveDays).toBe(1);
    expect((figures.paidLeaveDays ?? 0) + (figures.unpaidLeaveDays ?? 0)).toBe(hr2.onLeave);
    expect(figures.holidays).toBe(1);
    expect(figures.weeklyOffDays).toBe(5);
    expect(figures.scheduledDays).toBe(24);
    expect(figures.dayOffWorkedDays).toBe(0);
    // The late day ran 30 minutes past the shift's length (10:00 to 18:30 is 510 minutes: none).
    expect(figures.extraMinutes).toBe(0);
  });

  it('counts the days off worked and their minutes', () => {
    const { figures } = month({
      shift: DAY_SHIFT,
      checkIns: [
        ...worked('2026-11-08', '10:00', '12:00'),
        ...worked('2026-11-02', '09:30', '19:00'),
      ],
    });
    expect(figures.dayOffWorkedDays).toBe(1);
    expect(figures.extraMinutes).toBe(120 + 60);
  });

  it('counts only the days within employment for a person who joined mid-month', () => {
    const { figures } = month({ shift: DAY_SHIFT, joinedOn: '2026-11-16' });
    expect(figures.scheduledDays).toBe(13);
    expect(figures.absentDays).toBe(13);
    expect(figures.weeklyOffDays).toBe(2);
  });
});

const line = (over: Partial<SalarySheetLineDto> = {}): SalarySheetLineDto => ({
  employeeId: '01900000-0000-7000-8000-000000000001',
  name: 'Asha',
  office: null,
  joinedOn: null,
  leftOn: null,
  hasShift: true,
  employed: true,
  scheduledDays: 26,
  daysPresent: 24.5,
  lateDays: 1,
  halfDays: 1,
  absentDays: 1,
  paidLeaveDays: 0,
  unpaidLeaveDays: 0,
  holidays: 0,
  weeklyOffDays: 4,
  undecidedDays: 0,
  dayOffWorkedDays: 0,
  extraMinutes: 30,
  incentiveAmount: '100.00',
  claimCount: 1,
  reimbursedAmount: '250.50',
  ...over,
});

describe('salarySheetLineChanged and salarySheetChanges', () => {
  it('finds no change between the same figures', () => {
    expect(salarySheetLineChanged(line(), line())).toBe(false);
  });

  it('marks a person whose days, time or money differ', () => {
    expect(salarySheetLineChanged(line({ daysPresent: 25 }), line())).toBe(true);
    expect(salarySheetLineChanged(line({ extraMinutes: 31 }), line())).toBe(true);
    expect(salarySheetLineChanged(line({ incentiveAmount: '-100.00' }), line())).toBe(true);
  });

  it('marks a person on one side alone', () => {
    const other = line({ employeeId: '01900000-0000-7000-8000-000000000002', name: 'Ravi' });
    expect([...salarySheetChanges([line(), other], [line()])]).toEqual([other.employeeId]);
    expect([...salarySheetChanges([line()], [line(), other])]).toEqual([other.employeeId]);
  });
});

describe('salarySheetTotals', () => {
  it('sums each column, the empty figures of a person not employed as nothing', () => {
    const notEmployed = line({
      employeeId: '01900000-0000-7000-8000-000000000003',
      employed: false,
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
      incentiveAmount: '-40.25',
      claimCount: 0,
      reimbursedAmount: '0.00',
    });
    const totals = salarySheetTotals([line(), line({ daysPresent: 0.5 }), notEmployed]);
    expect(totals.daysPresent).toBe(25);
    expect(totals.scheduledDays).toBe(52);
    expect(totals.extraMinutes).toBe(60);
    expect(totals.incentiveAmount).toBe('159.75');
    expect(totals.claimCount).toBe(2);
    expect(totals.reimbursedAmount).toBe('501.00');
  });
});
