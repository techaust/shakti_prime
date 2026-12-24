import { HIDDEN_AMOUNT } from '@shakti/contracts';

/*
 * Money in a message the platform sent by itself (an order's total, a quote's, a payment due, the
 * answer to STATUS), hidden from whoever reads no order's amounts (docs/07-security.md §3.2). The
 * worker writes every one of them with the rupee mark (`formatRupees()`), so any template's money
 * is found by how it is written and a later template needs nothing here. Numbers of quotes and
 * orders, dates and codes carry no mark and stay.
 */

const SCALE = '(?:lakhs?|lacs?|crores?)';
const FIGURES = '\\d[\\d,]*(?:\\.\\d+)?';

/** A figure after a rupee mark, or before a word that makes it money. */
const AMOUNT = new RegExp(
  `-?(?:₹|\\brs\\.?|\\binr)\\s*${FIGURES}(?:\\s*${SCALE}\\b)?|${FIGURES}\\s*(?:${SCALE}|rupees?)\\b`,
  'giu',
);
/** The amount a UPI payment link asks for (`upiLink()`); the link reads as well without it. */
const UPI_AMOUNT = /(upi:\/\/pay\?\S*?)&am=[^&\s]*/giu;

/** The text with every amount of money in it replaced by `HIDDEN_AMOUNT`. */
export function hideAmounts(text: string): string {
  return text.replace(UPI_AMOUNT, '$1').replace(AMOUNT, HIDDEN_AMOUNT);
}
