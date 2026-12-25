import { z } from 'zod';
import { ItemCategorySchema, ItemUnitSchema, MoneySchema } from '../catalogue/enums';
import { EntityIdSchema, IdSchema } from '../ids';
import { GoodsReceiptStateSchema, PurchaseOrderStateSchema } from '../procurement/orders';
import { SearchTextSchema } from '../dto/search-text';
import type { StockCountState } from './counts';
import { BinKindSchema, SerialStateSchema, StockReasonSchema } from './enums';
import { StockQtySchema } from './stock';
import type { WarrantyClaimState } from './warranty';

/**
 * The Inventory home, the stock reports and their audited download, and serials in ⌘K (H4,
 * docs/03-roadmap-appendix/phase3.md §8.2; PRD RPT-01 to RPT-03). The home carries counts only,
 * never a value. A report with values has two shapes: the one without values has no value key at
 * all (strict), and is built from a select that never reads a cost or a supplier's rate; the one
 * with values is answered only to a holder of the grant (`finance.cost.read` for costs,
 * `procurement.rate.read` for supplier rates).
 */

const CalendarDate = z.iso.date();
const Cursor = z.string().max(512);
const PageLimit = z.number().int().min(1).max(100).default(50);

/** The most rows one download carries; a report with more is refused, never cut short. */
export const INVENTORY_EXPORT_ROWS_MAX = 10_000;

/** The longest period a report of movements or purchase orders reads, in days, both ends counted. */
export const INVENTORY_REPORT_PERIOD_DAYS_MAX = 366;

// ---------------------------------------------------------------------------------------------
// The home
// ---------------------------------------------------------------------------------------------

/**
 * The home's figures, each a count of the list it links to, in the order the home shows them. The
 * stock counts and the warranty claims have one figure a state, since their lists filter by one
 * state (`?state=`), so each figure's list shows exactly what it counts.
 */
export const INVENTORY_HOME_FIGURES = [
  'toPick',
  'ready',
  'ewayLapsing',
  'reorderAlerts',
  'awaitingApproval',
  'overdueOrders',
  'receiptsToday',
  'countsOpen',
  'countsCounting',
  'countsInReview',
  'claimsRaised',
  'claimsSerialIdentified',
  'claimsReplacementIssued',
  'supplierClaims',
  'toPutAway',
  'belowReorder',
  'noMovement',
  'inQuarantine',
] as const;
export const InventoryHomeFigureSchema = z.enum(INVENTORY_HOME_FIGURES);
export type InventoryHomeFigure = z.infer<typeof InventoryHomeFigureSchema>;

/** The state of the stock counts list each count figure counts and opens (`?state=`). */
export const COUNT_FIGURE_STATES = {
  countsOpen: 'open',
  countsCounting: 'counting',
  countsInReview: 'review',
} as const satisfies Partial<Record<InventoryHomeFigure, StockCountState>>;

/** The state of the warranty claims list each claim figure counts and opens (`?state=`). */
export const CLAIM_FIGURE_STATES = {
  claimsRaised: 'raised',
  claimsSerialIdentified: 'serial_identified',
  claimsReplacementIssued: 'replacement_issued',
  supplierClaims: 'rma_raised',
} as const satisfies Partial<Record<InventoryHomeFigure, WarrantyClaimState>>;

/** One company's home: the figures asked for, those of the lists the viewer opens. */
export const ReadInventoryHomeInput = z
  .object({
    entityId: EntityIdSchema,
    figures: z.array(InventoryHomeFigureSchema).min(1).max(INVENTORY_HOME_FIGURES.length),
  })
  .strict();
export type ReadInventoryHomeInput = z.input<typeof ReadInventoryHomeInput>;

const Count = z.number().int().min(0);

/** A figure not asked for is absent, never zero. */
export const InventoryHomeDto = z
  .object({
    entityId: EntityIdSchema,
    figures: z.partialRecord(InventoryHomeFigureSchema, Count),
    /**
     * Whether a live stock count hides some of the company's stock from the viewer, a counter who
     * cannot adjust stock (H3): the stock health figures leave the counted shelves out.
     */
    hiddenByCount: z.boolean(),
  })
  .strict();
