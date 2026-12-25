import type { HolidayDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { holidayOrder, yearParam } from './holidays';

// HR › Holidays (docs/03-roadmap-appendix/phase5.md §5). The days and names are test values.

let made = 0;
const holiday = (date: string, entityId: number | null = null): HolidayDto => {
  made += 1;
  return {
    id: `00000000-0000-4000-8000-${String(made).padStart(12, '0')}`,
    entityId,
    date,
    name: `Day ${String(made)}`,
    updatedAt: '2026-01-01T04:00:00.000Z',
  };
};

const january = holiday('2026-01-26');
const august = holiday('2026-08-15');
const december = holiday('2026-12-31');
const YEAR = [january, august, december];

/** Noon in India on a day. */
const noon = (day: string) => new Date(`${day}T12:00:00+05:30`);

describe('holidayOrder', () => {
  it('puts the holidays to come first by day, and folds away the days before today', () => {
    expect(holidayOrder([december, january, august], 2026, noon('2026-06-01'))).toEqual({
      next: [august],
      toCome: [august, december],
      earlier: [january],
    });
  });

  it('a holiday of today is the next one until midnight in India, and past from then on', () => {
    // 23:59 in India on 15 August, then 00:00 on the 16th; in UTC both are still the 15th.
    const before = holidayOrder(YEAR, 2026, new Date('2026-08-15T18:29:59.999Z'));
    expect(before.next).toEqual([august]);
    expect(before.earlier).toEqual([january]);
    const after = holidayOrder(YEAR, 2026, new Date('2026-08-15T18:30:00.000Z'));
    expect(after.next).toEqual([december]);
    expect(after.earlier).toEqual([january, august]);
    // 00:00 in India on the 15th is still the 14th in UTC.
    expect(holidayOrder(YEAR, 2026, new Date('2026-08-14T18:30:00.000Z')).next).toEqual([august]);
  });

  it('31 December is this year’s until midnight in India, then the year is another one', () => {
    const last = holidayOrder(YEAR, 2026, new Date('2026-12-31T18:29:59.999Z'));
    expect(last).toEqual({ next: [december], toCome: [december], earlier: [january, august] });
    const newYear = holidayOrder(YEAR, 2026, new Date('2026-12-31T18:30:00.000Z'));
    expect(newYear).toEqual({ next: [], toCome: YEAR, earlier: [] });
  });

  it('a year whose holidays are all over has no next one', () => {
    expect(holidayOrder([january, august], 2026, noon('2026-12-31'))).toEqual({
      next: [],
      toCome: [],
      earlier: [january, august],
    });
  });

  it('another year is one list by day, and an empty year is empty', () => {
    expect(holidayOrder([december, january], 2026, noon('2025-12-31'))).toEqual({
      next: [],
      toCome: [january, december],
      earlier: [],
    });
    for (const year of [2025, 2026, 2027]) {
      expect(holidayOrder([], year, noon('2026-06-01'))).toEqual({
        next: [],
        toCome: [],
        earlier: [],
      });
    }
  });

  it('names every holiday of the next day, the group’s before the companies’', () => {
    const company4 = holiday('2026-08-15', 4);
    const company2 = holiday('2026-08-15', 2);
    const order = holidayOrder([company4, december, company2, august], 2026, noon('2026-08-01'));
    expect(order.next).toEqual([august, company2, company4]);
    expect(order.toCome).toEqual([august, company2, company4, december]);
  });

  it('leaves the list it was given as it was', () => {
    const given = [december, january];
    holidayOrder(given, 2026, noon('2026-06-01'));
    expect(given).toEqual([december, january]);
  });
});

describe('the year in the address', () => {
  it('is a year the list can be read for', () => {
    expect(yearParam('2027')).toBe(2027);
    expect(yearParam('2000')).toBe(2000);
    expect(yearParam('2100')).toBe(2100);
  });

  it('is nothing for no year, several or anything else', () => {
    for (const value of [undefined, ['2026', '2027'], '', '27', '1999', '2101', '2027x', '-2027']) {
      expect(yearParam(value)).toBeUndefined();
    }
  });
});
