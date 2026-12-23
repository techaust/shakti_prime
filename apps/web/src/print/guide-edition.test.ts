import { GUIDES } from '@shakti/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { guideHelp } from '../help/content';
import type { HelpBlock } from '../help/markdown';
import { editionOf, guideEdition } from './guide-edition';
import type * as Styles from './styles';

// Stand-ins a test switches on, for a stylesheet, a font file and a colour of another release.
const changed = vi.hoisted(() => ({ css: '', font: '', colour: '' }));
vi.mock('./styles', async (importOriginal) => {
  const real = await importOriginal<typeof Styles>();
  const fonts = () => `${real.interFontFaces()}${changed.font}`;
  return {
    ...real,
    interFontFaces: fonts,
    baseCss: (options?: Styles.TemplateOptions) =>
      `${real.baseCss(options).replace(real.interFontFaces(), fonts())}${changed.css}`,
    lightColor: (name: Parameters<typeof real.lightColor>[0]) =>
      `${real.lightColor(name)}${changed.colour}`,
  };
});
afterEach(() => {
  Object.assign(changed, { css: '', font: '', colour: '' });
});

const paragraph = (text: string): HelpBlock => ({
  kind: 'paragraph',
  content: [{ kind: 'text', text }],
});
const GUIDE = { title: 'Guide for store staff', blocks: [paragraph('Count the stock.')] };

describe('a guide’s edition', () => {
  it('stays the same while nothing changes, and differs from guide to guide', async () => {
    const editions = await Promise.all(GUIDES.map((guide) => guideEdition(guide)));
    for (const edition of editions) expect(edition).toMatch(/^[0-9a-f]{64}$/);
    expect(new Set(editions).size).toBe(GUIDES.length);
    expect(editionOf(await guideHelp('store'))).toBe(await guideEdition('store'));
    expect(editionOf(structuredClone(GUIDE))).toBe(editionOf(GUIDE));
  });

  it('changes with any of its words', () => {
    const edition = editionOf(GUIDE);
    expect(editionOf({ ...GUIDE, title: 'Guide for the store' })).not.toBe(edition);
    expect(editionOf({ ...GUIDE, blocks: [paragraph('Count the stock')] })).not.toBe(edition);
    expect(editionOf({ ...GUIDE, blocks: [...GUIDE.blocks, paragraph('Ask.')] })).not.toBe(edition);
  });

  it('changes with the template: how a part prints, its styles, colours and fonts', () => {
    const edition = editionOf(GUIDE);
    const heading: HelpBlock = {
      kind: 'heading',
      level: 2,
      content: [{ kind: 'text', text: 'Count the stock.' }],
    };
    expect(editionOf({ ...GUIDE, blocks: [heading] })).not.toBe(edition);
    for (const part of ['css', 'font', 'colour'] as const) {
      changed[part] = '/* another release */';
      expect(editionOf(GUIDE), part).not.toBe(edition);
      changed[part] = '';
    }
    expect(editionOf(GUIDE)).toBe(edition);
  });
});
