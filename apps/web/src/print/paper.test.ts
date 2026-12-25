// The parts every paper is made of, each with everything recorded and with nothing, and the rule that
// keeps the papers one: no template holds a style of a part.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../messages/en.json';
import { printCopy } from './copy';
import { spikeCompany } from './fixtures/spike-documents';
import { wordsOf } from './fixtures/figures';
import { html, type Html } from './html';
import {
  answer,
  datesUnbroken,
  answerBand,
  cancelledBox,
  cancelledWords,
  companySigns,
  cssText,
  footTemplate,
  footWords,
  forWhom,
  largeRupees,
  linesTable,
  pairs,
  paperDocument,
  paperHead,
  signingBlock,
  taxRatesTable,
  totalsTable,
  unbroken,
} from './paper';
import { lightColor } from './styles';

const t = printCopy();
const company = spikeCompany();
const words = (part: Html | '') => wordsOf(part === '' ? '' : part.value);

describe('the head and the foot of a paper', () => {
  it('set the company and the paper’s name at one size, with the paper’s own facts', () => {
    const head = paperHead({ company, title: 'Quotation', facts: [['Number', 'A/1']] }, t).value;
    expect(head).toMatch(/<h2>Quotation<\/h2>/);
    expect(head).toMatch(/<dt>Number<\/dt>\s*<dd>A\/1<\/dd>/);
    expect(head).not.toContain('letterhead-strip');
    const { html: page } = paperDocument({ title: 'A paper', body: html`<p>x</p>`, foot: 'x' });
    expect(page).toContain('.head h1,.head h2{font-size:21px;');
    // The accent is the product's, not the company's.
    expect(page.replace(/--accent[a-z-]*:/g, '')).not.toContain('--accent');
  });

  it('carry the letterhead strip where there is one, and leave it off where a part asks', () => {
    const letterhead = { contentType: 'image/png' as const, base64: 'AQID' };
    const head = (strip?: boolean) =>
      paperHead(
        {
          company: { ...company, letterhead },
          title: 'x',
          facts: [],
          ...(strip === undefined ? {} : { strip }),
        },
        t,
      ).value;
    expect(head()).toContain('letterhead-strip');
    expect(head(false)).not.toContain('letterhead-strip');
  });

  it('say at the foot whose paper it is, which one, when it was printed, and the page of how many', () => {
    const foot = { company, paper: 'Purchase order', number: 'A/1' };
    expect(footWords(foot, t)).toBe('Agro Solar Hub · Purchase order A/1');
    expect(footWords({ ...foot, printedOn: '2026-12-05' }, t)).toBe(
      'Agro Solar Hub · Purchase order A/1 · Printed on 05-12-2026',
    );
    const template = footTemplate('<b>Hub</b> · 1');
    expect(template).toContain('font-size:9pt');
    expect(template).toMatch(
      /Page <span class="pageNumber"><\/span> of <span class="totalPages"><\/span>/,
    );
    expect(template).toContain('&lt;b&gt;Hub&lt;/b&gt;');
  });

  it('say on every page that a paper is cancelled, over the foot and in red', () => {
    const foot = (cancelled?: string) =>
      paperDocument({
        title: 'A paper',
        body: html`<p>x</p>`,
        foot: 'Hub · 1',
        ...(cancelled === undefined ? {} : { cancelled }),
      }).options.footerTemplate ?? '';
    const said = cancelledWords('2026-12-07', t);
    expect(said).toBe('Cancelled on 07-12-2026');
    expect(wordsOf(foot(said))).toMatch(/^Cancelled on 07-12-2026 Hub · 1 Page/);
    expect(foot(said)).toContain(`color:${lightColor('danger')};`);
    expect(foot()).not.toContain('Cancelled');
    expect(foot()).not.toContain(lightColor('danger'));
  });

  it('writes any words as a CSS string that they cannot end', () => {
    expect(cssText('Page 1')).toBe('"Page 1"');
    expect(cssText('a"; } b')).toBe('"a\\22 \\3b  \\7d  b"');
    expect(cssText('₹')).toBe('"\\20b9 "');
  });
});

describe('the answers, and what stands in their place on a cancelled paper', () => {
  it('print an answer with what stands under it, and a line to write on for what is not known', () => {
    const band = answerBand([
      answer('Deliver to', 'Jaipur', ['Plot 9']),
      answer('Expected', 'Soon'),
      pairs([
        ['Vehicle', 'RJ14GB4471'],
        ['Driver', null],
      ]),
    ]);
    expect(words(band)).toBe('Deliver to Jaipur Plot 9 Expected Soon Vehicle RJ14GB4471 Driver');
    expect(band.value.match(/class="write"/g)).toHaveLength(1);
  });

  it('say that a paper is cancelled, with the day where it is known', () => {
    expect(words(cancelledBox('2026-12-07', 'Do not pay.', t))).toBe(
      'Cancelled on 07-12-2026 Do not pay.',
    );
    expect(words(cancelledBox(null, 'Do not pay.', t))).toBe('Cancelled Do not pay.');
  });

  it('say an amount large without empty paise, and smaller when it has many digits', () => {
    expect(largeRupees('134132.00')).toEqual({ text: '₹1,34,132', size: 'largest' });
    expect(largeRupees('134132.50')).toEqual({ text: '₹1,34,132.50', size: 'largest' });
    expect(largeRupees('999999999.99').size).toBe('fitted');
  });

  it('say whom a paper is for by what is recorded', () => {
    const whom = { name: 'Ramesh', addressLines: [] };
    expect(words(forWhom(whom, 'Rajasthan (08)', t))).toBe(
      'For Ramesh Place of supply Rajasthan (08)',
    );
    expect(
      words(forWhom({ ...whom, addressLines: ['Chomu'], gstin: 'G1', phone: '98' }, 'x', t)),
    ).toBe('For Ramesh Chomu Phone: 98 GSTIN: G1 Place of supply x');
  });
});

