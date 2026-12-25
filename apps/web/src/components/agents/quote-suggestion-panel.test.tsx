import type { QuoteLineDto } from '@shakti/contracts';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { QuoteLinesTable } from '../quotes/quote-tables';

// Beside the list of the inbox, a suggested quote's table leaves out four of its columns by their
// place (`quote-suggestion-panel.tsx`): a column that moves would take the wrong one away.

it('the columns the inbox leaves out are the number, the HSN, the taxable value and the GST', () => {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <QuoteLinesTable
        lines={[] as QuoteLineDto[]}
        caption="Lines"
        availability={{ withCounts: false, lines: [] }}
      />
    </NextIntlClientProvider>,
  );
  const columns = [...html.matchAll(/<th scope[^>]*>(.*?)<\/th>/gs)].map((m) => m[1]);
  expect(columns).toHaveLength(9);
  const { position, item, hsn, quantity, rate, taxable, gst, total } = en.quotes.page.lineColumns;
  expect(columns.slice(0, 8)).toEqual([position, item, hsn, quantity, rate, taxable, gst, total]);
});
