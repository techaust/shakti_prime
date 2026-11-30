import { inLetters, testTag } from '@shakti/db/testing';
import { describe, expect, it } from 'vitest';
import { maskInputIdentity } from '../../src/privacy/input-masking';

// The suites' tags pass through every command's input masking unchanged (docs/07-security.md §5):
// a test's names, villages and notes are stored as it gave them, whatever the draw.

/** An input as the suites give one: the tag beside the digits a real record carries. */
const inputWith = (tag: string) => ({
  contact: { name: `Ramesh ${tag}`, phone: '9876543210' },
  site: { village: `Village ${tag}`, pin: '422001' },
  note: `Visit ${tag} 2026-27, plot 4512 ${tag.toUpperCase()} 8890`,
  sku: `T-${tag.toUpperCase()}-C5-12`,
});

describe('the tags the suites make, under the input masking', () => {
  it('are never masked, alone or beside a year, a PIN code, a phone or a plot number', () => {
    for (let i = 0; i < 5_000; i += 1) {
      const input = inputWith(testTag(24));
      const { value, masked } = maskInputIdentity(input);
      expect(masked).toBe(0);
      expect(value).toBe(input);
    }
  });

  it('keep the text of the tag that failed CI on main, once written in letters', () => {
    const failed = 't904767865242be0a10b4dc5d';
    expect(maskInputIdentity(inputWith(failed)).masked).toBeGreaterThan(0);
    expect(maskInputIdentity(inputWith(inLetters(failed))).masked).toBe(0);
  });
});
