import { describe, expect, it } from 'vitest';
import {
  istMonth,
  monthIsOver,
  monthKey,
  monthOf,
  monthParam,
  offeredYears,
  previousMonth,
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