describe('the lines and the totals', () => {
  it('repeat the heading on every page and end in the last row of the same table', () => {
    const row = html`<tr>
      <td>1</td>
      <td class="num">2</td>
    </tr>`;
    const table = linesTable(['No.', { num: 'Quantity' }], [row], html`<p>End</p>`).value;
    expect(table).toMatch(/<thead>[\s\S]*<th>No\.<\/th>\s*<th class="num">Quantity<\/th>/);
    expect(table).toMatch(/<td colspan="2"><div><p>End<\/p><\/div><\/td>\s*<\/tr>\s*<\/tbody>/);
    expect(linesTable(['No.'], [row]).value).not.toContain('ending');
  });

  it('keep each code whole, with a comma after all but the last', () => {
    expect(words(unbroken(['A-1', 'A-2']))).toBe('A-1, A-2');
    expect(unbroken([]).value).toBe('');
  });

  it('keep a date inside a sentence on one line, and escape the words around it', () => {
    expect(datesUnbroken('<b> from 28-11-2026 until 27-11-2031.').value).toBe(
      '&lt;b&gt; from <span class="day">28-11-2026</span> until <span class="day">27-11-2031</span>.',
    );
    expect(datesUnbroken('SMP-28-11').value).toBe('SMP-28-11');
  });

  it('name the taxes of the totals, and only those, in the tax for each rate', () => {
    const rate = { rate: '18%', taxable: '100.00', cgst: '9.00', sgst: '9.00', igst: '0.00' };
    const heads = [
      { tax: 'CGST' as const, amount: '9.00' },
      { tax: 'SGST' as const, amount: '9.00' },
    ];
    expect(words(taxRatesTable([rate], heads, t))).toBe(
      'GST rate On (₹) CGST (₹) SGST (₹) 18% 100.00 9.00 9.00',
    );
    expect(taxRatesTable([], heads, t)).toBe('');
    expect(
      words(totalsTable({ taxable: '100.00', taxes: heads, rounding: '0.00', total: '118.00' }, t)),
    ).toBe('Before GST ₹100.00 CGST ₹9.00 SGST ₹9.00 Rounding ₹0.00 Total ₹118.00');
  });
});

describe('the places to sign', () => {
  const PAPERS: Record<string, string> = {
    'quote-template.ts': 'companySigns',
    'proforma-template.ts': 'companySigns',
    'purchase-order-template.ts': 'companySigns',
    'challan-template.ts': 'signingBlock',
    'stock-count-template.ts': 'signingBlock',
    'discom-pack-template.ts': 'signingBlock',
  };
  it.each(Object.entries(PAPERS))('%s has one, made of the shared part', (file, part) => {
    expect(readFileSync(join(import.meta.dirname, file), 'utf8')).toContain(`${part}(`);
  });

  it('the kit, the proof page and the guides have none', () => {
    for (const file of [
      'handover-kit-template.ts',
      'letterhead-proof-template.ts',
      'guide-template.ts',
    ]) {
      expect(readFileSync(join(import.meta.dirname, file), 'utf8')).not.toContain('signingBlock');
    }
  });

  it('print a name a record holds, and a line for one it does not', () => {
    const block = (name: string | null) => signingBlock([companySigns(company, name, t)]).value;
    expect(block('Anita Rathore')).toMatch(
      /class="known[^"]*">\s*<dt>Name<\/dt>\s*<dd>Anita Rathore<\/dd>/,
    );
    expect(block(null)).toMatch(/class="line[^"]*">\s*<dt>Name<\/dt>\s*<dd><\/dd>/);
    expect(block(null)).toContain(`For ${company.legalName}`);
    expect(block(null)).toMatch(
      new RegExp(`class="tall[^"]*">\\s*<dt>${en.print.paper.sign.signature}`),
    );
  });
});

describe('one style', () => {
  /** The selectors of the style sheets a file writes in template strings. */
  const selectors = (file: string) => {
    const source = readFileSync(join(import.meta.dirname, file), 'utf8');
    return [...source.matchAll(/[cC]ss = `([\s\S]*?)`;/g)].flatMap((sheet) =>
      [
        ...(sheet[1] ?? '').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}@]+)\{[^{}]*\}/g),
      ].flatMap((rule) => (rule[1] ?? '').split(',').map((selector) => selector.trim())),
    );
  };
  const shared = new Set([...selectors('paper.ts'), ...selectors('company.ts')]);
  const templates = readdirSync(import.meta.dirname).filter(
    (file) => file.endsWith('-template.ts') && file !== 'label-template.ts',
  );

  it('is read from the files', () => {
    expect(shared.has('.band')).toBe(true);
    expect(shared.size).toBeGreaterThan(50);
    expect(templates).toHaveLength(9);
  });

  it.each(templates)('%s writes no rule of a shared part again, and uses no accent', (file) => {
    expect(selectors(file).filter((selector) => shared.has(selector))).toEqual([]);
    expect(readFileSync(join(import.meta.dirname, file), 'utf8')).not.toContain('--accent');
  });
});
