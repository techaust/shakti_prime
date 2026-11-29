import { describe, expect, it } from 'vitest';
import { upiIntentLink } from './upi';

describe('upiIntentLink', () => {
  it('pays the company’s UPI id the amount still due, noting the proforma', () => {
    expect(
      upiIntentLink({
        upiId: 'agrosolar.hub@okaxis',
        payee: 'Agro Solar Hub',
        amount: '34104.50',
        note: 'ASH/PI/2026-27/0007',
      }),
    ).toBe(
      'upi://pay?pa=agrosolar.hub@okaxis&pn=Agro%20Solar%20Hub&am=34104.50&tn=ASH%2FPI%2F2026-27%2F0007',
    );
  });

  it('escapes a name or note that would break the link', () => {
    const link = upiIntentLink({
      upiId: 'pay@ybl',
      payee: 'A & B = C?',
      amount: '1.00',
      note: 'x&am=999',
    });
    expect(link).toBe('upi://pay?pa=pay@ybl&pn=A%20%26%20B%20%3D%20C%3F&am=1.00&tn=x%26am%3D999');
    expect(new URL(link.replace('upi://pay', 'https://u.test/pay')).searchParams.get('am')).toBe(
      '1.00',
    );
  });
});
