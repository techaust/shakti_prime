import { describe, expect, it } from 'vitest';
import { RETURN_STATES } from './contract-values';
import { RETURN_STATE_TONE, returnActions, typedQty, undecided } from './returns';

const MANAGER = { customer: true, supplier: true };

describe('returnActions', () => {
  it('offers each move of the return machine in its state, with its kind’s grants', () => {
    expect(returnActions({ kind: 'customer', state: 'draft' }, MANAGER)).toEqual({
      receive: true,
      send: false,
      dispose: false,
      cancel: true,
    });
    expect(returnActions({ kind: 'customer', state: 'received' }, MANAGER)).toEqual({
      receive: false,
      send: false,
      dispose: true,
      cancel: false,
    });
    expect(returnActions({ kind: 'supplier', state: 'draft' }, MANAGER)).toEqual({
      receive: false,
      send: true,
      dispose: false,
      cancel: true,
    });
    for (const state of ['closed', 'sent', 'cancelled'] as const) {
      expect(Object.values(returnActions({ kind: 'customer', state }, MANAGER))).not.toContain(
        true,
      );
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
  it('has a tone for every state', () => {
    expect(Object.keys(RETURN_STATE_TONE).sort()).toEqual([...RETURN_STATES].sort());
  });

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
    expect(typedQty(' 2.5 ')).toBe('2.5');
    expect(typedQty('0')).toBeUndefined();
    expect(typedQty('1.2345')).toBeUndefined();
    expect(typedQty('two')).toBeUndefined();
  });
});
