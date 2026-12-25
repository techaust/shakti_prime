import type {
  OrderViewRowDto,
  OrderViewRowWithoutPricesDto,
  OrderWithoutPricesDto,
  OrderWithoutPricesRowDto,
} from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { ItemsToPack } from './items-to-pack';
import { OrderWithoutPricesScreen } from './order-without-prices-screen';
import { OrdersList } from './orders-list';

// Drawn alone here, with no frame round it to compare with.
vi.mock('../shell/drawn-for', () => ({
  DrawnFor: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('next/dynamic', () => ({ default: () => () => null }));
vi.mock('../../actions/orders', () => ({
  listOrderView: vi.fn(),
  listOrderViewWithoutPrices: vi.fn(),
}));

// The Orders list and page for whoever sends the goods: what is left out is not there at all.

const row: OrderWithoutPricesRowDto = {
  id: '01990000-0000-7000-8000-00000000f201',
  entityId: 1,
  soNo: 'SS/SO/2026-27/0008',
  customerName: 'Marwar Pumps',
  state: 'confirmed',
  creditHeld: false,
  createdAt: '2026-12-01T05:00:00.000Z',
};
const order: OrderWithoutPricesDto = {
  ...row,
  addressLines: ['Plot 7, canal road', 'Jaipur 302061'],
  waits: [],
  lines: [
    {
      id: '01990000-0000-7000-8000-00000000f202',
      position: 1,
      itemId: '01990000-0000-7000-8000-00000000f203',
      kitId: null,
      sku: 'PMP-5',
      description: 'Pump set, 5 HP',
      unit: 'nos',
      qty: '2.000',
    },
  ],
};

const markup = (node: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {node}
    </NextIntlClientProvider>,
  ).replaceAll('&#x27;', "'");
const page = (over: Partial<OrderWithoutPricesDto> = {}) =>
  markup(
    <OrderWithoutPricesScreen order={{ ...order, ...over }} company="Shakti Supreme">
      <ItemsToPack lines={order.lines} availability={undefined} />
    </OrderWithoutPricesScreen>,
  );

describe('the order page without prices', () => {
  it('shows the number, the customer, the site and the items, and no price, quote or lead', () => {
    const html = page();
    for (const shown of [order.soNo, 'Marwar Pumps', 'Plot 7, canal road', 'Pump set, 5 HP']) {
      expect(html).toContain(shown);
    }
    const { rate, amount, gst, total } = en.quotes.lines;
    for (const hidden of ['₹', rate, amount, gst, total, '/quotes/']) {
      expect(html).not.toContain(hidden);
    }
    expect(html).not.toContain(en.orders.waits.heading);
  });

  it('says each reason the order waits, in words with no figure', () => {
    const { heading, ...reasons } = en.orders.waits;
    for (const [wait, sentence] of Object.entries(reasons)) {
      const html = page({ waits: [wait as keyof typeof reasons] });
      expect(html).toContain(heading);
      expect(html).toContain(sentence);
      expect(sentence).not.toMatch(/\d|\{/);
    }
  });

  it('says a draft held for credit is held', () => {
    expect(page({ state: 'draft', creditHeld: true, waits: ['credit'] })).toContain(
      en.orders.heldForCredit,
    );
  });
});

describe('an order without prices that nothing stops', () => {
  it('offers its dispatch, and one that waits does not', () => {
    const { makeDispatch } = en.orders.page;
    expect(page()).toContain(makeDispatch);
    expect(page({ waits: ['stock'] })).not.toContain(makeDispatch);
    expect(page({ state: 'dispatched' })).not.toContain(makeDispatch);
  });
});

describe('the orders list', () => {
  const now = '2026-12-03T05:00:00.000Z';
  const listed: OrderViewRowWithoutPricesDto = {
    id: row.id,
    entityId: 1,
    soNo: row.soNo,
    customerName: row.customerName,
    state: 'confirmed',
    wait: 'payment',
    since: '2026-12-01T05:00:00.000Z',
    createdAt: row.createdAt,
  };
  const list = (item: OrderViewRowDto | OrderViewRowWithoutPricesDto, withoutPrices: boolean) =>
    markup(
      <OrdersList
        first={{
          items: [item] as OrderViewRowDto[],
          nextCursor: null,
          searchCapped: false,
          counts: null,
        }}
        input={{ view: 'attention' }}
        withoutPrices={withoutPrices}
        now={now}
        companies={undefined}
      />,
    );
  const { total } = en.orders.list.columns;

  it('has no Total without prices, and one in full', () => {
    const without = list(listed, true);
    expect(without).toContain(row.soNo);
    for (const hidden of [`>${total}<`, '₹']) expect(without).not.toContain(hidden);

    const full = list({ ...listed, madeByName: 'Kavita', grandTotal: '13440.00' }, false);
    for (const shown of [`>${total}<`, '₹13,440.00']) expect(full).toContain(shown);
  });

  it('says what the order waits for, who moves it on and since when', () => {
    const html = list(listed, true);
    const { badge, who } = en.orders.list.waits.payment;
    for (const shown of [badge, who, '2 days', 'Confirmed on 01-12-2026']) {
      expect(html).toContain(shown);
    }
  });

  it('has a sentence without a figure for each thing an order waits for, and each place it stands', () => {
    for (const words of Object.values({ ...en.orders.list.waits, ...en.orders.list.stands })) {
      expect(`${words.badge} ${words.who}`).not.toMatch(/\d|\{/);
    }
  });
});
