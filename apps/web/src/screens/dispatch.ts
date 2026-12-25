// What the dispatch screens work out from the DTOs they are given (docs/03-roadmap-appendix/
// phase3.md §8.1). Nothing here computes a value: a dispatch's value arrives as the domain set it.
// Hiding a button is a courtesy: every command checks again, and row security decides the rows.

import type { StatusTone } from '@shakti/ui';
import type { Route } from 'next';
import type { DISPATCH_STATES } from './contract-values';

export type DispatchStateView = (typeof DISPATCH_STATES)[number];

/** The badge tone of each state. */
export const DISPATCH_STATE_TONE: Record<DispatchStateView, StatusTone> = {
  draft: 'neutral',
  ready: 'info',
  in_transit: 'accent',
  delivered: 'success',
  cancelled: 'danger',
};

/** The list's sections, in the order its tabs show them. */
export const DISPATCH_VIEWS = ['to_pick', 'ready', 'in_transit', 'delivered_today'] as const;
export type DispatchView = (typeof DISPATCH_VIEWS)[number];

/** A dispatch's sheet. */
export function dispatchHref(id: string): Route {
  return `/inventory/dispatch/${id}` as Route;
}

/** A dispatch's picking screen. */
export function pickHref(id: string): Route {
  return `/inventory/dispatch/${id}/pick` as Route;
}

/** What a person may do with a dispatch in its state. */
export interface DispatchActions {
  pick: boolean;
  ready: boolean;
  eway: boolean;
  depart: boolean;
  deliver: boolean;
  cancel: boolean;
  labels: boolean;
}

/**
 * The moves of the dispatch machine the person may make now: picking, readying, departing,
 * delivering and cancelling with `inventory.dispatch.write`, recording an e-way bill with
 * `inventory.eway.write` (Accounts or the Inventory Manager), each in the states the machine has;
 * and printing its packages' labels with `inventory.stock.move`, as every other label. Mark ready
 * waits for something picked, and Send off for nothing to hold the dispatch: the sheet says what is
 * missing in their place, and the commands check both again.
 */
export function dispatchActions(
  state: DispatchStateView,
  can: { dispatch: boolean; eway: boolean; labels: boolean },
  now: { picked: boolean; held: boolean },
): DispatchActions {
  return {
    pick: can.dispatch && state === 'draft',
    ready: can.dispatch && state === 'draft' && now.picked,
    eway: can.eway && (state === 'draft' || state === 'ready' || state === 'in_transit'),
    depart: can.dispatch && state === 'ready' && !now.held,
    deliver: can.dispatch && state === 'in_transit',
    cancel: can.dispatch && (state === 'draft' || state === 'ready'),
    // Packed, and not yet there: a label is stuck on before it leaves, or put back on the way.
    labels: can.labels && (state === 'ready' || state === 'in_transit'),
  };
}

/** A stored quantity as people read it: `5.000` is `5`, `2.500` is `2.5`. */
export function plainQty(qty: string): string {
  return qty.includes('.') ? qty.replace(/\.?0+$/, '') : qty;
}

/** Whether a line is picked whole. */
export function linePicked(line: { qty: string; qtyPicked: string }): boolean {
  return Number(line.qtyPicked) >= Number(line.qty);
}

/** How a lapsing e-way bill reads: lapsed, or lapsing at a time. */
export function ewayLapsed(validUntil: string, now: Date): boolean {
  return new Date(validUntil).getTime() <= now.getTime();
}
