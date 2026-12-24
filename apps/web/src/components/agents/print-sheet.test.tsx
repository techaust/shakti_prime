import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { PrintSheet } from './print-sheet';

it('is light on paper to the edge, whatever theme the screen is in', () => {
  const css = /<style>([^]*)<\/style>/.exec(
    renderToStaticMarkup(<PrintSheet>text</PrintSheet>),
  )?.[1];
  // Named four times over, the root wins against the device's theme, a chosen one and high contrast.
  expect(css).toMatch(/^@media print \{[^]*:root:root:root:root \{[^}]*color-scheme: light;/);
});
