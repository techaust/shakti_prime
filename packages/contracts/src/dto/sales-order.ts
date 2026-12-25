import { z } from 'zod';
import { MoneySchema } from '../catalogue/enums';
import { AccountTypeSchema } from '../crm/enums';
import { E164Schema } from '../crm/phone';
import { EntityIdSchema, IdSchema } from '../ids';
import { CalendarDateSchema, StateCodeSchema, SupplyKindSchema } from '../tax/engine';
import { LastChangeDto } from './last-change';
import { QuoteChoiceDto, QuoteLineDto, QuoteTotalsDto } from './quote';
import { SearchTextSchema } from './search-text';

/**
 * Where a sales order stands (docs/03-roadmap-appendix/phase1.md §8.3, the sales order machine). Phase 1 moves
 * an order between draft, confirmed and cancelled; the dispatch states come with the stock ledger
 * (Phase 3), invoiced and closed with the Tally link (Phase 5).
 */
export const SalesOrderStateSchema = z.enum([
  'draft',
  'confirmed',
  'partially_dispatched',
  'dispatched',
  'invoiced',
  'closed',
  'cancelled',
]);
export type SalesOrderState = z.infer<typeof SalesOrderStateSchema>;

/** Why the dealer credit check held a confirmation (SAL-07, `creditCheck()`). */
export const CreditHoldReasonSchema = z.enum([
  'credit_limit_exceeded',
  'credit_overdue',
  'credit_limit_missing',
]);
export type CreditHoldReason = z.infer<typeof CreditHoldReasonSchema>;

/**
 * A credit hold as it stands today: the rule that holds the order and the facts its sentence names,
 * the limit and the exposure (outstanding, the confirmed unpaid orders and this order), or the
 * unpaid invoice with its age in days and the dealer's credit days. The rule and its facts are for
 * whoever reads the dealer's credit box or decides a release (`holdToday()`); for everybody else
 * who reads the order they are null, and the hold says only that it waits.
 */
export const CreditHoldDto = z
  .object({
    reason: CreditHoldReasonSchema.nullable(),
    heldAt: z.iso.datetime(),
    /**
     * What held it has come in since, so it can be confirmed. Told to whoever may read the dealer's
     * credit, enter it, confirm the order or decide its release; false for everybody else.
     */
    lifted: z.boolean(),
    limit: MoneySchema.nullable(),
    exposure: MoneySchema.nullable(),
    invoiceNo: z.string().nullable(),
    invoiceAgeDays: z.number().int().nullable(),
    creditDays: z.number().int().nullable(),
  })
  .strict();
export type CreditHoldDto = z.infer<typeof CreditHoldDto>;

/** The Executive's release of a hold (`sales.credit.release`). */
export const CreditReleaseDto = z
  .object({ byName: z.string().nullable(), reason: z.string(), releasedAt: z.iso.datetime() })
  .strict();
export type CreditReleaseDto = z.infer<typeof CreditReleaseDto>;

/** One order with its lines, as the order page shows it. */
export const SalesOrderDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    soNo: z.string(),
    quoteId: IdSchema.nullable(),
    quoteNo: z.string().nullable(),
    opportunityId: IdSchema.nullable(),
    accountId: IdSchema,
    customerName: z.string(),
    accountType: AccountTypeSchema,
    siteId: IdSchema.nullable(),
    tierId: IdSchema,
    /** The tier's name for a caller who reads the price tiers (`pricing.read`); null otherwise. */
    tierName: z.string().nullable(),
    priceListId: IdSchema.nullable(),
    placeOfSupplyState: StateCodeSchema,
    supplyKind: SupplyKindSchema,
    state: SalesOrderStateSchema,
    lines: z.array(QuoteLineDto),
    totals: QuoteTotalsDto,
    createdAt: z.iso.datetime(),
    createdByName: z.string().nullable(),
    stateChangedAt: z.iso.datetime(),
    lastChange: LastChangeDto,
    confirmedAt: z.iso.datetime().nullable(),
    confirmedByName: z.string().nullable(),
    creditHold: CreditHoldDto.nullable(),
    creditRelease: CreditReleaseDto.nullable(),
    cancelReason: z.string().nullable(),
    /** What the caller may do with it now (the commands check again). */
    canConfirm: z.boolean(),
    canRelease: z.boolean(),
    canCancel: z.boolean(),
  })
  .strict();
