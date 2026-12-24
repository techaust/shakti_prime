import {
  DomainError,
  FindDispatchByNoInput,
  hasGrant,
  ListReturnsInput,
  ListSurplusInput,
  ListSurplusSuggestionsInput,
  ReadReturnInput,
  ReadReturnSourceInput,
  ReturnListDto,
  ReturnSheetDto,
  ReturnSourceDto,
  SurplusListDto,
  SurplusSuggestionsDto,
  type ReturnRowDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission, checkPerson, isPerson } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';
// G3: the lists' cursors keep the time to the microsecond (g3-phase3-exit point 7).
import { microsecondText } from '../cursor-time';

/**
 * The returns and leftover stock screens' reads (R2, docs/03-roadmap-appendix/phase3.md §9.1).
 * Row security decides the rows: a return with `inventory.stock.read` for the company (a supplier
 * return also with `procurement.grn.write`), leftover stock with `inventory.stock.read`. No read
 * carries a cost; a supplier return's value at the receipt's rate comes only to a holder of
 * `procurement.rate.read`, read under the viewer's own row security; a customer's name and site
 * only to a person, through D2's `app.dispatch_order_facts()`.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

function requireCompany(ctx: Ctx, entityId: number): void {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

const iso = (value: Date | string | null): string | null =>
  value === null ? null : new Date(value).toISOString();

const uuids = (ids: readonly string[]): string => `{${ids.join(',')}}`;

interface RowFacts {
  id: string;
  entityId: number;
  returnNo: number;
  kind: ReturnRowDto['kind'];
  state: ReturnRowDto['state'];
  sourceNo: string;
  sourceId: string;
  hubName: string;
  qty: string;
  lineCount: number;
  createdAt: Date | string;
}

/** The columns every return read selects, over `r` (stock_returns). */
const ROW_COLUMNS = sql`
  r.id, r.entity_id as "entityId", r.return_no as "returnNo", r.kind, r.state,
  coalesce(d.dispatch_no::text, g.grn_no) as "sourceNo",
  coalesce(r.dispatch_id, r.goods_receipt_id) as "sourceId",
  w.name as "hubName",
  (select coalesce(sum(l.qty), 0)::numeric(12, 3)::text from stock_return_lines l
    where l.return_id = r.id) as qty,
  (select count(*)::int from stock_return_lines l where l.return_id = r.id) as "lineCount",
  r.created_at as "createdAt"`;

const ROW_JOINS = sql`
  join warehouses w on w.id = r.warehouse_id
  left join dispatches d on d.id = r.dispatch_id
  left join goods_receipts g on g.id = r.goods_receipt_id`;

function rowOf(r: RowFacts): ReturnRowDto {
  return {
    id: r.id,
    entityId: r.entityId,
    returnNo: r.returnNo,
    kind: r.kind,
    state: r.state,
    sourceNo: r.sourceNo,
    sourceId: r.sourceId,
    hubName: r.hubName,
    qty: r.qty,
    lineCount: r.lineCount,
    createdAt: new Date(r.createdAt).toISOString(),
  };
}

/**
 * `inventory.return.list`: one company's returns in one section (open: being prepared or received;
 * done: closed or sent; cancelled), of one kind or both, a page at a time by `(created_at, id)`:
 * the open ones oldest first, since they are work to do, with how many are open; the others newest
 * first.
 */
