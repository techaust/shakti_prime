import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { parseHelp } from '../../help/markdown';
import { isHelpRoute } from '../../help/registry';
import { HelpBlocks } from './help-blocks';

const html = (source: string) =>
  renderToStaticMarkup(<HelpBlocks blocks={parseHelp(source, isHelpRoute).document.blocks} />);

describe('HelpBlocks', () => {
  it('draws headings, paragraphs, lists, bold words and links to screens as elements', () => {
    const out = html(
      [
        '# Leads',
        '',
        '## What you can do',
        '- Open a **lead**.',
        '1. Go to [Calling](/calling).',
        '',
        '### More',
        '',
        'Words.',
      ].join('\n'),
    );
    expect(out).toContain('<h3 class="pt-1 text-base font-semibold">What you can do</h3>');
    expect(out).toContain('<li>Open a <strong>lead</strong>.</li>');
    expect(out).toContain('<ol');
    expect(out).toMatch(/<a [^>]*href="\/calling"[^>]*>Calling<\/a>/);
    expect(out).toContain('<h4 class="font-medium">More</h4>');
    expect(out).toContain('<p>Words.</p>');
    // The title is the panel's own, not repeated in the body.
    expect(out).not.toContain('>Leads<');
  });

  it('shows HTML in a help file as text, never as markup', () => {
    const out = html('# Leads\n\n<script>alert(1)</script> <img src=x onerror=alert(1)>');
    expect(out).toContain(
      '&lt;script&gt;alert(1)&lt;/script&gt; &lt;img src=x onerror=alert(1)&gt;',
    );
    expect(out).not.toContain('<script');
    expect(out).not.toContain('<img');
  });

  it('draws a link to anything but a screen of the menu as its words', () => {
    const blocks = [
      {
        kind: 'paragraph' as const,
        content: [{ kind: 'link' as const, text: 'Open', href: 'javascript:alert(1)' }],
      },
    ];
    const out = renderToStaticMarkup(<HelpBlocks blocks={blocks} />);
    expect(out).toContain('<p>Open</p>');
    expect(out).not.toContain('javascript');
  });
});
