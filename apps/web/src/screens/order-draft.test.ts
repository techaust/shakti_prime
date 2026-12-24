import type { VendorQuoteDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import {
  changedLines,
  lineProblems,
  linesToSend,
  quoteFor,
  savedLine,
  shownRate,
  type DraftLine,
} from './order-draft';

const line = (over: Partial<DraftLine> = {}): DraftLine => ({
  itemId: 'cable',
  name: 'Cable 6 sq mm',
  sku: 'CAB-006',
  unit: 'metre',
  qty: '100',
  ...over,
});
const quote = (over: Partial<VendorQuoteDto>) =>
  ({
    itemId: 'cable',
    entityId: 1,
    rate: '68.0000',
    validUntil: '2027-01-31',
    status: 'live',
    ...over,
  }) as VendorQuoteDto;

describe('quoteFor', () => {
  it('takes the company’s own quote before the group’s, the lowest first', () => {
    const quotes = [
      quote({ entityId: null, rate: '60.0000' }),
      quote({ rate: '70.0000' }),
      quote({ rate: '68.5000', validUntil: '2027-02-28' }),
      quote({ entityId: 2, rate: '10.0000' }),
      quote({ rate: '1.0000', status: 'expired' }),
      quote({ rate: '1.0000', status: 'withdrawn' }),
      quote({ rate: '1.0000', status: 'upcoming' }),
      quote({ rate: '1.0000', itemId: 'pipe' }),
    ];
    expect(quoteFor(quotes, 'cable', 1)).toEqual({ rate: '68.5', validUntil: '2027-02-28' });
    expect(quoteFor(quotes, 'cable', 3)).toEqual({ rate: '60', validUntil: '2027-01-31' });
  });

  it('knows no quote before a company is chosen', () => {
    expect(quoteFor([quote({})], 'cable', undefined)).toBeUndefined();
  });
});

describe('a line’s rate', () => {
  const quoted = { rate: '68', validUntil: '2027-01-31' };
  const send = (l: DraftLine, q: typeof quoted | undefined = quoted, canRate = true) =>
    linesToSend([l], () => q, canRate)[0];

  it('shows the quote until something else is typed or saved', () => {
    expect(shownRate(line(), quoted)).toBe('68');
    expect(shownRate(line({ savedRate: '70' }), quoted)).toBe('70');
    expect(shownRate(line({ savedRate: '70', typedRate: '' }), quoted)).toBe('');
    expect(shownRate(line(), undefined)).toBe('');
  });

  it('is taken from the quote where it is the quote’s, and sent as typed where it is not', () => {
    expect(send(line())).toEqual({ itemId: 'cable', qty: '100', rateFromQuote: true });
    expect(send(line({ typedRate: '₹ 68' }))).toEqual({
      itemId: 'cable',
      qty: '100',
      rateFromQuote: true,
    });
    expect(send(line({ typedRate: '1,066.25' }))).toEqual({
      itemId: 'cable',
      qty: '100',
      rate: '1066.25',
    });
  });

  it('stays as the draft has it while nobody touches it, and goes when its box is emptied', () => {
    expect(send(line({ savedRate: '70' }))).toEqual({ itemId: 'cable', qty: '100' });
    expect(send(line({ savedRate: '70', typedRate: '' }))).toEqual({
      itemId: 'cable',
      qty: '100',
      rate: null,
    });
    expect(send(line({ typedRate: '' }))).toEqual({ itemId: 'cable', qty: '100' });
  });

  it('is never sent for a person who enters no rates', () => {
    expect(send(line({ typedRate: '70' }), quoted, false)).toEqual({ itemId: 'cable', qty: '100' });
  });
});

describe('lineProblems', () => {
  it('names the box that is wrong', () => {
    expect(lineProblems(line({ qty: '' }), true)).toEqual({ qty: 'qtyMissing' });
    expect(lineProblems(line({ qty: '0' }), true)).toEqual({ qty: 'qtyWrong' });
    expect(lineProblems(line({ qty: '1.2345' }), true)).toEqual({ qty: 'qtyWrong' });
    expect(lineProblems(line({ typedRate: 'sixty' }), true)).toEqual({ rate: 'rateWrong' });
    expect(lineProblems(line({ typedRate: '0' }), true)).toEqual({ rate: 'rateWrong' });
    // A draft may be saved without a rate, for one who enters it later.
    expect(lineProblems(line({ typedRate: '' }), true)).toEqual({});
    expect(lineProblems(line({ typedRate: 'sixty' }), false)).toEqual({});
  });
});

describe('changedLines', () => {
  it('counts what was added, taken off and changed', () => {
    const pipe = line({ itemId: 'pipe' });
    const before = [line({ savedRate: '70' }), pipe];
    expect(changedLines(before, before)).toBe(0);
    expect(changedLines(before, [line({ savedRate: '70', typedRate: '70' }), pipe])).toBe(0);
    expect(changedLines(before, [line({ savedRate: '70', typedRate: '71' }), pipe])).toBe(1);
    expect(changedLines(before, [line({ savedRate: '70', qty: '5' })])).toBe(2);
    expect(changedLines([], [line()])).toBe(1);
  });
});

it('starts a saved draft’s line with plain numbers', () => {
  const saved = { itemId: 'c', itemName: 'Cable', sku: 'C', purchaseUnit: 'metre' as const };
  expect(savedLine({ ...saved, qty: '1000.000' }, '68.5000')).toMatchObject({
    qty: '1000',
    savedRate: '68.5',
  });
  expect(savedLine({ ...saved, qty: '2.500' }, null).savedRate).toBeUndefined();
});
