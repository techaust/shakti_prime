import {
  IdSchema,
  ListOrderViewInput,
  ORDER_VIEWS,
  OrderViewPageDto,
  OrderViewPageWithoutPricesDto,
  OrderViewRowDto,
  SalesOrderRefInput,
  type OrderView,
  type OrderViewCountsDto,
  type OrderWaitDto,
  type Principal,
} from '@shakti/contracts';
import { schema, type RequestContext } from '@shakti/db';
import { and, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { readAcrossCompanies, type CompanyRead } from '../across-companies';
import { CursorTimeSchema, cursorTime, microsecondText } from '../cursor-time';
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
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { customerMatches, SALES_SEARCH_CAP, uuidList } from './customer-matches';
import { checkDispatcher, checkOrderReader, requireOrder } from './order-readers';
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

/**
 * The order's payment before dispatch stops it, as the dispatch gate asks it: whoever reads the order
 * is told yes or no, never how much.
 */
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

/** An order a person must move on; the look-ups by key go before the gates, which cost the most. */
const NEEDS_ATTENTION = sql`(so.state = 'draft' or (${SENDING}
  and (${STOCK_WAITS} or ${READY_WAITS} or ${PAYMENT_WAITS} or ${LOAN_WAITS})))`;

/** What an order waits for, the first that holds: null while it waits for nothing. */
const FIRST_WAIT = sql<string | null>`case
        when so.state = 'draft' then
          case when so.credit_held_at is not null then 'credit' else 'confirmation' end
        when ${SENDING} then case
          when ${PAYMENT_WAITS} then 'payment'
          when ${LOAN_WAITS} then 'loan'
          when ${STOCK_WAITS} then 'stock'
          when ${READY_WAITS} then 'ready' end
        end`;

/** What each view holds, over the alias `so`; the list and the counts read the same lines. */
function viewWhere(view: OrderView): SQL {
  switch (view) {
    case 'attention':
      return NEEDS_ATTENTION;
    case 'on_the_way':
      return sql`(${SENDING} and not ${NEEDS_ATTENTION})`;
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
  const order = newestFirst();
  return ctx.tx
    .select({
      id: so.id,
      entityId: so.entityId,
      soNo: so.soNo,
      customerName: sql<string>`(select a.name from accounts a where a.id = so.account_id)`,
      state: so.state,
      wait: FIRST_WAIT,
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
        viewWhere(input.view),
        afterCursor(order, input.cursor),
      ),
    )
    .orderBy(...orderTerms(order))
    .limit(input.limit + 1);
}

/** Which views the list offers a filter on: a hold on what needs attention and on all, a state on all. */
const HAS_FILTER: Record<OrderView, (input: Filter) => boolean> = {
  attention: (input) => input.heldForCredit === true && input.state === undefined,
  on_the_way: () => false,
  delivered: () => false,
  all: () => true,
};

/** What a view lists of what was asked: a filter it does not offer is as if it were not there. */
const offered = (input: Filter): Filter =>
  HAS_FILTER[input.view](input) ? input : { ...input, state: undefined, heldForCredit: undefined };

/**
 * The counts beside the views, each of the list its tab opens: under the filter where that view
 * offers it, and of the whole view where it does not. `count` reads the four under one filter.
 */
async function countsOfTabs(
  input: Filter,
  count: (input: Filter) => Promise<OrderViewCountsDto | undefined>,
): Promise<OrderViewCountsDto | null> {
  const filtered = await count(input);
  if (filtered === undefined) return null;
  if (input.state === undefined && input.heldForCredit !== true) return filtered;
  const whole = await count({ ...input, state: undefined, heldForCredit: undefined });
  if (whole === undefined) return null;
  const of = (view: OrderView) => (HAS_FILTER[view](input) ? filtered : whole)[view];
  return {
    attention: of('attention'),
    on_the_way: of('on_the_way'),
    delivered: of('delivered'),
    all: of('all'),
  };
}

/** The counts of the four views under the same filters, in one pass over the caller's orders. */
export function orderViewCountsQuery(
  ctx: Pick<Ctx, 'entityIds'>,
  input: Filter,
  matches: SalesMatches | null,
): SQL {
  // Each order is asked once whether it needs attention; what is left of those to send is on the way.
  return sql`
    select count(*) filter (where x.attention)::int as attention,
           count(*) filter (where x.sending and not x.attention)::int as on_the_way,
           count(*) filter (where x.delivered)::int as delivered,
           count(*)::int as "all"
      from (select ${SENDING} as sending, ${viewWhere('delivered')} as delivered,
                   ${NEEDS_ATTENTION} as attention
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

/**
 * What one order waits for and since when, for its own page: the row the lists show of it, by the
 * same rule, for whoever reads the order.
 */
export async function readOrderWait(ctx: Ctx, rawInput: unknown): Promise<OrderWaitDto> {
  const query = 'sales.order.wait';
  const input = parseQueryInput(SalesOrderRefInput, rawInput, query);
  checkOrderReader(ctx.principal, query);
  await requireOrder(ctx, input);
  const one = { ...ListOrderViewInput.parse({ view: 'all', limit: 1 }), entityId: input.entityId };
  const [row] = await orderViewQuery(ctx, one, { accounts: [], numbers: [input.orderId] });
  // An order whose customer the caller no longer reads is not listed: its page says so, and never
  // that nothing stops it.
  if (row === undefined) return { wait: null, since: null, known: false };
  const { wait, since } = toViewRow(row);
  return { wait, since, known: true };
}

/** One request context's page after the cursor and, with the first page, its counts. */
async function readView(ctx: Ctx, input: Filter) {
  checkOrderReader(ctx.principal, 'sales.order.views');
  const matches =
    input.q === undefined
      ? null
      : await salesMatches(
          ctx,
          input.q,
          sql`app.order_search_ids(${input.q}, null, ${SALES_SEARCH_CAP})`,
        );
  const rows = await orderViewQuery(ctx, offered(input), matches);
  const counts =
    input.cursor === undefined
      ? await countsOfTabs(input, async (under) => {
          const [row] = (await ctx.tx.execute(
            orderViewCountsQuery(ctx, under, matches),
          )) as unknown as OrderViewCountsDto[];
          return row;
        })
      : null;
  return {
    rows: rows
      .slice(0, input.limit)
      .map((row) => ({ row, place: { value: row.sortValue, id: row.id } })),
    more: rows.length > input.limit,
    counts,
    capped: matchesCapped(matches),
  };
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
  });
}

interface RowWithoutPrices {
  id: string;
  entityId: number;
  soNo: string;
  state: string;
  customerName: string;
  wait: string | null;
  since: Date | string | null;
  createdAt: Date | string;
  sortValue: string;
}

/** The filters of the two definers below, in their order after the view. */
const filtersWithoutPrices = (input: Filter, accounts: readonly string[] | null) => sql`
  ${input.entityId ?? null}::smallint, ${input.state ?? null}::text,
  ${input.heldForCredit === true}::boolean, ${accounts === null ? sql`null` : uuidList(accounts)},
  ${input.q ?? null}::text`;

/** One page of a view for a dispatcher, unexecuted, so its plan can be read (`spike:orders`). */
export function orderViewWithoutPricesQuery(
  input: Filter,
  accounts: readonly string[] | null,
): SQL {
  const after =
    input.cursor === undefined
      ? undefined
      : decodeCursor(z.object({ at: CursorTimeSchema, id: IdSchema }).strict(), input.cursor);
  return sql`
    select v.order_id as id, v.entity_id as "entityId", v.so_no as "soNo", v.state,
           v.customer_name as "customerName", v.wait, v.since, v.created_at as "createdAt",
           ${microsecondText(sql`v.created_at`)} as "sortValue"
      from app.order_view_without_prices(
             ${input.view}::text, ${filtersWithoutPrices(input, accounts)},
             ${after === undefined ? sql`null` : cursorTime(after.at)}, ${after?.id ?? null}::uuid,
             ${input.limit + 1}::integer) v
     order by v.created_at desc, v.order_id desc`;
}

/** The counts of the views for a dispatcher, unexecuted. */
export const orderViewCountsWithoutPricesQuery = (
  input: Filter,
  accounts: readonly string[] | null,
): SQL => sql`
  select c.attention, c.on_the_way, c.delivered, c.all_orders as "all"
    from app.order_view_counts_without_prices(${filtersWithoutPrices(input, accounts)}) c`;

/**
 * The same views for whoever sends the goods and does not read every order in full
 * (`seesOrdersWithoutPrices()`): every order of their companies, by the same waits, with no total and
 * nothing one could be worked out from. The rows and the counts come from definers beside
 * `app.orders_without_prices()`. The search takes a customer they may read, or part of a number.
 */
export async function listOrderViewWithoutPrices(
  ctx: Ctx,
  rawInput: unknown,
): Promise<OrderViewPageWithoutPricesDto> {
  const query = 'sales.order.views_without_prices';
  const input = parseQueryInput(ListOrderViewInput.omit({ madeBy: true }), rawInput, query);
  checkDispatcher(ctx, query, input.entityId);
  const accounts = input.q === undefined ? null : await customerMatches(ctx, input.q);
  const rows = (await ctx.tx.execute(
    orderViewWithoutPricesQuery(offered(input), accounts),
  )) as unknown as RowWithoutPrices[];
  const counts =
    input.cursor === undefined
      ? await countsOfTabs(input, async (under) => {
          const [row] = (await ctx.tx.execute(
            orderViewCountsWithoutPricesQuery(under, accounts),
          )) as unknown as OrderViewCountsDto[];
          return row;
        })
      : null;
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return OrderViewPageWithoutPricesDto.parse({
    items: page.map((row) => ({
      id: row.id,
      entityId: row.entityId,
      soNo: row.soNo,
      state: row.state,
      customerName: row.customerName,
      wait: row.wait,
      since: row.since === null ? null : new Date(row.since).toISOString(),
      createdAt: new Date(row.createdAt).toISOString(),
    })),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({ at: last.sortValue, id: last.id })
        : null,
    searchCapped: accounts !== null && accounts.length >= SALES_SEARCH_CAP,
    counts,
  });
}
