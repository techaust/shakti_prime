// Small helpers for the sentences the settings make from lists of names.

/** A name inside a sentence: "Village" → "village", while "PIN code" and "GST" stay. */
export function inSentence(name: string): string {
  return /^[A-Z][A-Z]/.test(name) ? name : name.charAt(0).toLowerCase() + name.slice(1);
}

/** Names as one phrase that begins a line: "Village, pump depth and PIN code". */
export function listed(
  names: readonly string[],
  type: Intl.ListFormatType = 'conjunction',
): string {
  const text = new Intl.ListFormat('en-GB', { type }).format(names.map(inSentence));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Names people gave things or have themselves, as they wrote them: "Site survey, Installation and Handover". */
export function namesOf(names: readonly string[]): string {
  return new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(names);
}
