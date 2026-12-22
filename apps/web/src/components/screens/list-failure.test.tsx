import type { PriceListDto } from '@shakti/contracts';
import type { ReactElement } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { ItemsScreen } from '../catalogue/items-screen';
import { KitsScreen } from '../catalogue/kits-screen';
import { CustomersScreen } from '../customers/customers-screen';
import { DuplicatesScreen } from '../duplicates/duplicates-screen';
import { LeadsScreen } from '../leads/leads-screen';
import { DealerCreditScreen } from '../orders/dealer-credit-screen';
import { OrdersScreen } from '../orders/orders-screen';
import { PriceMasterScreen } from '../pricing/price-master-screen';
import { QuotesScreen } from '../quotes/quotes-screen';
import type { CommandFailure } from './use-command';

// A list that could not be read says so and never that there is nothing: under the error, "No
// orders yet" would tell a person the order they look for does not exist.

const read = vi.hoisted(() => ({ failure: undefined as CommandFailure | undefined }));

vi.mock('./use-command', async (original) => ({
  ...(await original<typeof import('./use-command')>()),
  useQuery: () => ({ load: vi.fn(), pending: false, failure: read.failure }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('../../actions/catalogue', () => ({}));
vi.mock('../../actions/crm', () => ({}));
vi.mock('../../actions/duplicates', () => ({}));
vi.mock('../../actions/orders', () => ({}));
vi.mock('../../actions/pricing', () => ({}));
vi.mock('../../actions/quotes', () => ({}));
vi.mock('../../actions/profile', () => ({
  deleteView: vi.fn(),
  listSavedViews: vi.fn(),
  saveView: vi.fn(),
}));

const nothing = { items: [], nextCursor: null };
const many = { companies: { 1: 'Shakti Supreme' }, showCompany: false };

const list: PriceListDto = {
  id: '01990000-0000-7000-8000-00000000f001',
  tierCode: 'retail',
  tierName: 'Retail',
  entityId: 1,
  version: 1,
  effectiveFrom: '2026-12-01',
  effectiveTo: null,
  open: true,
  state: 'live',
  approvedAt: '2026-11-28T05:00:00.000Z',
};

const screens: [name: string, empty: string, screen: ReactElement][] = [
  ['Quotes', en.quotes.empty, <QuotesScreen key="q" initial={nothing} {...many} />],
  [
    'Orders',
    en.orders.empty,
    <OrdersScreen
      key="o"
      initial={{ ...nothing, searchCapped: false }}
      initialShow={undefined}
      {...many}
    />,
  ],
  [
    'Dealer credit',
    en.dealerCredit.empty,
    <DealerCreditScreen
      key="d"
      initial={{ ...nothing, fromTally: false }}
      entityId={1}
      companies={many.companies}
    />,
  ],
  [
    'Customers',
    en.customers.empty,
    <CustomersScreen key="c" initial={{ ...nothing, truncated: false }} {...many} />,
  ],
  [
    'Leads',
    en.leads.empty,
    <LeadsScreen key="l" initial={nothing} pipelines={[]} canAdd {...many} />,
  ],
  [
    'Leads, read only',
    en.leads.emptyReadOnly,
    <LeadsScreen key="r" initial={nothing} pipelines={[]} canAdd={false} {...many} />,
  ],
  [
    'Duplicates',
    en.duplicates.empty,
    <DuplicatesScreen key="u" initial={nothing} companies={many.companies} />,
  ],
  [
    'Price lists',
    en.priceMaster.empty,
    <PriceMasterScreen
      key="p"
      lists={[list]}
      companies={many.companies}
      initialListId={list.id}
      initialPage={nothing}
      canSetPrices={false}
      coversAllCompanies={false}
    />,
  ],
  [
    'Items',
    en.catalogue.itemsEmpty,
    <ItemsScreen key="i" initialPage={nothing} canWrite={false} canImport={false} />,
  ],
  ['Kits', en.catalogue.kitsEmpty, <KitsScreen key="k" initialPage={nothing} canWrite={false} />],
];

/** The words a person reads, with the markup's own spellings undone. */
function words(screen: ReactElement, failure: CommandFailure | undefined): string {
  read.failure = failure;
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {screen}
    </NextIntlClientProvider>,
  ).replaceAll('&#x27;', "'");
}

describe('a list that could not be read', () => {
  it.each(screens)('%s: names the failure and not an empty list', (_name, empty, screen) => {
    expect(words(screen, undefined)).toContain(empty);
    const failed = words(screen, { error: 'internal', attempt: 1 });
    expect(failed).toContain(en.errors.internal);
    expect(failed).not.toContain(empty);
  });
});