export async function listReturns(ctx: Ctx, rawInput: unknown): Promise<ReturnListDto> {
  const input = parseQueryInput(ListReturnsInput, rawInput, 'inventory.return.list');
  requireCompany(ctx, input.entityId);
  const states =
    input.view === 'open'
      ? sql`r.state in ('draft', 'received')`
      : input.view === 'done'
        ? sql`r.state in ('closed', 'sent')`
        : sql`r.state = 'cancelled'`;
  const work = input.view === 'open';
  // Naming both kinds lets the open list read only the open returns of the (company, kind, state)
  // index, however long the history behind them.
  const bothKinds = work ? sql`r.kind in ('customer', 'supplier')` : sql`true`;
  const kind = input.kind === undefined ? bothKinds : sql`r.kind = ${input.kind}`;
  const after =
    input.after === undefined
      ? sql`true`
      : sql`(r.created_at, r.id) ${work ? sql`>` : sql`<`} (${input.after.createdAt}::timestamptz, ${input.after.id}::uuid)`;
  const rows = (await ctx.tx.execute(sql`
    select ${ROW_COLUMNS}, ${microsecondText(sql`r.created_at`)} as "createdKey"
      from stock_returns r ${ROW_JOINS}
     where r.entity_id = ${input.entityId} and ${states} and ${kind} and ${after}
     order by ${work ? sql`r.created_at, r.id` : sql`r.created_at desc, r.id desc`}
     limit ${input.limit + 1}`)) as unknown as (RowFacts & { createdKey: string })[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  // A first page that holds every open return is its own count.
  let waiting: number | null = null;
  if (work && input.after === undefined) {
    waiting = page.length;
    if (rows.length > input.limit) {
      const [all] = (await ctx.tx.execute(sql`
        select count(*)::int as n from stock_returns r
         where r.entity_id = ${input.entityId} and ${states} and ${kind}`)) as unknown as {
        n: number;
      }[];
      waiting = all?.n ?? page.length;
    }
  }
  return ReturnListDto.parse({
    items: page.map(rowOf),
    next:
      rows.length > input.limit && last !== undefined
        ? { createdAt: last.createdKey, id: last.id }
        : null,
    waiting,
  });
}

/** Refuses anyone who opens none of these screens: an agent, or who reads no company's stock. */
export function assertStockReader(ctx: Pick<Ctx, 'principal'>, query: string): void {
  checkPerson(ctx.principal, query);
  checkPermission(ctx.principal, 'inventory.stock.read', 'entity');
}

/** Whether the reader is a person who may read a dispatch's customer (D2's rule). */
function readsCustomers(ctx: Ctx): boolean {
  return (
    isPerson(ctx.principal) &&
    (hasGrant(ctx.principal.permissions, 'inventory.stock.read', 'entity') ||
      hasGrant(ctx.principal.permissions, 'inventory.dispatch.write', 'entity'))
  );
}

/** The order a dispatch serves, as a row names it. */
export interface DispatchOrder {
  soNo: string;
  customerName: string;
  /** The site's village and district. */
  place: string | null;
}

/** The orders these dispatches serve, for a person who may read a dispatch's customer. */
export async function dispatchOrders(
  ctx: Ctx,
  dispatchIds: readonly string[],
): Promise<Map<string, DispatchOrder>> {
  const ids = [...new Set(dispatchIds)];
  if (ids.length === 0 || !readsCustomers(ctx)) return new Map();
  const rows = (await ctx.tx.execute(sql`
    select dispatch_id as id, so_no as "soNo", customer_name as "customerName", village, district
      from app.dispatch_order_facts(${uuids(ids)}::uuid[])`)) as unknown as {
    id: string;
    soNo: string;
    customerName: string;
    village: string | null;
    district: string | null;
  }[];
  return new Map(
    rows.map((r) => [
      r.id,
      {
        soNo: r.soNo,
        customerName: r.customerName,
        place: [r.village, r.district].filter((p) => p !== null && p !== '').join(', ') || null,
      },
    ]),
  );
}

interface SheetFacts extends RowFacts {
  reason: string;
  cancelReason: string | null;
  dispatchId: string | null;
  salesOrderId: string | null;
  purchaseOrderId: string | null;
  poNo: string | null;
  vendorName: string | null;
  vehicleNo: string | null;
  ewbNo: string | null;
  ewbValidUntil: Date | string | null;
  receivedAt: Date | string | null;
  closedAt: Date | string | null;
  sentAt: Date | string | null;
  warehouseId: string;
}

/**
 * `inventory.return.read`: one return's sheet: its lines, serials and decisions, its order or
 * purchase order, its vehicle and e-way bill, and the hub's storage bins a received line may go to.
 */
export async function readReturnSheet(ctx: Ctx, rawInput: unknown): Promise<ReturnSheetDto> {
  const input = parseQueryInput(ReadReturnInput, rawInput, 'inventory.return.read');
  requireCompany(ctx, input.entityId);
  const [row] = (await ctx.tx.execute(sql`
    select ${ROW_COLUMNS}, r.reason, r.cancel_reason as "cancelReason",
           r.dispatch_id as "dispatchId", d.sales_order_id as "salesOrderId",
           g.po_id as "purchaseOrderId", po.po_no as "poNo", v.name as "vendorName",
           r.vehicle_no as "vehicleNo", r.ewb_no as "ewbNo", r.ewb_valid_until as "ewbValidUntil",
           r.received_at as "receivedAt", r.closed_at as "closedAt", r.sent_at as "sentAt",
           r.warehouse_id as "warehouseId"
      from stock_returns r ${ROW_JOINS}
      left join purchase_orders po on po.id = g.po_id
      left join vendors v on v.id = po.vendor_id
     where r.id = ${input.returnId} and r.entity_id = ${input.entityId}`)) as unknown as SheetFacts[];
  if (row === undefined) {
    throw new DomainError('not_found', `return ${input.returnId} is not visible`, {
      reason: 'return_missing',
    });
  }
  const lines = (await ctx.tx.execute(sql`
    select l.id, l.position, l.item_id as "itemId", i.sku, i.name as "itemName",
           i.is_serial_tracked as tracked, l.qty::text as qty, b.code as "binCode",
           l.qty_to_storage::text as "qtyToStorage", l.qty_to_surplus::text as "qtyToSurplus",
           l.qty_scrapped::text as "qtyScrapped",
           coalesce((select json_agg(json_build_object('serialNo', s.serial_no,
                                                       'decision', rs.decision)
                                     order by s.serial_no)
                       from stock_return_serials rs join serials s on s.id = rs.serial_id
                      where rs.return_line_id = l.id), '[]'::json) as serials
      from stock_return_lines l
      join items i on i.id = l.item_id
      left join bins b on b.id = l.bin_id
     where l.return_id = ${row.id}
     order by l.position`)) as unknown as ReturnSheetDto['lines'];
  const bins = (await ctx.tx.execute(sql`
    select b.id, b.code from bins b
     where b.warehouse_id = ${row.warehouseId} and b.kind = 'storage' and b.archived_at is null
     order by lower(b.code), b.id`)) as unknown as { id: string; code: string }[];
  let value: string | null = null;
  if (
    row.kind === 'supplier' &&
    hasGrant(ctx.principal.permissions, 'procurement.rate.read', 'entity')
  ) {
    const [v] = (await ctx.tx.execute(sql`
      select round(sum(l.qty / pl.unit_factor * rr.unit_rate), 2)::text as value
        from stock_return_lines l
        join goods_receipt_lines gl on gl.id = l.goods_receipt_line_id
        join po_lines pl on pl.id = gl.po_line_id
        join goods_receipt_line_rates rr on rr.receipt_line_id = gl.id
       where l.return_id = ${row.id}`)) as unknown as { value: string | null }[];
    value = v?.value ?? null;
  }
  const order =
    row.dispatchId === null
      ? undefined
      : (await dispatchOrders(ctx, [row.dispatchId])).get(row.dispatchId);
  return ReturnSheetDto.parse({
    ...rowOf(row),
    reason: row.reason,
    cancelReason: row.cancelReason,
    salesOrderId: row.salesOrderId,
    soNo: order?.soNo ?? null,
    customerName: order?.customerName ?? null,
    place: order?.place ?? null,
    purchaseOrderId: row.purchaseOrderId,
    poNo: row.poNo,
    vendorName: row.vendorName,
    vehicleNo: row.vehicleNo,
    ewbNo: row.ewbNo,
    ewbValidUntil: iso(row.ewbValidUntil),
    value,
    receivedAt: iso(row.receivedAt),
    closedAt: iso(row.closedAt),
    sentAt: iso(row.sentAt),
    lines,
    storageBins: bins,
  });
}

/** What may still come back on the dispatch line over the alias `l`; `readReturnSource()` says why. */
export const DISPATCH_LINE_LEFT = sql`greatest(0, least(
               l.qty_picked - coalesce((select sum(rl.qty) from stock_return_lines rl
                                          join stock_returns r on r.id = rl.return_id
                                         where rl.dispatch_line_id = l.id and r.state <> 'cancelled'), 0),
               app.customer_item_left(null, l.dispatch_id, l.item_id)))`;

/** What may still go back to the vendor on the receipt line over the alias `l`. */
export const RECEIPT_LINE_LEFT = sql`greatest(0, l.stock_qty - coalesce((
               select sum(rl.qty) from stock_return_lines rl
                 join stock_returns r on r.id = rl.return_id
                where rl.goods_receipt_line_id = l.id and r.state <> 'cancelled'), 0))`;

/**
 * `inventory.return.source`: what a new return may take back. A customer return: a delivered
 * delivery or collection's lines, each with what is still with the customer (its picked quantity
 * less other returns, never above what stays with the customer of the dispatch and its order,
 * returns and leftovers logged counted: `app.customer_item_left()`, the definers' one bound) and
 * its serials still with a customer, off any draft return (the definer checks the order's state
 * and customer, which a dispatcher who reads no order cannot read here). A supplier return: a
 * posted receipt's lines, each with its stock quantity less other returns, its serials still in
 * stock in a bin of the hub (a quarantine bin's too: Send takes them from where they are), and the
 * hub's bins an untracked line may leave from. The definers check all of it again.
 */
export async function readReturnSource(ctx: Ctx, rawInput: unknown): Promise<ReturnSourceDto> {
  const input = parseQueryInput(ReadReturnSourceInput, rawInput, 'inventory.return.source');
  requireCompany(ctx, input.entityId);
  if (input.kind === 'customer') {
    const [d] = (await ctx.tx.execute(sql`
      select d.id, d.dispatch_no::text as no, w.name as "hubName",
             (d.state = 'delivered' and d.kind in ('delivery', 'collect')) as open
        from dispatches d
        join warehouses w on w.id = d.from_warehouse_id
       where d.id = ${input.dispatchId} and d.entity_id = ${input.entityId}`)) as unknown as {
      id: string;
      no: string;
      hubName: string;
      open: boolean;
    }[];
    if (d === undefined) {
      throw new DomainError('not_found', `dispatch ${input.dispatchId} is not visible`, {
        reason: 'dispatch_missing',
      });
    }
    const lines = (await ctx.tx.execute(sql`
      select l.id as "sourceLineId", l.item_id as "itemId", i.sku, i.name as "itemName",
             i.is_serial_tracked as tracked,
             ${DISPATCH_LINE_LEFT}::numeric(12, 3)::text as available,
             coalesce((select array_agg(s.serial_no order by s.serial_no)
                         from dispatch_serials ds join serials s on s.id = ds.serial_id
                        where ds.dispatch_line_id = l.id and s.state = 'with_customer'
                          and not exists (select 1 from stock_return_serials rs
                                            join stock_returns r on r.id = rs.return_id
                                           where rs.serial_id = s.id and r.state = 'draft')),
                      '{}') as serials,
             null::uuid as "binId"
        from dispatch_lines l join items i on i.id = l.item_id
       where l.dispatch_id = ${d.id}
       order by l.position`)) as unknown as ReturnSourceDto['lines'];
    return ReturnSourceDto.parse({
      entityId: input.entityId,
      kind: 'customer',
      sourceId: d.id,
      sourceNo: d.no,
      party: (await dispatchOrders(ctx, [d.id])).get(d.id)?.customerName ?? null,
      hubName: d.hubName,
      open: d.open,
      lines,
      bins: [],
    });
  }
  const [g] = (await ctx.tx.execute(sql`
    select g.id, g.grn_no as no, v.name as party, w.name as "hubName", g.warehouse_id as "hubId",
           (g.state = 'posted' and po.state in ('partially_received', 'received')) as open
      from goods_receipts g
      join warehouses w on w.id = g.warehouse_id
      join purchase_orders po on po.id = g.po_id
      join vendors v on v.id = po.vendor_id
     where g.id = ${input.goodsReceiptId} and g.entity_id = ${input.entityId}`)) as unknown as {
    id: string;
    no: string;
    party: string;
    hubName: string;
    hubId: string;
    open: boolean;
  }[];
  if (g === undefined) {
    throw new DomainError('not_found', `receipt ${input.goodsReceiptId} is not visible`, {
      reason: 'return_receipt_invalid',
    });
  }
  const lines = (await ctx.tx.execute(sql`
    select l.id as "sourceLineId", l.item_id as "itemId", i.sku, i.name as "itemName",
           i.is_serial_tracked as tracked,
           ${RECEIPT_LINE_LEFT}::numeric(12, 3)::text as available,
           coalesce((select array_agg(s.serial_no order by s.serial_no)
                       from serials s join bins b on b.id = s.bin_id
                      where s.receipt_line_id = l.id and s.state = 'in_stock'
                        and b.warehouse_id = ${g.hubId} and b.kind <> 'surplus'
                        and not exists (select 1 from stock_return_serials rs
                                          join stock_returns r on r.id = rs.return_id
                                         where rs.serial_id = s.id and r.state = 'draft')),
                    '{}') as serials,
           l.bin_id as "binId"
      from goods_receipt_lines l join items i on i.id = l.item_id
     where l.receipt_id = ${g.id}
     order by i.sku`)) as unknown as ReturnSourceDto['lines'];
  const bins = (await ctx.tx.execute(sql`
    select b.id, b.code from bins b
     where b.warehouse_id = ${g.hubId} and b.kind in ('storage', 'receiving', 'quarantine')
       and b.archived_at is null
     order by lower(b.code), b.id`)) as unknown as { id: string; code: string }[];
  return ReturnSourceDto.parse({
    entityId: input.entityId,
    kind: 'supplier',
    sourceId: g.id,
    sourceNo: g.no,
    party: g.party,
    hubName: g.hubName,
    open: g.open,
    lines,
    bins,
  });
}

interface LotFacts {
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
  state: SurplusListDto['items'][number]['state'];
  sourceKind: SurplusListDto['items'][number]['sourceKind'];
  createdAt: Date | string;
}

/**
 * `inventory.surplus.list`: one company's leftover stock in one state (available by default), of
 * one hub or item or every one, oldest first, a page at a time by `(created_at, id)`. No value: the
 * pool is at zero.
 */
export async function listSurplus(ctx: Ctx, rawInput: unknown): Promise<SurplusListDto> {
  const input = parseQueryInput(ListSurplusInput, rawInput, 'inventory.surplus.list');
  requireCompany(ctx, input.entityId);
  const filters: SQL[] = [sql`p.entity_id = ${input.entityId}`, sql`p.state = ${input.state}`];
  if (input.hubId !== undefined) filters.push(sql`p.warehouse_id = ${input.hubId}`);
  if (input.itemId !== undefined) filters.push(sql`p.item_id = ${input.itemId}`);
  if (input.after !== undefined) {
    filters.push(
      sql`(p.created_at, p.id) > (${input.after.createdAt}::timestamptz, ${input.after.id}::uuid)`,
    );
  }
  const rows = (await ctx.tx.execute(sql`
    select p.id, p.entity_id as "entityId", p.item_id as "itemId", i.sku, i.name as "itemName",
           s.serial_no as "serialNo", p.warehouse_id as "hubId", w.name as "hubName",
           b.code as "binCode", p.qty::text as qty, p.state, p.source_kind as "sourceKind",
           p.created_at as "createdAt", ${microsecondText(sql`p.created_at`)} as "createdKey"
      from surplus_pool p
      join items i on i.id = p.item_id
      join warehouses w on w.id = p.warehouse_id
      join bins b on b.id = p.bin_id
      left join serials s on s.id = p.serial_id
     where ${sql.join(filters, sql` and `)}
     order by p.created_at, p.id
     limit ${input.limit + 1}`)) as unknown as (LotFacts & { createdKey: string })[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return SurplusListDto.parse({
    items: page.map((r) => {
      // The cursor's key stays out of the lot.
      const lot: Partial<typeof r> = { ...r, createdAt: new Date(r.createdAt).toISOString() };
      delete lot.createdKey;
      return lot;
    }),
    next:
      rows.length > input.limit && last !== undefined
        ? { createdAt: last.createdKey, id: last.id }
        : null,
  });
}

/**
 * `inventory.surplus.suggest`: the available leftover stock of these items in the company, by hub
 * (the oldest 20 lots each), where they are reserved or picked; with a dispatch, how much each of
 * its lines holds already.
 */
export async function listSurplusSuggestions(
  ctx: Ctx,
  rawInput: unknown,
): Promise<SurplusSuggestionsDto> {
  const input = parseQueryInput(ListSurplusSuggestionsInput, rawInput, 'inventory.surplus.suggest');
  requireCompany(ctx, input.entityId);
  const items = (await ctx.tx.execute(sql`
    select x.item_id as "itemId", x.warehouse_id as "hubId", w.name as "hubName",
           x.qty::numeric(12, 3)::text as qty,
           (select json_agg(json_build_object('lotId', l.id, 'qty', l.qty::numeric(12, 3)::text,
                                              'serialNo', s.serial_no) order by l.created_at, l.id)
              from (select p.id, p.qty, p.serial_id, p.created_at from surplus_pool p
                     where p.entity_id = ${input.entityId} and p.item_id = x.item_id
                       and p.warehouse_id = x.warehouse_id and p.state = 'available'
                     order by p.created_at, p.id limit 20) l
              left join serials s on s.id = l.serial_id) as lots
      from (select p.item_id, p.warehouse_id, sum(p.qty) as qty from surplus_pool p
             where p.entity_id = ${input.entityId} and p.state = 'available'
               and p.item_id = any (${uuids(input.itemIds)}::uuid[])
             group by p.item_id, p.warehouse_id) x
      join warehouses w on w.id = x.warehouse_id
     order by w.name, x.item_id`)) as unknown as SurplusSuggestionsDto['items'];
  const held =
    input.dispatchId === undefined
      ? []
      : ((await ctx.tx.execute(sql`
          select p.dispatch_line_id as "lineId", sum(p.qty)::numeric(12, 3)::text as qty
            from surplus_pool p
            join dispatch_lines dl on dl.id = p.dispatch_line_id
           where dl.dispatch_id = ${input.dispatchId} and p.entity_id = ${input.entityId}
             and p.state in ('held', 'reused')
           group by p.dispatch_line_id`)) as unknown as SurplusSuggestionsDto['held']);
  let dispatchHubId: string | null = null;
  if (input.dispatchId !== undefined) {
    const [d] = (await ctx.tx.execute(sql`
      select from_warehouse_id as "hubId" from dispatches
       where id = ${input.dispatchId} and entity_id = ${input.entityId}`)) as unknown as {
      hubId: string;
    }[];
    dispatchHubId = d?.hubId ?? null;
  }
  return SurplusSuggestionsDto.parse({ items, held, dispatchHubId });
}

/** `inventory.surplus.dispatch`: a delivered dispatch of the company by its number, or none. */
export async function findDeliveredDispatch(
  ctx: Ctx,
  rawInput: unknown,
): Promise<{ dispatchId: string | null }> {
  const input = parseQueryInput(FindDispatchByNoInput, rawInput, 'inventory.surplus.dispatch');
  requireCompany(ctx, input.entityId);
  const [row] = (await ctx.tx.execute(sql`
    select d.id from dispatches d
     where d.entity_id = ${input.entityId} and d.dispatch_no = ${input.dispatchNo}
       and d.state = 'delivered' and d.kind in ('delivery', 'collect')`)) as unknown as {
    id: string;
  }[];
  return { dispatchId: row?.id ?? null };
}
