import { describe, expect, it } from 'vitest';
import { nearDay, shortDay } from './near-time';

describe('nearDay', () => {
  const day = (at: string) => nearDay(new Date(at), '2026-12-23');

  it('names the days around today by the day in India', () => {
    // 23:59 and 00:00 in India.
    expect(day('2026-12-23T18:29:00.000Z')).toBe('today');
    expect(day('2026-12-23T18:30:00.000Z')).toBe('tomorrow');
    expect(day('2026-12-22T18:29:00.000Z')).toBe('yesterday');
    expect(day('2026-12-22T18:30:00.000Z')).toBe('today');
    expect(day('2026-12-25T06:00:00.000Z')).toBeUndefined();
  });

  it('names no day before the browser has said which one it is', () => {
    expect(nearDay(new Date('2026-12-23T06:00:00.000Z'), undefined)).toBeUndefined();
  });

  it('crosses the end of a year', () => {
    expect(nearDay(new Date('2026-12-31T19:00:00.000Z'), '2026-12-31')).toBe('tomorrow');
  });
});

describe('shortDay', () => {
  it('says the year of a day of another year where it is asked to', () => {
    const last = new Date('2025-07-07T06:00:00.000Z');
    const now = '2026-12-25';
    expect(shortDay(last, now, true)).toBe('07-07-2025');
    expect(shortDay(last, now, false)).toBe('07-07');
    expect(shortDay(new Date('2026-07-07T06:00:00.000Z'), now, true)).toBe('07-07');
    expect(shortDay(last, undefined, true)).toBe('07-07');
  });
});
