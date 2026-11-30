/**
 * Every command masks an Aadhaar number in its text input to its last four digits
 * (docs/07-security.md §5, `maskInputIdentity()`): twelve digits in any grouping, the first 2 to 9,
 * with a valid check digit. A tag of random hex (a slice of a UUID) or of a clock's digits is
 * itself twelve digits now and then, or makes twelve with a number beside it, and the command then
 * stores the name or note masked, so a test looking for the text it gave finds none. These write a
 * run's tag in letters, which add no digit to any text, so a test's own words are never masked.
 */

/** The sixteen letters a tag is written in: hex's own six, then g to p for the ten digits. */
const LETTERS = 'abcdefghijklmnop';

/**
 * `text` with each digit written as a letter (0 as g, 1 as h, … 9 as p), as hex is written with
 * the digits moved past `f`: a hex tag keeps every character it told apart and holds no digit.
 */
export function inLetters(text: string): string {
  return text.replace(/[0-9]/g, (d) => LETTERS.charAt(6 + Number(d)));
}

/**
 * A random tag of `length` lowercase letters (a to p, four random bits each), for the names,
 * villages, notes, codes and keys a test gives a command, so its rows are its own: as unique as
 * that much random hex, with no digit in it.
 */
export function testTag(length = 12): string {
  if (!Number.isInteger(length) || length < 1)
    throw new RangeError('a tag has at least one letter');
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => LETTERS.charAt(b & 15)).join('');
}
