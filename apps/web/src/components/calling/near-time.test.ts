import { describe, expect, it } from 'vitest';
import { nearDay } from './near-time';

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
