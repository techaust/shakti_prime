import { afterEach, describe, expect, it, vi } from 'vitest';
import { claimChanged, newLine, type Editing } from './claim-lines';

afterEach(() => {
  vi.useRealTimers();
});

describe('a spend of a claim', () => {
  it('starts on the day it is in India, before 05:30 too', () => {
    vi.useFakeTimers();
    // 01:30 on 22-12-2026 in India, still the 21st in UTC.
    vi.setSystemTime(new Date('2026-12-21T20:00:00.000Z'));
    expect(newLine().spentOn).toBe('2026-12-22');
  });
});

describe('a claim with something unsaved', () => {
  const line = { ...newLine(), amount: '90', description: 'Paper' };
  const last: Editing = { id: line.id, entityId: 1, known: false, lines: [line] };

  it('is one whose company or spends differ from its last save', () => {
    expect(claimChanged(last, { ...last, lines: [{ ...line, amount: '95' }] })).toBe(true);
    expect(claimChanged(last, { ...last, lines: [] })).toBe(true);
    expect(claimChanged(last, { ...last, entityId: 2 })).toBe(true);
  });

  it('is not one just opened, just saved, or put back as it was', () => {
    expect(claimChanged(last, last)).toBe(false);
    const saved: Editing = { ...last, known: true };
    expect(claimChanged(last, saved)).toBe(false);
    expect(claimChanged(last, { ...last, lines: [{ ...line, amount: '90' }] })).toBe(false);
  });
});
