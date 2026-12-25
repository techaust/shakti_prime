// The sums of a quantity on a purchase order and its receipts, exact to three decimals. Apart from
// the rest of `purchase-orders.ts`, so that receiving on a phone fetches only these.

import type { ItemUnit } from '@shakti/contracts';

/** A stored quantity as people read it: `5.000` is `5`, `2.500` is `2.5`. */
export function plainQty(qty: string): string {
  return qty.includes('.') ? qty.replace(/\.?0+$/, '') : qty;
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

/** Whether an item is counted piece by piece, so that nobody is asked to write a part of one. */
export const byThePiece = (unit: ItemUnit | undefined): boolean => unit === 'nos' || unit === 'set';