export type SalesOrderDto = z.infer<typeof SalesOrderDto>;

/**
 * What `sales.order.confirm` answers: the order confirmed, or held for credit with the facts of
 * the hold on the order (a hold is not a refusal: it is kept, and the Executive may release it).
 */
export const ConfirmSalesOrderDto = z
  .object({ outcome: z.enum(['confirmed', 'held']), order: SalesOrderDto })
  .strict();
export type ConfirmSalesOrderDto = z.infer<typeof ConfirmSalesOrderDto>;

/** The customer's main contact on an order's page, for a reader of the customer; null for others. */
export const OrderContactDto = z
  .object({
    name: z.string(),
    e164: E164Schema.nullable(),
    /** False for a number on the do-not-disturb list, or a customer who asked for no calls. */
    mayCall: z.boolean(),
  })
  .strict()
  .nullable();
export type OrderContactDto = z.infer<typeof OrderContactDto>;

/** What stands behind each of an order's other views; null for one the reader does not have. */
export const OrderViewSizesDto = z
  .object({
    dispatch: z.number().int().min(0).nullable(),
    payments: z.number().int().min(0).nullable(),
    papers: z.number().int().min(0),
  })
  .strict();
export type OrderViewSizesDto = z.infer<typeof OrderViewSizesDto>;

/** One row of `/orders` and of Account 360's orders: never a line, a cost or a phone. */
export const SalesOrderRowDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    soNo: z.string(),
    opportunityId: IdSchema.nullable(),
    quoteId: IdSchema.nullable(),
    accountId: IdSchema,
    customerName: z.string(),
    state: SalesOrderStateSchema,
    creditHeld: z.boolean(),
    grandTotal: MoneySchema,
    createdAt: z.iso.datetime(),
  })
  .strict();
export type SalesOrderRowDto = z.infer<typeof SalesOrderRowDto>;

export const SalesOrderPageDto = z
  .object({
    items: z.array(SalesOrderRowDto),
    nextCursor: z.string().nullable(),
    /** A number search took its most candidates (200), so older matches may be left out. */
    searchCapped: z.boolean(),
  })
  .strict();
export type SalesOrderPageDto = z.infer<typeof SalesOrderPageDto>;

/** `/orders`: the newest orders first, of one company or every company of the request. */
export const ListSalesOrdersInput = z
  .object({
    entityId: EntityIdSchema.optional(),
    state: SalesOrderStateSchema.optional(),
    /** Only the orders held for credit, which are all drafts; it goes before `state`. */
    heldForCredit: z.literal(true).optional(),
    /** Any part of the order number (RPT-03); the matches come newest first, one page. */
    q: SearchTextSchema.optional(),
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export type ListSalesOrdersInput = z.input<typeof ListSalesOrdersInput>;

/**
 * The views of `/orders`. An order needs attention while a person must move it on (`OrderViewWait`);
 * the others confirmed and not sent whole are on the way; delivered, invoiced and closed orders are
 * delivered, and a cancelled order is in `all` alone.
 */
export const ORDER_VIEWS = ['attention', 'on_the_way', 'delivered', 'all'] as const;
export const OrderViewSchema = z.enum(ORDER_VIEWS);
export type OrderView = z.infer<typeof OrderViewSchema>;

/**
 * What an order waits for, the first that holds: the credit decision, its confirmation, the payment
 * due before dispatch, the customer's loan, stock, or a dispatch that is ready and has not left.
 */
export const OrderViewWaitSchema = z.enum([
  'credit',
  'confirmation',
  'payment',
  'loan',
  'stock',
  'ready',
]);
export type OrderViewWait = z.infer<typeof OrderViewWaitSchema>;

/** One row of a view of `/orders`: never a line, a cost, a phone, a lender or a reference. */
export const OrderViewRowDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    soNo: z.string(),
    customerName: z.string(),
    state: SalesOrderStateSchema,
    wait: OrderViewWaitSchema.nullable(),
    /**
     * Since when it waits: held, made, or its dispatch ready; for a payment, a loan or stock the
     * confirmation's day, since no row keeps when that wait began. Null when it waits for nothing.
     */
    since: z.iso.datetime().nullable(),
    madeByName: z.string().nullable(),
    grandTotal: MoneySchema,
    createdAt: z.iso.datetime(),
  })
  .strict();