export type InventoryHomeDto = z.infer<typeof InventoryHomeDto>;

// ---------------------------------------------------------------------------------------------
// The reports
// ---------------------------------------------------------------------------------------------

export const INVENTORY_REPORTS = [
  'stock_on_hand',
  'movements',
  'ageing',
  'backorders',
  'purchase_orders',
] as const;
export const InventoryReportSchema = z.enum(INVENTORY_REPORTS);
export type InventoryReport = z.infer<typeof InventoryReportSchema>;

const ItemFacts = {
  itemId: IdSchema,
  sku: z.string(),
  itemName: z.string(),
  unit: ItemUnitSchema,
  category: ItemCategorySchema,
};

// 1. Stock on hand per hub and category ------------------------------------------------------

export const StockOnHandFilters = z
  .object({
    hubId: IdSchema.optional(),
    category: ItemCategorySchema.optional(),
    binKind: BinKindSchema.optional(),
    /** Only reorder rules whose free stock at their hub is below the level. */
    belowReorder: z.boolean().default(false),
  })
  .strict();
export type StockOnHandFilters = z.input<typeof StockOnHandFilters>;

export const StockOnHandInput = StockOnHandFilters.extend({
  entityId: EntityIdSchema,
  cursor: Cursor.optional(),
  limit: PageLimit,
}).strict();
export type StockOnHandInput = z.input<typeof StockOnHandInput>;

/** One item at one hub, in the item's stock unit; quantities are never summed across items. */
export const StockOnHandRowDto = z
  .object({
    ...ItemFacts,
    hubId: IdSchema,
    hubCode: z.string(),
    hubName: z.string(),
    onHand: StockQtySchema,
    reserved: StockQtySchema,
    /** On hand less reserved, in storage bins. */
    free: StockQtySchema,
    inQuarantine: StockQtySchema,
    /** The reorder rule's level, below reorder level only. */
    reorderLevel: StockQtySchema.nullable(),
    /** Still to come on open purchase orders to the hub, shown beside the level, never netted off. */
    onOrder: StockQtySchema.nullable(),
  })
  .strict();
export type StockOnHandRowDto = z.infer<typeof StockOnHandRowDto>;

export const StockOnHandDto = z
  .object({
    report: z.literal('stock_on_hand'),
    entityId: EntityIdSchema,
    rows: z.array(StockOnHandRowDto),
    nextCursor: z.string().nullable(),
    hiddenByCount: z.boolean(),
  })
  .strict();
export type StockOnHandDto = z.infer<typeof StockOnHandDto>;

// 2. Movements by reason and period ------------------------------------------------------------

const PeriodFilters = { from: CalendarDate.optional(), to: CalendarDate.optional() };

export const MovementsFilters = z
  .object({
    ...PeriodFilters,
    /** The movements of one reason, newest first; left out, the count per reason. */
    reason: StockReasonSchema.optional(),
  })
  .strict();
export type MovementsFilters = z.input<typeof MovementsFilters>;

export const MovementsInput = MovementsFilters.extend({
  entityId: EntityIdSchema,
  cursor: Cursor.optional(),
  limit: PageLimit,
}).strict();
export type MovementsInput = z.input<typeof MovementsInput>;

const ReasonCounts = {
  reason: StockReasonSchema,
  movements: Count,
  items: Count,
};

export const MovementReasonRowDto = z.object(ReasonCounts).strict();
export type MovementReasonRowDto = z.infer<typeof MovementReasonRowDto>;

/** With `finance.cost.read`: what came in and went out, at the movements' own costs. */
export const MovementReasonValueRowDto = z
  .object({ ...ReasonCounts, valueIn: MoneySchema, valueOut: MoneySchema })
  .strict();
export type MovementReasonValueRowDto = z.infer<typeof MovementReasonValueRowDto>;

const MovementFacts = {
  id: IdSchema,
  movedAt: z.iso.datetime(),
  itemId: IdSchema,
  sku: z.string(),
  itemName: z.string(),
  unit: ItemUnitSchema,
  qty: StockQtySchema,
  serialNo: z.string().nullable(),
  /** The bins it left and entered, as hub code and bin code. */
  from: z.string().nullable(),
  to: z.string().nullable(),
};

