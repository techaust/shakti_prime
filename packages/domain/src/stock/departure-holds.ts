import { DispatchGateHoldSchema, DomainError, type DispatchGateHold } from '@shakti/contracts';
import { findTransition } from '../state-machines/define-machine';
import { dispatchMachine, type DispatchRecord } from '../state-machines/machines/dispatch';

/** The facts that settle each hold, so the guard goes on to the next check. */
const SETTLED: Record<DispatchGateHold, Partial<DispatchRecord>> = {
  eway_bill_required: { ewayRequired: false },
  vehicle_required: { ewayRequired: false },
  eway_bill_not_yet_valid: { ewayRequired: false },
  eway_bill_expired: { ewayRequired: false },
  payment_milestone_open: { paymentGateOpen: false },
  loan_gate_pending: { loanGateRequired: false },
  loan_rejected: { loanGateRequired: false },
  dcr_serials_unvalidated: { dcrSerialsRequired: false },
};

/**
 * Everything that keeps a ready dispatch from leaving, in the order its gate asks. The gate answers
 * with its first refusal only, so the same guard is asked again with that one settled, until it
 * lets the dispatch go: what the sheet names is what the command would refuse, never a second copy
 * of the rule.
 */
export function departureHolds(record: DispatchRecord, now: Date): DispatchGateHold[] {
  const guard = findTransition(dispatchMachine, 'ready', 'depart')?.guard;
  const holds: DispatchGateHold[] = [];
  let facts = record;
  for (;;) {
    const refusal = guard?.check(facts, {
      actor: { kind: 'system', job: 'inventory.dispatch.holds' },
      now,
      params: {},
    });
    if (refusal === undefined) return holds;
    const hold = DispatchGateHoldSchema.safeParse(refusal.reason);
    if (!hold.success || holds.includes(hold.data)) {
      throw new DomainError('internal', `the dispatch gate's ${refusal.reason} names no hold`);
    }
    holds.push(hold.data);
    facts = { ...facts, ...SETTLED[hold.data] };
  }
}
