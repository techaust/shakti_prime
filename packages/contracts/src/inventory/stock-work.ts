import { z } from 'zod';
import { ItemCategorySchema, ItemUnitSchema, MoneySchema, RateSchema } from '../catalogue/enums';
import { EntityIdSchema, IdSchema } from '../ids';
import { BinDto, HubDto, StockQtySchema } from './stock';

/**
 * The Stock screens' lists and the item's page (vs-stock). A list reads the company it is given,
 * or every company of the request when it is given none. No DTO here carries a rate, an amount or
 * a cost but two, each asked for by its own read: `ItemVendorRatesDto` (`procurement.rate.read`)
 * and `ItemValueDto` (`finance.cost.read`).
 */

/** A tab counts up to this many rows; at this number it says "99+". */
export const TAB_COUNT_LIMIT = 100;
export const TabCountSchema = z.number().int().min(0).max(TAB_COUNT_LIMIT);

/** A sum of quantities over an item's bins or orders: never negative, three decimals. */
export const StockTotalSchema = z.string().regex(/^\d{1,12}\.\d{3}$/);

const Search = z.string().trim().min(1).max(80);
const Cursor = z.string().max(1024);
const Limit = z.number().int().min(1).max(100).default(50);

/** What both lists of Stock are filtered by. */
const stockFilters = {
  /** One company; left out, every company of the request. */
  entityId: EntityIdSchema.optional(),
  hubId: IdSchema.optional(),
  category: ItemCategorySchema.optional(),
  /** The start of a stock code, or words of the item's name. */
  search: Search.optional(),
  cursor: Cursor.optional(),
  limit: Limit,
};

const HubRef = z.object({ hubId: IdSchema, hubName: z.string() }).strict();

/** The item a row of a stock list is about, in one company. */
const itemFields = {
  entityId: EntityIdSchema,
  itemId: IdSchema,
  sku: z.string(),
  itemName: z.string(),
  unit: ItemUnitSchema,
  category: ItemCategorySchema,
};

/** What the overview counts of the items a company holds, each a list of its own. */
export const STOCK_ITEMS_ONLY = ['to_put_away', 'no_movement', 'in_quarantine'] as const;
export const StockItemsOnlySchema = z.enum(STOCK_ITEMS_ONLY);
export type StockItemsOnly = z.infer<typeof StockItemsOnlySchema>;

/** All items: each item a company holds, once. */
export const ListStockItemsInput = z
  .object({
    ...stockFilters,
    /**
     * Only what still stands in a receiving bin, what has not moved for the workshop's days, or what
     * stands in a quarantine bin.
     */
    only: StockItemsOnlySchema.optional(),
  })
  .strict();
export type ListStockItemsInput = z.input<typeof ListStockItemsInput>;

export const StockItemRowDto = z
  .object({
    ...itemFields,
    onHand: StockTotalSchema,
    /** Held for orders. */
    held: StockTotalSchema,
    /** On hand less held, in storage bins alone. */
    free: StockTotalSchema,
    /** Where it stands: each hub that has some, by the hub's code. */
    places: z.array(HubRef.extend({ onHand: StockTotalSchema }).strict()),
    /** Whether it is on the Running low list too. */
    runningLow: z.boolean(),
  })
  .strict();
export type StockItemRowDto = z.infer<typeof StockItemRowDto>;

/** A hub under a live stock count, whose quantities the reader may not see until it ends. */
export const HiddenHubDto = HubRef.extend({ entityId: EntityIdSchema }).strict();
export type HiddenHubDto = z.infer<typeof HiddenHubDto>;

export const StockItemPageDto = z
  .object({
    items: z.array(StockItemRowDto),
    nextCursor: z.string().nullable(),
    /** Filled only for a counter who cannot adjust stock; empty for everyone else. */
    hiddenHubs: z.array(HiddenHubDto),
  })
  .strict();
export type StockItemPageDto = z.infer<typeof StockItemPageDto>;

/** What an item that runs low needs, the most pressing first: the order of the list. */
export const LOW_STOCK_NEEDS = [
  'order_waiting',
  'nothing_ordered',
  'order_late',
  'order_drafted',
  'due_in',
] as const;
export const LowStockNeedSchema = z.enum(LOW_STOCK_NEEDS);
export type LowStockNeed = z.infer<typeof LowStockNeedSchema>;

