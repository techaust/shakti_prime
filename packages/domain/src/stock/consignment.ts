import { DomainError, type Money } from '@shakti/contracts';
import { divideHalfUp, moneyFromPaise, toPaise, toScaled } from '../money/paise';

/**
 * What the goods on a delivery challan are worth (docs/03-roadmap-appendix/phase3.md §8.1): the
 * order line's own total with GST, shared among the parts of a kit by their prices on the list the
 * order was sold from, as they were when it was made. This is the one owner of that sum: *Mark
 * ready* asks it, and whoever values goods that came back. Whole paise throughout.
 *
 * - The parts of a line add up to the line. Each part's share is rounded to the paisa, and what the
 *   rounding leaves goes to the part with the greatest share (the first of equals, by item id).
 * - The pieces of a part add up to the part. A dispatch is worth all that has gone out with it, less
 *   what the pieces before it were given, so the last piece takes the paisa, in any order of
 *   sending, after a cancelled dispatch and after a return alike.
 * - A kit with a part that had no price is shared by nobody: each of its parts goes at the worth of
 *   the whole kits it can belong to, so the e-way bill is asked for by the whole kit.
 */

/** Decimals of a stock quantity. */
const QTY = 3;

/** What one earlier dispatch, still standing, carried of a part. */
export interface SentPart {
  qtyPicked: string;
  /** What of it came back. */
  qtyReturned: string;
  /** What it was valued at; null for a part of a kit valued as a whole. */
  value: Money | null;
}

/** One item an order line needs: the item itself, or a part of its kit. */
export interface ConsignmentPart {
  itemId: string;
  /** What the whole line needs of it. */
  qtyNeeded: string;
  /** Its price on the order's list when the order was made; null when it had none. */
  unitPrice: Money | null;
  /** What this dispatch carries of it. */
  picked: string;
  /** Every other dispatch that is ready, on the road or delivered. */
  before: readonly SentPart[];
}

export interface ConsignmentLine {
  /** Items or kits on the line, and its total with GST as the order holds it. */
  qty: string;
  total: Money;
  parts: readonly ConsignmentPart[];
}

/** What a part this dispatch carries goes at: a value of its own, or the whole kit's. */
export type PartShare = { itemId: string } & (
  | { value: Money; kitValue: null }
  | { value: null; kitValue: Money }
);

const priced = (part: ConsignmentPart): boolean =>
  part.unitPrice !== null && toPaise(part.unitPrice) > 0n;

/** Each part's share of the line's total, in paise: the shares add up to it exactly. */
function shareOut(total: bigint, weights: readonly bigint[]): bigint[] {
  const all = weights.reduce((sum, w) => sum + w, 0n);
  const greatest = weights.reduce((best, w, i) => (w > (weights[best] ?? 0n) ? i : best), 0);
  const others = (share: (weight: bigint) => bigint) =>
    weights.map((w, i) => (i === greatest ? 0n : share(w)));
  const left = (shares: readonly bigint[]) => shares.reduce((rest, s) => rest - s, total);
  let shares = others((w) => divideHalfUp(total * w, all));
  // A line of a few paise among many parts: rounding up would give out more than there is.
  if (left(shares) < 0n) shares = others((w) => (total * w) / all);
  const rest = left(shares);
  return shares.map((s, i) => (i === greatest ? rest : s));
}

/** What `qty` more pieces of a dispatched part are worth when they come back, after `qtyReturned`. */
export function returnedValue(sent: SentPart & { value: Money }, qty: string): Money {
  const back = toScaled(sent.qtyReturned, QTY);
  return moneyFromPaise(returnedPaise(sent, back + toScaled(qty, QTY)) - returnedPaise(sent, back));
}

/** What the first `back` pieces returned take off a dispatched part's value. */
function returnedPaise(sent: SentPart & { value: Money }, back: bigint): bigint {
  const picked = toScaled(sent.qtyPicked, QTY);
  if (back > picked) throw new DomainError('internal', 'more came back than was sent');
  return back === 0n ? 0n : divideHalfUp(toPaise(sent.value) * back, picked);
}

/** What the pieces a part carries now are worth of its share, after all that went before. */
function partValue(share: bigint, part: ConsignmentPart): bigint {
  const needed = toScaled(part.qtyNeeded, QTY);
  let out = toScaled(part.picked, QTY);
  let given = 0n;
  for (const sent of part.before) {
    const back = toScaled(sent.qtyReturned, QTY);
    out += toScaled(sent.qtyPicked, QTY) - back;
    if (sent.value !== null) {
      given += toPaise(sent.value) - returnedPaise({ ...sent, value: sent.value }, back);
    }
  }
  const reached = out >= needed ? share : divideHalfUp(share * out, needed);
  // After a cancelled dispatch a paisa may already stand with the others: the next piece takes it.
  return reached > given ? reached - given : 0n;
}

/** The worth of the whole kits the picked parts can belong to: never less than what is carried. */
function wholeKits(line: ConsignmentLine): bigint {
  const lineQty = toScaled(line.qty, QTY);
  const unit = 10n ** BigInt(QTY);
  const kits = line.parts.reduce((most, part) => {
    // Kits this part belongs to, rounded up to a whole one.
    const over = toScaled(part.qtyNeeded, QTY) * unit;
    const touched = (toScaled(part.picked, QTY) * lineQty + over - 1n) / over;
    return touched > most ? touched : most;
  }, 0n);
  const qty = kits * unit;
  const total = toPaise(line.total);
  return qty >= lineQty ? total : divideHalfUp(total * qty, lineQty);
}

/** What each part of an order line that this dispatch carries goes at, in the order given. */
export function consignmentShares(line: ConsignmentLine): PartShare[] {
  const carried = (part: ConsignmentPart) => toScaled(part.picked, QTY) > 0n;
  const { parts } = line;
  // An item alone is the whole of its line, whatever its price is today.
  if (parts.length > 1 && !parts.every(priced)) {
    const kitValue = moneyFromPaise(wholeKits(line));
    return parts.filter(carried).map(({ itemId }) => ({ itemId, value: null, kitValue }));
  }
  const order = [...parts].sort((a, b) => (a.itemId < b.itemId ? -1 : 1));
  const shares = shareOut(
    toPaise(line.total),
    order.map((part) =>
      parts.length === 1 ? 1n : toPaise(part.unitPrice ?? '0.00') * toScaled(part.qtyNeeded, QTY),
    ),
  );
  const shareOf = new Map(order.map((part, i) => [part.itemId, shares[i] ?? 0n]));
  return parts.filter(carried).map((part) => ({
    itemId: part.itemId,
    value: moneyFromPaise(partValue(shareOf.get(part.itemId) ?? 0n, part)),
    kitValue: null,
  }));
}

/**
 * What a whole dispatch is worth, for its challan and the e-way bill: each part's own value, and
 * once for a kit whose parts have none.
 */
export function consignmentValue(lines: readonly (readonly PartShare[])[]): Money {
  return moneyFromPaise(
    lines.reduce(
      (sum, shares) =>
        shares.reduce((s, share) => s + (share.value === null ? 0n : toPaise(share.value)), sum) +
        toPaise(shares.find((share) => share.kitValue !== null)?.kitValue ?? '0.00'),
      0n,
    ),
  );
}
