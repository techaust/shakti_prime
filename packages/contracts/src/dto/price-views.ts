import { z } from 'zod';
import {
  ItemCategorySchema,
  ItemUnitSchema,
  MoneySchema,
  SignedMoneySchema,
} from '../catalogue/enums';
import { PriceSetByOther } from '../commands/pricing/price-lists';
import { EntityIdSchema, IdSchema } from '../ids';
import { AvailabilityStatusSchema } from '../inventory/reservations';
import { StockQtySchema } from '../inventory/stock';
import { listSortOf } from './list-sort';
import { pageOf, PriceListDto } from './reads';

/**
 * Prices and items: what an item or a kit costs on each tier's list
 * and whether it is there. Selling prices only: no DTO here has a field for a cost, a supplier's
 * rate or a margin (docs/07-security.md §4).
 */

const SearchSchema = z.string().trim().min(1).max(80);
const CursorSchema = z.string().max(2048);
const PageSizeSchema = z.number().int().min(1).max(100).default(50);

/** A price tier in use and the list that prices it today, if one does. */
export const TierListDto = z
  .object({
    tierId: IdSchema,
    tierCode: z.string(),
    tierName: z.string(),
    priceListId: IdSchema.nullable(),
    /** The company whose own list it is; null for the group's, and when there is no list. */
    listEntityId: EntityIdSchema.nullable(),
    effectiveFrom: z.iso.date().nullable(),
  })
  .strict();
export type TierListDto = z.infer<typeof TierListDto>;

/** One price for each tier of the page, in the tiers' order; null when it is not priced. */
const PricesSchema = z.array(MoneySchema.nullable());

/** What one of it would find in the company's stock; the count only for a reader of stock. */
export const OneInStockDto = z
  .object({ status: AvailabilityStatusSchema, free: StockQtySchema.nullable() })
  .strict();
export type OneInStockDto = z.infer<typeof OneInStockDto>;

export const PRICED_SORT_COLUMNS = ['name', 'code', 'updated'] as const;
export const PricedSortSchema = listSortOf(PRICED_SORT_COLUMNS);
export type PricedSort = z.infer<typeof PricedSortSchema>;

export const PricedItemRowDto = z
  .object({
    itemId: IdSchema,
    sku: z.string(),
    name: z.string(),
    category: ItemCategorySchema,
    unit: ItemUnitSchema,
    /** False once it is no longer sold. */
    sold: z.boolean(),
    prices: PricesSchema,
    /** Null for an item that is not kept in stock, and where the page shows no stock. */
    stock: OneInStockDto.nullable(),
    updatedAt: z.iso.datetime(),
  })
  .strict();
export type PricedItemRowDto = z.infer<typeof PricedItemRowDto>;

export const PricedKitRowDto = z
  .object({
    kitId: IdSchema,
    sku: z.string(),
    name: z.string(),
    sold: z.boolean(),
    holds: z.array(
      z
        .object({ itemId: IdSchema, name: z.string(), unit: ItemUnitSchema, qty: z.string() })
        .strict(),
    ),
    prices: PricesSchema,
    stock: OneInStockDto.nullable(),
    updatedAt: z.iso.datetime(),
  })
  .strict();
export type PricedKitRowDto = z.infer<typeof PricedKitRowDto>;

/** Which stock a page shows: how many are free, only whether there is, or none. */
const StockShownSchema = z.enum(['counts', 'status', 'none']);

const pageFacts = {
  tiers: z.array(TierListDto),
  /** With every company: the companies in which a list of their own is used instead. */
  ownListEntityIds: z.array(EntityIdSchema),
  stockShown: StockShownSchema,
};
export const PricedItemPageDto = pageOf(PricedItemRowDto).extend(pageFacts).strict();
export type PricedItemPageDto = z.infer<typeof PricedItemPageDto>;
export const PricedKitPageDto = pageOf(PricedKitRowDto).extend(pageFacts).strict();
export type PricedKitPageDto = z.infer<typeof PricedKitPageDto>;

const pricedFilters = {
  /** The company whose prices and stock are shown; with none, the group's prices and no stock. */
  entityId: EntityIdSchema.optional(),
  q: SearchSchema.optional(),
  /** Only those with no price on a list in use. */
  notPriced: z.boolean().default(false),
  /** Those no longer sold instead of those sold. */
  notSold: z.boolean().default(false),
  sort: PricedSortSchema.optional(),
  cursor: CursorSchema.optional(),
  limit: PageSizeSchema,
};
export const ListPricedItemsInput = z
  .object({ ...pricedFilters, category: ItemCategorySchema.optional() })
  .strict();
export type ListPricedItemsInput = z.input<typeof ListPricedItemsInput>;
export const ListPricedKitsInput = z.object(pricedFilters).strict();
export type ListPricedKitsInput = z.input<typeof ListPricedKitsInput>;

