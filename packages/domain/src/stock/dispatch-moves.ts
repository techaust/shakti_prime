import type { CommandContext } from '../command/context';
import { stockMovedPayload } from './events';

/** At most this many movements ride in one `inventory.stock.moved` event; `count` says how many. */
const EVENT_MOVEMENTS = 200;

/**
 * `inventory.stock.moved` for the movements a dispatch definer posted (D2: a pick, a departure's
 * issue, a transfer's arrival, a cancellation's put-back), when it posted any: their ids, items,
 * bins, quantities and reasons, never a cost.
 */
export async function emitDispatchMoves(
  ctx: CommandContext,
  entityId: number,
  movementIds: readonly string[],
): Promise<void> {
  const first = movementIds[0];
  if (first === undefined) return;
  const payload = await stockMovedPayload(ctx.tx, movementIds.slice(0, EVENT_MOVEMENTS));
  ctx.emit({
    type: 'inventory.stock.moved',
    entityId,
    aggregateType: 'stock_movement',
    aggregateId: first,
    payload: { ...payload, count: movementIds.length },
  });
}
