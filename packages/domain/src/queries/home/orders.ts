import {
  hasGrant,
  HomeOrdersByDayDto,
  type HomeOrdersOnDayDto,
  type HomeWaitingDto,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { moneyFromPaise, toPaise } from '../../money/paise';
import { creditCheck, creditStanding } from '../../sales/credit-check';
import { periodBounds, periodStartOn } from '../../sales/targets';
import { NOT_PRICED_ON_LIST } from '../pricing/price-overview';
import { decidesRelease } from '../sales/order-credit';
import { orderWords } from './converter';
import { HELD_FOR_CREDIT } from './home';
import {
  at,
  homeToday,
  oneCompany,
  readList,
  readSet,
  waiting,
  waitingPage,
  type HomeCtx,
} from './waiting';

// The Executive's part of Home's day about orders and prices: orders held for credit, orders by day
// this month and last, and price lists not yet live with items without a price.

/** The orders held for credit, with the order's total. */
const heldSql = (entityId: number): SQL => sql`
  select so.id, so.credit_held_at as at, so.account_id,
         so.grand_total::numeric(14, 2)::text as amount
    from sales_orders so
   where so.entity_id = ${entityId} and ${HELD_FOR_CREDIT}`;

interface HeldRow {
  id: string;
  account_id: string;
  amount: string;
}

interface Position {
  id: string;
  creditLimit: string | null;
  creditDays: number | null;
  outstanding: string;
  confirmedUnpaid: string;
  oldestUnpaidInvoiceDate: string | null;
  oldestUnpaidInvoiceNo: string | null;
}

/** How a held order stands today: why it would be held, or null when it can be confirmed. */
interface HeldNow {
  reason: string | null;
  overBy: string | null;
}

/**
 * Each held order by the check its confirmation runs, over the position the confirmation itself
 * reads (`app.dealer_credit_position()`), for whoever that position answers of every order of the
 * company: who enters the dealers' credit, confirms its orders or decides a release. To anybody
 * else an order is held and no more is known.
 */
async function heldNow(
  ctx: HomeCtx,
  entityId: number,
  held: readonly HeldRow[],
  now: Date,
): Promise<ReadonlyMap<string, HeldNow>> {
  const out = new Map<string, HeldNow>();
  const { permissions } = ctx.principal;
  const answered =
    hasGrant(permissions, 'sales.credit.write', 'entity') ||
    hasGrant(permissions, 'sales.order.confirm', 'entity') ||
    decidesRelease(ctx.principal);
  if (held.length === 0 || !answered) return out;
  const positions = (await ctx.tx.execute(sql`
    select so.id, p.credit_limit::numeric(14, 2)::text as "creditLimit",
           p.credit_days as "creditDays", p.outstanding::numeric(14, 2)::text as "outstanding",
           p.confirmed_unpaid::numeric(14, 2)::text as "confirmedUnpaid",
           p.oldest_unpaid_invoice_date::text as "oldestUnpaidInvoiceDate",
           p.oldest_unpaid_invoice_no as "oldestUnpaidInvoiceNo"
      from sales_orders so
      cross join lateral app.dealer_credit_position(${entityId}::smallint, so.account_id, so.id) p
     where so.id = any(${`{${held.map((h) => h.id).join(',')}}`}::uuid[])`)) as unknown as Position[];
  const amounts = new Map(held.map((h) => [h.id, h.amount]));
  for (const { id, ...position } of positions) {
    const orderValue = amounts.get(id);
    if (orderValue === undefined) continue;
    const checked = creditCheck({ ...position, accountType: 'dealer', orderValue }, null, now);
    const { exposure, overLimit } = creditStanding(position, orderValue, now);
    out.set(id, {
      reason: checked.blocked ? checked.failure.reason : null,
      overBy:
        overLimit && position.creditLimit !== null
          ? moneyFromPaise(toPaise(exposure) - toPaise(position.creditLimit))
          : null,
    });
  }
  return out;
}

/**
 * The orders held for credit (`HELD_FOR_CREDIT`), the longest held first, with the order's total,
 * for who reads the company's leads and customers. Each stands as it does today: one whose dealer's
 * credit is in order by now can be confirmed (`ready`). Why another is held, and how far it goes
 * over the limit, is told only to whoever may read the dealer's credit or decides a release
 * (`holdToday()`, docs/07-security.md §4); to everybody else it waits.
 */
export async function homeHeldOrders(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.orders_held');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'crm.lead.read', 'entity');
  checkPermission(ctx.principal, 'crm.account.read', 'entity');
  const { permissions } = ctx.principal;
  const toldWhy =
    decidesRelease(ctx.principal) || hasGrant(permissions, 'sales.order.create', 'entity');
  const set = await readSet<HeldRow & { at: Date | string }>(ctx, heldSql(entityId), page);
  const words = await orderWords(
    ctx,
    set.rows.map((r) => r.id),
  );
  const today = await heldNow(ctx, entityId, set.rows, now);
  return waiting('orders_held', entityId, set, (r) => {
    const stands = today.get(r.id);
    const ready = stands !== undefined && stands.reason === null;
    return {
      ...words(r),
      amount: r.amount,
      ready,
      ...(toldWhy && stands !== undefined ? stands : {}),
    };
  });
}

/** Orders confirmed and not cancelled between two times, by their day in India. */
const ordersByDaySql = (entityId: number, from: Date, to: Date): SQL => sql`
  select (so.confirmed_at at time zone 'Asia/Kolkata')::date::text as day,
         count(*)::int as orders, sum(so.grand_total)::numeric(14, 2)::text as value
    from sales_orders so
   where so.entity_id = ${entityId} and so.state <> 'cancelled'
     and so.confirmed_at >= ${at(from)} and so.confirmed_at < ${at(to)}
   group by 1 order by 1`;

/**
 * Orders confirmed by day, this month and last (`crm.lead.read` for the company), and each month's
 * sum up to the same day of the month, added in paise. Selling values only, as `homeSales`.
 */
export async function homeOrdersByDay(
  ctx: HomeCtx,
  now: Date = new Date(),
): Promise<HomeOrdersByDayDto> {
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'crm.lead.read', 'entity');
  const month = periodStartOn('month', now);
  const { from } = periodBounds('month', month);
  const lastMonth = periodStartOn('month', new Date(from.getTime() - 1));
  const today = homeToday(now);
  const rows = (await ctx.tx.execute(
    ordersByDaySql(entityId, periodBounds('month', lastMonth).from, today.to),
  )) as unknown as { day: string; orders: number; value: string }[];
  const days = (of: string): HomeOrdersOnDayDto[] =>
    rows
      .filter((r) => r.day.slice(0, 7) === of.slice(0, 7))
      .map((r) => ({ day: Number(r.day.slice(8)), orders: r.orders, value: r.value }));
  const dayOfMonth = Number(today.day.slice(8));
  const toDate = (list: readonly HomeOrdersOnDayDto[]) => {
    const upTo = list.filter((d) => d.day <= dayOfMonth);
    return {
      orders: upTo.reduce((n, d) => n + d.orders, 0),
      value: moneyFromPaise(upTo.reduce((n, d) => n + toPaise(d.value), 0n)),
    };
  };
  const [thisMonthDays, lastMonthDays] = [days(month), days(lastMonth)];
  return HomeOrdersByDayDto.parse({
    entityId,
    month,
    lastMonth,
    today: dayOfMonth,
    thisMonthDays,
    lastMonthDays,
    toDate: { thisMonth: toDate(thisMonthDays), lastMonth: toDate(lastMonthDays) },
  });
}

