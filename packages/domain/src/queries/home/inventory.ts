import {
  HOME_GOODS_IN_ROWS,
  HOME_LANE_MARKS_MAX,
  HomeGoodsInDto,
  type HomeMarkDto,
  type HomeWaitingDto,
} from '@shakti/contracts';
import { sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { istMidnight } from '../../projects/schedule';
import { readCountDifferences } from '../inventory/count-work';
import { COUNT_ROW_JOINS, countInState } from '../inventory/counts';
import { dispatchHoldsOf } from '../inventory/dispatch-holds';
import { receivedToday } from '../inventory/reports';
import { claimInState } from '../inventory/warranty';
import { listPurchaseWork, purchaseWorkOnly, purchaseWorkRows } from '../procurement/purchase-work';
import { dispatchWords, readySql, requireDispatches, requireOrders } from './goods';
import { MARK } from './lanes';
import {
  byId,
  homeToday,
  isoOf,
  oneCompany,
  readList,
  readSet,
  waiting,
  waitingPage,
  type HomeCtx,
} from './waiting';

// The store's part of the homes of the work (docs/runs/phase7/vs-home-work.md, points 13 and 14):
// goods coming in, dispatches that may leave now, counts to check and warranty claims at their
// supplier. Each holds the rows of the list it opens, by that list's own rule. What runs low, how
// far a count is, what goes out and what does not move are the lists' own reads, called as they
// are: `listRunningLow()`, `listCountWork()`, `listDispatchWork()` and `readInventoryHome()`.

/**
 * The purchase orders on their way from a vendor: how many, how many of them late, and the first
 * ten by the day they are due, as Buying's *Due in* lists them (`purchaseWorkRows()`); with what
 * came in today at its hour, and what is expected today. A quantity's rate is never read, so
 * whoever reads the company's orders reads this whole.
 */
export async function homeGoodsIn(ctx: HomeCtx, now: Date = new Date()): Promise<HomeGoodsInDto> {
  const entityId = oneCompany(ctx);
  requireOrders(ctx.principal);
  const { day } = homeToday(now);
  const due = purchaseWorkRows('due', day);
  const [n] = (await ctx.tx.execute(sql`
    select count(*)::int as count,
           (count(*) filter (where ${purchaseWorkOnly('late', day)}))::int as late
      from purchase_orders p
     where p.entity_id = ${entityId} and ${due}`)) as unknown as { count: number; late: number }[];
  const page = await listPurchaseWork(
    ctx,
    { entityId, view: 'due', limit: HOME_GOODS_IN_ROWS },
    now,
  );
  const today = (await ctx.tx.execute(sql`
    select t.*, count(*) over ()::int as total
      from (select r.id, r.po_id as opens, r.received_at as at, r.grn_no as number, v.name, true as came
              from goods_receipts r
              join purchase_orders p on p.id = r.po_id
              join vendors v on v.id = p.vendor_id
             where r.entity_id = ${entityId} and r.state = 'posted' and ${receivedToday(now)}
            union all
            select p.id, p.id, null, p.po_no, v.name, false
              from purchase_orders p join vendors v on v.id = p.vendor_id
             where p.entity_id = ${entityId} and ${due} and p.expected_at = ${day}::date) t
     order by t.came, t.at, t.name, t.id
     limit ${HOME_LANE_MARKS_MAX}`)) as unknown as {
    id: string;
    opens: string;
    at: Date | string | null;
    number: string;
    name: string;
    came: boolean;
    total: number;
  }[];
  return HomeGoodsInDto.parse({
    entityId,
    count: n?.count ?? 0,
    late: n?.late ?? 0,
    rows: page.items.map((r) => ({
      id: r.id,
      poNo: r.poNo,
      vendorName: r.vendorName,
      hubName: r.hubName,
      firstItem: r.firstItem,
      moreItems: r.moreItems,
      expectedAt: r.expectedAt,
      daysLate: r.daysLate,
    })),
    today: today.map((r): HomeMarkDto => ({
      ...MARK,
      id: r.id,
      opens: r.opens,
      startsAt: r.at === null ? istMidnight(day).toISOString() : isoOf(r.at),
      allDay: !r.came,
      tone: r.came ? 'done' : 'to_come',
      number: r.number,
      name: r.name,
    })),
    more: (today[0]?.total ?? 0) - today.length,
  });
}

/**
 * The dispatches that may leave now: ready, with nothing that holds them, as the dispatch's own
 * page answers whoever sends it (`dispatchHoldsOf()`), the first packed first. For whoever sends
 * them alone: a reader of the stock is not told of every hold, so for them more would seem free.
 */
export async function homeDispatchesToSend(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.dispatches_to_send');
  const entityId = oneCompany(ctx);
  requireDispatches(ctx.principal);
  checkPermission(ctx.principal, 'inventory.dispatch.write', 'entity');
  const ready = (await ctx.tx.execute(readySql(entityId, sql`true`))) as unknown as {
    id: string;
    at: Date | string;
  }[];
  const holds = await dispatchHoldsOf(
    ctx,
    ready.map((r) => r.id),
    now,
  );
  const set = readList(
    ready
      .filter((r) => holds.get(r.id)?.length === 0)
      .map((r) => ({ id: r.id, at: new Date(r.at) })),
    page,
  );
  const words = await dispatchWords(
    ctx,
    set.rows.map((r) => r.id),
  );
  return waiting('dispatches_to_send', entityId, set, (r) => ({ ...words(r), mayDecide: true }));
}

/**
 * The stock counts that wait for their check, the first sent first (`inventory.stock.adjust`, who
 * alone reviews a count), each with how many of its items differ. Whoever counts is refused, so
 * nothing here tells a counter what the records expect.
 */
export async function homeCountsToCheck(
  ctx: HomeCtx,
  rawInput: unknown = {},
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.counts_to_check');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'inventory.stock.adjust', 'entity');
  const set = await readSet(
    ctx,
    sql`select c.id, coalesce(c.submitted_at, c.started_at) as at from stock_counts c
         where c.entity_id = ${entityId} and ${countInState('review')}`,
    page,
  );
  const ids = set.rows.map((r) => r.id);
  const hubs = await byId<{ id: string; name: string | null }>(
    ctx,
    ids,
    (list) => sql`
      select c.id, w.name from stock_counts c ${COUNT_ROW_JOINS} where c.id = any(${list})`,
  );
  const differ =
    ids.length === 0 ? [] : (await readCountDifferences(ctx, { countIds: ids })).counts;
  return waiting('counts_to_check', entityId, set, (r) => ({
    name: hubs.get(r.id)?.name ?? null,
    differ: differ.find((c) => c.countId === r.id)?.itemsDiffer ?? null,
  }));
}

/**
 * The warranty claims that wait for a supplier's answer, the first sent back first, for whoever
 * reads the company's stock: the rows of the claims list in that state (`claimInState()`).
 */
export async function homeClaimsAtSupplier(
  ctx: HomeCtx,
  rawInput: unknown = {},
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.claims_at_supplier');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'inventory.stock.read', 'entity');
  const set = await readSet(
    ctx,
    sql`select c.id, c.state_changed_at as at from warranty_claims c
         where c.entity_id = ${entityId} and ${claimInState('rma_raised')}`,
    page,
  );
  const claims = await byId<{ id: string; number: string; name: string | null }>(
    ctx,
    set.rows.map((r) => r.id),
    (list) => sql`
      select c.id, c.claim_no as number, coalesce(v.name, i.name) as name
        from warranty_claims c
        left join vendors v on v.id = c.vendor_id
        left join items i on i.id = c.item_id
       where c.id = any(${list})`,
  );
  return waiting('claims_at_supplier', entityId, set, (r) => ({
    number: claims.get(r.id)?.number ?? null,
    name: claims.get(r.id)?.name ?? null,
  }));
}
