/** A piece of a text, and whether it is what the person typed for. */
export interface MatchedPart {
  text: string;
  match: boolean;
}

/**
 * A text cut where the typed letters stand in it, whatever their case: the whole of what was typed
 * where the text holds it, else each of its words of two letters or more. A record found another
 * way, by a phone number or a spelling close to the name, comes back in one piece.
 */
export function matchedParts(text: string, typed: string): MatchedPart[] {
  const whole = typed.trim().toLowerCase();
  const lower = text.toLowerCase();
  // A letter whose small form is longer (the Turkish capital I) would move every place after it.
  if (whole === '' || lower.length !== text.length) return [{ text, match: false }];
  const words = lower.includes(whole)
    ? [whole]
    : whole.split(/\s+/).filter((word) => word.length > 1);
  const parts: MatchedPart[] = [];
  const add = (piece: string, match: boolean) => {
    if (piece !== '') parts.push({ text: piece, match });
  };
  let at = 0;
  while (at < text.length) {
    const next = words
      .map((word) => ({ word, from: lower.indexOf(word, at) }))
      .filter((found) => found.from >= 0)
      .sort((a, b) => a.from - b.from || b.word.length - a.word.length)[0];
    if (next === undefined) break;
    add(text.slice(at, next.from), false);
    at = next.from + next.word.length;
    add(text.slice(next.from, at), true);
  }
  add(text.slice(at), false);
  return parts;
}
