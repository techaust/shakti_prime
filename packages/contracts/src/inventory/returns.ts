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
  'return_order_invoiced',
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
  'surplus_serial_on_return',
] as const;
export type ReturnRefusal = (typeof RETURN_REFUSALS)[number];

const Reason = z.string().trim().min(3).max(300);

/** Each serial once, in any case. */
const SerialNos = z
  .array(SerialNoSchema)
  .min(1)
  .max(200)
  .refine((list) => new Set(list.map((s) => s.toLowerCase())).size === list.length, {
    error: 'each serial once',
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
    error: 'a quantity or serials',
  });
export type ReturnLineInput = z.input<typeof ReturnLineInput>;

const ReturnLines = z
  .array(ReturnLineInput)
  .min(1)
  .max(200)
  .refine((list) => new Set(list.map((l) => l.sourceLineId)).size === list.length, {
    error: 'each line once',
  });

/** The lines of a return as its page showed them: what goes back, by quantity or by serial. */
export const ReturnLinesAsRead = z.object({
  lines: z.array(
    z.object({
      itemId: IdSchema,
      qty: StockQtySchema,
      binCode: z.string().nullable(),
      serialNos: z.array(z.string()).transform((list) => list.toSorted()),
    }),
  ),
});
export type ReturnLinesAsRead = z.infer<typeof ReturnLinesAsRead>;

/** A draft return as its form opened with it. */
export const ReturnAsRead = ReturnLinesAsRead.extend({ reason: z.string() });
export type ReturnAsRead = z.infer<typeof ReturnAsRead>;

/** The leftovers held for a dispatch's line (or for all its lines), as the page said them. */
export const HeldLeftoversAsRead = z.object({ qty: StockQtySchema });
export type HeldLeftoversAsRead = z.infer<typeof HeldLeftoversAsRead>;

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
    /** The return the form opened with, whose lines it replaces as a whole. */
    seen: ReturnAsRead.strict().optional(),
  })
  .strict();
export type UpdateReturnInput = z.input<typeof UpdateReturnInput>;

/** A customer return received into the hub's quarantine bin. */
export const ReceiveReturnInput = z
  .object({
    entityId: EntityIdSchema,
    returnId: IdSchema,
    seen: ReturnLinesAsRead.strict().optional(),
  })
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
    seen: ReturnLinesAsRead.strict().optional(),
  })
  .strict()
  .refine((v) => (v.ewbNo === undefined) === (v.ewbValidUntil === undefined), {
    error: 'an e-way bill with its validity',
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
    error: 'a quantity or serials',
  })
  .refine((v) => (v.decision === 'storage') === (v.binId !== undefined), {
    error: 'a storage bin only to storage',
  })
  .refine((v) => v.decision !== 'scrapped' || v.note !== undefined, {
    error: 'a write-off says why',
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
    error: 'a quantity or serials',
  });

const SurplusLines = z
  .array(SurplusLineInput)
  .min(1)
  .max(200)
  .refine((list) => new Set(list.map((l) => l.itemId)).size === list.length, {
    error: 'each item once',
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
        error: 'each lot once',
      }),
  })
  .strict();
export type ReuseSurplusInput = z.input<typeof ReuseSurplusInput>;

/** The lots held for a draft dispatch's line (or every line's) put back. */
export const UnholdSurplusInput = z
  .object({
    entityId: EntityIdSchema,
    dispatchId: IdSchema,
    lineId: IdSchema.optional(),
    seen: HeldLeftoversAsRead.strict().optional(),
  })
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

// --- The returns and leftover stock screens' reads ------------------------------------------------

/** The returns list's sections: open (being prepared or received), done, cancelled. */
export const RETURN_LIST_VIEWS = ['open', 'done', 'cancelled'] as const;
export const ReturnListViewSchema = z.enum(RETURN_LIST_VIEWS);
export type ReturnListView = z.infer<typeof ReturnListViewSchema>;

const Cursor = z.object({ createdAt: z.iso.datetime(), id: IdSchema }).strict();

