import type { ReactNode } from 'react';
import type * as NextIntl from 'next-intl';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../../messages/en.json';
import type { AddressParams } from '../../../screens/sales-lists';
import DealerCreditPage from './page';

const { list, screen } = vi.hoisted(() => ({
  list: vi.fn(),
  screen: { activeEntityId: undefined as number | undefined },
}));
// Drawn alone here, with no frame round it to compare with.
vi.mock('../../../components/shell/drawn-for', () => ({
  DrawnFor: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('../../../actions/dealer-credit', () => ({ listDealerStandings: list }));
vi.mock('../../../actions/orders', () => ({}));
vi.mock('../../../screens/access', () => ({
  screenAccess: () =>
    Promise.resolve({
      principal: { entityIds: [1, 2] },
      access: {},
      activeEntityId: screen.activeEntityId,
    }),
  companyNames: () => ({ 1: 'Shakti Supreme', 2: 'Shakti Motor Pumps' }),
  screenTitle: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found');
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/dealer-credit',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('next-intl/server', async () => {
  const { createTranslator } = await vi.importActual<typeof NextIntl>('next-intl');
  return {
    getTranslations: (namespace: 'dealerCredit') =>
      Promise.resolve(createTranslator({ locale: 'en', messages: en, namespace })),
  };
});

const draw = async (params: AddressParams = {}) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      {await DealerCreditPage({ searchParams: Promise.resolve(params) })}
    </NextIntlClientProvider>,
  );
const counts = { attention: 3, by_hand: 4, all: 15 };

beforeEach(() => {
  screen.activeEntityId = undefined;
  list.mockResolvedValue({ ok: true, data: { items: [], nextCursor: null, counts } });
});

describe('Dealer credit', () => {
  it('opens on who needs attention, in every company of the request', async () => {
    expect(await draw()).toContain(en.dealerCredit.empty.attention);
    expect(list).toHaveBeenLastCalledWith({ view: 'attention', limit: 50 });
  });

  it('keeps to the company of the address, says so, and offers all of them', async () => {
    const page = await draw({ company: '2', view: 'all' });
    expect(list).toHaveBeenLastCalledWith({ view: 'all', limit: 50, entityId: 2 });
    expect(page).toContain('Only Shakti Motor Pumps is shown');
    expect(page).toContain('href="/dealer-credit?view=all"');
  });

  it('finds nothing for a company that is not one of the request’s', async () => {
    await expect(draw({ company: '3' })).rejects.toThrow('not found');
  });

  it('says that the dealers did not load, and never that there are none', async () => {
    list.mockResolvedValue({ ok: false, error: 'internal', reference: 'ABC123' });
    const page = await draw();
    expect(page).toContain(en.dealerCredit.failed.list);
    expect(page).not.toContain(en.dealerCredit.empty.attention);
  });
});
