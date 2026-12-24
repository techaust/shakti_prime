import {
  DomainError,
  KitPricePageDto,
  ListKitPricesInput,
  ListPriceChangesInput,
  PriceChangePageDto,
  type KitPriceSort,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, eq, isNotNull, isNull, or, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import {
  afterCursor,
  keysetOrder,
  nextCursor,
  orderTerms,
  sortText,
  type SortKeys,
} from '../keyset-sort';
import { parseQueryInput } from '../parse-input';
import { checkPriceReader, readsPrices } from './price-readers';

type PricingContext = Pick<RequestContext, 'tx' | 'principal'>;

/**
 * The columns Price Master › Kits sorts by (`KIT_PRICE_SORT_COLUMNS`). A kit not yet priced on
 * the list has no price or date, and comes last either way.
 */
const KIT_PRICE_SORT_KEYS: SortKeys<KitPriceSort['column']> = {
  kit: { expr: schema.kits.name, type: 'text', nullable: false },
  code: { expr: schema.kits.sku, type: 'text', nullable: false },
  price: { expr: schema.priceListItems.price, type: 'numeric', nullable: true },
  updated: { expr: schema.priceListItems.updatedAt, type: 'timestamptz', nullable: true },
};

/**
 * Price Master › Kits: the kits still sold with their price on one list, a page at a time, a kit
 * not yet priced with a null price. Selling prices only. The list must be readable to the caller.
 */
export async function listKitPrices(
  ctx: PricingContext,
  rawInput: unknown,
): Promise<KitPricePageDto> {
  const query = 'pricing.kit_prices.list';
  const input = parseQueryInput(ListKitPricesInput, rawInput, query);
  checkPriceReader(ctx.principal, query);
  const pl = schema.priceLists;
  const [list] = await ctx.tx
    .select({ id: pl.id })
    .from(pl)
    .where(eq(pl.id, input.priceListId))
    .limit(1);
  if (!list) {
    throw new DomainError('not_found', `price list ${input.priceListId} is not visible`, {
      reason: 'price_list_missing',
    });
  }
  const k = schema.kits;
  const pli = schema.priceListItems;
  const order = keysetOrder(KIT_PRICE_SORT_KEYS, k.id, input.sort, {
    column: 'kit',
    direction: 'asc',
  });
  const rows = await ctx.tx
    .select({
      kitId: k.id,
      sku: k.sku,
      name: k.name,
      price: pli.price,
      updatedAt: pli.updatedAt,
      sortValue: sortText(order),
    })
    .from(k)
    .leftJoin(pli, and(eq(pli.kitId, k.id), eq(pli.priceListId, input.priceListId)))
    .where(
      and(
        readsPrices,
        isNull(k.archivedAt),
        eq(k.isActive, true),
        afterCursor(order, input.cursor),
      ),
    )
    .orderBy(...orderTerms(order))
    .limit(input.limit + 1);
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return KitPricePageDto.parse({
    items: page.map((r) => ({
      kitId: r.kitId,
      sku: r.sku,
      name: r.name,
      price: r.price,
      updatedAt: r.updatedAt?.toISOString() ?? null,
    })),
    nextCursor: nextCursor(
      order,
      rows.length > input.limit,
      last === undefined ? undefined : { value: last.sortValue, id: last.kitId },
    ),
  });
}

const CHANGE_ORDER_KEYS: SortKeys<'created'> = {
  created: { expr: schema.priceChangeLog.createdAt, type: 'timestamptz', nullable: false },
};

const changeOrder = () =>
  keysetOrder(CHANGE_ORDER_KEYS, schema.priceChangeLog.id, undefined, {
    column: 'created',
    direction: 'desc',
  });

const istDate = (at: AnyColumn) => sql`(${at} at time zone 'Asia/Kolkata')::date`;

/**
 * A price changed before its list counted, typed on the draft or on the approved list that waits for
 * its first day: made before `price_lists` was both approved and started.
 */
const beforeItCounted = (log: SQL | AnyColumn) =>
  sql`${log} < greatest(${schema.priceLists.approvedAt},
        ${schema.priceLists.effectiveFrom}::timestamp at time zone 'Asia/Kolkata')`;

/**
 * What stood on the line before the first price typed on the list, for a change made before the
 * list counted: the price the list was made with, copied from the one before it, else none.
 */
const stoodBefore = sql<string | null>`(
  select case when first.created_at = ${schema.priceLists.createdAt} then first.new_price
              else first.old_price end
    from price_change_log first
   where first.price_list_item_id = ${schema.priceChangeLog.priceListItemId}
   order by first.created_at, first.id
   limit 1)`;

/** The page read of `listPriceChanges`, one row more than the page; the spike explains it. */
export function priceChangesQuery(ctx: Pick<RequestContext, 'tx'>, input: ListPriceChangesInput) {
  const log = schema.priceChangeLog;
  const pli = schema.priceListItems;
  const pl = schema.priceLists;
  const t = schema.priceTiers;
  const p = schema.principals;
  const early = beforeItCounted(log.createdAt);
  const order = changeOrder();
  const target =
    input.itemId !== undefined ? eq(pli.itemId, input.itemId) : eq(pli.kitId, input.kitId ?? '');
  return ctx.tx
    .select({
      id: log.id,
      priceListId: pl.id,
      tierCode: t.code,
      tierName: t.name,
      entityId: pl.entityId,
      version: pl.version,
      countsFrom: sql<string>`greatest(${pl.effectiveFrom}, ${istDate(log.createdAt)})::text`,
      oldPrice: sql<string | null>`case when ${early} then ${stoodBefore} else ${log.oldPrice} end`,
      newPrice: log.newPrice,
      reason: log.reason,
      changedByName: p.displayName,
      createdAt: log.createdAt,
      sortValue: sortText(order),
    })
    .from(log)
    .innerJoin(pli, eq(pli.id, log.priceListItemId))
    .innerJoin(pl, eq(pl.id, pli.priceListId))
    .innerJoin(t, eq(t.id, pl.tierId))
    .leftJoin(p, eq(p.id, log.changedBy))
    .where(
      and(
        readsPrices,
        target,
        // What stands on a draft waits, and a list withdrawn before its start never counted.
        isNotNull(pl.approvedAt),
        or(isNull(pl.archivedAt), sql`${pl.effectiveFrom} <= ${istDate(pl.archivedAt)}`),
        // Of what was tried before the list counted, the price it started with is the one change,
        // and none where the list only took over the price that stood.
        sql`(not (${early}) or (
          ${log.newPrice} is distinct from ${stoodBefore}
          and not exists (
            select 1 from price_change_log later
             where later.price_list_item_id = ${log.priceListItemId}
               and (later.created_at, later.id) > (${log.createdAt}, ${log.id})
               and ${beforeItCounted(sql`later.created_at`)})))`,
        afterCursor(order, input.cursor),
      ),
    )
    .orderBy(...orderTerms(order))
    .limit((input.limit ?? 25) + 1);
}

/**
 * The change log of one item's or kit's price (`price_change_log`), newest first, on every list
 * the caller can read: the list and its version, the day the change counts from, the old and new
 * price, the reason and who changed it. A price on a draft is no change yet and is left out; of the
 * prices tried before a list counted only the last is one, from the price that stood before.
 */
export async function listPriceChanges(
  ctx: PricingContext,
  rawInput: unknown,
): Promise<PriceChangePageDto> {
  const query = 'pricing.changes.list';
  const input = parseQueryInput(ListPriceChangesInput, rawInput, query);
  checkPriceReader(ctx.principal, query);
  const rows = await priceChangesQuery(ctx, input);
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return PriceChangePageDto.parse({
    items: page.map((r) => ({
      id: r.id,
      priceListId: r.priceListId,
      tierCode: r.tierCode,
      tierName: r.tierName,
      entityId: r.entityId,
      version: r.version,
      countsFrom: r.countsFrom,
      oldPrice: r.oldPrice,
      newPrice: r.newPrice,
      reason: r.reason,
      changedByName: r.changedByName,
      createdAt: r.createdAt.toISOString(),
    })),
    nextCursor: nextCursor(
      changeOrder(),
      rows.length > input.limit,
      last === undefined ? undefined : { value: last.sortValue, id: last.id },
    ),
  });
}