/** The views of one price list, typed down. */
export const PRICE_SHEET_VIEWS = ['not_priced', 'changed', 'all'] as const;
export const PriceSheetViewSchema = z.enum(PRICE_SHEET_VIEWS);
export type PriceSheetView = z.infer<typeof PriceSheetViewSchema>;

export const PriceSheetRowDto = z
  .object({
    kind: z.enum(['item', 'kit']),
    id: IdSchema,
    sku: z.string(),
    name: z.string(),
    /** A kit is sold as one set. */
    unit: ItemUnitSchema,
    /** What the list in use today asks for the same tier and company. */
    today: MoneySchema.nullable(),
    price: MoneySchema.nullable(),
    /** This list's price less today's; null while either is missing. */
    change: SignedMoneySchema.nullable(),
  })
  .strict();
export type PriceSheetRowDto = z.infer<typeof PriceSheetRowDto>;

export const PriceSheetCountsDto = z
  .object({
    not_priced: z.number().int().min(0),
    changed: z.number().int().min(0),
    all: z.number().int().min(0),
  })
  .strict();
export type PriceSheetCountsDto = z.infer<typeof PriceSheetCountsDto>;

export const PriceSheetDto = pageOf(PriceSheetRowDto)
  .extend({
    list: PriceListDto,
    /** Who approved the list; null for a draft, or when the reader cannot see who it was. */
    approvedByName: z.string().nullable(),
    /** The list in use today it is held against; null when none is. */
    todayList: TierListDto.nullable(),
    /** A draft whose start day has passed cannot be approved. */
    startPassed: z.boolean(),
    /** Of the search and category asked for, with the first page only. */
    counts: PriceSheetCountsDto.nullable(),
    /**
     * On a draft, the prices other people set last, the newest first: what whoever approves it read,
     * and sends with the approval. Null for any other list, a further page and a row read alone.
     */
    setByOthers: z.array(PriceSetByOther.strict()).nullable(),
  })
  .strict();
export type PriceSheetDto = z.infer<typeof PriceSheetDto>;

export const ReadPriceSheetInput = z
  .object({
    priceListId: IdSchema,
    view: PriceSheetViewSchema.default('not_priced'),
    q: SearchSchema.optional(),
    category: z.union([ItemCategorySchema, z.literal('kit')]).optional(),
    /**
     * One item or kit alone, as it stands after its price was typed, whatever the search and the
     * category, which the counts keep to.
     */
    rowId: IdSchema.optional(),
    cursor: CursorSchema.optional(),
    limit: PageSizeSchema,
  })
  .strict();
export type ReadPriceSheetInput = z.input<typeof ReadPriceSheetInput>;

/** How many price lists one answer holds. */
export const PRICE_LISTS_SHOWN = 100;

export const PriceListRowDto = PriceListDto.extend({
  /** Items and kits sold with no price on it; null for a list that has ended. */
  notPriced: z.number().int().min(0).nullable(),
}).strict();
export type PriceListRowDto = z.infer<typeof PriceListRowDto>;

export const PriceListOverviewDto = z
  .object({ lists: z.array(PriceListRowDto), more: z.boolean() })
  .strict();
export type PriceListOverviewDto = z.infer<typeof PriceListOverviewDto>;

/** The lists of one company with the group's, or of every company of the request. */
export const PriceListOverviewInput = z.object({ entityId: EntityIdSchema.optional() }).strict();
export type PriceListOverviewInput = z.input<typeof PriceListOverviewInput>;

export const PricesOnListsDto = z
  .object({
    /** Each tier in use, its list today and the price on it. */
    today: z.array(TierListDto.extend({ price: MoneySchema.nullable() }).strict()),
    /** The lists a price may still be set on, the drafts first, with this price on each. */
    lists: z.array(PriceListDto.extend({ price: MoneySchema.nullable() }).strict()),
    /** With every company: the companies in which a list of their own is used instead. */
    ownListEntityIds: z.array(EntityIdSchema),
    /** What one of it finds in the company's stock, by `stockShown`; null as on a row of the list. */
    stock: OneInStockDto.nullable(),
    stockShown: StockShownSchema,
  })
  .strict();
export type PricesOnListsDto = z.infer<typeof PricesOnListsDto>;

export const PricesOnListsInput = z
  .object({
    entityId: EntityIdSchema.optional(),
    itemId: IdSchema.optional(),
    kitId: IdSchema.optional(),
  })
  .strict()
  .refine((v) => (v.itemId === undefined) !== (v.kitId === undefined), {
    error: 'an item or a kit',
  });
export type PricesOnListsInput = z.input<typeof PricesOnListsInput>;
