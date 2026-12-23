import {
  OrderHistoryDto,
  OrderPaidDto,
  OrderPapersDto,
  SalesOrderRefInput,
  type OrderHappening,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { parseQueryInput } from '../parse-input';
import { checkDispatcher, checkOrderReader, orderMissing, requireOrder } from './order-readers';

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
