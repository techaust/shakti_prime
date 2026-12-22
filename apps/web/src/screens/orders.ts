// Addresses and display rules of the order and dealer credit screens (docs/03-roadmap-appendix/phase1.md §8.3).
// Browser code: types only from the contracts.
import type { ListSalesOrdersInput, SalesOrderState } from '@shakti/contracts';
import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';
import { SALES_ORDER_STATES } from './contract-values';
import { isOneOf } from './customers';

/** The order page of one order. */
export function orderHref(entityId: number, orderId: string): Route {
  return `/orders/${String(entityId)}/${orderId}` as Route;
}

/** The order form of one dealer in one company. */
export function dealerOrderHref(entityId: number, accountId: string): Route {
  return `/orders/new?company=${String(entityId)}&dealer=${accountId}` as Route;
}

/** How each state of an order reads as a badge. */
export const ORDER_STATE_TONE: Record<SalesOrderState, StatusTone> = {
  draft: 'neutral',
  confirmed: 'success',
  partially_dispatched: 'accent',
  dispatched: 'accent',
  invoiced: 'accent',
  closed: 'neutral',
  cancelled: 'neutral',
};

/**
 * What `/orders` offers to show: the orders held for credit first, which wait for somebody, then
 * every state an order can be in.
 */
export const ORDER_FILTERS = ['held', ...SALES_ORDER_STATES] as const;
export type OrderFilter = (typeof ORDER_FILTERS)[number];

/** The filter `/orders?show=` names, or none for anything else. */
export function orderFilter(value: string | string[] | undefined): OrderFilter | undefined {
  return typeof value === 'string' && isOneOf(ORDER_FILTERS, value) ? value : undefined;
}

/** `/orders` opened on one filter, as the held count on Accounts' home opens it. */
export function ordersHref(show: OrderFilter): Route {
  return `/orders?show=${show}` as Route;
}

/** The list's input for a filter: an order held for credit is a draft with the hold on it. */
export function orderFilterInput(
  show: OrderFilter | undefined,
): Pick<ListSalesOrdersInput, 'state' | 'heldForCredit'> {
  if (show === undefined) return {};
  return show === 'held' ? { heldForCredit: true } : { state: show };
}
