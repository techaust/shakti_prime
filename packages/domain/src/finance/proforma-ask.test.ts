import { describe, expect, it } from 'vitest';
import { proformaAsk, type AskedPayment } from './proforma-ask';

const payment = (over: Partial<AskedPayment> = {}): AskedPayment => ({
  amount: '40000.00',
  paidAmount: '0.00',
  dueOn: null,
  state: 'pending',
  waitsForLoan: null,
  ...over,
});
const DUE = { state: 'due', dueOn: '2026-12-05' } as const;
const ask = (payments: AskedPayment[], cancelled = false) =>
  proformaAsk({ cancelled, grandTotal: '100000.00', payments });

describe('proformaAsk: what a proforma asks its reader to pay', () => {
  it('asks for the payment that is due, and not for those that wait', () => {
    expect(ask([payment(DUE), payment({ amount: '60000.00' })])).toEqual({
      kind: 'now',
      amount: '40000.00',
      received: '0.00',
      positions: [1],
      of: 2,
    });
  });

  it('adds what is unpaid of every payment that is due, to the paisa', () => {
    expect(
      ask([
        payment({ state: 'part_paid', dueOn: '2026-11-20', paidAmount: '12500.55' }),
        payment({ ...DUE, amount: '30000.10' }),
        payment({ amount: '29999.90' }),
      ]),
    ).toEqual({
      kind: 'now',
      amount: '57499.55',
      received: '12500.55',
      positions: [1, 2],
      of: 3,
    });
  });

  it('names the next payment, and what is left of it, when nothing is due yet', () => {
    expect(
      ask([
        payment({ state: 'paid', dueOn: '2026-11-20', paidAmount: '40000.00' }),
        payment({ amount: '60000.00' }),
      ]),
    ).toEqual({ kind: 'next', amount: '60000.00', position: 2, of: 2 });
    // Paid in part before it fell due: still not asked for now.
    expect(ask([payment({ state: 'part_paid', paidAmount: '10000.00' })])).toEqual({
      kind: 'next',
      amount: '30000.00',
      position: 1,
      of: 1,
    });
  });

  it('leaves a waived payment out of the count and of the sum', () => {
    expect(ask([payment({ ...DUE, state: 'waived' }), payment(DUE)])).toEqual({
      kind: 'now',
      amount: '40000.00',
      received: '0.00',
      positions: [1],
      of: 1,
    });
    expect(ask([payment({ state: 'waived' })])).toEqual({ kind: 'settled' });
  });

  it('names no amount for a payment the customer’s loan holds back, only what it waits for', () => {
    const held = payment({ waitsForLoan: 'disbursed' });
    expect(ask([held, payment({ amount: '60000.00' })])).toEqual({
      kind: 'loan',
      until: 'disbursed',
      position: 1,
      of: 2,
    });
    // It fell due before the loan was asked for: held all the same, as the reminders hold it.
    expect(ask([payment({ ...DUE, waitsForLoan: 'sanctioned' })])).toEqual({
      kind: 'loan',
      until: 'sanctioned',
      position: 1,
      of: 1,
    });
    // What is due without the loan is asked for, and the held payment is not in the sum.
    expect(ask([held, payment({ ...DUE, amount: '60000.00' })])).toEqual({
      kind: 'now',
      amount: '60000.00',
      received: '0.00',
      positions: [2],
      of: 2,
    });
  });

  it('asks for nothing once every payment is settled', () => {
    expect(
      ask([
        payment({ state: 'paid', dueOn: '2026-11-20', paidAmount: '40000.00' }),
        payment({ state: 'cancelled' }),
      ]),
    ).toEqual({ kind: 'settled' });
    // Fully paid, though its state has not caught up.
    expect(ask([payment({ ...DUE, paidAmount: '40000.00' })])).toEqual({ kind: 'settled' });
  });

  it('shows the total when the order has no payment plan', () => {
    expect(ask([])).toEqual({ kind: 'total', amount: '100000.00' });
  });

  it('asks for nothing when the total is zero, with a payment plan or without one', () => {
    const free = { cancelled: false, grandTotal: '0.00' };
    expect(proformaAsk({ ...free, payments: [] })).toEqual({ kind: 'settled' });
    expect(proformaAsk({ ...free, payments: [payment({ ...DUE, amount: '0.00' })] })).toEqual({
      kind: 'settled',
    });
  });

  it('asks for nothing at all on a cancelled proforma, whatever is due', () => {
    expect(ask([payment(DUE)], true)).toEqual({ kind: 'cancelled' });
    expect(ask([], true)).toEqual({ kind: 'cancelled' });
  });
});
