import {
  DomainError,
  PRICES_BY_OTHERS_SHOWN,
  PriceSheetCountsDto,
  PriceSheetDto,
  ReadPriceSheetInput,
  type PriceSheetRowDto,
  type PriceSheetView,
  type TierListDto,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, desc, eq, ne, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import { istCalendarDate } from '../../numbering/financial-year';
import {
  afterCursor,
  keysetOrder,
  nextCursor,
  orderTerms,
  sortText,
  type SortKeys,
} from '../keyset-sort';
import { parseQueryInput } from '../parse-input';
import { containsPattern } from '../search-text';
import { toPriceListDto, type PriceListFacts } from './list-state';
import { checkPriceReader, readsPrices, tierLists } from './price-readers';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;
type Filter = z.output<typeof ReadPriceSheetInput>;
/** The list on the page and the list in use today it is held against, if there is one. */
interface Lists {
  listId: string;
  todayId: string | null;
}

/** By name, over the rows `s` that `sheetRows()` makes of items and kits together. */
const SHEET_ORDER_KEYS: SortKeys<'name'> = {
  name: { expr: sql`s.name`, type: 'text', nullable: false },
};
const byName = () =>
  keysetOrder(SHEET_ORDER_KEYS, sql`s.id`, undefined, { column: 'name', direction: 'asc' });

/**
 * One kind's part of the sheet: what is sold, with its price on the list and on today's. The first
 * line asks the database whether the caller may read prices at all.
 */
function part(kind: 'item' | 'kit', { listId, todayId }: Lists, where: SQL): SQL {
  const table = kind === 'item' ? sql`items` : sql`kits`;
  const target = kind === 'item' ? sql`item_id` : sql`kit_id`;
  return sql`
    select ${kind}::text as kind, c.id, c.sku, c.name,
           ${kind === 'item' ? sql`c.unit` : sql`'set'::text`} as unit,
           p.price, t.price as today
      from ${table} c
      left join price_list_items p on p.${target} = c.id and p.price_list_id = ${listId}::uuid
      left join price_list_items t on t.${target} = c.id and t.price_list_id = ${todayId}::uuid
     where (select app.require_price_reader())
       and c.archived_at is null and c.is_active and ${where}`;
}

/** The items and kits of the search and category asked for, as `s`. */
function sheetRows(input: Filter, lists: Lists): SQL {
  const pattern = input.q === undefined ? undefined : containsPattern(input.q);
  const text =
    pattern === undefined ? sql`true` : sql`(c.name ilike ${pattern} or c.sku ilike ${pattern})`;
  const { category } = input;
  const parts = [
    ...(category === 'kit'
      ? []
      : [
          part(
            'item',
            lists,
            category === undefined ? text : sql`${text} and c.category = ${category}`,
          ),
        ]),
    ...(category === undefined || category === 'kit' ? [part('kit', lists, text)] : []),
  ];
  return sql`(${sql.join(parts, sql` union all `)}) s`;
}

/** What each view holds; the list and the counts read the same lines. */
const VIEW_WHERE: Record<PriceSheetView, SQL> = {
  not_priced: sql`s.price is null`,
  // A price where today there is none is a change too.
  changed: sql`(s.price is not null and s.price is distinct from s.today)`,
  all: sql`true`,
};

/**
 * One page of the sheet, one row more than it holds. The change is worked out here, in paise. A row
 * asked for alone is found whatever the search: it was typed under another.
 */
export function priceSheetQuery(input: Filter, lists: Lists): SQL {
  const searched =
    input.rowId === undefined ? input : { ...input, q: undefined, category: undefined };
  const order = byName();
  const after = afterCursor(order, input.cursor);
  return sql`
    select s.kind, s.id, s.sku, s.name, s.unit, s.today::text as today, s.price::text as price,
           (s.price - s.today)::numeric(14, 2)::text as change, ${sortText(order)} as "sortValue"
      from ${sheetRows(searched, lists)}
     where ${VIEW_WHERE[input.view]}
       ${input.rowId === undefined ? sql`` : sql`and s.id = ${input.rowId}::uuid`} ${after === undefined ? sql`` : sql`and ${after}`}
     order by ${sql.join(orderTerms(order), sql`, `)}
     limit ${input.limit + 1}`;
}

export function priceSheetCountsQuery(input: Filter, lists: Lists): SQL {
  return sql`
    select count(*) filter (where ${VIEW_WHERE.not_priced})::int as not_priced,
           count(*) filter (where ${VIEW_WHERE.changed})::int as changed,
           count(*)::int as all
      from ${sheetRows(input, lists)}`;
}

/**
 * The prices other people than `principalId` set last on a list, one for each item or kit, the
 * newest first, each with who set it and when. What the list copied from the one before it as it was made is no one's price.
 */
export function pricesSetByOthers(ctx: Pick<Ctx, 'tx'>, priceListId: string, principalId: string) {
  const log = schema.priceChangeLog;
  const pli = schema.priceListItems;
  const pl = schema.priceLists;
  const i = schema.items;
  const k = schema.kits;
  return ctx.tx
    .select({
      id: log.id,
      name: sql<string>`coalesce(${i.name}, ${k.name})`,
      price: log.newPrice,
      by: log.changedBy,
      at: log.createdAt,
    })
    .from(log)
    .innerJoin(pli, eq(pli.id, log.priceListItemId))
    .innerJoin(pl, eq(pl.id, pli.priceListId))
    .leftJoin(i, eq(i.id, pli.itemId))
    .leftJoin(k, eq(k.id, pli.kitId))
    .where(
      and(
        readsPrices,
        eq(pl.id, priceListId),
        ne(log.changedBy, principalId),
        ne(log.createdAt, pl.createdAt),
        sql`not exists (
          select 1 from price_change_log later
           where later.price_list_item_id = ${log.priceListItemId}
             and later.changed_by <> ${principalId}
             and (later.created_at, later.id) > (${log.createdAt}, ${log.id}))`,
      ),
    )
    .orderBy(desc(log.createdAt), desc(log.id))
    .limit(PRICES_BY_OTHERS_SHOWN);
}

/** How many of the items and kits sold have no price on a list. */
export async function notPricedOn(ctx: Pick<Ctx, 'tx'>, priceListId: string): Promise<number> {
  const whole = { priceListId, view: 'not_priced', limit: 1 } as const;
  const [counts] = await ctx.tx.execute(
    priceSheetCountsQuery(whole, { listId: priceListId, todayId: null }),
  );
  return PriceSheetCountsDto.parse(counts).not_priced;
}

/** The list on the page, as its state rules read it, with its tier. */
async function listOf(
  ctx: Ctx,
  priceListId: string,
): Promise<PriceListFacts & { tierId: string; approvedByName: string | null }> {
  const pl = schema.priceLists;
  const t = schema.priceTiers;
  const p = schema.principals;
  const [list] = await ctx.tx
    .select({
      id: pl.id,
      tierId: pl.tierId,
      tierCode: t.code,
      tierName: t.name,
      entityId: pl.entityId,
      version: pl.version,
      effectiveFrom: pl.effectiveFrom,
      effectiveTo: pl.effectiveTo,
      approvedAt: pl.approvedAt,
      archivedAt: pl.archivedAt,
      approvedByName: p.displayName,
    })
    .from(pl)
    .innerJoin(t, eq(t.id, pl.tierId))
    .leftJoin(p, eq(p.id, pl.approvedBy))
    .where(eq(pl.id, priceListId))
    .limit(1);
  if (!list) {
    throw new DomainError('not_found', `price list ${priceListId} is not visible`, {
      reason: 'price_list_missing',
    });
  }
  return list;
}

/**
 * One price list typed down: every item and kit sold, by name, with its price on this list, what
 * the list in use today asks for the same tier and company, and the difference. Today's list is
 * the one a quote made now would use, so a company's own first list is held against the group's.
 * A list of another company is not found.
 */
export async function readPriceSheet(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<PriceSheetDto> {
  const query = 'pricing.sheet';
  const input = parseQueryInput(ReadPriceSheetInput, rawInput, query);
  checkPriceReader(ctx.principal, query);
  const today = istCalendarDate(now);
  const list = await listOf(ctx, input.priceListId);
  const tiers = await tierLists(ctx, list.entityId ?? undefined, today);
  const inUse = tiers.find((t) => t.tierId === list.tierId && t.priceListId !== null) ?? null;
  const lists: Lists = { listId: list.id, todayId: inUse?.priceListId ?? null };
  const rows = (await ctx.tx.execute(
    priceSheetQuery(input, lists),
  )) as unknown as (PriceSheetRowDto & { sortValue: string })[];
  const [counts] =
    input.cursor === undefined ? await ctx.tx.execute(priceSheetCountsQuery(input, lists)) : [];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  const shown = toPriceListDto(list, today);
  // What the approval is held to is the page as it was opened, not a row read again on it.
  const setByOthers =
    shown.state === 'draft' && input.cursor === undefined && input.rowId === undefined
      ? await pricesSetByOthers(ctx, list.id, ctx.principal.id)
      : null;
  return PriceSheetDto.parse({
    list: shown,
    approvedByName: list.approvedByName,
    todayList: inUse satisfies TierListDto | null,
    startPassed: list.effectiveFrom < today,
    counts: counts === undefined ? null : PriceSheetCountsDto.parse(counts),
    setByOthers: setByOthers?.map(({ id, name, price }) => ({ id, name, price })) ?? null,
    items: page.map(
      ({ kind, id, sku, name, unit, today: asked, price, change }): PriceSheetRowDto => ({
        kind,
        id,
        sku,
        name,
        unit,
        today: asked,
        price,
        change,
      }),
    ),
    nextCursor: nextCursor(
      byName(),
      rows.length > input.limit,
      last === undefined ? undefined : { value: last.sortValue, id: last.id },
    ),
  });
}
