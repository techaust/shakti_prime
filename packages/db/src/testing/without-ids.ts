const IDS = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi;

/**
 * What a test looks through for a figure that must not be there, as text and with each id written
 * `<id>`: an id is random, so it may hold the very digits (one that ended in 12000 failed the
 * warranty suite). Everything else stays, so a figure outside an id is still found.
 */
export function withoutIds(value: unknown): string {
  // `undefined` has no JSON, and nothing to look through is a mistake of the test's.
  const text = typeof value === 'string' ? value : (JSON.stringify(value) as string | undefined);
  if (text === undefined) throw new Error('withoutIds was given nothing to look through');
  return text.replace(IDS, '<id>');
}
