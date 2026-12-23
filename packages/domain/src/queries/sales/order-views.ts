import {
  hasGrant,
  ListOrderViewInput,
  ORDER_VIEWS,
  OrderViewPageDto,
  OrderViewRowDto,
  type OrderView,
  type OrderViewCountsDto,
  type Principal,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import { checkPermission, checkPerson } from '../../command/run-command';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import { HELD_FOR_CREDIT } from '../home/home';
import {
  afterCursor,
  keysetOrder,
  mergeParts,
  nextCursor,
  orderTerms,
  sortText,
  type SortKeys,
} from '../keyset-sort';
import { parseQueryInput } from '../parse-input';
import { SALES_SEARCH_CAP } from './customer-matches';
import {
  addCounts,
  matchesCapped,
  salesMatches,
  viewFilters,
  type SalesMatches,
} from './view-parts';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;
type Filter = z.output<typeof ListOrderViewInput>;

/** Aliased, since the rule Home counts the held orders by is written over `so`. */
const so = alias(schema.salesOrders, 'so');

const SORT_KEYS: SortKeys<'created'> = {
  created: { expr: so.createdAt, type: 'timestamptz', nullable: false },
};
const newestFirst = () =>
  keysetOrder(SORT_KEYS, so.id, undefined, { column: 'created', direction: 'desc' });

/** The order's payment before dispatch or its loan stops it, as the dispatch gate asks them. */
const PAYMENT_WAITS = sql`app.order_dispatch_payment_gate(so.id) = 'open'`;
/**
 * The loan's gate is asked only of an order with a loan, which few have: the caller reads the loans
 * of every customer they read, and an order without one waits for none.
 */
const LOAN_WAITS = sql`(exists (select 1 from customer_loans cl where cl.sales_order_id = so.id)
  and coalesce(app.order_loan_gate(so.id) ->> 'dispatch', 'pending') = 'pending')`;
const STOCK_WAITS = sql`exists (select 1 from sales_order_lines l
                                 where l.sales_order_id = so.id and l.qty_backordered > 0)`;
const READY_WAITS = sql`exists (select 1 from dispatches d
                                 where d.sales_order_id = so.id and d.state = 'ready')`;
/** The states with goods still to send. */
const SENDING = sql`so.state in ('confirmed', 'partially_dispatched')`;

/**
 * Whether `app.order_dispatch_payment_gate()` answers the caller: it refuses whoever neither sends
 * goods nor reads payments, and their view says nothing of payments.
 */
function paymentsKnown(principal: Principal): boolean {
  return (
    hasGrant(principal.permissions, 'finance.read', 'own') ||
    hasGrant(principal.permissions, 'inventory.dispatch.write', 'entity')
  );
}

/** An order a person must move on; the look-ups by key go before the gates, which cost the most. */
function needsAttention(payments: boolean): SQL {
  const stops = [STOCK_WAITS, READY_WAITS, ...(payments ? [PAYMENT_WAITS] : []), LOAN_WAITS];
  return sql`(so.state = 'draft' or (${SENDING} and (${sql.join(stops, sql` or `)})))`;
}

/** What each view holds, over the alias `so`; the list and the counts read the same lines. */
function viewWhere(view: OrderView, payments: boolean): SQL {
  switch (view) {
    case 'attention':
      return needsAttention(payments);
    case 'on_the_way':
      return sql`(${SENDING} and not ${needsAttention(payments)})`;
    case 'delivered':
      return sql`so.state in ('dispatched', 'invoiced', 'closed')`;
    case 'all':
      return sql`true`;
  }
}

function filtersWhere(ctx: Pick<Ctx, 'entityIds'>, input: Filter, matches: SalesMatches | null) {
  return and(
    viewFilters(sql`so`, ctx, input, matches),
    input.state === undefined ? undefined : sql`so.state = ${input.state}`,
    input.heldForCredit === true ? sql`(${HELD_FOR_CREDIT})` : undefined,
  );
}

/**
 * The query of one page of a view, unexecuted, so its plan can be read
 * (`tests/spike/orders-explain.ts`). An order of a quote is read with its lead and a dealer's own
 * with the dealer (RLS). What each waits for and the names are looked up by key for the rows of the
 * page alone, after the limit.
 */
export function orderViewQuery(ctx: Ctx, input: Filter, matches: SalesMatches | null) {
  const payments = paymentsKnown(ctx.principal);
  const order = newestFirst();
  return ctx.tx
    .select({
      id: so.id,
      entityId: so.entityId,
      soNo: so.soNo,
      customerName: sql<string>`(select a.name from accounts a where a.id = so.account_id)`,
      state: so.state,
      wait: sql<string | null>`case
        when so.state = 'draft' then
          case when so.credit_held_at is not null then 'credit' else 'confirmation' end
        when ${SENDING} then case
          ${payments ? sql`when ${PAYMENT_WAITS} then 'payment'` : sql``}
          when ${LOAN_WAITS} then 'loan'
          when ${STOCK_WAITS} then 'stock'
          when ${READY_WAITS} then 'ready' end
        end`,
      heldAt: so.creditHeldAt,
      stateChangedAt: so.stateChangedAt,
      confirmedAt: so.confirmedAt,
      readyAt: sql<Date | string | null>`(select min(d.state_changed_at) from dispatches d
                                           where d.sales_order_id = so.id and d.state = 'ready')`,
      madeByName: sql<
        string | null
      >`(select p.display_name from principals p where p.id = so.created_by)`,
      grandTotal: so.grandTotal,
      createdAt: so.createdAt,
      sortValue: sortText(order),
    })
    .from(so)
    .where(
      and(
        filtersWhere(ctx, input, matches),
        viewWhere(input.view, payments),
        afterCursor(order, input.cursor),
      ),
    )
    .orderBy(...orderTerms(order))
    .limit(input.limit + 1);
}

/** The counts of the four views under the same filters, in one pass over the caller's orders. */
export function orderViewCountsQuery(
  ctx: Pick<Ctx, 'entityIds' | 'principal'>,
  input: Filter,
  matches: SalesMatches | null,
): SQL {
  // Each order is asked once whether it needs attention; what is left of those to send is on the way.
  return sql`
    select count(*) filter (where x.attention)::int as attention,
           count(*) filter (where x.sending and not x.attention)::int as on_the_way,
           count(*) filter (where x.delivered)::int as delivered,
           count(*)::int as "all"
      from (select ${SENDING} as sending, ${viewWhere('delivered', false)} as delivered,
                   ${needsAttention(paymentsKnown(ctx.principal))} as attention
              from sales_orders so
             where ${filtersWhere(ctx, input, matches)}
            offset 0) x`;
}

type OrderRow = Awaited<ReturnType<typeof orderViewQuery>>[number];

/** Since when the order waits, by the column that keeps it (`OrderViewRowDto.since`). */
function sinceOf(row: OrderRow): Date | string | null {
  switch (row.wait) {
    case null:
      return null;
    case 'credit':
      return row.heldAt;
    case 'confirmation':
      return row.stateChangedAt;
    case 'ready':
      return row.readyAt;
    default:
      return row.confirmedAt;
  }
}

function toViewRow(row: OrderRow): OrderViewRowDto {
  const since = sinceOf(row);
  return OrderViewRowDto.parse({
    id: row.id,
    entityId: row.entityId,
    soNo: row.soNo,
    customerName: row.customerName,
    state: row.state,
    wait: row.wait,
    since: since === null ? null : new Date(since).toISOString(),
    madeByName: row.madeByName,
    grandTotal: row.grandTotal,
    createdAt: row.createdAt.toISOString(),
  });
}

/** One request context's page after the cursor and, with the first page, its counts. */
async function readView(ctx: Ctx, input: Filter) {
  checkOrderViews(ctx.principal);
  const matches =
    input.q === undefined
      ? null
      : await salesMatches(
          ctx,
          input.q,
          sql`app.order_search_ids(${input.q}, null, ${SALES_SEARCH_CAP})`,
        );
  const rows = await orderViewQuery(ctx, input, matches);
  const [counts] =
    input.cursor === undefined
      ? ((await ctx.tx.execute(
          orderViewCountsQuery(ctx, input, matches),
        )) as unknown as OrderViewCountsDto[])
      : [];
  return {
    rows: rows
      .slice(0, input.limit)
      .map((row) => ({ row, place: { value: row.sortValue, id: row.id } })),
    more: rows.length > input.limit,
    counts: counts ?? null,
    capped: matchesCapped(matches),
  };
}

/**
 * Who the views answer, amounts included: a person who reads leads, or their own or their team's
 * customers. Whoever reads every customer and no lead reads no order's amounts (SECURITY §3.2), so
 * they are refused here.
 */
function checkOrderViews(principal: Principal): void {
  checkPerson(principal, 'sales.order.views');
  if (hasGrant(principal.permissions, 'crm.lead.read', 'own')) return;
  checkPermission(principal, 'crm.account.read', 'own');
  if (hasGrant(principal.permissions, 'crm.account.read', 'entity')) {
    checkPermission(principal, 'crm.lead.read', 'own');
  }
}

/**
 * The orders of a view for `/orders`: by default the ones that need attention, the newest first,
 * each with what it waits for and since when. A team reader's page of several companies is read
 * company by company (`readAcrossCompanies()`), its counts added and its rows merged.
 */
export async function listOrderView(
  principal: Principal,
  read: CompanyRead,
  rawInput: unknown,
): Promise<OrderViewPageDto> {
  const input = parseQueryInput(ListOrderViewInput, rawInput, 'sales.order.views');
  const parts = await readAcrossCompanies(
    principal,
    ['crm.lead.read', 'crm.account.read'],
    input.entityId,
    read,
    (ctx) => readView(ctx, input),
  );
  const order = newestFirst();
  const { rows, more } = mergeParts(order, parts, input.limit);
  return OrderViewPageDto.parse({
    items: rows.map(({ row }) => toViewRow(row)),
    nextCursor: nextCursor(order, more, rows.at(-1)?.place),
    searchCapped: parts.some((p) => p.capped),
    counts:
      input.cursor === undefined
        ? addCounts(
            ORDER_VIEWS,
            parts.map((p) => p.counts),
          )
        : null,
    paymentsKnown: paymentsKnown(principal),
  });
}
