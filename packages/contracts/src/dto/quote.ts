import { z } from 'zod';
import { QUOTE_MAX_LINES } from '../commands/sales/quotes';
import { MoneySchema, SignedMoneySchema, HsnSchema, ItemUnitSchema } from '../catalogue/enums';
import { SegmentSchema } from '../crm/enums';
import { SizingKindSchema, SubsidySchemeSchema } from '../crm/sizing';
import { EntityIdSchema, IdSchema } from '../ids';
import {
  CalendarDateSchema,
  PercentSchema,
  StateCodeSchema,
  SupplyKindSchema,
} from '../tax/engine';
import { LastChangeDto } from './last-change';
import { SearchTextSchema } from './search-text';

/**
 * Where a quote stands (docs/03-roadmap-appendix/phase1.md §7.3, the quote machine). `quotes.state` holds the
 * stored state; a read answers a draft or sent quote whose validity has passed as `expired`
 * before the daily job marks it.
 */
export const QuoteStateSchema = z.enum([
  'draft',
  'sent',
  'accepted',
  'expired',
  'superseded',
  'withdrawn',
]);
export type QuoteState = z.infer<typeof QuoteStateSchema>;

/** How a customer accepted a quote (SAL-05): the WhatsApp ways arrive in Phase 2. */
export const QuoteAcceptedViaSchema = z.enum(['whatsapp_reply', 'whatsapp_otp', 'signed_upload']);
export type QuoteAcceptedVia = z.infer<typeof QuoteAcceptedViaSchema>;

/** One priced line as the quote keeps it: the Price Master price and the engine's tax. */
export const QuoteLineDto = z
  .object({
    position: z.number().int().min(1),
    itemId: IdSchema.nullable(),
    kitId: IdSchema.nullable(),
    /** The item's or kit's name and code when the quote was made. */
    description: z.string(),
    sku: z.string(),
    unit: ItemUnitSchema,
    qty: z.string(),
    unitPrice: MoneySchema,
    /** Null for a kit, which has no HSN code of its own. */
    hsn: HsnSchema.nullable(),
    worksContract: z.boolean(),
    taxRateId: IdSchema.nullable(),
    /** The GST rate of a line taxed at its own rate; null for a composite line. */
    taxRatePct: PercentSchema.nullable(),
    compositeRuleId: IdSchema.nullable(),
    /** The goods and services rates of a composite line; null otherwise. */
    goodsRatePct: PercentSchema.nullable(),
    servicesRatePct: PercentSchema.nullable(),
    taxableValue: MoneySchema,
    goodsTaxable: MoneySchema.nullable(),
    servicesTaxable: MoneySchema.nullable(),
    cgst: MoneySchema,
    sgst: MoneySchema,
    igst: MoneySchema,
    lineTotal: MoneySchema,
  })
  .strict();
export type QuoteLineDto = z.infer<typeof QuoteLineDto>;

/** The totals of a quote (ADR 0007): each tax head, the rupee round-off and the total. */
export const QuoteTotalsDto = z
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
export type QuoteTotalsDto = z.infer<typeof QuoteTotalsDto>;

/** What a quote is priced and taxed with: the tier, the list, and the place of supply. */
const pricedWith = {
  tierId: IdSchema,
  tierName: z.string(),
  priceListId: IdSchema,
  scheme: SubsidySchemeSchema,
  placeOfSupplyState: StateCodeSchema,
  supplyKind: SupplyKindSchema,
  /** End of the last valid day, in IST. */
  validUntil: z.iso.datetime(),
};

/**
 * A quote worked out but not saved (`sales.quote.preview`): what `sales.quote.create` would make
 * from the same lines today. The number is given only when the quote is made.
 */
export const QuotePreviewDto = z
  .object({ ...pricedWith, lines: z.array(QuoteLineDto), totals: QuoteTotalsDto })
  .strict();
export type QuotePreviewDto = z.infer<typeof QuotePreviewDto>;

/** One quote with its lines, as the quote page shows it. */
export const QuoteDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    quoteNo: z.string(),
    opportunityId: IdSchema,
    accountId: IdSchema,
    customerName: z.string(),
    segment: SegmentSchema,
    siteId: IdSchema.nullable(),
    sizingId: IdSchema.nullable(),
    ...pricedWith,
    /** The tier's name for a caller who reads the price tiers (`pricing.read`); null otherwise. */
    tierName: z.string().nullable(),
    state: QuoteStateSchema,
    lines: z.array(QuoteLineDto),
    totals: QuoteTotalsDto,
    /** The PDF once the render worker has attached it. */
    pdfFileId: IdSchema.nullable(),
    supersedesId: IdSchema.nullable(),
    supersedesNo: z.string().nullable(),
    supersededById: IdSchema.nullable(),
    supersededByNo: z.string().nullable(),
    withdrawnReason: z.string().nullable(),
    /** The quote of the same lead whose acceptance withdrew this one (DOM-4), by id and number. */
    withdrawnForId: IdSchema.nullable(),
    withdrawnForNo: z.string().nullable(),
    /** How an accepted quote was accepted, its signed copy, and the order it became. */
    acceptedVia: QuoteAcceptedViaSchema.nullable(),
    signedFileId: IdSchema.nullable(),
    orderId: IdSchema.nullable(),
    orderNo: z.string().nullable(),
    createdAt: z.iso.datetime(),
    createdByName: z.string().nullable(),
    stateChangedAt: z.iso.datetime(),
    lastChange: LastChangeDto,
    /** When it was sent; null for a draft and for a quote sent before the time was kept. */
    sentAt: z.iso.datetime().nullable(),
    /** What the caller may do with it now (the commands check again). */
    canSend: z.boolean(),
    canRequote: z.boolean(),
    canWithdraw: z.boolean(),
    canAccept: z.boolean(),
  })
  .strict();
