import { z } from 'zod';
import { ItemUnitSchema, MoneySchema, RateSchema, SignedMoneySchema } from '../catalogue/enums';
import { EntityIdSchema, IdSchema } from '../ids';
import { DcrCertificateNoSchema } from '../inventory/dcr';
import { StockReasonSchema } from '../inventory/enums';
import { SerialNoSchema, StockQtySchema } from '../inventory/stock';
import { CalendarDateSchema, QuantitySchema } from '../tax/engine';
import { ItemPackDto, RateInputSchema } from './quotes';

/**
 * Purchase orders, goods receipts and reorder rules (docs/03-roadmap-appendix/phase3.md §7.2).
 * A rate or an amount appears only in the `*WithRates*` shapes, which a query builds only for a
 * reader holding `procurement.rate.read`; every command answers a reference with neither, and no
 * event or audit row carries one.
 */

/** The `purchase_order` machine's states (`purchase_orders_state_check`). */
export const PURCHASE_ORDER_STATES = [
  'draft',
  'approved',
  'sent',
  'partially_received',
  'received',
  'closed',
  'cancelled',
] as const;
export const PurchaseOrderStateSchema = z.enum(PURCHASE_ORDER_STATES);
export type PurchaseOrderState = z.infer<typeof PurchaseOrderStateSchema>;

/** Who made the order: a person, or the reorder job (`purchase_orders_source_check`). */
export const PURCHASE_ORDER_SOURCES = ['manual', 'reorder'] as const;
export const PurchaseOrderSourceSchema = z.enum(PURCHASE_ORDER_SOURCES);
export type PurchaseOrderSource = z.infer<typeof PurchaseOrderSourceSchema>;

/** How it reached the vendor (`purchase_orders_sent_via_check`). */
export const PURCHASE_ORDER_SENT_VIA = ['email', 'by_hand'] as const;
export const PurchaseOrderSentViaSchema = z.enum(PURCHASE_ORDER_SENT_VIA);
export type PurchaseOrderSentVia = z.infer<typeof PurchaseOrderSentViaSchema>;

/** A goods receipt's states (`goods_receipts_state_check`). */
export const GOODS_RECEIPT_STATES = ['posted', 'reversed'] as const;
export const GoodsReceiptStateSchema = z.enum(GOODS_RECEIPT_STATES);
export type GoodsReceiptState = z.infer<typeof GoodsReceiptStateSchema>;

/** At most this many lines on one purchase order (`po_lines_line_no_check`). */
export const PO_LINES_MAX = 200;
/** At most this many serials in one goods receipt. */
export const RECEIPT_SERIALS_MAX = 1000;

const Reason = z.string().trim().min(1).max(300);
const Notes = z.string().trim().min(1).max(1000);

/**
 * A line as a person writes it: an item and its quantity in the item's purchase unit. The rate is
 * per purchase unit excluding GST and needs `procurement.rate.read`: typed (`rate`), taken from the
 * quote the person read (`quoteId`: one of the vendor's for the item and for the company or the
 * group, in force that day), or left out, when an update keeps the rate the line had (for a reader
 * of rates) and a new line has none.
 */
export const PurchaseOrderLineInput = z
  .object({
    itemId: IdSchema,
    qty: QuantitySchema,
    rate: RateInputSchema.nullable().optional(),
    quoteId: IdSchema.optional(),
  })
  .strict()
  .refine((line) => line.quoteId === undefined || line.rate === undefined || line.rate === null, {
    error: 'a typed rate or the quote, not both',
    path: ['quoteId'],
  });
export type PurchaseOrderLineInput = z.input<typeof PurchaseOrderLineInput>;

const Lines = z
  .array(PurchaseOrderLineInput)
  .min(1)
  .max(PO_LINES_MAX)
  .refine((lines) => new Set(lines.map((l) => l.itemId)).size === lines.length, {
    error: 'each item once',
  });

/**
 * How each item of the form is bought, as it stood beside the item's boxes. Its quantity and rate
 * were typed for that pack, so an item bought in another one since is told and not written.
 */
