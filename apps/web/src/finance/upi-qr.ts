import { createHmac, timingSafeEqual } from 'node:crypto';

// FN3 collections (docs/03-roadmap-appendix/phase5.md §7.2): the QR code of a payment reminder's
// UPI link, drawn by the BOS at an address Meta fetches it from when it sends the template's
// header picture. The address carries the link itself and an expiry, signed with the WhatsApp
// button secret under a label of its own, so no row is read, nothing is stored, and the route
// draws only links the platform signed (never anyone's text). A UPI link names the company's UPI
// id, an amount and a proforma's number: nothing about the customer.

/** Where the QR codes are drawn. */
export const UPI_QR_PATH = '/api/v1/pay/qr';

/** How long a signed address keeps working: Meta fetches it at once, the week covers its retries. */
export const UPI_QR_VALID_MS = 7 * 24 * 60 * 60 * 1000;

/** The longest link the route draws (a UPI id, a company's name, an amount and a number). */
const LINK_MAX = 512;

const LINK_PATTERN = /^upi:\/\/pay\?pa=[A-Za-z0-9._@-]+&[A-Za-z0-9=&%._~!*'()-]+$/;

const signature = (secret: string, body: string): string =>
  createHmac('sha256', `upi-qr:${secret}`).update(body).digest('base64url');

/** Whether a string is a UPI link the reminders make (`upiIntentLink()`). */
export function isUpiLink(link: string): boolean {
  return link.length <= LINK_MAX && LINK_PATTERN.test(link);
}

/** The address of a UPI link's QR code on the site, valid for `UPI_QR_VALID_MS` from `now`. */
export function upiQrUrl(siteUrl: string, secret: string, link: string, now: Date): string {
  if (!isUpiLink(link)) throw new RangeError('not a UPI link');
  const body = `${Buffer.from(link).toString('base64url')}.${String(now.getTime() + UPI_QR_VALID_MS)}`;
  return new URL(`${UPI_QR_PATH}/${body}.${signature(secret, body)}`, siteUrl).toString();
}

/** The UPI link an address's token was signed for, or null when it is not one, altered or old. */
export function upiLinkOf(secret: string, token: string, now: Date): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [encoded = '', expires = '', given = ''] = parts;
  const body = `${encoded}.${expires}`;
  const expected = Buffer.from(signature(secret, body));
  const actual = Buffer.from(given);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  if (!/^\d{1,15}$/.test(expires) || Number(expires) < now.getTime()) return null;
  const link = Buffer.from(encoded, 'base64url').toString('utf8');
  return isUpiLink(link) ? link : null;
}