export type QuoteDto = z.infer<typeof QuoteDto>;

/** One row of `/quotes` and of Account 360's quotes: never a line, a cost or a phone. */
export const QuoteRowDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    quoteNo: z.string(),
    opportunityId: IdSchema,
    accountId: IdSchema,
    customerName: z.string(),
    state: QuoteStateSchema,
    grandTotal: MoneySchema,
    validUntil: z.iso.datetime(),
    createdAt: z.iso.datetime(),
  })
  .strict();
export type QuoteRowDto = z.infer<typeof QuoteRowDto>;

export const QuotePageDto = z
  .object({ items: z.array(QuoteRowDto), nextCursor: z.string().nullable() })
  .strict();
export type QuotePageDto = z.infer<typeof QuotePageDto>;

/** `/quotes`: the newest quotes first, of one company or every company of the request. */
export const ListQuotesInput = z
  .object({
    entityId: EntityIdSchema.optional(),
    state: QuoteStateSchema.optional(),
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export type ListQuotesInput = z.input<typeof ListQuotesInput>;

/**
 * The views of `/quotes`. A quote is in `follow_up` when it is not answered and runs out within the
 * expiry notice's window, or ran out lately on a lead still open with no newer quote; `not_sent` and
 * `waiting` hold the drafts and the sent quotes still valid. A quote past its validity is in no other
 * view than `follow_up` and `all`.
 */
export const QUOTE_VIEWS = ['follow_up', 'not_sent', 'waiting', 'accepted', 'all'] as const;
export const QuoteViewSchema = z.enum(QUOTE_VIEWS);
export type QuoteView = z.infer<typeof QuoteViewSchema>;

/** The order of a view: the soonest to run out first, or the newest first. */
export const QUOTE_VIEW_ORDERS = ['runs_out', 'newest'] as const;
export const QuoteViewOrderSchema = z.enum(QUOTE_VIEW_ORDERS);
export type QuoteViewOrder = z.infer<typeof QuoteViewOrderSchema>;

/** One row of a view of `/quotes`: what the quote is for, from its own lines, and who made it. */
export const QuoteViewRowDto = QuoteRowDto.extend({
  /** The quote's first line and how many more it has; null for a quote with no line. */
  firstItem: z.string().nullable(),
  moreItems: z.number().int().min(0),
  madeByName: z.string().nullable(),
  /** When it was sent; null for a draft and for a quote sent before the time was kept. */
  sentAt: z.iso.datetime().nullable(),
}).strict();
export type QuoteViewRowDto = z.infer<typeof QuoteViewRowDto>;

/** How many quotes each view holds, under the filters of the page. */
export const QuoteViewCountsDto = z.record(QuoteViewSchema, z.number().int().min(0));
export type QuoteViewCountsDto = z.infer<typeof QuoteViewCountsDto>;

export const QuoteViewPageDto = z
  .object({
    items: z.array(QuoteViewRowDto),
    nextCursor: z.string().nullable(),
    /** The search took its most customers or numbers (200), so matches may be left out. */
    searchCapped: z.boolean(),
    /** The counts of every view beside the first page; null on the pages after it. */
    counts: QuoteViewCountsDto.nullable(),
  })
  .strict();
export type QuoteViewPageDto = z.infer<typeof QuoteViewPageDto>;

/** A view of `/quotes`, of one company or every company of the request. */
export const ListQuoteViewInput = z
  .object({
    view: QuoteViewSchema.default('follow_up'),
    entityId: EntityIdSchema.optional(),
    /** A customer, by a name, a village or the last digits of a phone, or any part of a quote number. */
    q: SearchTextSchema.optional(),
    /** The person who made the quote. */
    madeBy: IdSchema.optional(),
    /** The soonest to run out first in the open views, and the newest first in the others. */
    order: QuoteViewOrderSchema.optional(),
    cursor: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(100).default(50),
  })
  .strict();
export type ListQuoteViewInput = z.input<typeof ListQuoteViewInput>;

/** A quote the ⌘K search found by its number (RPT-03). */
export const QuoteSearchHitDto = z
  .object({
    id: IdSchema,
    entityId: EntityIdSchema,
    quoteNo: z.string(),
    customerName: z.string(),
    state: QuoteStateSchema,
  })
  .strict();
export type QuoteSearchHitDto = z.infer<typeof QuoteSearchHitDto>;

/** One item or kit the builder offers: its price on the list the quote would use. */
export const QuoteChoiceDto = z
  .object({
    kind: z.enum(['item', 'kit']),
    id: IdSchema,
    sku: z.string(),
    name: z.string(),
    unit: ItemUnitSchema,
    price: MoneySchema,
  })
  .strict();
export type QuoteChoiceDto = z.infer<typeof QuoteChoiceDto>;

/** The lead's newest sizing as the builder names it. */
export const QuoteSizingSummaryDto = z
  .object({
    kind: SizingKindSchema,
    inBounds: z.boolean(),
    /** The pump's rating in HP, or the system's size in kWp. */
    hp: z.number().nullable(),
    kwp: z.number().nullable(),
    stale: z.boolean(),
  })
  .strict();
export type QuoteSizingSummaryDto = z.infer<typeof QuoteSizingSummaryDto>;

/**
 * The quote builder of one lead: who the customer is, the tier and list the quote would be priced
 * from (null when there is none, and the builder says why), the newest sizing and the priced
 * choices.
 */
export const QuoteBuilderDto = z
  .object({
    entityId: EntityIdSchema,
    opportunityId: IdSchema,
    accountId: IdSchema,
    customerName: z.string(),
    segment: SegmentSchema,
    pipelineName: z.string(),
    tierName: z.string().nullable(),
    priceListId: IdSchema.nullable(),
    sizing: QuoteSizingSummaryDto.nullable(),
    /**
     * Whether a line may be marked as supply and installation in one job: only in the segments
     * where composite supply applies (workshop default, ADR 0007).
     */
    worksContractOffered: z.boolean(),
    choices: z.array(QuoteChoiceDto),
    /** A quote of this lead that is made and not sent yet: the newest, if there is one. */
    unsentQuote: z.object({ id: IdSchema, quoteNo: z.string() }).strict().nullable(),
    /** Today in IST, the day the prices and rates are read for. */
    today: CalendarDateSchema,
  })
  .strict();
export type QuoteBuilderDto = z.infer<typeof QuoteBuilderDto>;

export const QuoteBuilderInput = z
  .object({ entityId: EntityIdSchema, opportunityId: IdSchema })
  .strict();
export type QuoteBuilderInput = z.input<typeof QuoteBuilderInput>;

/** The most items and kits a form's search shows. */
export const PRICED_SEARCH_LIMIT = 8;

/**
 * The quote form of a lead: what `QuoteBuilderInput` names, and the items and kits of the lines that
 * are filled in already (a suggestion's), whose names and prices come with it.
 */
export const QuoteFormInput = QuoteBuilderInput.extend({
  itemIds: z.array(IdSchema).max(QUOTE_MAX_LINES).default([]),
  kitIds: z.array(IdSchema).max(QUOTE_MAX_LINES).default([]),
}).strict();
export type QuoteFormInput = z.input<typeof QuoteFormInput>;

/** The search of a quote form, over what the customer's price list in use today sells. */
export const SearchQuoteItemsInput = QuoteBuilderInput.extend({ q: SearchTextSchema }).strict();
export type SearchQuoteItemsInput = z.input<typeof SearchQuoteItemsInput>;

export const PricedSearchDto = z
  .object({
    choices: z.array(QuoteChoiceDto).max(PRICED_SEARCH_LIMIT),
    /** More match than are shown, so the person types more of the name. */
    more: z.boolean(),
    /** False where a kit line would be refused, so none is among the choices (PRICE-4). */
    kitsOffered: z.boolean(),
  })
  .strict();
export type PricedSearchDto = z.infer<typeof PricedSearchDto>;

/** What `sales.quote.expire` did for one batch, and where the next starts. */
export const QuoteExpiryBatchDto = z
  .object({
    entityId: EntityIdSchema,
    expired: z.number().int().min(0),
    /** Quotes a check refused to change (an older row breaking a check added later), left as they are. */
    skipped: z.number().int().min(0),
    nextAfterId: IdSchema.nullable(),
  })
  .strict();
export type QuoteExpiryBatchDto = z.infer<typeof QuoteExpiryBatchDto>;

/** A price tier a customer may be put on (Account 360). */
export const PriceTierOptionDto = z
  .object({ id: IdSchema, code: z.string(), name: z.string() })
  .strict();
export type PriceTierOptionDto = z.infer<typeof PriceTierOptionDto>;

/** A customer's price tier after `crm.account.tier.set`. */
export const AccountTierDto = z
  .object({ accountId: IdSchema, tierId: IdSchema.nullable() })
  .strict();
export type AccountTierDto = z.infer<typeof AccountTierDto>;

/** What `sales.quote.pdf.attach` answers: the quote and the PDF it now names. */
export const QuotePdfDto = z.object({ quoteId: IdSchema, pdfFileId: IdSchema }).strict();
export type QuotePdfDto = z.infer<typeof QuotePdfDto>;