export const ListReturnsInput = z
  .object({
    entityId: EntityIdSchema,
    view: ReturnListViewSchema,
    kind: ReturnKindSchema.optional(),
    limit: z.number().int().min(1).max(100).default(50),
    /** The last row of the page before, for the next page. */
    after: Cursor.optional(),
  })
  .strict();
export type ListReturnsInput = z.input<typeof ListReturnsInput>;

/** A return as the list shows it: no value, no cost. */
export const ReturnRowDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    returnNo: z.number().int().min(1),
    kind: ReturnKindSchema,
    state: ReturnStateSchema,
    /** The dispatch's number (a customer return) or the receipt's (a supplier return). */
    sourceNo: z.string(),
    sourceId: IdSchema,
    hubName: z.string(),
    qty: StockQtySchema,
    lineCount: z.number().int().min(0),
    createdAt: z.iso.datetime(),
  })
  .strict();
export type ReturnRowDto = z.infer<typeof ReturnRowDto>;

export const ReturnListDto = z
  .object({
    items: z.array(ReturnRowDto),
    next: Cursor.nullable(),
    /**
     * How many returns are open in all, of the kind asked for, on the first page of the open
     * section; null for the done and cancelled ones and for a later page.
     */
    waiting: z.number().int().min(0).nullable(),
  })
  .strict();
export type ReturnListDto = z.infer<typeof ReturnListDto>;

export const ReadReturnInput = z.object({ entityId: EntityIdSchema, returnId: IdSchema }).strict();
export type ReadReturnInput = z.input<typeof ReadReturnInput>;

/** A line of a return as its sheet shows it. */
export const ReturnLineDto = z
  .object({
    id: IdSchema,
    position: z.number().int().min(1),
    itemId: IdSchema,
    sku: z.string(),
    itemName: z.string(),
    tracked: z.boolean(),
    qty: StockQtySchema,
    binCode: z.string().nullable(),
    qtyToStorage: StockQtySchema,
    qtyToSurplus: StockQtySchema,
    qtyScrapped: StockQtySchema,
    serials: z.array(
      z.object({ serialNo: z.string(), decision: ReturnDecisionSchema.nullable() }).strict(),
    ),
  })
  .strict();
export type ReturnLineDto = z.infer<typeof ReturnLineDto>;

/**
 * The return sheet. A supplier return's value at the receipt's rate is shown only with
 * `procurement.rate.read`; a customer's name and site only to a person who reads stock or
 * dispatches (never to an agent).
 */
export const ReturnSheetDto = ReturnRowDto.extend({
  reason: z.string(),
  cancelReason: z.string().nullable(),
  salesOrderId: IdSchema.nullable(),
  soNo: z.string().nullable(),
  customerName: z.string().nullable(),
  place: z.string().nullable(),
  purchaseOrderId: IdSchema.nullable(),
  poNo: z.string().nullable(),
  vendorName: z.string().nullable(),
  vehicleNo: z.string().nullable(),
  ewbNo: z.string().nullable(),
  ewbValidUntil: z.iso.datetime().nullable(),
  /** Excluding GST, at the receipt's rate; null without procurement.rate.read. */
  value: z.string().nullable(),
  receivedAt: z.iso.datetime().nullable(),
  closedAt: z.iso.datetime().nullable(),
  sentAt: z.iso.datetime().nullable(),
  lines: z.array(ReturnLineDto),
  /** The hub's storage bins in use, where a received line may go. */
  storageBins: z.array(z.object({ id: IdSchema, code: z.string() }).strict()),
}).strict();
export type ReturnSheetDto = z.infer<typeof ReturnSheetDto>;

/** What a new return may take back: a delivered dispatch's lines or a posted receipt's. */
export const ReadReturnSourceInput = z.discriminatedUnion('kind', [
  z
    .object({ entityId: EntityIdSchema, kind: z.literal('customer'), dispatchId: IdSchema })
    .strict(),
  z
    .object({ entityId: EntityIdSchema, kind: z.literal('supplier'), goodsReceiptId: IdSchema })
    .strict(),
]);
export type ReadReturnSourceInput = z.input<typeof ReadReturnSourceInput>;

