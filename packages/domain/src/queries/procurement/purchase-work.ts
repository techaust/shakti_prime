import {
  BUYING_TAB_COUNT_LIMIT,
  CalendarDateSchema,
  DomainError,
  hasGrant,
  IdSchema,
  ListPurchaseWorkInput,
  PurchaseTabsDto,
  PurchaseWorkPageDto,
  ReadPurchaseTabsInput,
  type Principal,
  type PurchaseOrderState,
  type PurchaseWait,
  type PurchaseWorkKind,
  type PurchaseWorkRowDto,
  type PurchaseWorkView,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { istCalendarDate } from '../../numbering/financial-year';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { cursorTime, CursorTimeSchema, microsecondText } from '../cursor-time';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { containsPattern } from '../search-text';
import { awaitingApproval, readsOrders, reorderAlert } from './order-queries';

/**
 * The purchase orders as work (docs/runs/phase7/vs-buying.md, B1 and B5): what somebody must do, what
 * is due in, what came in, and a vendor's open orders. Nothing here reads a rate or an amount, nor
 * says that one is missing: a total comes from `readPurchaseOrderWorth()`, which only a holder of
 * `procurement.rate.read` may ask.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** Refuses a caller who reads no company's orders, before any query runs. */
export function assertOrdersReader(principal: Principal): void {
  if (!readsOrders(principal)) {
    throw new DomainError('forbidden', `${principal.roleKey} reads no purchase order`, {
      permission: 'inventory.stock.read',
      scope: 'entity',
    });
  }
}

/**
 * The companies a buying list reads: the one it is given, which must be of the request, or all of
 * the request's. A request over several companies carries the rights held in every one of them
 * (`intersectGrants()`), so the check of a right covers each.
 */
export function buyingCompanies(ctx: Pick<Ctx, 'entityIds'>, entityId?: number): SQL {
  if (entityId !== undefined && !ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
  const companies = entityId === undefined ? ctx.entityIds : [entityId];
  return sql`${`{${companies.join(',')}}`}::smallint[]`;
}

/** Ids as one array parameter. */
export const uuids = (ids: readonly string[]): SQL => sql`${`{${ids.join(',')}}`}::uuid[]`;

/**
 * The view a person's work opens on: what needs somebody, for whoever approves or writes orders
 * (adding a rate and sending are both writing); what is due in, for everyone else.
 */
export function purchaseWorkOpensOn(principal: Principal): PurchaseWorkView {
  return hasGrant(principal.permissions, 'procurement.po.approve', 'entity') ||
    hasGrant(principal.permissions, 'procurement.po.write', 'entity')
    ? 'attention'
    : 'due';
}

/** An order past its day on `day` (India's calendar): `purchaseOrderOverdue()`, over the alias `p`. */
function overdueOn(day: string): SQL {
  return sql`(p.state in ('approved', 'sent', 'partially_received') and p.expected_at is not null
              and p.expected_at + ${WORKSHOP_DEFAULTS.procurement.overdueAfterDays}::int < ${day}::date)`;
}

/**
 * The rows of a view on `day`, over the alias `p` of `purchase_orders`: the one rule behind the
 * list, its tabs, Home's counts and the vendors' open orders.
 */
export function purchaseWorkRows(view: PurchaseWorkView, day: string): SQL {
  switch (view) {
    case 'attention':
      return sql`(p.state in ('draft', 'approved', 'sent', 'partially_received')
                  and (p.state in ('draft', 'approved') or ${overdueOn(day)}))`;
    case 'due':
      return sql`p.state in ('sent', 'partially_received')`;
    case 'received':
      return sql`p.state in ('received', 'closed')`;
    case 'open':
      return sql`p.state in ('draft', 'approved', 'sent', 'partially_received')`;
  }
}

/** One kind of row of a view, over the same alias. */
export function purchaseWorkOnly(kind: PurchaseWorkKind, day: string): SQL {
  switch (kind) {
    case 'approve':
      return awaitingApproval;
    case 'reorder':
      return reorderAlert;
    case 'send':
      return sql`p.state = 'approved'`;
    case 'late':
      return overdueOn(day);
    case 'cancelled':
      return sql`p.state = 'cancelled'`;
  }
}

/** The day by the first page's calendar, then the last row's place: its group, time and id. */
const WorkCursor = z
  .object({
    day: CalendarDateSchema,
    rank: z.number().int().min(0).max(2),
    at: CursorTimeSchema,
    id: IdSchema,
  })
  .strict();
type WorkCursor = z.infer<typeof WorkCursor>;

type WorkInput = z.output<typeof ListPurchaseWorkInput>;

const NO_DAY = '9999-12-31';
const dayStart = (day: SQL): SQL => sql`(${day})::timestamp at time zone 'UTC'`;

/** How a view of open orders is ordered; each part but the group is fixed once an order is in it. */
function placeIn(view: Exclude<PurchaseWorkView, 'received'>, day: string): { rank: SQL; at: SQL } {
  switch (view) {
    // What is late first, the longest late leading; then the drafts and the orders to send, each by
    // who has waited longest.
    case 'attention':
      return {
        rank: sql`case when ${overdueOn(day)} then 0 when p.state = 'draft' then 1 else 2 end`,
        at: sql`case when ${overdueOn(day)} then ${dayStart(sql`p.expected_at`)}
                     when p.state = 'draft' then p.created_at else p.approved_at end`,
      };
    // The day it is due, so the late ones lead; an order with no day comes last.
    case 'due':
    case 'open':
      return { rank: sql`0`, at: dayStart(sql`coalesce(p.expected_at, ${NO_DAY}::date)`) };
  }
}

/**
 * The condition a typed text sets, over the alias `p`: the number, the vendor or an item. The found
 * vendors and orders are subqueries, which the database hashes; as arrays they were compared one by
 * one, and a word that many items hold ("cable") took seconds.
 */
function matching(text: string): SQL {
  const pattern = containsPattern(text);
  return sql`(p.po_no ilike ${pattern}
      or p.vendor_id in (select v.id from vendors v where v.name ilike ${pattern})
      or p.id in (select l.po_id from po_lines l
                   where l.item_id = any(array(select i.id from items i
                         where i.name ilike ${pattern} or i.sku ilike ${pattern}))))`;
}

interface PlacedRow extends Record<string, unknown> {
  id: string;
  rank: number;
  at: string;
}

interface WorkFacts extends PlacedRow {
  entityId: number;
  poNo: string;
  vendorId: string;
  vendorName: string;
  hubId: string;
  hubName: string;
  vendorArchived: boolean;
  state: PurchaseOrderState;
  source: PurchaseWorkRowDto['source'];
  unopened: boolean;
  expectedAt: string | null;
  overdue: boolean;
  daysLate: number;
  firstItem: string | null;
  lines: number;
  personName: string | null;
  createdAt: Date | string;
  approvedAt: Date | string | null;
  sentAt: Date | string | null;
  grnNo: string | null;
  receivedAt: Date | string | null;
  vendorInvoiceNo: string | null;
}

const iso = (value: Date | string): string => new Date(value).toISOString();

function waitsFor(row: WorkFacts): PurchaseWait | null {
  switch (row.state) {
    case 'draft':
      return row.unopened ? 'reorder' : 'approval';
    // Nobody chases the vendor for an order they never got.
    case 'approved':
      return 'send';
    case 'sent':
    case 'partially_received':
      return row.overdue ? 'late' : 'goods';
    case 'received':
    case 'closed':
    case 'cancelled':
      return null;
  }
}

function rowOf(row: WorkFacts): PurchaseWorkRowDto {
  return {
    id: row.id,
    entityId: row.entityId,
    poNo: row.poNo,
    vendorId: row.vendorId,
    vendorName: row.vendorName,
    vendorArchived: row.vendorArchived,
    hubId: row.hubId,
    hubName: row.hubName,
    state: row.state,
    source: row.source,
    waitsFor: waitsFor(row),
    expectedAt: row.expectedAt,
    overdue: row.overdue,
    daysLate: row.overdue ? row.daysLate : null,
    firstItem: row.firstItem ?? '',
    moreItems: Math.max(row.lines - 1, 0),
    personName: row.personName,
    createdAt: iso(row.createdAt),
    approvedAt: row.approvedAt === null ? null : iso(row.approvedAt),
    sentAt: row.sentAt === null ? null : iso(row.sentAt),
    lastReceipt:
      row.grnNo === null || row.receivedAt === null
        ? null
        : {
            grnNo: row.grnNo,
            receivedAt: iso(row.receivedAt),
            vendorInvoiceNo: row.vendorInvoiceNo,
          },
  };
}

/**
 * The page's places: each order's id with its group and time, in the view's order. Finished orders
 * are read company by company and state by state on `purchase_orders_entity_ended_idx`, the last to
 * end first, so each part reads no more than a page; the other views hold the few orders still open.
 */
function placesQuery(
  input: WorkInput,
  view: PurchaseWorkView,
  companies: SQL,
  day: string,
  after: WorkCursor | undefined,
): SQL {
  const filters = sql`${input.hubId === undefined ? sql`` : sql`and p.deliver_to_warehouse_id = ${input.hubId}`}
      ${input.vendorId === undefined ? sql`` : sql`and p.vendor_id = ${input.vendorId}`}
      ${input.search === undefined ? sql`` : sql`and ${matching(input.search)}`}`;
  if (view === 'received') {
    const states = input.only === 'cancelled' ? sql`('cancelled')` : sql`('received'), ('closed')`;
    return sql`
      select x.id, 0 as rank, x.at
        from unnest(${companies}) as e(id)
        cross join (values ${states}) as s(state)
        cross join lateral (
          select p.id, p.state_changed_at as at from purchase_orders p
           where p.entity_id = e.id and p.state = s.state ${filters}
             ${after === undefined ? sql`` : sql`and (p.state_changed_at, p.id) < (${cursorTime(after.at)}, ${after.id}::uuid)`}
           order by p.state_changed_at desc, p.id desc
           limit ${input.limit + 1}) x
       order by x.at desc, x.id desc
       limit ${input.limit + 1}`;
  }
  const { rank, at } = placeIn(view, day);
  return sql`
      select x.id, x.rank, x.at
        from (select p.id, ${rank} as rank, ${at} as at
                from purchase_orders p
               where p.entity_id = any(${companies}) and ${purchaseWorkRows(view, day)}
                 ${input.only === undefined ? sql`` : sql`and ${purchaseWorkOnly(input.only, day)}`}
                 ${filters}) x
       ${after === undefined ? sql`` : sql`where (x.rank, x.at, x.id) > (${after.rank}::int, ${cursorTime(after.at)}, ${after.id}::uuid)`}
       order by x.rank, x.at, x.id
       limit ${input.limit + 1}`;
}

/**
 * Buying › Purchase orders (B1), a page of one view, over a company or every company of the request;
 * with a vendor and the view `open`, that vendor's open orders (B5). Later pages judge what is late by
 * the first page's day, so midnight moves no row across a page; an order somebody moved on
 * meanwhile stands where it now belongs.
 */
export async function listPurchaseWork(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<PurchaseWorkPageDto> {
  assertOrdersReader(ctx.principal);
  const input = parseQueryInput(ListPurchaseWorkInput, rawInput, 'procurement.work.list');
  const companies = buyingCompanies(ctx, input.entityId);
  const view = input.view ?? purchaseWorkOpensOn(ctx.principal);
  const after = input.cursor === undefined ? undefined : decodeCursor(WorkCursor, input.cursor);
  const day = after?.day ?? istCalendarDate(now);
  const newestFirst = view === 'received';
  const rows = (await ctx.tx.execute(sql`
    with page as materialized (${placesQuery(input, view, companies, day, after)})
    select p.id, p.entity_id as "entityId", p.po_no as "poNo", p.vendor_id as "vendorId",
           v.name as "vendorName", not v.is_active as "vendorArchived", p.deliver_to_warehouse_id as "hubId", w.name as "hubName",
           p.state, p.source, ${reorderAlert} as unopened, p.expected_at::text as "expectedAt",
           ${overdueOn(day)} as overdue, coalesce(${day}::date - p.expected_at, 0) as "daysLate",
           l.name as "firstItem", coalesce(l.lines, 0)::int as lines, c.name as "personName",
           p.created_at as "createdAt", p.approved_at as "approvedAt", p.sent_at as "sentAt",
           r.grn_no as "grnNo", r.received_at as "receivedAt",
           r.vendor_invoice_no as "vendorInvoiceNo",
           page.rank, ${microsecondText(sql`page.at`)} as at
      from page
      join purchase_orders p on p.id = page.id
      join vendors v on v.id = p.vendor_id
      join warehouses w on w.id = p.deliver_to_warehouse_id
      left join lateral (
        select i.name, x.lines
          from (select f.item_id, count(*) over () as lines
                  from po_lines f where f.po_id = p.id order by f.line_no limit 1) x
          join items i on i.id = x.item_id) l on true
      left join lateral (
        select vc.name from vendor_contacts vc
         where vc.vendor_id = p.vendor_id order by vc.position limit 1) c on true
      left join lateral (
        select g.grn_no, g.received_at, g.vendor_invoice_no from goods_receipts g
         where g.po_id = p.id and g.state = 'posted'
         order by g.received_at desc, g.id desc limit 1) r on true
     order by ${newestFirst ? sql`page.at desc, page.id desc` : sql`page.rank, page.at, page.id`}`)) as unknown as WorkFacts[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return PurchaseWorkPageDto.parse({
    view,
    items: page.map(rowOf),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({ day, rank: last.rank, at: last.at, id: last.id })
        : null,
  });
}

/** The numbers beside the tabs of Purchase orders, each up to `BUYING_TAB_COUNT_LIMIT`. */
export async function readPurchaseTabs(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<PurchaseTabsDto> {
  assertOrdersReader(ctx.principal);
  const input = parseQueryInput(ReadPurchaseTabsInput, rawInput, 'procurement.work.tabs');
  const companies = buyingCompanies(ctx, input.entityId);
  const day = istCalendarDate(now);
  const counted = (view: PurchaseWorkView): SQL => sql`(
      select count(*)::int from (
        select 1 from purchase_orders p
         where p.entity_id = any(${companies}) and ${purchaseWorkRows(view, day)}
         limit ${BUYING_TAB_COUNT_LIMIT}) x)`;
  const [row] = (await ctx.tx.execute(sql`
    select ${counted('attention')} as attention, ${counted('due')} as due,
           ${counted('received')} as received`)) as unknown as PurchaseTabsDto[];
  return PurchaseTabsDto.parse(row);
}
