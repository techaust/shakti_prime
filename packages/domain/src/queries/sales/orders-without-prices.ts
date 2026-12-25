import {
  DomainError,
  hasGrant,
  IdSchema,
  ListSalesOrdersInput,
  OrderSearchHitDto,
  OrderWithoutPricesDto,
  OrderWithoutPricesPageDto,
  OrderWithoutPricesRowDto,
  SalesOrderRefInput,
  SearchInput,
  type OrderWait,
  type Principal,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission, checkPerson } from '../../command/run-command';
import { CursorTimeSchema, cursorTime, microsecondText } from '../cursor-time';
import { dispatchPaymentGate, loanGateOf } from '../inventory/dispatch-gates';
import { addressLinesOf, type SiteFacts } from '../inventory/dispatch';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { numberText } from '../search-text';

/**
 * The orders of the request's companies as a dispatcher reads them: every one, without a price
 * (docs/07-security.md §3.2). Row security reads an order made from a quote with its lead, and a
 * dealer's own order, where every customer is read, by whoever reads leads too. The Inventory Manager
 * reads no lead, so these come from the definers `app.orders_without_prices()`,
 * `app.order_lines_without_prices()`, `app.order_page_without_prices()`,
 * `app.order_search_without_prices()` and `app.account_orders_without_prices()`, which answer a
 * person holding `inventory.dispatch.write` for the company and select no amount. The full read of
 * an order is `getSalesOrder()`.
 */

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The definers' own check, asked first so a caller without it is refused as `forbidden`. */
function checkDispatcher(principal: Principal, query: string): void {
  checkPerson(principal, query);
  checkPermission(principal, 'inventory.dispatch.write', 'entity');
}

