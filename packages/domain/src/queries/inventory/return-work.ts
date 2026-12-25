import {
  DomainError,
  ListReturnSourcesInput,
  ListReturnWorkInput,
  ReadReturnTabsInput,
  ReadReturnWaitersInput,
  RETURN_VIEW_STATES,
  ReturnSourcePageDto,
  ReturnTabsDto,
  ReturnWaitersDto,
  ReturnWorkPageDto,
  TAB_COUNT_LIMIT,
  type ReturnKind,
  type ReturnSourceRowDto,
  type ReturnState,
  type ReturnWait,
  type ReturnWorkRowDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { RETURN_GRANT } from '../../commands/inventory/returns-shared';
import { cursorTime, CursorTimeSchema, microsecondText } from '../cursor-time';
import { NAME_SIMILARITY } from '../name-match';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { seesOrdersWithoutPrices } from '../sales/orders-without-prices';
import { containsPattern, dispatchNumber, matchesBySimilarity } from '../search-text';
import {
  assertStockReader,
  DISPATCH_LINE_LEFT,
  dispatchOrders,
  RECEIPT_LINE_LEFT,
  type DispatchOrder,
} from './returns';
import { companiesOf, companyArray } from './work-scope';
import { fromCustomer, holds, workSearch, type WorkSearch } from './work-search';

/**
 * The Returns screen's list and tabs, what a return is started from, and which of its items other
 * orders wait for (vs-returns), for a person who reads the company's stock. No read carries a
 * value, a cost or a rate, and none holds stock: what it says of an order or a dispatch is a link.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const TimeCursor = z.tuple([CursorTimeSchema, z.uuid()]);

const stateList = (list: readonly ReturnState[]): SQL =>
  sql.join(
    list.map((s) => sql`${s}`),
    sql`, `,
  );

const waitOf = (kind: ReturnKind, state: ReturnState): ReturnWait | null => {
  if (state === 'received') return 'decide';
  if (state !== 'draft') return null;
  return kind === 'customer' ? 'receive' : 'send';
};

interface WorkRow {
  id: string;
  entityId: number;
  returnNo: number;
  kind: ReturnKind;
  state: ReturnState;
  dispatchId: string | null;
  sourceId: string;
  sourceNo: string;
  vendorName: string | null;
  hubName: string;
  reason: string;
  cancelReason: string | null;
  firstItem: string;
  lines: number;
  linesToDecide: number;
  createdAt: Date | string;
  stateChangedAt: Date | string;
  sortKey: string;
}

/** The returns, over the alias `r`, a search finds: by its party, a serial on it or its number. */
const returnFound = (find: WorkSearch): SQL => sql`and (
           ${find.number === undefined ? sql`` : sql`r.return_no = ${find.number} or`}
           ${
             find.serial === undefined
               ? sql``
               : // Each returned serial is looked up, and not every serial of the companies read: a
                 // person who counts is asked of each one whether a count hides it.
                 sql`r.id in (select rs.return_id from stock_return_serials rs
                       cross join lateral (select s.serial_no from serials s
                                            where s.id = rs.serial_id offset 0) s
                      where s.serial_no ilike ${find.serial}) or`
           }
           ${fromCustomer('dispatch', sql`r.dispatch_id`, find)}
           or exists (select 1 from goods_receipts g
                        join purchase_orders po on po.id = g.po_id
                        join vendors v on v.id = po.vendor_id
                       where g.id = r.goods_receipt_id and ${holds(sql`v.name`, find)}))`;

/**
 * A page of returns that wait for a person, the oldest first, or of finished ones, the last
 * finished first, over a company or every company of the request; with a text, those it finds. What waits is ordered by when it
 * was recorded, so a return received while someone pages stays in its place.
 */
export async function listReturnWork(ctx: Ctx, rawInput: unknown): Promise<ReturnWorkPageDto> {
  const input = parseQueryInput(ListReturnWorkInput, rawInput, 'inventory.return.work');
  const companies = companiesOf(ctx, input.entityId);
  assertStockReader(ctx, 'inventory.return.work');
  const work = input.view === 'to_do';
  const at = work ? sql`r.created_at` : sql`r.state_changed_at`;
  const states: readonly ReturnState[] =
    input.state === undefined ? RETURN_VIEW_STATES[input.view] : [input.state];
  // Both kinds named, so the (company, kind, state) index serves the open ones however long the
  // history behind them.
  const kind =
    input.kind === undefined
      ? sql`r.kind in ('customer', 'supplier')`
      : sql`r.kind = ${input.kind}`;
  const after = input.cursor === undefined ? undefined : decodeCursor(TimeCursor, input.cursor);
  const find = workSearch(input.q, 'return');
  const rows = (await ctx.tx.execute(sql`
    with page as materialized (
      select r.*, ${at} as sort_at from stock_returns r
       where r.entity_id = any(${companyArray(companies)}) and ${kind}
         and r.state in (${stateList(states)})
         ${input.hubId === undefined ? sql`` : sql`and r.warehouse_id = ${input.hubId}`}
         ${find === undefined ? sql`` : returnFound(find)}
         ${
           after === undefined
             ? sql``
             : sql`and (${at}, r.id) ${work ? sql`>` : sql`<`} (${cursorTime(after[0])}, ${after[1]}::uuid)`
         }
       order by ${work ? sql`${at}, r.id` : sql`${at} desc, r.id desc`}
       limit ${input.limit + 1})
    select r.id, r.entity_id as "entityId", r.return_no as "returnNo", r.kind, r.state,
           r.dispatch_id as "dispatchId", coalesce(r.dispatch_id, r.goods_receipt_id) as "sourceId",
           coalesce(d.dispatch_no::text, g.grn_no) as "sourceNo", v.name as "vendorName",
           w.name as "hubName", r.reason, r.cancel_reason as "cancelReason",
           l."firstItem", l.lines, l."linesToDecide",
           r.created_at as "createdAt", r.state_changed_at as "stateChangedAt",
           ${microsecondText(sql`r.sort_at`)} as "sortKey"
      from page r
      join warehouses w on w.id = r.warehouse_id
      left join dispatches d on d.id = r.dispatch_id
      left join goods_receipts g on g.id = r.goods_receipt_id
      left join purchase_orders po on po.id = g.po_id
      left join vendors v on v.id = po.vendor_id
      cross join lateral (
        select coalesce((array_agg(i.name order by x.position))[1], '') as "firstItem",
               count(*)::int as lines,
               (count(*) filter (where r.state = 'received' and
                 x.qty_to_storage + x.qty_to_surplus + x.qty_scrapped < x.qty))::int as "linesToDecide"
          from stock_return_lines x join items i on i.id = x.item_id
         where x.return_id = r.id) l
     order by ${work ? sql`r.sort_at, r.id` : sql`r.sort_at desc, r.id desc`}`)) as unknown as WorkRow[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  const facts = await dispatchOrders(
    ctx,
    page.flatMap((r) => (r.dispatchId === null ? [] : [r.dispatchId])),
  );
  return ReturnWorkPageDto.parse({
    items: page.map((r): ReturnWorkRowDto => ({
      id: r.id,
      entityId: r.entityId,
      returnNo: r.returnNo,
      kind: r.kind,
      state: r.state,
      party: r.dispatchId === null ? r.vendorName : (facts.get(r.dispatchId)?.customerName ?? null),
      sourceNo: r.sourceNo,
      sourceId: r.sourceId,
      hubName: r.hubName,
      reason: r.reason,
      cancelReason: r.cancelReason,
      firstItem: r.firstItem,
      lines: r.lines,
      linesToDecide: r.linesToDecide,
      waitsFor: waitOf(r.kind, r.state),
      createdAt: new Date(r.createdAt).toISOString(),
      stateChangedAt: new Date(r.stateChangedAt).toISOString(),
    })),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor([last.sortKey, last.id])
        : null,
  });
}

/** The numbers beside the page's three tabs, each up to `TAB_COUNT_LIMIT`. */
export async function readReturnTabs(ctx: Ctx, rawInput: unknown): Promise<ReturnTabsDto> {
  const input = parseQueryInput(ReadReturnTabsInput, rawInput, 'inventory.return.tabs');
  const companies = companyArray(companiesOf(ctx, input.entityId));
  assertStockReader(ctx, 'inventory.return.tabs');
  const returns = (states: readonly ReturnState[]): SQL => sql`(
      select count(*)::int from (
        select 1 from stock_returns r
         where r.entity_id = any(${companies}) and r.kind in ('customer', 'supplier')
           and r.state in (${stateList(states)})
         limit ${TAB_COUNT_LIMIT}) x)`;
  const [row] = (await ctx.tx.execute(sql`
    select ${returns(RETURN_VIEW_STATES.to_do)} as "toDo",
           ${returns(RETURN_VIEW_STATES.finished)} as finished,
           (select count(*)::int from (
              select 1 from surplus_pool p
               where p.entity_id = any(${companies}) and p.state = 'available'
               limit ${TAB_COUNT_LIMIT}) x) as leftovers`)) as unknown as ReturnTabsDto[];
  return ReturnTabsDto.parse(row);
}

interface SourceRow {
  sourceId: string;
  entityId: number;
  sourceNo: string;
  orderId: string;
  orderNo: string | null;
  vendorName: string | null;
  hubName: string;
  at: Date | string;
  firstItem: string;
  lines: number;
  nothingLeft: boolean;
  orderTakesReturn: boolean | null;
  sortKey: string;
}

type SourceInput = z.output<typeof ListReturnSourcesInput>;

/** The first of a source's items with how many it has, and whether anything on it is left. */
const lineFacts = (lines: SQL, left: SQL): SQL => sql`
      cross join lateral (
        select coalesce((array_agg(i.name order by l.at, l.id))[1], '') as "firstItem",
               count(*)::int as lines
          from (${lines}) l join items i on i.id = l.item_id) n
      cross join lateral (select not exists (
        select 1 from (${lines}) l where ${left} > 0) as "nothingLeft") f`;

/** Delivered deliveries and collections: the last of each company, or those the text finds. */
function deliveriesQuery(input: SourceInput, companies: readonly number[]): SQL {
  const after = input.cursor === undefined ? undefined : decodeCursor(TimeCursor, input.cursor);
  const goods = sql`d.state = 'delivered' and d.kind in ('delivery', 'collect')`;
  const found =
    input.q === undefined
      ? sql`
      select d.*, null::bigint as n
        from unnest(${companyArray(companies)}) as e(id)
        cross join lateral (
          select d.* from dispatches d
           where d.entity_id = e.id and ${goods}
             ${after === undefined ? sql`` : sql`and (d.delivered_at, d.id) < (${cursorTime(after[0])}, ${after[1]}::uuid)`}
           order by d.delivered_at desc, d.id desc
           limit ${input.limit + 1}) d
       order by d.delivered_at desc, d.id desc
       limit ${input.limit + 1}`
      : // The definer finds transfers too, by their number, so it is asked for its most.
        sql`
      select d.*, x.n
        from app.dispatch_find_ids(${input.q}::text, ${dispatchNumber(input.q) ?? null}::integer,
               ${matchesBySimilarity(input.q) ? NAME_SIMILARITY : null}::real,
               ${input.entityId ?? null}::smallint, '{delivered}'::text[], 200)
               with ordinality as x(id, n)
        join dispatches d on d.id = x.id
       where ${goods}
       order by x.n
       limit ${input.limit + 1}`;
  return sql`
    with found as materialized (${found})
    select d.id as "sourceId", d.entity_id as "entityId", d.dispatch_no::text as "sourceNo",
           d.sales_order_id as "orderId", null as "orderNo", null as "vendorName",
           w.name as "hubName", d.delivered_at as at, n."firstItem", n.lines, f."nothingLeft",
           so.state in ('partially_dispatched', 'dispatched', 'invoiced', 'closed') as "orderTakesReturn",
           ${microsecondText(sql`d.delivered_at`)} as "sortKey"
      from found d
      join warehouses w on w.id = d.from_warehouse_id
      left join sales_orders so on so.id = d.sales_order_id
      ${lineFacts(sql`select l.*, l.position as at from dispatch_lines l where l.dispatch_id = d.id`, DISPATCH_LINE_LEFT)}
     order by d.n, d.delivered_at desc, d.id desc`;
}

/** Posted receipts: the last of each company, or those with the text in a number or the vendor. */
function receiptsQuery(input: SourceInput, companies: readonly number[]): SQL {
  const after = input.cursor === undefined ? undefined : decodeCursor(TimeCursor, input.cursor);
  const like = input.q === undefined ? undefined : containsPattern(input.q);
  return sql`
    with found as materialized (
      select g.*
        from unnest(${companyArray(companies)}) as e(id)
        cross join lateral (
          select g.* from goods_receipts g
           where g.entity_id = e.id and g.state = 'posted'
             ${after === undefined ? sql`` : sql`and (g.received_at, g.id) < (${cursorTime(after[0])}, ${after[1]}::uuid)`}
             ${
               like === undefined
                 ? sql``
                 : sql`and (g.grn_no ilike ${like} or g.po_id in (
                         select p.id from purchase_orders p join vendors v on v.id = p.vendor_id
                          where p.entity_id = e.id and (p.po_no ilike ${like} or v.name ilike ${like})))`
             }
           order by g.received_at desc, g.id desc
           limit ${input.limit + 1}) g
       order by g.received_at desc, g.id desc
       limit ${input.limit + 1})
    select g.id as "sourceId", g.entity_id as "entityId", g.grn_no as "sourceNo",
           g.po_id as "orderId", po.po_no as "orderNo", v.name as "vendorName",
           w.name as "hubName", g.received_at as at, n."firstItem", n.lines, f."nothingLeft",
           po.state not in ('closed', 'cancelled') as "orderTakesReturn",
           ${microsecondText(sql`g.received_at`)} as "sortKey"
      from found g
      join warehouses w on w.id = g.warehouse_id
      join purchase_orders po on po.id = g.po_id
      join vendors v on v.id = po.vendor_id
      ${lineFacts(
        sql`select l.*, pl.line_no as at from goods_receipt_lines l
              join po_lines pl on pl.id = l.po_line_id where l.receipt_id = g.id`,
        RECEIPT_LINE_LEFT,
      )}
     order by g.received_at desc, g.id desc`;
}

/**
 * What these orders' states say of a return, for a dispatcher who reads no order in full; the
 * others' come under the orders' own policy.
 */
async function ordersTakingReturns(
  ctx: Ctx,
  orderIds: readonly string[],
): Promise<Map<string, boolean>> {
  if (orderIds.length === 0 || !seesOrdersWithoutPrices(ctx.principal)) return new Map();
  const rows = (await ctx.tx.execute(sql`
    select o.order_id as id, o.state in ('partially_dispatched', 'dispatched', 'invoiced', 'closed') as takes
      from app.orders_without_prices(${`{${[...new Set(orderIds)].join(',')}}`}::uuid[]) o`)) as unknown as {
    id: string;
    takes: boolean;
  }[];
  return new Map(rows.map((r) => [r.id, r.takes]));
}

/**
 * What a return is started from: the last deliveries and collections (a customer's return, or
 * leftovers to log), the newest first, or the last posted receipts (goods for a vendor); with a
 * text, the deliveries it finds, the closest first, or the receipts it finds, the newest first. For
 * who may start that kind of return. Each says whether anything on it is left to return and
 * whether its order still takes one, so nobody fills a form that the command then refuses.
 */
export async function listReturnSources(ctx: Ctx, rawInput: unknown): Promise<ReturnSourcePageDto> {
  const input = parseQueryInput(ListReturnSourcesInput, rawInput, 'inventory.return.sources');
  const companies = companiesOf(ctx, input.entityId);
  assertStockReader(ctx, 'inventory.return.sources');
  checkPermission(ctx.principal, RETURN_GRANT[input.kind].permission, 'entity');
  const customer = input.kind === 'customer';
  const rows = (await ctx.tx.execute(
    customer ? deliveriesQuery(input, companies) : receiptsQuery(input, companies),
  )) as unknown as SourceRow[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  const more = rows.length > input.limit;
  const facts = customer
    ? await dispatchOrders(
        ctx,
        page.map((r) => r.sourceId),
      )
    : new Map<string, DispatchOrder>();
  const takes = customer
    ? await ordersTakingReturns(
        ctx,
        page.map((r) => r.orderId),
      )
    : new Map<string, boolean>();
  return ReturnSourcePageDto.parse({
    items: page.map((r): ReturnSourceRowDto => {
      const order = facts.get(r.sourceId);
      return {
        kind: input.kind,
        sourceId: r.sourceId,
        entityId: r.entityId,
        sourceNo: r.sourceNo,
        orderNo: customer ? (order?.soNo ?? null) : r.orderNo,
        party: customer ? (order?.customerName ?? null) : r.vendorName,
        place: order?.place ?? null,
        hubName: r.hubName,
        at: new Date(r.at).toISOString(),
        firstItem: r.firstItem,
        lines: r.lines,
        nothingLeft: r.nothingLeft,
        orderTakesReturn: takes.get(r.orderId) ?? r.orderTakesReturn,
      };
    }),
    nextCursor:
      more && input.q === undefined && last !== undefined
        ? encodeCursor([last.sortKey, last.sourceId])
        : null,
    more,
  });
}

/**
 * Which items still to decide on a customer's return other orders of the company wait for, and for
 * how much in all: the tip beside a line. The return's own order is left out, since receiving the
 * return puts its goods back on that order. Nothing is held by it.
 */
export async function readReturnWaiters(ctx: Ctx, rawInput: unknown): Promise<ReturnWaitersDto> {
  const input = parseQueryInput(ReadReturnWaitersInput, rawInput, 'inventory.return.waiters');
  companiesOf(ctx, input.entityId);
  assertStockReader(ctx, 'inventory.return.waiters');
  const [found] = (await ctx.tx.execute(sql`
    select d.sales_order_id as "orderId" from stock_returns r
      left join dispatches d on d.id = r.dispatch_id
     where r.id = ${input.returnId} and r.entity_id = ${input.entityId}`)) as unknown as {
    orderId: string | null;
  }[];
  if (found === undefined) {
    throw new DomainError('not_found', `return ${input.returnId} is not visible`, {
      reason: 'return_missing',
    });
  }
  const items = (await ctx.tx.execute(sql`
    select n.item_id as "itemId", count(distinct n.sales_order_id)::int as orders,
           sum(n.qty_backordered)::numeric(15, 3)::text as qty
      from reservation_needs n
     where n.entity_id = ${input.entityId} and n.qty_backordered > 0
       and n.sales_order_id is distinct from ${found.orderId}
       and n.item_id in (
         select l.item_id from stock_return_lines l join stock_returns r on r.id = l.return_id
          where l.return_id = ${input.returnId} and r.kind = 'customer'
            and r.state in (${stateList(RETURN_VIEW_STATES.to_do)})
            and l.qty_to_storage + l.qty_to_surplus + l.qty_scrapped < l.qty)
     group by n.item_id
     order by n.item_id`)) as unknown as ReturnWaitersDto['items'];
  return ReturnWaitersDto.parse({ returnId: input.returnId, items });
}
