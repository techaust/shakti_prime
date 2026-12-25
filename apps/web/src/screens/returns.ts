// What the returns and leftover stock screens work out from the DTOs they are given
// (docs/03-roadmap-appendix/phase3.md §9.1). Nothing here computes a value or a cost. Hiding a
// button is a courtesy: every command checks again, and row security decides the rows.

import { withoutCommas } from '@shakti/ui/commas';
import { numberProblem } from '@shakti/ui/number-value';
import type { Route } from 'next';
import type { RETURN_STATES } from './contract-values';

export type ReturnStateView = (typeof RETURN_STATES)[number];

export const RETURNS_PATH = '/inventory/returns';
export const RETURN_NEW_PATH = '/inventory/returns/new';
export const LEFTOVERS_LOG_PATH = '/inventory/surplus/log';

/** The tabs of Returns and leftovers, in their order. */
export const RETURN_TABS = ['to_do', 'leftovers', 'finished'] as const;
export type ReturnTab = (typeof RETURN_TABS)[number];

/** The words for what is wrong with a typed quantity, in the forms that ask for one. */
export const QTY_WORDS = { no_number: 'noNumber', over: 'over', decimals: 'decimals' } as const;

/** What the address asks Returns and leftovers for. */
export interface ReturnsAsk {
  view: ReturnTab;
  /** From customers or to vendors alone, on a tab of returns. */
  kind?: 'customer' | 'supplier';
  /** One state of the tab's returns, or of the leftovers. */
  state?: string;
}

const TAB_STATES: Record<ReturnTab, readonly string[]> = {
  to_do: ['draft', 'received'],
  leftovers: ['held', 'reused', 'scrapped'],
  finished: ['closed', 'sent', 'cancelled'],
};

/** The tab and the choices of an address. */
export function returnsAsk(query: {
  view?: string | string[] | undefined;
  kind?: string | string[] | undefined;
  state?: string | string[] | undefined;
}): ReturnsAsk {
  const view = RETURN_TABS.find((tab) => tab === query.view) ?? 'to_do';
  const state =
    typeof query.state === 'string' && TAB_STATES[view].includes(query.state)
      ? query.state
      : undefined;
  const kind =
    view !== 'leftovers' && (query.kind === 'customer' || query.kind === 'supplier')
      ? query.kind
      : undefined;
  return {
    view,
    ...(kind === undefined ? {} : { kind }),
    ...(state === undefined ? {} : { state }),
  };
}

/**
 * What the three sections the list had before are today, for bookmarks and links: *To do* holds the
 * open returns, *Finished* the rest. Undefined for any other address.
 */
export function formerReturns(
  view: string | string[] | undefined,
): { view: ReturnTab; state?: string } | undefined {
  switch (view) {
    case 'open':
      return { view: 'to_do' };
    case 'done':
      return { view: 'finished' };
    case 'cancelled':
      return { view: 'finished', state: 'cancelled' };
    default:
      return undefined;
  }
}

/** The leftovers' tab for an address of the list of leftover stock there was before. */
export function formerLeftovers(view: string | string[] | undefined): {
  view: ReturnTab;
  state?: string;
} {
  return typeof view === 'string' && TAB_STATES.leftovers.includes(view)
    ? { view: 'leftovers', state: view }
    : { view: 'leftovers' };
}

/** A return's sheet. */
export function returnHref(id: string): Route {
  return `/inventory/returns/${id}` as Route;
}

/** A new customer return from a delivered dispatch. */
export function customerReturnHref(entityId: number, dispatchId: string): Route {
  return `${RETURN_NEW_PATH}?company=${String(entityId)}&dispatch=${dispatchId}` as Route;
}

/** A new supplier return from a posted receipt. */
export function supplierReturnHref(entityId: number, receiptId: string): Route {
  return `${RETURN_NEW_PATH}?company=${String(entityId)}&receipt=${receiptId}` as Route;
}

/** Leftovers logged from a delivered dispatch. */
export function logLeftoversHref(entityId: number, dispatchId: string): Route {
  return `${LEFTOVERS_LOG_PATH}?company=${String(entityId)}&dispatch=${dispatchId}` as Route;
}

