// A list that grows in place: "Load more" is a link that asks for more of the same list, so the way
// back finds it as long as it was, and a filter chosen meanwhile starts nothing over.

import type { Route } from 'next';
import type { ActionResult } from '../actions/result';

/** How many rows each step adds. */
const STEP = 50;
/** The most one read answers. */
const READ_MAX = 100;
/** The most steps a list grows by: past it a person finds a row by searching. */
export const LIST_STEPS_MAX = 6;

/** How many steps of the list the address asks for (`?show=`), one when it says nothing sensible. */
export function stepsParam(value: string | string[] | undefined): number {
  const steps = typeof value === 'string' && /^[1-9]$/.test(value) ? Number(value) : 1;
  return Math.min(steps, LIST_STEPS_MAX);
}

/** What the address searches the list for (`?q=`), as a person typed it. */
export function searchParam(value: string | string[] | undefined): string | undefined {
  const typed = typeof value === 'string' ? value.trim().slice(0, 80) : '';
  return typed === '' ? undefined : typed;
}

interface ListPage<T> {
  items: T[];
  nextCursor: string | null;
}

/**
 * The first `steps` steps of a list, read page after page: the first page's answer with every row
 * read in it, and whether there are more. A page that fails fails the list.
 */
export async function readGrown<T, P extends ListPage<T>>(
  steps: number,
  read: (page: { limit: number; cursor?: string }) => Promise<ActionResult<P>>,
): Promise<ActionResult<P>> {
  const wanted = steps * STEP;
  const first = await read({ limit: Math.min(wanted, READ_MAX) });
  if (!first.ok) return first;
  const items = [...first.data.items];
  let { nextCursor } = first.data;
  while (nextCursor !== null && items.length < wanted) {
    const next = await read({
      limit: Math.min(wanted - items.length, READ_MAX),
      cursor: nextCursor,
    });
    if (!next.ok) return next;
    items.push(...next.data.items);
    nextCursor = next.data.nextCursor;
  }
  return { ok: true, data: { ...first.data, items, nextCursor } };
}

/** This address with some of its values changed; an empty one is taken off. */
export function withQuery(
  pathname: string,
  query: Readonly<Record<string, string | undefined>>,
): Route {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(name, value);
  }
  const rest = params.toString();
  return `${pathname}${rest === '' ? '' : '?'}${rest}` as Route;
}

/** The most of a typed search the lists take (`SearchTextSchema`). */
const SEARCH_MAX_CHARS = 80;

/**
 * What an address searches a list for: trimmed, and none when it is shorter than the list takes.
 * The NUL character, which nobody types and no record can hold, is taken out: the database refuses it.
 */
export function searchParam(
  value: string | string[] | undefined,
  least: number,
): string | undefined {
  const typed = typeof value === 'string' ? value.replaceAll('\u0000', '') : '';
  const text = typed.trim().slice(0, SEARCH_MAX_CHARS).trim();
  return text.length >= least ? text : undefined;
}
