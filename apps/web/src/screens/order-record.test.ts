import type { CreditHoldDto, OrderViewWait } from '@shakti/contracts';
import { describe, expect, it } from 'vitest';
import { openOrderView, orderBand, orderViewHref } from './order-record';

const ID = '01990000-0000-7000-8000-000000000001';

describe('the views of one order', () => {
  it('open from the address, and on the items for one the page does not have', () => {
    expect(openOrderView({ view: 'dispatch' }, ['items', 'dispatch'])).toBe('dispatch');
    for (const view of ['payments', 'nothing', undefined]) {
      expect(openOrderView({ view }, ['items', 'dispatch'])).toBe('items');
    }
    expect(orderViewHref(1, ID, 'items')).toBe(`/orders/1/${ID}`);
    expect(orderViewHref(1, ID, 'payments')).toBe(`/orders/1/${ID}?view=payments`);
  });
});

describe('what an order’s page says first', () => {
  const hold: CreditHoldDto = {
    reason: 'credit_limit_missing',
    heldAt: '2026-12-01T06:00:00.000Z',
    lifted: false,
    limit: null,
    exposure: null,
    invoiceNo: null,
    invoiceAgeDays: null,
    creditDays: null,
  };
  const band = (
    state: Parameters<typeof orderBand>[0]['state'],
    over: { creditHold?: CreditHoldDto; canConfirm?: boolean } = {},
    wait: OrderViewWait | null = null,
    ahead = false,
  ) => orderBand({ state, creditHold: null, canConfirm: false, ...over }, wait, ahead);

  it('is the hold of a draft, then its confirmation, by what the person may do', () => {
    expect(band('draft', { creditHold: hold })).toBe('held');
    const lifted = { ...hold, lifted: true, reason: null };
    expect(band('draft', { creditHold: lifted, canConfirm: true })).toBe('holdLifted');
    // Whoever may not confirm it is told that its credit is in order too.
    expect(band('draft', { creditHold: lifted })).toBe('holdLifted');
    expect(band('draft', { canConfirm: true })).toBe('confirm');
    expect(band('draft')).toBe('notConfirmed');
  });

  it('is the one wait of a confirmed order, else that nothing stops it', () => {
    expect(band('confirmed', {}, 'payment')).toBe('payment');
    expect(band('partially_dispatched', {}, 'ready')).toBe('ready');
    expect(band('confirmed')).toBe('clear');
  });

  it('is that it is not known, while that is read and when it could not be', () => {
    // Confirmed a moment ago, beside the answer that was read while it was a draft.
    expect(band('confirmed', {}, null, true)).toBe('looking');
    expect(band('confirmed', {}, 'payment', true)).toBe('looking');
    expect(orderBand({ state: 'confirmed', creditHold: null, canConfirm: false }, undefined)).toBe(
      'notRead',
    );
    // What it is no longer waiting for needs no reading.
    expect(band('cancelled', {}, null, true)).toBe('cancelled');
  });

  it('is its end once all is delivered or it is cancelled, whatever it waited for', () => {
    for (const state of ['dispatched', 'invoiced', 'closed'] as const) {
      expect(band(state, {}, 'payment')).toBe('done');
    }
    expect(band('cancelled')).toBe('cancelled');
  });
});
