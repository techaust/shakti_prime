// What a person was shown of a purchase order or a stock count, which its approval or its post
// names (docs/03-roadmap-appendix/phase3.md §7.2, §7.3), read as the person who sends it.
import type { Principal } from '@shakti/contracts';
import { asPrincipal } from '@shakti/db/testing';
import { getStockCountReview } from '../../src/queries/inventory/counts';
import { getPurchaseOrder } from '../../src/queries/procurement/order-queries';

/** The input of `procurement.po.approve` for the order as `reader` reads it now. */
export async function orderSeen(reader: Principal, purchaseOrderId: string) {
  const order = await asPrincipal(reader, (ctx) => getPurchaseOrder(ctx, { purchaseOrderId }));
  return {
    purchaseOrderId,
    seenTotal: ('totals' in order ? order.totals?.grandTotal : undefined) ?? null,
    seenUpdatedAt: order.updatedAt,
  };
}

/** The input of `inventory.count.post` for the count as `reader` reviews it now. */
export async function countSeen(reader: Principal, countId: string) {
  const { lines } = await asPrincipal(reader, (ctx) => getStockCountReview(ctx, { countId }));
  return { countId, seenChanges: lines.filter((l) => Number(l.variance ?? 0) !== 0).length };
}
