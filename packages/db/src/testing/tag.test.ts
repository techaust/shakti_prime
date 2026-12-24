import { findPersonalNumbers } from '@shakti/contracts/masking';
import { describe, expect, it } from 'vitest';
import { inLetters, testTag } from './tag';

const aadhaarShaped = (text: string) =>
  findPersonalNumbers(text).filter((n) => n.kind === 'aadhaar');

describe('testTag', () => {
  it('gives the letters asked for, a to p only', () => {
    for (const length of [1, 6, 8, 12, 24])
      expect(testTag(length)).toMatch(new RegExp(`^[a-p]{${String(length)}}$`));
    expect(testTag()).toHaveLength(12);
    expect(() => testTag(0)).toThrow(RangeError);
  });

  // 15,000 texts read: a second alone, several beside other checks on one machine.
  it(
    'never holds an Aadhaar-shaped number, alone or beside a year, a PIN code or a phone',
    { timeout: 60_000 },
    () => {
      for (let i = 0; i < 5_000; i += 1) {
        const tag = testTag(24);
        expect(tag).not.toMatch(/\d/);
        for (const text of [tag, `Ramesh ${tag} 2026-27`, `${tag} 422001 9876543210`]) {
          expect(aadhaarShaped(text), text).toEqual([]);
        }
      }
    },
  );

  it('tells runs apart as random hex of that length does', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 5_000; i += 1) seen.add(testTag(12));
    expect(seen.size).toBe(5_000);
  });
});

describe('inLetters', () => {
  it('writes each digit as a letter past f, keeping every other character', () => {
    expect(inLetters('0123456789')).toBe('ghijklmnop');
    expect(inLetters('be0a-10b4')).toBe('bega-hgbk');
    expect(inLetters('890024')).not.toBe(inLetters('890025'));
  });

  it('takes the twelve digits out of the tag that failed CI on main', () => {
    // search.test.ts's tag on 30-11-2026: two UUID tails, the first of them twelve digits in a row.
    const failed = 't904767865242be0a10b4dc5d';
    expect(aadhaarShaped(failed)).toHaveLength(1);
    expect(inLetters(failed)).toBe('tpgknmnomlikibegahgbkdcld');
    expect(aadhaarShaped(inLetters(failed))).toEqual([]);
  });
});