export const PurchasePacksAsRead = z.object({
  packs: z.array(ItemPackDto.extend({ itemId: IdSchema })),
});
export type PurchasePacksAsRead = z.infer<typeof PurchasePacksAsRead>;

const Packs = z.array(ItemPackDto.extend({ itemId: IdSchema }).strict()).max(PO_LINES_MAX);

/** Every line's item with the pack its form showed. */
const packsOfLines = ({
  lines = [],
  seen,
}: {
  lines?: readonly { itemId: string }[] | undefined;
  seen: PurchasePacksAsRead;
}) => {
  const shown = new Set(seen.packs.map((pack) => pack.itemId));
  return lines.every((line) => shown.has(line.itemId));
};
const NO_PACK = { error: 'the pack of every item', path: ['seen', 'packs'] };

/** `procurement.po.create`: a draft purchase order of a company to a vendor, for a hub. */
export const CreatePurchaseOrderInput = z
  .object({
    entityId: EntityIdSchema,
    vendorId: IdSchema,
    deliverToWarehouseId: IdSchema,
    expectedAt: CalendarDateSchema.nullable().optional(),
    notes: Notes.nullable().optional(),
    lines: Lines,
    seen: PurchasePacksAsRead.extend({ packs: Packs }).strict(),
  })
  .strict()
  .refine(packsOfLines, NO_PACK);
export type CreatePurchaseOrderInput = z.input<typeof CreatePurchaseOrderInput>;

/** A line in the pack it was ordered in: ten pieces and ten sets are two orders. */
const LineAsRead = z.object({
  itemId: IdSchema,
  qty: StockQtySchema,
  purchaseUnit: ItemUnitSchema,
  unitFactor: StockQtySchema,
});
const LineWithRateAsRead = LineAsRead.extend({ unitRate: RateSchema.nullable() });

/** What a draft's form opened with, for whoever does not read rates: it says nothing of them. */
export const PurchaseOrderAsRead = PurchasePacksAsRead.extend({
  deliverToWarehouseId: IdSchema,
  expectedAt: CalendarDateSchema.nullable(),
  notes: z.string().nullable(),
  lines: z.array(LineAsRead),
});
export type PurchaseOrderAsRead = z.infer<typeof PurchaseOrderAsRead>;

/** The same for a reader holding `procurement.rate.read`, each line with its rate. */
export const PurchaseOrderWithRatesAsRead = PurchaseOrderAsRead.extend({
  lines: z.array(LineWithRateAsRead),
});
export type PurchaseOrderWithRatesAsRead = z.infer<typeof PurchaseOrderWithRatesAsRead>;

/**
 * `procurement.po.update`: a draft's hub, expected date, notes and, when given, its lines as a
 * set (a line's rate kept, typed or taken from the quote as `PurchaseOrderLineInput` says).
 */
export const UpdatePurchaseOrderInput = z
  .object({
    purchaseOrderId: IdSchema,
    deliverToWarehouseId: IdSchema.optional(),
    expectedAt: CalendarDateSchema.nullable().optional(),
    notes: Notes.nullable().optional(),
    lines: Lines.optional(),
    seen: z.union([
      PurchaseOrderWithRatesAsRead.extend({
        lines: z.array(LineWithRateAsRead.strict()),
        packs: Packs,
      }).strict(),
      PurchaseOrderAsRead.extend({
        lines: z.array(LineAsRead.strict()),
        packs: Packs,
      }).strict(),
    ]),
  })
  .strict()
  .refine(packsOfLines, NO_PACK);
export type UpdatePurchaseOrderInput = z.input<typeof UpdatePurchaseOrderInput>;

/**
 * `procurement.po.approve`: the order as the approver was shown it, its total with GST (null while
 * a line has no rate or GST rate) and when it was last written. An order that has changed since is
 * not approved (`concurrent_change`).
 */
export const ApprovePurchaseOrderInput = z
  .object({
    purchaseOrderId: IdSchema,
    seenTotal: MoneySchema.nullable(),
    seenUpdatedAt: z.iso.datetime(),
  })
  .strict();
