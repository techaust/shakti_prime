/** The words a list is searched by: none while there are fewer letters than its search takes. */
export function searchToKeep(typed: string, least: number): string {
  const words = typed.trim();
  return words.length < least ? '' : words;
}

/**
 * The address with some of a list's filters changed: an empty value takes one off, and what else
 * the address holds stays as it is, but for the names in `startsOver`.
 */
export function addressWith(
  pathname: string,
  search: string,
  change: Readonly<Record<string, string>>,
  startsOver: readonly string[] = [],
): string {
  const params = new URLSearchParams(search);
  for (const name of startsOver) params.delete(name);
  for (const [name, value] of Object.entries(change)) {
    if (value === '') params.delete(name);
    else params.set(name, value);
  }
  const rest = params.toString();
  return rest === '' ? pathname : `${pathname}?${rest}`;
}
