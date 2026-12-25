import {
  DomainError,
  PRICE_LISTS_SHOWN,
  PriceListOverviewDto,
  PriceListOverviewInput,
  PricesOnListsDto,
  PricesOnListsInput,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { istCalendarDate } from '../../numbering/financial-year';
import { parseQueryInput } from '../parse-input';
import { toPriceListDto, type PriceListFacts } from './list-state';
import { stockOf, stockShown } from './priced-items';
import { checkPriceReader, ownListCompanies, requireCompany, tierLists } from './price-readers';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

interface ListRow extends Omit<PriceListFacts, 'approvedAt' | 'archivedAt'> {
  approvedAt: Date | string | null;
  archivedAt: Date | string | null;
}

const LIST_COLUMNS = sql`
  l.id, t.code as "tierCode", t.name as "tierName", l.entity_id as "entityId", l.version,
  l.effective_from::text as "effectiveFrom", l.effective_to::text as "effectiveTo",
  l.approved_at as "approvedAt", l.archived_at as "archivedAt"`;

const date = (value: Date | string | null) => (value === null ? null : new Date(value));

const listDto = (row: ListRow, today: string) =>
  toPriceListDto(
    { ...row, approvedAt: date(row.approvedAt), archivedAt: date(row.archivedAt) },
    today,
  );

/** Whether a list, `l`, may still change its prices. */
const openOn = (today: string): SQL =>
  sql`(l.archived_at is null and (l.effective_to is null or l.effective_to > ${today}::date))`;

/** The drafts, then the lists still to start, those in use and those that have ended. */
const placeOn = (today: string): SQL => sql`
  case when not ${openOn(today)} then 3 when l.approved_at is null then 0
       when l.effective_from > ${today}::date then 1 else 2 end`;

/** The lists of the company with the group's, or of every company of the request. */
const listsOfScope = (entityId: number | undefined): SQL =>
  entityId === undefined ? sql`true` : sql`(l.entity_id is null or l.entity_id = ${entityId})`;

/** How many items and kits are sold now. */
const SOLD = sql`((select count(*) from items where archived_at is null and is_active)
           + (select count(*) from kits where archived_at is null and is_active))`;

/** How many of them have a price on a list, `l`. */
const PRICED_ON_LIST = sql`(
             select count(*) from price_list_items p
               left join items i on i.id = p.item_id
               left join kits k on k.id = p.kit_id
              where p.price_list_id = l.id
                and coalesce(i.archived_at, k.archived_at) is null
                and coalesce(i.is_active, k.is_active))`;

/** How many items and kits sold have no price on a list, `l`: here, and on the General Manager's Home. */
export const NOT_PRICED_ON_LIST = sql`(${SOLD} - ${PRICED_ON_LIST})::int`;

/**
 * The lists, newest start first within each state, those that may still change with how many items
 * and kits sold have no price on them, for all at once.
 */
export function priceListsQuery(entityId: number | undefined, today: string): SQL {
  return sql`
    select ${LIST_COLUMNS},
           case when ${openOn(today)} then ${NOT_PRICED_ON_LIST} end as "notPriced"
      from price_lists l join price_tiers t on t.id = l.tier_id
     where (select app.require_price_reader()) and ${listsOfScope(entityId)}
     order by ${placeOn(today)}, l.effective_from desc, t.name, l.entity_id nulls first,
              l.version desc, l.id
     limit ${PRICE_LISTS_SHOWN + 1}`;
}

/** Prices and items › Price lists: the drafts first, then the lists to come, in use and ended. */
export async function readPriceLists(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<PriceListOverviewDto> {
  const query = 'pricing.lists.overview';
  const input = parseQueryInput(PriceListOverviewInput, rawInput, query);
  checkPriceReader(ctx.principal, query);
  requireCompany(ctx, input.entityId);
  const today = istCalendarDate(now);
  const rows = (await ctx.tx.execute(
    priceListsQuery(input.entityId, today),
  )) as unknown as (ListRow & { notPriced: number | null })[];
  return PriceListOverviewDto.parse({
    lists: rows
      .slice(0, PRICE_LISTS_SHOWN)
      .map((row) => ({ ...listDto(row, today), notPriced: row.notPriced })),
    more: rows.length > PRICE_LISTS_SHOWN,
  });
}

/** One item's or kit's price on every list that may still change, unexecuted for its plan. */
export function pricesOnListsQuery(
  target: { itemId?: string | undefined; kitId?: string | undefined },
  entityId: number | undefined,
  today: string,
): SQL {
  const own =
    target.itemId === undefined
      ? sql`p.kit_id = ${target.kitId ?? null}::uuid`
      : sql`p.item_id = ${target.itemId}::uuid`;
  return sql`
    select ${LIST_COLUMNS}, p.price::text as price
      from price_lists l
      join price_tiers t on t.id = l.tier_id
      left join price_list_items p on p.price_list_id = l.id and ${own}
     where (select app.require_price_reader()) and ${openOn(today)} and ${listsOfScope(entityId)}
       and (l.approved_at is not null or l.effective_from >= ${today}::date)
     order by ${placeOn(today)}, l.effective_from, t.name, l.entity_id nulls first, l.id`;
}

/**
 * One item or kit on its own page: each tier's price today and whose list it is, and its price on
 * every list that may still change, so a price waiting on a draft or a list to come shows its day,
 * and Set a price can choose among them (a draft whose start day has passed can never be approved,
 * so it is left out); and whether one of it is there, as its row on the list
 * says. Selling prices only.
 */
export async function readPricesOnLists(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<PricesOnListsDto> {
  const query = 'pricing.item.lists';
  const input = parseQueryInput(PricesOnListsInput, rawInput, query);
  checkPriceReader(ctx.principal, query);
  requireCompany(ctx, input.entityId);
  const isItem = input.itemId !== undefined;
  const found = (await ctx.tx.execute(
    isItem
      ? sql`select 1 from items where id = ${input.itemId}::uuid`
      : sql`select 1 from kits where id = ${input.kitId}::uuid`,
  )) as unknown as unknown[];
  if (found.length === 0) {
    throw new DomainError('not_found', 'the item or kit is not visible', {
      reason: isItem ? 'catalogue_item_missing' : 'catalogue_kit_missing',
    });
  }
  const today = istCalendarDate(now);
  const tiers = await tierLists(ctx, input.entityId, today);
  const rows = (await ctx.tx.execute(
    pricesOnListsQuery(input, input.entityId, today),
  )) as unknown as (ListRow & { price: string | null })[];
  // A list in use may still change, so today's prices are among the rows.
  const priceOn = new Map(rows.map((row) => [row.id, row.price]));
  const id = input.itemId ?? input.kitId ?? '';
  const shown = stockShown(ctx, input.entityId);
  const stock = await stockOf(ctx, input.entityId, shown, isItem ? 'itemId' : 'kitId', [id]);
  return PricesOnListsDto.parse({
    stock: stock(id),
    stockShown: shown,
    today: tiers.map((tier) => ({ ...tier, price: priceOn.get(tier.priceListId ?? '') ?? null })),
    lists: rows.map((row) => ({ ...listDto(row, today), price: row.price })),
    ownListEntityIds: input.entityId === undefined ? await ownListCompanies(ctx, today) : [],
  });
}
