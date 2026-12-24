import { z } from 'zod';
import { ItemCategorySchema, ItemUnitSchema } from '../catalogue/enums';
import { E164Schema } from '../crm/phone';
import { EntityIdSchema, IdSchema } from '../ids';
import { SerialNoSchema, StockQtySchema } from '../inventory/stock';
import { CalendarDateSchema } from '../tax/engine';
import {
  GoodsReceiptStateSchema,
  PurchaseOrderApprovalHoldSchema,
  PurchaseOrderSourceSchema,
  PurchaseOrderStateSchema,
  PurchaseOrderTotalsDto,
} from './orders';
import { VendorKindSchema } from './vendors';

/**
 * The buying screens' lists (vs-buying): what somebody must do about the purchase orders, what came
 * in on one, and the vendors with what is open with them. A list reads the company it is given, or
 * every company of the request when it is given none.
 *
 * No shape here carries a rate, an amount or a total but `PurchaseOrderWorthDto`, which is asked for
 * by a read of its own by a holder of `procurement.rate.read`. The others say nothing of rates: not
 * that one is missing, not by their order, a count, a search or a filter.
 */

/** A tab counts up to this many rows; at this number it says "99+". */
export const BUYING_TAB_COUNT_LIMIT = 100;
const TabCount = z.number().int().min(0).max(BUYING_TAB_COUNT_LIMIT);

const Search = z.string().trim().min(1).max(80);
const Cursor = z.string().max(1024);
const Limit = z.number().int().min(1).max(100).default(50);

/**
 * The views of the orders: what needs somebody, what is on its way from a vendor, what came in or
 * ended; and `open`, every order that has not ended, drafts too, for the vendor's page and the one
 * address of all the orders open with a vendor.
 */
export const PURCHASE_WORK_VIEWS = ['attention', 'due', 'received', 'open'] as const;
export const PurchaseWorkViewSchema = z.enum(PURCHASE_WORK_VIEWS);
export type PurchaseWorkView = z.infer<typeof PurchaseWorkViewSchema>;

/**
 * One kind of row of a view: drafts a person wrote (`approve`), drafts the reorder job made and
 * nobody has opened yet (`reorder`), approved orders not sent (`send`), orders past their day
 * (`late`), and the cancelled ones, which `received` holds only when they are asked for.
 */
export const PURCHASE_WORK_KINDS = ['approve', 'reorder', 'send', 'late', 'cancelled'] as const;
export const PurchaseWorkKindSchema = z.enum(PURCHASE_WORK_KINDS);
export type PurchaseWorkKind = z.infer<typeof PurchaseWorkKindSchema>;

/** The kinds a view may be narrowed to. */
export const PURCHASE_WORK_KINDS_OF: Readonly<
  Record<PurchaseWorkView, readonly PurchaseWorkKind[]>
> = {
  attention: ['approve', 'reorder', 'send', 'late'],
  due: ['late'],
  received: ['cancelled'],
  open: ['late'],
};

/**
 * What `/procurement/orders?view=` opens: the three views, and the addresses other screens link to
 * (Home's "to approve", "late" and "due in"), so that a link opens exactly the rows it named.
 */
export const PURCHASE_WORK_ADDRESSES = {
  attention: { view: 'attention' },
  due: { view: 'due' },
  received: { view: 'received' },
  approve: { view: 'attention', only: 'approve' },
  late: { view: 'attention', only: 'late' },
  open: { view: 'open' },
} as const satisfies Readonly<Record<string, { view: PurchaseWorkView; only?: PurchaseWorkKind }>>;

export const ListPurchaseWorkInput = z
  .object({
    /** One company; left out, every company of the request. */
    entityId: EntityIdSchema.optional(),
    /** Left out, the view the caller's work opens on: `purchaseWorkOpensOn()`. */
    view: PurchaseWorkViewSchema.optional(),
    only: PurchaseWorkKindSchema.optional(),
    hubId: IdSchema.optional(),
    vendorId: IdSchema.optional(),
    /** Part of the order's number, of its vendor's name, or of the name or code of an item on it. */
    search: Search.optional(),
    cursor: Cursor.optional(),
    limit: Limit,
  })
  .strict()
  .refine(
    (v) =>
      v.only === undefined ||
      (v.view !== undefined && PURCHASE_WORK_KINDS_OF[v.view].includes(v.only)),
    { error: 'a kind of row this view does not hold', path: ['only'] },
  );
