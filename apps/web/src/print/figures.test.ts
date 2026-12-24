// The figures on a paper never change with its looks. `fixtures/figures-before.json` holds what each
// paper of `fixtures/papers.ts` printed before the papers took one style (its lines, its totals, the
// total in words, and every amount, rate, quantity and date of the page), read from the same records
// by the same reader. The challans' were read again, from the old template, when their records took
// values that add up. A change that means to change a figure changes that file with its reason.
import { describe, expect, it } from 'vitest';
import type { PrintImage } from './company';
import before from './fixtures/figures-before.json';
import { figuresOf, type PaperFigures } from './fixtures/figures';
import { papers } from './fixtures/papers';

const image: PrintImage = { contentType: 'image/png', base64: 'iVBORw0KGgo=' };
const PAPERS = papers({ logo: image, letterhead: image, photo: image });
const BEFORE: Record<string, PaperFigures> = before;

/** What `figures` prints more often than `than`, one space apart. */
const more = (figures: string, than: string) => {
  const left = than.split(' ');
  return figures
    .split(' ')
    .filter((figure) => {
      const at = left.indexOf(figure);
      if (at === -1) return true;
      left.splice(at, 1);
      return false;
    })
    .join(' ');
};

const distinct = (figures: string) => [...new Set(figures.split(' '))].join(' ');

/** What a paper no longer prints, each with its reason. */
const GONE: Record<string, string> = {
  // The bank account: a cancelled proforma shows nowhere to pay.
  'proforma-cancelled': '32145698710',
};

describe('every paper prints the figures it printed before it took the one style', () => {
  it('covers every paper, and none that is gone', () => {
    expect(Object.keys(PAPERS)).toEqual(Object.keys(BEFORE));
  });

  it.each(Object.keys(BEFORE))('%s', async (name) => {
    const was = BEFORE[name];
    const now = figuresOf((await PAPERS[name]?.())?.html ?? '');
    expect(was).toBeDefined();
    if (was === undefined) return;
    if (name.startsWith('handover-kit')) {
      // One row holds the serials of a product with the same dates, so a date is printed fewer
      // times (`warrantyRows()` has its own test); every figure still stands on the paper.
      expect(more(distinct(was.all), distinct(now.all))).toBe('');
      return;
    }
    if (name.startsWith('count-sheet')) {
      // The same lines, now in three groups, with ₹ in the heading of their values and not on each
      // one; and the same net value, now set as a total.
      const bare = (figures: string) => figures.replace(/₹/g, '');
      const lines = (of: PaperFigures) =>
        of.lines.map((line) => bare(line).split(' | ').sort().join(' | ')).sort();
      expect(lines(now)).toEqual(lines(was));
      expect(more(now.totals.join(' '), was.all)).toBe('');
      expect(more(bare(was.all), bare(now.all))).toBe('');
      return;
    }
    expect(now.totals).toEqual(was.totals);
    expect(now.words).toEqual(was.words);
    expect(now.lines).toEqual(was.lines);
    expect(more(was.all, now.all)).toBe(GONE[name] ?? '');
  });
});

describe('a challan’s value', () => {
  const paise = (amount: string) => BigInt(amount.replace(/[^\d-]/g, ''));
  const valued = Object.keys(PAPERS).filter(
    (name) => name.startsWith('challan-') && !['challan-transfer', 'challan-bare'].includes(name),
  );

  it.each(valued)('%s: its lines add up to its total', async (name) => {
    const page = (await PAPERS[name]?.())?.html ?? '';
    const lines = /<table class="lines">([\s\S]*?)<tr class="ending"/.exec(page)?.[1] ?? '';
    const values = [...lines.matchAll(/<td class="num">\s*([\d,]+\.\d{2})\s*<\/td>/g)].map((v) =>
      paise(v[1] ?? ''),
    );
    expect(values.length).toBeGreaterThan(3);
    expect([values.reduce((sum, value) => sum + value, 0n)]).toEqual(
      figuresOf(page).totals.map(paise),
    );
  });
});

describe('the tax for each rate, as a quotation and a proforma print it', () => {
  const paise = (amount: string) => BigInt(amount.replace(/[^\d-]/g, ''));
  const priced = Object.keys(PAPERS).filter((name) => /^(quote|proforma)-/.test(name));

  it.each(priced)('%s: its rows add up to the value before GST and to each tax', async (name) => {
    const page = (await PAPERS[name]?.())?.html ?? '';
    const table = /<table class="small rates">([\s\S]*?)<\/table>/.exec(page)?.[1] ?? '';
    const rows = [...table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)]
      .map((row) =>
        [...(row[1] ?? '').matchAll(/<td class="num">([^<]*)</g)].map((c) => c[1] ?? ''),
      )
      .filter((row) => row.length > 0);
    expect(rows.length).toBeGreaterThan(0);
    const sums = (rows[0] ?? []).map((_, column) =>
      rows.reduce((sum, row) => sum + paise(row[column] ?? ''), 0n),
    );
    // Before GST and the taxes; the rounding and the total stand under them.
    expect(sums).toEqual(figuresOf(page).totals.slice(0, -2).map(paise));
  });
});
