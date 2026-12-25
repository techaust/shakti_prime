// What the dispatch screens work out from the DTOs they are given (docs/03-roadmap-appendix/
// phase3.md §8.1). Nothing here computes a value: a dispatch's value arrives as the domain set it.
// Hiding a button is a courtesy: every command checks again, and row security decides the rows.

import type { StatusTone } from '@shakti/ui';
import { numberProblem } from '@shakti/ui/number-value';
import type { Route } from 'next';
import type { DISPATCH_STATES } from './contract-values';
import { partOfPiece } from './whole-pieces';
import { istDay } from './ist';

export type DispatchStateView = (typeof DISPATCH_STATES)[number];

/** The badge tone of each state. */
export const DISPATCH_STATE_TONE: Record<DispatchStateView, StatusTone> = {
  draft: 'neutral',
  ready: 'info',
  in_transit: 'accent',
  delivered: 'success',
  cancelled: 'danger',
};

/** The list's tabs, in their order. */
export const DISPATCH_TABS = ['to_do', 'on_the_road', 'delivered'] as const;
export type DispatchTab = (typeof DISPATCH_TABS)[number];

/** What the address asks the list for. */
export interface DispatchListAsk {
  view: DispatchTab;
  /**
   * Only what is to be picked, or only what is ready, on *To do*; only what has an e-way bill that
   * runs out, *On the road*.
   */
  kind?: 'to_pick' | 'ready' | 'bill_ends';
}

/** The list's tab and kind of work from its address. */
export function dispatchAsk(
  view: string | string[] | undefined,
  kind: string | string[] | undefined,
): DispatchListAsk {
  if (view === 'on_the_road') return kind === 'bill_ends' ? { view, kind } : { view };
  if (view === 'delivered') return { view };
  return kind === 'to_pick' || kind === 'ready' ? { view: 'to_do', kind } : { view: 'to_do' };
}

/**
 * What the four sections the list had before are today, for notices, bookmarks and the overview's
 * figures, which link to them: each opens exactly what it named. Undefined for any other address.
 */
export function formerSection(
  view: string | string[] | undefined,
): { view: DispatchTab; kind?: 'to_pick' | 'ready'; since?: DeliveredSince } | undefined {
  switch (view) {
    case 'to_pick':
    case 'ready':
      return { view: 'to_do', kind: view };
    case 'in_transit':
      return { view: 'on_the_road' };
    case 'delivered_today':
      return { view: 'delivered', since: 'today' };
    default:
      return undefined;
  }
}

/** How far back *Delivered* looks, by the choices of its filter. */
export const DELIVERED_SINCE = { today: 0, week: 6, month: 29 } as const;
export type DeliveredSince = keyof typeof DELIVERED_SINCE;

/** The first day in India of a choice of `DELIVERED_SINCE`. */
export function deliveredFrom(since: DeliveredSince, now: Date): string {
  return istDay(new Date(now.getTime() - DELIVERED_SINCE[since] * 86_400_000));
}

/** A dispatch's sheet. */
export function dispatchHref(id: string): Route {
  return `/inventory/dispatch/${id}` as Route;
}

/** The forms a dispatch's page opens by its address, for the buttons of the list. */
export const DISPATCH_ACTS = ['ready', 'eway', 'depart', 'deliver'] as const;
export type DispatchAct = (typeof DISPATCH_ACTS)[number];

/** A dispatch's page with one of its forms open. */
export function dispatchActHref(id: string, act: DispatchAct): Route {
  return `/inventory/dispatch/${id}?act=${act}` as Route;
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

/** A quantity with the ledger's three decimals, as every stock command takes it. */
export const stockQty = (value: number): string => value.toFixed(3);

/** A stored quantity as people read it: `5.000` is `5`, `2.500` is `2.5`. */
export function plainQty(qty: string): string {
  return qty.includes('.') ? qty.replace(/\.?0+$/, '') : qty;
}

/**
 * Why the quantity typed on the picking screen cannot be taken from a line that has `left` left, or
 * undefined when it can. The command refuses the same: a part of a piece only when it is not all
 * that is left, which an order made before pieces were checked may hold.
 */
export function pickProblem(
  qty: number | null,
  left: number,
  unit: string,
): 'missing' | 'more' | 'whole' | 'decimals' | undefined {
  if (qty === null || qty <= 0) return 'missing';
  const problem = numberProblem(qty, { max: left, decimals: 3 });
  if (problem === 'more' || problem === 'decimals') return problem;
  return qty !== left && partOfPiece(unit, qty) ? 'whole' : undefined;
}

/** Whether a line is picked whole. */
export function linePicked(line: { qty: string; qtyPicked: string }): boolean {
  return Number(line.qtyPicked) >= Number(line.qty);
}

/** How a lapsing e-way bill reads: lapsed, or lapsing at a time. */
export function ewayLapsed(validUntil: string, now: Date): boolean {
  return new Date(validUntil).getTime() <= now.getTime();
}
