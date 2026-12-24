import type { CustomerMergeSummaryDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { AccountDuplicates } from './account-duplicates';

vi.mock('../../actions/duplicates', () => ({
  listAccountDuplicates: vi.fn(),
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
      <AccountDuplicates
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
        accountId={accountId}
        entityId={1}
        companies={{ 1: 'Shakti Supreme' }}
        onChanged={() => undefined}
      />
    </NextIntlClientProvider>,
  );
}

describe('the customers merged into this one', () => {
  it('are named, each with the button that undoes the merge', () => {
    const html = render({ mergedAccountName: 'Ramesh farm', undoable: true });
    expect(html).toContain('Ramesh farm was merged into this customer on');
    expect(html).toContain('<button');
  });

  it('are nameless and stay merged once an erasure reached one of the two', () => {
    const html = render({ mergedAccountName: null, undoable: false });
    expect(html).toContain('Another customer was merged into this customer on');
    expect(html).not.toContain('<button');
  });
});
