// What the orders list shows, one filter at a time. Apart from `orders.ts`, which pages that show no
// such list load for an order's address: the states come from `contract-values.ts`, whose weight
// those pages would then carry. Browser code: types only from the contracts.
import type { ListSalesOrdersInput, OrderView } from '@shakti/contracts';
import type { Route } from 'next';
import { SALES_ORDER_STATES } from './contract-values';
import { isOneOf } from './customers';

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

/**
 * The filter a view of `/orders` offers: what is held, on what needs attention; that and every state,
 * on all orders. The other views have none, so an address that names one there is as if it did not.
 */
export function filterOf(
  view: OrderView,
  value: string | string[] | undefined,
): OrderFilter | undefined {
  const show = orderFilter(value);
  if (view === 'all') return show;
  return view === 'attention' && show === 'held' ? show : undefined;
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
