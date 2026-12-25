import type { LoanGateAnswer } from '../../finance/plan-milestones';
import { allOf, defineMachine, reasonGiven, type Guard } from '../define-machine';

export const PAYMENT_MILESTONE_MACHINE_STATES = [
  'pending',
  'due',
  'part_paid',
  'paid',
  'waived',
  'cancelled',
] as const;
export type PaymentMilestoneMachineState = (typeof PAYMENT_MILESTONE_MACHINE_STATES)[number];
export type PaymentMilestoneEvent =
  | 'plan'
  | 'fall_due'
  | 'uninvoice'
  | 'pay_part'
  | 'pay'
  | 'unpay_part'
  | 'unpay'
  | 'unpay_pending'
  | 'let_go'
  | 'waive'
  | 'cancel';

/** What the milestone commands preload for the guards. */
export interface PaymentMilestoneRecord {
  state: PaymentMilestoneMachineState | null;
  /** The moment its due rule names has come (`milestoneRuleMet()`). */
  ruleMet: boolean;
  /** Whether the order's loan holds it back (`milestoneLoanAnswer()`). */
  loanGate: LoanGateAnswer;
  /** It fell due before it was paid (`due_on` is set); read when a payment is undone (TC3). */
  fellDue?: boolean;
  /** A dispatch waits for it, and it was not let go yet; read when the goods are let go. */
  holdsGoods?: boolean;
}

export interface PaymentMilestoneParams {
  reason?: string | null;
}

const fallsDue: Guard<PaymentMilestoneRecord, PaymentMilestoneParams> = {
  description:
    "its due rule's moment has come (the order confirmed, ready to dispatch, installed, or the days after the invoice passed), and the order's loan does not hold it back (its loan gate, `sanctioned` or `disbursed`, not yet reached by the loan `app.order_loan_gate()` names, unless no loan is on the order or its gates were waived)",
  check: (record) =>
    record.ruleMet && record.loanGate !== 'pending'
      ? undefined
      : { code: 'conflict', reason: 'milestone_not_due' },
};

const hadFallenDue: Guard<PaymentMilestoneRecord, PaymentMilestoneParams> = {
  description: 'it fell due before it was paid (`due_on` is set)',
  check: (record) =>
    record.fellDue === true ? undefined : { code: 'conflict', reason: 'milestone_not_due' },
};

const neverFellDue: Guard<PaymentMilestoneRecord, PaymentMilestoneParams> = {
  description: 'it was paid before it fell due (`due_on` is not set)',
  check: (record) =>
    record.fellDue === true ? { code: 'conflict', reason: 'milestone_fell_due' } : undefined,
};

const holdsGoods: Guard<PaymentMilestoneRecord, PaymentMilestoneParams> = {
  description: 'the dispatch waits for it: it is asked for before dispatch and was not let go yet',
  check: (record) =>
    record.holdsGoods === true
      ? undefined
      : { code: 'conflict', reason: 'payment_not_holding_goods' },
};

const LET_GO_EFFECTS = [
  {
    key: 'set_let_go',
    description:
      'keep who let the goods go, when and why (audited); a dispatch no longer waits for it, what is owed stays, and it is due from that day where it had no day',
  },
] as const;

/**
 * A payment milestone of an order (docs/03-roadmap-appendix/phase5.md §5, §6.1, question 6 (a)):
 * planned from the company's terms when the order is confirmed, due by its rule, paid from Tally
 * receipts (TC3) or waived by the Executive. A receipt or credit note undone (TC3: Accounts unlink it,
 * or Tally changed or removed it) takes back what it paid.
 */
export const paymentMilestoneMachine = defineMachine<
  PaymentMilestoneMachineState,
  PaymentMilestoneEvent,
  PaymentMilestoneRecord,
  PaymentMilestoneParams
