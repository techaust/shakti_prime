import type { OrderViewWait, SalesOrderDto } from '@shakti/contracts';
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
  confirmedAt: null,
  confirmedByName: null,
  creditHold: null,
  creditRelease: null,
  cancelReason: null,
  canConfirm: true,
  canRelease: false,
  canCancel: true,
};
const creditHold: SalesOrderDto['creditHold'] = {
  reason: 'credit_limit_exceeded',
  heldAt: '2026-12-01T06:00:00.000Z',
  limit: '1000.00',
  exposure: '13440.00',
  invoiceNo: null,
  invoiceAgeDays: null,
  creditDays: null,
};

/** The page's buttons by name, and which of them are the coloured main one. */
function page(
  order: SalesOrderDto,
  wait: OrderViewWait | null = null,
  reach: { recordsPayments?: boolean; sendsGoods?: boolean } = {},
) {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <OrderScreen initial={order} company="Shakti Supreme" wait={wait} {...reach} />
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
    expect(shown.html).toContain(band.confirm.detail);
    expect(page({ ...draft, canCancel: false }).names).toEqual([words.confirmOrder]);
  });

  it('held for credit, has Release in its band for an Executive, and offers no Confirm', () => {
    const held = page({ ...draft, creditHold, canConfirm: false, canRelease: true });
    expect(held.main).toEqual([band.release]);
    expect(held.names).not.toContain(words.confirmOrder);
    expect(held.html).toContain('Marwar Pumps would owe ₹13,440.00');
    expect(held.html).toContain('limit is ₹1,000.00');
    expect(held.html).not.toContain(band.held.who);
  });

  it('held, tells anyone else who decides, with no button', () => {
    const held = page({ ...draft, creditHold, canConfirm: false, canCancel: false });
    expect(held.names).toEqual([]);
    expect(held.html).toContain(band.held.who);
  });

  it('has Confirm again once the credit check would pass, and says so', () => {
    const lifted = page({ ...draft, creditHold, canConfirm: true, canRelease: true });
    expect(lifted.main).toEqual([words.confirmOrder]);
    expect(lifted.names).toContain(band.release);
    expect(lifted.html).toContain(band.holdLifted.title);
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

  it('offers its dispatch to whoever sends the goods, once nothing stops it', () => {
    const sends = { sendsGoods: true };
    expect(page(confirmed, null, sends).main).toEqual([words.makeDispatch]);
    expect(page(confirmed, 'payment', sends).main).toEqual([]);
    expect(page(confirmed).names).toEqual([]);
    expect(page({ ...confirmed, state: 'dispatched' }, null, sends).main).toEqual([]);
  });
});
