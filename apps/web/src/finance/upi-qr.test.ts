import { describe, expect, it } from 'vitest';
import { isUpiLink, UPI_QR_VALID_MS, upiLinkOf, upiQrUrl } from './upi-qr';

// A low-entropy phrase, so the secret scan never mistakes it for a real key (CLAUDE.md).
const SECRET = 'upi-qr-test-button-secret-phrase';
const LINK =
  'upi://pay?pa=fn3.test@okaxis&pn=Agro%20Solar%20Hub&am=25000.00&tn=ASH%2FPI%2F2026-27%2F0001';
const NOW = new Date('2026-11-29T04:00:00Z');

const tokenOf = (url: string) => new URL(url).pathname.split('/').at(-1) ?? '';

describe('the QR code address of a reminder’s UPI link', () => {
  it('signs the link on the site and reads it back within the week', () => {
    const url = upiQrUrl('https://bos.test', SECRET, LINK, NOW);
    expect(url).toMatch(/^https:\/\/bos\.test\/api\/v1\/pay\/qr\/[\w-]+\.\d+\.[\w-]+$/);
    expect(upiLinkOf(SECRET, tokenOf(url), NOW)).toBe(LINK);
    expect(upiLinkOf(SECRET, tokenOf(url), new Date(NOW.getTime() + UPI_QR_VALID_MS - 1))).toBe(
      LINK,
    );
  });

  it('refuses an old, altered or foreign address', () => {
    const token = tokenOf(upiQrUrl('https://bos.test', SECRET, LINK, NOW));
    expect(upiLinkOf(SECRET, token, new Date(NOW.getTime() + UPI_QR_VALID_MS + 1))).toBeNull();
    expect(upiLinkOf('another-secret-phrase-entirely', token, NOW)).toBeNull();
    const [encoded = '', expires = '', sig = ''] = token.split('.');
    const other = Buffer.from(LINK.replace('am=25000.00', 'am=1.00')).toString('base64url');
    expect(upiLinkOf(SECRET, `${other}.${expires}.${sig}`, NOW)).toBeNull();
    expect(upiLinkOf(SECRET, `${encoded}.${String(Number(expires) + 1)}.${sig}`, NOW)).toBeNull();
    expect(upiLinkOf(SECRET, 'not-a-token', NOW)).toBeNull();
  });

  it('draws only UPI links', () => {
    expect(isUpiLink(LINK)).toBe(true);
    expect(isUpiLink('https://example.test/pay')).toBe(false);
    expect(isUpiLink('upi://pay?pa=x@y&tn=<script>')).toBe(false);
    expect(() => upiQrUrl('https://bos.test', SECRET, 'javascript:alert(1)', NOW)).toThrow();
  });
});
