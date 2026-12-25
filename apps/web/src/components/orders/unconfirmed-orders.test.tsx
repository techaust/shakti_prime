import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { UnconfirmedOrders } from './unconfirmed-orders';

const order = (n: number) => ({
  id: `01990000-0000-7000-8000-00000000f1${String(n).padStart(2, '0')}`,
  soNo: `SS/SO/2026-27/00${String(n).padStart(2, '0')}`,
  createdAt: '2026-12-24T05:00:00.000Z',
  grandTotal: '13440.00',
});
const draw = (count: number, more = false) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="Asia/Kolkata">
      <UnconfirmedOrders
        entityId={1}
        unconfirmed={{ orders: Array.from({ length: count }, (_, n) => order(n + 1)), more }}
      />
    </NextIntlClientProvider>,
  );
const said = (page: string) =>
  page
    .replace(/<[^>]*>/g, ' ')
    .replaceAll('&#x27;', "'")
    .replace(/\s+/g, ' ')
    // Dates and amounts keep to one line.
    .replaceAll('\u2060', '');

describe('the dealer’s orders that are not confirmed yet, on the form of another', () => {
  it('are named with their number, day and total, each with the way to open it', () => {
    const page = draw(1);
    expect(said(page)).toContain('An order of this dealer is not confirmed yet');
    expect(said(page)).toContain('SS/SO/2026-27/0001 , made 24-12-2026 , ₹13,440.00 with GST');
    expect(page).toContain('href="/orders/1/01990000-0000-7000-8000-00000000f101"');
    expect(draw(0)).toBe('');
  });

  it('are three at once, and all of them at a press', () => {
    expect(said(draw(3))).not.toContain('Show all');
    const page = said(draw(5));
    expect(page).toContain('5 orders of this dealer are not confirmed yet');
    expect(page.match(/SS\/SO/g)).toHaveLength(3);
    expect(page).toContain('Show all 5');
    expect(said(draw(20, true))).toContain('More than 20 orders of this dealer');
  });
});