>({
  name: 'payment_milestone',
  title: 'Payment milestone',
  summary:
    "`payment_milestones.state`. One step of an order's payment terms: its share of the total, when it falls due and whether a customer loan may hold it back. An unpaid before-dispatch milestone keeps the order's dispatch from leaving until the Executive lets the goods go (`app.order_dispatch_payment_gate()`).",
  sources: [
    'docs/03-roadmap-appendix/phase5.md §5, §6.1, question 6 (a)',
    'PRD FIN-01',
    'DATABASE §6.7 `payment_milestones`',
  ],
  states: PAYMENT_MILESTONE_MACHINE_STATES,
  initial: 'pending',
  terminal: ['waived', 'cancelled'],
  stateNotes: {
    pending: 'Waits for its due rule, or for a customer loan that holds it back.',
    part_paid: 'Tally receipts paid part of it (TC3).',
    cancelled: 'Its order was cancelled while it still waited for money.',
  },
  stored: { table: 'payment_milestones', stateColumn: 'state' },
  transitions: [
    {
      from: 'new',
      event: 'plan',
      to: 'pending',
      permission: 'finance.payment.write',
      scope: 'entity',
      system: true,
      effects: [
        {
          key: 'split',
          description:
            "the order's total shared by the steps: fixed amounts first, then the percentages of the rest, each rounded to the rupee, the last taking what is left, so the milestones add up to the total",
        },
      ],
      note: "Planned once per order from the company's current terms for its segment (or the named default), by the platform when the order is confirmed or by Accounts by hand.",
    },
    {
      from: ['pending'],
      event: 'fall_due',
      to: 'due',
      permission: 'finance.payment.write',
      scope: 'entity',
      system: true,
      guard: fallsDue,
      effects: [{ key: 'set_due_on', description: 'record the day it fell due (IST)' }],
      note: 'An on-confirmation milestone falls due as it is planned; every other one when the platform follows its order (`finance.order.follow`): after the first challan, a delivery, a match, a move of its loan, and once a day.',
    },
    {
      from: ['part_paid'],
      event: 'fall_due',
      to: 'part_paid',
      permission: null,
      system: true,
      guard: fallsDue,
      effects: [{ key: 'set_due_on', description: 'record the day it fell due (IST)' }],
      note: 'Paid in part before its day: it stays part paid, and what is left is asked for from that day.',
    },
    {
      from: ['due'],
      event: 'uninvoice',
      to: 'pending',
      permission: null,
      system: true,
      effects: [{ key: 'clear_due_on', description: 'forget the day of the invoice that went' }],
      note: 'The match of the invoice it asked for was undone, so it waits for another.',
      proposed: true,
    },
    {
      from: ['part_paid'],
      event: 'uninvoice',
      to: 'part_paid',
      permission: null,
      system: true,
      effects: [{ key: 'clear_due_on', description: 'forget the day of the invoice that went' }],
      note: 'As above, for one paid in part.',
      proposed: true,
    },
    {
      from: ['paid'],
      event: 'uninvoice',
      to: 'paid',
      permission: null,
      system: true,
      effects: [{ key: 'clear_due_on', description: 'forget the day of the invoice that went' }],
      note: 'As above, for one paid whole: should its payment be undone too, it waits for an invoice.',
      proposed: true,
    },
    {
      from: ['pending', 'due', 'part_paid'],
      event: 'pay_part',
      to: 'part_paid',
      permission: null,
      system: true,
      note: 'A Tally receipt applied to it, short of its amount (TC3).',
      proposed: true,
    },
    {
      from: ['pending', 'due', 'part_paid'],
      event: 'pay',
      to: 'paid',
      permission: null,
      system: true,
      note: 'Tally receipts applied to it reach its amount (TC3).',
    },
    {
      from: ['paid'],
      event: 'unpay_part',
      to: 'part_paid',
      permission: null,
      system: true,
      note: 'A receipt or credit note applied to it was undone and others still pay part of it (TC3).',
      proposed: true,
    },
    {
      from: ['part_paid', 'paid'],
      event: 'unpay',
      to: 'due',
      permission: null,
      system: true,
      guard: hadFallenDue,
      note: 'Every receipt or credit note applied to it was undone; it is due again (TC3).',
      proposed: true,
    },
    {
      from: ['part_paid', 'paid'],
      event: 'unpay_pending',
      to: 'pending',
      permission: null,
      system: true,
      guard: neverFellDue,
      note: 'Every receipt or credit note applied to it was undone before it fell due; it waits again (TC3).',
      proposed: true,
    },
    {
      from: ['pending', 'due'],
      event: 'let_go',
      to: 'due',
      permission: 'finance.payment.write',
      scope: 'all',
      guard: allOf(reasonGiven(), holdsGoods),
      emits: 'finance.milestone.let_go',
      effects: LET_GO_EFFECTS,
    },
    {
      from: ['part_paid'],
      event: 'let_go',
      to: 'part_paid',
      permission: 'finance.payment.write',
      scope: 'all',
      guard: allOf(reasonGiven(), holdsGoods),
      emits: 'finance.milestone.let_go',
      effects: LET_GO_EFFECTS,
    },
    {
      from: ['pending', 'due', 'part_paid'],
      event: 'waive',
      to: 'waived',
      permission: 'finance.payment.write',
      scope: 'all',
      guard: reasonGiven(),
      emits: 'finance.milestone.waived',
      effects: [
        {
          key: 'set_waiver',
          description:
            'keep who waived it, when and why (audited); a dispatch no longer waits for it',
        },
      ],
    },
    {
      from: ['pending', 'due', 'part_paid'],
      event: 'cancel',
      to: 'cancelled',
      permission: null,
      system: true,
      note: 'The platform, when its order is cancelled (`finance.order.settle_cancelled` on `sales.order.cancelled`).',
      proposed: true,
    },
  ],
});
