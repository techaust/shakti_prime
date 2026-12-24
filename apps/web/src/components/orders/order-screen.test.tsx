import type { SalesOrderDto } from '@shakti/contracts';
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
function page(order: SalesOrderDto) {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <OrderScreen initial={order} company="Shakti Supreme" />
    </NextIntlClientProvider>,
  ).replaceAll('&#x27;', "'");
  const buttons = [...html.matchAll(/<button[^>]*class="([^"]*)"[^>]*>(.*?)<\/button>/g)].map(
    ([, classes = '', inner = '']) => ({
      name: inner.replace(/<[^>]*>/g, ''),
      main: /(^|\s)bg-accent(\s|$)/.test(classes),
    }),
  );
  return {
    html,
    names: buttons.map((b) => b.name),
    main: buttons.filter((b) => b.main).map((b) => b.name),
  };
}

const words = en.orders.page;

describe('the main button of an order', () => {
  it('is Confirm for a draft that is not held', () => {
    expect(page(draft)).toMatchObject({
      names: [words.cancel, words.confirmOrder],
      main: [words.confirmOrder],
    });
  });

  it('is Release for an Executive on a held order, and Confirm is not offered', () => {
    const held = page({ ...draft, creditHold, canConfirm: false, canRelease: true });
    expect(held.names).toEqual([words.cancel, words.release]);
    expect(held.main).toEqual([words.release]);
    expect(held.html).toContain(words.releaseIntro);
    expect(held.html).not.toContain(words.holdLifted);
  });

  it('is none for a person who may only confirm, whom the note sends to an Executive', () => {
    const held = page({ ...draft, creditHold, canConfirm: false, canCancel: false });
    expect(held.names).toEqual([]);
    expect(held.html).toContain('ask an Executive to release the order');
  });

  it('is Confirm again once the credit check would pass, and the page says so', () => {
    const lifted = page({ ...draft, creditHold, canConfirm: true, canRelease: true });
    expect(lifted.names).toEqual([words.cancel, words.release, words.confirmOrder]);
    expect(lifted.main).toEqual([words.confirmOrder]);
    expect(lifted.html).toContain(words.holdLifted);
    expect(lifted.html).not.toContain(words.releaseIntro);
  });
});
