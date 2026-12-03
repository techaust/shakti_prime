import { z } from 'zod';
import { EntityIdSchema, IdSchema } from '../ids';
import { QuantitySchema } from '../tax/engine';
import { EwayBillNoSchema, VehicleNoSchema } from './dispatch';
import { SerialNoSchema, StockQtySchema } from './stock';

/**
 * Returns and leftover stock (R2, docs/03-roadmap-appendix/phase3.md §9.1). Each value list
 * equals the database check of the same name (`enum-sync.test.ts`). No input, DTO or event here
 * carries a cost or a rate: a return enters quarantine at the cost its issue left with, and a
 * supplier return's value at the receipt's rate is read only with `procurement.rate.read`.
 */

/** A customer's goods back after a delivered dispatch, or goods sent back to the supplier. */
export const RETURN_KINDS = ['customer', 'supplier'] as const;
export const ReturnKindSchema = z.enum(RETURN_KINDS);
export type ReturnKind = z.infer<typeof ReturnKindSchema>;

/** The states of a return (the `stock_return` machine). */
export const RETURN_STATES = ['draft', 'received', 'closed', 'sent', 'cancelled'] as const;
export const ReturnStateSchema = z.enum(RETURN_STATES);
export type ReturnState = z.infer<typeof ReturnStateSchema>;

/** What is decided of a customer return's goods: to storage, to leftover stock, or written off. */
export const RETURN_DECISIONS = ['storage', 'surplus', 'scrapped'] as const;
export const ReturnDecisionSchema = z.enum(RETURN_DECISIONS);
export type ReturnDecision = z.infer<typeof ReturnDecisionSchema>;

/** The states of a lot of leftover stock. */
export const SURPLUS_STATES = ['available', 'held', 'reused', 'scrapped'] as const;
export const SurplusStateSchema = z.enum(SURPLUS_STATES);
export type SurplusState = z.infer<typeof SurplusStateSchema>;

/** Where a lot of leftover stock came from. */
export const SURPLUS_SOURCE_KINDS = ['dispatch', 'order', 'return', 'count', 'adjustment'] as const;
export const SurplusSourceKindSchema = z.enum(SURPLUS_SOURCE_KINDS);
export type SurplusSourceKind = z.infer<typeof SurplusSourceKindSchema>;

/** The refusals of the return and leftover definers (the ledger's surplus rules are STOCK_REFUSALS). */
export const RETURN_REFUSALS = [
  'return_missing',
  'stock_return_transition_not_allowed',
  'return_dispatch_invalid',
  'return_receipt_invalid',
  'return_order_state',
  'return_order_closed',
  'return_line_invalid',
  'return_serial_invalid',
  'return_exceeds_delivered',
  'return_exceeds_received',
  'return_bin_invalid',
  'return_quarantine_bin_missing',
  'return_dispose_exceeds',
  'return_note_required',
  'surplus_bin_missing',
  'surplus_source_invalid',
  'surplus_line_invalid',
  'surplus_serial_invalid',
  'surplus_exceeds_delivered',
  'surplus_lot_missing',
  'surplus_lot_not_available',
  'surplus_exceeds_lot',
  'surplus_reuse_exceeds',
  'surplus_dispatch_invalid',
  'surplus_serial_on_dispatch',
] as const;
export type ReturnRefusal = (typeof RETURN_REFUSALS)[number];

const Reason = z.string().trim().min(3).max(300);

/** Each serial once, in any case. */
const SerialNos = z
  .array(SerialNoSchema)
  .min(1)
  .max(200)
  .refine((list) => new Set(list.map((s) => s.toLowerCase())).size === list.length, {
    message: 'each serial once',
  });

/**
 * A line of a return: a dispatch line (customer) or a receipt line (supplier), with a quantity of
 * an untracked item or a tracked item's serials; a supplier line of an untracked item may name the
 * bin it leaves from (the receipt line's bin otherwise).
 */
export const ReturnLineInput = z
  .object({
    sourceLineId: IdSchema,
    qty: QuantitySchema.optional(),
    serialNos: SerialNos.optional(),
    binId: IdSchema.optional(),
  })
  .strict()
  .refine((l) => (l.qty === undefined) !== (l.serialNos === undefined), {
    message: 'a quantity or serials',
  });
export type ReturnLineInput = z.input<typeof ReturnLineInput>;

const ReturnLines = z
  .array(ReturnLineInput)
  .min(1)
  .max(200)
  .refine((list) => new Set(list.map((l) => l.sourceLineId)).size === list.length, {
    message: 'each line once',
  });

/** A customer return from a delivered dispatch, or a supplier return from a posted receipt. */
export const CreateReturnInput = z.discriminatedUnion('kind', [
  z
    .object({
      entityId: EntityIdSchema,
      kind: z.literal('customer'),
      dispatchId: IdSchema,
      reason: Reason,
      lines: ReturnLines,
    })
    .strict(),
  z
    .object({
      entityId: EntityIdSchema,
      kind: z.literal('supplier'),
      goodsReceiptId: IdSchema,
      reason: Reason,
      lines: ReturnLines,
    })
    .strict(),
]);
export type CreateReturnInput = z.input<typeof CreateReturnInput>;

/** A draft return's reason and lines; the kind is the return's (its grant). */
export const UpdateReturnInput = z
  .object({
    entityId: EntityIdSchema,
    returnId: IdSchema,
    kind: ReturnKindSchema,
    reason: Reason.optional(),
    lines: ReturnLines.optional(),
  })
  .strict();
export type UpdateReturnInput = z.input<typeof UpdateReturnInput>;

