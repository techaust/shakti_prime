import { describe, expect, it } from 'vitest';
import {
  istMonth,
  lastDayOf,
  monthIsOver,
  monthKey,
  monthOf,
  monthParam,
  offeredMonths,
  offeredYears,
  previousMonth,
  stockDifference,
} from './stock-valuation';

describe('the month-end stock check’s months', () => {
  it('reads the month in India, which turns at midnight there', () => {
    expect(istMonth(new Date('2026-10-31T18:29:00Z'))).toBe('2026-10');
    expect(istMonth(new Date('2026-10-31T18:30:00Z'))).toBe('2026-11');
  });

  it('steps back a month across a year', () => {
    expect(previousMonth('2026-11')).toBe('2026-10');
    expect(previousMonth('2026-01')).toBe('2025-12');
    expect(monthOf(2026, 3)).toBe('2026-03');
  });

  it('knows the last day of a month', () => {
    expect(lastDayOf('2026-02')).toBe('2026-02-28');
    expect(lastDayOf('2028-02')).toBe('2028-02-29');
    expect(lastDayOf('2026-12')).toBe('2026-12-31');
  });

  it('offers only a month that has ended', () => {
    expect(monthIsOver('2026-10', '2026-11')).toBe(true);
    expect(monthIsOver('2026-11', '2026-11')).toBe(false);
    expect(monthIsOver('2026-12', '2026-11')).toBe(false);
    expect(monthIsOver('2026-13', '2027-01')).toBe(false);
  });

  it('offers the current year and the four before it, newest first', () => {
    expect(offeredYears('2026-11')).toEqual([2026, 2025, 2024, 2023, 2022]);
  });

  it('names a month by its catalogue key, and reads a month from the address', () => {
    expect(monthKey('2026-01')).toBe('january');
    expect(monthKey('2026-12')).toBe('december');
    expect(monthParam('2026-10')).toBe('2026-10');
    expect(monthParam('2026-1')).toBeUndefined();
    expect(monthParam(['2026-10'])).toBeUndefined();
  });
});

describe('a month’s difference', () => {
  it('says which side holds more, and by how much, to the paisa', () => {
    expect(stockDifference('4862400.00', '4850900.00')).toEqual({ stands: 'more', by: '11500.00' });
    expect(stockDifference('100.05', '100.10')).toEqual({ stands: 'less', by: '0.05' });
    expect(stockDifference('4590250.00', '4590250.00')).toEqual({ stands: 'same', by: '0.00' });
  });

  it('offers the months that are over, the newest first', () => {
    const months = offeredMonths('2026-02');
    expect(months.slice(0, 3)).toEqual(['2026-01', '2025-12', '2025-11']);
    expect(months.at(-1)).toBe('2022-01');
  });
});
