import type { Account360Dto, AccountLoanRowDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { ErasureWaitsLine } from '../privacy/erasure-waits-line';
import { AccountScreen } from './account-screen';

// What a customer's page says to whoever reads no lead: neither its leads nor its quotes, which it
// would otherwise call "none", and no amount of its loans.

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('next/dynamic', () => ({ default: () => () => null }));
const ID = '01990000-0000-7000-8000-00000000d101';

function page(
  readsLeads: boolean,
  loan: Partial<AccountLoanRowDto> = {},
  notice?: ReactNode,
): string {
  const view = {
    account: {
      id: ID,
      name: 'A dealer',
      type: 'dealer',
      gstin: null,
      billingStateCode: null,
      tierId: null,
      tierName: null,
    },
    entityId: 1,
    otherEntityIds: [],
    ownerId: null,
    ownerName: null,
    canEdit: false,
    readsLeads,
    quotes: [],
    orders: [],
    ordersWithoutPrices: [],
    contacts: [],
    sites: [],
    consents: [],
    leads: [],
    tasks: [],
    tags: [],
    timeline: { items: [], nextCursor: null },
  } as unknown as Account360Dto;
  const loans: AccountLoanRowDto[] = [
    {
      id: ID,
      entityId: 1,
      salesOrderId: ID,
      soNo: 'SO/1',
      lenderName: 'A lender',
      amount: null,
      sanctionedAmount: null,
      state: 'sanctioned',
      stateChangedAt: '2026-12-01T06:00:00.000Z',
      ...loan,
    },
  ];
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <AccountScreen initial={view} companies={{ 1: 'A company' }} loans={loans} notice={notice} />
    </NextIntlClientProvider>,
  );
}

const words = en.customers;

describe('a customer’s page', () => {
  it('has no Leads and no Quotes for whoever reads no lead, and does not speak of leads', () => {
    const html = page(false);
    expect(html).not.toContain(words.leads.empty);
    expect(html).not.toContain(words.quotes.empty);
    expect(html).toContain(words.orders.empty);
    expect(html).toContain(words.account.readOnlyNoLeads);
    expect(html).not.toContain('through your leads');
  });

  it('has them, and says how it is read, for whoever reads leads', () => {
    const html = page(true);
    expect(html).toContain(words.leads.empty);
    expect(html).toContain(words.quotes.empty);
    expect(html).toContain(words.account.readOnly);
  });

  it('says before anything else that an erasure of one of its people waits for an order', () => {
    const { title, detail } = en.privacy.customerWaits;
    expect(page(true)).not.toContain(title);
    const html = page(false, {}, <ErasureWaitsLine />);
    expect(html).toContain(detail);
    expect(html.indexOf(title)).toBeGreaterThan(-1);
    expect(html.indexOf(title)).toBeLessThan(html.indexOf(words.account.company));
  });

  it('says a loan’s lender and state, and its amount only when it is given', () => {
    const without = page(false);
    expect(without).toContain('A lender · ');
    expect(without).not.toContain('₹');
    expect(page(true, { amount: '5000.00' })).toContain('A lender · ₹5,000.00 · ');
  });
});
