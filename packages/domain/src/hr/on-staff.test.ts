import { describe, expect, it } from 'vitest';
import { isOnStaff } from './on-staff';

describe('isOnStaff', () => {
  // 18:30 UTC is midnight in India.
  const lastMinute = new Date('2027-01-31T18:29:59Z');
  const midnight = new Date('2027-01-31T18:30:00Z');

  it('keeps a person on the list until their last day is over in India, and not a minute longer', () => {
    expect(isOnStaff('2027-01-31', new Date('2026-12-24T06:00:00Z'))).toBe(true);
    expect(isOnStaff('2027-01-31', lastMinute)).toBe(true);
    expect(isOnStaff('2027-01-31', midnight)).toBe(false);
  });

  it('is so for whoever has no last day', () => {
    expect(isOnStaff(null, midnight)).toBe(true);
  });
});
