import { describe, expect, it } from 'vitest';
import { WORKSHOP_DEFAULTS } from '../workshop-defaults';
import { leftSignInsDay } from './leaving';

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

  it('is told, not closed, until the owner says otherwise', () => {
    expect(WORKSHOP_DEFAULTS.hr.signInAfterLeaving).toBe('tell');
    expect(leftSignInsDay(midnight)).toBe('2026-12-25');
  });
});
