import { colors } from '@shakti/tokens';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LightOnPaper } from './light-on-paper';

describe('LightOnPaper', () => {
  it('gives the whole page the light theme, in print alone, over every theme of the root', () => {
    const html = renderToStaticMarkup(<LightOnPaper />);
    expect(html).toMatch(/^<style>@media print \{ :root:root:root:root \{ /);
    expect(html).toContain(`--text: ${colors.text.light};`);
    expect(html).toContain(`--surface: ${colors.surface.light};`);
    // Without it the root's own style, which the theme script writes, would stay dark: seen in a
    // browser by `e2e/public.spec.ts`.
    expect(html).toContain('color-scheme: light !important;');
    // As the style's text, React writes a quote as an entity, which a browser would not read.
    expect(html).not.toContain('&');
  });
});
