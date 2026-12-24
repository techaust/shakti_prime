import { describe, expect, it } from 'vitest';
import {
  daysLater,
  dayWithName,
  lastDayOf,
  mondayOf,
  monthName,
  monthsLater,
  WEEKDAYS,
  weeksOf,
} from './calendar-days';

describe('the days of a calendar', () => {
  it('names days and months', () => {
    expect(dayWithName('2026-12-23')).toBe('Wed 23-12-2026');
    expect(dayWithName('2026-12-20', 'long')).toBe('Sunday 20-12-2026');
    expect(monthName('2026-09')).toBe('September 2026');
    expect(WEEKDAYS.map((d) => d.short).join(' ')).toBe('Mon Tue Wed Thu Fri Sat Sun');
  });

  it('goes over the ends of months and years', () => {
    expect(daysLater('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysLater('2028-03-01', -1)).toBe('2028-02-29');
    expect(monthsLater('2026-11', 3)).toBe('2027-02');
    expect(monthsLater('2026-01', -1)).toBe('2025-12');
    expect(lastDayOf('2027-02')).toBe('2027-02-28');
    expect(['2026-12-28', '2027-01-03'].map(mondayOf)).toEqual(['2026-12-28', '2026-12-28']);
  });

  it.each([
    ['2026-12', 5, '2026-12-01', 1],
    ['2027-02', 4, '2027-02-01', 0],
    ['2027-08', 6, '2027-08-01', 6],
  ])('puts %s in %i weeks from Monday to Sunday', (month, weeks, first, place) => {
    const laid = weeksOf(month);
    expect(laid).toHaveLength(weeks);
    expect(laid.every((week) => week.length === 7)).toBe(true);
    expect(laid[0]?.indexOf(first)).toBe(place);
    expect(laid.flat().filter((d) => d !== null)).toHaveLength(Number(lastDayOf(month).slice(8)));
  });
});
