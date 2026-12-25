import type { AccountLoanRowDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { AccountLoans } from './account-loans';

const ID = '01990000-0000-7000-8000-00000000d101';

function loans(change: Partial<AccountLoanRowDto> = {}): string {
  const row: AccountLoanRowDto = {
    id: ID,
    entityId: 1,
    salesOrderId: ID,
    soNo: 'SO/1',
    lenderName: 'A lender',
    amount: null,
    sanctionedAmount: null,
    state: 'sanctioned',
    stateChangedAt: '2026-12-01T06:00:00.000Z',
    ...change,
  };
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <AccountLoans loans={[row]} />
    </NextIntlClientProvider>,
  );
}

it('says a loan’s lender and state, and its amount only when it is given', () => {
  expect(loans()).toContain('A lender · ');
  expect(loans()).not.toContain('₹');
  expect(loans({ amount: '5000.00' })).toContain('A lender · ₹5,000.00 · ');
});