/**
 * The price lists not yet live (`priceListState`: a draft, or approved to start later) that still
 * have items or kits without a price, counted as Price lists counts them (`NOT_PRICED_ON_LIST`), the
 * oldest first (`pricing.read`). The group's own lists answer in every company: `shared` says how
 * many they are, so the page counts and shows each once. There are a few lists a tier, never a page of them.
 */
export async function homeUnpricedLists(
  ctx: HomeCtx,
  rawInput: unknown = {},
  now: Date = new Date(),
): Promise<HomeWaitingDto> {
  const page = waitingPage(rawInput, 'home.price_lists_unpriced');
  const entityId = oneCompany(ctx);
  checkPermission(ctx.principal, 'pricing.read', 'entity');
  const { day } = homeToday(now);
  const lists = (await ctx.tx.execute(sql`
    select l.id, l.created_at as at, t.name, l.version, l.entity_id is null as shared,
           ${NOT_PRICED_ON_LIST} as missing
      from price_lists l
      join price_tiers t on t.id = l.tier_id
     where (select app.require_price_reader())
       and l.archived_at is null and (l.effective_to is null or l.effective_to > ${day}::date)
       and (l.approved_at is null or l.effective_from > ${day}::date)`)) as unknown as {
    id: string;
    at: Date | string;
    name: string;
    version: number;
    shared: boolean;
    missing: number;
  }[];
  const short = lists.filter((l) => l.missing > 0).map((l) => ({ ...l, at: new Date(l.at) }));
  return waiting(
    'price_lists_unpriced',
    entityId,
    readList(short, page),
    (l) => ({ name: l.name, number: String(l.version), missing: l.missing }),
    { shared: short.filter((l) => l.shared).length },
  );
}
