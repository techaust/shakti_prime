// What `/orders` shows of an order: which view, what the order waits for and since when. Browser
// code: types only from the contracts.
import type { OrderView, OrderViewRowDto } from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import { ORDER_VIEWS } from './contract-values';
import { isOneOf } from './customers';
import { orderFilter } from './order-filter';
import { ORDER_STATE_TONE } from './orders';
import { daysBetween, one, type AddressParams } from './sales-lists';

/**
 * The view the address names. One that names none opens on what needs a person, and one that asks
 * for a state alone, as older addresses do, on all orders: the states stand there.
 */
export function orderViewOf(params: AddressParams): OrderView {
  const view = one(params, 'view');
  if (view !== undefined && isOneOf(ORDER_VIEWS, view)) return view;
  const show = orderFilter(one(params, 'show'));
  return show === undefined || show === 'held' ? 'attention' : 'all';
}

type Wait = NonNullable<OrderViewRowDto['wait']>;

/** How each thing an order waits for reads as a badge: a decision, a hold-up, or the store's work. */
export const ORDER_WAIT_TONE: Record<Wait, StatusTone> = {
  credit: 'danger',
  confirmation: 'warning',
  payment: 'warning',
  loan: 'warning',
  stock: 'info',
  ready: 'accent',
};

/** The badge of an order in the list: what it waits for, else where it stands. */
export function orderBadge(row: Pick<OrderViewRowDto, 'state' | 'wait'>): {
  tone: StatusTone;
  key: `waits.${Wait}` | `stands.${OrderViewRowDto['state']}`;
} {
  return row.wait === null
    ? { tone: ORDER_STATE_TONE[row.state], key: `stands.${row.state}` }
    : { tone: ORDER_WAIT_TONE[row.wait], key: `waits.${row.wait}` };
}

/**
 * Since when an order waits, in whole days at `now`. For a payment, a loan or stock no row keeps when
 * the wait began, so the day is the confirmation's and says so.
 */
export function waitedFor(
  row: Pick<OrderViewRowDto, 'wait' | 'since'>,
  now: string,
): { days: number; since: string; confirmed: boolean } | undefined {
  if (row.wait === null || row.since === null) return undefined;
  return {
    days: Math.max(0, daysBetween(row.since, now)),
    since: row.since,
    confirmed: row.wait === 'payment' || row.wait === 'loan' || row.wait === 'stock',
  };
}
