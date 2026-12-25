import { describe, expect, it } from 'vitest';
import { upiIntentLink } from './upi';
import { upiPayeeLink } from './upi-payee';

describe('upiPayeeLink', () => {
  it('names the company and its UPI id, and asks for no amount', () => {
    expect(upiPayeeLink({ upiId: 'agrosolar.hub@okaxis', name: 'Agro Solar Hub' })).toBe(
      'upi://pay?pa=agrosolar.hub@okaxis&pn=Agro%20Solar%20Hub',
    );
  });

  it('is the start of the link a customer pays by, whatever the name holds', () => {
    const payee = 'A & B = C?';
    expect(
      upiIntentLink({ upiId: 'pay@ybl', payee, amount: '1.00', note: 'x' }).startsWith(
        `${upiPayeeLink({ upiId: 'pay@ybl', name: payee })}&am=`,
      ),
    ).toBe(true);
  });
});
