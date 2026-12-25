import { describe, expect, it } from 'vitest';
import { ofAnotherYear } from './since-day';

describe('a day in a list that goes back years', () => {
  it('is of another year by the calendar of India', () => {
    expect(ofAnotherYear('2025-07-07T06:00:00.000Z', '2026-12-25')).toBe(true);
    expect(ofAnotherYear('2026-07-07T06:00:00.000Z', '2026-12-25')).toBe(false);
    // New Year's morning in India is still the last evening of the year in UTC.
    expect(ofAnotherYear('2025-12-31T19:00:00.000Z', '2026-01-02')).toBe(false);
  });

  it('is not said before the browser knows today', () => {
    expect(ofAnotherYear('2025-07-07T06:00:00.000Z', undefined)).toBe(false);
  });
});
