// Apart from the project screens' other rules: only the two editors of Settings name a step, and
// a list of projects does not download it.

/**
 * A new step's key from its name, as the steps editor makes it: lower case letters, digits and
 * `_`, starting with a letter, at most 40 characters, and none the list already has (`_2`, `_3`…).
 */
export function stepKeyFrom(title: string, taken: ReadonlySet<string>): string {
  const base =
    title
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^[^a-z]+/, '')
      .replace(/_+$/, '')
      .slice(0, 36) || 'step';
  let key = base;
  for (let n = 2; taken.has(key); n += 1) key = `${base}_${String(n)}`;
  return key;
}