export type OrderViewRowDto = z.infer<typeof OrderViewRowDto>;

/** What one order waits for and since when, as its row in the lists says it. */
export const OrderWaitDto = OrderViewRowDto.pick({ wait: true, since: true })
  .extend({
    /** False when the caller no longer reads the customer: nobody can tell them what it waits for. */
    known: z.boolean(),
  })
  .strict();
export type OrderWaitDto = z.infer<typeof OrderWaitDto>;

/** How many orders each view holds, under the filters of the page. */
export const OrderViewCountsDto = z.record(OrderViewSchema, z.number().int().min(0));
export type OrderViewCountsDto = z.infer<typeof OrderViewCountsDto>;

export const OrderViewPageDto = z
  .object({
    items: z.array(OrderViewRowDto),
    nextCursor: z.string().nullable(),
    /** The search took its most customers or numbers (200), so matches may be left out. */
    searchCapped: z.boolean(),
    /** The counts of every view beside the first page; null on the pages after it. */
    counts: OrderViewCountsDto.nullable(),
  })
  .strict();
export type OrderViewPageDto = z.infer<typeof OrderViewPageDto>;

/** A view of `/orders`, of one company or every company of the request, newest first. */
export const ListOrderViewInput = z
  .object({
    view: OrderViewSchema.default('attention'),
    entityId: EntityIdSchema.optional(),
    /** Of one state alone, for the addresses that name one. */
    state: SalesOrderStateSchema.optional(),
    /** Only the orders held for credit. */
    heldForCredit: z.literal(true).optional(),
    /** A customer, by a name, a village or the last digits of a phone, or any part of a number. */
    q: SearchTextSchema.optional(),
    /** The person who made the order. */
    madeBy: IdSchema.optional(),
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export type ListOrderViewInput = z.input<typeof ListOrderViewInput>;

/** A person whose quotes and orders a list may be kept to. */
export const SalespersonDto = z.object({ id: IdSchema, name: z.string() }).strict();
export type SalespersonDto = z.infer<typeof SalespersonDto>;

/** The most dealers "who the order is for" shows at once. */
export const ORDER_DEALERS_SHOWN = 25;

/** A dealer an order may be made for, with the price list it would be priced from today. */
export const OrderDealerDto = z
  .object({
    accountId: IdSchema,
    entityId: EntityIdSchema,
    name: z.string(),
    village: z.string().nullable(),
    ownerName: z.string().nullable(),
    /** Null when no price tier is chosen for the dealer. */
    tierName: z.string().nullable(),
    /** A price list of the tier is in use in the company today. */
    listInUse: z.boolean(),
  })
  .strict();
export type OrderDealerDto = z.infer<typeof OrderDealerDto>;

/** Who a dealer's order is for (`/orders/new` with no dealer), by name. */
export const OrderDealersDto = z
  .object({
    dealers: z.array(OrderDealerDto).max(ORDER_DEALERS_SHOWN),
    /** There are dealers not shown: a search finds them. */
    more: z.boolean(),
  })
  .strict();
export type OrderDealersDto = z.infer<typeof OrderDealersDto>;

export const ListOrderDealersInput = z
  .object({
    entityId: EntityIdSchema.optional(),
    /** A dealer, by a name, a village or the last digits of a phone. */
    q: SearchTextSchema.optional(),
  })
  .strict();
export type ListOrderDealersInput = z.input<typeof ListOrderDealersInput>;

/** An order the ⌘K search found by its number (RPT-03). */
export const OrderSearchHitDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    soNo: z.string(),
    customerName: z.string(),
    state: SalesOrderStateSchema,
  })
  .strict();
