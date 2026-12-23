import {
  DispatchHoldsDto,
  hasGrant,
  ReadDispatchHoldsInput,
  type DispatchGatesDto,
} from '@shakti/contracts';
import type { RequestContext } from '@shakti/db';
import {
  dispatchRecord,
  paymentGateOpen,
  readDispatch,
} from '../../commands/inventory/dispatch-shared';
import { departureHolds } from '../../stock/departure-holds';
import { parseQueryInput } from '../parse-input';
import { dispatchGateFacts, readDispatchGates, type DispatchGateFacts } from './dispatch-gates';

type Ctx = Pick<RequestContext, 'tx' | 'principal' | 'entityIds'>;

/** The gates as a reader who sends nothing off may know them: what they may not read holds nothing. */
function knownGates(gates: DispatchGatesDto): DispatchGateFacts {
  return {
    loanGateRequired: gates.loan?.dispatch === 'pending',
    loanGateMet: false,
    loanRejected: gates.loan?.reason === 'loan_rejected',
    dcrSerialsRequired: gates.dcr?.required ?? false,
    dcrSerialsValidated: gates.dcr?.problems.length === 0,
    dcrProblems: [],
  };
}

/**
 * `inventory.dispatch.holds`: what keeps a ready dispatch from leaving now, for its sheet
 * (docs/03-roadmap-appendix/phase3.md §8.1). A holder of `inventory.dispatch.write` is answered
 * from the facts `inventory.dispatch.depart` reads, so the sheet offers Send off exactly when the
 * gate would let the dispatch go in the vehicle its e-way bill names (the vehicle is asked for as
 * it leaves). Any other reader of the dispatch is told the holds they may read: the payment with
 * `finance.read`, the loan and the panels as `readDispatchGates()` answers them. Reasons only, and
 * none for a dispatch in another state. On both pools.
 */
export async function readDispatchHolds(
  ctx: Ctx,
  rawInput: unknown,
  now: Date = new Date(),
): Promise<DispatchHoldsDto> {
  const input = parseQueryInput(ReadDispatchHoldsInput, rawInput, 'inventory.dispatch.holds');
  const d = await readDispatch(ctx, input.entityId, input.dispatchId);
  if (d.state !== 'ready') return { dispatchId: d.id, holds: [] };
  const grants = ctx.principal.permissions;
  const sends = hasGrant(grants, 'inventory.dispatch.write', 'entity');
  const readsPayment = sends || hasGrant(grants, 'finance.read', 'own');
  const record = dispatchRecord(d, {
    vehicleNo: d.ewayVehicleNo,
    paymentGateOpen: readsPayment && (await paymentGateOpen(ctx.tx, d.salesOrderId)),
    gates: sends
      ? await dispatchGateFacts(ctx, d)
      : knownGates(await readDispatchGates(ctx, input)),
  });
  return DispatchHoldsDto.parse({ dispatchId: d.id, holds: departureHolds(record, now) });
}
