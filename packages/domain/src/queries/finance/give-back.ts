import {
  DomainError,
  hasGrant,
  ListMoneyToGiveBackInput,
  MoneyToGiveBackCountDto,
  MoneyToGiveBackPageDto,
  type MoneyToGiveBackRowDto,
  OrderMoneyDto,
  ReadOrderMoneyInput,
  ReadReceiptRestInput,
  ReceiptRestDto,
  RECON_ORDERS_MAX,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { cursorTime, CursorTimeSchema, microsecondText } from '../cursor-time';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { containsPattern } from '../search-text';
import { linkableOrder, OWING, reconOrders } from './reconciliation';

// Money to give back (docs/runs/phase7/fu-goods-and-money.md, point 4): what is owed back of each
// order is worked out in one place, the view `order_money_back`, which reads as its caller does.

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const Cursor = z.object({ at: CursorTimeSchema, id: z.uuid() }).strict();

/** A match of a receipt that left something over, over the alias `l`, still standing. */
const STANDING = (alias: string): SQL =>
  sql`not exists (select 1 from reconciliation_links u where u.reverses_id = ${sql.raw(alias)}.id)`;

/** What other orders took of the receipt matched by `l`, as `t.taken`. */
const TAKEN = sql`cross join lateral (
                 select coalesce(sum(r.applied), 0) as taken from reconciliation_links r
                  where r.part_of_id = l.id and ${STANDING('r')}) t`;

/** What is left of it for another, never more than is owed back of its order (`b`). */
const LEFT = sql`least(b.owed, l.over - t.taken)::numeric(14, 2)::text`;

function requireSettler(ctx: Ctx, entityId: number): void {
  checkPermission(ctx.principal, 'finance.payment.write', 'entity');
  if (!ctx.entityIds.includes(entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', { entityId });
  }
}

/** The orders of a company with money to give back that a search finds; the tab's count asks it too. */
export const moneyToGiveBack = (entityId: number, q: string | undefined): SQL => {
  const pattern = q === undefined ? undefined : containsPattern(q);
  return sql`from order_money_back b
      join sales_orders so on so.id = b.sales_order_id and so.entity_id = b.entity_id
      left join accounts a on a.id = so.account_id
     where b.entity_id = ${entityId}
       ${pattern === undefined ? sql`` : sql`and (so.so_no ilike ${pattern} or a.name ilike ${pattern})`}`;
};

/** What orders with no receipt to date it by are placed by: the first of them all. */
export const GIVE_BACK_SINCE = sql`coalesce(b.since, so.created_at)`;

/** The query of one page, unexecuted, so its plan can be read. */
export function moneyToGiveBackQuery(input: z.output<typeof ListMoneyToGiveBackInput>): SQL {
  const after = input.cursor === undefined ? undefined : decodeCursor(Cursor, input.cursor);
  return sql`
    select so.id as "orderId", so.so_no as "soNo", so.state as "orderState",
           so.account_id as "accountId", a.name as "customerName", b.owed::text as owed,
           to_json(b.since)#>>'{}' as since, ${microsecondText(GIVE_BACK_SINCE)} as at,
           coalesce((
             select jsonb_agg(jsonb_build_object(
                      'voucherId', v.id, 'linkId', l.id, 'voucherNo', v.voucher_no,
                      'voucherDate', v.voucher_date::text,
                      'left', ${LEFT})
                      order by l.created_at, l.id)
               from reconciliation_links l
               join tally_vouchers v on v.id = l.tally_voucher_id
               ${TAKEN}
              where l.sales_order_id = so.id and l.over > t.taken and b.owed > 0
                and ${STANDING('l')}), '[]'::jsonb) as rests
      ${moneyToGiveBack(input.entityId, input.q)}
       ${after === undefined ? sql`` : sql`and (${GIVE_BACK_SINCE}, so.id) > (${cursorTime(after.at)}, ${after.id}::uuid)`}
     order by ${GIVE_BACK_SINCE}, so.id
     limit ${input.limit + 1}`;
}

/**
 * Tally work, To give back (`finance.payment.write` in the company): the orders whose customer paid
 * what no order has a use for, the longest waiting first, with who paid, how much and since when, and
 * the receipts another open order of the customer could take the rest of.
 */
export async function listMoneyToGiveBack(ctx: Ctx, raw: unknown): Promise<MoneyToGiveBackPageDto> {
  const input = parseQueryInput(ListMoneyToGiveBackInput, raw, 'finance.order.money.list');
  requireSettler(ctx, input.entityId);
  const rows = (await ctx.tx.execute(
    moneyToGiveBackQuery(input),
  )) as unknown as (MoneyToGiveBackRowDto & {
    at: string;
  })[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return MoneyToGiveBackPageDto.parse({
    items: page.map((row) => ({
      orderId: row.orderId,
      soNo: row.soNo,
      orderState: row.orderState,
      accountId: row.accountId,
      customerName: row.customerName,
      owed: row.owed,
      rests: row.rests,
      since: row.since === null ? null : new Date(row.since).toISOString(),
    })),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({ at: last.at, id: last.orderId })
        : null,
  });
}

/** How many of one company's orders have money to give back, and how much, for Accounts' Home. */
export async function countMoneyToGiveBack(
  ctx: Ctx,
  entityId: number,
): Promise<MoneyToGiveBackCountDto> {
  requireSettler(ctx, entityId);
  const [row] = (await ctx.tx.execute(sql`
    select count(*)::int as orders,
           coalesce(sum(b.owed) filter (where b.owed > 0), 0)::numeric(14, 2)::text as owed
      ${moneyToGiveBack(entityId, undefined)}`)) as unknown as { orders: number; owed: string }[];
  return MoneyToGiveBackCountDto.parse({ entityId, ...row });
}

/**
 * What a receipt left over, and the customer's other open orders that still owe something, for a
 * person to use it on one of them (`finance.recon.link_rest`, whose two rights it asks for).
 */
export async function readReceiptRest(ctx: Ctx, raw: unknown): Promise<ReceiptRestDto> {
  const input = parseQueryInput(ReadReceiptRestInput, raw, 'finance.recon.rest.read');
  checkPermission(ctx.principal, 'finance.recon.write', 'entity');
  requireSettler(ctx, input.entityId);
  const [row] = (await ctx.tx.execute(sql`
    select v.id as "voucherId", l.id as "linkId", v.voucher_no as "voucherNo",
           v.voucher_date::text as "voucherDate", ${LEFT} as left, so.id as "orderId",
           so.so_no as "soNo", so.account_id as "accountId", a.name as "customerName"
      from reconciliation_links l
      join tally_vouchers v on v.id = l.tally_voucher_id
      join sales_orders so on so.id = l.sales_order_id
      join order_money_back b on b.sales_order_id = so.id and b.entity_id = so.entity_id
      left join accounts a on a.id = so.account_id
      ${TAKEN}
     where l.tally_voucher_id = ${input.voucherId} and l.entity_id = ${input.entityId}
       and l.over > t.taken and b.owed > 0 and ${STANDING('l')}`)) as unknown as (Omit<
    ReceiptRestDto,
    'orders' | 'more'
  > & { accountId: string })[];
  if (row === undefined) {
    throw new DomainError('not_found', `receipt ${input.voucherId} left nothing over`, {
      reason: 'receipt_rest_missing',
    });
  }
  const { accountId, ...rest } = row;
  const found = (await ctx.tx.execute(sql`
    select so.id as "orderId" from sales_orders so
     where ${linkableOrder(input.entityId)} and so.account_id = ${accountId}
       and so.id <> ${rest.orderId}
       and exists (select 1 from payment_milestones m
                    where m.sales_order_id = so.id and ${OWING} and m.amount > m.paid_amount)
     order by so.confirmed_at, so.id
     limit ${RECON_ORDERS_MAX + 1}`)) as unknown as { orderId: string }[];
  return ReceiptRestDto.parse({
    ...rest,
    orders: await reconOrders(ctx, input.entityId, found.slice(0, RECON_ORDERS_MAX)),
    more: found.length > RECON_ORDERS_MAX,
  });
}

/**
 * One order's money to give back and what was settled of it, the newest first, for whoever reads the
 * order's payments (`finance.read` over the order, as its Payments tab).
 */
export async function readOrderMoney(ctx: Ctx, raw: unknown): Promise<OrderMoneyDto> {
  const input = parseQueryInput(ReadOrderMoneyInput, raw, 'finance.order.money.read');
  checkPermission(ctx.principal, 'finance.read', 'own');
  if (!ctx.entityIds.includes(input.entityId)) {
    throw new DomainError('forbidden', 'entity outside the request scope', {
      entityId: input.entityId,
    });
  }
  const [row] = (await ctx.tx.execute(sql`
    select so.id as "orderId", coalesce(b.owed, 0)::numeric(14, 2)::text as owed,
           to_json(b.since)#>>'{}' as since,
           coalesce((
             select jsonb_agg(jsonb_build_object(
                      'id', s.id, 'amount', s.amount::text, 'note', s.note,
                      'at', to_char(s.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                      'byName', p.display_name,
                      'takenBack', case when r.id is null then null else jsonb_build_object(
                        'at', to_char(r.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                        'byName', rp.display_name, 'note', r.note) end)
                      order by s.created_at desc, s.id desc)
               from order_money_settlements s
               left join principals p on p.id = s.created_by
               left join order_money_settlements r on r.reverses_id = s.id
               left join principals rp on rp.id = r.created_by
              where s.sales_order_id = so.id and s.reverses_id is null), '[]'::jsonb) as settlements
      from sales_orders so
      left join order_money_back b on b.sales_order_id = so.id and b.entity_id = so.entity_id
     where so.id = ${input.orderId} and so.entity_id = ${input.entityId}`)) as unknown as {
    orderId: string;
    since: string | null;
  }[];
  if (row === undefined) {
    throw new DomainError('not_found', `order ${input.orderId} is not visible`, {
      reason: 'order_missing',
    });
  }
  return OrderMoneyDto.parse({
    ...row,
    since: row.since === null ? null : new Date(row.since).toISOString(),
    canSettle: hasGrant(ctx.principal.permissions, 'finance.payment.write', 'entity'),
  });
}