function requireCompany(ctx: Ctx, entityId: number | undefined): void {
  if (entityId !== undefined && !ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

/**
 * Whether `/orders` and the search show the caller the orders without their prices: they dispatch
 * for the company and do not read every order of it in full, with its lead or its dealer. A page of
 * one order opens in full wherever the caller may read it so.
 */
export function seesOrdersWithoutPrices(principal: Principal): boolean {
  const holds = (key: 'inventory.dispatch.write' | 'crm.lead.read' | 'crm.account.read') =>
    hasGrant(principal.permissions, key, 'entity');
  return (
    principal.kind === 'user' &&
    holds('inventory.dispatch.write') &&
    !(holds('crm.lead.read') && holds('crm.account.read'))
  );
}

/** The most orders `app.orders_without_prices()` answers in one call. */
const ORDERS_PER_CALL = 500;

interface OrderFacts extends SiteFacts {
  id: string;
  entityId: number;
  soNo: string;
  state: string;
  customerName: string;
  creditHeld: boolean;
  shortOfStock: boolean;
  createdAt: Date | string;
}

/** The columns every read here selects, over `f` (`app.orders_without_prices()`). */
const FACT_COLUMNS = sql`
  f.order_id as id, f.entity_id as "entityId", f.so_no as "soNo", f.state,
  f.customer_name as "customerName", f.address, f.village, f.tehsil, f.district, f.pin,
  f.credit_held as "creditHeld", f.short_of_stock as "shortOfStock", f.created_at as "createdAt"`;

function rowOf(f: OrderFacts): OrderWithoutPricesRowDto {
  return OrderWithoutPricesRowDto.parse({
    id: f.id,
    entityId: f.entityId,
    soNo: f.soNo,
    customerName: f.customerName,
    state: f.state,
    creditHeld: f.creditHeld,
    createdAt: new Date(f.createdAt).toISOString(),
  });
}

/** The place after a page's last order: its time to the microsecond and its id. */
const OrderCursorSchema = z.object({ at: CursorTimeSchema, id: IdSchema }).strict();

/**
 * `/orders` for a dispatcher: the companies' orders newest first, of one state, held for credit or
 * of a number holding `q` (`numberText()`), a page at a time by `(created_at, id)`.
 */
export async function listOrdersWithoutPrices(
  ctx: Ctx,
  rawInput: unknown,
): Promise<OrderWithoutPricesPageDto> {
  const query = 'sales.order.list_without_prices';
  const input = parseQueryInput(ListSalesOrdersInput, rawInput, query);
  checkDispatcher(ctx.principal, query);
  requireCompany(ctx, input.entityId);
  const rows = (await ctx.tx.execute(orderPageQuery(input))) as unknown as (OrderFacts & {
    createdKey: string;
  })[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return OrderWithoutPricesPageDto.parse({
    items: page.map(rowOf),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({ at: last.createdKey, id: last.id })
        : null,
  });
}

/** The statement `listOrdersWithoutPrices` runs, so its plan can be read (`spike:orders`). */
export function orderPageQuery(input: z.output<typeof ListSalesOrdersInput>) {
  const after =
    input.cursor === undefined ? undefined : decodeCursor(OrderCursorSchema, input.cursor);
  // An order held for credit is a draft, so that filter goes before the state.
  const state = input.heldForCredit === true ? undefined : input.state;
  return sql`
    with page as materialized (
      select p.order_id, p.created_at
        from app.order_page_without_prices(
               ${input.entityId ?? null}::smallint, ${state ?? null}::text,
               ${input.heldForCredit === true}::boolean,
               ${input.q === undefined ? null : numberText(input.q, 'sales_order')}::text,
               ${after === undefined ? sql`null` : cursorTime(after.at)}, ${after?.id ?? null}::uuid,
               ${input.limit + 1}::integer) p)
    select ${FACT_COLUMNS}, ${microsecondText(sql`f.created_at`)} as "createdKey"
      from app.orders_without_prices(
             (select coalesce(array_agg(p.order_id), '{}') from page p)) f
     order by f.created_at desc, f.order_id desc`;
}

/** The statement `searchOrdersWithoutPrices` runs, its columns named as `orderSearchQuery()` names them. */
export function orderSearchWithoutPricesQuery(input: { q: string; limit: number }) {
  const q = numberText(input.q, 'sales_order');
  return sql`
    select f.order_id as id, f.entity_id, f.so_no, f.customer_name as name, f.state
      from app.orders_without_prices(array(
             select app.order_search_without_prices(${q}, ${input.limit}::integer))) f
     order by lower(f.so_no) = lower(${q}) desc, f.created_at desc, f.order_id desc`;
}

/** The ⌘K search for orders by number, for a dispatcher: the number typed whole first. */
export async function searchOrdersWithoutPrices(
  ctx: Ctx,
  rawInput: unknown,
): Promise<OrderSearchHitDto[]> {
  const query = 'sales.order.search_without_prices';
  const input = parseQueryInput(SearchInput, rawInput, query);
  checkDispatcher(ctx.principal, query);
  const rows = (await ctx.tx.execute(orderSearchWithoutPricesQuery(input))) as unknown as {
    id: string;
    entity_id: number;
    so_no: string;
    name: string;
    state: string;
  }[];
  return rows.map((f) =>
    OrderSearchHitDto.parse({
      id: f.id,
      entityId: f.entity_id,
      soNo: f.so_no,
      customerName: f.name,
      state: f.state,
    }),
  );
}

/** A customer's newest orders in one company, for the customer's page of whoever dispatches for it. */
export async function accountOrdersWithoutPrices(
  ctx: Ctx,
  input: { entityId: number; accountId: string; limit: number },
): Promise<OrderWithoutPricesRowDto[]> {
  const query = 'sales.order.account_without_prices';
  checkDispatcher(ctx.principal, query);
  requireCompany(ctx, input.entityId);
  const rows = (await ctx.tx.execute(sql`
    select ${FACT_COLUMNS}
      from app.orders_without_prices(array(
             select app.account_orders_without_prices(${input.entityId}::smallint,
                      ${input.accountId}::uuid, ${input.limit}::integer))) f
     order by f.created_at desc, f.order_id desc`)) as unknown as OrderFacts[];
  return rows.map(rowOf);
}

/**
 * One order for the page a dispatcher opens: what to pack, where it goes and what it waits for.
 * `not_found` with `order_missing` for an order of another company, as for one that is not there.
 */
export async function getOrderWithoutPrices(
  ctx: Ctx,
  rawInput: unknown,
): Promise<OrderWithoutPricesDto> {
  const query = 'sales.order.get_without_prices';
  const input = parseQueryInput(SalesOrderRefInput, rawInput, query);
  checkDispatcher(ctx.principal, query);
  requireCompany(ctx, input.entityId);
  const [facts] = (await ctx.tx.execute(sql`
    select ${FACT_COLUMNS} from app.orders_without_prices(array[${input.orderId}]::uuid[]) f
     where f.entity_id = ${input.entityId}`)) as unknown as OrderFacts[];
  if (facts === undefined) {
    throw new DomainError('not_found', `order ${input.orderId} is not visible`, {
      reason: 'order_missing',
    });
  }
  const lines = (await ctx.tx.execute(sql`
    select l.line_id as id, l.line_position as position, l.item_id as "itemId",
           l.kit_id as "kitId", l.sku, l.description, l.unit, l.qty::text as qty
      from app.order_lines_without_prices(${facts.id}::uuid) l
     order by l.line_position`)) as unknown as OrderWithoutPricesDto['lines'];
  return OrderWithoutPricesDto.parse({
    ...rowOf(facts),
    addressLines: addressLinesOf(facts),
    waits: await waitsOf(ctx, facts),
    lines,
  });
}

/** Whether an order is of the request's companies, for a dispatcher (`recordIsHere()`). */
export async function orderIsHereWithoutPrices(ctx: Ctx, orderId: string): Promise<boolean> {
  checkDispatcher(ctx.principal, 'sales.order.place_without_prices');
  const rows = await ctx.tx.execute(sql`
    select 1 from app.orders_without_prices(array[${orderId}]::uuid[])`);
  return rows.length > 0;
}

/**
 * Why the order is not on its way. A draft waits to be confirmed, or for the customer's credit; an
 * order with goods still to send, for the payment and the loan its dispatch would be refused for
 * (`app.dispatch_gate()`; an answer that does not come counts as waiting, as it does there) and for
 * its backorders. The e-way bill and the panels are each dispatch's own (`readDispatchGates()`).
 */
async function waitsOf(ctx: Ctx, order: OrderFacts): Promise<OrderWait[]> {
  if (order.state === 'draft') return [order.creditHeld ? 'credit' : 'confirmation'];
  if (order.state !== 'confirmed' && order.state !== 'partially_dispatched') return [];
  const waits: OrderWait[] = [];
  if ((await dispatchPaymentGate(ctx.tx, order.id)) !== 'clear') waits.push('payment');
  const loan = await loanGateOf(ctx, order.id);
  if (loan === null || loan.dispatch === 'pending') {
    waits.push(loan?.reason === 'loan_rejected' ? 'loan_rejected' : 'loan');
  }
  if (order.shortOfStock) waits.push('stock');
  return waits;
}

/** An order's number, its customer's name and the place of each of its lines, by the line's id. */
export interface OrderNames {
  soNo: string;
  customerName: string;
  positions: ReadonlyMap<string, number>;
}

/**
 * The numbers and line places of orders the caller sends without reading them in full, for the holds
 * and the backorders beside them (`listReservations()`, `listItemBackorders()`). None for a caller
 * whose own read of the orders answers, or who sends none.
 */
export async function orderNamesForDispatcher(
  ctx: Ctx,
  orderIds: readonly string[],
): Promise<ReadonlyMap<string, OrderNames>> {
  const names = new Map<
    string,
    { soNo: string; customerName: string; positions: Map<string, number> }
  >();
  if (orderIds.length === 0 || !seesOrdersWithoutPrices(ctx.principal)) return names;
  // A report's download reads thousands of rows at once; the answer takes so many orders a call.
  const ids = [...new Set(orderIds)];
  for (let from = 0; from < ids.length; from += ORDERS_PER_CALL) {
    const some = `{${ids.slice(from, from + ORDERS_PER_CALL).join(',')}}`;
    const rows = (await ctx.tx.execute(sql`
      select f.order_id as "orderId", f.so_no as "soNo", f.customer_name as "customerName",
             l.line_id as "lineId",
             l.line_position as position
        from app.orders_without_prices(${some}::uuid[]) f
        left join lateral app.order_lines_without_prices(f.order_id) l on true`)) as unknown as {
      orderId: string;
      soNo: string;
      customerName: string;
      lineId: string | null;
      position: number | null;
    }[];
    for (const row of rows) {
      const order = names.get(row.orderId) ?? {
        soNo: row.soNo,
        customerName: row.customerName,
        positions: new Map(),
      };
      if (row.lineId !== null && row.position !== null) {
        order.positions.set(row.lineId, row.position);
      }
      names.set(row.orderId, order);
    }
  }
  return names;
}
