import { DispatchHoldsDto, ReadDispatchHoldsInput, type DispatchHold } from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  dispatchFactsOf,
  dispatchRecord,
  readDispatch,
  type DispatchFacts,
} from '../../commands/inventory/dispatch-shared';
import { departureHolds } from '../../stock/departure-holds';
import { parseQueryInput } from '../parse-input';
import { knownGatesOf } from './dispatch-gates';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** What keeps each of these ready dispatches from leaving, as far as the reader may know it. */
async function holdsOf(
  ctx: Ctx,
  ready: readonly DispatchFacts[],
  now: Date,
): Promise<Map<string, DispatchHold[]>> {
  const known = await knownGatesOf(ctx, ready);
  return new Map(
    ready.map((d) => {
      const { accountsToClear, ...gates } = known.get(d.id) ?? { accountsToClear: false };
      // Gates that gave no answer are left out, and the record then counts them as closed.
      const holds = departureHolds(
        dispatchRecord(d, { vehicleNo: d.ewayVehicleNo, ...gates }),
        now,
      );
      return [d.id, accountsToClear ? [...holds, 'accounts_to_clear'] : holds];
    }),
  );
}

/**
 * `readDispatchHolds()` for a page of ready dispatches at once (vs-stock, the Dispatch list): two
 * statements however many there are, and the same facts, guards and reader's rights. A dispatch in
 * another state, or not there for the reader, is left out.
 */
export async function dispatchHoldsOf(
  ctx: Ctx,
  dispatchIds: readonly string[],
  now: Date,
): Promise<Map<string, DispatchHold[]>> {
  const dispatches = await dispatchFactsOf(ctx, dispatchIds);
  return holdsOf(
    ctx,
    dispatches.filter((d) => d.state === 'ready'),
    now,
  );
}

/**
 * `inventory.dispatch.holds`: what keeps a ready dispatch from leaving now, for its sheet
 * (docs/03-roadmap-appendix/phase3.md §8.1). A holder of `inventory.dispatch.write` is answered
 * from the facts `inventory.dispatch.depart` reads, so the sheet offers Send off exactly when the
 * gate would let the dispatch go in the vehicle its e-way bill names (the vehicle is asked for as
 * it leaves). Any other reader of the dispatch is told the holds they may read: the payment with
 * `finance.read`, the loan and the panels as `readDispatchGates()` answers them, and, of one they
 * may not read that holds it, only that Accounts sees to it. Reasons only, and none for a dispatch in another state. On both pools.
 */
export async function readDispatchHolds(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<DispatchHoldsDto> {
  const input = parseQueryInput(ReadDispatchHoldsInput, rawInput, 'inventory.dispatch.holds');
  const d = await readDispatch(ctx, input.entityId, input.dispatchId);
  const holds = d.state === 'ready' ? (await holdsOf(ctx, [d], now)).get(d.id) : [];
  return DispatchHoldsDto.parse({ dispatchId: d.id, holds });
}
