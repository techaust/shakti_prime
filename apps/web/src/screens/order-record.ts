// The page of one order: its views, and what its band says. Browser code: types only from the
// contracts.
import type { OrderViewWait, SalesOrderDto, SalesOrderState } from '@shakti/contracts';
import type { Route } from 'next';
import { isOneOf } from './customers';
import { orderHref } from './orders';
import { one, type AddressParams } from './sales-lists';

/** The views of one order, in their order; only the open one is read. */
export const ORDER_PAGE_VIEWS = ['items', 'dispatch', 'payments', 'papers', 'history'] as const;
export type OrderPageView = (typeof ORDER_PAGE_VIEWS)[number];

/** The part of the Payments view a link to the customer's loan lands on. */
export const LOAN_PLACE = 'order-loan';

/** An order's page opened on one of its views. */
export function orderViewHref(entityId: number, orderId: string, view: OrderPageView): Route {
  const page = orderHref(entityId, orderId);
  return view === 'items' ? page : (`${page}?view=${view}` as Route);
}

/** The view the address names, if the page has it for this order and reader; else the items. */
export function openOrderView(params: AddressParams, has: readonly OrderPageView[]): OrderPageView {
  const view = one(params, 'view');
  return view !== undefined && isOneOf(has, view) ? view : 'items';
}

/** What the band of an order says first. */
export type OrderBand =
  | 'held'
  | 'holdLifted'
  | 'confirm'
  | 'notConfirmed'
  /** It is confirmed, and what it waits for is being asked for, or could not be read. */
  | 'looking'
  | 'notRead'
  | Exclude<OrderViewWait, 'credit' | 'confirmation'>
  | 'clear'
  | 'done'
  | 'cancelled';

export function orderBand(
  order: Pick<SalesOrderDto, 'state' | 'creditHold' | 'canConfirm'>,
  /**
   * What it waits for once it is confirmed, which the page asks the server for: null for nothing,
   * undefined when that could not be read.
   */
  wait: OrderViewWait | null | undefined,
  /** The order moved on since `wait` was read. */
  ahead = false,
): OrderBand {
  if (order.state === 'draft') {
    if (order.creditHold !== null) return order.creditHold.lifted ? 'holdLifted' : 'held';
    return order.canConfirm ? 'confirm' : 'notConfirmed';
  }
  if (order.state === 'cancelled') return 'cancelled';
  if (!stillSending(order.state)) return 'done';
  if (ahead) return 'looking';
  if (wait === undefined) return 'notRead';
  return wait === null || wait === 'credit' || wait === 'confirmation' ? 'clear' : wait;
}

/** Whether the order has goods still to send. */
export const stillSending = (state: SalesOrderState): boolean =>
  state === 'confirmed' || state === 'partially_dispatched';
