// A draft purchase order that a colleague changed while its form was open
// (docs/03-roadmap-appendix/phase3.md §7.2): the draft as the form opens with it, what of it is
// another now, and the form's boxes carried over, those a person wrote in as they left them.
import type {
  PurchaseOrderAsRead,
  PurchaseOrderDto,
  PurchaseOrderWithRatesAsRead,
  PurchaseOrderWithRatesDto,
} from '@shakti/contracts';
import { savedLine, shownRate, type DraftLine } from './order-draft';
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
  /** The same as the order has it, which a save sends with it. */
  seen: PurchaseOrderAsRead | PurchaseOrderWithRatesAsRead;
}

/** What the boxes of the form hold. */
export interface DraftBoxes {
  hubId: string;
  /** The day, what was typed in its box, and the day the box started with. */
  expected: { iso?: string | undefined; text: string; from?: string | undefined };
  notes: string;
  lines: DraftLine[];
}

/** An order as its form opens with it; the rates only as the order gives them to this reader. */
export function savedDraft(order: PurchaseOrderDto | PurchaseOrderWithRatesDto): SavedDraft {
  const { deliverToWarehouseId, expectedAt, notes } = order;
  const facts = { deliverToWarehouseId, expectedAt, notes };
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
          lines: order.lines.map(({ itemId, qty, unitRate }) => ({ itemId, qty, unitRate })),
        }
      : { ...facts, lines: order.lines.map(({ itemId, qty }) => ({ itemId, qty })) },
  };
}

const byItem = (lines: readonly DraftLine[]) => new Map(lines.map((l) => [l.itemId, l]));

/** Whether the person wrote in one of the line's boxes. */
const written = (line: DraftLine, was: DraftLine) =>
  line.qty !== was.qty || shownRate(line) !== shownRate(was);

/**
 * The boxes with a colleague's change in them. A box nobody wrote in follows the order, and one a
 * person wrote in stays. A line follows box by box: a line the colleague added is there, one they
 * took off goes unless something was written in it, and one this person took off stays off.
 */
export function followed(boxes: DraftBoxes, was: SavedDraft, now: SavedDraft): DraftBoxes {
  const before = byItem(was.lines);
  const after = byItem(now.lines);
  const mine = byItem(boxes.lines);
  const { expected } = boxes;
  const dayWritten =
    (expected.iso ?? null) !== was.expectedAt || (expected.text !== '' && !expected.iso);
  return {
    hubId: boxes.hubId === was.hubId ? now.hubId : boxes.hubId,
    expected: dayWritten
      ? expected
      : { iso: now.expectedAt ?? undefined, text: '', from: now.expectedAt ?? undefined },
    notes: boxes.notes === (was.notes ?? '') ? (now.notes ?? '') : boxes.notes,
    lines: [
      ...now.lines.flatMap((line) => {
        const old = before.get(line.itemId);
        const own = mine.get(line.itemId);
        if (own === undefined) return old === undefined ? [line] : [];
        const qty = own.qty === (old?.qty ?? '') ? line.qty : own.qty;
        const rateStands =
          own.taken === undefined && old !== undefined && shownRate(own) === shownRate(old);
        return [
          rateStands
            ? { ...line, qty }
            : { ...line, qty, typedRate: own.typedRate, taken: own.taken },
        ];
      }),
      ...boxes.lines.flatMap((line) => {
        if (after.has(line.itemId)) return [];
        const old = before.get(line.itemId);
        // It has no line on the order any more, so no rate to keep either.
        return old === undefined || written(line, old) ? [{ ...line, savedRate: undefined }] : [];
      }),
    ],
  };
}

/** A line of the order before and now; null where it has none. */
export interface MovedDraftLine {
  itemId: string;
  name: string;
  was: DraftLine | null;
  now: DraftLine | null;
}

/** The lines that are not as they were: another quantity or rate, new, or gone. */
export function movedLines(was: SavedDraft, now: SavedDraft): MovedDraftLine[] {
  const before = byItem(was.lines);
  const after = byItem(now.lines);
  return [
    ...now.lines.flatMap((line) => {
      const old = before.get(line.itemId) ?? null;
      return old === null || written(line, old) || line.unit !== old.unit
        ? [{ itemId: line.itemId, name: line.name, was: old, now: line }]
        : [];
    }),
    ...was.lines
      .filter((line) => !after.has(line.itemId))
      .map((line) => ({ itemId: line.itemId, name: line.name, was: line, now: null })),
  ];
}

/** A rate as its box holds it, written as the order keeps it: with its four decimals. */
export function storedRate(shown: string): string {
  const [whole = '0', decimals = ''] = shown.split('.');
  return `${whole}.${decimals.padEnd(4, '0')}`;
}
