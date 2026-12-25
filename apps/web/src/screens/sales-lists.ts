// What the lists of quotes and orders keep in their address: the open view, the words looked for,
// whose they are and their order. The page reads it, so the way back and a sent link open the same
// list. Browser code: types only from the contracts.
import type { Route } from 'next';
import { SEARCH_MAX_CHARS, SEARCH_MIN_CHARS } from './contract-values';

/** The address of a page as Next gives it. */
export type AddressParams = Record<string, string | string[] | undefined>;

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One value of the address, or none when it is missing, empty or named twice. */
export function one(params: AddressParams, name: string): string | undefined {
  const value = params[name];
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** The words a list is searched by, or none for too few or too many letters. */
export function searchedFor(params: AddressParams): string | undefined {
  const text = one(params, 'q')?.trim() ?? '';
  return text.length < SEARCH_MIN_CHARS || text.length > SEARCH_MAX_CHARS ? undefined : text;
}

/** An id of the address, or none for anything else, so a typed address never fails the read. */
export function idOf(params: AddressParams, name: string): string | undefined {
  const value = one(params, name);
  return value !== undefined && ID.test(value) ? value : undefined;
}

/**
 * The same list with another view open: the search and whose stay, and what is shown of it (`show`)
 * where that view offers it too; the rest starts over.
 */
export function viewHref(
  path: '/quotes' | '/orders',
  view: string,
  params: AddressParams,
  show?: string,
): Route {
  const next = new URLSearchParams({ view });
  for (const name of ['q', 'by']) {
    const value = one(params, name);
    if (value !== undefined) next.set(name, value);
  }
  if (show !== undefined) next.set('show', show);
  return `${path}?${next.toString()}` as Route;
}

const DAY_MS = 86_400_000;
const inIndia = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });

/** How many calendar days in India lie between two moments: 0 the same day, 1 the next. */
export function daysBetween(from: string, to: string): number {
  const day = (at: string) => Date.parse(inIndia.format(new Date(at)));
  return Math.round((day(to) - day(from)) / DAY_MS);
}