/** Running low: below a reorder level at a hub, or waited for by an order. */
export const ListRunningLowInput = z
  .object({
    ...stockFilters,
    /** One item, for its own page: a row when it runs low, else none. */
    itemId: IdSchema.optional(),
  })
  .strict();
export type ListRunningLowInput = z.input<typeof ListRunningLowInput>;

const OrderRef = z
  .object({ id: IdSchema, poNo: z.string(), expectedAt: z.iso.date().nullable() })
  .strict();

/** What open purchase orders bring of an item: quantities and days, never a rate. */
export const ItemSupplyDto = z
  .object({
    /** Still to come on approved, sent and partly received orders, in the stock unit. */
    dueIn: StockTotalSchema,
    /** The next day some of it is expected, from today on; null when no order says. */
    nextDueOn: z.iso.date().nullable(),
    /** The order that brings some of it next, of those not late; one without a day comes last. */
    nextOrder: OrderRef.nullable(),
    /** The order that is late the longest, by the workshop's days. */
    lateOrder: OrderRef.nullable(),
    /** The newest drafted order, which brings nothing until it is approved. */
    draftOrder: OrderRef.nullable(),
  })
  .strict();
export type ItemSupplyDto = z.infer<typeof ItemSupplyDto>;

/** The orders an item is short for. */
export const ItemWaitingDto = z
  .object({ orders: z.number().int().min(0), qty: StockTotalSchema })
  .strict();
export type ItemWaitingDto = z.infer<typeof ItemWaitingDto>;

export const RunningLowRowDto = z
  .object({
    ...itemFields,
    need: LowStockNeedSchema,
    free: StockTotalSchema,
    held: StockTotalSchema,
    waiting: ItemWaitingDto,
    supply: ItemSupplyDto,
    /** Whether a vendor is marked as preferred, so that a reorder can be drafted by itself. */
    hasPreferredVendor: z.boolean(),
    /** The hubs where it is below its reorder level, by code; empty when only an order waits. */
    lowAt: z.array(
      HubRef.extend({ free: StockTotalSchema, reorderLevel: StockTotalSchema }).strict(),
    ),
    /** Whether a live count hides some of its stock from this reader, so the figures are partial. */
    hiddenByCount: z.boolean(),
  })
  .strict();
export type RunningLowRowDto = z.infer<typeof RunningLowRowDto>;

export const RunningLowPageDto = z
  .object({
    items: z.array(RunningLowRowDto),
    nextCursor: z.string().nullable(),
    /**
     * On a first page, how many the filters leave, up to `TAB_COUNT_LIMIT`, so the page need not
     * ask for its own tab's count; null on a later page.
     */
    count: TabCountSchema.nullable(),
    hiddenHubs: z.array(HiddenHubDto),
  })
  .strict();
export type RunningLowPageDto = z.infer<typeof RunningLowPageDto>;

export const STOCK_TABS = ['running_low', 'items'] as const;
export const StockTabSchema = z.enum(STOCK_TABS);
export type StockTab = z.infer<typeof StockTabSchema>;

/** The numbers beside Stock's tabs, without a filter: only the tabs named are counted. */
export const ReadStockTabsInput = z
  .object({
    entityId: EntityIdSchema.optional(),
    tabs: z.array(StockTabSchema).min(1).max(STOCK_TABS.length),
  })
  .strict();
export type ReadStockTabsInput = z.input<typeof ReadStockTabsInput>;

/** Each number up to `TAB_COUNT_LIMIT`; null for a tab that was not asked for. */
export const StockTabsDto = z
  .object({ runningLow: TabCountSchema.nullable(), items: TabCountSchema.nullable() })
  .strict();
export type StockTabsDto = z.infer<typeof StockTabsDto>;

// --- The item's page -----------------------------------------------------------------------------

export const ItemRefInput = z.object({ entityId: EntityIdSchema, itemId: IdSchema }).strict();
export type ItemRefInput = z.input<typeof ItemRefInput>;

/** The order a row is about: its number and customer only where the reader may read the order. */
const orderFields = {
  orderId: IdSchema,
  soNo: z.string().nullable(),
  customerName: z.string().nullable(),
};

/** An order that waits for the item, in the order free stock goes to them. */
export const ItemWaiterDto = z
  .object({
    ...orderFields,
    needed: StockQtySchema,
    backordered: StockQtySchema,
    queuedAt: z.iso.datetime(),
  })
  .strict();
export type ItemWaiterDto = z.infer<typeof ItemWaiterDto>;