export type ApprovePurchaseOrderInput = z.infer<typeof ApprovePurchaseOrderInput>;

/**
 * `procurement.po.send`: by email through the mailer to one of the vendor's people with an email
 * (the PDF follows from the event), or marked sent by hand.
 */
export const SendPurchaseOrderInput = z
  .object({
    purchaseOrderId: IdSchema,
    via: PurchaseOrderSentViaSchema,
    vendorContactId: IdSchema.optional(),
  })
  .strict()
  .refine((v) => (v.via === 'email') === (v.vendorContactId !== undefined), {
    error: 'an email goes to one of the vendor’s people',
    path: ['vendorContactId'],
  });
export type SendPurchaseOrderInput = z.infer<typeof SendPurchaseOrderInput>;

/** What an order's page showed whoever cancels it: a draft, or an order the vendor may have. */
export const PurchaseOrderStateAsRead = z.object({ state: PurchaseOrderStateSchema });
export type PurchaseOrderStateAsRead = z.infer<typeof PurchaseOrderStateAsRead>;

/** `procurement.po.close`: a partly or fully received order short-closed, with a reason. */
export const ClosePurchaseOrderInput = z
  .object({ purchaseOrderId: IdSchema, reason: Reason })
  .strict();
export type ClosePurchaseOrderInput = z.infer<typeof ClosePurchaseOrderInput>;

/** `procurement.po.cancel`: a draft, approved or sent order called off, with a reason. */
export const CancelPurchaseOrderInput = ClosePurchaseOrderInput.extend({
  seen: PurchaseOrderStateAsRead.strict(),
}).strict();
export type CancelPurchaseOrderInput = z.infer<typeof CancelPurchaseOrderInput>;

/** What every purchase order command answers: no rate, no amount. */
export const PurchaseOrderRefDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    poNo: z.string(),
    state: PurchaseOrderStateSchema,
  })
  .strict();
export type PurchaseOrderRefDto = z.infer<typeof PurchaseOrderRefDto>;

/**
 * A purchase order's PDF has two versions: 1, the order as approved, and 2, the same order marked
 * cancelled once it is cancelled after its approval (docs/03-roadmap-appendix/phase3.md §7.2).
 */
export type PurchaseOrderPdfVersion = 1 | 2;
export const PO_PDF_AS_APPROVED: PurchaseOrderPdfVersion = 1;
export const PO_PDF_CANCELLED: PurchaseOrderPdfVersion = 2;

/** The states an order prints in once it was approved. */
const PRINTED_STATES: ReadonlySet<PurchaseOrderState> = new Set([
  'approved',
  'sent',
  'partially_received',
  'received',
  'closed',
  'cancelled',
]);

/**
 * The version of the PDF an order in `state`, approved at `approvedAt` (or never), prints now:
 * none for a draft or an order cancelled before it was approved, so no unapproved order reaches a
 * vendor; the cancelled version for one cancelled after its approval; else the approved one.
 */
export function purchaseOrderPdfVersion(
  state: PurchaseOrderState,
  approvedAt: string | Date | null,
): PurchaseOrderPdfVersion | undefined {
  if (approvedAt === null || !PRINTED_STATES.has(state)) return undefined;
  return state === 'cancelled' ? PO_PDF_CANCELLED : PO_PDF_AS_APPROVED;
}

/**
 * `procurement.po.pdf.request`: a person who reads supplier rates asks for the order's PDF. It
 * answers the file of the order's current version (`fileId`), `ready` when the render worker has
 * stored it already; otherwise the worker is asked to print it and the screen waits for the file.
 */
export const RequestPurchaseOrderPdfInput = z.object({ purchaseOrderId: IdSchema }).strict();
export type RequestPurchaseOrderPdfInput = z.infer<typeof RequestPurchaseOrderPdfInput>;

