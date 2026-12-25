import type { EntityDto } from '@shakti/contracts';
import { missingPaperDetails } from '@shakti/domain';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { CompaniesTable } from './companies-table';
import { CompanyScreen } from './company-screen';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/settings/companies/3',
}));
vi.mock('../../actions/org', () => ({ setClickToDial: vi.fn(), restoreEntityChannel: vi.fn() }));

const bare: EntityDto = {
  id: 3,
  code: 'ASH',
  legalName: 'Agro Solar Hub',
  brandName: 'Agro Solar',
  stateCode: '08',
  gstin: null,
  upiId: null,
  addressLine1: null,
  addressLine2: null,
  city: null,
  pin: null,
  phone: null,
  email: null,
  website: null,
  bankDetailsSet: false,
};
const whole: EntityDto = {
  ...bare,
  id: 1,
  legalName: 'Shakti Supreme',
  gstin: '08AAAAA0000A1Z5',
  addressLine1: 'Tonk road',
  city: 'Jaipur',
  bankDetailsSet: true,
};

const render = (node: React.ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en}>
      {node}
    </NextIntlClientProvider>,
  );
const page = (company: EntityDto) => {
  const limit = { contentTypes: ['image/png'], maxBytes: 1 };
  return render(
    <CompanyScreen
      company={company}
      missing={missingPaperDetails(company)}
      branding={{ entity_logo: undefined, letterhead: undefined }}
      brandingFailure={undefined}
      limits={{ entity_logo: limit, letterhead: limit }}
      numbers={{ inUse: [], outOfUse: [], clickToDial: true }}
      numbersFailure={undefined}
    />,
  );
};

describe('Settings › Companies', () => {
  it('says which company cannot print a whole quote, by the rule a quote goes by', () => {
    const html = render(
      <CompaniesTable
        rows={[whole, bare].map((company) => ({
          company,
          missing: missingPaperDetails(company),
        }))}
      />,
    );
    expect(html).toContain('Ready');
    expect(html).toContain('3 things missing');
    expect(html).toContain('href="/settings/companies/3"');
  });

  it('names what is missing and leads to the first of it', () => {
    const html = page(bare);
    expect(html).toContain('Quotes print without an address, a GSTIN and a bank account');
    expect(html).toContain('href="/settings/companies/3?edit=address"');
    expect(page({ ...bare, addressLine1: 'Tonk road' })).toContain('?edit=gstin');
    // The bank account alone is a dialog of the page, so its button leads nowhere else.
    const bankOnly = page({ ...whole, bankDetailsSet: false });
    expect(bankOnly).toContain('Quotes print without a bank account');
    expect(bankOnly).toContain('>Add it<');
    expect(bankOnly).not.toContain('?edit=address');
  });

  it('counts no UPI ID, logo or number as missing, and says that each is not there', () => {
    const html = page(whole);
    expect(html).not.toContain('Quotes print without');
    expect(html).not.toContain('Missing');
    expect(html).toContain('Not added');
    expect(html).toContain('Not connected');
  });
});
