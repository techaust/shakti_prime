import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  claimChanges,
  namesSpend,
  newLine,
  partName,
  refusedSpend,
  spendProblems,
  typedTotal,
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
    expect(claimChanges(last, { ...last, lines: [{ ...line, amount: '95' }] })).toBe(1);
    expect(claimChanges(last, { ...last, lines: [] })).toBe(1);
    expect(claimChanges(last, { ...last, entityId: 2 })).toBe(1);
    // One changed, one added, and another company.
    const more = [{ ...line, amount: '95' }, newLine()];
    expect(claimChanges(last, { ...last, entityId: 2, lines: more })).toBe(3);
  });

  it('is not one just opened, just saved, or put back as it was', () => {
    expect(claimChanges(last, last)).toBe(0);
    const saved: Editing = { ...last, known: true };
    expect(claimChanges(last, saved)).toBe(0);
    expect(claimChanges(last, { ...last, lines: [{ ...line, amount: '90' }] })).toBe(0);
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

describe('the sum at the foot of the form', () => {
  it('adds the amounts typed as people type them, to the paisa', () => {
    const amounts = ['500', '₹ 1,240.5', '0.05'].map((amount) => ({ amount }));
    expect(typedTotal(amounts)).toBe('1740.55');
    expect(typedTotal([{ amount: '0.1' }, { amount: '0.2' }])).toBe('0.30');
  });

  it('counts an amount not finished for nothing, and no spend as nothing', () => {
    expect(typedTotal([{ amount: '240' }, { amount: '' }, { amount: 'about 90' }])).toBe('240.00');
    expect(typedTotal([])).toBe('0.00');
  });
});

describe('what a spend still lacks', () => {
  const whole = { ...newLine(), amount: '90', description: 'Paper', receiptFileId: 'a' };

  it('is said all at once', () => {
    const empty = { ...newLine(), amount: '0', spentOn: '', description: ' x ' };
    expect(spendProblems(empty, true)).toEqual(['amount', 'spentOn', 'description', 'receipt']);
  });

  it('is its receipt only when the claim is sent, not when it is saved for later', () => {
    const noReceipt = { ...whole, receiptFileId: null };
    expect(spendProblems(noReceipt, true)).toEqual(['receipt']);
    expect(spendProblems(noReceipt, false)).toEqual([]);
    expect(spendProblems(whole, true)).toEqual([]);
  });
});
