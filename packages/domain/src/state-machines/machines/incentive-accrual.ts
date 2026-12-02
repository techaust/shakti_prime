import { INCENTIVE_ACCRUAL_STATES, type IncentiveAccrualState } from '@shakti/contracts';
import { defineMachine, type Guard } from '../define-machine';

export type IncentiveAccrualEvent = 'accrue' | 'release' | 'withdraw' | 'cancel';

/** What the incentive commands preload for the guards. */
export interface IncentiveAccrualRecord {
  state: IncentiveAccrualState | null;
  /** A referral partner's accrual, copied from their commission. */
  partner: boolean;
  /** Its order owes nothing and no receipt paid it: a credit note settled it. */
  settledByCreditNote: boolean;
}

interface CancelParams {
  reason?: string | null;
}

type G = Guard<IncentiveAccrualRecord, CancelParams>;

/**
 * A person cancels by hand only a referral partner's accrual a credit note settled, which no
 * receipt will release (question 1 (a)), and says why; the platform cancels an order's parts
 * when the order is cancelled.
 */
const handCancel: G = {
  description:
    'a person cancels only a referral partner’s accrual whose order a credit note settled, with a reason',
  check: (record, { actor, params }) => {
    if (actor.kind === 'system') return undefined;
    if (!record.partner || !record.settledByCreditNote) {
      return { code: 'conflict', reason: 'incentive_cancel_not_settled' };
    }
    return params.reason?.trim()
      ? undefined
      : { code: 'validation_failed', reason: 'transition_reason_missing' };
  },
};

/**
 * An incentive accrual (docs/03-roadmap-appendix/phase5.md §8.3, PRD HR-03): the state is the
 * accrual's newest row in the ledger, which is append-only, so every move is a new row.
 */
export const incentiveAccrualMachine = defineMachine<
  IncentiveAccrualState,
  IncentiveAccrualEvent,
  IncentiveAccrualRecord,
  CancelParams
>({
  name: 'incentive_accrual',
  title: 'Incentive accrual',
  summary:
    '`incentive_accruals.state`, the newest row of an accrual in the append-only ledger. What a person earned in a closed month under a rule (one order’s part of it for orders and kW), or a referral partner’s commission on an order. It is released only on its confirming event: the order’s Tally receipts paying it in full, or HR confirming the closed month. A release undone by the order owing again is withdrawn, and released again when it is paid again.',
  sources: [
    'docs/03-roadmap-appendix/phase5.md §5, §8.3',
    'PRD HR-03',
    'DATABASE §6.8 `incentive_accruals`',
  ],
  states: INCENTIVE_ACCRUAL_STATES,
  initial: 'accrued',
  terminal: ['cancelled'],
  stored: { table: 'incentive_accruals', stateColumn: 'state' },
  stateNotes: {
    accrued: 'Earned and waiting for its confirming event.',
    released: 'Confirmed and payable; it counts in the month it was released in.',
    withdrawn:
      'Its order owes again after a receipt was undone; a minus in the month it happens.',
    cancelled: 'Its order or the partner’s commission was cancelled, or HR cancelled it.',
  },
  transitions: [
    {
      from: 'new',
      event: 'accrue',
      to: 'accrued',
      permission: null,
      system: true,
      note: 'When a month closes (`hr.incentive.close`), from R1’s figures against the person’s monthly target and the rule in force; when a partner’s commission is recorded (`hr.incentive.copy_partner`). Nil accruals (no target, short of the first slab) never move.',
    },
    {
      from: ['accrued', 'withdrawn'],
      event: 'release',
      to: 'released',
      permission: 'hr.incentive.manage',
      scope: 'all',
      system: true,
      note: 'The platform on `finance.order.paid` for a rule released on payment, once the order’s receipts pay it in full (a credit note alone never does), and for a partner once TC3 released the commission; HR by confirming the closed month (`hr.incentive.confirm_month`) for a rule released then. Once per event.',
    },
    {
      from: ['released'],
      event: 'withdraw',
      to: 'withdrawn',
      permission: null,
      system: true,
      note: 'The platform on `finance.order.unpaid`, when an undone receipt leaves the order owing again. Once per event.',
    },
    {
      from: ['accrued', 'withdrawn'],
      event: 'cancel',
      to: 'cancelled',
      permission: 'hr.incentive.manage',
      scope: 'all',
      system: true,
      guard: handCancel,
      note: 'The platform on `sales.order.cancelled` for the order’s parts not released; HR by hand only for a partner’s accrual a credit note settled (`hr.incentive.cancel`).',
    },
  ],
});