export const ReturnSourceDto = z
  .object({
    entityId: EntityIdSchema,
    kind: ReturnKindSchema,
    sourceId: IdSchema,
    sourceNo: z.string(),
    hubName: z.string(),
    /** Whether a return may be made from it now (delivered and the order open; posted and open). */
    open: z.boolean(),
    lines: z.array(
      z
        .object({
          sourceLineId: IdSchema,
          itemId: IdSchema,
          sku: z.string(),
          itemName: z.string(),
          tracked: z.boolean(),
          /** What may still come back on this line. */
          available: StockQtySchema,
          /** The serials that may come back. */
          serials: z.array(z.string()),
          /** A supplier line's bin it leaves from, by default. */
          binId: IdSchema.nullable(),
        })
        .strict(),
    ),
    /** A supplier return's bins of the hub an untracked line may leave from. */
    bins: z.array(z.object({ id: IdSchema, code: z.string() }).strict()),
  })
  .strict();
export type ReturnSourceDto = z.infer<typeof ReturnSourceDto>;

export const ListSurplusInput = z
  .object({
    entityId: EntityIdSchema,
    state: SurplusStateSchema.default('available'),
    hubId: IdSchema.optional(),
    itemId: IdSchema.optional(),
    limit: z.number().int().min(1).max(100).default(50),
    after: Cursor.optional(),
  })
  .strict();
export type ListSurplusInput = z.input<typeof ListSurplusInput>;

/** A lot of leftover stock as the list shows it: no value (it is at zero). */
export const SurplusLotDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    itemId: IdSchema,
    sku: z.string(),
    itemName: z.string(),
    serialNo: z.string().nullable(),
    hubId: IdSchema,
    hubName: z.string(),
    binCode: z.string(),
    qty: StockQtySchema,
    state: SurplusStateSchema,
    sourceKind: SurplusSourceKindSchema,
    createdAt: z.iso.datetime(),
  })
  .strict();
export type SurplusLotDto = z.infer<typeof SurplusLotDto>;

export const SurplusListDto = z
  .object({ items: z.array(SurplusLotDto), next: Cursor.nullable() })
  .strict();
export type SurplusListDto = z.infer<typeof SurplusListDto>;

/**
 * Leftover stock suggested where items are reserved or picked: the available lots of each item in
 * the company, by hub; with a dispatch, what each of its lines holds already.
 */
export const ListSurplusSuggestionsInput = z
  .object({
    entityId: EntityIdSchema,
    itemIds: z.array(IdSchema).min(1).max(200),
    dispatchId: IdSchema.optional(),
  })
  .strict();
export type ListSurplusSuggestionsInput = z.input<typeof ListSurplusSuggestionsInput>;

export const SurplusSuggestionsDto = z
  .object({
    items: z.array(
      z
        .object({
          itemId: IdSchema,
          hubId: IdSchema,
          hubName: z.string(),
          qty: StockQtySchema,
          lots: z.array(
            z
              .object({ lotId: IdSchema, qty: StockQtySchema, serialNo: z.string().nullable() })
              .strict(),
          ),
        })
        .strict(),
    ),
    held: z.array(z.object({ lineId: IdSchema, qty: StockQtySchema }).strict()),
    /** The dispatch's hub, whose leftover stock its lines may take. */
    dispatchHubId: IdSchema.nullable(),
  })
  .strict();
export type SurplusSuggestionsDto = z.infer<typeof SurplusSuggestionsDto>;

/** A delivered dispatch of the company by its number, for logging its leftovers. */
export const FindDispatchByNoInput = z
  .object({ entityId: EntityIdSchema, dispatchNo: z.number().int().min(1) })
  .strict();
export type FindDispatchByNoInput = z.input<typeof FindDispatchByNoInput>;
