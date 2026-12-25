import type { DealerOrderCreditDto, OrderViewWait, SalesOrderDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { OrderScreen } from './order-screen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('next/dynamic', () => ({ default: () => () => null }));
vi.mock('../../actions/orders', () => ({
  cancelOrder: vi.fn(),
  confirmOrder: vi.fn(),
  releaseOrderCredit: vi.fn(),
}));

// A held order's main button is the one that moves it on: Release for an Executive, and never
// Confirm while confirming would only hold it again (`canConfirm`).

const draft: SalesOrderDto = {
  id: '01990000-0000-7000-8000-00000000f101',
  entityId: 1,
  soNo: 'SS/SO/2026-27/0007',
  quoteId: null,
  quoteNo: null,
  opportunityId: null,
  accountId: '01990000-0000-7000-8000-00000000f102',
  customerName: 'Marwar Pumps',
  accountType: 'dealer',
  siteId: null,
  tierId: '01990000-0000-7000-8000-00000000f103',
  tierName: 'Dealer',
  priceListId: null,
  placeOfSupplyState: '08',
  supplyKind: 'intra',
  state: 'draft',
  lines: [],
  totals: {
    subtotal: '12000.00',
    cgst: '720.00',
    sgst: '720.00',
    igst: '0.00',
    taxTotal: '1440.00',
    roundOff: '0.00',
    grandTotal: '13440.00',
  },
  createdAt: '2026-12-01T05:00:00.000Z',
  createdByName: 'Asha',
  stateChangedAt: '2026-12-01T05:00:00.000Z',
  lastChange: { at: '2026-12-01T05:00:00.000Z', byName: 'Asha' },
  confirmedAt: null,
  confirmedByName: null,
  creditHold: null,
  creditRelease: null,
  cancelReason: null,
  canConfirm: true,
  canRelease: false,
  canCancel: true,
};
const creditHold = {
  reason: 'credit_limit_exceeded' as const,
  heldAt: '2026-12-01T06:00:00.000Z',
  lifted: false,
  limit: '1000.00',
  exposure: '13440.00',
  invoiceNo: null,
  invoiceAgeDays: null,
  creditDays: null,
};

/** The same hold once the dealer has paid. */
const paid = { ...creditHold, lifted: true, reason: null, limit: null, exposure: null };

/** The dealer's credit of today. */
const credit: DealerOrderCreditDto = {
  owes: '5000.00',
  owesWithOrder: '18440.00',
  limit: '1000.00',
  left: null,
  over: '17440.00',
  creditDays: 30,
  oldestInvoiceNo: null,
  oldestInvoiceAgeDays: null,
  hold: 'credit_limit_exceeded',
};

/** The page's buttons by name, and which of them are the coloured main one. */
function page(
  order: SalesOrderDto,
  wait: OrderViewWait | 'notRead' | null = null,
  reach: {
    recordsPayments?: boolean;
    sendsGoods?: boolean;
    credit?: DealerOrderCreditDto | null;
  } = { credit },
) {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <OrderScreen
        initial={order}
        company="Shakti Supreme"
        wait={wait === 'notRead' ? undefined : wait}
        {...reach}
      />
    </NextIntlClientProvider>,
  ).replaceAll('&#x27;', "'");
  const buttons = [
    ...html.matchAll(/<(?:button|a)[^>]*class="([^"]*)"[^>]*>(.*?)<\/(?:button|a)>/g),
  ]
    .filter(([tag]) => /rounded-md|bg-accent/.test(tag))
    .map(([tag, classes = '', inner = '']) => ({
      name: /aria-label="([^"]*)"/.exec(tag)?.[1] ?? inner.replace(/<[^>]*>/g, ''),
      main: /(^|\s)bg-accent(\s|$)/.test(classes),
    }));
  return {
    html,
    names: buttons.map((b) => b.name),
    main: buttons.filter((b) => b.main).map((b) => b.name),
  };
}

const { page: words, band } = en.orders;
const more = words.more.replace('{number}', draft.soNo);

