import { z } from 'zod';
import { ItemUnitSchema } from '../catalogue/enums';
import { EntityIdSchema, IdSchema } from '../ids';
import { StockQtySchema } from './stock';

/**
 * Putting received goods on their shelves (W8, docs/runs/phase7/fu-goods-and-money.md point 6):
 * what of each goods receipt still stands in a hub's receiving bin, where nothing of it is free
 * for an order, and the one press that moves it. Items, bins and quantities only, never a cost.
 */

/** This many receipts are answered at once, the newest first; one is put away at a time. */
export const RECEIPTS_TO_PUT_AWAY_MAX = 20;

export const ListReceiptsToPutAwayInput = z
  .object({
    entityId: EntityIdSchema,
    /** Only the receipts of one purchase order. */
    purchaseOrderId: IdSchema.optional(),
  })
  .strict();
export type ListReceiptsToPutAwayInput = z.input<typeof ListReceiptsToPutAwayInput>;

const Shelf = z.object({ id: IdSchema, code: z.string() }).strict();

export const LineToPutAwayDto = z
  .object({
    receiptLineId: IdSchema,
    itemId: IdSchema,
    itemName: z.string(),
    sku: z.string(),
    unit: ItemUnitSchema,
    /** What of the line still stands in the receiving bin. */
    qty: StockQtySchema,
    /** The shelf of the hub that holds most of the item; null when none holds any. */
    shelfId: IdSchema.nullable(),
  })
  .strict();
export type LineToPutAwayDto = z.infer<typeof LineToPutAwayDto>;

export const ReceiptToPutAwayDto = z
  .object({
    receiptId: IdSchema,
    entityId: EntityIdSchema,
    grnNo: z.string(),
    hubName: z.string(),
    receivedAt: z.iso.datetime(),
    lines: z.array(LineToPutAwayDto).min(1),
    /** The hub's storage bins in use, by their codes. */
    shelves: z.array(Shelf),
  })
  .strict();
export type ReceiptToPutAwayDto = z.infer<typeof ReceiptToPutAwayDto>;

export const ReceiptsToPutAwayDto = z
  .object({
    receipts: z.array(ReceiptToPutAwayDto).max(RECEIPTS_TO_PUT_AWAY_MAX),
    /** Older receipts wait too. */
    more: z.boolean(),
  })
  .strict();
export type ReceiptsToPutAwayDto = z.infer<typeof ReceiptsToPutAwayDto>;

/**
 * One receipt onto its shelves, all or nothing (`inventory.receipt.put_away`): each line with the
 * quantity the page showed and the shelf chosen for it. A line that holds another quantity by now
 * refuses the whole of it.
 */
export const PutAwayReceiptInput = z
  .object({
    entityId: EntityIdSchema,
    receiptId: IdSchema,
    lines: z
      .array(
        z.object({ receiptLineId: IdSchema, qty: StockQtySchema, binId: IdSchema }).strict(),
      )
      .min(1)
      .max(500)
      .refine((list) => new Set(list.map((l) => l.receiptLineId)).size === list.length, {
        error: 'each line once',
      }),
  })
  .strict();
export type PutAwayReceiptInput = z.input<typeof PutAwayReceiptInput>;
