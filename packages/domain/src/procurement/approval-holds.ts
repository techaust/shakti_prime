import {
  DomainError,
  PurchaseOrderApprovalHoldSchema,
  type Principal,
  type PurchaseOrderApprovalHold,
} from '@shakti/contracts';
import { findTransition } from '../state-machines/define-machine';
import {
  purchaseOrderMachine,
  type PurchaseOrderRecord,
} from '../state-machines/machines/purchase-order';

/** The facts that settle each hold, so the guard goes on to the next check. */
const SETTLED: Record<PurchaseOrderApprovalHold, Partial<PurchaseOrderRecord>> = {
  po_lines_missing: { lineCount: 1, linesComplete: true, grandTotalPaise: 0n },
  po_lines_incomplete: { lineCount: 1, linesComplete: true, grandTotalPaise: 0n },
  po_self_approval: { draftedBy: '' },
  po_approval_limit: { grandTotalPaise: 0n },
};

/**
 * Everything that keeps `principal` from approving a draft, in the order the machine's own guard
 * asks: the guard is asked again with each refusal settled, so what the sheet says is what the
 * command would refuse, never a second copy of the rule. Empty for an order in any other state.
 * The answer depends on the order's total, so it goes only to a reader of supplier rates.
 */
export function approvalHolds(
  record: PurchaseOrderRecord,
  principal: Principal,
  now: Date,
): PurchaseOrderApprovalHold[] {
  if (record.state !== 'draft') return [];
  const guard = findTransition(purchaseOrderMachine, 'draft', 'approve')?.guard;
  const holds: PurchaseOrderApprovalHold[] = [];
  let facts = record;
  for (;;) {
    const refusal = guard?.check(facts, {
      actor: { kind: 'principal', principal },
      now,
      params: {},
    });
    if (refusal === undefined) return holds;
    const hold = PurchaseOrderApprovalHoldSchema.safeParse(refusal.reason);
    if (!hold.success || holds.includes(hold.data)) {
      throw new DomainError('internal', `the approval's ${refusal.reason} names no hold`);
    }
    holds.push(hold.data);
    facts = { ...facts, ...SETTLED[hold.data] };
  }
}
