// What a line of a purchase order may take, what is still wrong in it and what it sends
// (docs/03-roadmap-appendix/phase3.md §7.2), once its vendor is known. No amount and no tax is
// worked out here; the server does both when the draft is saved.
import type {
  ItemPackDto,
  PurchaseOrderLineInput,
  PurchasePacksAsRead,
  VendorQuoteDto,
} from '@shakti/contracts';
import { lineBox, plainNumber, type DraftLine, type QuotedRate } from './order-draft';
import { samePack } from './order-packs';
import { quantityFromTyped } from './typed-quantity';
import { rateFromTyped } from './typed-rate';

/**
 * The quotes a line may take: in force today and given for the pack the line is in, the company's
 * own before the group's, the lowest rate first. The first is the one offered.
 */
export function quotesFor(
  quotes: readonly VendorQuoteDto[],
  { itemId, ...pack }: { itemId: string } & ItemPackDto,
  entityId: number | undefined,
): QuotedRate[] {
  if (entityId === undefined) return [];
  return quotes
    .filter(
      (q) =>
        q.itemId === itemId &&
        q.status === 'live' &&
        samePack({ unit: q.unit, factor: q.unitFactor }, pack) &&
        (q.entityId === entityId || q.entityId === null),
    )
    .toSorted(
      (a, b) =>
        Number(a.entityId === null) - Number(b.entityId === null) ||
        Number(a.rate) - Number(b.rate),
    )
    .map((q) => ({ id: q.id, rate: plainNumber(q.rate), validUntil: q.validUntil }));
}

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

/** The lines as a save sends them. */
export function linesToSend(
  lines: readonly DraftLine[],
  canRate: boolean,
): PurchaseOrderLineInput[] {
  return lines.map((line) => lineToSend(line, canRate));
}

/** How each item is bought, as the form shows it beside the item's boxes; a save sends it back. */
export const packsShown = (lines: readonly DraftLine[]): PurchasePacksAsRead['packs'] =>
  lines.map(({ itemId, unit, factor }) => ({ itemId, unit, factor }));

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

/** What the lines are held to: whether a rate is entered, and the quotes a line may take. */
export interface LineTerms {
  canRate: boolean;
  /** Every quote of the vendor's, and the company that buys. */
  quotes: readonly VendorQuoteDto[];
  entityId: number | undefined;
}

/** What is wrong in each line, for the box it is wrong in. */
const problemsOf = (line: DraftLine, { canRate, quotes, entityId }: LineTerms) =>
  lineProblems(line, canRate, quotesFor(quotes, line, entityId));

/** The words of what is wrong in a box of a line; none where it is right. */
export const lineWrong = (kind: 'qty' | 'rate', line: DraftLine, terms: LineTerms) =>
  problemsOf(line, terms)[kind];

/** The boxes that are wrong, in the order of the page; of an order with no line, the item's search. */
export function wrongBoxes(lines: readonly DraftLine[], terms: LineTerms): string[] {
  if (lines.length === 0) return ['order-add-item'];
  return lines.flatMap((line) => {
    const wrong = problemsOf(line, terms);
    return (['qty', 'rate'] as const)
      .filter((kind) => wrong[kind] !== undefined)
      .map((kind) => lineBox(kind, line.itemId));
  });
}
