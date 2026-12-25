import type { VendorQuoteDto } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { changedLines, shownRate, type DraftLine } from './order-draft';
import {
  lineProblems,
  lineWrong,
  linesToSend,
  packsShown,
  quotesFor,
  wrongBoxes,
} from './order-line-rules';
import { savedLine } from './order-packs';

const line = (over: Partial<DraftLine> = {}): DraftLine => ({
  itemId: 'cable',
  name: 'Cable 6 sq mm',
  sku: 'CAB-006',
  unit: 'metre',
  factor: '1.000',
  qty: '100',
  ...over,
});
const quote = (over: Partial<VendorQuoteDto>) =>
  ({
    id: `quote of ${over.rate ?? '68'}`,
    itemId: 'cable',
    entityId: 1,
    unit: 'metre',
    unitFactor: '1.000',
    rate: '68.0000',
    validUntil: '2027-01-31',
    status: 'live',
    ...over,
  }) as VendorQuoteDto;

describe('quotesFor', () => {
  it('offers the company’s own quotes before the group’s, the lowest first', () => {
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
    const [first, ...rest] = quotesFor(quotes, line(), 1);
    expect(first).toEqual({ id: 'quote of 68.5000', rate: '68.5', validUntil: '2027-02-28' });
    expect(rest.map((q) => q.rate)).toEqual(['70', '60']);
    expect(quotesFor(quotes, line(), 3).map((q) => q.rate)).toEqual(['60']);
  });

  it('knows no quote before a company is chosen', () => {
    expect(quotesFor([quote({})], line(), undefined)).toEqual([]);
  });

  it('offers no quote for another pack than the line’s', () => {
    const quotes = [
      quote({ rate: '400.0000', unit: 'roll' }),
      quote({ rate: '30.0000', unitFactor: '0.500' }),
      quote({ rate: '70.0000' }),
    ];
    expect(quotesFor(quotes, line(), 1).map((q) => q.rate)).toEqual(['70']);
    const rolls = line({ unit: 'roll' });
    expect(quotesFor(quotes, rolls, 1).map((q) => q.rate)).toEqual(['400']);
    // One that was taken before the pack moved has gone, as the line then says.
    const taken = { id: 'quote of 70.0000', rate: '70', validUntil: '2027-01-31' };
    const terms = { canRate: true, quotes, entityId: 1 };
    expect(lineWrong('rate', line({ taken }), terms)).toBeUndefined();
    expect(lineWrong('rate', { ...rolls, taken }, terms)).toBe('quoteGone');
  });
});

describe('a line’s rate', () => {
  const taken = { id: 'quote', rate: '68', validUntil: '2027-01-31' };
  const send = (l: DraftLine, canRate = true) => linesToSend([l], canRate)[0];
  const bare = { itemId: 'cable', qty: '100' };

  it('is what was typed, else the quote that was taken, else the draft’s, else nothing', () => {
    expect(shownRate(line())).toBe('');
    expect(shownRate(line({ savedRate: '70' }))).toBe('70');
    expect(shownRate(line({ savedRate: '70', taken }))).toBe('68');
    expect(shownRate(line({ savedRate: '70', typedRate: '' }))).toBe('');
  });

  it('is sent as it was typed, also when it is the quote’s, so that is the rate saved', () => {
    expect(send(line({ typedRate: '₹ 68' }))).toEqual({ ...bare, rate: '68' });
    expect(send(line({ typedRate: '1,066.25' }))).toEqual({ ...bare, rate: '1066.25' });
  });

  it('is taken from a quote only by a choice, which names the quote', () => {
    expect(send(line())).toEqual(bare);
    expect(send(line({ taken }))).toEqual({ ...bare, quoteId: 'quote' });
    expect(send(line({ savedRate: '70', taken }))).toEqual({ ...bare, quoteId: 'quote' });
  });

  it('stays as the draft has it while nobody touches it, and goes when its box is emptied', () => {
    expect(send(line({ savedRate: '70' }))).toEqual(bare);
    expect(send(line({ savedRate: '70', typedRate: '' }))).toEqual({ ...bare, rate: null });
    expect(send(line({ typedRate: '' }))).toEqual(bare);
  });

  it('is never sent for a person who enters no rates', () => {
    expect(send(line({ typedRate: '70' }), false)).toEqual(bare);
    expect(send(line({ taken }), false)).toEqual(bare);
  });
});

it('tells the save how each item is bought, as the form shows it', () => {
  expect(packsShown([line(), line({ itemId: 'pump', unit: 'set', factor: '6.000' })])).toEqual([
    { itemId: 'cable', unit: 'metre', factor: '1.000' },
    { itemId: 'pump', unit: 'set', factor: '6.000' },
  ]);
});

describe('lineProblems', () => {
  it('names the box that is wrong', () => {
    const of = (over: Partial<DraftLine>, canRate = true) => lineProblems(line(over), canRate, []);
    expect(of({ qty: '' })).toEqual({ qty: 'qtyMissing' });
    expect(of({ qty: '0' })).toEqual({ qty: 'qtyWrong' });
    expect(of({ qty: '1.2345' })).toEqual({ qty: 'qtyWrong' });
    expect(of({ qty: '1,000' })).toEqual({});
    expect(of({ typedRate: 'sixty' })).toEqual({ rate: 'rateWrong' });
    expect(of({ typedRate: '0' })).toEqual({ rate: 'rateWrong' });
    // A draft may be saved without a rate, for one who enters it later.
    expect(of({ typedRate: '' })).toEqual({});
    expect(of({ typedRate: 'sixty' }, false)).toEqual({});
  });

  it('says that a quote that was taken is not in force any more', () => {
    const taken = { id: 'quote', rate: '68', validUntil: '2027-01-31' };
    expect(lineProblems(line({ taken }), true, [taken])).toEqual({});
    expect(lineProblems(line({ taken }), true, [{ ...taken, id: 'newer' }])).toEqual({
      rate: 'quoteGone',
    });
    expect(lineProblems(line({ taken: undefined, typedRate: '68' }), true, [])).toEqual({});
  });
});

describe('wrongBoxes', () => {
  const terms = { canRate: true, quotes: [], entityId: 1 };

  it('names each wrong box in the order of the page, and the search while there is no line', () => {
    expect(wrongBoxes([], terms)).toEqual(['order-add-item']);
    const right = line({ itemId: 'a', qty: '2' });
    const wrong = line({ itemId: 'b', qty: '', typedRate: 'many' });
    expect(wrongBoxes([right], terms)).toEqual([]);
    expect(wrongBoxes([right, wrong], terms)).toEqual(['line-qty-b', 'line-rate-b']);
    expect(lineWrong('qty', wrong, terms)).toBe('qtyMissing');
    expect(lineWrong('rate', right, terms)).toBeUndefined();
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
    const taken = { id: 'quote', rate: '68', validUntil: '2027-01-31' };
    expect(changedLines(before, [line({ savedRate: '70', taken }), pipe])).toBe(1);
    expect(changedLines([], [line()])).toBe(1);
  });
});

it('starts a saved draft’s line with plain numbers', () => {
  const pack = { unit: 'metre', factor: '1.000' } as const;
  const saved = {
    itemId: 'c',
    itemName: 'Cable',
    sku: 'C',
    purchaseUnit: pack.unit,
    unitFactor: pack.factor,
    boughtIn: pack,
  };
  expect(savedLine({ ...saved, qty: '1000.000' }, '68.5000')).toMatchObject({
    qty: '1000',
    savedRate: '68.5',
  });
  expect(savedLine({ ...saved, qty: '2.500' }, null).savedRate).toBeUndefined();
});
