// What the purchase order and goods receipt screens work out from the DTOs they are given
// (docs/03-roadmap-appendix/phase3.md §7.2). Nothing here computes a price, a tax or a total: the
// amounts arrive computed by the tax engine (`getPurchaseOrder`), and are only placed and formatted.

import type { StatusTone } from '@shakti/ui';
import type {
  PurchaseOrderApprovalHold,
  PurchaseOrderDto,
  PurchaseOrderState,
  PurchaseOrderWithRatesDto,
} from '@shakti/contracts';
import type { Route } from 'next';
import { PURCHASE_ORDER_PRINTED_STATES } from './contract-values';

/** Buying › Purchase orders. */
export const PURCHASES_PATH = '/procurement/orders' as Route;

/** An order's page; `edit` and `receive` are pages under it, `send` its question already open. */
export function purchaseHref(id: string, to?: 'edit' | 'receive' | 'send'): Route {
  const page = `/procurement/orders/${id}`;
  return (to === undefined ? page : to === 'send' ? `${page}?ask=send` : `${page}/${to}`) as Route;
}

/** Whether the order arrived with its rates (a holder of `procurement.rate.read`). */
export function hasRates(
  order: PurchaseOrderDto | PurchaseOrderWithRatesDto,
): order is PurchaseOrderWithRatesDto {
  return 'totals' in order;
}

/** The days from one calendar day to another (`YYYY-MM-DD`). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** The badge tone of each state. */
export const ORDER_STATE_TONE: Record<PurchaseOrderState, StatusTone> = {
  draft: 'warning',
  approved: 'info',
  sent: 'info',
  partially_received: 'info',
  received: 'success',
  closed: 'neutral',
  cancelled: 'neutral',
};

/** A stored quantity as people read it: `5.000` is `5`, `2.500` is `2.5`. */
export function plainQty(qty: string): string {
  return qty.includes('.') ? qty.replace(/\.?0+$/, '') : qty;
}

const PRINTED: ReadonlySet<PurchaseOrderState> = new Set(PURCHASE_ORDER_PRINTED_STATES);

/**
 * Whether an order in `state`, approved at `approvedAt` (or never), prints: never a draft, and
 * never an order cancelled before it was approved, so no unapproved order reaches a vendor. The
 * browser's copy of `purchaseOrderPdfVersion` (the contracts), which a test holds to it.
 */
export function purchaseOrderPrints(state: PurchaseOrderState, approvedAt: string | null): boolean {
  return approvedAt !== null && PRINTED.has(state);
}

/** What a person may do with an order in its state, given what they hold. */
export interface OrderPowers {
  canWrite: boolean;
  canApprove: boolean;
  canReceive: boolean;
  /** Reads supplier rates (`procurement.rate.read`): the PDF prints them, so only such a reader opens it. */
  readsRates: boolean;
}

export interface OrderActions {
  edit: boolean;
  approve: boolean;
  send: boolean;
  receive: boolean;
  cancel: boolean;
  close: boolean;
  /** Download PDF: only where it prints (`purchaseOrderPrints`), for a reader of rates. */
  pdf: boolean;
}

/**
 * The actions the order sheet offers: each also checked again by its command. Approve is offered
 * only when `holds` (the approval's own refusals) was answered and names nothing; it is undefined
 * for a reader of the order without its rates, who could be told no total.
 */
export function orderActions(
  state: PurchaseOrderState,
  powers: OrderPowers,
  approvedAt: string | null = null,
  holds?: readonly PurchaseOrderApprovalHold[],
): OrderActions {
  return {
    pdf: purchaseOrderPrints(state, approvedAt) && powers.readsRates,
    edit: state === 'draft' && powers.canWrite,
    approve: state === 'draft' && powers.canApprove && holds?.length === 0,
    send: state === 'approved' && powers.canWrite,
    receive: (state === 'sent' || state === 'partially_received') && powers.canReceive,
    cancel: (state === 'draft' || state === 'approved' || state === 'sent') && powers.canWrite,
    close: (state === 'partially_received' || state === 'received') && powers.canWrite,
  };
}

/** A sentence on what a draft's approval needs, by its key under `procurement.orderActions`. */
export type ApprovalNote = 'needsRates' | 'needsOther' | 'needsExecutive' | 'needsApprover';

/**
 * What the sheet of a draft says about its approval to a person not offered Approve: what is
 * missing, and who can approve it. The approval's limit is the reader's own, so only an approver
 * is told of it; a writer who approves nothing is told that someone else does.
 */
export function approvalNotes(
  state: PurchaseOrderState,
  powers: Pick<OrderPowers, 'canWrite' | 'canApprove'>,
  holds: readonly PurchaseOrderApprovalHold[] | undefined,
): ApprovalNote[] {
  if (state !== 'draft') return [];
  if (!powers.canApprove || holds === undefined) return powers.canWrite ? ['needsApprover'] : [];
  const notes: ApprovalNote[] = [];
  if (holds.includes('po_lines_incomplete')) notes.push('needsRates');
  // Above the limit only an Executive approves, whoever drafted it.
  if (holds.includes('po_approval_limit')) notes.push('needsExecutive');
  else if (holds.includes('po_self_approval')) notes.push('needsOther');
  return notes;
}

const THOUSANDTHS = /^(\d{1,9})(?:\.(\d{1,3}))?$/;

function milli(value: string): bigint | undefined {
  const match = THOUSANDTHS.exec(value.trim());
  if (match === null) return undefined;
  const [, whole = '0', part = ''] = match;
  return BigInt(whole) * 1000n + BigInt(part.padEnd(3, '0'));
}

/**
 * The stock units a typed quantity of purchase units comes to, for the count of serials to scan:
 * a whole number, or undefined when the quantity is not one or does not make whole units.
 */
export function unitsToScan(typedQty: string, unitFactor: string): number | undefined {
  const qty = milli(typedQty);
  const factor = milli(unitFactor);
  if (qty === undefined || factor === undefined || qty <= 0n) return undefined;
  const product = qty * factor; // in millionths
  return product % 1_000_000n === 0n ? Number(product / 1_000_000n) : undefined;
}

function qtyText(value: bigint): string {
  return plainQty(`${(value / 1000n).toString()}.${(value % 1000n).toString().padStart(3, '0')}`);
}

/** What is still to come on a line, in purchase units, as a quantity string. */
export function outstanding(qty: string, received: string): string {
  const left = (milli(qty) ?? 0n) - (milli(received) ?? 0n);
  return qtyText(left > 0n ? left : 0n);
}

/** A typed count against what was expected: the same, or short or over by how much. */
export type QtyGap = { kind: 'same' } | { kind: 'short' | 'over'; by: string };

/** Compares a typed quantity with the one expected; undefined when it is not a quantity. */
export function compareQty(typed: string, expected: string): QtyGap | undefined {
  const came = milli(typed);
  const due = milli(expected);
  if (came === undefined || due === undefined) return undefined;
  if (came === due) return { kind: 'same' };
  return came < due
    ? { kind: 'short', by: qtyText(due - came) }
    : { kind: 'over', by: qtyText(came - due) };
}
