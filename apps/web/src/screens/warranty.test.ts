import { describe, expect, it } from 'vitest';
import { WARRANTY_CLAIM_STATES } from './contract-values';
import {
  ACT_OF,
  claimsAsk,
  claimStep,
  claimTab,
  claimWait,
  mayAct,
  warrantyClaimHref,
} from './warranty';

describe('the address of the warranty claims', () => {
  it('opens With us, and a state alone opens the tab that holds it', () => {
    expect(claimsAsk(undefined, undefined)).toEqual({ view: 'with_us' });
    expect(claimsAsk(undefined, 'serial_identified')).toEqual({
      view: 'with_us',
      state: 'serial_identified',
    });
    expect(claimsAsk(undefined, 'rma_raised')).toEqual({ view: 'with_vendor' });
    expect(claimsAsk(undefined, 'rejected')).toEqual({ view: 'finished', state: 'rejected' });
    expect(claimsAsk('finished', 'raised')).toEqual({ view: 'finished' });
    expect(claimsAsk('elsewhere', ['raised'])).toEqual({ view: 'with_us' });
  });

  it('names a claim, its company and the question to open', () => {
    expect(warrantyClaimHref(1, 'c1')).toBe('/inventory/warranty/c1?company=1');
    expect(warrantyClaimHref(1, 'c1', 'send')).toBe('/inventory/warranty/c1?company=1&act=send');
  });
});

describe('a claim in its state', () => {
  it('waits for one thing until it is finished, and stands on the tab of whose it is', () => {
    expect(
      WARRANTY_CLAIM_STATES.map((state) => [state, claimWait(state), claimTab(state)]),
    ).toEqual([
      ['raised', 'product', 'with_us'],
      ['serial_identified', 'replacement', 'with_us'],
      ['replacement_issued', 'send_to_vendor', 'with_us'],
      ['rma_raised', 'vendor_answer', 'with_vendor'],
      ['closed', undefined, 'finished'],
      ['rejected', undefined, 'finished'],
    ]);
  });

  it('stands at the step it reached; settled is past the last, turned down has none', () => {
    expect(WARRANTY_CLAIM_STATES.map(claimStep)).toEqual([0, 1, 2, 3, 5, undefined]);
  });

  it('offers each step to whoever takes it', () => {
    const rights = { works: true, sends: false, settles: false };
    expect(Object.values(ACT_OF).map((act) => [act, mayAct(act, rights)])).toEqual([
      ['find', true],
      ['replace', true],
      ['send', false],
      ['answer', false],
    ]);
    expect(mayAct('send', { works: false, sends: true, settles: false })).toBe(true);
    expect(mayAct('answer', { works: false, sends: false, settles: true })).toBe(true);
  });
});
