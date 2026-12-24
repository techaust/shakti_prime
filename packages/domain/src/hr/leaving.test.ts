import { describe, expect, it } from 'vitest';
import { WORKSHOP_DEFAULTS } from '../workshop-defaults';
import { closedSignInsSince, leftSignInsTurn } from './leaving';

describe('leftSignInsTurn', () => {
  // 18:30 UTC is midnight in India.
  const lastMinute = new Date('2026-12-24T18:29:59Z');
  const midnight = new Date('2026-12-24T18:30:00Z');

  it('names a person from midnight in India on their last day where the Executives are told', () => {
    expect(leftSignInsTurn(lastMinute, 'tell')).toEqual({ day: '2026-12-24', markedBefore: null });
    expect(leftSignInsTurn(midnight, 'tell')).toEqual({ day: '2026-12-25', markedBefore: null });
  });

  it('names whoever the last night could have closed and did not, where the platform closes them', () => {
    // The run of 00:30 on the 25th in India, once it has had its hour.
    const night = { day: '2026-12-24', markedBefore: '2026-12-24T19:00:00.000Z' };
    const nightBefore = { day: '2026-12-23', markedBefore: '2026-12-23T19:00:00.000Z' };
    expect(leftSignInsTurn(midnight, 'close')).toEqual(nightBefore);
    expect(leftSignInsTurn(new Date('2026-12-24T19:59:59Z'), 'close')).toEqual(nightBefore);
    expect(leftSignInsTurn(new Date('2026-12-24T20:00:00Z'), 'close')).toEqual(night);
    expect(leftSignInsTurn(new Date('2026-12-25T18:29:59Z'), 'close')).toEqual(night);
    expect(leftSignInsTurn(new Date('2027-01-01T06:00:00Z'), 'close').day).toBe('2026-12-31');
  });

  it('is told, not closed, until the owner says otherwise', () => {
    expect(WORKSHOP_DEFAULTS.hr.signInAfterLeaving).toBe('tell');
    expect(leftSignInsTurn(midnight).day).toBe('2026-12-25');
  });
});

describe('closedSignInsSince', () => {
  it('goes back a week', () => {
    expect(closedSignInsSince(new Date('2026-12-24T06:00:00Z'))).toBe('2026-12-17T06:00:00.000Z');
  });
});
