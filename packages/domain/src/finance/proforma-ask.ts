import type { MilestoneLoanGate, Money, PaymentMilestoneState } from '@shakti/contracts';
import { moneyFromPaise, toPaise } from '../money/paise';

/** One payment of the order, as far as asking for it goes. */
export interface AskedPayment {
  amount: Money;
  /** What receipts have paid of it. */
  paidAmount: Money;
  /** The day it fell due; null while it waits. */
  dueOn: string | null;
  state: PaymentMilestoneState;
  /** What the customer's loan must reach first; null when no loan holds the payment back. */
  waitsForLoan: Exclude<MilestoneLoanGate, 'none'> | null;
}

/**
 * What a proforma asks its reader to pay. `positions` and `position` count the payments the paper
 * lists, from 1, and `of` is how many it lists.
 */
export type ProformaAsk =
  /** What is unpaid of the payments that are due, and what was received of them. */
  | { kind: 'now'; amount: Money; received: Money; positions: number[]; of: number }
  /** Nothing is due yet: the next payment, for its reader to know. */
  | { kind: 'next'; amount: Money; position: number; of: number }
  /** Nothing is due, and the next payment waits for the customer's loan: its amount is not named. */
  | {
      kind: 'loan';
      until: NonNullable<AskedPayment['waitsForLoan']>;
      position: number;
      of: number;
    }
  /** The order has no payment plan: its total. */
  | { kind: 'total'; amount: Money }
  /** Every payment is settled, or the order's total is zero. */
  | { kind: 'settled' }
  /** Nobody is to pay against a cancelled proforma. */
  | { kind: 'cancelled' };

/** Whether the paper lists a payment: a waived one is no longer asked for. */
export const isListedPayment = (payment: { state: PaymentMilestoneState }): boolean =>
  payment.state !== 'waived';

/**
 * What to pay now on a proforma (docs/03-roadmap-appendix/phase5.md §6.1): the unpaid part of the
 * payments that fell due. A payment that has no due day yet is not due, even when some of it was
 * paid early, and neither is one the customer's loan holds back, which are the rules of the payment
 * reminders too.
 */
export function proformaAsk(proforma: {
  cancelled: boolean;
  grandTotal: Money;
  payments: readonly AskedPayment[];
}): ProformaAsk {
  if (proforma.cancelled) return { kind: 'cancelled' };
  if (proforma.payments.length === 0) {
    return toPaise(proforma.grandTotal) > 0n
      ? { kind: 'total', amount: proforma.grandTotal }
      : { kind: 'settled' };
  }
  const listed = proforma.payments.filter(isListedPayment);
  const open = listed
    .map((payment, index) => ({
      position: index + 1,
      due:
        payment.dueOn !== null &&
        payment.waitsForLoan === null &&
        (payment.state === 'due' || payment.state === 'part_paid'),
      waitsForLoan: payment.waitsForLoan,
      settled: payment.state === 'paid' || payment.state === 'cancelled',
      left: toPaise(payment.amount) - toPaise(payment.paidAmount),
      received: toPaise(payment.paidAmount),
    }))
    .filter((payment) => !payment.settled && payment.left > 0n);
  const due = open.filter((payment) => payment.due);
  if (due.length > 0) {
    return {
      kind: 'now',
      amount: moneyFromPaise(due.reduce((sum, payment) => sum + payment.left, 0n)),
      received: moneyFromPaise(due.reduce((sum, payment) => sum + payment.received, 0n)),
      positions: due.map((payment) => payment.position),
      of: listed.length,
    };
  }
  const next = open[0];
  if (next === undefined) return { kind: 'settled' };
  const place = { position: next.position, of: listed.length };
  return next.waitsForLoan === null
    ? { kind: 'next', amount: moneyFromPaise(next.left), ...place }
    : { kind: 'loan', until: next.waitsForLoan, ...place };
}