export const MovementRowDto = z.object(MovementFacts).strict();
export type MovementRowDto = z.infer<typeof MovementRowDto>;

/** With `finance.cost.read`: the movement's quantity at its own unit cost. */
export const MovementValueRowDto = z.object({ ...MovementFacts, value: MoneySchema }).strict();
export type MovementValueRowDto = z.infer<typeof MovementValueRowDto>;

const MovementsAnswer = {
  report: z.literal('movements'),
  entityId: EntityIdSchema,
  from: CalendarDate,
  to: CalendarDate,
  /** A live count hides some shelves, and what moved there, from the reader. */
  hiddenByCount: z.boolean(),
};

export const MovementsDto = z.union([
  z
    .object({
      ...MovementsAnswer,
      view: z.literal('reasons'),
      withValues: z.literal(false),
      rows: z.array(MovementReasonRowDto),
    })
    .strict(),
  z
    .object({
      ...MovementsAnswer,
      view: z.literal('reasons'),
      withValues: z.literal(true),
      rows: z.array(MovementReasonValueRowDto),
    })
    .strict(),
  z
    .object({
      ...MovementsAnswer,
      view: z.literal('movements'),
      reason: StockReasonSchema,
      withValues: z.literal(false),
      rows: z.array(MovementRowDto),
      nextCursor: z.string().nullable(),
    })
    .strict(),
  z
    .object({
      ...MovementsAnswer,
      view: z.literal('movements'),
      reason: StockReasonSchema,
      withValues: z.literal(true),
      rows: z.array(MovementValueRowDto),
      nextCursor: z.string().nullable(),
    })
    .strict(),
]);
export type MovementsDto = z.infer<typeof MovementsDto>;

// 3. Ageing ------------------------------------------------------------------------------------

export const StockAgeingFilters = z
  .object({
    /** Only items with no movement for `WORKSHOP_DEFAULTS.stock.noMovementDays`. */
    noMovement: z.boolean().default(false),
  })
  .strict();
export type StockAgeingFilters = z.input<typeof StockAgeingFilters>;

export const StockAgeingInput = StockAgeingFilters.extend({
  entityId: EntityIdSchema,
  cursor: Cursor.optional(),
  limit: PageLimit,
}).strict();
export type StockAgeingInput = z.input<typeof StockAgeingInput>;

const AgeingFacts = {
  ...ItemFacts,
  onHand: StockQtySchema,
  /** The hubs holding it, by code. */
  hubCodes: z.array(z.string()),
  /** Its last movement in the company; null when the viewer reads none. */
  lastMovedAt: z.iso.datetime().nullable(),
  daysSince: Count.nullable(),
  noMovement: z.boolean(),
};

export const StockAgeingRowDto = z.object(AgeingFacts).strict();
export type StockAgeingRowDto = z.infer<typeof StockAgeingRowDto>;

/** With `finance.cost.read`: what it holds at the moving average; null with no average yet. */
export const StockAgeingValueRowDto = z
  .object({ ...AgeingFacts, value: MoneySchema.nullable() })
  .strict();
export type StockAgeingValueRowDto = z.infer<typeof StockAgeingValueRowDto>;

const AgeingAnswer = {
  report: z.literal('ageing'),
  entityId: EntityIdSchema,
  noMovementDays: Count,
  nextCursor: z.string().nullable(),
  hiddenByCount: z.boolean(),
};

export const StockAgeingDto = z.discriminatedUnion('withValues', [
  z
    .object({ ...AgeingAnswer, withValues: z.literal(false), rows: z.array(StockAgeingRowDto) })
    .strict(),
  z
    .object({ ...AgeingAnswer, withValues: z.literal(true), rows: z.array(StockAgeingValueRowDto) })
    .strict(),
]);
export type StockAgeingDto = z.infer<typeof StockAgeingDto>;

// 4. Backorders --------------------------------------------------------------------------------

export const BackordersFilters = z.object({}).strict();
export type BackordersFilters = z.input<typeof BackordersFilters>;

