import { DomainError, ItemOrdersDto, ItemRefInput, type ItemWaitingDto } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { parseQueryInput } from '../parse-input';
import { itemSupplyOf, NO_SUPPLY } from './item-supply';
import { orderNamesForDispatcher } from '../sales/orders-without-prices';
import { RESERVATION_LIST_LIMIT } from './reservations';
import { companiesOf, companyItemKey } from './work-scope';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

const DAY_MS = 24 * 60 * 60 * 1000;

interface OrderRow {
  orderId: string;
  soNo: string | null;
  customerName: string | null;
}

interface WaiterRow extends OrderRow {
  needed: string;
  backordered: string;
  queuedAt: string | Date;
}

interface HoldRow extends OrderRow {
  id: string;
  hubId: string;
  hubName: string;
  binCode: string;
  qty: string;
  expiresAt: string | Date;
  extended: boolean;
}

/**
 * The orders an item's page tells of (vs-stock), in one company, for a holder of
 * `inventory.stock.read`: who waits for it, in the order free stock goes to them; what is held and
 * for whom, soonest to end first; and what is on its way. The order's number and customer come
 * under the policies of orders and customers, or, for who sends the company's orders without their
 * prices, from the definers that tell them of every one; they are null for anyone else.
 */
export async function readItemOrders(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<ItemOrdersDto> {
  const input = parseQueryInput(ItemRefInput, rawInput, 'inventory.item.orders');
  companiesOf(ctx, input.entityId);
  checkPermission(ctx.principal, 'inventory.stock.read', 'entity');
  const [item] = (await ctx.tx.execute(sql`
    select id from items where id = ${input.itemId}`)) as unknown as { id: string }[];
  if (item === undefined) {
    throw new DomainError('not_found', 'item not found', { reason: 'stock_item_missing' });
  }
  const waits = sql`n.entity_id = ${input.entityId} and n.item_id = ${input.itemId}
       and n.qty_backordered > 0`;
  const waiters = (await ctx.tx.execute(sql`
    select n.sales_order_id as "orderId", so.so_no as "soNo", a.name as "customerName",
           n.qty_needed::numeric(12, 3)::text as needed,
           n.qty_backordered::numeric(12, 3)::text as backordered, n.queued_at as "queuedAt"
      from reservation_needs n
      left join sales_orders so on so.id = n.sales_order_id
      left join accounts a on a.id = so.account_id
     where ${waits}
     order by n.queued_at, n.id
     limit ${RESERVATION_LIST_LIMIT + 1}`)) as unknown as WaiterRow[];
  const [waiting] = (await ctx.tx.execute(sql`
    select count(distinct n.sales_order_id)::int as orders,
           coalesce(sum(n.qty_backordered), 0)::numeric(15, 3)::text as qty
      from reservation_needs n where ${waits}`)) as unknown as ItemWaitingDto[];
  const holds = (await ctx.tx.execute(sql`
    select r.id, r.sales_order_id as "orderId", so.so_no as "soNo", a.name as "customerName",
           r.warehouse_id as "hubId", w.name as "hubName", b.code as "binCode",
           r.qty::numeric(12, 3)::text as qty, r.expires_at as "expiresAt",
           r.extended_at is not null as extended
      from reservations r
      join warehouses w on w.id = r.warehouse_id
      join bins b on b.id = r.bin_id
      left join sales_orders so on so.id = r.sales_order_id
      left join accounts a on a.id = so.account_id
     where r.entity_id = ${input.entityId} and r.item_id = ${input.itemId} and r.state = 'active'
     order by r.expires_at, r.id
     limit ${RESERVATION_LIST_LIMIT + 1}`)) as unknown as HoldRow[];
  const names = await orderNamesForDispatcher(
    ctx,
    [...waiters, ...holds].map((r) => r.orderId),
  );
  const named = <T extends OrderRow>(row: T): T => {
    const order = names.get(row.orderId);
    return order === undefined
      ? row
      : { ...row, soNo: order.soNo, customerName: order.customerName };
  };
  const reminded = now.getTime() + WORKSHOP_DEFAULTS.stock.reservationReminderDays * DAY_MS;
  const supply = await itemSupplyOf(ctx.tx, [input], now);
  return ItemOrdersDto.parse({
    ...input,
    waiting,
    waiters: waiters.slice(0, RESERVATION_LIST_LIMIT).map((r) => ({
      ...named(r),
      queuedAt: new Date(r.queuedAt).toISOString(),
    })),
    moreWaiters: waiters.length > RESERVATION_LIST_LIMIT,
    holds: holds.slice(0, RESERVATION_LIST_LIMIT).map((r) => {
      const expiresAt = new Date(r.expiresAt);
      return {
        ...named(r),
        expiresAt: expiresAt.toISOString(),
        endsSoon: expiresAt.getTime() <= reminded,
      };
    }),
    moreHolds: holds.length > RESERVATION_LIST_LIMIT,
    supply: supply.get(companyItemKey(input)) ?? NO_SUPPLY,
  });
}
