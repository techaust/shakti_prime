import {
  type StockAgeingFilters,
  BackordersDto,
  BackordersInput,
  DomainError,
  hasGrant,
  INVENTORY_EXPORT_ROWS_MAX,
  MovementsDto,
  type MovementsFilters,
  MovementsInput,
  PurchaseOrderReportDto,
  type PurchaseOrderReportFilters,
  PurchaseOrderReportInput,
  StockAgeingDto,
  StockAgeingInput,
  StockOnHandDto,
  type StockOnHandFilters,
  StockOnHandInput,
  type ExportInventoryReportInput,
  type InventoryReportExportDto,
  type Principal,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { assertEntityInScope } from '../../commands/imports/shared';
import { checkPermission } from '../../command/run-command';
import { istCalendarDate } from '../../numbering/financial-year';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { cursorTime, CursorTimeSchema, microsecondText } from '../cursor-time';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import {
  awaitingApproval,
  purchaseOrderOverdueSql,
  reorderAlert,
} from '../procurement/order-queries';
import { readsRates } from '../procurement/vendor-read';
import { reportPeriod } from '../reports/shared';
import { orderNamesForDispatcher } from '../sales/orders-without-prices';
import { blindCompanies, companyArray, liveCount } from './work-scope';

/**
 * The stock reports (H4, docs/03-roadmap-appendix/phase3.md §8.2, brief point 4): stock on hand,
 * movements by reason and period, ageing, backorders, and purchase orders against receipts, each
 * for one company, a page at a time, with `inventory.stock.read` for the company; row security
 * decides the rows (H3's blind count included). A report with values has two shapes: the one
 * without is built from selects that never name `stock_movement_costs`, `item_costs`,
 * `po_line_rates` or `goods_receipt_line_rates`; the one with values is read only after the
 * caller's `finance.cost.read` (costs) or `procurement.rate.read` (supplier rates) is checked, and
 * the cost and rate tables' own policies narrow it again. The predicates of the home's stock
 * health figures are exported from here, so each figure counts the rows of its report.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const DAY_MS = 86_400_000;

/** A page of a report, or a whole report for its download (`INVENTORY_EXPORT_ROWS_MAX` + 1). */
interface Page {
  cursor: string | undefined;
  limit: number;
}

function readGuard(ctx: Ctx, entityId: number): void {
  assertEntityInScope(ctx.entityIds, entityId);
  checkPermission(ctx.principal, 'inventory.stock.read', 'entity');
}

/** Whether the caller reads costs (`finance.cost.read`), so a report answers its value shape. */
export function readsCosts(principal: Principal): boolean {
  return hasGrant(principal.permissions, 'finance.cost.read', 'entity');
}

async function hiddenByCount(ctx: Ctx, entityId: number): Promise<boolean> {
  const [row] = (await ctx.tx.execute(sql`
    select app.stock_count_hides(${entityId}::smallint, null::uuid) as hidden`)) as unknown as {
    hidden: boolean;
  }[];
  return row?.hidden === true;
}

const inList = (values: readonly string[]): SQL =>
  sql.join(
    values.map((v) => sql`${v}`),
    sql`, `,
  );

/** The states of a purchase order still bringing goods, as U2's reorder job counts them. */
const ORDER_OPEN_STATES = ['draft', 'approved', 'sent', 'partially_received'] as const;

// ---------------------------------------------------------------------------------------------
// The predicates the home's stock health figures share (over the aliases named)
// ---------------------------------------------------------------------------------------------

/**
 * A balance report 1 shows, over `b` (stock_balances) and `bn` (its bin): above zero, in the hub
 * and the bin kind asked for.
 */
function balanceShown(filters: { hubId?: string | undefined; binKind?: string | undefined }): SQL {
  return sql`(b.qty_on_hand > 0 or b.qty_reserved > 0)
    ${filters.hubId === undefined ? sql`` : sql`and b.warehouse_id = ${filters.hubId}`}
    ${filters.binKind === undefined ? sql`` : sql`and bn.kind = ${filters.binKind}`}`;
}

/**
 * The free quantity of balances `b` (on hand less reserved, in storage bins alone), summed. The
 * storage bins are read once a statement and looked up, not joined again for every sum.
 */
export const freeQty: SQL = sql`sum(b.qty_on_hand - b.qty_reserved)
    filter (where b.bin_id in (select bn.id from bins bn where bn.kind = 'storage'))`;

/** The free stock at a reorder rule's hub, over `rr` (reorder_rules). */
export const freeAtRule: SQL = sql`coalesce((
    select ${freeQty} from stock_balances b
     where b.entity_id = rr.entity_id and b.item_id = rr.item_id
       and b.warehouse_id = rr.warehouse_id), 0)`;

/**
 * A reorder rule whose free stock at its hub is below its level, over `rr` (reorder_rules). Open
 * purchase quantities are shown beside it, not netted off.
 */
const belowReorder: SQL = sql`${freeAtRule} < rr.reorder_level`;

/**
 * The rules below their level for the caller, over `rr` (`blind`: `blindCompanies()`), for the reports, the overview and the
 * Stock list alike. For a counter a live count hides the hub's balances from, the rules it covers
 * are left out: an item would else read as low because its stock cannot be seen.
 */
export function belowReorderFor(blind: readonly number[]): SQL {
  if (blind.length === 0) return belowReorder;
  return sql`${belowReorder} and not exists (
      select 1 from stock_counts c
       where c.entity_id = any(${companyArray(blind)})
         and c.entity_id = rr.entity_id and c.warehouse_id = rr.warehouse_id and ${liveCount}
         and (c.scope_item_ids is null or rr.item_id = any(c.scope_item_ids)))`;
}

/**
 * An item the company holds some of, over `i` (items). `offset 0` keeps it a probe per item that
 * stops at its first balance on hand, so a counter's blind-count policy (H3) is weighed on that
 * row rather than on every balance of the company (point 8's plans).
 */
function heldItem(entityId: number): SQL {
  return sql`exists (select 1 from stock_balances b
                      where b.entity_id = ${entityId} and b.item_id = i.id and b.qty_on_hand > 0
                     offset 0)`;
}

/** The instant before which an item's last movement counts as none, on `now`. */
export function noMovementCutoff(now: Date): string {
  return new Date(now.getTime() - WORKSHOP_DEFAULTS.stock.noMovementDays * DAY_MS).toISOString();
}

/**
 * An item's last movement in the company, as the viewer reads the ledger, over `i` (items), by the
 * stock card's index (`stock_movements_card_idx`). Row security's list of companies keeps that
 * index from giving the item's movements newest first, so each item's movements in the company
 * are read and the newest kept (point 8's plans).
 */
export function lastMovement(entityId: number): SQL {
  return sql`(select max(m.moved_at) from stock_movements m
               where m.entity_id = ${entityId} and m.item_id = i.id)`;
}

/**
 * An item with no movement in the company since the cutoff, over `i` (items). `offset 0` keeps
 * it a probe per item that stops at the first movement at or after the cutoff, rather than a
 * join over every movement of the window, so a counter's blind-count policy is weighed on that
 * one row.
 */
export function noMovementSince(entityId: number | SQL, cutoff: string): SQL {
  return sql`not exists (select 1 from stock_movements m
                          where m.entity_id = ${entityId} and m.item_id = i.id
                            and m.moved_at >= ${cutoff}::timestamptz
                         offset 0)`;
}

// ---------------------------------------------------------------------------------------------
// 1. Stock on hand per hub and category
// ---------------------------------------------------------------------------------------------

/** The last item of a page, and its hub on the below-reorder view. */
const OnHandCursor = z.tuple([z.string(), z.string(), z.uuid(), z.uuid().nullable()]);

interface OnHandRow {
  itemId: string;
  sku: string;
  itemName: string;
  unit: string;
  category: string;
  hubId: string;
  hubCode: string;
  hubName: string;
  onHand: string;
  reserved: string;
  free: string;
  inQuarantine: string;
  reorderLevel: string | null;
  onOrder: string | null;
}

const QTY = (expr: SQL) => sql`coalesce(${expr}, 0)::numeric(12, 3)::text`;

/** The quantities of one item at one hub, over `b` and `bn`. */
const HUB_QUANTITIES = sql`
  ${QTY(sql`sum(b.qty_on_hand)`)} as "onHand",
  ${QTY(sql`sum(b.qty_reserved)`)} as reserved,
  ${QTY(sql`sum(case when bn.kind = 'storage' then b.qty_on_hand - b.qty_reserved end)`)} as free,
  ${QTY(sql`sum(case when bn.kind = 'quarantine' then b.qty_on_hand end)`)} as "inQuarantine"`;

async function stockOnHandRows(
  ctx: Ctx,
  entityId: number,
  filters: z.output<typeof StockOnHandFilters>,
  page: Page,
): Promise<StockOnHandDto> {
  const after = page.cursor === undefined ? undefined : decodeCursor(OnHandCursor, page.cursor);
  const category =
    filters.category === undefined ? sql`` : sql`and i.category = ${filters.category}`;
  if (filters.belowReorder) {
    // One row per reorder rule below its level, its quantities at its hub: the rules below their
    // level are found first (one sum of the hub's storage bins each), then their items.
    const blind = await blindCompanies(ctx);
    const rows = (await ctx.tx.execute(sql`
      with rr as materialized (
        select rr.* from reorder_rules rr
         where rr.entity_id = ${entityId} and ${belowReorderFor(blind)}
           ${filters.hubId === undefined ? sql`` : sql`and rr.warehouse_id = ${filters.hubId}`}
      )
      select i.id as "itemId", i.sku, i.name as "itemName", i.unit, i.category,
             w.id as "hubId", w.code as "hubCode", w.name as "hubName", q.*,
             rr.reorder_level::numeric(12, 3)::text as "reorderLevel",
             ${QTY(sql`(select sum((l.qty - l.qty_received) * l.unit_factor)
                          from po_lines l join purchase_orders p on p.id = l.po_id
                         where p.entity_id = rr.entity_id and l.item_id = rr.item_id
                           and p.deliver_to_warehouse_id = rr.warehouse_id
                           and p.state in (${inList(ORDER_OPEN_STATES)}) and l.qty_received < l.qty)`)} as "onOrder"
        from rr
        join items i on i.id = rr.item_id
        join warehouses w on w.id = rr.warehouse_id
        cross join lateral (
          select ${HUB_QUANTITIES}
            from stock_balances b join bins bn on bn.id = b.bin_id
           where b.entity_id = rr.entity_id and b.item_id = rr.item_id
             and b.warehouse_id = rr.warehouse_id) q
       where true ${category}
         ${
           after === undefined
             ? sql``
             : sql`and (i.category::text, i.sku, i.id, rr.warehouse_id)
                     > (${after[0]}, ${after[1]}, ${after[2]}::uuid, ${after[3]}::uuid)`
         }
       order by i.category::text, i.sku, i.id, rr.warehouse_id
       limit ${page.limit + 1}`)) as unknown as OnHandRow[];
    const shown = rows.slice(0, page.limit);
    const last = shown.at(-1);
    return StockOnHandDto.parse({
      report: 'stock_on_hand',
      entityId,
      rows: shown,
      nextCursor:
        rows.length > page.limit && last !== undefined
          ? encodeCursor([last.category, last.sku, last.itemId, last.hubId])
          : null,
      hiddenByCount: await hiddenByCount(ctx, entityId),
    });
  }
  // The page's items first (in category and code order, each holding a balance the report
  // shows), then their hubs. `offset 0` keeps the balances a probe per item that stops at the first
  // one shown, as in `heldItem()`, so a counter's blind-count policy is weighed on that row alone.
  const items = (await ctx.tx.execute(sql`
    select i.id, i.category::text as category, i.sku
      from items i
     where exists (select 1 from stock_balances b join bins bn on bn.id = b.bin_id
                    where b.entity_id = ${entityId} and b.item_id = i.id and ${balanceShown(filters)}
                   offset 0)
       ${category}
       ${
         after === undefined
           ? sql``
           : sql`and (i.category::text, i.sku, i.id) > (${after[0]}, ${after[1]}, ${after[2]}::uuid)`
       }
     order by i.category::text, i.sku, i.id
     limit ${page.limit + 1}`)) as unknown as { id: string; category: string; sku: string }[];
  const pageItems = items.slice(0, page.limit);
  const rows =
    pageItems.length === 0
      ? []
      : ((await ctx.tx.execute(sql`
    select i.id as "itemId", i.sku, i.name as "itemName", i.unit, i.category,
           w.id as "hubId", w.code as "hubCode", w.name as "hubName", ${HUB_QUANTITIES},
           null::text as "reorderLevel", null::text as "onOrder"
      from stock_balances b
      join bins bn on bn.id = b.bin_id
      join warehouses w on w.id = b.warehouse_id
      join items i on i.id = b.item_id
     where b.entity_id = ${entityId}
       and b.item_id = any(${`{${pageItems.map((i) => i.id).join(',')}}`}::uuid[])
       and ${balanceShown(filters)}
     group by i.id, i.sku, i.name, i.unit, i.category, w.id, w.code, w.name
     order by i.category::text, i.sku, i.id, w.code, w.id`)) as unknown as OnHandRow[]);
  const last = pageItems.at(-1);
  return StockOnHandDto.parse({
    report: 'stock_on_hand',
    entityId,
    rows,
    nextCursor:
      items.length > page.limit && last !== undefined
        ? encodeCursor([last.category, last.sku, last.id, null])
        : null,
    hiddenByCount: await hiddenByCount(ctx, entityId),
  });
}

/**
 * Report 1: one company's stock per item and hub (on hand, reserved, free, in quarantine), in
 * category and code order, a page of items at a time; filtered by hub, category and bin kind, or
 * the reorder rules below their level (by hub and category) with the open purchase quantity
 * beside each.
 */
export async function readStockOnHand(ctx: Ctx, rawInput: unknown): Promise<StockOnHandDto> {
  const input = parseQueryInput(StockOnHandInput, rawInput, 'inventory.report.stock_on_hand');
  readGuard(ctx, input.entityId);
  const { entityId, cursor, limit, ...filters } = input;
  return stockOnHandRows(ctx, entityId, filters, { cursor, limit });
}

// ---------------------------------------------------------------------------------------------
// 2. Movements by reason and period
// ---------------------------------------------------------------------------------------------

const MovementCursor = z.tuple([CursorTimeSchema, z.uuid()]);

const MONEY = (expr: SQL) => sql`round(coalesce(${expr}, 0), 2)::numeric(14, 2)::text`;

async function movementRows(
  ctx: Ctx,
  entityId: number,
  filters: z.output<typeof MovementsFilters>,
  page: Page,
  now: Date,
): Promise<MovementsDto> {
  const period = reportPeriod(filters, now);
  const inPeriod = sql`m.entity_id = ${entityId}
    and m.moved_at >= ${period.start}::timestamptz and m.moved_at < ${period.end}::timestamptz`;
  const base = {
    report: 'movements' as const,
    entityId,
    from: period.from,
    to: period.to,
    hiddenByCount: await hiddenByCount(ctx, entityId),
  };
  const valued = readsCosts(ctx.principal);
  if (filters.reason === undefined) {
    const rows = (await ctx.tx.execute(
      valued
        ? sql`
      select m.reason, count(*)::int as movements, count(distinct m.item_id)::int as items,
             ${MONEY(sql`sum(case when m.to_bin_id is not null then m.qty * c.unit_cost end)`)} as "valueIn",
             ${MONEY(sql`sum(case when m.from_bin_id is not null then m.qty * c.unit_cost end)`)} as "valueOut"
        from stock_movements m
        left join stock_movement_costs c on c.movement_id = m.id
       where ${inPeriod}
       group by m.reason order by m.reason`
        : sql`
      select m.reason, count(*)::int as movements, count(distinct m.item_id)::int as items
        from stock_movements m
       where ${inPeriod}
       group by m.reason order by m.reason`,
    )) as unknown as Record<string, unknown>[];
    return MovementsDto.parse({ ...base, view: 'reasons', withValues: valued, rows });
  }
  const after = page.cursor === undefined ? undefined : decodeCursor(MovementCursor, page.cursor);
  const rows = (await ctx.tx.execute(sql`
    select m.id, m.moved_at as "movedAt", ${microsecondText(sql`m.moved_at`)} as "movedKey",
           m.item_id as "itemId", i.sku, i.name as "itemName", i.unit,
           m.qty::numeric(12, 3)::text as qty, s.serial_no as "serialNo",
           case when fb.id is null then null else fw.code || ' ' || fb.code end as "from",
           case when tb.id is null then null else tw.code || ' ' || tb.code end as "to"
           ${valued ? sql`, ${MONEY(sql`m.qty * c.unit_cost`)} as value` : sql``}
      from stock_movements m
      join items i on i.id = m.item_id
      left join serials s on s.id = m.serial_id
      left join bins fb on fb.id = m.from_bin_id
      left join warehouses fw on fw.id = fb.warehouse_id
      left join bins tb on tb.id = m.to_bin_id
      left join warehouses tw on tw.id = tb.warehouse_id
      ${valued ? sql`left join stock_movement_costs c on c.movement_id = m.id` : sql``}
     where ${inPeriod} and m.reason = ${filters.reason}
       ${after === undefined ? sql`` : sql`and (m.moved_at, m.id) < (${cursorTime(after[0])}, ${after[1]}::uuid)`}
     order by m.moved_at desc, m.id desc
     limit ${page.limit + 1}`)) as unknown as (Record<string, unknown> & {
    id: string;
    movedAt: Date | string;
    movedKey: string;
  })[];
  const shown = rows.slice(0, page.limit);
  const last = shown.at(-1);
  return MovementsDto.parse({
    ...base,
    view: 'movements',
    reason: filters.reason,
    withValues: valued,
    rows: shown.map((r) => {
      // The cursor's key stays out of the row.
      const row: Record<string, unknown> = { ...r, movedAt: new Date(r.movedAt).toISOString() };
      delete row.movedKey;
      return row;
    }),
    nextCursor:
      rows.length > page.limit && last !== undefined
        ? encodeCursor([last.movedKey, last.id])
        : null,
  });
}

/**
 * Report 2: one company's movements in a period of at most 366 days in India (this month so far
 * when none is given): per reason, how many movements of how many items; or one reason's
 * movements, newest first, a page at a time. Values in and out at the movements' own costs only
 * for a holder of `finance.cost.read`.
 */
export async function readMovements(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<MovementsDto> {
  const input = parseQueryInput(MovementsInput, rawInput, 'inventory.report.movements');
  readGuard(ctx, input.entityId);
  const { entityId, cursor, limit, ...filters } = input;
  return movementRows(ctx, entityId, filters, { cursor, limit }, now);
}

// ---------------------------------------------------------------------------------------------
// 3. Ageing
// ---------------------------------------------------------------------------------------------

const AgeingCursor = z.tuple([CursorTimeSchema.nullable(), z.uuid()]);

interface AgeingRaw {
  itemId: string;
  lastKey: string | null;
  lastMovedAt: Date | string | null;
}

interface AgeingFactsRaw {
  itemId: string;
  sku: string;
  itemName: string;
  unit: string;
  category: string;
  onHand: string;
  hubCodes: string[];
  value?: string | null;
}

const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY_MS;

async function ageingRows(
  ctx: Ctx,
  entityId: number,
  filters: z.output<typeof StockAgeingFilters>,
  page: Page,
  now: Date,
): Promise<StockAgeingDto> {
  const cutoff = noMovementCutoff(now);
  const after = page.cursor === undefined ? undefined : decodeCursor(AgeingCursor, page.cursor);
  // Each item the company holds with its last movement in the company (one read of the stock
  // card's index per item), oldest first: an item with no movement the viewer reads comes first.
  const keyset =
    after === undefined
      ? sql``
      : after[0] === null
        ? sql`where (a.last is null and a.id > ${after[1]}::uuid) or a.last is not null`
        : sql`where a.last is not null and (a.last, a.id) > (${cursorTime(after[0])}, ${after[1]}::uuid)`;
  const page1 = (await ctx.tx.execute(sql`
    with a as materialized (
      select i.id, ${lastMovement(entityId)} as last
        from items i
       where ${heldItem(entityId)}
         ${filters.noMovement ? sql`and ${noMovementSince(entityId, cutoff)}` : sql``}
    )
    select a.id as "itemId", a.last as "lastMovedAt",
           ${microsecondText(sql`a.last`)} as "lastKey"
      from a ${keyset}
     order by a.last asc nulls first, a.id
     limit ${page.limit + 1}`)) as unknown as AgeingRaw[];
  const shown = page1.slice(0, page.limit);
  const ids = `{${shown.map((r) => r.itemId).join(',')}}`;
  const valued = readsCosts(ctx.principal);
  const facts =
    shown.length === 0
      ? []
      : ((await ctx.tx.execute(sql`
    select i.id as "itemId", i.sku, i.name as "itemName", i.unit, i.category,
           q.on_hand::numeric(12, 3)::text as "onHand", q.hubs as "hubCodes"
           ${valued ? sql`, case when c.moving_avg_cost is null then null else ${MONEY(sql`q.on_hand * c.moving_avg_cost`)} end as value` : sql``}
      from items i
      cross join lateral (
        select coalesce(sum(b.qty_on_hand), 0) as on_hand,
               coalesce(array_agg(distinct w.code order by w.code)
                          filter (where b.qty_on_hand > 0), '{}') as hubs
          from stock_balances b join warehouses w on w.id = b.warehouse_id
         where b.entity_id = ${entityId} and b.item_id = i.id) q
      ${valued ? sql`left join item_costs c on c.entity_id = ${entityId} and c.item_id = i.id` : sql``}
     where i.id = any(${ids}::uuid[])`)) as unknown as AgeingFactsRaw[]);
  const byItem = new Map(facts.map((f) => [f.itemId, f]));
  const today = dayNumber(istCalendarDate(now));
  const rows = shown.flatMap((r) => {
    const f = byItem.get(r.itemId);
    if (f === undefined) return [];
    const last = r.lastMovedAt === null ? null : new Date(r.lastMovedAt);
    return [
      {
        itemId: f.itemId,
        sku: f.sku,
        itemName: f.itemName,
        unit: f.unit,
        category: f.category,
        onHand: f.onHand,
        hubCodes: f.hubCodes,
        lastMovedAt: last === null ? null : last.toISOString(),
        daysSince: last === null ? null : today - dayNumber(istCalendarDate(last)),
        noMovement: last === null || last.toISOString() < cutoff,
        ...(valued ? { value: f.value ?? null } : {}),
      },
    ];
  });
  const last = shown.at(-1);
  return StockAgeingDto.parse({
    report: 'ageing',
    entityId,
    noMovementDays: WORKSHOP_DEFAULTS.stock.noMovementDays,
    withValues: valued,
    rows,
    nextCursor:
      page1.length > page.limit && last !== undefined
        ? encodeCursor([last.lastKey, last.itemId])
        : null,
    hiddenByCount: await hiddenByCount(ctx, entityId),
  });
}

/**
 * Report 3: each item the company holds, with its last movement in the company, the days since,
 * the hubs holding it and whether it has had no movement for
 * `WORKSHOP_DEFAULTS.stock.noMovementDays`, oldest first; at the moving average only for a holder
 * of `finance.cost.read`. No ageing bands: those are the client's to give.
 */
export async function readStockAgeing(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<StockAgeingDto> {
  const input = parseQueryInput(StockAgeingInput, rawInput, 'inventory.report.ageing');
  readGuard(ctx, input.entityId);
  const { entityId, cursor, limit, ...filters } = input;
  return ageingRows(ctx, entityId, filters, { cursor, limit }, now);
}

// ---------------------------------------------------------------------------------------------
// 4. Backorders
// ---------------------------------------------------------------------------------------------

const BackorderCursor = z.tuple([CursorTimeSchema, z.uuid()]);

async function backorderRows(ctx: Ctx, entityId: number, page: Page): Promise<BackordersDto> {
  const after = page.cursor === undefined ? undefined : decodeCursor(BackorderCursor, page.cursor);
  // The order joins under its own row security, and whoever sends it reads its number beside that.
  const rows = (await ctx.tx.execute(sql`
    select n.id, i.id as "itemId", i.sku, i.name as "itemName", i.unit, i.category,
           n.qty_backordered::numeric(12, 3)::text as waiting,
           n.queued_at as "queuedAt", ${microsecondText(sql`n.queued_at`)} as "queuedKey",
           n.sales_order_id as "orderId", so.id as "salesOrderId", so.so_no as "soNo",
           (select min(p.expected_at)::text
              from po_lines l join purchase_orders p on p.id = l.po_id
             where p.entity_id = n.entity_id and l.item_id = n.item_id
               and p.state in ('approved', 'sent', 'partially_received')
               and l.qty_received < l.qty) as "expectedOn"
      from reservation_needs n
      join items i on i.id = n.item_id
      left join sales_orders so on so.id = n.sales_order_id
     where n.entity_id = ${entityId} and n.qty_backordered > 0
       ${after === undefined ? sql`` : sql`and (n.queued_at, n.id) > (${cursorTime(after[0])}, ${after[1]}::uuid)`}
     order by n.queued_at, n.id
     limit ${page.limit + 1}`)) as unknown as (Record<string, unknown> & {
    id: string;
    queuedAt: Date | string;
    queuedKey: string;
    orderId: string;
    soNo: string | null;
  })[];
  const shown = rows.slice(0, page.limit);
  const last = shown.at(-1);
  const names = await orderNamesForDispatcher(
    ctx,
    shown.filter((r) => r.soNo === null).map((r) => r.orderId),
  );
  return BackordersDto.parse({
    report: 'backorders',
    entityId,
    rows: shown.map((r) => {
      const named = r.soNo === null ? names.get(r.orderId) : undefined;
      const row: Record<string, unknown> = {
        ...r,
        queuedAt: new Date(r.queuedAt).toISOString(),
        ...(named === undefined ? {} : { salesOrderId: r.orderId, soNo: named.soNo }),
      };
      // The cursor's key, and the id of an order the viewer may not know of, stay out of the row.
      delete row.queuedKey;
      delete row.orderId;
      return row;
    }),
    nextCursor:
      rows.length > page.limit && last !== undefined
        ? encodeCursor([last.queuedKey, last.id])
        : null,
  });
}

/**
 * Report 4: H2's backorders of one company, oldest first: the item, the quantity waiting, the
 * order's number where the viewer reads the order or sends it, and the soonest expected date of an open
 * purchase order still bringing the item.
 */
export async function readBackorders(ctx: Ctx, rawInput: unknown): Promise<BackordersDto> {
  const input = parseQueryInput(BackordersInput, rawInput, 'inventory.report.backorders');
  readGuard(ctx, input.entityId);
  return backorderRows(ctx, input.entityId, { cursor: input.cursor, limit: input.limit });
}

// ---------------------------------------------------------------------------------------------
// 5. Purchase orders against receipts per vendor
// ---------------------------------------------------------------------------------------------

const VendorCursor = z.tuple([z.string(), z.uuid()]);
const OverdueCursor = z.tuple([z.iso.date(), z.uuid()]);
const NewestCursor = z.tuple([CursorTimeSchema, z.uuid()]);

/**
 * Receipts made today in India, over `r` (goods_receipts): the home's figure and this report's
 * view of them count the same rows.
 */
export function receivedToday(now: Date): SQL {
  return sql`r.received_at >= ${`${istCalendarDate(now)}T00:00:00+05:30`}::timestamptz`;
}

/**
 * The rows and the next page's cursor of a list read newest first, `limit + 1` rows asked for:
 * each row without its cursor key, its time (`at`) as ISO text under the row's own name.
 */
function newestPage(
  rows: (Record<string, unknown> & { id: string; key: string; at: Date | string })[],
  limit: number,
  timeName: string,
): { rows: Record<string, unknown>[]; nextCursor: string | null } {
  const shown = rows.slice(0, limit);
  const last = shown.at(-1);
  return {
    rows: shown.map((r) => {
      const row: Record<string, unknown> = { ...r, [timeName]: new Date(r.at).toISOString() };
      delete row.key;
      delete row.at;
      return row;
    }),
    nextCursor:
      rows.length > limit && last !== undefined ? encodeCursor([last.key, last.id]) : null,
  };
}

/**
 * The reorder alerts, or the other drafts waiting for approval, newest first by
 * `(entity_id, state, created_at, id)` (`purchase_orders_entity_state_idx`), as the home's
 * figures count them.
 */
async function draftOrderRows(
  ctx: Ctx,
  entityId: number,
  view: 'reorder_alerts' | 'awaiting_approval',
  page: Page,
): Promise<PurchaseOrderReportDto> {
  const after = page.cursor === undefined ? undefined : decodeCursor(NewestCursor, page.cursor);
  const rows = (await ctx.tx.execute(sql`
    select p.id, p.po_no as "poNo", v.name as "vendorName", w.name as "hubName",
           p.expected_at::text as "expectedAt",
           (select count(*)::int from po_lines l where l.po_id = p.id) as lines,
           p.created_at as "at", ${microsecondText(sql`p.created_at`)} as "key"
      from purchase_orders p
      join vendors v on v.id = p.vendor_id
      join warehouses w on w.id = p.deliver_to_warehouse_id
     where p.entity_id = ${entityId}
       and ${view === 'reorder_alerts' ? reorderAlert : awaitingApproval}
       ${after === undefined ? sql`` : sql`and (p.created_at, p.id) < (${cursorTime(after[0])}, ${after[1]}::uuid)`}
     order by p.created_at desc, p.id desc
     limit ${page.limit + 1}`)) as unknown as (Record<string, unknown> & {
    id: string;
    key: string;
    at: Date | string;
  })[];
  return PurchaseOrderReportDto.parse({
    report: 'purchase_orders',
    entityId,
    view,
    withValues: false,
    ...newestPage(rows, page.limit, 'createdAt'),
  });
}

/**
 * The goods received today in India, newest first by `(entity_id, received_at, id)`
 * (`goods_receipts_entity_received_idx`), as the home's figure counts them.
 */
async function receivedTodayRows(
  ctx: Ctx,
  entityId: number,
  page: Page,
  now: Date,
): Promise<PurchaseOrderReportDto> {
  const after = page.cursor === undefined ? undefined : decodeCursor(NewestCursor, page.cursor);
  const rows = (await ctx.tx.execute(sql`
    select r.id, r.grn_no as "grnNo", r.po_id as "purchaseOrderId", p.po_no as "poNo",
           v.name as "vendorName", w.name as "hubName", r.state, r.received_at as "at",
           (select count(*)::int from goods_receipt_lines l where l.receipt_id = r.id) as lines,
           ${microsecondText(sql`r.received_at`)} as "key"
      from goods_receipts r
      join purchase_orders p on p.id = r.po_id
      join vendors v on v.id = p.vendor_id
      join warehouses w on w.id = r.warehouse_id
     where r.entity_id = ${entityId} and ${receivedToday(now)}
       ${after === undefined ? sql`` : sql`and (r.received_at, r.id) < (${cursorTime(after[0])}, ${after[1]}::uuid)`}
     order by r.received_at desc, r.id desc
     limit ${page.limit + 1}`)) as unknown as (Record<string, unknown> & {
    id: string;
    key: string;
    at: Date | string;
  })[];
  return PurchaseOrderReportDto.parse({
    report: 'purchase_orders',
    entityId,
    view: 'received_today',
    withValues: false,
    ...newestPage(rows, page.limit, 'receivedAt'),
  });
}

/** The orders a vendor row counts: made in the period, neither a draft nor cancelled. */
const PLACED = sql`p.state not in ('draft', 'cancelled')`;

async function purchaseOrderRows(
  ctx: Ctx,
  entityId: number,
  filters: z.output<typeof PurchaseOrderReportFilters>,
  page: Page,
  now: Date,
): Promise<PurchaseOrderReportDto> {
  if (filters.view === 'reorder_alerts' || filters.view === 'awaiting_approval') {
    return draftOrderRows(ctx, entityId, filters.view, page);
  }
  if (filters.view === 'received_today') return receivedTodayRows(ctx, entityId, page, now);
  if (filters.view === 'overdue') {
    const after = page.cursor === undefined ? undefined : decodeCursor(OverdueCursor, page.cursor);
    const rows = (await ctx.tx.execute(sql`
      select p.id, p.po_no as "poNo", v.name as "vendorName", w.name as "hubName", p.state,
             p.expected_at::text as "expectedAt",
             (select count(*)::int from po_lines l where l.po_id = p.id) as lines,
             (select count(*)::int from po_lines l
               where l.po_id = p.id and l.qty_received >= l.qty) as "linesReceived"
        from purchase_orders p
        join vendors v on v.id = p.vendor_id
        join warehouses w on w.id = p.deliver_to_warehouse_id
       where p.entity_id = ${entityId} and ${purchaseOrderOverdueSql(now)}
         ${after === undefined ? sql`` : sql`and (p.expected_at, p.id) > (${after[0]}::date, ${after[1]}::uuid)`}
       order by p.expected_at, p.id
       limit ${page.limit + 1}`)) as unknown as (Record<string, unknown> & {
      id: string;
      expectedAt: string;
    })[];
    const shown = rows.slice(0, page.limit);
    const last = shown.at(-1);
    return PurchaseOrderReportDto.parse({
      report: 'purchase_orders',
      entityId,
      view: 'overdue',
      withValues: false,
      rows: shown,
      nextCursor:
        rows.length > page.limit && last !== undefined
          ? encodeCursor([last.expectedAt, last.id])
          : null,
    });
  }
  const period = reportPeriod(filters, now);
  const after = page.cursor === undefined ? undefined : decodeCursor(VendorCursor, page.cursor);
  const valued = readsRates(ctx.principal);
  const rows = (await ctx.tx.execute(sql`
    with o as materialized (
      select p.id, p.vendor_id, ${purchaseOrderOverdueSql(now)} as overdue
        from purchase_orders p
       where p.entity_id = ${entityId} and ${PLACED}
         and p.created_at >= ${period.start}::timestamptz and p.created_at < ${period.end}::timestamptz
    ),
    per as (
      select o.vendor_id, count(*)::int as orders, count(*) filter (where o.overdue)::int as overdue,
             coalesce(sum(l.lines), 0)::int as lines, coalesce(sum(l.received), 0)::int as "linesReceived",
             coalesce(sum(l.part), 0)::int as "linesPart", coalesce(sum(l.open), 0)::int as "linesOpen"
             ${
               valued
                 ? sql`, ${MONEY(sql`sum(rt.ordered)`)} as ordered, ${MONEY(sql`sum(rc.received)`)} as received`
                 : sql``
             }
        from o
        cross join lateral (
          select count(*) as lines,
                 count(*) filter (where pl.qty_received >= pl.qty) as received,
                 count(*) filter (where pl.qty_received > 0 and pl.qty_received < pl.qty) as part,
                 count(*) filter (where pl.qty_received = 0) as open
            from po_lines pl where pl.po_id = o.id) l
        ${
          valued
            ? sql`
        cross join lateral (
          select sum(r.amount) as ordered
            from po_lines pl join po_line_rates r on r.po_line_id = pl.id
           where pl.po_id = o.id) rt
        cross join lateral (
          select sum(gl.qty * gr.unit_rate) as received
            from goods_receipts g
            join goods_receipt_lines gl on gl.receipt_id = g.id
            join goods_receipt_line_rates gr on gr.receipt_line_id = gl.id
           where g.po_id = o.id and g.state = 'posted') rc`
            : sql``
        }
       group by o.vendor_id
    )
    select v.id as "vendorId", v.name as "vendorName", per.orders, per.lines,
           per."linesReceived", per."linesPart", per."linesOpen", per.overdue
           ${valued ? sql`, per.ordered, per.received` : sql``}
      from per join vendors v on v.id = per.vendor_id
     ${after === undefined ? sql`` : sql`where (v.name, v.id) > (${after[0]}, ${after[1]}::uuid)`}
     order by v.name, v.id
     limit ${page.limit + 1}`)) as unknown as (Record<string, unknown> & {
    vendorId: string;
    vendorName: string;
  })[];
  const shown = rows.slice(0, page.limit);
  const last = shown.at(-1);
  return PurchaseOrderReportDto.parse({
    report: 'purchase_orders',
    entityId,
    view: 'vendors',
    from: period.from,
    to: period.to,
    withValues: valued,
    rows: shown,
    nextCursor:
      rows.length > page.limit && last !== undefined
        ? encodeCursor([last.vendorName, last.vendorId])
        : null,
  });
}

/**
 * Report 5: per vendor, the orders made in a period (neither drafts nor cancelled): orders, lines,
 * lines fully received, part received and open, and orders overdue now; the ordered and received
 * values at the orders' own rates only for a holder of `procurement.rate.read`. Or, with no period,
 * the list each of the home's purchasing figures opens, by the figure's own predicate: every order
 * overdue now (soonest expected first), the reorder alerts and the other drafts waiting for
 * approval (newest first), and the goods received today (newest first). U2's lists have no such
 * filters.
 */
export async function readPurchaseOrderReport(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<PurchaseOrderReportDto> {
  const input = parseQueryInput(
    PurchaseOrderReportInput,
    rawInput,
    'inventory.report.purchase_orders',
  );
  readGuard(ctx, input.entityId);
  const { entityId, cursor, limit, ...filters } = input;
  return purchaseOrderRows(ctx, entityId, filters, { cursor, limit }, now);
}

// ---------------------------------------------------------------------------------------------
// The download
// ---------------------------------------------------------------------------------------------

/** Every row a download carries, refused above the limit rather than cut short. */
const WHOLE: Page = { cursor: undefined, limit: INVENTORY_EXPORT_ROWS_MAX + 1 };

/** How many rows a report's file has. */
export function exportRowCount(report: InventoryReportExportDto): number {
  return report.rows.length;
}

function tooLarge(): DomainError {
  return new DomainError('validation_failed', 'the report has more rows than a download holds', {
    reason: 'inventory_report_too_large',
  });
}

/**
 * One report whole, as its screen reads it, for its download (`inventory.report.export`): the
 * same query under the caller's own grants, so value columns come only with their grant. More
 * than `INVENTORY_EXPORT_ROWS_MAX` rows is refused with `inventory_report_too_large`.
 */
export async function readInventoryReportWhole(
  ctx: Ctx,
  input: z.output<typeof ExportInventoryReportInput>,
  now: Date,
): Promise<InventoryReportExportDto> {
  readGuard(ctx, input.entityId);
  const report = await (async (): Promise<InventoryReportExportDto> => {
    switch (input.report) {
      case 'stock_on_hand':
        return stockOnHandRows(ctx, input.entityId, input.filters, WHOLE);
      case 'movements':
        return movementRows(ctx, input.entityId, input.filters, WHOLE, now);
      case 'ageing':
        return ageingRows(ctx, input.entityId, input.filters, WHOLE, now);
      case 'backorders':
        return backorderRows(ctx, input.entityId, WHOLE);
      case 'purchase_orders':
        return purchaseOrderRows(ctx, input.entityId, input.filters, WHOLE, now);
    }
  })();
  const more = 'nextCursor' in report && report.nextCursor !== null;
  if (more || exportRowCount(report) > INVENTORY_EXPORT_ROWS_MAX) {
    throw tooLarge();
  }
  return report;
}
