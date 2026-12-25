import {
  DispatchListDto,
  DispatchSheetDto,
  DomainError,
  hasGrant,
  ListDispatchesInput,
  ListLapsingDispatchesInput,
  ListOrderDispatchesInput,
  OrderDispatchesDto,
  ReadDispatchInput,
  ResolveDispatchScanInput,
  type DispatchRowDto,
  type DispatchScanDto,
} from '@shakti/contracts';
import { isPerson } from '../../command/run-command';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { parseLabelPayload } from '../../labels/payload';
import { readsNoOrderAmounts } from '../../privacy/order-amounts';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { parseQueryInput } from '../parse-input';
// G3: the list's cursor keeps the time to the microsecond (g3-phase3-exit point 7).
import { microsecondText } from '../cursor-time';

/**
 * The dispatch screens' reads (D2, docs/03-roadmap-appendix/phase3.md §8.1): a company's dispatches
 * by section, those whose e-way bill lapses soon, one dispatch's sheet, and an order's Dispatch tab.
 * Row security decides the dispatches (`inventory.stock.read` or `inventory.dispatch.write` for the
 * company, or the order's own readers); the order's number, customer and site come through
 * `app.dispatch_order_facts()` for a dispatcher who reads no order. No read carries a cost: a
 * transfer's consignment value is shown only to a holder of `finance.cost.read`.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const HOUR_MS = 3_600_000;

function requireCompany(ctx: Ctx, entityId: number): void {
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

const iso = (value: Date | string | null): string | null =>
  value === null ? null : new Date(value).toISOString();

/** What every dispatch read selects of a dispatch (`ROW_COLUMNS`). */
export interface RowFacts {
  id: string;
  entityId: number;
  dispatchNo: number;
  kind: string;
  state: string;
  salesOrderId: string | null;
  fromHubName: string;
  toHubName: string | null;
  challanNo: string | null;
  ewayValidUntil: Date | string | null;
  createdAt: Date | string;
  departedAt: Date | string | null;
  deliveredAt: Date | string | null;
}

/** Where an order goes, as `app.dispatch_order_facts()` and `app.orders_without_prices()` name it. */
export interface SiteFacts {
  address: string | null;
  village: string | null;
  tehsil: string | null;
  district: string | null;
  pin: string | null;
}

interface OrderFacts extends SiteFacts {
  dispatch_id: string;
  so_no: string;
  customer_name: string;
}

/** The columns every dispatch read selects, over `d` (dispatches). */
export const ROW_COLUMNS = sql`
  d.id, d.entity_id as "entityId", d.dispatch_no as "dispatchNo", d.kind, d.state,
  d.sales_order_id as "salesOrderId", fw.name as "fromHubName", tw.name as "toHubName",
  c.challan_no as "challanNo",
  (select e.valid_until from eway_bills e where e.dispatch_id = d.id
    order by e.recorded_at desc, e.id desc limit 1) as "ewayValidUntil",
  d.created_at as "createdAt", d.departed_at as "departedAt", d.delivered_at as "deliveredAt"`;

export const ROW_JOINS = sql`
  join warehouses fw on fw.id = d.from_warehouse_id
  left join warehouses tw on tw.id = d.to_warehouse_id
  left join delivery_challans c on c.dispatch_id = d.id`;

/** The order facts of these dispatches, for a reader with the stock or dispatch grants. */
async function orderFacts(ctx: Ctx, ids: readonly string[]): Promise<Map<string, OrderFacts>> {
  if (ids.length === 0) return new Map();
  const rows = (await ctx.tx.execute(
    sql`select * from app.dispatch_order_facts(${`{${ids.join(',')}}`}::uuid[])`,
  )) as unknown as OrderFacts[];
  return new Map(rows.map((r) => [r.dispatch_id, r]));
}

/**
 * Whether the reader is a person holding the stock or dispatch grants that
 * app.dispatch_order_facts() asks: an agent reads no customer's name or address through a dispatch.
 */
export function readsDispatches(ctx: Pick<Ctx, 'principal'>): boolean {
  return (
    isPerson(ctx.principal) &&
    (hasGrant(ctx.principal.permissions, 'inventory.stock.read', 'entity') ||
      hasGrant(ctx.principal.permissions, 'inventory.dispatch.write', 'entity'))
  );
}