export type OrderSearchHitDto = z.infer<typeof OrderSearchHitDto>;

/** How many of the orders not confirmed yet the form names; past that it says there are more. */
export const UNCONFIRMED_ORDERS_SHOWN = 20;

/** An order of the dealer that is not confirmed yet, as the form of another one names it. */
export const UnconfirmedOrderDto = z
  .object({
    id: IdSchema,
    soNo: z.string(),
    createdAt: z.iso.datetime(),
    grandTotal: MoneySchema,
  })
  .strict();
export type UnconfirmedOrderDto = z.infer<typeof UnconfirmedOrderDto>;

/** The dealer's order form: the tier and list it would be priced from, and the priced choices. */
export const SalesOrderBuilderDto = z
  .object({
    entityId: EntityIdSchema,
    accountId: IdSchema,
    customerName: z.string(),
    tierName: z.string().nullable(),
    priceListId: IdSchema.nullable(),
    choices: z.array(QuoteChoiceDto),
    /**
     * The dealer's orders in this company that are not confirmed yet, made by anybody and read by
     * the person asking, the newest first: another one is made knowing of them. Empty for an agent.
     */
    unconfirmed: z.object({ orders: z.array(UnconfirmedOrderDto), more: z.boolean() }).strict(),
    today: CalendarDateSchema,
  })
  .strict();
export type SalesOrderBuilderDto = z.infer<typeof SalesOrderBuilderDto>;

export const SalesOrderBuilderInput = z
  .object({ entityId: EntityIdSchema, accountId: IdSchema })
  .strict();
export type SalesOrderBuilderInput = z.input<typeof SalesOrderBuilderInput>;

/** The search of a dealer's order form, over what the dealer's price list in use today sells. */
export const SearchOrderItemsInput = SalesOrderBuilderInput.extend({
  q: SearchTextSchema,
}).strict();
export type SearchOrderItemsInput = z.input<typeof SearchOrderItemsInput>;

/**
 * How an order stands against its dealer's terms before it is confirmed, every figure worked out on
 * the server by the rule the confirmation runs (`creditCheck()`): the limit and the credit days, what
 * the dealer owes now and would owe with this order, and what is then left of the limit or over it
 * (one of the two, neither when no limit is set). `hold` is what the confirmation would hold the
 * order for today, null when it would pass. For whoever may make the dealer's order
 * (`app.dealer_order_credit()`).
 */
export const DealerOrderCreditDto = z
  .object({
    limit: MoneySchema.nullable(),
    creditDays: z.number().int().nullable(),
    owes: MoneySchema,
    owesWithOrder: MoneySchema,
    left: MoneySchema.nullable(),
    over: MoneySchema.nullable(),
    /** The oldest unpaid invoice and its age today (IST), when there is one. */
    oldestInvoiceNo: z.string().nullable(),
    oldestInvoiceAgeDays: z.number().int().nullable(),
    hold: CreditHoldReasonSchema.nullable(),
  })
  .strict();
export type DealerOrderCreditDto = z.infer<typeof DealerOrderCreditDto>;

/** The credit of a dealer before an order is typed, or with a saved draft (`orderId`) counted. */
export const DealerOrderCreditInput = z
  .object({ entityId: EntityIdSchema, accountId: IdSchema, orderId: IdSchema.optional() })
  .strict();
export type DealerOrderCreditInput = z.input<typeof DealerOrderCreditInput>;

/** A dealer's order worked out but not saved: what `sales.order.create` would make today. */
export const SalesOrderPreviewDto = z
  .object({
    tierId: IdSchema,
    tierName: z.string(),
    priceListId: IdSchema,
    placeOfSupplyState: StateCodeSchema,
    supplyKind: SupplyKindSchema,
    lines: z.array(QuoteLineDto),
    totals: QuoteTotalsDto,
    /** The dealer's credit with this order; null for a caller who may not read it. */
    credit: DealerOrderCreditDto.nullable(),
  })
  .strict();
