import {
  hasGrant,
  ListPricedItemsInput,
  ListPricedKitsInput,
  PricedItemPageDto,
  PricedKitPageDto,
  type OneInStockDto,
  type PricedSort,
  type TierListDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, asc, eq, ilike, inArray, or, sql, type SQL } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import { istCalendarDate } from '../../numbering/financial-year';
import { trimZeros } from '../catalogue/item-detail';
import { previewLineAvailability, readsStockCounts } from '../inventory/availability';
import {
  afterCursor,
  keysetOrder,
  nextCursor,
  orderTerms,
  sortText,
  type SortKeys,
} from '../keyset-sort';
import { parseQueryInput } from '../parse-input';
import { uuidList } from '../sales/customer-matches';
import { containsPattern } from '../search-text';
import { checkPriceReader, ownListCompanies, requireCompany, tierLists } from './price-readers';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;
type ItemFilter = z.output<typeof ListPricedItemsInput>;
type KitFilter = z.output<typeof ListPricedKitsInput>;

const i = schema.items;
const k = schema.kits;
const pli = schema.priceListItems;

/** The items' and the kits' columns are alike, so one order and one filter serve both. */
const orderOf = (t: typeof i | typeof k, sort: PricedSort | undefined) => {
  const keys: SortKeys<PricedSort['column']> = {
    name: { expr: t.name, type: 'text', nullable: false },
    code: { expr: t.sku, type: 'text', nullable: false },
    updated: { expr: t.updatedAt, type: 'timestamptz', nullable: false },
  };
  return keysetOrder(keys, t.id, sort, { column: 'name', direction: 'asc' });
};

const listsOf = (tiers: readonly TierListDto[]): string[] =>
  tiers.flatMap((t) => (t.priceListId === null ? [] : [t.priceListId]));

/**
 * What both views filter by, over their own table. An item is not priced when a list in use has no
 * price for it; a tier with no list in use is not asked, and with no list at all nothing is priced.
 */
function filtersOf(
  t: typeof i | typeof k,
  target: AnyPgColumn,
  input: KitFilter,
  lists: readonly string[],
): (SQL | undefined)[] {
  const pattern = input.q === undefined ? undefined : containsPattern(input.q);
  return [
    input.notSold
      ? sql`(${t.archivedAt} is not null or not ${t.isActive})`
      : sql`(${t.archivedAt} is null and ${t.isActive})`,
    pattern === undefined ? undefined : or(ilike(t.name, pattern), ilike(t.sku, pattern)),
    input.notPriced && lists.length > 0
      ? sql`(select count(*) from ${pli}
              where ${target} = ${t.id} and ${pli.priceListId} = any(${uuidList(lists)}))
            < ${lists.length}`
      : undefined,
  ];
}

/** One page of the items, one row more than it holds, unexecuted for its plan. */
export function pricedItemsQuery(
  ctx: Pick<Ctx, 'tx'>,
  input: ItemFilter,
  lists: readonly string[],
) {
  const order = orderOf(i, input.sort);
  return ctx.tx
    .select({
      id: i.id,
      sku: i.sku,
      name: i.name,
      category: i.category,
      unit: i.unit,
      isActive: i.isActive,
      archivedAt: i.archivedAt,
      updatedAt: i.updatedAt,
      sortValue: sortText(order),
    })
    .from(i)
    .where(
      and(
        ...filtersOf(i, pli.itemId, input, lists),
        input.category === undefined ? undefined : eq(i.category, input.category),
        afterCursor(order, input.cursor),
      ),
    )
    .orderBy(...orderTerms(order))
    .limit(input.limit + 1);
}

/** The same for the kits. */
export function pricedKitsQuery(ctx: Pick<Ctx, 'tx'>, input: KitFilter, lists: readonly string[]) {
  const order = orderOf(k, input.sort);
  return ctx.tx
    .select({
      id: k.id,
      sku: k.sku,
      name: k.name,
      isActive: k.isActive,
      archivedAt: k.archivedAt,
      updatedAt: k.updatedAt,
      sortValue: sortText(order),
    })
    .from(k)
    .where(and(...filtersOf(k, pli.kitId, input, lists), afterCursor(order, input.cursor)))
    .orderBy(...orderTerms(order))
    .limit(input.limit + 1);
}

/** The prices of a page's rows on the lists in use, unexecuted for its plan. */
export function pagePricesQuery(
  ctx: Pick<Ctx, 'tx'>,
  target: typeof pli.itemId | typeof pli.kitId,
  ids: readonly string[],
  lists: readonly string[],
) {
  return ctx.tx
    .select({ id: target, priceListId: pli.priceListId, price: pli.price })
    .from(pli)
    .where(
      and(
        sql`${target} = any(${uuidList(ids)})`,
        sql`${pli.priceListId} = any(${uuidList(lists)})`,
      ),
    );
}

/** Each row's prices, one for each tier in the tiers' order. */
async function pricesOf(
  ctx: Ctx,
  target: typeof pli.itemId | typeof pli.kitId,
  ids: readonly string[],
  tiers: readonly TierListDto[],
): Promise<(id: string) => (string | null)[]> {
  const lists = listsOf(tiers);
  const rows =
    ids.length === 0 || lists.length === 0 ? [] : await pagePricesQuery(ctx, target, ids, lists);
  const found = new Map(rows.map((r) => [`${r.id ?? ''} ${r.priceListId}`, r.price]));
  return (id) => tiers.map((t) => found.get(`${id} ${t.priceListId ?? ''}`) ?? null);
}

/**
 * Whether the page shows stock: a company's only, how many are free for a reader of stock, and
 * whether there is any for a person who may quote (question 4 (a) of docs/03-roadmap-appendix/phase3.md).
 */
