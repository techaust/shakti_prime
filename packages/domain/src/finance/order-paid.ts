import type { CommandContext } from '../command/context';

/** An order a receipt left owing nothing. */
export interface PaidInFull {
  orderId: string;
  entityId: number;
  voucherId: string;
}

/** Emits `finance.order.paid` for whoever waits for it, when a receipt left an order owing nothing. */
export function emitOrderPaid(ctx: CommandContext, paid: PaidInFull | null): void {
  if (paid === null) return;
  ctx.emit({
    type: 'finance.order.paid',
    entityId: paid.entityId,
    aggregateType: 'sales_order',
    aggregateId: paid.orderId,
    payload: { voucherId: paid.voucherId },
  });
}
