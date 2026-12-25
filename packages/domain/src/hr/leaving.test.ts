import { describe, expect, it } from 'vitest';
import { WORKSHOP_DEFAULTS } from '../workshop-defaults';
import { leftSignInsDay, leftSignInsRecordedBefore, nightClosedSince } from './leaving';

describe('leftSignInsDay', () => {
  // 18:30 UTC is midnight in India.
  const lastMinute = new Date('2026-12-24T18:29:59Z');
  const midnight = new Date('2026-12-24T18:30:00Z');

  it('names a person from midnight in India on their last day where the Executives are told', () => {
    expect(leftSignInsDay(lastMinute, 'tell')).toBe('2026-12-24');
    expect(leftSignInsDay(midnight, 'tell')).toBe('2026-12-25');
  });

  it('names them from the day after where the platform closes the sign-in itself', () => {
    expect(leftSignInsDay(lastMinute, 'close')).toBe('2026-12-23');
    expect(leftSignInsDay(midnight, 'close')).toBe('2026-12-24');
    expect(leftSignInsDay(new Date('2027-01-01T06:00:00Z'), 'close')).toBe('2026-12-31');
  });

  it('is closed by the platform, as the owner decided', () => {
    expect(WORKSHOP_DEFAULTS.hr.signInAfterLeaving).toBe('close');
    expect(leftSignInsDay(lastMinute)).toBe('2026-12-23');
    expect(leftSignInsDay(midnight)).toBe('2026-12-24');
    expect(leftSignInsRecordedBefore(lastMinute)).toBe('2026-12-23T18:30:00.000Z');
    expect(leftSignInsRecordedBefore(midnight)).toBe('2026-12-24T18:30:00.000Z');
  });
});

describe('what a night has had its turn at', () => {
  const now = new Date('2026-12-24T03:30:00Z');

  it('is what was written down before midnight in India, where the platform closes it itself', () => {
    expect(leftSignInsRecordedBefore(now, 'close')).toBe('2026-12-23T18:30:00.000Z');
    expect(leftSignInsRecordedBefore(now, 'tell')).toBeNull();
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
