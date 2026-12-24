import {
  LEFTOVER_USES_SHOWN,
  LeftoverPageDto,
  ListLeftoversInput,
  type LeftoverRowDto,
  type LeftoverUseDto,
  type SurplusSourceKind,
  type SurplusState,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { cursorTime, CursorTimeSchema, microsecondText } from '../cursor-time';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { orderNamesForDispatcher } from '../sales/orders-without-prices';
import { assertStockReader, dispatchOrders } from './returns';
import { companiesOf, companyArray, hiddenHubsOf, idArray } from './work-scope';
import { fromCustomer, holds, serialHolds, workSearch, type WorkSearch } from './work-search';

/**
 * The Leftovers tab (vs-returns), for a person who reads the company's stock: where each lot came
 * from, what is left of it and which dispatch being picked could use it. No value is told, the
 * lots stand at zero; and a dispatch named here is a link, nothing is held for it.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const TimeCursor = z.tuple([CursorTimeSchema, z.uuid()]);

interface LotRow {
  id: string;
  entityId: number;
  itemId: string;
  sku: string;
  itemName: string;
  serialNo: string | null;
  hubId: string;
  hubName: string;
  binCode: string;
  qty: string;
  state: SurplusState;
  note: string | null;
  createdAt: Date | string;
  sourceKind: SurplusSourceKind;
  sourceId: string | null;
  sourceNo: string | null;
  /** The dispatch whose customer the lot came back from: its own, or its return's. */
  fromDispatchId: string | null;
  orderCustomer: string | null;
  takenById: string | null;
  takenByNo: number | null;
  sortKey: string;
}

type UseRow = Omit<LeftoverUseDto, 'customerName'> & { lotId: string; n: number };

/**
 * The deliveries and collections being picked whose line may take some of these lots, by the rule
 * of `app.surplus_reuse()`: of the lot's company, hub and item, no more than the line still needs
 * and than is held for it there. The longest waiting first, one more than are shown.
 */
async function usesOf(ctx: Ctx, lots: readonly LotRow[]): Promise<Map<string, UseRow[]>> {
  const free = lots.filter((l) => l.state === 'available');
  const uses = new Map<string, UseRow[]>();
  if (free.length === 0) return uses;
  const rows = (await ctx.tx.execute(sql`
    with lots as materialized (
      select p.id, p.entity_id, p.warehouse_id, p.item_id, p.qty from surplus_pool p
       where p.id = any(${idArray(free.map((l) => l.id))})),
    drafts as materialized (
      select d.id, d.entity_id, d.from_warehouse_id, d.dispatch_no, d.created_at
        from dispatches d
       where d.state = 'draft' and d.kind in ('delivery', 'collect')
         and d.entity_id = any(${companyArray(free.map((l) => l.entityId))})
         and d.from_warehouse_id = any(${idArray(free.map((l) => l.hubId))})),
    wanted as materialized (
      select d.id, d.entity_id, d.from_warehouse_id, d.dispatch_no, d.created_at, l.item_id,
             least(l.qty - l.qty_picked, coalesce((
               select sum(r.qty) from reservations r
                where r.sales_order_line_id = l.sales_order_line_id and r.item_id = l.item_id
                  and r.warehouse_id = d.from_warehouse_id and r.state = 'active'), 0)) as open
        from drafts d join dispatch_lines l on l.dispatch_id = d.id
       where l.qty > l.qty_picked and l.item_id in (select item_id from lots))
    select x."lotId", x."dispatchId", x."dispatchNo", x.qty::numeric(12, 3)::text as qty, x.n
      from (select t.id as "lotId", w.id as "dispatchId", w.dispatch_no as "dispatchNo",
                   least(t.qty, max(w.open)) as qty,
                   (row_number() over (partition by t.id order by w.created_at, w.id))::int as n
              from lots t join wanted w on w.entity_id = t.entity_id and w.item_id = t.item_id
                                       and w.from_warehouse_id = t.warehouse_id
             where w.open > 0
             group by t.id, t.qty, w.id, w.dispatch_no, w.created_at) x
     where x.n <= ${LEFTOVER_USES_SHOWN + 1}
     order by x.n`)) as unknown as UseRow[];
  for (const row of rows) uses.set(row.lotId, [...(uses.get(row.lotId) ?? []), row]);
  return uses;
}

/**
 * The lots, over the alias `p`, a search finds: by the item, its serial, the customer it came back
 * from as the row names them, or the number of their return.
 */
const lotFound = (find: WorkSearch): SQL => sql`and (
           exists (select 1 from items i where i.id = p.item_id
                      and (${holds(sql`i.name`, find)} or ${holds(sql`i.sku`, find)}))
           or ${serialHolds(sql`p.serial_id`, find)}
           or (p.source_kind = 'dispatch' and ${fromCustomer('dispatch', sql`p.source_id`, find)})
           or (p.source_kind = 'return' and exists (
                 select 1 from stock_returns r where r.id = p.source_id
                    and (r.return_no = ${find.number ?? null}::integer
                         or ${fromCustomer('dispatch', sql`r.dispatch_id`, find)})))
           or (p.source_kind = 'order'
               and (${fromCustomer('order', sql`p.source_id`, find)}
                    or exists (select 1 from sales_orders so join accounts a on a.id = so.account_id
                                where so.id = p.source_id and ${holds(sql`a.name`, find)}))))`;

