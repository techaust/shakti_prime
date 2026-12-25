// The words a file was found by, marked in its text. Pure functions; browser code.

/** A piece of a text, and whether it is one of the words looked for. */
export interface TextPiece {
  text: string;
  found: boolean;
}

/** Words that say nothing about what is looked for, so marking them would hide the ones that do. */
const SMALL_WORDS = new Set(
  'and are any can did does for from has have how into its our that the their them then there this was were what when where which who why will with you your'.split(
    ' ',
  ),
);

/**
 * A text with the words looked for marked wherever they begin one of its words, in any case:
 * "pump" is found in "Pumps". The search goes by meaning, so a passage may hold none of them.
 */
export function markFound(text: string, find: string): TextPiece[] {
  const words = (find.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter(
    (w) => (w.length > 2 || /\d/.test(w)) && !SMALL_WORDS.has(w),
  );
  if (words.length === 0) return [{ text, found: false }];
  // Longest first, so "pumping" is not cut at "pump". They hold letters and digits alone.
  const any = [...new Set(words)].sort((a, b) => b.length - a.length).join('|');
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${any})[\\p{L}\\p{N}]*`, 'giu');
  const pieces: TextPiece[] = [];
  let from = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > from) pieces.push({ text: text.slice(from, match.index), found: false });
    pieces.push({ text: match[0], found: true });
    from = match.index + match[0].length;
  }
  if (from < text.length) pieces.push({ text: text.slice(from), found: false });
  return pieces;
}

/** How much of a passage a result shows. */
const PIECE_MAX = 280;

/**
 * The piece of a passage a result shows, on one run of lines: from a little before the first word
 * looked for, cut between words, with dots where it was cut.
 */
export function foundPiece(passage: string, find: string): string {
  const text = passage.replace(/\s+/gu, ' ').trim();
  if (text.length <= PIECE_MAX) return text;
  const pieces = markFound(text, find);
  const first = pieces.findIndex((p) => p.found);
  const at = first === -1 ? 0 : pieces.slice(0, first).reduce((n, p) => n + p.text.length, 0);
  const begin = at < 60 ? 0 : text.indexOf(' ', Math.min(at - 60, text.length - PIECE_MAX)) + 1;
  const whole = begin + PIECE_MAX >= text.length;
  const cut = whole ? text.length : text.lastIndexOf(' ', begin + PIECE_MAX);
  const end = cut > begin ? cut : begin + PIECE_MAX;
  return `${begin === 0 ? '' : '… '}${text.slice(begin, end)}${whole ? '' : ' …'}`;
}
