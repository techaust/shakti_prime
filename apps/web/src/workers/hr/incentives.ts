import type { DeliveredEvent } from '@shakti/contracts';
import {
  cancelOrderIncentives,
  copyPartnerIncentive,
  executeCommand,
  releaseOrderIncentives,
  withdrawOrderIncentives,
} from '@shakti/domain';
import type { EventHandlerContext } from '../events/registry';

// HR3: the incentive ledger moved as each accrual's confirming event arrives
// (docs/03-roadmap-appendix/phase5.md §8.3), as `system:workers` of the event's company with the
// platform-only `hr.incentives.process`. Each command reads the order as it stands, so a repeated
// or late delivery ends where the order is, and an event moves an accrual once.

/** The order's event as the commands take it: the order, and the event's id. */
const orderEvent = (event: DeliveredEvent) => ({
  entityId: event.entityId,
  orderId: event.aggregateId,
  eventId: event.id,
});

const scope = (event: DeliveredEvent, ctx: EventHandlerContext) => ({
  entityIds: [event.entityId],
  requestId: ctx.requestId,
});

/** `finance.order.paid`: the order's parts released on payment, and its partner's copy. */
export async function handleOrderPaidIncentives(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
): Promise<void> {
  await executeCommand(ctx.principal, scope(event, ctx), releaseOrderIncentives, orderEvent(event));
}

/** `finance.order.unpaid`: what the order's payment released is withdrawn. */
export async function handleOrderUnpaidIncentives(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
): Promise<void> {
  await executeCommand(
    ctx.principal,
    scope(event, ctx),
    withdrawOrderIncentives,
    orderEvent(event),
  );
}

/** `sales.order.cancelled`: the order's parts not released are cancelled. */
export async function handleOrderCancelledIncentives(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
): Promise<void> {
  await executeCommand(ctx.principal, scope(event, ctx), cancelOrderIncentives, orderEvent(event));
}

/** `sales.commission.accrued`: a referral partner's commission copied into the ledger. */
export async function handleCommissionAccrued(
  event: DeliveredEvent,
  ctx: EventHandlerContext,
): Promise<void> {
  await executeCommand(ctx.principal, scope(event, ctx), copyPartnerIncentive, {
    entityId: event.entityId,
    commissionAccrualId: event.aggregateId,
    eventId: event.id,
  });
}
