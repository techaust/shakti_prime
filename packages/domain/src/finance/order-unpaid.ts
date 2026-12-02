import type { CommandContext } from '../command/context';

// HR3 (docs/03-roadmap-appendix/phase5.md §8.3): an undone Tally voucher that leaves owing again an
// order that owed nothing tells the incentive engine (`finance.order.unpaid`), whose worker
// withdraws what the order's payment had released. TC3's undo notes the order as it happens; the
// command that undid it emits the event once its work is done, so the event is the command's own.

interface UnpaidOrder {
  orderId: string;
  entityId: number;
  voucherId: string;
}

const noted = new WeakMap<CommandContext, UnpaidOrder[]>();

/** Notes an order an undo left owing again, for the running command to emit. */
export function noteOrderUnpaid(ctx: CommandContext, order: UnpaidOrder): void {
  noted.set(ctx, [...(noted.get(ctx) ?? []), order]);
}

/** Emits `finance.order.unpaid` for each order the command's undos left owing again, once. */
export function emitOrdersUnpaid(ctx: CommandContext): void {
  for (const order of noted.get(ctx) ?? []) {
    ctx.emit({
      type: 'finance.order.unpaid',
      entityId: order.entityId,
      aggregateType: 'sales_order',
      aggregateId: order.orderId,
      payload: { voucherId: order.voucherId },
    });
  }
  noted.delete(ctx);
}