export function stockShown(
  ctx: Ctx,
  entityId: number | undefined,
): PricedItemPageDto['stockShown'] {
  if (entityId === undefined) return 'none';
  if (readsStockCounts(ctx.principal)) return 'counts';
  return hasGrant(ctx.principal.permissions, 'sales.quote.create', 'own') ? 'status' : 'none';
}

/**
 * What one of each row would find in the company's stock, by `previewLineAvailability()`. The lines
 * of one call share the stock, as a quote's do, so kits that hold the same item can come back partly
 * covered though one of each could be made: a kit is made whole, so partly covered means that at
 * least one can be.
 */
export async function stockOf(
  ctx: Ctx,
  entityId: number | undefined,
  shown: PricedItemPageDto['stockShown'],
  kind: 'itemId' | 'kitId',
  ids: readonly string[],
): Promise<(id: string) => OneInStockDto | null> {
  if (entityId === undefined || shown === 'none' || ids.length === 0) return () => null;
  const answer = await previewLineAvailability(ctx, {
    entityId,
    lines: ids.map((id, n) => ({ position: n + 1, [kind]: id, qty: '1' })),
  });
  const byPosition = new Map<number, OneInStockDto>();
  for (const line of answer.lines) {
    const status =
      kind === 'kitId' && line.status === 'partly_covered' ? ('covered' as const) : line.status;
    byPosition.set(line.position, { status, free: 'free' in line ? line.free : null });
  }
  const positions = new Map(ids.map((id, n) => [id, n + 1]));
  return (id) => byPosition.get(positions.get(id) ?? 0) ?? null;
}

async function pageFacts(ctx: Ctx, entityId: number | undefined, today: string) {
  return {
    tiers: await tierLists(ctx, entityId, today),
    ownListEntityIds: entityId === undefined ? await ownListCompanies(ctx, today) : [],
    stockShown: stockShown(ctx, entityId),
  };
}

/** Cuts the one row more that a page's query reads, and says where the next page starts. */
function cut<T extends { id: string; sortValue: string | null }>(
  rows: readonly T[],
  limit: number,
  order: ReturnType<typeof orderOf>,
) {
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    page,
    nextCursor: nextCursor(
      order,
      rows.length > limit,
      last === undefined ? undefined : { value: last.sortValue, id: last.id },
    ),
  };
}

/**
 * Prices and items › Items: the catalogue a page at a time, each item with its price on every
 * tier's list in use and, for a company, whether it is in stock. The company's own list prices a
 * tier where one is in force, else the group's. Selling prices only.
 */
export async function listPricedItems(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<PricedItemPageDto> {
  const query = 'pricing.items.list';
  const input = parseQueryInput(ListPricedItemsInput, rawInput, query);
  checkPriceReader(ctx.principal, query);
  requireCompany(ctx, input.entityId);
  const facts = await pageFacts(ctx, input.entityId, istCalendarDate(now));
  const rows = await pricedItemsQuery(ctx, input, listsOf(facts.tiers));
  const { page, nextCursor: next } = cut(rows, input.limit, orderOf(i, input.sort));
  const ids = page.map((r) => r.id);
  const prices = await pricesOf(ctx, pli.itemId, ids, facts.tiers);
  const stock = await stockOf(ctx, input.entityId, facts.stockShown, 'itemId', ids);
  return PricedItemPageDto.parse({
    ...facts,
    items: page.map((r) => ({
      itemId: r.id,
      sku: r.sku,
      name: r.name,
      category: r.category,
      unit: r.unit,
      sold: r.isActive && r.archivedAt === null,
      prices: prices(r.id),
      stock: stock(r.id),
      updatedAt: r.updatedAt.toISOString(),
    })),
    nextCursor: next,
  });
}

/** Prices and items › Kits: the same for the kits, each with what it holds. */
export async function listPricedKits(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<PricedKitPageDto> {
  const query = 'pricing.kits.list';
  const input = parseQueryInput(ListPricedKitsInput, rawInput, query);
  checkPriceReader(ctx.principal, query);
  requireCompany(ctx, input.entityId);
  const facts = await pageFacts(ctx, input.entityId, istCalendarDate(now));
  const rows = await pricedKitsQuery(ctx, input, listsOf(facts.tiers));
  const { page, nextCursor: next } = cut(rows, input.limit, orderOf(k, input.sort));
  const ids = page.map((r) => r.id);
  const prices = await pricesOf(ctx, pli.kitId, ids, facts.tiers);
  const stock = await stockOf(ctx, input.entityId, facts.stockShown, 'kitId', ids);
  const kc = schema.kitComponents;
  const holds =
    ids.length === 0
      ? []
      : await ctx.tx
          .select({ kitId: kc.kitId, itemId: i.id, name: i.name, unit: i.unit, qty: kc.qty })
          .from(kc)
          .innerJoin(i, eq(i.id, kc.itemId))
          .where(inArray(kc.kitId, ids))
          .orderBy(asc(i.name), asc(i.id));
  return PricedKitPageDto.parse({
    ...facts,
    items: page.map((r) => ({
      kitId: r.id,
      sku: r.sku,
      name: r.name,
      sold: r.isActive && r.archivedAt === null,
      holds: holds
        .filter((h) => h.kitId === r.id)
        .map(({ itemId, name, unit, qty }) => ({ itemId, name, unit, qty: trimZeros(qty) })),
      prices: prices(r.id),
      stock: stock(r.id),
      updatedAt: r.updatedAt.toISOString(),
    })),
    nextCursor: next,
  });
}
