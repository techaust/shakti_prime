import { afterEach, describe, expect, it } from 'vitest';
import type { CreditFacts } from '../../sales/credit-check';
import { WORKSHOP_DEFAULTS } from '../../workshop-defaults';
import { orderCredit } from './order-credit';

const settings = WORKSHOP_DEFAULTS.credit as { exposureCountsConfirmedOrders: boolean };
const counted = settings.exposureCountsConfirmedOrders;
afterEach(() => {
  settings.exposureCountsConfirmedOrders = counted;
});

/** Noon in India on 23-12-2026. */
const NOW = new Date('2026-12-23T06:30:00Z');

const facts = (over: Partial<CreditFacts> = {}): CreditFacts => ({
  accountType: 'dealer',
  creditLimit: '1000.00',
  creditDays: 30,
  outstanding: '400.10',
  confirmedUnpaid: '99.90',
  orderValue: '500.00',
  oldestUnpaidInvoiceDate: null,
  oldestUnpaidInvoiceNo: null,
  ...over,
});

describe('orderCredit()', () => {
  it('counts what is owed, the confirmed orders and this order, and says what is left', () => {
    expect(orderCredit(facts({ orderValue: '499.99' }), NOW)).toEqual({
      limit: '1000.00',
      creditDays: 30,
      owes: '500.00',
      owesWithOrder: '999.99',
      left: '0.01',
      over: null,
      oldestInvoiceNo: null,
      oldestInvoiceAgeDays: null,
      hold: null,
    });
  });

  it('holds nothing exactly at the limit, and a paisa over it says how much over', () => {
    expect(orderCredit(facts(), NOW)).toMatchObject({ left: '0.00', over: null, hold: null });
    expect(orderCredit(facts({ orderValue: '500.01' }), NOW)).toMatchObject({
      owesWithOrder: '1000.01',
      left: null,
      over: '0.01',
      hold: 'credit_limit_exceeded',
    });
  });

  it('follows the setting that counts the confirmed orders (SALE-5), on and off', () => {
    settings.exposureCountsConfirmedOrders = true;
    expect(orderCredit(facts({ orderValue: '550.00' }), NOW)).toMatchObject({
      owes: '500.00',
      over: '50.00',
      hold: 'credit_limit_exceeded',
    });
    settings.exposureCountsConfirmedOrders = false;
    expect(orderCredit(facts({ orderValue: '550.00' }), NOW)).toMatchObject({
      owes: '400.10',
      owesWithOrder: '950.10',
      left: '49.90',
      hold: null,
    });
  });

  it('holds a dealer with no limit, and names neither left nor over', () => {
    expect(orderCredit(facts({ creditLimit: null }), NOW)).toMatchObject({
      limit: null,
      left: null,
      over: null,
      hold: 'credit_limit_missing',
    });
  });

  it('holds past the credit days, not on the last of them, with the invoice and its age', () => {
    const invoice = { orderValue: '0.00', oldestUnpaidInvoiceNo: 'INV/9' };
    expect(
      orderCredit(facts({ ...invoice, oldestUnpaidInvoiceDate: '2026-11-23' }), NOW),
    ).toMatchObject({ oldestInvoiceNo: 'INV/9', oldestInvoiceAgeDays: 30, hold: null });
    expect(
      orderCredit(facts({ ...invoice, oldestUnpaidInvoiceDate: '2026-11-22' }), NOW),
    ).toMatchObject({ oldestInvoiceAgeDays: 31, hold: 'credit_overdue' });
  });
});
