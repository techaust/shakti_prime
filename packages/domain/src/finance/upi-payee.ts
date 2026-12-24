/**
 * A UPI link that names the payee alone: `upi://pay?pa=<UPI id>&pn=<company>`, written as
 * `upiIntentLink()` writes them. It asks for no money. A company's proof page carries it, so that
 * a wrong UPI ID is found by scanning it before a customer pays it.
 */
export function upiPayeeLink(payee: { upiId: string; name: string }): string {
  return `upi://pay?pa=${payee.upiId}&pn=${encodeURIComponent(payee.name)}`;
}
