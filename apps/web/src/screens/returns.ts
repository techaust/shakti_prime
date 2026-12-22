// What the returns and leftover stock screens work out from the DTOs they are given
// (docs/03-roadmap-appendix/phase3.md §9.1). Nothing here computes a value or a cost. Hiding a
// button is a courtesy: every command checks again, and row security decides the rows.

import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';
import type { RETURN_STATES, SURPLUS_STATES } from './contract-values';

export type ReturnStateView = (typeof RETURN_STATES)[number];
export type SurplusStateView = (typeof SURPLUS_STATES)[number];

/** The badge tone of each return state. */
export const RETURN_STATE_TONE: Record<ReturnStateView, StatusTone> = {
  draft: 'neutral',
  received: 'info',
  closed: 'success',
  sent: 'success',
  cancelled: 'danger',
};

/** The badge tone of each state of a lot of leftover stock. */
export const SURPLUS_STATE_TONE: Record<SurplusStateView, StatusTone> = {
  available: 'success',
  held: 'info',
  reused: 'neutral',
  scrapped: 'danger',
};

/** The returns list's sections, in the order its tabs show them. */
export const RETURN_VIEWS = ['open', 'done', 'cancelled'] as const;
export type ReturnView = (typeof RETURN_VIEWS)[number];

/** The leftover stock list's sections. */
export const SURPLUS_VIEWS = ['available', 'held', 'reused', 'scrapped'] as const;

/** A return's sheet. */
export function returnHref(id: string): Route {
  return `/inventory/returns/${id}` as Route;
}

/** A new customer return from a delivered dispatch. */
export function customerReturnHref(entityId: number, dispatchId: string): Route {
  return `/inventory/returns/new?company=${String(entityId)}&dispatch=${dispatchId}` as Route;
}

/** A new supplier return from a posted receipt. */
export function supplierReturnHref(entityId: number, receiptId: string): Route {
  return `/inventory/returns/new?company=${String(entityId)}&receipt=${receiptId}` as Route;
}

/** Leftovers logged from a delivered dispatch. */
export function logLeftoversHref(entityId: number, dispatchId: string): Route {
  return `/inventory/surplus/log?company=${String(entityId)}&dispatch=${dispatchId}` as Route;
}

/** What a person may do with a return in its state. */
export interface ReturnActions {
  receive: boolean;
  send: boolean;
  dispose: boolean;
  cancel: boolean;
}

/**
 * The moves of the return machine the person may make now: a customer return is received and its
 * lines decided with `inventory.stock.adjust` and `inventory.warranty.write` (`can.customer`), a
 * supplier return is sent with `procurement.grn.write` and `procurement.po.write` (`can.supplier`);
 * either is cancelled while a draft with its kind's grants.
 */
export function returnActions(
  ret: { kind: 'customer' | 'supplier'; state: ReturnStateView },
  can: { customer: boolean; supplier: boolean },
): ReturnActions {
  const allowed = ret.kind === 'customer' ? can.customer : can.supplier;
  return {
    receive: allowed && ret.kind === 'customer' && ret.state === 'draft',
    send: allowed && ret.kind === 'supplier' && ret.state === 'draft',
    dispose: allowed && ret.kind === 'customer' && ret.state === 'received',
    cancel: allowed && ret.state === 'draft',
  };
}

/** What is still to decide on a received line. */
export function undecided(line: {
  qty: string;
  qtyToStorage: string;
  qtyToSurplus: string;
  qtyScrapped: string;
}): number {
  return (
    Number(line.qty) -
    Number(line.qtyToStorage) -
    Number(line.qtyToSurplus) -
    Number(line.qtyScrapped)
  );
}

/** A typed quantity as the commands take it, or undefined when it is not a quantity. */
export function typedQty(value: string): string | undefined {
  const v = value.trim();
  return /^\d{1,9}(\.\d{1,3})?$/.test(v) && Number(v) > 0 ? v : undefined;
}
