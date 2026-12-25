import { describe, expect, it } from 'vitest';
import { editablePrice, readTypedPrice } from './typed-price';

describe('a price typed on a list', () => {
  it.each([
    ['24750', null, { do: 'save', price: '24750.00' }],
    ['₹24,750.5', '24000.00', { do: 'save', price: '24750.50' }],
    ['24750.00', '24750.00', { do: 'nothing' }],
    [' 24,750 ', '24750.00', { do: 'nothing' }],
    ['', null, { do: 'nothing' }],
    ['  ', '24750.00', { do: 'emptied' }],
    ['0', '24750.00', { do: 'wrong' }],
    ['0.00', null, { do: 'wrong' }],
    ['24,750.505', null, { do: 'wrong' }],
    ['-20', null, { do: 'wrong' }],
    ['forty', null, { do: 'wrong' }],
    ['100 200 300', '24750.00', { do: 'wrong' }],
  ] as const)('%j over %j', (typed, stored, what) => {
    expect(readTypedPrice(typed, stored)).toEqual(what);
  });

  it('shows paise only where there are any', () => {
    expect([editablePrice('24750.00'), editablePrice('24750.50'), editablePrice(null)]).toEqual([
      '24750',
      '24750.50',
      '',
    ]);
  });
});
