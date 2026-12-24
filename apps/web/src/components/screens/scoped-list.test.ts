import { describe, expect, it } from 'vitest';
import { scopedListAfter, type ScopedList, type ScopedListStep } from './scoped-list';

// The settings audit of 23-12-2026, S3: one company's list never stands, or is saved, under
// another company's name.
type List = ScopedList<number, string[]>;
type Step = ScopedListStep<number, string[]>;

const shown: List = { scope: 1, data: ['a rule of company 1'], failure: undefined, ask: 0 };
const choose = (list: List, scope: number, ask: number) =>
  scopedListAfter(list, { type: 'ask', ask, scope, keep: false });

describe('scopedListAfter', () => {
  it('shows nothing of the last company from the moment another is chosen', () => {
    expect(choose(shown, 2, 1)).toEqual({ scope: 2, data: undefined, failure: undefined, ask: 1 });
  });

  it('shows nothing and says why when the read fails, also after a change to the same company', () => {
    const failed = { ok: false, error: 'internal', reference: 'R-1' } as const;
    for (const keep of [false, true]) {
      const asked = scopedListAfter(shown, { type: 'ask', ask: 1, scope: 1, keep });
      expect(scopedListAfter(asked, { type: 'answer', ask: 1, result: failed })).toMatchObject({
        data: undefined,
        failure: { error: 'internal', reference: 'R-1' },
      });
    }
  });

  it('drops an answer for a company left meanwhile, whichever answer comes first', () => {
    const second = choose(shown, 2, 1);
    const third = choose(second, 3, 2);
    const late: Step = { type: 'answer', ask: 1, result: { ok: true, data: ['company 2'] } };
    expect(scopedListAfter(third, late)).toBe(third);
    const failed = scopedListAfter(third, {
      type: 'answer',
      ask: 2,
      result: { ok: false, error: 'internal' },
    });
    expect(scopedListAfter(failed, late).data).toBeUndefined();
  });

  it('keeps the list on show while the same company is read again', () => {
    const again = scopedListAfter(shown, { type: 'ask', ask: 1, scope: 1, keep: true });
    expect(again.data).toEqual(shown.data);
  });

  it('puts what a save stored on show only in the company it was saved for', () => {
    const saved: Step = { type: 'update', scope: 1, change: () => ['saved for company 1'] };
    expect(scopedListAfter(shown, saved).data).toEqual(['saved for company 1']);
    const other: List = { ...shown, scope: 2, data: ['a rule of company 2'] };
    expect(scopedListAfter(other, saved)).toBe(other);
    // Nor in place of a list that is still being read.
    const reading = choose(shown, 1, 1);
    expect(scopedListAfter(reading, saved)).toBe(reading);
  });
});
