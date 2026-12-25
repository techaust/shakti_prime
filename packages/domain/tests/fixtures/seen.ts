// What a person was shown of a purchase order, a delivery, a stock count or a return, which its
// approval, its post or its step names (docs/03-roadmap-appendix/phase3.md §7.2, §7.3), read as the
// person who sends it.
import type { Principal, ReturnAnswer } from '@shakti/contracts';
import { asMigrator, asPrincipal, principalFor } from '@shakti/db/testing';
import { getStockCountReview } from '../../src/queries/inventory/counts';
import { readReturnSheet } from '../../src/queries/inventory/returns';
import { getPurchaseOrder, getReceiveGoods } from '../../src/queries/procurement/order-queries';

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

/**
 * What the receiving page shows as in already, for `procurement.grn.post`: each line's received
 * quantity, as the page's own read gives it to the person who receives.
 */
export async function receivedSeen(purchaseOrderId: string) {
  const [order] = await asMigrator(
    (m) =>
      m<
        { entity_id: number }[]
      >`select entity_id from purchase_orders where id = ${purchaseOrderId}`,
  );
  const { received } = await asPrincipal(
    principalFor('inventory_manager', [order?.entity_id ?? 0]),
    (ctx) => getReceiveGoods(ctx, { purchaseOrderId }),
  );
  return { received };
}

/** What the page of a return shows of it, as `inventory.return.update` takes it. */
export const returnShown =
  (entityId: number, returnId: string) => async (ctx: Parameters<typeof readReturnSheet>[0]) => {
    const { reason, lines } = await readReturnSheet(ctx, { entityId, returnId });
    return {
      reason,
      lines: lines.map(({ itemId, qty, binCode, serials }) => ({
        itemId,
        qty,
        binCode,
        serialNos: serials.map((s) => s.serialNo),
      })),
    };
  };

/** The input of `inventory.return.receive`: every line answered the same, sent again if not told. */
export async function returnReceived(
  reader: Principal,
  entityId: number,
  returnId: string,
  answer: ReturnAnswer = 'again',
) {
  const { lines } = await asPrincipal(reader, (ctx) =>
    readReturnSheet(ctx, { entityId, returnId }),
  );
  return {
    ...(await returnSeen(reader, entityId, returnId)),
    answers: lines.map((l) => ({ lineId: l.id, answer })),
  };
}

/** The input of `inventory.return.send` for the return as `reader` reads it now. */
export async function returnSeen(reader: Principal, entityId: number, returnId: string) {
  const { lines } = await asPrincipal(reader, returnShown(entityId, returnId));
  return { entityId, returnId, seen: { lines } };
}
