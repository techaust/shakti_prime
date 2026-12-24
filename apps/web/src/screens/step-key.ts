// The key of a step in the steps editor. Apart from `projects.ts`, which every page that names a
// project carries.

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
