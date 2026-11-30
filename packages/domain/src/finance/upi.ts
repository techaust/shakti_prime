import type { Money } from '@shakti/contracts';

/** What a payment reminder's UPI link pays, and the note the customer's app shows with it. */
export interface UpiPayment {
  /** The company's UPI id (`entities.upi_id`). */
  upiId: string;
  /** The name the customer's app shows for the payee: the company's brand name. */
  payee: string;
  amount: Money;
  /** The proforma's number, or the order's when it has no live proforma. */
  note: string;
}

/**
 * The UPI intent link of a payment reminder (docs/03-roadmap-appendix/phase5.md §7.2, NPCI's
 * deep-link form): `upi://pay?pa=<UPI id>&pn=<company>&am=<amount>&tn=<proforma no>`. The UPI id
 * goes as it is (its letters, digits, `.`, `-`, `_` and `@` need no escaping, and some apps refuse
 * an escaped `@`); the name and the note are percent-encoded. It only invites payment: a payment
 * is recorded only from a Tally receipt (question 4 (a)).
 */
export function upiIntentLink(payment: UpiPayment): string {
  return [
    `upi://pay?pa=${payment.upiId}`,
    `pn=${encodeURIComponent(payment.payee)}`,
    `am=${payment.amount}`,
    `tn=${encodeURIComponent(payment.note)}`,
  ].join('&');
}
