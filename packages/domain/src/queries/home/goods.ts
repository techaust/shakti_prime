import {
  DomainError,
  hasGrant,
  HomeDispatchesDto,
  type HomeMarkDto,
  type HomeWaitingDto,
  type Principal,
  type PurchaseOrderApprovalHold,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { toPaise } from '../../money/paise';
import { approvalHolds } from '../../procurement/approval-holds';
import { purchaseOrderTotals, type TotalsLine } from '../../procurement/po-totals';
import {
  awaitingApproval,
  purchaseOrderOverdueSql,
  readsOrders,
} from '../procurement/order-queries';
import { readsRates } from '../procurement/vendor-read';
import { dispatchHoldsOf } from '../inventory/dispatch-holds';
import { lane, MARK, readLane, type LaneRow } from './lanes';
import {
  at,
  byId,
  groupRows,
  homeToday,
  isoOf,
  oneCompany,
  readList,
  readSet,
  waiting,
  waitingPage,
  type HomeCtx,
} from './waiting';

// The goods' part of Home's day: what left and what is ready to leave, what cannot leave without an
// e-way bill, what waits to be collected, and purchase orders to approve. No read of a dispatch
// answers its value, since a transfer's is a cost; a purchase order's total goes only to a reader
// of supplier rates.

/** Whether the person reads the company's dispatches: by its stock, or as who sends them. */
export const readsDispatches = (principal: Principal): boolean =>
  hasGrant(principal.permissions, 'inventory.stock.read', 'entity') ||
  hasGrant(principal.permissions, 'inventory.dispatch.write', 'entity');

export function requireDispatches(principal: Principal): void {
  if (!readsDispatches(principal)) {
    throw new DomainError('forbidden', `${principal.roleKey} reads no dispatch of the company`, {
      permission: 'inventory.stock.read',
      scope: 'entity',
    });
  }
}

interface DispatchWords {
  number: string;
  name: string | null;
  place: string | null;
}

/** A dispatch's number and where it goes: the order's customer, or the hub a transfer is for. */
export async function dispatchWords(ctx: HomeCtx, ids: readonly string[]) {
  const wanted = [...new Set(ids)];
  const rows = await byId<{ id: string; dispatch_no: number; hub: string | null }>(
    ctx,
    wanted,
    (list) => sql`
      select d.id, d.dispatch_no, w.name as hub
        from dispatches d left join warehouses w on w.id = d.to_warehouse_id
       where d.id = any(${list})`,
  );
  const facts = await byId<{ id: string; name: string; place: string | null }>(
    ctx,
    wanted,
    (list) => sql`
      select f.dispatch_id as id, f.customer_name as name, f.village as place
        from app.dispatch_order_facts(${list}) f`,
  );
  return ({ id }: { id: string }): DispatchWords => ({
    number: String(rows.get(id)?.dispatch_no ?? ''),
    name: facts.get(id)?.name ?? rows.get(id)?.hub ?? null,
    place: facts.get(id)?.place ?? null,
  });
}

/** A ready dispatch that must have an e-way bill number and has none, over the alias `d`. */
const EWAY_MISSING = sql`not exists (select 1 from eway_bills e where e.dispatch_id = d.id)
   and app.dispatch_needs_eway(d.id)`;

/**
 * The dispatches that left on a day: still on the road, or delivered since that day began, for
 * nothing is delivered before it leaves. Over the alias `d`.
 */
const leftSinceSql = (entityId: number, from: Date): SQL => sql`
  from dispatches d
 where d.entity_id = ${entityId} and d.departed_at >= ${at(from)}
   and (d.state = 'in_transit' or (d.state = 'delivered' and d.delivered_at >= ${at(from)}))`;

/** How many of the company's dispatches arrived between two times. */
const deliveredSql = (entityId: number, from: Date, to: Date): SQL => sql`
  select count(*)::int as n from dispatches d
   where d.entity_id = ${entityId} and d.state = 'delivered'
     and d.delivered_at >= ${at(from)} and d.delivered_at < ${at(to)}`;

/**
 * The company's dispatches of the day: those that left today at their hour, and those ready to
 * leave since they were packed, late when anything keeps them from leaving, as the dispatch's own
 * page and the Dispatch list say it to the same reader (`dispatchHoldsOf()`). No hour is planned for
 * a dispatch, so one packed before today holds for the whole day.
 */
export async function homeDispatches(
  ctx: HomeCtx,
  now: Date = new Date(),
): Promise<HomeDispatchesDto> {
  const entityId = oneCompany(ctx);
  requireDispatches(ctx.principal);
  const today = homeToday(now);
  const left = await readLane<LaneRow>(
    ctx,
    sql`select d.id, d.departed_at as starts_at, true as done ${leftSinceSql(entityId, today.from)}
          and d.departed_at < ${at(today.to)}`,
  );
  const ready = await readLane<LaneRow>(
    ctx,
    sql`select d.id, d.state_changed_at as starts_at, false as done
          from dispatches d where d.entity_id = ${entityId} and d.state = 'ready'`,
  );
  const holds = await dispatchHoldsOf(
    ctx,
    ready.rows.map((r) => r.id),
    now,
  );
  const [arrived] = (await ctx.tx.execute(
    deliveredSql(entityId, today.from, today.to),
  )) as unknown as { n: number }[];
  const words = await dispatchWords(ctx, [
    ...left.rows.map((r) => r.id),
    ...ready.rows.map((r) => r.id),
  ]);
  const mark = (r: LaneRow, tone: HomeMarkDto['tone'], allDay = false): HomeMarkDto => ({
    ...MARK,
    id: r.id,
    opens: r.id,
    startsAt: isoOf(r.starts_at),
    tone,
    allDay,
    ...words(r),
  });
  return HomeDispatchesDto.parse({
    entityId,
    left: lane(
      'left',
      entityId,
      left.rows.map((r) => mark(r, 'done')),
      left.total,
    ),
    toLeave: lane(
      'to_leave',
      entityId,
      ready.rows.map((r) =>
        mark(
          r,
          (holds.get(r.id) ?? []).length > 0 ? 'late' : 'to_come',
          new Date(r.starts_at).getTime() < today.from.getTime(),
        ),
      ),
      ready.total,
    ),
    delivered: arrived?.n ?? 0,
  });
}

/** The ready dispatches of a company with a further condition, by when each was packed. */
export const readySql = (entityId: number, where: SQL): SQL => sql`
  select d.id, d.state_changed_at as at from dispatches d
   where d.entity_id = ${entityId} and d.state = 'ready' and ${where}`;

/** The dispatches that cannot leave: an e-way bill number is needed and none is recorded. */
export async function homeDispatchesWithoutEway(
  ctx: HomeCtx,
  rawInput: unknown = {},
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.dispatches_without_eway');
  const entityId = oneCompany(ctx);
  requireDispatches(ctx.principal);
  const set = await readSet(ctx, readySql(entityId, EWAY_MISSING), page);
  const words = await dispatchWords(
    ctx,
    set.rows.map((r) => r.id),
  );
  return waiting('dispatches_without_eway', entityId, set, words);
}

/**
 * The orders packed for the customer to collect, and what keeps each from being handed over, as its
 * own page answers this reader (`dispatchHoldsOf()`): a payment or a loan they may not know of is
 * said as something Accounts sees to, never left out, since the customer may stand at the counter.
 */
export async function homeDispatchesToCollect(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.dispatches_to_collect');
  const entityId = oneCompany(ctx);
  requireDispatches(ctx.principal);
  const ready = (await ctx.tx.execute(readySql(entityId, sql`d.kind = 'collect'`))) as unknown as {
    id: string;
    at: Date | string;
  }[];
  const holds = await dispatchHoldsOf(
    ctx,
    ready.map((r) => r.id),
    now,
  );
  const set = readList(
    ready.map((r) => ({ id: r.id, at: new Date(r.at) })),
    page,
  );
  const words = await dispatchWords(
    ctx,
    set.rows.map((r) => r.id),
  );
  return waiting(
    'dispatches_to_collect',
    entityId,
    set,
    (r) => ({ ...words(r), reason: holds.get(r.id)?.[0] ?? null }),
    { held: ready.filter((r) => (holds.get(r.id)?.length ?? 0) > 0).length },
  );
}

export function requireOrders(principal: Principal): void {
  if (!readsOrders(principal)) {
    throw new DomainError('forbidden', `${principal.roleKey} reads no purchase order`, {
      permission: 'inventory.stock.read',
      scope: 'entity',
    });
  }
}

/** The purchase orders waiting for a person's approval (`awaitingApproval`), the oldest first. */
const toApproveSql = (entityId: number): SQL => sql`
  select p.id, p.created_at as at from purchase_orders p
   where p.entity_id = ${entityId} and ${awaitingApproval}`;

interface OrderWords {
  id: string;
  number: string;
  name: string | null;
  vendor_state_code: string | null;
  place_of_supply_state_code: string;
  drafted_by: string;
  vendor_active: boolean | null;
}

/** Why an approver cannot approve a draft, the reason that names another person first. */
const WHY_NOT = [
  'po_approval_limit',
  'po_self_approval',
  'purchase_order_vendor_inactive',
  'po_lines_incomplete',
] as const satisfies readonly PurchaseOrderApprovalHold[];

interface RatedLine {
  po_id: string;
  amount: string | null;
  tax_rate_pct: string | null;
  tax_rate_id: string | null;
}

/**
 * The purchase orders to approve, for a reader of purchase orders. An order's total, worked out by
 * the tax engine as the order's sheet does, and whether the reader may approve it, which depends
 * on that total, go only to a holder of `procurement.rate.read`: for anyone else the rates are not
 * even read, and no order is theirs to approve.
 */
export async function homePurchaseOrdersToApprove(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.purchase_orders_to_approve');
  const entityId = oneCompany(ctx);
  const { principal } = ctx;
  requireOrders(principal);
  const set = await readSet(ctx, toApproveSql(entityId), page);
  const ids = set.rows.map((r) => r.id);
  const orders = await byId<OrderWords>(
    ctx,
    ids,
    (list) => sql`
      select p.id, p.po_no as number, v.name, p.vendor_state_code, p.place_of_supply_state_code,
             p.drafted_by, v.is_active as vendor_active
        from purchase_orders p left join vendors v on v.id = p.vendor_id
       where p.id = any(${list})`,
  );
  const rates = readsRates(principal);
  const lines =
    rates && ids.length > 0
      ? ((await ctx.tx.execute(sql`
          select l.po_id, r.amount::numeric(14, 2)::text as amount, l.tax_rate_pct::text as tax_rate_pct,
                 l.tax_rate_id
            from po_lines l left join po_line_rates r on r.po_line_id = l.id
           where l.po_id = any(${`{${ids.join(',')}}`}::uuid[])`)) as unknown as RatedLine[])
      : [];
  const linesOf = groupRows(lines, (l) => l.po_id);
  const approves = rates && hasGrant(principal.permissions, 'procurement.po.approve', 'entity');
  const decide = (
    o: OrderWords,
  ): { amount: string | null; mayDecide: boolean; reason: string | null } => {
    if (!rates) return { amount: null, mayDecide: false, reason: null };
    const own: TotalsLine[] = (linesOf.get(o.id) ?? []).map((l) => ({
      amount: l.amount,
      taxRatePct: l.tax_rate_pct,
      taxRateId: l.tax_rate_id,
    }));
    const totals = purchaseOrderTotals(own, {
      vendorStateCode: o.vendor_state_code,
      placeOfSupplyStateCode: o.place_of_supply_state_code,
    });
    const holds = approvalHolds(
      {
        state: 'draft',
        lineCount: own.length,
        linesComplete: totals !== null,
        grandTotalPaise: totals === null ? null : toPaise(totals.grandTotal),
        vendorActive: o.vendor_active === true,
        draftedBy: o.drafted_by,
      },
      principal,
      now,
    );
    return {
      amount: totals?.grandTotal ?? null,
      mayDecide: approves && holds.length === 0,
      // Above the limit only an Executive approves, whoever drafted it, before what the draft itself
      // still lacks; only an approver is told.
      reason: approves ? (WHY_NOT.find((h) => holds.includes(h)) ?? null) : null,
    };
  };
  return waiting('purchase_orders_to_approve', entityId, set, (r) => {
    const o = orders.get(r.id);
    return o === undefined
      ? { mayDecide: false }
      : { number: o.number, name: o.name, ...decide(o) };
  });
}

/**
 * The purchase orders past the date they were expected by the workshop's days, as the stock report
 * calls them overdue (`purchaseOrderOverdueSql`), the longest first: the vendor and the days since
 * that date, and no amount.
 */
export async function homePurchaseOrdersLate(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.purchase_orders_late');
  const entityId = oneCompany(ctx);
  requireOrders(ctx.principal);
  const set = await readSet<{ id: string; at: Date | string; days: number }>(
    ctx,
    sql`
      select p.id, (p.expected_at + 1)::timestamp at time zone 'Asia/Kolkata' as at,
             ${homeToday(now).day}::date - p.expected_at as days
        from purchase_orders p
       where p.entity_id = ${entityId} and ${purchaseOrderOverdueSql(now)}`,
    page,
  );
  const orders = await byId<{ id: string; number: string; name: string | null }>(
    ctx,
    set.rows.map((r) => r.id),
    (list) => sql`
      select p.id, p.po_no as number, v.name
        from purchase_orders p left join vendors v on v.id = p.vendor_id
       where p.id = any(${list})`,
  );
  return waiting('purchase_orders_late', entityId, set, (r) => ({
    number: orders.get(r.id)?.number ?? null,
    name: orders.get(r.id)?.name ?? null,
    days: r.days,
  }));
}