export const PurchaseOrderPdfDto = z
  .object({
    purchaseOrderId: IdSchema,
    entityId: EntityIdSchema,
    fileId: IdSchema,
    ready: z.boolean(),
  })
  .strict();
export type PurchaseOrderPdfDto = z.infer<typeof PurchaseOrderPdfDto>;

/**
 * What of an order is in already, line by line in its purchase unit: what the receiving page showed
 * when the person began to count, and what a receipt sends back (`seen`), so that goods another
 * person has saved meanwhile are not counted twice. The lines have no order of their own.
 */
export const ReceivedAsReadDto = z.object({
  received: z
    .array(z.object({ poLineId: IdSchema, qty: StockQtySchema }))
    .max(PO_LINES_MAX)
    .transform((lines) => lines.toSorted((a, b) => (a.poLineId < b.poLineId ? -1 : 1))),
});
export type ReceivedAsReadDto = z.infer<typeof ReceivedAsReadDto>;

/**
 * `procurement.grn.post`: goods received against a sent purchase order, line by line, in the
 * line's purchase unit, into a bin of the order's hub (its receiving bin when none is named); a
 * serial-tracked item's serials, scanned or typed, exactly as many as the stock units received.
 * `seen` is what was in already when the person counted; when more or less is in by now the receipt
 * is refused with who changed it (`changed_since_read`).
 */
export const GoodsReceiptLineInput = z
  .object({
    poLineId: IdSchema,
    qty: QuantitySchema,
    binId: IdSchema.nullable().optional(),
    serialNos: z.array(SerialNoSchema).max(RECEIPT_SERIALS_MAX).optional(),
    // J8: the DCR certificate number for every serial of a DCR item's line, typed or scanned.
    dcrCertificateNo: DcrCertificateNoSchema.optional(),
  })
  .strict();
export type GoodsReceiptLineInput = z.input<typeof GoodsReceiptLineInput>;

export const PostGoodsReceiptInput = z
  .object({
    purchaseOrderId: IdSchema,
    seen: ReceivedAsReadDto,
    vendorInvoiceNo: z.string().trim().min(1).max(40).nullable().optional(),
    vendorInvoiceDate: CalendarDateSchema.nullable().optional(),
    lines: z
      .array(GoodsReceiptLineInput)
      .min(1)
      .max(PO_LINES_MAX)
      .refine((lines) => new Set(lines.map((l) => l.poLineId)).size === lines.length, {
        error: 'each line once',
      }),
  })
  .strict();
export type PostGoodsReceiptInput = z.input<typeof PostGoodsReceiptInput>;

/** `procurement.grn.reverse`: the whole receipt, with a reason. */
export const ReverseGoodsReceiptInput = z.object({ receiptId: IdSchema, reason: Reason }).strict();
export type ReverseGoodsReceiptInput = z.infer<typeof ReverseGoodsReceiptInput>;

/**
 * `details.movedOn` of a receipt that cannot be taken back: the newest movement of its goods since,
 * out of the receipt's bin or, of an item with a serial number, any. No cost.
 */
export const ReceiptMovedOnDto = z
  .object({
    item: z.string(),
    unit: ItemUnitSchema,
    qty: StockQtySchema,
    serialNo: z.string().nullable(),
    reason: StockReasonSchema,
    /** The codes of its bins; none on the side where the goods came into stock or left it. */
    from: z.string().nullable(),
    to: z.string().nullable(),
    movedAt: z.iso.datetime(),
    /** A person may still reverse it by hand, with the right to. */
    byHand: z.boolean(),
  })
  .strict();
export type ReceiptMovedOnDto = z.infer<typeof ReceiptMovedOnDto>;

/** What the receipt commands answer: no rate. */
export const GoodsReceiptRefDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    grnNo: z.string(),
    purchaseOrderId: IdSchema,
    state: GoodsReceiptStateSchema,
    purchaseOrderState: PurchaseOrderStateSchema,
    movementCount: z.number().int().min(0),
  })
  .strict();
export type GoodsReceiptRefDto = z.infer<typeof GoodsReceiptRefDto>;