/** The site's village and district, for a row. */
function place(f: SiteFacts | undefined): string | null {
  if (f === undefined) return null;
  const parts = [f.village, f.district].filter((p): p is string => p !== null && p !== '');
  return parts.length === 0 ? null : parts.join(', ');
}

/** The site's address, a line each, for a sheet. */
export function addressLinesOf(f: SiteFacts | undefined): string[] {
  if (f === undefined) return [];
  return [
    f.address,
    [f.village, f.tehsil].filter(Boolean).join(', '),
    [f.district, f.pin].filter(Boolean).join(' '),
  ].filter((line): line is string => line !== null && line !== '');
}

function rowOf(r: RowFacts, f: OrderFacts | undefined): DispatchRowDto {
  return {
    id: r.id,
    entityId: r.entityId,
    dispatchNo: r.dispatchNo,
    kind: r.kind as DispatchRowDto['kind'],
    state: r.state as DispatchRowDto['state'],
    salesOrderId: r.salesOrderId,
    soNo: f?.so_no ?? null,
    customerName: f?.customer_name ?? null,
    place: place(f),
    fromHubName: r.fromHubName,
    toHubName: r.toHubName,
    challanNo: r.challanNo,
    ewayValidUntil: iso(r.ewayValidUntil),
    createdAt: new Date(r.createdAt).toISOString(),
    departedAt: iso(r.departedAt),
    deliveredAt: iso(r.deliveredAt),
  };
}

export async function rowsOf(ctx: Ctx, rows: readonly RowFacts[]): Promise<DispatchRowDto[]> {
  const facts = readsDispatches(ctx)
    ? await orderFacts(
        ctx,
        rows.filter((r) => r.salesOrderId !== null).map((r) => r.id),
      )
    : new Map<string, OrderFacts>();
  return rows.map((r) => rowOf(r, facts.get(r.id)));
}

/** The start of today in India, for the delivered-today section. */
function istDayStart(now: Date): Date {
  const ist = new Date(now.getTime() + 5.5 * HOUR_MS);
  const midnight = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
  return new Date(midnight - 5.5 * HOUR_MS);
}

// H4: the list's predicates, shared with the Inventory home's figures (to pick, ready; e-way bills
// lapsing read `lapsingDispatchWhere` below), so each figure counts exactly the rows its list
// shows. Each reads the alias `d`.

/** The rows of one section of the dispatch list. */
export function dispatchSection(view: ListDispatchesInput['view'], now: Date): SQL {
  return view === 'to_pick'
    ? sql`d.state = 'draft'`
    : view === 'ready'
      ? sql`d.state = 'ready'`
      : view === 'in_transit'
        ? sql`d.state = 'in_transit'`
        : sql`d.state = 'delivered' and d.delivered_at >= ${istDayStart(now).toISOString()}::timestamptz`;
}

/**
 * `inventory.dispatch.list`: one company's dispatches in one section, a page at a time by
 * `(created_at, id)`: to pick (draft), ready and in transit, the oldest first, so the customer who
 * has waited longest leads the list, each with how many the section holds; or delivered since the
 * start of today in India, newest first.
 */
