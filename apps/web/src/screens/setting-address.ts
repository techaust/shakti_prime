import type { Route } from 'next';

// Where a setting of one company, business line or step stands: the address holds the choice, so
// Back, a refresh and a kept link show it again.

/** `path` with the values that are given, in their order: `/settings/checklists?company=2`. */
export function settingHref(
  path: string,
  values: Readonly<Record<string, string | number | undefined>>,
): Route {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) {
    if (value !== undefined) query.set(name, String(value));
  }
  const text = query.toString();
  return text === '' ? path : `${path}?${text}`;
}

/** One value of the address; a name given twice counts as none. */
export function oneParam(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}