/** A quantity of a reorder rule, in the stock unit: at most three decimals. */
const RuleQty = z
  .string()
  .trim()
  .regex(/^\d{1,9}(\.\d{1,3})?$/);

/** The rule of an item at a hub as its form showed it; null where it had none. */
export const ReorderRuleAsRead = z.object({
  reorderLevel: StockQtySchema.nullable(),
  reorderQty: StockQtySchema.nullable(),
});
export type ReorderRuleAsRead = z.infer<typeof ReorderRuleAsRead>;

/** `procurement.reorder_rule.set`: one rule per company, item and hub, made or changed. */
export const SetReorderRuleInput = z
  .object({
    entityId: EntityIdSchema,
    itemId: IdSchema,
    warehouseId: IdSchema,
    reorderLevel: RuleQty,
    reorderQty: RuleQty.refine((v) => Number(v) > 0, { error: 'above zero' }),
    seen: ReorderRuleAsRead.strict(),
  })
  .strict();
export type SetReorderRuleInput = z.input<typeof SetReorderRuleInput>;

/** `procurement.reorder_rule.remove`. */
export const RemoveReorderRuleInput = z.object({ ruleId: IdSchema }).strict();
export type RemoveReorderRuleInput = z.infer<typeof RemoveReorderRuleInput>;

export const ReorderRuleDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    itemId: IdSchema,
    warehouseId: IdSchema,
    reorderLevel: StockQtySchema,
    reorderQty: StockQtySchema,
  })
  .strict();
export type ReorderRuleDto = z.infer<typeof ReorderRuleDto>;

/** `procurement.reorder.draft` (the platform's reorder job), one company at a time. */
export const DraftReorderInput = z.object({ entityId: EntityIdSchema }).strict();
export type DraftReorderInput = z.infer<typeof DraftReorderInput>;

export const ReorderDraftDto = z
  .object({
    entityId: EntityIdSchema,
    purchaseOrderIds: z.array(IdSchema),
    /** Items below their level with no preferred active vendor: nothing drafted for them. */
    itemsWithoutVendor: z.number().int().min(0),
  })
  .strict();
export type ReorderDraftDto = z.infer<typeof ReorderDraftDto>;

/** A purchase order line as every reader of the order sees it: no rate, no amount. */
export const PurchaseOrderLineDto = z
  .object({
    id: IdSchema,
    lineNo: z.number().int().min(1),
    itemId: IdSchema,
    sku: z.string(),
    itemName: z.string(),
    isSerialTracked: z.boolean(),
    serialPattern: z.string().nullable(),
    // J8: a DCR item's line takes the DCR certificate number at receipt.
    isDcr: z.boolean(),
    qty: StockQtySchema,
    /** The pack it was ordered in, which its quantity and rate are in. */
    purchaseUnit: ItemUnitSchema,
    stockUnit: ItemUnitSchema,
    unitFactor: StockQtySchema,
    /** How the item is bought today: what a draft's line is written in from now on. */
    boughtIn: ItemPackDto,
    qtyReceived: StockQtySchema,
    hsn: z.string(),
    taxRatePct: z.string().nullable(),
  })
  .strict();
export type PurchaseOrderLineDto = z.infer<typeof PurchaseOrderLineDto>;

/** A line with its rate and amount: only for a reader holding `procurement.rate.read`. */
export const PurchaseOrderLineWithRateDto = PurchaseOrderLineDto.extend({
  unitRate: RateSchema.nullable(),
  amount: MoneySchema.nullable(),
  quoteId: IdSchema.nullable(),
}).strict();
export type PurchaseOrderLineWithRateDto = z.infer<typeof PurchaseOrderLineWithRateDto>;

