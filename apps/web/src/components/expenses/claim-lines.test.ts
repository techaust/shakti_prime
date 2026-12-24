import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  claimChanged,
  namesSpend,
  newLine,
  partName,
  refusedSpend,
  type Editing,
} from './claim-lines';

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

describe('the spend a refusal is about', () => {
  const [first, second] = [newLine(), { ...newLine(), receiptFileId: 'a' }];
  const sent = [first, second];

  it('is the one at the place the claim was sent with', () => {
    expect(refusedSpend('lines.1.receiptFileId', sent)).toEqual({
      line: second,
      part: 'receiptFileId',
    });
    expect(refusedSpend('lines.0.projectId', sent)).toEqual({ line: first, part: 'projectId' });
  });

  it('is none for no field, another part of a spend, or a place the claim does not have', () => {
    for (const field of [undefined, 'lines', 'lines.1.amount', 'lines.2.projectId', 'entityId']) {
      expect(refusedSpend(field, sent)).toBeUndefined();
    }
  });

  it('keeps its name while the receipt is the same, wherever the spend stands', () => {
    const name = partName(second, 'receiptFileId');
    expect(namesSpend(name)).toBe(true);
    expect(namesSpend('lines.1.receiptFileId')).toBe(false);
    expect(namesSpend(undefined)).toBe(false);
    expect(partName({ ...second, amount: '5.00' }, 'receiptFileId')).toBe(name);
    expect(partName({ ...second, receiptFileId: 'b' }, 'receiptFileId')).not.toBe(name);
    expect(partName({ ...second, id: 'other' }, 'receiptFileId')).not.toBe(name);
  });
});