export const BackordersInput = BackordersFilters.extend({
  entityId: EntityIdSchema,
  cursor: Cursor.optional(),
  limit: PageLimit,
}).strict();
export type BackordersInput = z.input<typeof BackordersInput>;

export const StockBackorderRowDto = z
  .object({
    id: IdSchema,
    ...ItemFacts,
    waiting: StockQtySchema,
    queuedAt: z.iso.datetime(),
    /** The order, only where the viewer reads it or sends it. */
    salesOrderId: IdSchema.nullable(),
    soNo: z.string().nullable(),
    /** The soonest expected date of an open purchase order still bringing the item. */
    expectedOn: CalendarDate.nullable(),
  })
  .strict();
export type StockBackorderRowDto = z.infer<typeof StockBackorderRowDto>;

export const BackordersDto = z
  .object({
    report: z.literal('backorders'),
    entityId: EntityIdSchema,
    rows: z.array(StockBackorderRowDto),
    nextCursor: z.string().nullable(),
  })
  .strict();
export type BackordersDto = z.infer<typeof BackordersDto>;

// 5. Purchase orders against receipts per vendor ---------------------------------------------

/**
 * Per vendor for a period; or, with no period, one list the home's purchasing figures open: the
 * orders overdue now, the reorder alerts, the other drafts waiting for approval, and the goods
 * received today.
 */
export const PURCHASE_ORDER_REPORT_VIEWS = [
  'vendors',
  'overdue',
  'reorder_alerts',
  'awaiting_approval',
  'received_today',
] as const;
export const PurchaseOrderReportViewSchema = z.enum(PURCHASE_ORDER_REPORT_VIEWS);
export type PurchaseOrderReportView = z.infer<typeof PurchaseOrderReportViewSchema>;

export const PurchaseOrderReportFilters = z
  .object({
    ...PeriodFilters,
    /** Per vendor for orders made in the period, or one of the lists with no period. */
    view: PurchaseOrderReportViewSchema.default('vendors'),
  })
  .strict();
export type PurchaseOrderReportFilters = z.input<typeof PurchaseOrderReportFilters>;

export const PurchaseOrderReportInput = PurchaseOrderReportFilters.extend({
  entityId: EntityIdSchema,
  cursor: Cursor.optional(),
  limit: PageLimit,
}).strict();
export type PurchaseOrderReportInput = z.input<typeof PurchaseOrderReportInput>;

const VendorCounts = {
  vendorId: IdSchema,
  vendorName: z.string(),
  orders: Count,
  lines: Count,
  linesReceived: Count,
  linesPart: Count,
  linesOpen: Count,
  overdue: Count,
};

export const VendorOrdersRowDto = z.object(VendorCounts).strict();
export type VendorOrdersRowDto = z.infer<typeof VendorOrdersRowDto>;

/** With `procurement.rate.read`: the ordered and received values at the order's own rates. */
export const VendorOrdersValueRowDto = z
  .object({ ...VendorCounts, ordered: MoneySchema, received: MoneySchema })
  .strict();
export type VendorOrdersValueRowDto = z.infer<typeof VendorOrdersValueRowDto>;

export const OverdueOrderRowDto = z
  .object({
    id: IdSchema,
    poNo: z.string(),
    vendorName: z.string(),
    hubName: z.string(),
    state: PurchaseOrderStateSchema,
    expectedAt: CalendarDate,
    lines: Count,
    linesReceived: Count,
  })
  .strict();
export type OverdueOrderRowDto = z.infer<typeof OverdueOrderRowDto>;

/** A draft order: a reorder alert, or a draft waiting for a person's approval. */
export const DraftOrderRowDto = z
  .object({
    id: IdSchema,
    poNo: z.string(),
    vendorName: z.string(),
    hubName: z.string(),
    expectedAt: CalendarDate.nullable(),
    lines: Count,
    createdAt: z.string(),
  })
  .strict();
export type DraftOrderRowDto = z.infer<typeof DraftOrderRowDto>;

