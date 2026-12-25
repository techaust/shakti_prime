import type { QuoteLeadRowDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { QuoteLeads } from './quote-leads';

const lead: QuoteLeadRowDto = {
  opportunityId: '01990000-0000-7000-8000-000000000001',
  entityId: 2,
  accountId: '01990000-0000-7000-8000-000000000002',
  customerName: 'Hemraj Kumawat',
  village: 'Bandikui',
  segment: 'residential_rooftop',
  pipelineName: 'Home rooftop',
  ownerName: null,
  gaps: [],
  size: { hp: null, kwp: 5.4, at: '2026-12-20T19:00:00.000Z' },
  tierName: 'Retail',
};
const words = (row: Partial<QuoteLeadRowDto>) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <QuoteLeads
        leads={{ ready: [{ ...lead, ...row }], missing: [], more: false }}
        narrowed={false}
        companies={undefined}
        showOwner={false}
        choosesLists
      />
    </NextIntlClientProvider>,
  )
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ');

describe('a lead ready for a quote', () => {
  it('says its size, the day of it in India, and the list its prices come from', () => {
    expect(words({})).toContain(
      '5.4 kWp rooftop system, sized on 21-12-2026 . Prices from Retail.',
    );
    expect(words({ size: { hp: 7.5, kwp: null, at: lead.size?.at ?? '' } })).toContain(
      '7.5 HP pump, sized on 21-12-2026',
    );
  });

  it('says only what is known of it', () => {
    const bare = words({ size: null, tierName: null });
    expect(bare).toContain('Hemraj Kumawat');
    expect(bare).not.toContain('sized on');
    expect(bare).not.toContain('Prices from');
  });
});
