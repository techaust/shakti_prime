import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { LightOnPaper } from '../light-on-paper';
import { PrintSheet } from './print-sheet';

it('is light on paper as every page that is printed, and shows the sheet alone', () => {
  const html = renderToStaticMarkup(<PrintSheet>text</PrintSheet>);
  expect(html).toContain(renderToStaticMarkup(<LightOnPaper />));
  expect(html).toMatch(/@media print \{[^]*body \* \{ visibility: hidden; \}/);
});
