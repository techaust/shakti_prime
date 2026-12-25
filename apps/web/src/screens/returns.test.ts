import { describe, expect, it } from 'vitest';
import { listedCompany } from '../app/(bos)/inventory/returns/companies';
import {
  formerLeftovers,
  formerReturns,
  lineQty,
  returnActions,
  returnsAsk,
  sourceLines,
  undecided,
  usualBin,
} from './returns';

const MANAGER = { customer: true, supplier: true };

describe('returnActions', () => {
  it('offers each move of the return machine in its state, with its kind’s grants', () => {
    expect(returnActions({ kind: 'customer', state: 'draft' }, MANAGER)).toEqual({
      receive: true,
      send: false,
      dispose: false,
      answer: false,
      cancel: true,
    });
    expect(returnActions({ kind: 'customer', state: 'received' }, MANAGER)).toEqual({
      receive: false,
      send: false,
      dispose: true,
      answer: true,
      cancel: false,
    });
    expect(returnActions({ kind: 'supplier', state: 'draft' }, MANAGER)).toEqual({
      receive: false,
      send: true,
      dispose: false,
      answer: false,
      cancel: true,
    });
    // Every item decided, only what the customer gets can still be put right.
    expect(returnActions({ kind: 'customer', state: 'closed' }, MANAGER)).toEqual({
      receive: false,
      send: false,
      dispose: false,
      answer: true,
      cancel: false,
    });
    for (const state of ['sent', 'cancelled'] as const) {
      for (const kind of ['customer', 'supplier'] as const) {
        expect(Object.values(returnActions({ kind, state }, MANAGER))).not.toContain(true);
      }
    }
  });

  it('offers nothing to a Store Manager, who reads stock and changes none', () => {
    const store = { customer: false, supplier: false };
    for (const kind of ['customer', 'supplier'] as const) {
      expect(Object.values(returnActions({ kind, state: 'draft' }, store))).not.toContain(true);
    }
  });
});

describe('the returns screens’ helpers', () => {
  it('works out what is left to decide on a line', () => {
    expect(
      undecided({
        qty: '5.000',
        qtyToStorage: '1.000',
        qtyToSurplus: '1.500',
        qtyScrapped: '0.000',
      }),
    ).toBe(2.5);
  });

  it('takes a typed quantity above zero, three decimals at most', () => {
    expect(lineQty(' 2.5 ', '4.000')).toEqual({ kind: 'qty', qty: '2.5' });
    expect(lineQty('2.5000', '4.000')).toEqual({ kind: 'qty', qty: '2.5' });
    expect(lineQty('0.000', '4.000')).toEqual({ kind: 'none' });
    expect(lineQty('1.2345', '4.000')).toEqual({ kind: 'wrong', why: 'decimals' });
    expect(lineQty('0.0000001', '4.000')).toEqual({ kind: 'wrong', why: 'decimals' });
    expect(lineQty('4.0001', '4.000')).toEqual({ kind: 'wrong', why: 'over' });
    expect(lineQty('1,200.5', '1500.000')).toEqual({ kind: 'qty', qty: '1200.5' });
    for (const text of ['two', '7.', '1,5', '12,34', '-3', '1e3', '1234567890']) {
      expect(lineQty(text, '4.000'), text).toEqual({ kind: 'wrong', why: 'no_number' });
    }
  });
});

describe('the address of Returns and leftovers', () => {
  it('opens To do, and keeps a choice only on the tab that has it', () => {
    expect(returnsAsk({})).toEqual({ view: 'to_do' });
    expect(returnsAsk({ view: 'elsewhere', kind: 'vendor' })).toEqual({ view: 'to_do' });
    expect(returnsAsk({ view: 'finished', kind: 'supplier', state: 'sent' })).toEqual({
      view: 'finished',
      kind: 'supplier',
      state: 'sent',
    });
    expect(returnsAsk({ view: 'to_do', state: 'sent' })).toEqual({ view: 'to_do' });
    expect(returnsAsk({ view: 'leftovers', kind: 'customer', state: 'reused' })).toEqual({
      view: 'leftovers',
      state: 'reused',
    });
  });

  it('knows the sections there were before', () => {
    expect(formerReturns('open')).toEqual({ view: 'to_do' });
    expect(formerReturns('done')).toEqual({ view: 'finished' });
    expect(formerReturns('cancelled')).toEqual({ view: 'finished', state: 'cancelled' });
    expect(formerReturns('to_do')).toBeUndefined();
    expect(formerLeftovers('scrapped')).toEqual({ view: 'leftovers', state: 'scrapped' });
    expect(formerLeftovers('free')).toEqual({ view: 'leftovers' });
  });
});

describe('the form of what comes back', () => {
  const line = {
    sourceLineId: 'l1',
    itemId: 'i1',
    itemName: 'Cable',
    sku: 'CBL',
    tracked: false,
    available: '1.100',
    serials: [],
    binId: null,
  };

  it('has a line for each line of the delivery, and one for each item of leftovers', () => {
    const lines = [line, { ...line, sourceLineId: 'l2', available: '2.200' }];
    expect(sourceLines({ lines }, false).map((l) => [l.id, l.available])).toEqual([
      ['l1', '1.100'],
      ['l2', '2.200'],
    ]);
    expect(sourceLines({ lines }, true).map((l) => [l.id, l.available])).toEqual([['i1', '3.300']]);
  });

  it('takes nothing, a quantity, or says what is wrong with it', () => {
    expect(lineQty('  ', '3.000')).toEqual({ kind: 'none' });
    expect(lineQty('0', '3.000')).toEqual({ kind: 'none' });
    expect(lineQty('3', '3.000')).toEqual({ kind: 'qty', qty: '3' });
    expect(lineQty('3.001', '3.000')).toEqual({ kind: 'wrong', why: 'over' });
    expect(lineQty('two', '3.000')).toEqual({ kind: 'wrong', why: 'no_number' });
  });

  it('puts an item back where most of it stands, or in the only bin there is', () => {
    const bins = [{ id: 'a' }, { id: 'b' }];
    expect(
      usualBin(bins, [
        { binId: 'a', onHand: '1.000' },
        { binId: 'b', onHand: '12.000' },
        { binId: 'elsewhere', onHand: '90.000' },
      ]),
    ).toBe('b');
    expect(usualBin(bins, [])).toBeUndefined();
    expect(usualBin([{ id: 'a' }], [])).toBe('a');
  });

  it('leaves no trace of a sum of decimals in what is left', () => {
    expect(
      undecided({
        qty: '0.300',
        qtyToStorage: '0.100',
        qtyToSurplus: '0.100',
        qtyScrapped: '0.000',
      }),
    ).toBe(0.1);
  });
});

describe('the company a list stands on', () => {
  it('is the one asked for, else all of them only while the person reads each', () => {
    expect(listedCompany(2, [1, 2], [1, 2])).toBe(2);
    expect(listedCompany(undefined, [1, 2], [1, 2])).toBeUndefined();
    expect(listedCompany(undefined, [2, 3], [1, 2, 3])).toBe(2);
    expect(listedCompany(undefined, [2], [2])).toBe(2);
  });
});
