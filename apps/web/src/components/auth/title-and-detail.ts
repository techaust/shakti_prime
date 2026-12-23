/**
 * A failure's sentences as a band shows them: what happened, in its first line, and what to do,
 * under it. Every sentence of `errors.*` is written in that order (docs/08-design-system.md §11.1),
 * so the band needs no second copy of the words. The full stop of the first line goes, as a
 * heading has none.
 */
export function titleAndDetail(sentence: string): { title: string; detail: string | undefined } {
  const end = sentence.indexOf('. ');
  if (end === -1) return { title: sentence.replace(/\.$/, ''), detail: undefined };
  return { title: sentence.slice(0, end), detail: sentence.slice(end + 2) };
}