/**
 * One state's lots of leftover stock (those available by default), the oldest first, over a company
 * or every company of the request, of one hub or item or of all; with a text, those it finds.
 */
export async function listLeftovers(ctx: Ctx, rawInput: unknown): Promise<LeftoverPageDto> {
  const input = parseQueryInput(ListLeftoversInput, rawInput, 'inventory.leftover.list');
  const companies = companiesOf(ctx, input.entityId);
  assertStockReader(ctx, 'inventory.leftover.list');
  const after = input.cursor === undefined ? undefined : decodeCursor(TimeCursor, input.cursor);
  const find = workSearch(input.q, 'return');
  const rows = (await ctx.tx.execute(sql`
    with page as materialized (
      select p.* from surplus_pool p
       where p.entity_id = any(${companyArray(companies)}) and p.state = ${input.state}
         ${input.hubId === undefined ? sql`` : sql`and p.warehouse_id = ${input.hubId}`}
         ${input.itemId === undefined ? sql`` : sql`and p.item_id = ${input.itemId}`}
         ${find === undefined ? sql`` : lotFound(find)}
         ${after === undefined ? sql`` : sql`and (p.created_at, p.id) > (${cursorTime(after[0])}, ${after[1]}::uuid)`}
       order by p.created_at, p.id
       limit ${input.limit + 1})
    select p.id, p.entity_id as "entityId", p.item_id as "itemId", i.sku, i.name as "itemName",
           s.serial_no as "serialNo", p.warehouse_id as "hubId", w.name as "hubName",
           b.code as "binCode", p.qty::numeric(12, 3)::text as qty, p.state, p.note,
           p.created_at as "createdAt", p.source_kind as "sourceKind", p.source_id as "sourceId",
           case p.source_kind when 'dispatch' then d.dispatch_no::text
                              when 'return' then r.return_no::text
                              when 'order' then so.so_no end as "sourceNo",
           coalesce(d.id, r.dispatch_id) as "fromDispatchId", a.name as "orderCustomer",
           td.id as "takenById", td.dispatch_no as "takenByNo",
           ${microsecondText(sql`p.created_at`)} as "sortKey"
      from page p
      join items i on i.id = p.item_id
      join warehouses w on w.id = p.warehouse_id
      join bins b on b.id = p.bin_id
      left join serials s on s.id = p.serial_id
      left join dispatches d on p.source_kind = 'dispatch' and d.id = p.source_id
      left join stock_returns r on p.source_kind = 'return' and r.id = p.source_id
      left join sales_orders so on p.source_kind = 'order' and so.id = p.source_id
      left join accounts a on a.id = so.account_id
      left join dispatch_lines tl on tl.id = p.dispatch_line_id
      left join dispatches td on td.id = tl.dispatch_id
     order by p.created_at, p.id`)) as unknown as LotRow[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  const uses = await usesOf(ctx, page);
  const orders = await dispatchOrders(ctx, [
    ...page.flatMap((r) => (r.fromDispatchId === null ? [] : [r.fromDispatchId])),
    ...[...uses.values()].flat().map((u) => u.dispatchId),
  ]);
  const byOrder = await orderNamesForDispatcher(
    ctx,
    page.flatMap((r) => (r.sourceKind === 'order' && r.sourceId !== null ? [r.sourceId] : [])),
  );
  return LeftoverPageDto.parse({
    items: page.map((r): LeftoverRowDto => {
      const found = uses.get(r.id) ?? [];
      const order = r.sourceKind === 'order' ? byOrder.get(r.sourceId ?? '') : undefined;
      return {
        id: r.id,
        entityId: r.entityId,
        itemId: r.itemId,
        sku: r.sku,
        itemName: r.itemName,
        serialNo: r.serialNo,
        hubId: r.hubId,
        hubName: r.hubName,
        binCode: r.binCode,
        qty: r.qty,
        state: r.state,
        note: r.note,
        createdAt: new Date(r.createdAt).toISOString(),
        source: {
          kind: r.sourceKind,
          id: r.sourceId,
          no: order?.soNo ?? r.sourceNo,
          customerName:
            r.fromDispatchId === null
              ? (order?.customerName ?? r.orderCustomer)
              : (orders.get(r.fromDispatchId)?.customerName ?? null),
        },
        uses: found.slice(0, LEFTOVER_USES_SHOWN).map((u) => ({
          dispatchId: u.dispatchId,
          dispatchNo: u.dispatchNo,
          customerName: orders.get(u.dispatchId)?.customerName ?? null,
          qty: u.qty,
        })),
        moreUses: found.length > LEFTOVER_USES_SHOWN,
        takenBy:
          r.takenById === null || r.takenByNo === null
            ? null
            : { dispatchId: r.takenById, dispatchNo: r.takenByNo },
      };
    }),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor([last.sortKey, last.id])
        : null,
    hiddenHubs: await hiddenHubsOf(ctx, companies, input.hubId),
  });
}
