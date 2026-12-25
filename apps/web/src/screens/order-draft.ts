// A purchase order as its form keeps it while a person writes (docs/03-roadmap-appendix/phase3.md
// §7.2): the lines, the rate each box shows, and how many are not as they were. What is wrong in
// a line and what it sends is in order-line-rules.ts, which comes with the lines' own part.
import type { ItemUnit, ItemVendorDto } from '@shakti/contracts';

/** A line as the form keeps it. */
export interface DraftLine {
  itemId: string;
  name: string;
  sku: string;
  /** The unit it is bought in, which its quantity and its rate are in. */
  unit: ItemUnit;
  qty: string;
  /** What the person typed as the rate; undefined while they have typed none. */
  typedRate?: string | undefined;
  /** The vendor's quote the person took, while they have typed no rate over it. */
  taken?: QuotedRate | undefined;
  /** The rate the saved draft has. */
  savedRate?: string | undefined;
}

/** What a vendor's quote says of an item's rate. */
export interface QuotedRate {
  id: string;
  rate: string;
  validUntil: string;
}

/** A stored quantity or rate as a box holds it: no zeros after its last figure. */
export const plainNumber = (stored: string): string =>
  stored.includes('.') ? stored.replace(/\.?0+$/, '') : stored;

/** What a line's rate box shows: what was typed, else the quote that was taken, else the draft's rate. */
export const shownRate = (line: DraftLine): string =>
  line.typedRate ?? line.taken?.rate ?? line.savedRate ?? '';

/** How many lines are not as they were when the form opened: added, taken off or changed. */
export function changedLines(before: readonly DraftLine[], now: readonly DraftLine[]): number {
  const was = new Map(before.map((line) => [line.itemId, line]));
  const kept = now.filter((line) => was.has(line.itemId)).length;
  const changed = now.filter((line) => {
    const old = was.get(line.itemId);
    return line.qty !== old?.qty || shownRate(line) !== (old.savedRate ?? '');
  }).length;
  return changed + before.length - kept;
}

/** A line of a saved draft, as its form starts. */
export function savedLine(
  line: { itemId: string; itemName: string; sku: string; purchaseUnit: ItemUnit; qty: string },
  rate: string | null | undefined,
): DraftLine {
  return {
    itemId: line.itemId,
    name: line.itemName,
    sku: line.sku,
    unit: line.purchaseUnit,
    qty: plainNumber(line.qty),
    savedRate: rate == null ? undefined : plainNumber(rate),
  };
}

/** A line of an item just put on, its quantity still to be typed. */
export const itemLine = (item: ItemVendorDto): DraftLine => ({
  itemId: item.itemId,
  name: item.itemName,
  sku: item.sku,
  unit: item.unit,
  qty: '',
});

/** A line's boxes, named by its item so that a wrong one can take the focus. */
export const lineBox = (kind: 'qty' | 'rate', itemId: string) => `line-${kind}-${itemId}`;