export type SalesOrderPreviewDto = z.infer<typeof SalesOrderPreviewDto>;

/** A dealer's terms entry (`dealer_terms`), as `/dealer-credit` shows its history. */
export const DealerTermsDto = z
  .object({
    id: IdSchema,
    accountId: IdSchema,
    entityId: EntityIdSchema,
    creditLimit: MoneySchema.nullable(),
    creditDays: z.number().int().nullable(),
    enteredAt: z.iso.datetime(),
    enteredByName: z.string().nullable(),
  })
  .strict();
export type DealerTermsDto = z.infer<typeof DealerTermsDto>;

/** A dealer's outstanding entry (`dealer_outstanding`). */
export const DealerOutstandingDto = z
  .object({
    id: IdSchema,
    accountId: IdSchema,
    entityId: EntityIdSchema,
    outstanding: MoneySchema,
    oldestUnpaidInvoiceDate: CalendarDateSchema.nullable(),
    oldestUnpaidInvoiceNo: z.string().nullable(),
    asOf: CalendarDateSchema,
    enteredAt: z.iso.datetime(),
    enteredByName: z.string().nullable(),
  })
  .strict();
export type DealerOutstandingDto = z.infer<typeof DealerOutstandingDto>;

/**
 * One dealer of `/dealer-credit` in one company: the newest terms, the newest outstanding entry
 * and its date, the confirmed orders not yet in that figure, and the exposure the credit check
 * reads (outstanding plus those orders).
 */
export const DealerCreditRowDto = z
  .object({
    accountId: IdSchema,
    name: z.string(),
    creditLimit: MoneySchema.nullable(),
    creditDays: z.number().int().nullable(),
    termsAt: z.iso.datetime().nullable(),
    outstanding: MoneySchema.nullable(),
    oldestUnpaidInvoiceDate: CalendarDateSchema.nullable(),
    /** How many days old the oldest unpaid invoice is today (IST), against the credit days. */
    oldestUnpaidAgeDays: z.number().int().nullable(),
    oldestUnpaidInvoiceNo: z.string().nullable(),
    asOf: CalendarDateSchema.nullable(),
    confirmedUnpaid: MoneySchema,
    exposure: MoneySchema,
    /** TC3: the dealer's ledger is found in the company's synced Tally books, so Tally's figure counts. */
    fromTally: z.boolean(),
  })
  .strict();
export type DealerCreditRowDto = z.infer<typeof DealerCreditRowDto>;

export const DealerCreditPageDto = z
  .object({
    items: z.array(DealerCreditRowDto),
    nextCursor: z.string().nullable(),
    /**
     * TC3: the company has synced from Tally: a dealer whose ledger Tally holds takes Tally's
     * outstanding (`fromTally` on its row); any other keeps the figure entered here.
     */
    fromTally: z.boolean(),
  })
  .strict();
export type DealerCreditPageDto = z.infer<typeof DealerCreditPageDto>;

/** `/dealer-credit`: the dealers of one company by name. */
export const ListDealerCreditInput = z
  .object({
    entityId: EntityIdSchema,
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export type ListDealerCreditInput = z.input<typeof ListDealerCreditInput>;

/** One dealer's entries in one company, newest first. */
export const DealerCreditHistoryInput = z
  .object({ entityId: EntityIdSchema, accountId: IdSchema })
  .strict();
export type DealerCreditHistoryInput = z.input<typeof DealerCreditHistoryInput>;

export const DealerCreditHistoryDto = z
  .object({
    accountId: IdSchema,
    entityId: EntityIdSchema,
    terms: z.array(DealerTermsDto),
    outstanding: z.array(DealerOutstandingDto),
  })
  .strict();
export type DealerCreditHistoryDto = z.infer<typeof DealerCreditHistoryDto>;
