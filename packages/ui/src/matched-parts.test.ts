import { describe, expect, it } from 'vitest';
import { matchedParts } from './matched-parts';

/** The text with the stronger parts in square brackets. */
const shown = (text: string, typed: string) =>
  matchedParts(text, typed)
    .map((part) => (part.match ? `[${part.text}]` : part.text))
    .join('');

describe('the typed letters in a name', () => {
  it('stand out wherever they are, in any case', () => {
    expect(shown('Ramesh Choudhary', 'ram')).toBe('[Ram]esh Choudhary');
    expect(shown('Sitaram Meena', 'RAM ')).toBe('Sita[ram] Meena');
    expect(shown('Ram Niwas Ramesh', 'ram')).toBe('[Ram] Niwas [Ram]esh');
    expect(shown('SS/SO/2026-27/0042', '0042')).toBe('SS/SO/2026-27/[0042]');
  });

  it('stand out as a whole, or word by word where the text has them apart', () => {
    expect(shown('Ramesh Patil', 'ramesh pat')).toBe('[Ramesh Pat]il');
    expect(shown('Customer in Bagru', 'bagru customer')).toBe('[Customer] in [Bagru]');
    // A word of one letter would stand out all over the text.
    expect(shown('Aman Agarwal', 'aman r a')).toBe('[Aman] Agarwal');
  });

  it('leave a text found another way as it is, and keep every letter of it', () => {
    expect(shown('Ramesh Patil', '98765')).toBe('Ramesh Patil');
    expect(shown('Ramesh Patil', '  ')).toBe('Ramesh Patil');
    // A mark of a search pattern is a letter like any other.
    expect(shown('Pump (5 HP)', '(5')).toBe('Pump [(5] HP)');
    // A name whose small letters are longer than its own.
    expect(shown('\u0130zmir Traders', 'traders')).toBe('\u0130zmir Traders');
  });
});
