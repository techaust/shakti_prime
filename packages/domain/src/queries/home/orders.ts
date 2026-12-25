import {
  hasGrant,
  HomeOrdersByDayDto,
  type HomeOrdersOnDayDto,
  type HomeWaitingDto,
} from '@shakti/contracts';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { moneyFromPaise, toPaise } from '../../money/paise';
import { creditStanding, type CreditPosition } from '../../sales/credit-check';
import { periodBounds, periodStartOn } from '../../sales/targets';
import { countUnpriced } from '../pricing/list-prices';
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

/** The orders held for credit, with why and the order's total. */
const heldSql = (entityId: number): SQL => sql`
  select so.id, so.credit_held_at as at, so.account_id, so.credit_hold_reason as reason,
         so.grand_total::numeric(14, 2)::text as amount
    from sales_orders so
   where so.entity_id = ${entityId} and ${HELD_FOR_CREDIT}`;

interface HeldRow {
  id: string;
  account_id: string;
  amount: string;
  reason: string;
}

interface Position {
  id: string;
  credit_limit: string | null;
  credit_days: number | null;
  outstanding: string;
  confirmed_unpaid: string;
  oldest_unpaid_invoice_date: string | null;
}

/**
 * How far each held order takes its dealer over the limit, by `creditStanding()` over the position
 * the confirmation itself reads (`app.dealer_credit_position()`, which asks `sales.credit.write`);
 * nothing for a dealer with no limit, or held for an old invoice alone.
 */
async function overLimits(ctx: HomeCtx, entityId: number, held: readonly HeldRow[], now: Date) {
  const out = new Map<string, string>();
  if (held.length === 0 || !hasGrant(ctx.principal.permissions, 'sales.credit.write', 'entity')) {
    return out;
  }
  const positions = (await ctx.tx.execute(sql`
    select so.id, p.credit_limit::numeric(14, 2)::text as credit_limit, p.credit_days,
           p.outstanding::numeric(14, 2)::text as outstanding,
           p.confirmed_unpaid::numeric(14, 2)::text as confirmed_unpaid,
           p.oldest_unpaid_invoice_date::text as oldest_unpaid_invoice_date
      from sales_orders so
      cross join lateral app.dealer_credit_position(${entityId}::smallint, so.account_id, so.id) p
     where so.id = any(${`{${held.map((h) => h.id).join(',')}}`}::uuid[])`)) as unknown as Position[];
  for (const p of positions) {
    const order = held.find((h) => h.id === p.id);
    if (order === undefined || p.credit_limit === null) continue;
    const position: CreditPosition = {
      creditLimit: p.credit_limit,
      creditDays: p.credit_days,
      outstanding: p.outstanding,
      confirmedUnpaid: p.confirmed_unpaid,
      oldestUnpaidInvoiceDate: p.oldest_unpaid_invoice_date,
    };
    const standing = creditStanding(position, order.amount, now);
    if (standing.overLimit) {
      out.set(p.id, moneyFromPaise(toPaise(standing.exposure) - toPaise(p.credit_limit)));
    }
  }
  return out;
}

/**
 * The orders held for credit (`HELD_FOR_CREDIT`), the longest held first, with why and the order's
 * total, for who reads the company's leads and customers. How far each goes over the dealer's
 * limit is answered only to a holder of `sales.credit.write`.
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
  const set = await readSet<HeldRow & { at: Date | string }>(ctx, heldSql(entityId), page);
  const words = await orderWords(
    ctx,
    set.rows.map((r) => r.id),
  );
  const over = await overLimits(ctx, entityId, set.rows, now);
  return waiting('orders_held', entityId, set, (r) => ({
    ...words(r),
    amount: r.amount,
    reason: r.reason,
    overBy: over.get(r.id) ?? null,
  }));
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
 * have items or kits without a price, each counted by Price Master's own `countUnpriced`, the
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
    select pl.id, pl.created_at as at, t.name, pl.version, pl.entity_id is null as shared
      from price_lists pl
      join price_tiers t on t.id = pl.tier_id
     where pl.archived_at is null and (pl.effective_to is null or pl.effective_to > ${day}::date)
       and (pl.approved_at is null or pl.effective_from > ${day}::date)`)) as unknown as {
    id: string;
    at: Date | string;
    name: string;
    version: number;
    shared: boolean;
  }[];
  const short = [];
  for (const l of lists) {
    const { items, kits } = await countUnpriced(ctx, { priceListId: l.id });
    if (items + kits > 0) short.push({ ...l, at: new Date(l.at), missing: items + kits });
  }
  return waiting(
    'price_lists_unpriced',
    entityId,
    readList(short, page),
    (l) => ({ name: l.name, number: String(l.version), missing: l.missing }),
    { shared: short.filter((l) => l.shared).length },
  );
}