/** A receipt of goods made today in India. */
export const ReceiptTodayRowDto = z
  .object({
    id: IdSchema,
    grnNo: z.string(),
    purchaseOrderId: IdSchema,
    poNo: z.string(),
    vendorName: z.string(),
    hubName: z.string(),
    state: GoodsReceiptStateSchema,
    receivedAt: z.string(),
    lines: Count,
  })
  .strict();
export type ReceiptTodayRowDto = z.infer<typeof ReceiptTodayRowDto>;

const OrdersAnswer = {
  report: z.literal('purchase_orders'),
  entityId: EntityIdSchema,
  nextCursor: z.string().nullable(),
};

export const PurchaseOrderReportDto = z.union([
  z
    .object({
      ...OrdersAnswer,
      view: z.literal('vendors'),
      from: CalendarDate,
      to: CalendarDate,
      withValues: z.literal(false),
      rows: z.array(VendorOrdersRowDto),
    })
    .strict(),
  z
    .object({
      ...OrdersAnswer,
      view: z.literal('vendors'),
      from: CalendarDate,
      to: CalendarDate,
      withValues: z.literal(true),
      rows: z.array(VendorOrdersValueRowDto),
    })
    .strict(),
  z
    .object({
      ...OrdersAnswer,
      view: z.literal('overdue'),
      withValues: z.literal(false),
      rows: z.array(OverdueOrderRowDto),
    })
    .strict(),
  z
    .object({
      ...OrdersAnswer,
      view: z.literal('reorder_alerts'),
      withValues: z.literal(false),
      rows: z.array(DraftOrderRowDto),
    })
    .strict(),
  z
    .object({
      ...OrdersAnswer,
      view: z.literal('awaiting_approval'),
      withValues: z.literal(false),
      rows: z.array(DraftOrderRowDto),
    })
    .strict(),
  z
    .object({
      ...OrdersAnswer,
      view: z.literal('received_today'),
      withValues: z.literal(false),
      rows: z.array(ReceiptTodayRowDto),
    })
    .strict(),
]);
export type PurchaseOrderReportDto = z.infer<typeof PurchaseOrderReportDto>;

// ---------------------------------------------------------------------------------------------
// The download (`inventory.report.export`, RPT-02)
// ---------------------------------------------------------------------------------------------

export const ExportInventoryReportInput = z.discriminatedUnion('report', [
  z
    .object({
      report: z.literal('stock_on_hand'),
      entityId: EntityIdSchema,
      filters: StockOnHandFilters,
    })
    .strict(),
  z
    .object({ report: z.literal('movements'), entityId: EntityIdSchema, filters: MovementsFilters })
    .strict(),
  z
    .object({ report: z.literal('ageing'), entityId: EntityIdSchema, filters: StockAgeingFilters })
    .strict(),
  z
    .object({
      report: z.literal('backorders'),
      entityId: EntityIdSchema,
      filters: BackordersFilters,
    })
    .strict(),
  z
    .object({
      report: z.literal('purchase_orders'),
      entityId: EntityIdSchema,
      filters: PurchaseOrderReportFilters,
    })
    .strict(),
]);
export type ExportInventoryReportInput = z.input<typeof ExportInventoryReportInput>;

/** The download's answer: the report's every row, as its screen reads them, with no next page. */
export const InventoryReportExportDto = z.union([
  StockOnHandDto,
  MovementsDto,
  StockAgeingDto,
  BackordersDto,
  PurchaseOrderReportDto,
]);
export type InventoryReportExportDto = z.infer<typeof InventoryReportExportDto>;

// ---------------------------------------------------------------------------------------------
// Serials in ⌘K (RPT-03)
// ---------------------------------------------------------------------------------------------

/** A serial found by its last characters: never its customer, its site or a cost. */
export const SerialSearchHitDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    serialNo: z.string(),
    sku: z.string(),
    itemName: z.string(),
    state: SerialStateSchema,
  })
  .strict();
export type SerialSearchHitDto = z.infer<typeof SerialSearchHitDto>;

export const SearchSerialsInput = z
  .object({ q: SearchTextSchema, limit: z.number().int().min(1).max(20).default(8) })
  .strict();
export type SearchSerialsInput = z.input<typeof SearchSerialsInput>;