const orderFields = {
  id: IdSchema,
  entityId: EntityIdSchema,
  poNo: z.string(),
  vendorId: IdSchema,
  vendorName: z.string(),
  /** Whether the vendor was archived since: a draft to one is not approved, and none is sent new. */
  vendorArchived: z.boolean(),
  deliverToWarehouseId: IdSchema,
  hubName: z.string(),
  state: PurchaseOrderStateSchema,
  source: PurchaseOrderSourceSchema,
  expectedAt: CalendarDateSchema.nullable(),
  /** Past its expected date by `WORKSHOP_DEFAULTS.procurement.overdueAfterDays`, still open. */
  overdue: z.boolean(),
  draftedBy: IdSchema,
  draftedByName: z.string().nullable(),
  approvedBy: IdSchema.nullable(),
  approvedByName: z.string().nullable(),
  approvedAt: z.string().nullable(),
  sentAt: z.string().nullable(),
  sentVia: PurchaseOrderSentViaSchema.nullable(),
  cancelReason: z.string().nullable(),
  closeReason: z.string().nullable(),
  vendorStateCode: z.string().nullable(),
  placeOfSupplyStateCode: z.string(),
  notes: z.string().nullable(),
  createdAt: z.string(),
  /** When it was last written, which an approval names; null in the copy the PDF is printed from. */
  updatedAt: z.string().nullable(),
};

/** A purchase order as every reader sees it (the General Manager, the Store Manager): no values. */
export const PurchaseOrderDto = z
  .object({ ...orderFields, lines: z.array(PurchaseOrderLineDto) })
  .strict();
export type PurchaseOrderDto = z.infer<typeof PurchaseOrderDto>;

/** The tax split and totals of an order whose every line has its rate and GST rate. */
export const PurchaseOrderTotalsDto = z
  .object({
    subtotal: MoneySchema,
    cgst: MoneySchema,
    sgst: MoneySchema,
    igst: MoneySchema,
    taxTotal: MoneySchema,
    roundOff: SignedMoneySchema,
    grandTotal: MoneySchema,
  })
  .strict();
export type PurchaseOrderTotalsDto = z.infer<typeof PurchaseOrderTotalsDto>;

/**
 * What may keep the reader from approving a draft, in the order the approval asks: a vendor who was
 * archived, a line without its rate or GST rate (or no line), their own draft, a total at or above
 * their limit. Each is the reason the approval itself refuses with.
 */
export const PURCHASE_ORDER_APPROVAL_HOLDS = [
  'purchase_order_vendor_inactive',
  'po_lines_incomplete',
  'po_self_approval',
  'po_approval_limit',
] as const;
export const PurchaseOrderApprovalHoldSchema = z.enum(PURCHASE_ORDER_APPROVAL_HOLDS);
export type PurchaseOrderApprovalHold = z.infer<typeof PurchaseOrderApprovalHoldSchema>;

/** A purchase order with its rates and totals: only for a reader holding `procurement.rate.read`. */
export const PurchaseOrderWithRatesDto = z
  .object({
    ...orderFields,
    lines: z.array(PurchaseOrderLineWithRateDto),
    /** Null until every line has its rate and GST rate. */
    totals: PurchaseOrderTotalsDto.nullable(),
    /** What keeps the reader from approving this draft; empty in any other state. */
    approvalHolds: z.array(PurchaseOrderApprovalHoldSchema),
  })
  .strict();
export type PurchaseOrderWithRatesDto = z.infer<typeof PurchaseOrderWithRatesDto>;

/** Procurement › Orders: a page of a company's purchase orders in one state, newest first. */
export const ListPurchaseOrdersInput = z
  .object({
    entityId: EntityIdSchema,
    state: PurchaseOrderStateSchema,
    cursor: z.string().max(1024).optional(),
    limit: z.number().int().min(1).max(200).default(50),
  })
  .strict();
export type ListPurchaseOrdersInput = z.input<typeof ListPurchaseOrdersInput>;

export const PurchaseOrderRowDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    poNo: z.string(),
    vendorName: z.string(),
    hubName: z.string(),
    state: PurchaseOrderStateSchema,
    source: PurchaseOrderSourceSchema,
    expectedAt: CalendarDateSchema.nullable(),
    overdue: z.boolean(),
    lineCount: z.number().int().min(0),
    createdAt: z.string(),
  })
  .strict();
