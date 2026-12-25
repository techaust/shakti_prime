import {
  DomainError,
  hasGrant,
  ListMoneyToGiveBackInput,
  MoneyToGiveBackPageDto,
  OrderMoneyDto,
  ReadOrderMoneyInput,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { checkPermission } from '../../command/run-command';
import { cursorTime, CursorTimeSchema, microsecondText } from '../cursor-time';
import { decodeCursor, encodeCursor, parseQueryInput } from '../parse-input';
import { containsPattern } from '../search-text';

// Money to give back (docs/runs/phase7/fu-goods-and-money.md, point 4): what is owed back of each
// order is worked out in one place, the view `order_money_back`, which reads as its caller does.

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const Cursor = z.object({ at: CursorTimeSchema, id: z.uuid() }).strict();

/** A match of a receipt that left something over, over the alias `l`, still standing. */
const STANDING = (alias: string): SQL =>
  sql`not exists (select 1 from reconciliation_links u where u.reverses_id = ${sql.raw(alias)}.id)`;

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
const SINCE = sql`coalesce(b.since, so.created_at)`;

/** The query of one page, unexecuted, so its plan can be read. */
export function moneyToGiveBackQuery(input: z.output<typeof ListMoneyToGiveBackInput>): SQL {
  const after = input.cursor === undefined ? undefined : decodeCursor(Cursor, input.cursor);
  return sql`
    select so.id as "orderId", so.so_no as "soNo", so.state as "orderState",
           so.account_id as "accountId", a.name as "customerName", b.owed::text as owed,
           to_json(b.since)#>>'{}' as since, ${microsecondText(SINCE)} as at,
           coalesce((
             select jsonb_agg(jsonb_build_object(
                      'voucherId', v.id, 'linkId', l.id, 'voucherNo', v.voucher_no,
                      'voucherDate', v.voucher_date::text,
                      'left', least(b.owed, l.over - t.taken)::numeric(14, 2)::text)
                      order by l.created_at, l.id)
               from reconciliation_links l
               join tally_vouchers v on v.id = l.tally_voucher_id
               cross join lateral (
                 select coalesce(sum(r.applied), 0) as taken from reconciliation_links r
                  where r.part_of_id = l.id and ${STANDING('r')}) t
              where l.sales_order_id = so.id and l.over > t.taken and b.owed > 0
                and ${STANDING('l')}), '[]'::jsonb) as rests
      ${moneyToGiveBack(input.entityId, input.q)}
       ${after === undefined ? sql`` : sql`and (${SINCE}, so.id) > (${cursorTime(after.at)}, ${after.id}::uuid)`}
     order by ${SINCE}, so.id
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
  const rows = (await ctx.tx.execute(moneyToGiveBackQuery(input))) as unknown as {
    at: string;
    orderId: string;
    since: string | null;
  }[];
  const page = rows.slice(0, input.limit);
  const last = page.at(-1);
  return MoneyToGiveBackPageDto.parse({
    items: page.map(({ at: _at, ...row }) => ({
      ...row,
      since: row.since === null ? null : new Date(row.since).toISOString(),
    })),
    nextCursor:
      rows.length > input.limit && last !== undefined
        ? encodeCursor({ at: last.at, id: last.orderId })
        : null,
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
