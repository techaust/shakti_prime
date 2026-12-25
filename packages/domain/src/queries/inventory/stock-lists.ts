import {
  LOW_STOCK_NEEDS,
  ListRunningLowInput,
  ListStockItemsInput,
  ReadStockTabsInput,
  RunningLowPageDto,
  StockItemPageDto,
  StockTabsDto,
  TAB_COUNT_LIMIT,
  type ItemWaitingDto,
  type LowStockNeed,
  type RunningLowRowDto,
  type StockItemsOnly,
  type StockItemRowDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { openPurchaseOrder, purchaseOrderOverdueSql } from '../procurement/order-queries';
import { containsPattern, startsWithPattern } from '../search-text';
import { itemSupplyOf, NO_SUPPLY } from './item-supply';
import { belowReorderFor, freeAtRule, freeQty, noMovementCutoff, noMovementSince } from './reports';
import {
  blindCompanies,
  companiesOf,
  companyArray,
  companyItemKey,
  companyItems,
  hiddenHubsOf,
  type CompanyItem,
} from './work-scope';

/**
 * The two lists of the Stock screen and the numbers beside its tabs (vs-stock), for a holder of
 * `inventory.stock.read`: an item once in each company, never a cost. Row security keeps each
 * company's rows, and hides from a counter what a live count covers.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const NameCursor = z.tuple([z.string(), z.uuid(), z.number().int()]);
const NeedCursor = z.tuple([z.number().int(), z.string(), z.uuid(), z.number().int()]);

const QTY = (value: SQL): SQL => sql`coalesce(${value}, 0)::numeric(15, 3)::text`;
const NONE = '0.000';

/** The item filters both lists share, over `i` (items). */
function itemFilters(input: {
  itemId?: string | undefined;
  category?: string | undefined;
  search?: string | undefined;
}): SQL {
  const { itemId, category, search } = input;
  return sql`${itemId === undefined ? sql`` : sql`and i.id = ${itemId}`}
    ${category === undefined ? sql`` : sql`and i.category = ${category}`}
    ${
      search === undefined
        ? sql``
        : sql`and (i.sku like ${startsWithPattern(search.toUpperCase())}
                   or i.name ilike ${containsPattern(search)})`
    }`;
}

/** An item the company of `e` has on hand or holds for orders, over `i` and `e`. */
const heldBy = (hubId: string | undefined): SQL => sql`exists (
      select 1 from stock_balances b
       where b.entity_id = e.id and b.item_id = i.id and (b.qty_on_hand > 0 or b.qty_reserved > 0)
         ${hubId === undefined ? sql`` : sql`and b.warehouse_id = ${hubId}`}
      offset 0)`;

/**
 * An item with a balance above zero in a bin of this kind of the company of `e`, over `i` and `e`.
 * Those bins' balances are read once and each item looked up among them, so a counter's
 * blind-count policy is weighed on those alone; asked item by item it was on every balance held.
 * `is true` keeps it such a look-up: as a join it was guessed at a few rows and read for each item.
 */
const standsIn = (
  kind: 'receiving' | 'quarantine',
  companies: readonly number[],
  hubId: string | undefined,
): SQL => sql`((e.id, i.id) in (
      select b.entity_id, b.item_id from stock_balances b
       where b.entity_id = any(${companyArray(companies)}) and b.qty_on_hand > 0
         and b.bin_id = any(array(select bn.id from bins bn where bn.kind = ${kind}))
         ${hubId === undefined ? sql`` : sql`and b.warehouse_id = ${hubId}`}) is true)`;

/**
 * An item on the All items list, over `i` (items) and `e` (the companies): held, and of what the
 * overview counts when only that is asked for.
 */
const itemListed = (
  companies: readonly number[],
  hubId: string | undefined,
  only: StockItemsOnly | undefined,
  now: Date,
): SQL => {
  if (only === 'in_quarantine') return standsIn('quarantine', companies, hubId);
  if (only === 'to_put_away') return standsIn('receiving', companies, hubId);
  return only === 'no_movement'
    ? sql`${heldBy(hubId)} and ${noMovementSince(sql`e.id`, noMovementCutoff(now))}`
    : heldBy(hubId);
};

/** A reorder rule that says its item runs low, over `rr` (`blind`: `blindCompanies()`), at one hub when asked. */
const lowRule = (
  blind: readonly number[],
  hubId: string | undefined,
): SQL => sql`${belowReorderFor(blind)}
    ${hubId === undefined ? sql`` : sql`and rr.warehouse_id = ${hubId}`}`;

interface Figures {
  onHand: string;
  held: string;
  free: string;
  places: StockItemRowDto['places'];
}

const NO_FIGURES: Figures = { onHand: NONE, held: NONE, free: NONE, places: [] };

/** What each of these items has on hand, held and free, and in which hubs, over all its bins. */
async function figuresOf(
  ctx: Ctx,
  items: readonly CompanyItem[],
  hubId: string | undefined,
): Promise<Map<string, Figures>> {
  if (items.length === 0) return new Map();
  const rows = (await ctx.tx.execute(sql`
    select x.entity_id as "entityId", x.item_id as "itemId", ${QTY(sql`sum(x.on_hand)`)} as "onHand",
           ${QTY(sql`sum(x.held)`)} as held, ${QTY(sql`sum(x.free)`)} as free,
           coalesce(json_agg(json_build_object('hubId', h.id, 'hubName', h.name,
                                               'onHand', x.on_hand::numeric(15, 3)::text)
                             order by h.code, h.id) filter (where x.on_hand > 0), '[]') as places
      from (select b.entity_id, b.item_id, b.warehouse_id, sum(b.qty_on_hand) as on_hand,
                   sum(b.qty_reserved) as held,
                   ${freeQty} as free
              from ${companyItems(items)}
              join stock_balances b on b.entity_id = w.entity_id and b.item_id = w.item_id
             where (b.qty_on_hand > 0 or b.qty_reserved > 0)
               ${hubId === undefined ? sql`` : sql`and b.warehouse_id = ${hubId}`}
             group by b.entity_id, b.item_id, b.warehouse_id) x
      join warehouses h on h.id = x.warehouse_id
     group by x.entity_id, x.item_id`)) as unknown as (CompanyItem & Figures)[];
  return new Map(
    rows.map(({ entityId, itemId, ...figures }) => [companyItemKey({ entityId, itemId }), figures]),
  );
}

interface ItemRow {
  entityId: number;
  itemId: string;
  sku: string;
  itemName: string;
  unit: StockItemRowDto['unit'];
  category: StockItemRowDto['category'];
}

const ITEM_COLUMNS = sql`i.id as "itemId", i.sku, i.name as "itemName", i.unit, i.category`;

/** Which of these items the Running low list has too. */
async function lowAmong(
  ctx: Ctx,
  items: readonly CompanyItem[],
  hubId: string | undefined,
): Promise<Set<string>> {
  if (items.length === 0) return new Set();
  const blind = await blindCompanies(ctx);
  const rows = (await ctx.tx.execute(sql`
    select w.entity_id as "entityId", w.item_id as "itemId"
      from ${companyItems(items)}
     where exists (select 1 from reservation_needs n
                    where n.entity_id = w.entity_id and n.item_id = w.item_id
                      and n.qty_backordered > 0)
        or exists (select 1 from reorder_rules rr
                    where rr.entity_id = w.entity_id and rr.item_id = w.item_id
                      and ${lowRule(blind, hubId)})`)) as unknown as CompanyItem[];
  return new Set(rows.map(companyItemKey));
}

/**
 * Stock › All items: each item a company holds, once, by name, with what is on hand, held for
 * orders and free, and the hubs it stands in; at one hub when it is named. The page's items are
 * found first and only theirs are summed, so no company's balances are added up as a whole.
 * `only` leaves what the overview counts: what is still to be put away, has not moved, or stands in
 * quarantine.
 */
export async function listStockItems(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<StockItemPageDto> {
  const input = parseQueryInput(ListStockItemsInput, rawInput, 'inventory.stock.items');
  const companies = companiesOf(ctx, input.entityId);
  checkPermission(ctx.principal, 'inventory.stock.read', 'entity');
  const after = input.cursor === undefined ? undefined : decodeCursor(NameCursor, input.cursor);
  const rows = (await ctx.tx.execute(sql`
    select e.id as "entityId", ${ITEM_COLUMNS}
      from items i cross join unnest(${companyArray(companies)}) as e(id)
     where ${itemListed(companies, input.hubId, input.only, now)} ${itemFilters(input)}
       ${
         after === undefined
           ? sql``
           : sql`and (i.name, i.id, e.id) > (${after[0]}, ${after[1]}::uuid, ${after[2]}::smallint)`
       }
     order by i.name, i.id, e.id
     limit ${input.limit + 1}`)) as unknown as ItemRow[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  const figures = await figuresOf(ctx, page, input.hubId);
  const low = await lowAmong(ctx, page, input.hubId);
  return StockItemPageDto.parse({
    items: page.map((row) => {
      const key = companyItemKey(row);
      return { ...row, ...(figures.get(key) ?? NO_FIGURES), runningLow: low.has(key) };
    }),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor([last.itemName, last.itemId, last.entityId])
        : null,
    hiddenHubs: await hiddenHubsOf(ctx, companies, input.hubId),
  });
}

/** The items below a reorder level, once each, over the companies given. */
const lowItems = (
  blind: readonly number[],
  companies: readonly number[],
  hubId?: string,
): SQL => sql`
      select distinct rr.entity_id, rr.item_id from reorder_rules rr
       where rr.entity_id = any(${companyArray(companies)}) and ${lowRule(blind, hubId)}`;

/** What runs low in these companies: below a level, or waited for by an order; each item once. */
const runningLowItems = (blind: readonly number[], companies: readonly number[]): SQL => sql`(
      select n.entity_id, n.item_id from reservation_needs n
       where n.entity_id = any(${companyArray(companies)}) and n.qty_backordered > 0
      union ${lowItems(blind, companies)})`;

/**
 * How many rows each list the overview's stock health opens has in a company, by the list's own
 * rule: a figure and the list it opens count the same.
 */
export function listedInStock(
  blind: readonly number[],
  list: 'running_low' | StockItemsOnly,
  entityId: number,
  now: Date,
): SQL {
  const companies = [entityId];
  return list === 'running_low'
    ? sql`(select count(*)::int from ${runningLowItems(blind, companies)} y)`
    : sql`(select count(*)::int from items i cross join unnest(${companyArray(companies)}) as e(id)
            where ${itemListed(companies, undefined, list, now)})`;
}

/** Where a need stands in the list, for the SQL that ranks it. */
const rankOf = (need: LowStockNeed): SQL => sql.raw(String(LOW_STOCK_NEEDS.indexOf(need)));

interface LowRow extends ItemRow {
  rank: number;
  total: number | null;
}

/**
 * Stock › Running low: the items of a company below their reorder level at a hub, or that an order
 * waits for, the most pressing first: an order waits; nothing is ordered; the order is late; an
 * order is only drafted; the rest is on its way. Within one need, by name.
 *
 * With a hub, the levels, the quantities and what is due in are that hub's. An order waits for the
 * item wherever it comes from, so an item an order waits for is listed at every hub.
 */
export async function listRunningLow(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<RunningLowPageDto> {
  const input = parseQueryInput(ListRunningLowInput, rawInput, 'inventory.stock.running_low');
  const companies = companiesOf(ctx, input.entityId);
  checkPermission(ctx.principal, 'inventory.stock.read', 'entity');
  const after = input.cursor === undefined ? undefined : decodeCursor(NeedCursor, input.cursor);
  const mine = companyArray(companies);
  const rows = (await ctx.tx.execute(sql`
    with low as materialized (${lowItems(await blindCompanies(ctx), companies, input.hubId)}),
    waiting as materialized (
      select distinct n.entity_id, n.item_id from reservation_needs n
       where n.entity_id = any(${mine}) and n.qty_backordered > 0),
    ordered as materialized (
      select l.entity_id, l.item_id, bool_or(${openPurchaseOrder}) as is_open,
             bool_or(${purchaseOrderOverdueSql(now)}) as is_late
        from purchase_orders p join po_lines l on l.po_id = p.id
       where p.entity_id = any(${mine}) and l.qty_received < l.qty
         and (p.state = 'draft' or ${openPurchaseOrder})
         ${input.hubId === undefined ? sql`` : sql`and p.deliver_to_warehouse_id = ${input.hubId}`}
       group by l.entity_id, l.item_id),
    needed as (
      select x.entity_id, x.item_id,
             case when bool_or(x.waits) then ${rankOf('order_waiting')}
                  when bool_and(o.item_id is null) then ${rankOf('nothing_ordered')}
                  when bool_or(o.is_late) then ${rankOf('order_late')}
                  when not bool_or(o.is_open) then ${rankOf('order_drafted')}
                  else ${rankOf('due_in')} end as rank
        from (select entity_id, item_id, false as waits from low
              union all select entity_id, item_id, true from waiting) x
        left join ordered o on o.entity_id = x.entity_id and o.item_id = x.item_id
       group by x.entity_id, x.item_id),
    listed as (
      select n.entity_id as "entityId", n.rank, ${ITEM_COLUMNS},
             ${after === undefined ? sql`count(*) over ()::int` : sql`null::int`} as total
        from needed n join items i on i.id = n.item_id
       where true ${itemFilters(input)})
    select * from listed l
     ${
       after === undefined
         ? sql``
         : sql`where (l.rank, l."itemName", l."itemId", l."entityId")
                     > (${after[0]}::int, ${after[1]}, ${after[2]}::uuid, ${after[3]}::smallint)`
     }
     order by l.rank, l."itemName", l."itemId", l."entityId"
     limit ${input.limit + 1}`)) as unknown as LowRow[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return RunningLowPageDto.parse({
    items: await lowRowsOf(ctx, page, now, input.hubId),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor([last.rank, last.itemName, last.itemId, last.entityId])
        : null,
    count: after === undefined ? Math.min(rows[0]?.total ?? 0, TAB_COUNT_LIMIT) : null,
    hiddenHubs: await hiddenHubsOf(ctx, companies, input.hubId),
  });
}

interface LowDetail {
  waiting: ItemWaitingDto;
  hasPreferredVendor: boolean;
  lowAt: RunningLowRowDto['lowAt'];
  hiddenByCount: boolean;
}

/** The page's rows with their quantities, who waits, what is on its way and where they run low. */
async function lowRowsOf(
  ctx: Ctx,
  page: readonly LowRow[],
  now: Date,
  hubId: string | undefined,
): Promise<RunningLowRowDto[]> {
  if (page.length === 0) return [];
  const figures = await figuresOf(ctx, page, hubId);
  const supply = await itemSupplyOf(ctx.tx, page, now, hubId);
  const blind = await blindCompanies(ctx);
  const details = (await ctx.tx.execute(sql`
    select w.entity_id as "entityId", w.item_id as "itemId",
           (select json_build_object('orders', count(distinct n.sales_order_id),
                                     'qty', ${QTY(sql`sum(n.qty_backordered)`)})
              from reservation_needs n
             where n.entity_id = w.entity_id and n.item_id = w.item_id
               and n.qty_backordered > 0) as waiting,
           exists (select 1 from item_vendors iv join vendors v on v.id = iv.vendor_id
                    where iv.item_id = w.item_id and iv.is_preferred and v.is_active)
             as "hasPreferredVendor",
           (select coalesce(json_agg(json_build_object(
                     'hubId', h.id, 'hubName', h.name, 'free', ${QTY(freeAtRule)},
                     'reorderLevel', ${QTY(sql`rr.reorder_level`)}) order by h.code, h.id), '[]')
              from reorder_rules rr join warehouses h on h.id = rr.warehouse_id
             where rr.entity_id = w.entity_id and rr.item_id = w.item_id
               and ${lowRule(blind, hubId)}) as "lowAt",
           ${
             blind.length > 0 ? sql`app.stock_count_hides(w.entity_id, w.item_id)` : sql`false`
           } as "hiddenByCount"
      from ${companyItems(page)}`)) as unknown as (CompanyItem & LowDetail)[];
  const detailOf = new Map(details.map((d) => [companyItemKey(d), d]));
  return page.map((row) => {
    const { rank, entityId, itemId, sku, itemName, unit, category } = row;
    const key = companyItemKey(row);
    const { free, held } = figures.get(key) ?? NO_FIGURES;
    const detail = detailOf.get(key);
    return {
      entityId,
      itemId,
      sku,
      itemName,
      unit,
      category,
      need: LOW_STOCK_NEEDS[rank] ?? 'due_in',
      free,
      held,
      waiting: detail?.waiting ?? { orders: 0, qty: NONE },
      supply: supply.get(key) ?? NO_SUPPLY,
      hasPreferredVendor: detail?.hasPreferredVendor ?? false,
      lowAt: detail?.lowAt ?? [],
      hiddenByCount: detail?.hiddenByCount ?? false,
    };
  });
}

/**
 * The numbers beside Stock's tabs, over every hub and item: each stops at `TAB_COUNT_LIMIT`, so
 * none counts a whole table, and only the tabs named are counted (a first page of
 * `listRunningLow()` without a filter carries its own number).
 */
export async function readStockTabs(ctx: Ctx, rawInput: unknown): Promise<StockTabsDto> {
  const input = parseQueryInput(ReadStockTabsInput, rawInput, 'inventory.stock.tabs');
  const companies = companiesOf(ctx, input.entityId);
  checkPermission(ctx.principal, 'inventory.stock.read', 'entity');
  const counted = (tab: ReadStockTabsInput['tabs'][number], rows: SQL): SQL =>
    input.tabs.includes(tab)
      ? sql`(select count(*)::int from (${rows} limit ${TAB_COUNT_LIMIT}) x)`
      : sql`null::int`;
  const blind = input.tabs.includes('running_low') ? await blindCompanies(ctx) : [];
  const [row] = (await ctx.tx.execute(sql`
    select ${counted(
      'running_low',
      sql`select 1 from ${runningLowItems(blind, companies)} y`,
    )} as "runningLow",
    ${counted(
      'items',
      sql`select 1 from items i cross join unnest(${companyArray(companies)}) as e(id)
           where ${itemListed(companies, undefined, undefined, new Date())}`,
    )} as items`)) as unknown as StockTabsDto[];
  return StockTabsDto.parse(row);
}
