import type { PrivacyRequestDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { daysUntilDue, privacyCaseWait } from './privacy';

const TODAY = '2026-12-24';

describe('how near a privacy case is', () => {
  it('counts the days from a week before, today, and each day late', () => {
    const at = (dueOn: string) => daysUntilDue({ dueOn, state: 'received', waits: null }, TODAY);
    expect(at('2027-01-01')).toBeUndefined();
    expect(at('2026-12-31')).toBe(7);
    expect(at('2026-12-24')).toBe(0);
    expect(at('2026-12-21')).toBe(-3);
  });

  it('says nothing of a case that is closed, however late it was', () => {
    for (const state of ['answered', 'refused'] as const) {
      expect(daysUntilDue({ dueOn: '2026-11-01', state, waits: null }, TODAY)).toBeUndefined();
    }
  });
});

describe('what a privacy case waits for', () => {
  const copy = (given: Partial<NonNullable<PrivacyRequestDto['export']>>) => ({
    requestedAt: '2026-12-24T04:00:00.000Z',
    fileId: null,
    expiresAt: null,
    expired: false,
    counts: null,
    ...given,
  });
  const waits = (
    given: Partial<Parameters<typeof privacyCaseWait>[0]>,
  ) =>
    privacyCaseWait({
      kind: 'access',
      state: 'in_progress',
      export: null,
      erasedAt: null,
      leadOfSeveral: false,
      waits: null,
      ...given,
    });

  it('waits for someone to start it, whatever it asks, and for nothing once closed', () => {
    for (const kind of ['access', 'erasure', 'grievance'] as const) {
      expect(waits({ kind, state: 'received' })).toBe('start');
      expect(waits({ kind, state: 'answered' })).toBeUndefined();
      expect(waits({ kind, state: 'refused' })).toBeUndefined();
    }
  });

  it('follows the copy of the records from asked for to sent', () => {
    expect(waits({})).toBe('prepareCopy');
    expect(waits({ export: copy({}) })).toBe('copyComing');
    expect(waits({ export: copy({ fileId: '0199d3c0-0000-7000-8000-000000000001' }) })).toBe(
      'sendCopy',
    );
    // A copy that was removed is made again, not sent.
    expect(waits({ export: copy({ expired: true }) })).toBe('prepareCopy');
  });

  it('waits for an erasure, then for the person to be told of it', () => {
    expect(waits({ kind: 'erasure' })).toBe('erase');
    expect(waits({ kind: 'erasure', erasedAt: '2026-12-24T04:00:00.000Z' })).toBe('tellErased');
    // What an order holds back, and a case that names nobody, the erasure's own part says.
    expect(waits({ kind: 'erasure', leadOfSeveral: true })).toBeUndefined();
    for (const open of ['order', 'ready'] as const) {
      expect(
        waits({ kind: 'erasure', erasedAt: '2026-12-24T04:00:00.000Z', waits: open }),
      ).toBeUndefined();
    }
    expect(waits({ kind: 'correction' })).toBe('correct');
    expect(waits({ kind: 'consent_withdrawal' })).toBe('answer');
  });
});
