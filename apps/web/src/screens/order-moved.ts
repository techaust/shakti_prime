// A draft purchase order that a colleague changed while its form was open
// (docs/03-roadmap-appendix/phase3.md §7.2): the draft as the form opens with it, what of it is
// another now, and the form's boxes carried over, those a person wrote in as they left them.
import type {
  ItemPackDto,
  PurchaseOrderAsRead,
  PurchaseOrderDto,
  PurchaseOrderWithRatesAsRead,
  PurchaseOrderWithRatesDto,
  PurchasePacksAsRead,
} from '@shakti/contracts';
import { shownRate, type DraftLine } from './order-draft';
import { inPack, samePack, savedLine } from './order-packs';
import { hasRates } from './purchase-orders';

/** The draft being changed. */
export interface SavedDraft {
  id: string;
  /** Its vendor, who stays also when what they supply could not be read. */
  vendor: { id: string; name: string };
  hubId: string;
  hubName: string;
  expectedAt: string | null;
  notes: string | null;
  lines: DraftLine[];
  /** The same as the order has it, which a save sends with it, beside the packs its boxes show. */
  seen: Omit<PurchaseOrderAsRead, 'packs'> | Omit<PurchaseOrderWithRatesAsRead, 'packs'>;
}

/** What the boxes of the form hold. */
export interface DraftBoxes {
  hubId: string;
  /**
   * The day, what was typed in its box, and the day the box started with. `turn` counts how often it
   * started, since the box keeps what was typed in it until it is made anew.
   */
  expected: { iso?: string | undefined; text: string; from?: string | undefined; turn: number };
  notes: string;
  lines: DraftLine[];
}

/** An order as its form opens with it; the rates only as the order gives them to this reader. */
export function savedDraft(order: PurchaseOrderDto | PurchaseOrderWithRatesDto): SavedDraft {
  const { deliverToWarehouseId, expectedAt, notes } = order;
  const facts = { deliverToWarehouseId, expectedAt, notes };
  const seenLine = ({
    itemId,
    qty,
    purchaseUnit,
    unitFactor,
  }: PurchaseOrderDto['lines'][number]) => ({
    itemId,
    qty,
    purchaseUnit,
    unitFactor,
  });
  return {
    id: order.id,
    vendor: { id: order.vendorId, name: order.vendorName },
    hubId: deliverToWarehouseId,
    hubName: order.hubName,
    expectedAt,
    notes,
    lines: hasRates(order)
      ? order.lines.map((line) => savedLine(line, line.unitRate))
      : order.lines.map((line) => savedLine(line, undefined)),
    seen: hasRates(order)
      ? {
          ...facts,
          lines: order.lines.map((line) => ({ ...seenLine(line), unitRate: line.unitRate })),
        }
      : { ...facts, lines: order.lines.map(seenLine) },
  };
}

const byItem = (lines: readonly DraftLine[]) => new Map(lines.map((l) => [l.itemId, l]));

/** Whether the person wrote in one of the line's boxes. */
const written = (line: DraftLine, was: DraftLine) =>
  line.qty !== was.qty || shownRate(line) !== shownRate(was);

/**
 * The boxes with a colleague's change in them. A box nobody wrote in follows the order, and one a
 * person wrote in stays. A line follows box by box: a line the colleague added is there, one they
 * took off goes unless something was written in it, and one this person took off stays off. What
 * was written for a pack the item is no longer bought in is written again (`inPack()`); `packs` are
 * those of now, for the items the order has no line of.
 */
export function followed(
  boxes: DraftBoxes,
  was: SavedDraft,
  now: SavedDraft,
  packs: PurchasePacksAsRead['packs'] = [],
): DraftBoxes {
  const before = byItem(was.lines);
  const after = byItem(now.lines);
  const mine = byItem(boxes.lines);
  const { expected } = boxes;
  const dayWritten =
    (expected.iso ?? null) !== was.expectedAt || (expected.text !== '' && !expected.iso);
  return {
    // An empty box is of a draft whose own hub was no longer in use: it follows only to another.
    hubId:
      boxes.hubId === was.hubId || (boxes.hubId === '' && now.hubId !== was.hubId)
        ? now.hubId
        : boxes.hubId,
    expected: dayWritten
      ? expected
      : {
          iso: now.expectedAt ?? undefined,
          text: '',
          from: now.expectedAt ?? undefined,
          turn: expected.turn + 1,
        },
    notes: boxes.notes === (was.notes ?? '') ? (now.notes ?? '') : boxes.notes,
    lines: [
      ...now.lines.flatMap((line) => {
        const old = before.get(line.itemId);
        const own = mine.get(line.itemId);
        if (own === undefined) return old === undefined ? [line] : [];
        const qtyStands = own.qty === (old?.qty ?? '');
        const rateStands =
          own.taken === undefined && old !== undefined && shownRate(own) === shownRate(old);
        if (qtyStands && rateStands) return [line];
        if (!samePack(own, line)) {
          // The box a person wrote in is empty again; the other one follows.
          const { before: said } = inPack(own, line);
          return [
            {
              ...line,
              qty: qtyStands ? line.qty : '',
              savedRate: rateStands ? line.savedRate : undefined,
              before: said,
            },
          ];
        }
        const qty = qtyStands ? line.qty : own.qty;
        return [
          rateStands
            ? { ...line, qty }
            : { ...line, qty, typedRate: own.typedRate, taken: own.taken },
        ];
      }),
      ...boxes.lines.flatMap((line) => {
        if (after.has(line.itemId)) return [];
        const old = before.get(line.itemId);
        if (old !== undefined && !written(line, old)) return [];
        const { savedRate, ...own } = inPack(line, packNow(packs, line));
        // It has no line on the order any more, so no rate to keep either: that is said beside it.
        const gone = savedRate !== undefined && own.typedRate === undefined && !own.taken;
        const { unit, factor } = line;
        return [gone ? { ...own, before: { unit, factor, qty: '', rate: savedRate } } : own];
      }),
    ],
  };
}

/** How an item is bought by now; as the line has it where nothing says another. */
const packNow = (packs: PurchasePacksAsRead['packs'], line: DraftLine): ItemPackDto =>
  packs.find((pack) => pack.itemId === line.itemId) ?? line;

/** The lines of a new order in the packs of now, those whose item is bought in another one empty. */
export const repacked = (
  lines: readonly DraftLine[],
  packs: PurchasePacksAsRead['packs'],
): DraftLine[] => lines.map((line) => inPack(line, packNow(packs, line)));

/** A line of the order before and now; null where it has none. */
export interface MovedDraftLine {
  itemId: string;
  name: string;
  was: DraftLine | null;
  now: DraftLine | null;
}

/** The lines that are not as they were: another quantity, rate or pack, new, or gone. */
export function movedLines(was: SavedDraft, now: SavedDraft): MovedDraftLine[] {
  const before = byItem(was.lines);
  const after = byItem(now.lines);
  return [
    ...now.lines.flatMap((line) => {
      const old = before.get(line.itemId) ?? null;
      return old === null || written(line, old) || !samePack(line, old)
        ? [{ itemId: line.itemId, name: line.name, was: old, now: line }]
        : [];
    }),
    ...was.lines
      .filter((line) => !after.has(line.itemId))
      .map((line) => ({ itemId: line.itemId, name: line.name, was: line, now: null })),
  ];
}
