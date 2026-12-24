import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { ShortTotal, SpokenTotal } from './short-total';

const drawn = (total: Parameters<typeof ShortTotal>[0]) => {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en}>
      <ShortTotal {...total} />
      <SpokenTotal amount={total.amount} old={total.old} />
    </NextIntlClientProvider>,
  );
  return {
    dimmed: /^<p class="[^"]*text-text-muted/.test(html),
    said: /role="status"[^>]*>([^<]*)</.exec(html)?.[1],
    html,
  };
};

describe('the total beside the button of a quote or an order', () => {
  it('is read out once it is of the lines as they stand', () => {
    const total = drawn({ amount: '₹13,440.00', old: false, working: false });
    expect(total.dimmed).toBe(false);
    expect(total.said).toBe('Total with GST ₹13,440.00');
  });

  it('is dimmed and not read out while the next one is worked out, or did not come', () => {
    for (const working of [true, false]) {
      const total = drawn({ amount: '₹13,440.00', old: true, working });
      expect(total.dimmed).toBe(true);
      expect(total.said).toBe('');
      expect(total.html).toContain('₹13,440.00');
      expect(total.html.includes(en.salesBuilder.workingOut)).toBe(working);
    }
  });

  it('is no amount without a line', () => {
    expect(drawn({ amount: undefined, old: false, working: false }).said).toBe('');
  });
});
