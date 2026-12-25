// A purchase order as its form keeps it while a person writes (docs/03-roadmap-appendix/phase3.md
// §7.2): the lines, the rate each box shows and what it sends, and what is still missing. No amount
// and no tax is worked out here; the server does both when the draft is saved.
import type {
  ItemUnit,
  ItemVendorDto,
  PurchaseOrderLineInput,
  VendorQuoteDto,
} from '@shakti/contracts';
import { quantityFromTyped } from './typed-quantity';
import { rateFromTyped } from './typed-rate';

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

/**
 * The quotes a line may take: in force today, the company's own before the group's, the lowest rate
 * first. The first is the one offered.
 */
export function quotesFor(
  quotes: readonly VendorQuoteDto[],
  itemId: string,
  entityId: number | undefined,
): QuotedRate[] {
  if (entityId === undefined) return [];
  return quotes
    .filter(
      (q) =>
        q.itemId === itemId &&
        q.status === 'live' &&
        (q.entityId === entityId || q.entityId === null),
    )
    .toSorted(
      (a, b) =>
        Number(a.entityId === null) - Number(b.entityId === null) ||
        Number(a.rate) - Number(b.rate),
    )
    .map((q) => ({ id: q.id, rate: plainNumber(q.rate), validUntil: q.validUntil }));
}

/** What a line's rate box shows: what was typed, else the quote that was taken, else the draft's rate. */
export const shownRate = (line: DraftLine): string =>
  line.typedRate ?? line.taken?.rate ?? line.savedRate ?? '';

/**
 * A line as the commands take it. A rate a person typed is sent as they typed it, also when it is the
 * quote's; a quote they took goes by its id, so the order keeps which one it came from and nobody is
 * given the rate of another. One nobody touched stays as the draft has it; an emptied box takes the
 * rate off. Whoever enters no rates sends none.
 */
function lineToSend(line: DraftLine, canRate: boolean): PurchaseOrderLineInput {
  const sent = { itemId: line.itemId, qty: quantityFromTyped(line.qty) ?? line.qty };
  if (!canRate) return sent;
  if (line.typedRate === undefined) {
    return line.taken === undefined ? sent : { ...sent, quoteId: line.taken.id };
  }
  const rate = rateFromTyped(line.typedRate);
  if (rate === undefined) return line.savedRate === undefined ? sent : { ...sent, rate: null };
  return { ...sent, rate };
}

export function linesToSend(
  lines: readonly DraftLine[],
  canRate: boolean,
): PurchaseOrderLineInput[] {
  return lines.map((line) => lineToSend(line, canRate));
}

/** What is wrong in a line, for the box it is wrong in. */
export function lineProblems(
  line: DraftLine,
  canRate: boolean,
  /** What the line may take now; one that was taken and is not among them has gone. */
  quotes: readonly QuotedRate[],
): { qty?: 'qtyMissing' | 'qtyWrong'; rate?: 'rateWrong' | 'quoteGone' } {
  const typed = line.typedRate?.trim() ?? '';
  const { taken } = line;
  return {
    ...(line.qty.trim() === ''
      ? { qty: 'qtyMissing' as const }
      : quantityFromTyped(line.qty) === undefined
        ? { qty: 'qtyWrong' as const }
        : {}),
    ...(canRate && typed !== '' && rateFromTyped(typed) === undefined
      ? { rate: 'rateWrong' as const }
      : taken !== undefined && !quotes.some((quote) => quote.id === taken.id)
        ? { rate: 'quoteGone' as const }
        : {}),
  };
}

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