export async function listDispatches(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<DispatchListDto> {
  const input = parseQueryInput(ListDispatchesInput, rawInput, 'inventory.dispatch.list');
  requireCompany(ctx, input.entityId);
  const section = dispatchSection(input.view, now);
  const work = input.view !== 'delivered_today';
  const after =
    input.after === undefined
      ? sql`true`
      : sql`(d.created_at, d.id) ${work ? sql`>` : sql`<`} (${input.after.createdAt}::timestamptz, ${input.after.id}::uuid)`;
  const rows = (await ctx.tx.execute(sql`
    select ${ROW_COLUMNS}, ${microsecondText(sql`d.created_at`)} as "createdKey"
      from dispatches d ${ROW_JOINS}
     where d.entity_id = ${input.entityId} and ${section} and ${after}
     order by ${work ? sql`d.created_at, d.id` : sql`d.created_at desc, d.id desc`}
     limit ${input.limit + 1}`)) as unknown as (RowFacts & { createdKey: string })[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  // A first page that holds the whole section is its own count.
  let waiting: number | null = null;
  if (work && input.after === undefined) {
    waiting = page.length;
    if (rows.length > input.limit) {
      const [all] = (await ctx.tx.execute(sql`
        select count(*)::int as n from dispatches d
         where d.entity_id = ${input.entityId} and ${section}`)) as unknown as { n: number }[];
      waiting = all?.n ?? page.length;
    }
  }
  return DispatchListDto.parse({
    items: await rowsOf(ctx, page),
    next:
      rows.length > input.limit && last !== undefined
        ? { createdAt: last.createdKey, id: last.id }
        : null,
    waiting,
  });
}

/**
 * `inventory.dispatch.lapsing`: the company's dispatches in transit whose latest e-way bill lapses
 * within `WORKSHOP_DEFAULTS.dispatch.ewayWarningHours`, or has lapsed, soonest first (at most 50):
 * the top of the dispatch list.
 */
export async function listLapsingDispatches(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<DispatchRowDto[]> {
  const input = parseQueryInput(ListLapsingDispatchesInput, rawInput, 'inventory.dispatch.lapsing');
  requireCompany(ctx, input.entityId);
  const rows = (await ctx.tx.execute(sql`
    select ${ROW_COLUMNS}
      from dispatches d ${ROW_JOINS}
     where d.entity_id = ${input.entityId} and ${lapsingDispatchWhere(now)}
     order by "ewayValidUntil", d.id
     limit 50`)) as unknown as RowFacts[];
  return rowsOf(ctx, rows);
}

/** When the latest e-way bill of the dispatch over the alias `d` lapses. */
export const LATEST_EWAY_VALID_UNTIL = sql`(select e.valid_until from eway_bills e where e.dispatch_id = d.id
             order by e.recorded_at desc, e.id desc limit 1)`;

/**
 * A dispatch on the road whose latest e-way bill lapses within
 * `WORKSHOP_DEFAULTS.dispatch.ewayWarningHours` of `now`, or has lapsed, over the alias `d`: the
 * lapsing list above and the Chief of Staff's check (AG3) count the same dispatches.
 */
export function lapsingDispatchWhere(now: Date) {
  return sql`d.state = 'in_transit'
       and ${LATEST_EWAY_VALID_UNTIL} <= ${ewayWarnBefore(now).toISOString()}::timestamptz`;
}

/** An e-way bill that ends at or before this instant has lapsed on `now`, or is about to. */
export function ewayWarnBefore(now: Date): Date {
  return new Date(now.getTime() + WORKSHOP_DEFAULTS.dispatch.ewayWarningHours * HOUR_MS);
}

interface SheetExtra {
  vehicleNo: string | null;
  driverName: string | null;
  driverPhone: string | null;
  consignmentValue: string | null;
  needsEwayBill: boolean | null;
  cancelReason: string | null;
  arrivalPhotoFileId: string | null;
  challanId: string | null;
  challanPdfFileId: string | null;
  challanCancelledPdfFileId: string | null;
}

/**
 * `inventory.dispatch.read`: one dispatch's sheet: its lines with what was picked and their serials,
 * its packages, challan and e-way bills, the vehicle and the arrival. A delivery's line values and
 * consignment value are the order's prices with GST, the line values only for whoever reads an
 * order's amounts, while whether a whole kit was counted is told to everyone; a transfer's consignment value is a cost and comes only to a holder of
 * `finance.cost.read`, its lines never with a value.
 */
export async function readDispatchSheet(ctx: Ctx, rawInput: unknown): Promise<DispatchSheetDto> {
  const input = parseQueryInput(ReadDispatchInput, rawInput, 'inventory.dispatch.read');
  requireCompany(ctx, input.entityId);
  const [row] = (await ctx.tx.execute(sql`
    select ${ROW_COLUMNS}, d.vehicle_no as "vehicleNo", d.driver_name as "driverName",
           d.driver_phone as "driverPhone",
           -- A transfer's value is a cost in dispatch_costs: row security shows it only to a
           -- holder of finance.cost.read; the e-way bill answer comes without it.
           coalesce(d.consignment_value, dc.consignment_value)::text as "consignmentValue",
           app.dispatch_needs_eway(d.id) as "needsEwayBill",
           d.cancel_reason as "cancelReason", d.arrival_photo_file_id as "arrivalPhotoFileId",
           c.id as "challanId", c.pdf_file_id as "challanPdfFileId",
           c.cancelled_pdf_file_id as "challanCancelledPdfFileId"
      from dispatches d ${ROW_JOINS}
      left join dispatch_costs dc on dc.dispatch_id = d.id
     where d.id = ${input.dispatchId} and d.entity_id = ${input.entityId}`)) as unknown as (RowFacts &
    SheetExtra)[];
  if (row === undefined) {
    throw new DomainError('not_found', `dispatch ${input.dispatchId} is not visible`, {
      reason: 'dispatch_missing',
    });
  }
  const transfer = row.kind === 'transfer';
  const lines = (await ctx.tx.execute(sql`
    select l.id, l.position, l.item_id as "itemId", i.sku, i.name as "itemName", i.hsn, i.unit,
           i.is_serial_tracked as tracked,
           (select sol.description from sales_order_lines sol
             where sol.id = l.sales_order_line_id and sol.kit_id is not null) as "kitName",
           l.qty::text as qty, l.qty_picked::text as "qtyPicked", l.value::text as value,
           l.kit_value::text as "kitValue",
           coalesce((select array_agg(s.serial_no order by s.serial_no)
                       from dispatch_serials ds join serials s on s.id = ds.serial_id
                      where ds.dispatch_line_id = l.id), '{}') as serials
      from dispatch_lines l join items i on i.id = l.item_id
     where l.dispatch_id = ${row.id}
     order by l.position`)) as unknown as DispatchSheetDto['lines'];
  const packages = (await ctx.tx.execute(sql`
    select p.id, p.package_no as "packageNo", p.weight_kg::text as "weightKg", p.lines
      from dispatch_packages p where p.dispatch_id = ${row.id}
     order by p.package_no`)) as unknown as DispatchSheetDto['packages'];
  const bills = (await ctx.tx.execute(sql`
    select e.id, e.ewb_no as "ewbNo", e.valid_from as "validFrom", e.valid_until as "validUntil",
           e.vehicle_no as "vehicleNo", e.linked_ref_type as "linkedRefType",
           e.linked_ref as "linkedRef", e.recorded_at as "recordedAt"
      from eway_bills e where e.dispatch_id = ${row.id}
     order by e.recorded_at desc, e.id desc`)) as unknown as {
    id: string;
    ewbNo: string;
    validFrom: Date | string;
    validUntil: Date | string;
    vehicleNo: string | null;
    linkedRefType: 'invoice' | 'challan';
    linkedRef: string;
    recordedAt: Date | string;
  }[];
  const [base] = await rowsOf(ctx, [row]);
  if (base === undefined) throw new DomainError('internal', 'the dispatch row was lost');
  const facts = readsDispatches(ctx) ? (await orderFacts(ctx, [row.id])).get(row.id) : undefined;
  const showsValue =
    !transfer || hasGrant(ctx.principal.permissions, 'finance.cost.read', 'entity');
  const value = showsValue ? row.consignmentValue : null;
  const noAmounts = readsNoOrderAmounts(ctx.principal);
  return DispatchSheetDto.parse({
    ...base,
    vehicleNo: row.vehicleNo,
    driverName: row.driverName,
    driverPhone: row.driverPhone,
    addressLines: addressLinesOf(facts),
    consignmentValue: value,
    valuedByKit: lines.some((l) => l.kitValue !== null),
    needsEwayBill: row.needsEwayBill,
    cancelReason: row.cancelReason,
    arrivalPhotoFileId: row.arrivalPhotoFileId,
    challan:
      row.challanId === null || row.challanNo === null
        ? null
        : {
            id: row.challanId,
            challanNo: row.challanNo,
            pdfFileId: row.challanPdfFileId,
            cancelledPdfFileId: row.challanCancelledPdfFileId,
          },
    lines: lines.map((l) => ({
      ...l,
      value: transfer || noAmounts ? null : l.value,
      kitValue: noAmounts ? null : l.kitValue,
    })),
    packages,
    ewayBills: bills.map((b) => ({
      ...b,
      validFrom: new Date(b.validFrom).toISOString(),
      validUntil: new Date(b.validUntil).toISOString(),
      recordedAt: new Date(b.recordedAt).toISOString(),
    })),
  });
}

/**
 * `inventory.dispatch.order`: an order's Dispatch tab: its dispatches, newest first, and the hubs
 * that hold its stock (active reservations, which `inventory.stock.read` reads) with no dispatch of
 * the order still to leave from them, each with how many lines a dispatch from it would carry.
 */
export async function listOrderDispatches(
  ctx: Ctx,
  rawInput: unknown,
): Promise<OrderDispatchesDto> {
  const input = parseQueryInput(ListOrderDispatchesInput, rawInput, 'inventory.dispatch.order');
  requireCompany(ctx, input.entityId);
  const rows = (await ctx.tx.execute(sql`
    select ${ROW_COLUMNS}
      from dispatches d ${ROW_JOINS}
     where d.entity_id = ${input.entityId} and d.sales_order_id = ${input.salesOrderId}
     order by d.created_at desc, d.id desc
     limit 100`)) as unknown as RowFacts[];
  const hubs = (await ctx.tx.execute(sql`
    select r.warehouse_id as "hubId", w.name as "hubName",
           count(distinct (r.sales_order_line_id, r.item_id))::int as lines
      from reservations r join warehouses w on w.id = r.warehouse_id
     where r.entity_id = ${input.entityId} and r.sales_order_id = ${input.salesOrderId}
       and r.state = 'active'
       and not exists (select 1 from dispatches d
                        where d.sales_order_id = r.sales_order_id and d.from_warehouse_id = r.warehouse_id
                          and d.state in ('draft', 'ready'))
     group by r.warehouse_id, w.name
     order by w.name`)) as unknown as OrderDispatchesDto['hubs'];
  return OrderDispatchesDto.parse({ dispatches: await rowsOf(ctx, rows), hubs });
}

/**
 * `inventory.dispatch.scan`: what a code scanned on the picking screen is for a dispatch: Q1's
 * serial label (`parseLabelPayload()`), or a serial number as the maker printed it. A serial the
 * company holds in stock, of an item the dispatch carries, answers `known` with its number and its
 * line: the one in hand where the item is on several, else one with some left to pick, the first of
 * them. One of an item that is not on the dispatch, or another kind of label (a bin, a package),
 * answers `wrong_pattern`; anything else `unknown`. Whether it is held for the order line is the
 * pick's own check.
 */
export async function resolveDispatchScan(ctx: Ctx, rawInput: unknown): Promise<DispatchScanDto> {
  const input = parseQueryInput(ResolveDispatchScanInput, rawInput, 'inventory.dispatch.scan');
  requireCompany(ctx, input.entityId);
  const parsed = parseLabelPayload(input.code);
  if (parsed.kind === 'unknown') return { verdict: 'wrong_pattern' };
  if (parsed.kind === 'label' && parsed.labelKind !== 'serial') return { verdict: 'wrong_pattern' };
  const match =
    parsed.kind === 'label'
      ? sql`s.id = ${parsed.id}`
      : sql`lower(s.serial_no) = lower(${input.code})`;
  const [found] = (await ctx.tx.execute(sql`
    select s.serial_no as "serialNo", s.state, l.id as "lineId"
      from dispatch_lines l
      join serials s on s.item_id = l.item_id and s.entity_id = l.entity_id
     where l.dispatch_id = ${input.dispatchId} and l.entity_id = ${input.entityId} and ${match}
     order by s.state in ('in_stock', 'reserved') desc, l.id = ${input.lineId} desc,
              l.qty_picked < l.qty desc, l.position
     limit 1`)) as unknown as { serialNo: string; state: string; lineId: string }[];
  if (found === undefined) {
    // A label of ours says what it is of: a serial of something that is not on this dispatch.
    const [other] =
      parsed.kind === 'label'
        ? ((await ctx.tx.execute(sql`
            select 1 as found from serials s
             where s.entity_id = ${input.entityId} and ${match}`)) as unknown as {
            found: number;
          }[])
        : [];
    return { verdict: other === undefined ? 'unknown' : 'wrong_pattern' };
  }
  if (found.state !== 'in_stock' && found.state !== 'reserved') return { verdict: 'unknown' };
  return { verdict: 'known', value: found.serialNo, lineId: found.lineId };
}
