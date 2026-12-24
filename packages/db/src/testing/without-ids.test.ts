import { describe, expect, it } from 'vitest';
import { withoutIds } from './without-ids';

/** Two ids that failed a suite, or could: digits a test looks for, by chance. */
const ENDS_IN_12000 = '01a2a500-49cd-70b6-8606-60468ab12000';
const HOLDS_500 = '01a2a500-0d7b-75e5-8d63-2d1701790eee';

describe('withoutIds (a look for a figure that must not be there)', () => {
  it('takes every id out, whatever digits it holds and in either case', () => {
    const rows = [{ id: ENDS_IN_12000, refs: [HOLDS_500, ENDS_IN_12000.toUpperCase()] }];
    // The premise: the bare text does hold them.
    expect(JSON.stringify(rows)).toMatch(/12000/);
    expect(JSON.stringify(rows)).toMatch(/500(\.00)?\b/);
    expect(withoutIds(rows)).toBe('[{"id":"<id>","refs":["<id>","<id>"]}]');
  });

  it.each([
    ['a number', { id: ENDS_IN_12000, cost: 12000 }],
    ['an amount in text', { id: ENDS_IN_12000, cost: '12000.00' }],
    ['one inside a sentence', { id: ENDS_IN_12000, note: `paid 12000 for ${ENDS_IN_12000}` }],
    ['one that touches an id', { ref: `${HOLDS_500}:12000` }],
    ['a key', { [ENDS_IN_12000]: 1, 12000: 1 }],
  ])('leaves the figure itself to be found: %s', (_what, row) => {
    expect(withoutIds([row])).toMatch(/12000/);
  });

  it('takes text as it is, and refuses to look through nothing', () => {
    expect(withoutIds(`"500.00" ${HOLDS_500}`)).toBe('"500.00" <id>');
    expect(() => withoutIds(undefined)).toThrow('nothing to look through');
  });
});
