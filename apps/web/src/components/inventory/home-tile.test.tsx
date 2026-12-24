import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import en from '../../../messages/en.json';
import { FoldedFigures, HomeFigures, type HomeFigure } from './home-tile';

const figure = (key: string, count: number): HomeFigure => ({
  key,
  label: `Figure ${key}`,
  count,
  href: `/inventory/counts?state=${key}`,
});
const figures = [figure('open', 2), figure('counting', 0), figure('review', 0)];
const drawn = (node: React.ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en}>
      {node}
    </NextIntlClientProvider>,
  );

describe('the figures of the overview', () => {
  it('show what waits, and leave what is zero to one folded line', () => {
    const shown = drawn(<HomeFigures label="Stock counts" figures={figures} />);
    expect(shown).toContain('Figure open');
    expect(shown).not.toContain('Figure counting');
    const folded = drawn(<FoldedFigures figures={figures} />);
    expect(folded).toContain('<details');
    expect(folded).toContain('2 figures are at zero');
    expect(folded).toContain('Figure counting');
    expect(folded).toContain('Figure review');
    expect(folded).not.toContain('Figure open');
  });

  it('draw no line where nothing is at zero, and no list where everything is', () => {
    expect(drawn(<FoldedFigures figures={[figure('open', 1)]} />)).toBe('');
    expect(drawn(<HomeFigures label="Stock counts" figures={[figure('open', 0)]} />)).toBe('');
  });
});
