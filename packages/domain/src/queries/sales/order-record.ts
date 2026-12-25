import {
  hasGrant,
  OrderContactDto,
  OrderHistoryDto,
  OrderPaidDto,
  OrderPapersDto,
  OrderViewSizesDto,
  SalesOrderRefInput,
  type OrderHappening,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { callOptOut } from '../calls/consent';
import { parseQueryInput } from '../parse-input';
import { checkDispatcher, checkOrderReader, orderMissing, requireOrder } from './order-readers';
import { seesOrdersWithoutPrices } from './orders-without-prices';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;
type OrderRef = SalesOrderRefInput;

/**
 * What the views of one order read beside `getSalesOrder()`: its history, what is paid and its
 * papers, each asked for only when its view is open. An order has a few rows of each kind, found by
 * the order's own indexes, under row security.
 */

/** Two happenings of one moment stand in the order they come in an order's life. */
const LIFE: readonly OrderHappening[] = [
  'made',
  'held',
  'released',
  'confirmed',
  'sent',
  'delivered',
  'returned',
  'cancelled',
];

interface Happened {
  what: OrderHappening;
  at: Date | string;
  by: string | null;
  no: number | null;
  reason: string | null;
}

/** The happenings in their order, each with the name of its person where the row keeps one. */
async function historyOf(ctx: Ctx, rows: readonly Happened[]): Promise<OrderHistoryDto> {
  const people = [...new Set(rows.flatMap((r) => (r.by === null ? [] : [r.by])))];
  const names = new Map(
    (
      (await ctx.tx.execute(sql`
        select id, display_name as name from principals
         where id = any(${`{${people.join(',')}}`}::uuid[])`)) as unknown as {
        id: string;
        name: string;
      }[]
    ).map((p) => [p.id, p.name]),
  );
  const events = rows
    .map((r) => ({
      what: r.what,
      at: new Date(r.at).toISOString(),
      byName: r.by === null ? null : (names.get(r.by) ?? null),
      no: r.no,
      reason: r.reason,
    }))
    .sort(
      (a, b) =>
        Date.parse(a.at) - Date.parse(b.at) ||
        LIFE.indexOf(a.what) - LIFE.indexOf(b.what) ||
        (a.no ?? 0) - (b.no ?? 0),
    );
  return OrderHistoryDto.parse({ events });
}

/** What happened to one order, in no order. Exported for its plan. */
export const orderHistoryQuery = (input: OrderRef): SQL => sql`
    with so as (select * from sales_orders where id = ${input.orderId} and entity_id = ${input.entityId})
    select 'made' as what, created_at as at, created_by as by, null::int as no, null as reason from so
    union all
    select 'held', credit_held_at, null, null, null from so
     where state = 'draft' and credit_held_at is not null
    union all
    select 'released', credit_released_at, credit_release_by, null, credit_release_reason from so
     where credit_released_at is not null
    union all
    select 'confirmed', confirmed_at, confirmed_by, null, null from so where confirmed_at is not null
    union all
    select 'cancelled', state_changed_at, null, null, cancel_reason from so where state = 'cancelled'
    union all
    select 'sent', d.departed_at, null, d.dispatch_no, null
      from dispatches d join so on so.id = d.sales_order_id where d.departed_at is not null
    union all
    select 'delivered', d.delivered_at, null, d.dispatch_no, null
      from dispatches d join so on so.id = d.sales_order_id where d.delivered_at is not null
    union all
    select 'returned', r.received_at, null, r.return_no, r.reason
      from stock_returns r join dispatches d on d.id = r.dispatch_id join so on so.id = d.sales_order_id
     where r.received_at is not null`;

/** One order’s payments added up. Exported for its plan. */
export const orderPaidQuery = (input: OrderRef): SQL => sql`
    select count(*) > 0 as planned,
           coalesce(sum(m.paid_amount), 0)::numeric(14, 2)::text as paid,
           coalesce(sum(m.amount - m.paid_amount)
                      filter (where m.state in ('pending', 'due', 'part_paid')), 0)::numeric(14, 2)::text
             as "toPay"
      from payment_milestones m
     where m.sales_order_id = ${input.orderId} and m.entity_id = ${input.entityId}`;

/** One order’s documents that can be opened. Exported for its plan. */
export const orderPapersQuery = (input: OrderRef): SQL => sql`
    with so as (select * from sales_orders where id = ${input.orderId} and entity_id = ${input.entityId})
    select x.kind, x.no, x.file_id as "fileId", x.cancelled, x.at
      from (select 1 as place, 'quote' as kind, q.quote_no as no, q.pdf_file_id as file_id,
                   false as cancelled, q.created_at as at
              from quotes q join so on so.quote_id = q.id
            union all
            select 2, 'signed_quote', q.quote_no, q.signed_file_id, false, q.state_changed_at
              from quotes q join so on so.quote_id = q.id
            union all
            select 3, 'proforma', p.proforma_no, p.pdf_file_id, p.state = 'cancelled', p.created_at
              from proformas p join so on so.id = p.sales_order_id
            union all
            select 4, 'challan', c.challan_no, c.pdf_file_id, false, c.created_at
              from delivery_challans c join dispatches d on d.id = c.dispatch_id
              join so on so.id = d.sales_order_id) x
      join files f on f.id = x.file_id and f.status = 'ready' and f.deleted_at is null
     order by x.place, x.at, x.no`;

/**
 * An order's History: made, held, released, confirmed, each dispatch that left and arrived, each
 * return received, cancelled. Only what these rows keep, so a hold that was lifted by the
 * confirmation is not there, and a person only where the row names them; the activity log is
 * another thing. It names no amount, not even why the credit check held the order. A return shows
 * to whoever reads the company's stock, as on its own screen.
 */
export async function readOrderHistory(ctx: Ctx, rawInput: unknown): Promise<OrderHistoryDto> {
  const query = 'sales.order.history';
  const input = parseQueryInput(SalesOrderRefInput, rawInput, query);
  checkOrderReader(ctx.principal, query);
  await requireOrder(ctx, input);
  return historyOf(ctx, (await ctx.tx.execute(orderHistoryQuery(input))) as unknown as Happened[]);
}

/**
 * The same history for whoever sends the goods and reads no order in full, from
 * `app.order_history_without_prices()`: without the reasons people typed, which could name a sum.
 */
export async function readOrderHistoryWithoutPrices(
  ctx: Ctx,
  rawInput: unknown,
): Promise<OrderHistoryDto> {
  const query = 'sales.order.history_without_prices';
  const input = parseQueryInput(SalesOrderRefInput, rawInput, query);
  checkDispatcher(ctx, query, input.entityId);
  const rows = (await ctx.tx.execute(sql`
    select h.what, h.happened_at as at, h.by_id as by, h.number as no, null as reason
      from app.orders_without_prices(array[${input.orderId}]::uuid[]) o
      cross join lateral app.order_history_without_prices(o.order_id) h
     where o.entity_id = ${input.entityId}`)) as unknown as Happened[];
  // Every order was made, so one that is there has a first line.
  if (rows.length === 0) throw orderMissing(input.orderId);
  return historyOf(ctx, rows);
}

/**
 * What an order's customer has paid of its planned payments and has still to pay, added up by the
 * database from the milestones the Payments view lists, for a person holding `finance.read` over
 * the order.
 */
export async function readOrderPaid(ctx: Ctx, rawInput: unknown): Promise<OrderPaidDto> {
  const query = 'sales.order.paid';
  const input = parseQueryInput(SalesOrderRefInput, rawInput, query);
  checkOrderReader(ctx.principal, query);
  checkPermission(ctx.principal, 'finance.read', 'own');
  await requireOrder(ctx, input);
  const [sums] = (await ctx.tx.execute(orderPaidQuery(input))) as unknown as unknown[];
  return OrderPaidDto.parse(sums);
}

/**
 * An order's Papers: the document of the quote it was made from and its signed copy, the proformas
 * and the challans, each only when its file is ready and the reader may open it (the file's own
 * row security), so no link here is refused.
 */
export async function readOrderPapers(ctx: Ctx, rawInput: unknown): Promise<OrderPapersDto> {
  const query = 'sales.order.papers';
  const input = parseQueryInput(SalesOrderRefInput, rawInput, query);
  checkOrderReader(ctx.principal, query);
  await requireOrder(ctx, input);
  const papers = (await ctx.tx.execute(orderPapersQuery(input))) as unknown as {
    at: Date | string;
  }[];
  return OrderPapersDto.parse({
    papers: papers.map((p) => ({ ...p, at: new Date(p.at).toISOString() })),
  });
}

/** What stands behind an order's views, counted under the reader's own policies. */
export const orderViewSizesQuery = (input: OrderRef): SQL => sql`
    select (select count(*)::int from dispatches d
             where d.entity_id = ${input.entityId} and d.sales_order_id = ${input.orderId}) as dispatch,
           (select count(*)::int from payment_milestones m
             where m.entity_id = ${input.entityId} and m.sales_order_id = ${input.orderId}) as payments,
           (select count(*)::int from (${orderPapersQuery(input)}) p) as papers`;

/**
 * The counts beside an order's views: its dispatches, its planned payments and its papers, a null
 * for the ones whose rows the reader's permissions do not open. An order's rows are few, and each
 * count is by the order's own index.
 */
export async function readOrderViewSizes(ctx: Ctx, rawInput: unknown): Promise<OrderViewSizesDto> {
  const query = 'sales.order.view_sizes';
  const input = parseQueryInput(SalesOrderRefInput, rawInput, query);
  const { permissions } = ctx.principal;
  if (seesOrdersWithoutPrices(ctx.principal)) checkDispatcher(ctx, query, input.entityId);
  else {
    checkOrderReader(ctx.principal, query);
    await requireOrder(ctx, input);
  }
  const [sizes] = (await ctx.tx.execute(orderViewSizesQuery(input))) as unknown as {
    dispatch: number;
    payments: number;
    papers: number;
  }[];
  const sends =
    hasGrant(permissions, 'inventory.stock.read', 'entity') ||
    hasGrant(permissions, 'inventory.dispatch.write', 'entity');
  return OrderViewSizesDto.parse({
    dispatch: sends ? sizes?.dispatch : null,
    payments: hasGrant(permissions, 'finance.read', 'own') ? sizes?.payments : null,
    papers: sizes?.papers,
  });
}

/**
 * The customer's main contact, for calling about the order: the owner's before anyone else's, with
 * the number to call. Null for someone who reads the order and not its customer, and `mayCall` false
 * where the customer's page offers no call either (a do-not-disturb number, consent withdrawn).
 */
export async function readOrderContact(ctx: Ctx, rawInput: unknown): Promise<OrderContactDto> {
  const query = 'sales.order.contact';
  const input = parseQueryInput(SalesOrderRefInput, rawInput, query);
  checkOrderReader(ctx.principal, query);
  await requireOrder(ctx, input);
  if (!hasGrant(ctx.principal.permissions, 'crm.account.read', 'own')) return null;
  const [contact] = (await ctx.tx.execute(sql`
    select o.account_id as "accountId", c.name, ph.e164, coalesce(ph.is_dnd, false) as dnd
      from sales_orders o
      join account_entities ae on ae.account_id = o.account_id and ae.entity_id = o.entity_id
      join account_contacts ac on ac.account_id = o.account_id
      join contacts c on c.id = ac.contact_id and c.archived_at is null
      left join contact_phones ph on ph.contact_id = c.id
     where o.id = ${input.orderId} and o.entity_id = ${input.entityId}
     order by ph.id is null, ac.role <> 'owner', ph.is_primary desc, c.name, ph.created_at, ph.id
     limit 1`)) as unknown as {
    accountId: string;
    name: string;
    e164: string | null;
    dnd: boolean;
  }[];
  if (contact === undefined) return null;
  const { accountId, name, e164, dnd } = contact;
  return OrderContactDto.parse({
    name,
    e164,
    mayCall: e164 !== null && !dnd && !(await callOptOut(ctx.tx, accountId)),
  });
}
