// The lists of buying (docs/runs/phase7/vs-buying.md, points 9 and 13): how the address says what a
// list shows, and how many rows of it.

import type { PurchaseOrderState } from '@shakti/contracts';
import type { ActionResult } from '../actions/result';
import { formatCount } from './format';

/** Rows a list shows first, and more with each press of Load more. */
const ROWS_PER_STEP = 50;
/** The most one read answers. */
const ROWS_PER_READ = 100;
/** A list grows to this many steps; what is further down is found by searching. */
export const MOST_STEPS = 6;
/** A tab's number stops here: past it the tab says "99+". */
const MOST_COUNTED = 99;

/** A value of the address when it says something, without the spaces around it. */
export function addressValue(value: string | string[] | undefined): string | undefined {
  const text = typeof value === 'string' ? value.trim() : '';
  return text === '' ? undefined : text;
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** A record's id in the address, or undefined when it is none. */
export function addressId(value: string | string[] | undefined): string | undefined {
  const text = addressValue(value);
  return text !== undefined && ID.test(text) ? text : undefined;
}

/** How many steps of the list the address asks for (`?show=`). */
export function stepsAsked(value: string | string[] | undefined): number {
  const steps = Number(addressValue(value) ?? 1);
  return Number.isInteger(steps) && steps >= 1 ? Math.min(steps, MOST_STEPS) : 1;
}

/** An address with these values; an empty one is left out. */
export function buyingAddress(
  path: string,
  values: Readonly<Record<string, string | number | undefined>>,
): string {
  const query = new URLSearchParams(
    Object.entries(values).flatMap(([name, value]) =>
      value === undefined || value === '' ? [] : [[name, String(value)]],
    ),
  ).toString();
  return query === '' ? path : `${path}?${query}`;
}

/** A tab's number in words; undefined while it is not known. */
export function countOnTab(count: number | undefined): string | undefined {
  if (count === undefined) return undefined;
  return count > MOST_COUNTED ? `${formatCount(MOST_COUNTED)}+` : formatCount(count);
}

/**
 * The rows of a list's first `steps` steps, read page after page, with the cursor of what follows.
 * A page that is refused refuses the list, so nobody takes a part of it for the whole.
 */
export async function readSteps<Page extends { items: unknown[]; nextCursor: string | null }>(
  steps: number,
  read: (page: { limit: number; cursor?: string }) => Promise<ActionResult<Page>>,
): Promise<ActionResult<Page>> {
  let answer = await read({ limit: Math.min(steps * ROWS_PER_STEP, ROWS_PER_READ) });
  while (answer.ok && answer.data.nextCursor !== null) {
    const { items, nextCursor } = answer.data;
    const left = steps * ROWS_PER_STEP - items.length;
    if (left <= 0) break;
    const next = await read({ limit: Math.min(left, ROWS_PER_READ), cursor: nextCursor });
    if (next.ok) next.data.items.unshift(...items);
    answer = next;
  }
  return answer;
}

/** The three tabs of Purchase orders, in their order. */
export const PURCHASE_TABS = ['attention', 'due', 'received'] as const;
export type PurchaseTab = (typeof PURCHASE_TABS)[number];

/** A tab, or every order that has not ended, which the vendor's page leads to. */
export type PurchaseView = PurchaseTab | 'open';

/** The kinds of row *Needs attention* may be narrowed to, in the order of its filter. */
export const ATTENTION_KINDS = ['approve', 'reorder', 'send', 'late'] as const;
export type AttentionKind = (typeof ATTENTION_KINDS)[number];

const isOneOf = <T extends string>(list: readonly T[], value: string | undefined): value is T =>
  value !== undefined && (list as readonly string[]).includes(value);

/** What `/procurement/orders` is asked for; no tab is the one the person's work opens on. */
export interface PurchaseListAsk {
  view?: PurchaseView;
  only?: AttentionKind | 'cancelled';
}

/** The list the address names. */
export function purchaseListAsk(query: {
  view?: string | string[] | undefined;
  only?: string | string[] | undefined;
  cancelled?: string | string[] | undefined;
}): PurchaseListAsk {
  const view = addressValue(query.view);
  if (view === 'open') return { view };
  if (!isOneOf(PURCHASE_TABS, view)) return {};
  if (view === 'received' && query.cancelled === '1') return { view, only: 'cancelled' };
  const only = addressValue(query.only);
  const kinds = view === 'attention' ? ATTENTION_KINDS : view === 'due' ? (['late'] as const) : [];
  return isOneOf(kinds, only) ? { view, only } : { view };
}

/** The list each state had to itself before the tabs, for bookmarks and what still links to one. */
const FORMER: Record<PurchaseOrderState, Readonly<Record<string, string>>> = {
  draft: { view: 'attention' },
  approved: { view: 'attention', only: 'send' },
  sent: { view: 'due' },
  partially_received: { view: 'due' },
  received: { view: 'received' },
  closed: { view: 'received' },
  cancelled: { view: 'received', cancelled: '1' },
};

/**
 * Where an address of another shape leads: the short ones other screens link to (`?view=approve`,
 * `?view=late`) and the former `?state=`; undefined for one that is right as it is.
 */
export function purchaseListInstead(query: {
  view?: string | string[] | undefined;
  state?: string | string[] | undefined;
}): Readonly<Record<string, string>> | undefined {
  const view = addressValue(query.view);
  if (view === 'approve' || view === 'late') return { view: 'attention', only: view };
  const state = addressValue(query.state);
  return view === undefined && state !== undefined && Object.hasOwn(FORMER, state)
    ? FORMER[state as PurchaseOrderState]
    : undefined;
}
