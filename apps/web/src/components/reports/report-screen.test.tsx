import type { QuoteToOrderDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import en from '../../../messages/en.json';
import { ReportScreen } from './report-screen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

/** The *Quotes to orders* page with `withoutSentTime` quotes left out of its figures. */
function page(withoutSentTime: number): string {
  const figures = { quotes: 4, accepted: 2, orders: 1, ratePercent: 25 };
  const report: QuoteToOrderDto = {
    report: 'quote_to_order',
    entityId: 1,
    from: '2026-11-01',
    to: '2026-11-30',
    groupBy: 'segment',
    segment: null,
    rows: [{ key: 'farmer_pumps', name: null, ...figures }],
    totals: figures,
    withoutSentTime,
    truncated: false,
  };
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <ReportScreen report={report} companies={{ 1: 'Agro Solar Hub' }} />
    </NextIntlClientProvider>,
  );
}

describe('the line for quotes with no sending date', () => {
  // The count holds the quotes that still show they were sent (`readQuoteToOrder`), so the
  // sentence calls it the least there were and names the ones it cannot tell.
  const LAPSED =
    'Quotes from that time that have since expired or been withdrawn may have been sent too, and are not in this number.';

  it('counts one quote', () => {
    expect(page(1)).toContain(
      `At least 1 quote made in the period was sent before sending dates were kept, so it is not counted here. ${LAPSED}`,
    );
  });

  it('counts several, grouped in the Indian way', () => {
    expect(page(2)).toContain(
      `At least 2 quotes made in the period were sent before sending dates were kept, so they are not counted here. ${LAPSED}`,
    );
    expect(page(1234)).toContain('At least 1,234 quotes made in the period were sent');
  });

  it('is not there when no quote is left out', () => {
    const html = page(0);
    expect(html).toContain(en.reports.caption.quote_to_order);
    expect(html).not.toContain('sending dates');
  });
});
