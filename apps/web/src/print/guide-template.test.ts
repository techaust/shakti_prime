// HP1: the one-page guides through their print template. Structure only; the journeys print each
// guide with Chromium and count its pages (`e2e/help.spec.ts`).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { parseHelp } from '../help/markdown';
import { GUIDES } from '@shakti/contracts';
import { isHelpRoute } from '../help/registry';
import { guideFileName, renderGuide } from './guide-template';
import { lightColor } from './styles';

const guide = (name: string) =>
  parseHelp(
    readFileSync(join(import.meta.dirname, '..', '..', 'help', 'guides', `${name}.md`), 'utf8'),
    isHelpRoute,
  ).document;

describe('the role guides (HP1)', () => {
  it('print every guide light, on A4, with its title, headings, lists and words', () => {
    for (const name of GUIDES) {
      const doc = guide(name);
      const { html, options } = renderGuide(doc);
      expect(html, name).toContain(`<title>${doc.title}</title>`);
      expect(html, name).toContain(en.print.guide.brand);
      expect(html, name).toContain(`--bg:${lightColor('bg')};`);
      expect(html, name).toContain('color-scheme:light');
      expect(html, name).not.toContain('prefers-color-scheme');
      expect(html, name).not.toMatch(/<a\s/);
      expect(html, name).toMatch(/<h2>/);
      expect(html, name).toMatch(/<li>/);
      expect(options).toMatchObject({ format: 'A4' });
      expect(options.footerTemplate).toContain(en.print.guide.footer);
    }
  });

  it('prints a mark in a guide as text, never as markup', () => {
    const { html } = renderGuide({
      title: 'A <b>title</b>',
      blocks: [
        { kind: 'paragraph', content: [{ kind: 'text', text: '<script>alert(1)</script>' }] },
        {
          kind: 'list',
          ordered: false,
          items: [[{ kind: 'link', text: '<img src=x>', href: '/leads' }]],
        },
      ],
    });
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x&gt;');
    expect(html).toContain('A &lt;b&gt;title&lt;/b&gt;');
    expect(html).not.toContain('<script>');
  });

  it('names the file after the guide, keeping only plain characters', () => {
    expect(guideFileName('Guide for tele-callers')).toBe('Guide for tele-callers.pdf');
    expect(guideFileName('A "quoted"/odd\r\nname')).toBe('A quotedoddname.pdf');
  });
});
