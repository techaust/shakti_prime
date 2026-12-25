import { describe, expect, it } from 'vitest';
import { helpFor, parseHelp } from './markdown';

const isRoute = (href: string) => href === '/leads' || href === '/calling';

describe('parseHelp', () => {
  it('reads the subset: a title, headings, paragraphs, both lists, bold words and screen links', () => {
    const { document, problems } = parseHelp(
      [
        '# Leads',
        '',
        'The leads you can see,',
        'newest first.',
        '',
        '## What you can do',
        '- Open a lead from the **list**.',
        '- Call it from [Calling](/calling).',
        '',
        '### Steps',
        '1. Choose a lead.',
        '2. Save the call.',
      ].join('\n'),
      isRoute,
    );
    expect(problems).toEqual([]);
    expect(document).toEqual({
      title: 'Leads',
      blocks: [
        {
          kind: 'paragraph',
          content: [{ kind: 'text', text: 'The leads you can see, newest first.' }],
        },
        { kind: 'heading', level: 2, content: [{ kind: 'text', text: 'What you can do' }] },
        {
          kind: 'list',
          ordered: false,
          items: [
            [
              { kind: 'text', text: 'Open a lead from the ' },
              { kind: 'bold', text: 'list' },
              { kind: 'text', text: '.' },
            ],
            [
              { kind: 'text', text: 'Call it from ' },
              { kind: 'link', text: 'Calling', href: '/calling' },
              { kind: 'text', text: '.' },
            ],
          ],
        },
        { kind: 'heading', level: 3, content: [{ kind: 'text', text: 'Steps' }] },
        {
          kind: 'list',
          ordered: true,
          items: [
            [{ kind: 'text', text: 'Choose a lead.' }],
            [{ kind: 'text', text: 'Save the call.' }],
          ],
        },
      ],
    });
  });

  it('keeps a link to anything but a screen of the menu as its words, and names it', () => {
    const { document, problems } = parseHelp(
      '# Leads\n\nSee [the site](https://shaktiprime.com) or [Leads](/leads/new).',
      isRoute,
    );
    expect(document.blocks[0]).toEqual({
      kind: 'paragraph',
      content: [{ kind: 'text', text: 'See the site or Leads.' }],
    });
    expect(problems).toEqual([
      'line 3: a link to "https://shaktiprime.com", which is not a screen of the menu',
      'line 3: a link to "/leads/new", which is not a screen of the menu',
    ]);
  });

  it('reads HTML and other marks as plain text and names each line', () => {
    const { document, problems } = parseHelp(
      [
        '# Leads',
        '',
        '<script>alert(1)</script>',
        '',
        '#### Deeper',
        '',
        '> A quote',
        '',
        '| a | table |',
        '',
        '  - an indented item',
        '',
        'Some `code` and *one star* and _under_.',
      ].join('\n'),
      isRoute,
    );
    expect(document.blocks[0]).toEqual({
      kind: 'paragraph',
      content: [{ kind: 'text', text: '<script>alert(1)</script>' }],
    });
    const lines = new Set(problems.map((p) => p.split(':')[0]));
    expect([...lines]).toEqual(['line 3', 'line 5', 'line 7', 'line 9', 'line 11', 'line 13']);
  });

  it('needs one title first and some help under it', () => {
    expect(parseHelp('Just words.', isRoute).problems).toEqual([
      'the file does not start with its one # title',
    ]);
    expect(parseHelp('# Leads', isRoute).problems).toEqual([
      'the file has no help under its title',
    ]);
    expect(parseHelp('# Leads\n\nWords.\n\n# Again\n\nMore.', isRoute).problems).toEqual([
      'the file has more than one # title',
    ]);
  });
});

describe('a line for some readers alone', () => {
  const { document, problems } = parseHelp(
    [
      '# Home',
      '',
      '- For everyone.',
      '- {caller} Your calls.',
      '- {executive, finance.cost.read} The margin.',
      '',
      '1. {lead} Your team.',
    ].join('\n'),
    isRoute,
  );
  const shown = (...marks: string[]) =>
    helpFor(
      document.blocks,
      (mark) => marks.includes(mark),
      () => true,
    ).map((b) =>
      b.kind === 'list' ? b.items.map((item) => item.map((run) => run.text).join('')) : b.kind,
    );

  it('is kept when every mark on it holds, and a list left with none goes', () => {
    expect(problems).toEqual([]);
    expect(shown()).toEqual([['For everyone.']]);
    expect(shown('caller')).toEqual([['For everyone.', 'Your calls.']]);
    expect(shown('executive')).toEqual([['For everyone.']]);
    expect(shown('executive', 'finance.cost.read')).toEqual([['For everyone.', 'The margin.']]);
    expect(shown('lead')).toEqual([['For everyone.'], ['Your team.']]);
  });

  it('reaches no reader with its marks', () => {
    const sent = JSON.stringify(
      helpFor(
        document.blocks,
        () => true,
        () => true,
      ),
    );
    expect(sent).not.toMatch(/only|caller|finance\.cost/);
  });

  it('leads to no screen its reader may not open, and leaves no heading alone (P9)', () => {
    const { document: doc, problems: none } = parseHelp(
      [
        '# Leads',
        '',
        'See [Calling](/calling) and [Leads](/leads).',
        '',
        '## What you can do',
        '- Go to [Calling](/calling) first.',
        '- {crm.lead.write:entity} Add a lead.',
        '',
        '### Steps',
        '1. Open [Calling](/calling).',
        '',
        '## Good to know',
        '- Newest first.',
      ].join('\n'),
      isRoute,
    );
    expect(none).toEqual([]);
    const seen = helpFor(
      doc.blocks,
      () => false,
      (href) => href === '/leads',
    );
    expect(seen).toEqual([
      {
        kind: 'paragraph',
        content: [
          { kind: 'text', text: 'See ' },
          { kind: 'text', text: 'Calling' },
          { kind: 'text', text: ' and ' },
          { kind: 'link', text: 'Leads', href: '/leads' },
          { kind: 'text', text: '.' },
        ],
      },
      { kind: 'heading', level: 2, content: [{ kind: 'text', text: 'Good to know' }] },
      { kind: 'list', ordered: false, items: [[{ kind: 'text', text: 'Newest first.' }]] },
    ]);
    expect(JSON.stringify(seen)).not.toContain('/calling');
  });
});
