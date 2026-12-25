import { describe, expect, it } from 'vitest';
import { WORKSHOP_DEFAULTS } from '../workshop-defaults';
import { leftSignInsRecordedBefore, nightClosedSince } from './leaving';

describe('what a night has had its turn at', () => {
  // 18:30 UTC is midnight in India.
  const lastMinute = new Date('2026-12-24T18:29:59Z');
  const midnight = new Date('2026-12-24T18:30:00Z');

  it('is what was so before midnight in India, where the platform closes the sign-in itself', () => {
    expect(leftSignInsRecordedBefore(lastMinute, 'close')).toBe('2026-12-23T18:30:00.000Z');
    expect(leftSignInsRecordedBefore(midnight, 'close')).toBe('2026-12-24T18:30:00.000Z');
  });

  it('is nothing where the Executives are only told', () => {
    expect(leftSignInsRecordedBefore(midnight, 'tell')).toBeNull();
  });

  it('is closed by the platform, as the owner decided', () => {
    expect(WORKSHOP_DEFAULTS.hr.signInAfterLeaving).toBe('close');
    expect(leftSignInsRecordedBefore(midnight)).toBe('2026-12-24T18:30:00.000Z');
  });
});

describe('since when whoever the night closed is named', () => {
  // The night's run is at half past midnight in India.
  const night = (day: string) => new Date(`${day}T00:30:00+05:30`).toISOString();
  const named = (closed: string, readAt: string) => closed >= nightClosedSince(new Date(readAt));

  it('is midnight in India, six days before today', () => {
    expect(nightClosedSince(new Date('2026-12-24T18:29:59Z'))).toBe('2026-12-17T18:30:00.000Z');
    expect(nightClosedSince(new Date('2026-12-24T18:30:00Z'))).toBe('2026-12-18T18:30:00.000Z');
  });

  it('reaches from the night to a Sunday, or to a holiday, over the next working day', () => {
    const sunday = night('2026-12-27');
    expect(named(sunday, '2026-12-28T09:00:00+05:30')).toBe(true);
    expect(named(night('2027-01-26'), '2027-01-27T09:00:00+05:30')).toBe(true);
    // Seven days, and across the end of the year.
    expect(named(sunday, '2027-01-02T23:59:59+05:30')).toBe(true);
    expect(named(sunday, '2027-01-03T00:00:00+05:30')).toBe(false);
  });
});