/** A customer return received into the hub's quarantine bin. */
export const ReceiveReturnInput = z
  .object({ entityId: EntityIdSchema, returnId: IdSchema })
  .strict();
export type ReceiveReturnInput = z.input<typeof ReceiveReturnInput>;

/** A supplier return sent; above the e-way bill threshold with its vehicle and e-way bill. */
export const SendReturnInput = z
  .object({
    entityId: EntityIdSchema,
    returnId: IdSchema,
    vehicleNo: VehicleNoSchema.optional(),
    ewbNo: EwayBillNoSchema.optional(),
    ewbValidUntil: z.iso.datetime().optional(),
  })
  .strict()
  .refine((v) => (v.ewbNo === undefined) === (v.ewbValidUntil === undefined), {
    message: 'an e-way bill with its validity',
  });
export type SendReturnInput = z.input<typeof SendReturnInput>;

/**
 * Part or all of a received line decided: to a storage bin of the hub, to leftover stock, or
 * written off with a reason.
 */
export const DisposeReturnInput = z
  .object({
    entityId: EntityIdSchema,
    returnId: IdSchema,
    lineId: IdSchema,
    decision: ReturnDecisionSchema,
    qty: QuantitySchema.optional(),
    serialNos: SerialNos.optional(),
    binId: IdSchema.optional(),
    note: Reason.optional(),
  })
  .strict()
  .refine((v) => (v.qty === undefined) !== (v.serialNos === undefined), {
    message: 'a quantity or serials',
  })
  .refine((v) => (v.decision === 'storage') === (v.binId !== undefined), {
    message: 'a storage bin only to storage',
  })
  .refine((v) => v.decision !== 'scrapped' || v.note !== undefined, {
    message: 'a write-off says why',
  });
export type DisposeReturnInput = z.input<typeof DisposeReturnInput>;

/** A draft return cancelled with why; the kind is the return's (its grant). */
export const CancelReturnInput = z
  .object({ entityId: EntityIdSchema, returnId: IdSchema, kind: ReturnKindSchema, reason: Reason })
  .strict();
export type CancelReturnInput = z.input<typeof CancelReturnInput>;

/** What a return command answers. */
export const ReturnChangedDto = z
  .object({
    returnId: IdSchema,
    returnNo: z.number().int().min(1),
    kind: ReturnKindSchema,
    state: ReturnStateSchema,
    /** The sales order's state after a received return moved it; null when it did not change. */
    orderState: z.enum(['partially_dispatched', 'confirmed']).nullable(),
  })
  .strict();
export type ReturnChangedDto = z.infer<typeof ReturnChangedDto>;

/** A line of leftovers to log: a quantity of an untracked item or a tracked item's serials. */
const SurplusLineInput = z
  .object({ itemId: IdSchema, qty: QuantitySchema.optional(), serialNos: SerialNos.optional() })
  .strict()
  .refine((l) => (l.qty === undefined) !== (l.serialNos === undefined), {
    message: 'a quantity or serials',
  });

const SurplusLines = z
  .array(SurplusLineInput)
  .min(1)
  .max(200)
  .refine((list) => new Set(list.map((l) => l.itemId)).size === list.length, {
    message: 'each item once',
  });

const Note = z.string().trim().min(1).max(300);

/**
 * Leftovers back from a delivered dispatch, or from an order past its draft (brought to the hub
 * named), into the hub's surplus bin at zero value.
 */
export const LogSurplusInput = z.discriminatedUnion('source', [
  z
    .object({
      entityId: EntityIdSchema,
      source: z.literal('dispatch'),
      dispatchId: IdSchema,
      lines: SurplusLines,
      note: Note.optional(),
    })
    .strict(),
  z
    .object({
      entityId: EntityIdSchema,
      source: z.literal('order'),
      salesOrderId: IdSchema,
      hubId: IdSchema,
      lines: SurplusLines,
      note: Note.optional(),
    })
    .strict(),
]);
export type LogSurplusInput = z.input<typeof LogSurplusInput>;

/** A draft dispatch's line takes available lots of its item in the dispatch's hub. */
export const ReuseSurplusInput = z
  .object({
    entityId: EntityIdSchema,
    dispatchId: IdSchema,
    lineId: IdSchema,
    lots: z
      .array(z.object({ lotId: IdSchema, qty: QuantitySchema }).strict())
      .min(1)
      .max(200)
      .refine((list) => new Set(list.map((l) => l.lotId)).size === list.length, {
        message: 'each lot once',
      }),
  })
  .strict();
export type ReuseSurplusInput = z.input<typeof ReuseSurplusInput>;

/** The lots held for a draft dispatch's line (or every line's) put back. */
export const UnholdSurplusInput = z
  .object({ entityId: EntityIdSchema, dispatchId: IdSchema, lineId: IdSchema.optional() })
  .strict();
export type UnholdSurplusInput = z.input<typeof UnholdSurplusInput>;

/** Part or all of an available lot written off, with why. */
export const ScrapSurplusInput = z
  .object({ entityId: EntityIdSchema, lotId: IdSchema, qty: QuantitySchema, reason: Reason })
  .strict();
export type ScrapSurplusInput = z.input<typeof ScrapSurplusInput>;

/** What a leftover command answers: how much it logged, held, freed or wrote off. */
export const SurplusChangedDto = z
  .object({
    entityId: EntityIdSchema,
    qty: StockQtySchema,
    /** The movements it posted (none for a hold or its release). */
    movementCount: z.number().int().min(0),
  })
  .strict();
export type SurplusChangedDto = z.infer<typeof SurplusChangedDto>;
