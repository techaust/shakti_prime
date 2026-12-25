import type { DeliveredEvent } from '@shakti/contracts';
import { executeCommand, followOrder, settleCancelledOrder } from '@shakti/domain';
import type { EventHandlerContext } from '../events/registry';

/**
 * `sales.order.cancelled`: the order's live proforma and its waiting payments are cancelled with
 * it (FN1, the review of 27-11-2026, finding 6), as `system:workers`. A repeated delivery changes
 * nothing.
 */
export async function handleOrderCancelledFinance(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
): Promise<void> {
  await executeCommand(
    ctx.principal,
    { entityIds: [event.entityId], requestId: ctx.requestId },
    settleCancelledOrder,
    { entityId: event.entityId, orderId: event.aggregateId },
  );
}

/**
 * A step of an order that its money follows (`finance.order.follow`), of an event whose payload names
 * `salesOrderId`: a dispatch made ready or delivered (`inventory.dispatch.readied`,
 * `inventory.dispatch.delivered`), its goods come back (`inventory.return.received`,
 * `inventory.return.answered`), or its customer's loan moved (J2's `crm.loan.sanctioned`,
 * `crm.loan.disbursed` and `crm.loan.gates_released`). A payment before dispatch falls due as the
 * goods stand ready, one its loan held as the loan lets it go, and an order whose invoice came while
 * the goods were on the road is invoiced as they arrive. A transfer between hubs has no order. A
 * repeated delivery changes nothing.
 */
export async function handleOrderMoved(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
): Promise<void> {
  const orderId = event.payload.salesOrderId;
  if (typeof orderId !== 'string') return;
  await executeCommand(
    ctx.principal,
    { entityIds: [event.entityId], requestId: ctx.requestId },
    followOrder,
    { entityId: event.entityId, orderId },
  );
}