export type PurchaseOrderRowDto = z.infer<typeof PurchaseOrderRowDto>;

export const PurchaseOrderPageDto = z
  .object({
    items: z.array(PurchaseOrderRowDto),
    nextCursor: z.string().nullable(),
    /** The company's reorder drafts no person has opened yet: the alerts on top of the list. */
    reorderAlerts: z.array(PurchaseOrderRowDto),
    /** How many orders the company has in each state. */
    counts: z.record(z.string(), z.number().int().min(0)),
  })
  .strict();
export type PurchaseOrderPageDto = z.infer<typeof PurchaseOrderPageDto>;

export const GetPurchaseOrderInput = z.object({ purchaseOrderId: IdSchema }).strict();
export type GetPurchaseOrderInput = z.infer<typeof GetPurchaseOrderInput>;

/** Procurement › Receipts: a page of a company's goods receipts, newest first. */
export const ListGoodsReceiptsInput = z
  .object({
    entityId: EntityIdSchema,
    purchaseOrderId: IdSchema.optional(),
    cursor: z.string().max(1024).optional(),
    limit: z.number().int().min(1).max(200).default(50),
  })
  .strict();
export type ListGoodsReceiptsInput = z.input<typeof ListGoodsReceiptsInput>;

export const GoodsReceiptRowDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    grnNo: z.string(),
    purchaseOrderId: IdSchema,
    poNo: z.string(),
    vendorName: z.string(),
    hubName: z.string(),
    state: GoodsReceiptStateSchema,
    receivedAt: z.string(),
    receivedByName: z.string().nullable(),
    vendorInvoiceNo: z.string().nullable(),
    lineCount: z.number().int().min(0),
    serialCount: z.number().int().min(0),
  })
  .strict();
export type GoodsReceiptRowDto = z.infer<typeof GoodsReceiptRowDto>;

export const GoodsReceiptPageDto = z
  .object({ items: z.array(GoodsReceiptRowDto), nextCursor: z.string().nullable() })
  .strict();
export type GoodsReceiptPageDto = z.infer<typeof GoodsReceiptPageDto>;

/** A bin goods may be received into at the order's hub. */
export const ReceivingBinDto = z
  .object({
    id: IdSchema,
    code: z.string(),
    kind: z.enum(['receiving', 'storage', 'quarantine']),
  })
  .strict();
export type ReceivingBinDto = z.infer<typeof ReceivingBinDto>;

/** A receipt of the order as the receiving page names it: what came in, and who saved it when. */
export const ReceivedBeforeDto = z
  .object({
    id: IdSchema,
    grnNo: z.string(),
    state: GoodsReceiptStateSchema,
    /** Who saved it and when; of a reversed one, who took it back and when. */
    byName: z.string().nullable(),
    at: z.iso.datetime(),
    lines: z.array(z.object({ poLineId: IdSchema, qty: StockQtySchema }).strict()),
  })
  .strict();
export type ReceivedBeforeDto = z.infer<typeof ReceivedBeforeDto>;

/**
 * Receive goods: the order as every reader sees it, the bins of its hub, and what is in already: by
 * line, which the receipt sends back as `seen`, and by receipt, the last first.
 */
export const ReceiveGoodsDto = z
  .object({
    order: PurchaseOrderDto,
    bins: z.array(ReceivingBinDto),
    received: ReceivedAsReadDto.shape.received,
    receipts: z.array(ReceivedBeforeDto),
  })
  .strict();
export type ReceiveGoodsDto = z.infer<typeof ReceiveGoodsDto>;

/** The reorder rules of an item in a company, for its stock card. */
export const ListReorderRulesInput = z
  .object({ entityId: EntityIdSchema, itemId: IdSchema })
  .strict();
export type ListReorderRulesInput = z.infer<typeof ListReorderRulesInput>;

export const ReorderRuleRowDto = ReorderRuleDto.extend({ hubName: z.string() }).strict();
export type ReorderRuleRowDto = z.infer<typeof ReorderRuleRowDto>;
