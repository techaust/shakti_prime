// A purchase order as its form keeps it while a person writes (docs/03-roadmap-appendix/phase3.md
// §7.2): the lines, the rate each box shows and what it sends, and what is still missing. No amount
// and no tax is worked out here; the server does both when the draft is saved.
import type { ItemUnit, PurchaseOrderLineInput, VendorQuoteDto } from '@shakti/contracts';
import { quantityFromTyped } from './inventory';
import { rateFromTyped } from './procurement';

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
  /** The rate the saved draft has. */
  savedRate?: string | undefined;
}

/** What a vendor's quote says of an item's rate. */
export interface QuotedRate {
  rate: string;
  validUntil: string;
}

/** A stored quantity or rate as a box holds it: no zeros after its last figure. */
export const plainNumber = (stored: string): string =>
  stored.includes('.') ? stored.replace(/\.?0+$/, '') : stored;

/**
 * The quote the server fills a line from (`quoteRates` of the order commands): one in force today,
 * the company's own before the group's, the lowest rate first.
 */
export function quoteFor(
  quotes: readonly VendorQuoteDto[],
  itemId: string,
  entityId: number | undefined,
): QuotedRate | undefined {
  if (entityId === undefined) return undefined;
  const [best] = quotes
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
    );
  return best === undefined
    ? undefined
    : { rate: plainNumber(best.rate), validUntil: best.validUntil };
}

/** What a line's rate box shows: what was typed, else the draft's rate, else the vendor's quote. */
export const shownRate = (line: DraftLine, quote: QuotedRate | undefined): string =>
  line.typedRate ?? line.savedRate ?? quote?.rate ?? '';

/**
 * A line as the commands take it. A rate that is the quote's is taken from the quote, so the order
 * keeps which one it came from; one nobody touched stays as the draft has it; an emptied box takes
 * the rate off. Whoever enters no rates sends none.
 */
function lineToSend(
  line: DraftLine,
  quote: QuotedRate | undefined,
  canRate: boolean,
): PurchaseOrderLineInput {
  const sent = { itemId: line.itemId, qty: quantityFromTyped(line.qty) ?? line.qty };
  if (!canRate || (line.typedRate === undefined && line.savedRate !== undefined)) return sent;
  const shown = shownRate(line, quote);
  const rate = rateFromTyped(shown);
  if (rate === undefined) return line.savedRate === undefined ? sent : { ...sent, rate: null };
  return rate === quote?.rate ? { ...sent, rateFromQuote: true } : { ...sent, rate };
}

export function linesToSend(
  lines: readonly DraftLine[],
  quoteOf: (itemId: string) => QuotedRate | undefined,
  canRate: boolean,
): PurchaseOrderLineInput[] {
  return lines.map((line) => lineToSend(line, quoteOf(line.itemId), canRate));
}

/** What is wrong in a line, for the box it is wrong in. */
export function lineProblems(
  line: DraftLine,
  canRate: boolean,
): { qty?: 'qtyMissing' | 'qtyWrong'; rate?: 'rateWrong' } {
  const typed = line.typedRate?.trim() ?? '';
  return {
    ...(line.qty.trim() === ''
      ? { qty: 'qtyMissing' as const }
      : quantityFromTyped(line.qty) === undefined
        ? { qty: 'qtyWrong' as const }
        : {}),
    ...(canRate && typed !== '' && rateFromTyped(typed) === undefined
      ? { rate: 'rateWrong' as const }
      : {}),
  };
}

/** How many lines are not as they were when the form opened: added, taken off or changed. */
export function changedLines(before: readonly DraftLine[], now: readonly DraftLine[]): number {
  const was = new Map(before.map((line) => [line.itemId, line]));
  const kept = now.filter((line) => was.has(line.itemId)).length;
  const changed = now.filter((line) => {
    const old = was.get(line.itemId);
    return (
      line.qty !== old?.qty ||
      (line.typedRate !== undefined && line.typedRate !== (old.savedRate ?? ''))
    );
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

/** A line's boxes, named by its item so that a wrong one can take the focus. */
export const lineBox = (kind: 'qty' | 'rate', itemId: string) => `line-${kind}-${itemId}`;
