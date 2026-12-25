import { DomainError, hasGrant } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import { sql, type SQL } from 'drizzle-orm';
import { matchTier, NAME_SIMILARITY, similarityTo } from '../name-match';
import { containsPattern, matchesBySimilarity, numberText } from '../search-text';
import { readsOrders } from './order-queries';
import { assertVendorReader } from './vendor-read';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/**
 * The ⌘K search for purchase orders by any part of their number (`numberText()`), for whoever reads a company's
 * orders (`readsOrders()`). The candidates come from the definer
 * `app.purchase_order_search_ids()`; this query reads those rows under the policies. No rate or
 * amount is read.
 */
export function purchaseOrderSearchQuery(ctx: Ctx, input: { q: string; limit: number }): SQL {
  if (!readsOrders(ctx.principal)) {
    throw new DomainError('forbidden', `${ctx.principal.roleKey} reads no purchase order`, {
      permission: 'inventory.stock.read',
      scope: 'entity',
    });
  }
  return sql`
    select p.id, p.entity_id as "entityId", p.po_no as "poNo", v.name as "vendorName", p.state
      from app.purchase_order_search_ids(${numberText(input.q, 'purchase_order')}::text, ${input.limit}::integer)
             with ordinality as found(id, n)
      join purchase_orders p on p.id = found.id
      join vendors v on v.id = p.vendor_id
     where p.entity_id = any(${`{${ctx.entityIds.join(',')}}`}::smallint[])
     order by found.n
     limit ${input.limit}`;
}

/**
 * The ⌘K search for active vendors, for whoever reads the vendor master: by a name that holds the
 * typed text or resembles it in spelling, or by GSTIN, the best match first. No definer: the
 * master is a few thousand rows at most, which a scan reads at once (as `searchPeople()` does).
 */
export function vendorSearchQuery(ctx: Ctx, input: { q: string; limit: number }): SQL {
  assertVendorReader(ctx.principal);
  const pattern = containsPattern(input.q);
  const name = sql`v.name`;
  const closeness = similarityTo(input.q, name);
  return sql`
    select v.id, v.name, v.address_json ->> 'city' as city
      from vendors v
     where v.is_active
       and (v.name ilike ${pattern} or v.gstin ilike ${pattern}
            ${matchesBySimilarity(input.q) ? sql`or ${closeness} >= ${NAME_SIMILARITY}` : sql``})
     order by ${matchTier(input.q, name)} desc, ${closeness} desc, v.name, v.id
     limit ${input.limit}`;
}

/** Whether the caller opens the procurement screens, as the menu asks. */
export function opensProcurement(ctx: Ctx): boolean {
  return hasGrant(ctx.principal.permissions, 'inventory.stock.read', 'own');
}
