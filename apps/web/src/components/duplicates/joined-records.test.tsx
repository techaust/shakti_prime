import type { CustomerMergeSummaryDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { JoinedRecords } from './joined-records';

vi.mock('../../actions/duplicates', () => ({
  listJoinedRecords: vi.fn(),
  unmergeCustomers: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

function render(merge: Pick<CustomerMergeSummaryDto, 'mergedAccountName' | 'undoable'>): string {
  const accountId = '01990000-0000-7000-8000-00000000b001';
  const none = {
    contacts: 0,
    sites: 0,
    relationships: 0,
    leads: 0,
    tasks: 0,
    tags: 0,
    consents: 0,
    activities: 0,
    orders: 0,
    payments: 0,
    loans: 0,
    projects: 0,
    documents: 0,
    identityDocuments: 0,
    products: 0,
    claims: 0,
  };
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <JoinedRecords
        initial={{
          candidates: [],
          canMerge: true,
          merges: [
            {
              id: '01990000-0000-7000-8000-00000000c001',
              entityId: 1,
              mergedAccountId: '01990000-0000-7000-8000-00000000b002',
              mergedAt: '2026-12-23T06:30:00.000Z',
              moved: none,
              ...merge,
            },
          ],
        }}
      />
    </NextIntlClientProvider>,
  );
}

describe('the records joined with this customer', () => {
  it('are named, each with the button that takes it back', () => {
    const html = render({ mergedAccountName: 'Ramesh farm', undoable: true });
    expect(html).toContain('Ramesh farm was joined with this customer on');
    expect(html).toContain('<button');
  });

  it('are nameless and stay joined once an erasure reached one of the two', () => {
    const html = render({ mergedAccountName: null, undoable: false });
    expect(html).toContain('Another customer was joined with this customer on');
    expect(html).not.toContain('<button');
  });
});
