import type { ReactNode } from 'react';
import type * as NextIntl from 'next-intl';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../../../messages/en.json';
import PriceListPage from './page';

const { read } = vi.hoisted(() => ({ read: vi.fn() }));
// Drawn alone here, with no frame round it to compare with.
vi.mock('../../../../../components/shell/drawn-for', () => ({
  DrawnFor: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../../../../../actions/pricing', () => ({
  readPriceSheet: read,
  approvePriceList: vi.fn(),
  archivePriceList: vi.fn(),
  setPrice: vi.fn(),
}));
vi.mock('../../../../../screens/items-access', () => ({
  pricesAccess: () =>
    Promise.resolve({
      setsPrices: true,
      forEveryCompany: true,
      companies: { 1: 'Shakti Supreme' },
      principal: { entityIds: [1, 2, 3, 4] },
      access: {},
      activeEntityId: undefined,
    }),
}));
vi.mock('../../../../../screens/access', () => ({
  canChooseAllCompanies: () => true,
  screenTitle: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/price-master/lists/a',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await vi.importActual<typeof NextIntl>('next-intl');
  return {
    getTranslations: (namespace: 'priceMaster') =>
      Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace })),
  };
});

const LIST = '01990000-0000-7000-8000-000000000001';
const words = en.priceMaster.sheet;
const draw = async () =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {await PriceListPage({
        params: Promise.resolve({ id: LIST }),
        searchParams: Promise.resolve({}),
      })}
    </NextIntlClientProvider>,
  );

/** The list with one pump on it, 200 rupees there and 100 today. */
function answer(list: object, more: object = {}) {
  read.mockResolvedValue({
    ok: true,
    data: {
      list: {
        id: LIST,
        tierCode: 'retail',
        tierName: 'Retail',
        entityId: null,
        version: 2,
        effectiveFrom: '2027-01-01',
        effectiveTo: null,
        open: true,
        state: 'draft',
        approvedAt: null,
        ...list,
      },
      todayList: null,
      approvedByName: null,
      startPassed: false,
      counts: { not_priced: 1, changed: 1, all: 2 },
      items: [
        {
          kind: 'item',
          id: '01990000-0000-7000-8000-000000000101',
          sku: 'P-1',
          name: 'Pump 1',
          unit: 'nos',
          today: '100.00',
          price: '200.00',
          change: '100.00',
        },
      ],
      nextCursor: null,
      ...more,
    },
  });
}

beforeEach(() => {
  read.mockReset();
});

describe('One price list', () => {
  it('is typed down and approved while it is a draft', async () => {
    answer({});
    const page = await draw();
    expect(page).toContain('data-price-box');
    expect(page).toContain(words.approve);
  });

  it('is no longer typed on once the start day of the draft has passed, and says so', async () => {
    answer({ effectiveFrom: '2026-12-01' }, { startPassed: true });
    const page = await draw();
    expect(page).not.toContain('data-price-box');
    expect(page).not.toContain(words.approve);
    expect(page).toContain(words.passed.title);
  });

  it('is only read once it is in use, and says who approved it and when', async () => {
    answer(
      { state: 'live', effectiveFrom: '2026-04-01', approvedAt: '2026-03-30T06:00:00.000Z' },
      { approvedByName: 'Asha Rao' },
    );
    const page = await draw();
    expect(page).not.toContain('data-price-box');
    expect(page).not.toContain(words.approve);
    expect(page).toContain(words.inUse.title);
    expect(page).toContain(
      'Approved by Asha Rao on <span class="whitespace-nowrap">30-03-2026</span>.',
    );
  });
});