/** Stock of the item held for an order. */
export const ItemHoldDto = z
  .object({
    id: IdSchema,
    ...orderFields,
    hubId: IdSchema,
    hubName: z.string(),
    binCode: z.string(),
    qty: StockQtySchema,
    expiresAt: z.iso.datetime(),
    /** Whether it was held longer already: once only. */
    extended: z.boolean(),
    /** Whether it ends within the days its reminder is sent. */
    endsSoon: z.boolean(),
  })
  .strict();
export type ItemHoldDto = z.infer<typeof ItemHoldDto>;

export const ItemOrdersDto = z
  .object({
    entityId: EntityIdSchema,
    itemId: IdSchema,
    /** All of what waits, also beyond the rows shown. */
    waiting: ItemWaitingDto,
    waiters: z.array(ItemWaiterDto),
    moreWaiters: z.boolean(),
    /** Soonest to end first. */
    holds: z.array(ItemHoldDto),
    moreHolds: z.boolean(),
    supply: ItemSupplyDto,
  })
  .strict();
export type ItemOrdersDto = z.infer<typeof ItemOrdersDto>;

/** Who supplies the item, the preferred vendor first: no rate, for every reader of stock. */
export const ListItemVendorsInput = z.object({ itemId: IdSchema }).strict();
export type ListItemVendorsInput = z.input<typeof ListItemVendorsInput>;

export const ItemSupplierDto = z
  .object({
    vendorId: IdSchema,
    vendorName: z.string(),
    vendorItemCode: z.string().nullable(),
    isPreferred: z.boolean(),
    /** The vendor's own days to deliver, as its record says. */
    leadTimeDays: z.number().int().min(0).nullable(),
  })
  .strict();
export type ItemSupplierDto = z.infer<typeof ItemSupplierDto>;

export const ItemSuppliersDto = z
  .object({ itemId: IdSchema, vendors: z.array(ItemSupplierDto) })
  .strict();
export type ItemSuppliersDto = z.infer<typeof ItemSuppliersDto>;

/** A live quote for the item (`procurement.rate.read`), its rate before GST. */
export const ItemVendorRateDto = z
  .object({
    quoteId: IdSchema,
    vendorId: IdSchema,
    vendorName: z.string(),
    /** The company the quote is for; null for the whole group's. */
    entityId: EntityIdSchema.nullable(),
    rate: RateSchema,
    moq: z.string().nullable(),
    leadTimeDays: z.number().int().min(0).nullable(),
    validUntil: z.iso.date(),
    /** The lowest of the item's live quotes, as Compare quotes marks it. */
    isLowest: z.boolean(),
  })
  .strict();
export type ItemVendorRateDto = z.infer<typeof ItemVendorRateDto>;

export const ItemVendorRatesDto = z
  .object({
    entityId: EntityIdSchema,
    itemId: IdSchema,
    unit: ItemUnitSchema,
    /** The day in India the quotes were judged live on. */
    asOf: z.iso.date(),
    /** Lowest rate first. */
    rates: z.array(ItemVendorRateDto),
  })
  .strict();
export type ItemVendorRatesDto = z.infer<typeof ItemVendorRatesDto>;

/** What a company's stock of the item is worth at cost, by hub (`finance.cost.read`). */
export const ItemValueDto = z
  .object({
    entityId: EntityIdSchema,
    itemId: IdSchema,
    asOf: z.iso.date(),
    rows: z.array(
      HubRef.extend({ qty: StockQtySchema, avgCost: RateSchema, value: MoneySchema }).strict(),
    ),
    total: MoneySchema,
  })
  .strict();
export type ItemValueDto = z.infer<typeof ItemValueDto>;

// --- Hubs and bins -------------------------------------------------------------------------------

/** The hubs in use for a filter or a picker: no bin is read. */
export const HubNamesDto = z
  .object({
    hubs: z.array(HubDto.pick({ id: true, code: true, name: true, kind: true }).strict()),
  })
  .strict();
export type HubNamesDto = z.infer<typeof HubNamesDto>;

/** One hub with a page of its bins, by code. */
export const GetHubInput = z
  .object({
    hubId: IdSchema,
    includeArchived: z.boolean().default(false),
    cursor: Cursor.optional(),
    limit: Limit,
  })
  .strict();
export type GetHubInput = z.input<typeof GetHubInput>;

export const HubPageDto = z
  .object({
    hub: HubDto.omit({ bins: true }).strict(),
    bins: z.array(BinDto),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type HubPageDto = z.infer<typeof HubPageDto>;
