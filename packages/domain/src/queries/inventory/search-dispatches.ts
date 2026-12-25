import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { checkPermission } from '../../command/run-command';
import { dispatchNumber, numberText } from '../search-text';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * The ⌘K search for dispatches: by the dispatch's number ("Dispatch 12" or "12") or any part of
 * its delivery challan's (`numberText()`), for whoever opens a dispatch's page (`inventory.stock.read` for the
 * company, as the menu asks); whoever reads a dispatch only with its order finds the order. The
 * candidates come from the definer `app.dispatch_search_ids()`; this query reads those rows under
 * the policies. The order's customer comes through `app.dispatch_order_facts()`, as on the list.
 */
export function dispatchSearchQuery(ctx: Ctx, input: { q: string; limit: number }): SQL {
  checkPermission(ctx.principal, 'inventory.stock.read', 'entity');
  return sql`
    select d.id, d.entity_id as "entityId", d.dispatch_no as "dispatchNo",
           c.challan_no as "challanNo", f.customer_name as "customerName", d.state
      from app.dispatch_search_ids(${numberText(input.q, 'challan')}::text, ${dispatchNumber(input.q) ?? null}::integer,
                                   ${input.limit}::integer) with ordinality as found(id, n)
      join dispatches d on d.id = found.id
      left join delivery_challans c on c.dispatch_id = d.id
      left join lateral app.dispatch_order_facts(array[d.id]) f on d.sales_order_id is not null
     where d.entity_id = any(${`{${ctx.entityIds.join(',')}}`}::smallint[])
     order by found.n
     limit ${input.limit}`;
}
