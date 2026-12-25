import { describe, expect, it } from 'vitest';
import {
  classifyAttendanceDay,
  type AttendanceShift,
  type DayCheckIn,
  type DayRegularisation,
} from '../../hr/attendance-day';
import { whereabouts } from './people';

// Where a person is at a time of the day (Home's people today), over the attendance's own days.

const DAY_SHIFT: AttendanceShift = {
  startTime: '09:30',
  endTime: '18:00',
  lunchMinutes: 60,
  graceMinutes: 15,
  weeklyOffDays: [7],
};
const NIGHT_SHIFT: AttendanceShift = { ...DAY_SHIFT, startTime: '22:00', endTime: '06:00' };
const ist = (day: string, time: string) => new Date(`${day}T${time}:00+05:30`);
// A Tuesday and a Wednesday.
const [TUE, WED] = ['2026-11-03', '2026-11-04'];

const checkIn = (type: DayCheckIn['type'], occurredAt: Date, o: Partial<DayCheckIn> = {}) => ({
  id: `${type}-${occurredAt.toISOString()}`,
  type,
  occurredAt,
  needsReview: false,
  withinGeofence: true,
  noPlace: false,
  noJobSite: false,
  review: null,
  ...o,
});

interface Case {
  shift?: AttendanceShift | null;
  checkIns?: DayCheckIn[];
  holiday?: boolean;
  onLeave?: boolean;
  joinedOn?: string;
  regularised?: DayRegularisation;
}

function where(c: Case, now: Date) {
  const shift = c.shift === undefined ? DAY_SHIFT : c.shift;
  const checkIns = c.checkIns ?? [];
  const joinedOn = c.joinedOn ?? '2025-01-01';
  const day = (date: string) =>
    classifyAttendanceDay({
      date,
      shift,
      joinedOn,
      leftOn: null,
      holiday: c.holiday ?? false,
      onLeave: c.onLeave ?? false,
      checkIns,
      regularisations: c.regularised === undefined || date !== WED ? [] : [c.regularised],
      now: ist('2026-11-07', '00:00'),
    });
  const answer = whereabouts(
    {
      yesterday: day(TUE),
      today: day(WED),
      checkIns: new Map(checkIns.map((x) => [x.id, x])),
      shift,
      joinedOn,
    },
    now,
  );
  return [answer.where, answer.from?.toISOString() ?? null];
}

const NOON = ist(WED, '12:00');
const NINE_THIRTY = ist(WED, '09:30').toISOString();

describe('whereabouts', () => {
  it('goes by the last check-in or check-out', () => {
    const came = checkIn('office_in', ist(WED, '09:20'));
    const went = checkIn('site_out', ist(WED, '10:30'));
    const back = checkIn('site_in', ist(WED, '11:15'));
    expect(where({ checkIns: [came] }, NOON)).toEqual(['atWork', NINE_THIRTY]);
    expect(where({ checkIns: [came, went] }, NOON)).toEqual(['goneHome', NINE_THIRTY]);
    expect(where({ checkIns: [came, went, back] }, NOON)).toEqual(['atWork', NINE_THIRTY]);
  });

  it('counts a check-in still under review, not a rejected one', () => {
    const at = ist(WED, '09:20');
    expect(where({ checkIns: [checkIn('site_in', at, { needsReview: true })] }, NOON)[0]).toBe(
      'atWork',
    );
    const rejected = checkIn('site_in', at, { needsReview: true, review: 'rejected' });
    expect(where({ checkIns: [rejected] }, NOON)).toEqual(['notIn', NINE_THIRTY]);
  });

  it('goes by an approved correction when nothing was recorded', () => {
    const regularised = {
      id: 'r1',
      checkInAt: ist(WED, '09:30'),
      checkOutAt: ist(WED, '18:00'),
      decidedAt: NOON,
    };
    expect(where({ regularised }, NOON)[0]).toBe('atWork');
    expect(where({ regularised }, ist(WED, '19:00'))[0]).toBe('goneHome');
  });

  it('says leave, a day off and no shift before it says not in', () => {
    expect(where({ onLeave: true, holiday: true }, NOON)[0]).toBe('onLeave');
    expect(where({ holiday: true }, NOON)[0]).toBe('dayOff');
    expect(where({ shift: { ...DAY_SHIFT, weeklyOffDays: [3] } }, NOON)[0]).toBe('dayOff');
    expect(where({ shift: null }, NOON)).toEqual(['noShift', null]);
    expect(where({}, NOON)).toEqual(['notIn', NINE_THIRTY]);
  });

  it('waits for the shift to begin', () => {
    expect(where({}, ist(WED, '09:29'))[0]).toBe('startsLater');
    expect(where({}, ist(WED, '09:30'))[0]).toBe('notIn');
  });

  it('judges a night shift by the night it began, until that day ends', () => {
    const night = { shift: NIGHT_SHIFT };
    const tuesday = ist(TUE, '22:00').toISOString();
    const came = checkIn('office_in', ist(TUE, '21:55'));
    expect(where({ ...night, checkIns: [came] }, ist(WED, '02:00'))).toEqual(['atWork', tuesday]);
    expect(where(night, ist(WED, '02:00'))).toEqual(['notIn', tuesday]);
    // From Wednesday afternoon the next night counts, which begins at 22:00.
    expect(where(night, ist(WED, '15:00'))[0]).toBe('startsLater');
    // Who joined today was not due last night.
    expect(where({ ...night, joinedOn: WED }, ist(WED, '02:00'))[0]).toBe('startsLater');
  });
});