describe('the page of an order that is a draft', () => {
  it('has Confirm as its main button, and Cancel under More, never beside it', () => {
    const shown = page(draft);
    expect(shown.main).toEqual([words.confirmOrder]);
    expect(shown.names).toEqual([words.confirmOrder, more]);
    expect(shown.html).toContain(band.confirm.dealer);
    expect(page({ ...draft, canCancel: false }).names).toEqual([words.confirmOrder]);
  });

  it('held for credit, has Release in its band for an Executive, and offers no Confirm', () => {
    const held = page({ ...draft, creditHold, canConfirm: false, canRelease: true });
    expect(held.main).toEqual([band.release]);
    expect(held.names).not.toContain(words.confirmOrder);
    // The figures are today's, and only the day it was held is of that day.
    expect(held.html).toContain('With this order Marwar Pumps would owe ₹13,440.00');
    expect(held.html).toContain('their credit limit is ₹1,000.00');
    expect(held.html).toMatch(/Held since <time[^>]*>01-12-2026<\/time>/);
    expect(held.html).toContain(en.orders.heldForCredit);
    expect(held.html).not.toContain(band.held.who);
  });

  it('held, offers no decision while the credit of today is not known', () => {
    const order = { ...draft, creditHold, canConfirm: false, canRelease: true };
    const held = page(order, null, { credit: null });
    expect(held.names).not.toContain(band.release);
    expect(held.names).toContain(band.readAgain);
    expect(held.html).toContain(band.held.creditNotRead);
  });

  it('held, tells no figure to someone the server gives no reason', () => {
    const held = page({
      ...draft,
      canConfirm: false,
      creditHold: { ...creditHold, reason: null, limit: null, exposure: null },
    });
    expect(held.html).toContain(band.held.title);
    expect(held.html).not.toContain('₹1,000.00');
    expect(held.html).toContain('Held since');
  });

  it('held, tells anyone else who decides, with no button', () => {
    const held = page({ ...draft, creditHold, canConfirm: false, canCancel: false });
    expect(held.names).toEqual([]);
    expect(held.html).toContain(band.held.who);
  });

  it('has Confirm again once the credit check would pass, and says so', () => {
    const lifted = page({ ...draft, creditHold: paid, canConfirm: true, canRelease: true });
    expect(lifted.main).toEqual([words.confirmOrder]);
    // Nothing holds it, so there is no hold to release.
    expect(lifted.names).not.toContain(band.release);
    expect(lifted.html).toContain(band.holdLifted.title);
    expect(lifted.html).not.toContain(en.orders.heldForCredit);
  });

  it('in order again, says so to someone who may not confirm it, and who does', () => {
    const lifted = page({ ...draft, creditHold: paid, canConfirm: false, canCancel: false });
    expect(lifted.html).toContain(band.holdLifted.title);
    expect(lifted.html).toContain(band.notConfirmed.who);
    expect(lifted.names).toEqual([]);
  });

  it('names who released it and why, for the person who confirms it', () => {
    const released = page({
      ...draft,
      creditRelease: { byName: 'Arvind', reason: 'Paid today', releasedAt: draft.createdAt },
    });
    expect(released.html).toContain('released by Arvind: Paid today');
  });
});

describe('the page of a confirmed order', () => {
  const confirmed: SalesOrderDto = {
    ...draft,
    state: 'confirmed',
    canConfirm: false,
    canCancel: false,
  };

  it('says the one thing it waits for and who moves it on', () => {
    const payment = page(confirmed, 'payment');
    expect(payment.html).toContain(band.payment.title);
    expect(payment.html).toContain(band.payment.who);
    expect(payment.names).toEqual([]);
    expect(page(confirmed, 'payment', { recordsPayments: true }).names).toEqual([
      band.payment.step,
    ]);
    expect(page(confirmed, 'stock').html).toContain(band.stock.who);
    // The loan is on the Payments view, whose part the link lands on.
    expect(page(confirmed, 'loan').html).toMatch(/view=payments#order-loan"/);
  });

  it('says that what it waits for could not be read, and stands no main button on it', () => {
    const unread = page(confirmed, 'notRead', { sendsGoods: true });
    expect(unread.html).toContain(band.notRead.title);
    expect(unread.html).not.toContain(band.clear.title);
    expect(unread.names).toEqual([band.readAgain]);
    expect(unread.main).toEqual([]);
  });

  it('offers its dispatch to whoever sends the goods, once nothing stops it', () => {
    const sends = { sendsGoods: true };
    expect(page(confirmed, null, sends).main).toEqual([words.makeDispatch]);
    expect(page(confirmed, 'payment', sends).main).toEqual([]);
    expect(page(confirmed).names).toEqual([]);
    expect(page({ ...confirmed, state: 'dispatched' }, null, sends).main).toEqual([]);
  });
});