export type ListPurchaseWorkInput = z.input<typeof ListPurchaseWorkInput>;

/** What an order waits for: the word beside it and the one button it may have. */
export const PURCHASE_WAITS = ['late', 'reorder', 'approval', 'send', 'goods'] as const;
export const PurchaseWaitSchema = z.enum(PURCHASE_WAITS);
export type PurchaseWait = z.infer<typeof PurchaseWaitSchema>;

export const PurchaseWorkRowDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    poNo: z.string(),
    vendorId: IdSchema,
    vendorName: z.string(),
    /** Nothing more can be ordered from it: a draft to it can only be cancelled. */
    vendorArchived: z.boolean(),
    hubId: IdSchema,
    hubName: z.string(),
    state: PurchaseOrderStateSchema,
    source: PurchaseOrderSourceSchema,
    /** Null once the order is received, closed or cancelled. */
    waitsFor: PurchaseWaitSchema.nullable(),
    expectedAt: CalendarDateSchema.nullable(),
    /** Past its day by the workshop's days and still open; an order not sent yet may be too. */
    overdue: z.boolean(),
    /** The days since the day it was due, when it is overdue. */
    daysLate: z.number().int().min(1).nullable(),
    /** The item of its first line, and how many other lines it has. */
    firstItem: z.string(),
    moreItems: z.number().int().min(0),
    /** The vendor's first person, whom to call about it. */
    personName: z.string().nullable(),
    createdAt: z.iso.datetime(),
    approvedAt: z.iso.datetime().nullable(),
    sentAt: z.iso.datetime().nullable(),
    /** Its last receipt that stands. */
    lastReceipt: z
      .object({
        grnNo: z.string(),
        receivedAt: z.iso.datetime(),
        vendorInvoiceNo: z.string().nullable(),
      })
      .strict()
      .nullable(),
  })
  .strict();
export type PurchaseWorkRowDto = z.infer<typeof PurchaseWorkRowDto>;

