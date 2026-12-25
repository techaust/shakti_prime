import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Total } from './total';

it('gets smaller in a narrow place, and is never broken or wider than it', () => {
  const html = renderToStaticMarkup(<Total label="Total with GST">₹1,50,00,000.00</Total>);
  expect(html).toContain('@container');
  expect(html).toMatch(/whitespace-nowrap[^>]*12\.5cqi[^>]*>₹1,50,00,000\.00</);
});
