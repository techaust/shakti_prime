import type { Route } from 'next';

/** An address with the values that are named. */
export function addressOf(
  path: string,
  params: Readonly<Record<string, string | undefined>>,
): Route {
  const q = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) if (value !== undefined) q.set(name, value);
  const query = q.size === 0 ? '' : `?${q.toString()}`;
  return `${path}${query}` as Route;
}