export const PurchaseWorkPageDto = z
  .object({
    /** The view the page is of, chosen for the caller when none was named. */
    view: PurchaseWorkViewSchema,
    items: z.array(PurchaseWorkRowDto),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type PurchaseWorkPageDto = z.infer<typeof PurchaseWorkPageDto>;

export const ReadPurchaseTabsInput = z.object({ entityId: EntityIdSchema.optional() }).strict();
export type ReadPurchaseTabsInput = z.input<typeof ReadPurchaseTabsInput>;

/** The numbers beside the tabs, whatever the list is narrowed to. */
export const PurchaseTabsDto = z
  .object({ attention: TabCount, due: TabCount, received: TabCount })
  .strict();
export type PurchaseTabsDto = z.infer<typeof PurchaseTabsDto>;

/** The totals of a page of orders, for a holder of `procurement.rate.read` alone. */
export const ReadPurchaseOrderWorthInput = z
  .object({ purchaseOrderIds: z.array(IdSchema).min(1).max(100) })
  .strict();
export type ReadPurchaseOrderWorthInput = z.infer<typeof ReadPurchaseOrderWorthInput>;

/**
 * What an order comes to with GST, as the tax engine works it out, with the time it was last
 * written: the two values `procurement.po.approve` takes (`seenTotal`, `seenUpdatedAt`).
 */
export const PurchaseOrderWorthDto = z
  .object({
    /** The order's. */
    id: IdSchema,
    updatedAt: z.iso.datetime(),
    /** Null while a line has no rate or no GST rate. */
    totals: PurchaseOrderTotalsDto.nullable(),
    /** What keeps the reader from approving this draft; empty in any other state. */
    approvalHolds: z.array(PurchaseOrderApprovalHoldSchema),
  })
  .strict();
export type PurchaseOrderWorthDto = z.infer<typeof PurchaseOrderWorthDto>;

/** The orders asked about that the caller reads; one they do not is left out. */
export const PurchaseOrdersWorthDto = z.object({ items: z.array(PurchaseOrderWorthDto) }).strict();
export type PurchaseOrdersWorthDto = z.infer<typeof PurchaseOrdersWorthDto>;

/** Whom to call at a vendor: the first of its people. */
export const VendorPersonDto = z
  .object({
    name: z.string(),
    role: z.string().nullable(),
    phone: E164Schema.nullable(),
  })
  .strict();
export type VendorPersonDto = z.infer<typeof VendorPersonDto>;

export const ReadPurchaseArrivalsInput = z.object({ purchaseOrderId: IdSchema }).strict();
export type ReadPurchaseArrivalsInput = z.infer<typeof ReadPurchaseArrivalsInput>;

/** One line of a receipt: what came, into which bin, with its serial numbers. */
export const ArrivalLineDto = z
  .object({
    id: IdSchema,
    itemId: IdSchema,
    sku: z.string(),
    itemName: z.string(),
    /** In the order's purchase unit, as the vendor's paper has it. */
    qty: StockQtySchema,
    purchaseUnit: ItemUnitSchema,
    binCode: z.string(),
    /** Into a bin where goods are held for checking, not into the stock that may be sold. */
    held: z.boolean(),
    serials: z.array(z.object({ id: IdSchema, serialNo: SerialNoSchema }).strict()),
  })
  .strict();
export type ArrivalLineDto = z.infer<typeof ArrivalLineDto>;

export const ArrivalDto = z
  .object({
    id: IdSchema,
    grnNo: z.string(),
    state: GoodsReceiptStateSchema,
    receivedAt: z.iso.datetime(),
    receivedByName: z.string().nullable(),
    vendorInvoiceNo: z.string().nullable(),
    vendorInvoiceDate: CalendarDateSchema.nullable(),
    /** Who took a reversed receipt back, when and why; null while it stands. */
    reversal: z
      .object({ at: z.iso.datetime(), byName: z.string().nullable(), reason: z.string() })
      .strict()
      .nullable(),
    lines: z.array(ArrivalLineDto),
  })
  .strict();
export type ArrivalDto = z.infer<typeof ArrivalDto>;

/** What came in on an order, the newest receipt first, and whom to call about the rest. */
export const PurchaseArrivalsDto = z
  .object({
    purchaseOrderId: IdSchema,
    receipts: z.array(ArrivalDto),
    person: VendorPersonDto.nullable(),
  })
  .strict();
export type PurchaseArrivalsDto = z.infer<typeof PurchaseArrivalsDto>;

export const VENDOR_WORK_VIEWS = ['suppliers', 'contractors', 'archived'] as const;
export const VendorWorkViewSchema = z.enum(VENDOR_WORK_VIEWS);
export type VendorWorkView = z.infer<typeof VendorWorkViewSchema>;

export const ListVendorWorkInput = z
  .object({
    view: VendorWorkViewSchema.default('suppliers'),
    /** Only vendors that supply an item of this kind. */
    category: ItemCategorySchema.optional(),
    /** Part of the name, the GSTIN, the town, or the name or code of an item it supplies. */
    search: Search.optional(),
    cursor: Cursor.optional(),
    limit: Limit,
  })
  .strict();
export type ListVendorWorkInput = z.input<typeof ListVendorWorkInput>;

export const VendorWorkRowDto = z
  .object({
    id: IdSchema,
    name: z.string(),
    city: z.string().nullable(),
    kind: VendorKindSchema,
    isActive: z.boolean(),
    person: VendorPersonDto.nullable(),
    /** The kinds of goods it supplies, the kind with the most items first. */
    goods: z.array(ItemCategorySchema),
    leadTimeDays: z.number().int().nullable(),
    /**
     * The orders open with it in the companies of the request, and how many of them are late; null
     * for a caller who reads no purchase order, which is not the same as none.
     */
    orders: z
      .object({ open: z.number().int().min(0), late: z.number().int().min(0) })
      .strict()
      .nullable(),
  })
  .strict();
export type VendorWorkRowDto = z.infer<typeof VendorWorkRowDto>;

export const VendorWorkPageDto = z
  .object({ items: z.array(VendorWorkRowDto), nextCursor: z.string().nullable() })
  .strict();
export type VendorWorkPageDto = z.infer<typeof VendorWorkPageDto>;

export const VendorTabsDto = z
  .object({ suppliers: TabCount, contractors: TabCount, archived: TabCount })
  .strict();
export type VendorTabsDto = z.infer<typeof VendorTabsDto>;