/** The forms a return's page opens by its address, for the buttons of the list. */
export const RETURN_ACTS = ['receive', 'send'] as const;
export type ReturnAct = (typeof RETURN_ACTS)[number];

/** A return's page with one of its forms open. */
export function returnActHref(id: string, act: ReturnAct): Route {
  return `/inventory/returns/${id}?act=${act}` as Route;
}

/** What a person may do with a return in its state. */
export interface ReturnActions {
  receive: boolean;
  send: boolean;
  dispose: boolean;
  /** Putting right whether an item is sent again or credited. */
  answer: boolean;
  cancel: boolean;
}

/**
 * The moves of the return machine the person may make now: a customer return is received and its
 * lines decided and answered with `inventory.stock.adjust` and `inventory.warranty.write` (`can.customer`), a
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
    answer:
      allowed && ret.kind === 'customer' && (ret.state === 'received' || ret.state === 'closed'),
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
  const left =
    Number(line.qty) -
    Number(line.qtyToStorage) -
    Number(line.qtyToSurplus) -
    Number(line.qtyScrapped);
  // To the thousandth, as stock is counted: the difference of two decimals may not be one.
  return Number(left.toFixed(3));
}

/** A quantity as the commands take it: `3.000` for 3. */
export const stockQty = (value: number): string => value.toFixed(3);

/** A line of the form that says what comes back. */
export interface SourceLine {
  /** The delivery's or the receipt's line; for leftovers, the item. */
  id: string;
  itemName: string;
  sku: string;
  tracked: boolean;
  available: string;
  serials: string[];
  binId: string | null;
}

/**
 * The lines the form shows: those of the delivery or the receipt; for leftovers, one for each item,
 * since a kit's part and the item beside it are the same leftover.
 */
export function sourceLines(
  source: {
    lines: readonly (Omit<SourceLine, 'id'> & { sourceLineId: string; itemId: string })[];
  },
  byItem: boolean,
): SourceLine[] {
  const lines = new Map<string, SourceLine>();
  for (const { sourceLineId, itemId, ...line } of source.lines) {
    const id = byItem ? itemId : sourceLineId;
    const { itemName, sku, tracked, available, serials, binId } = line;
    const before = lines.get(id);
    lines.set(id, {
      id,
      itemName,
      sku,
      tracked,
      available:
        before === undefined ? available : stockQty(Number(before.available) + Number(available)),
      serials: [...(before?.serials ?? []), ...serials],
      binId,
    });
  }
  return [...lines.values()];
}

/** What is typed of a line against what the line allows: nothing, a quantity, or what is wrong. */
export function lineQty(
  typed: string,
  most: string,
):
  | { kind: 'none' }
  | { kind: 'qty'; qty: string }
  | { kind: 'wrong'; why: 'no_number' | 'over' | 'decimals' } {
  if (typed.trim() === '') return { kind: 'none' };
  const text = withoutCommas(typed) ?? '';
  if (!/^\d{1,9}(\.\d+)?$/.test(text)) return { kind: 'wrong', why: 'no_number' };
  const qty = Number(text);
  if (qty === 0) return { kind: 'none' };
  const problem = numberProblem(qty, { max: Number(most), decimals: 3 });
  if (problem === undefined) return { kind: 'qty', qty: String(qty) };
  return { kind: 'wrong', why: problem === 'decimals' ? 'decimals' : 'over' };
}

/**
 * The bin a returned item goes back to: the hub's storage bin that holds most of it, or the only
 * one there is; undefined when the person has to say.
 */
export function usualBin(
  bins: readonly { id: string }[],
  balances: readonly { binId: string; onHand: string }[],
): string | undefined {
  const held = balances
    .filter((row) => bins.some((bin) => bin.id === row.binId) && Number(row.onHand) > 0)
    .sort((a, b) => Number(b.onHand) - Number(a.onHand));
  return held[0]?.binId ?? (bins.length === 1 ? bins[0]?.id : undefined);
}
