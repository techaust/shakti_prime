import type { ItemSupplyDto } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql } from 'drizzle-orm';
import { istCalendarDate } from '../../numbering/financial-year';
import { openPurchaseOrder, purchaseOrderOverdueSql } from '../procurement/order-queries';
import { companyItemKey, companyItems, type CompanyItem } from './work-scope';

/** What nothing is ordered of. */
export const NO_SUPPLY: ItemSupplyDto = {
  dueIn: '0.000',
  nextDueOn: null,
  nextOrder: null,
  lateOrder: null,
  draftOrder: null,
};

/**
 * What open purchase orders bring of these items (vs-stock), each company's own, to one hub when it
 * is named: how much is still to come and by when, the order that comes next, the one that is late the
 * longest and the newest draft. A draft brings nothing until it is approved, so it is never counted as due in.
 * Quantities and days only: `po_line_rates` is not read.
 */
export async function itemSupplyOf(
  tx: RequestContext['tx'],
  items: readonly CompanyItem[],
  now: Date,
  hubId?: string,
): Promise<Map<string, ItemSupplyDto>> {
  if (items.length === 0) return new Map();
  const order = sql`json_build_object('id', x.id, 'poNo', x.po_no, 'expectedAt', x.expected_at)`;
  const rows = (await tx.execute(sql`
    with x as materialized (
      select w.entity_id, w.item_id, p.id, p.po_no, p.expected_at, p.created_at,
             (l.qty - l.qty_received) * l.unit_factor as qty,
             ${openPurchaseOrder} as is_open, ${purchaseOrderOverdueSql(now)} as is_late
        from ${companyItems(items)}
        join po_lines l on l.item_id = w.item_id and l.entity_id = w.entity_id
        join purchase_orders p on p.id = l.po_id
       where l.qty_received < l.qty and (p.state = 'draft' or ${openPurchaseOrder})
         ${hubId === undefined ? sql`` : sql`and p.deliver_to_warehouse_id = ${hubId}`}
    )
    select x.entity_id as "entityId", x.item_id as "itemId",
           coalesce(sum(x.qty) filter (where x.is_open), 0)::numeric(15, 3)::text as "dueIn",
           (min(x.expected_at) filter (where x.is_open
              and x.expected_at >= ${istCalendarDate(now)}::date))::text as "nextDueOn",
           (array_agg(${order} order by x.expected_at nulls last, x.id)
              filter (where x.is_open and not x.is_late))[1] as "nextOrder",
           (array_agg(${order} order by x.expected_at, x.id) filter (where x.is_late))[1] as "lateOrder",
           (array_agg(${order} order by x.created_at desc, x.id desc)
              filter (where not x.is_open))[1] as "draftOrder"
      from x
     group by x.entity_id, x.item_id`)) as unknown as (CompanyItem & ItemSupplyDto)[];
  return new Map(
    rows.map(({ entityId, itemId, ...supply }) => [companyItemKey({ entityId, itemId }), supply]),
  );
}
