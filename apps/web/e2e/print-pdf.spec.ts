import jsQR from 'jsqr';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { figuresIn, type PaperFigures } from '../src/print/fixtures/figures';
import type { PrintDocument } from '../src/print/paper';
import type { PrintRenderer } from '../src/print/renderer';
import { expect, projectName, test } from './support/fixtures';
import { writtenPapers } from './support/papers';
import { loadCatalogueAsModule, longQuote, pdfPages, printQuotePdf } from './support/quote-pdf';
import { pixelsOf } from './support/pixels';

/**
 * The PDF itself rather than the template's page (ADR 0009, P4 review L7): Chromium's footer
 * (the brand, the paper, its number and "Page n of m") and where the page breaks are only in the PDF.
 * A fixed quotation long enough for two pages is printed through the render worker's template
 * and renderer, each page is drawn by PDFium, and the pictures are compared with their baselines.
 */
const PAGE_DIFF = {
  // PDFium draws the same PDF the same way each time; a few pixels allow for a Chromium patch
  // release moving an edge, while a changed word in the 9 pt footer differs in far more.
  maxDiffPixels: 40,
  threshold: 0.1,
};

test.describe('the quotation as a PDF, light only', () => {
  test.beforeEach(() => {
    test.skip(projectName() !== 'desktop-light', 'printed documents are light only');
    // As `snap`: pictures are compared only on Linux, where the baselines are made.
    test.skip(process.platform !== 'linux', 'PDF pages are compared only on Linux');
  });

  test('a long quotation breaks onto a second page, and each page has the footer', async () => {
    const pdf = await printQuotePdf(longQuote());
    // Tagged: its headings and tables are structure a screen reader follows.
    expect(Buffer.from(pdf).toString('latin1')).toMatch(/\/MarkInfo\s*<<[^>]*\/Marked true/);
    const pages = await pdfPages(pdf);

    expect(pages).toHaveLength(2);
    for (const [i, page] of pages.entries()) {
      expect.soft(page.text).toContain('Agro Solar Hub · Quotation ASH/QT/2026-27/000418');
      expect.soft(page.text).toContain(`Page ${String(i + 1)} of 2`);
      expect.soft(page.png).toMatchSnapshot(`print-quote-pdf-page-${String(i + 1)}.png`, PAGE_DIFF);
    }
  });
});

/** Every paper as the render worker prints it, read back from the PDF itself. */
test.describe('the papers as PDFs', () => {
  test.beforeEach(() => {
    test.skip(projectName() !== 'desktop-light', 'papers print the same whatever the screen');
    test.setTimeout(180_000);
  });

  let renderer: PrintRenderer;
  test.beforeAll(async () => {
    loadCatalogueAsModule();
    const { createPrintRenderer, chromiumForRuntime } = await import('../src/print/renderer');
    renderer = await createPrintRenderer(await chromiumForRuntime());
  });
  test.afterAll(async () => {
    await renderer.close();
  });

  /** The words of each page; a date broken over two lines is put together again. */
  const wordsOfPages = async (paper: PrintDocument) =>
    (await pdfPages(await renderer.renderPdf(paper.html, paper.options))).map(({ text }) =>
      text.replace(/-\s*\r?\n/g, '-').replace(/\s+/g, ' '),
    );
  const named = () => writtenPapers().named;
  const paperOf = (name: string): PrintDocument => {
    const paper = named()[name];
    if (paper === undefined) throw new Error(`no paper named ${name}`);
    return paper;
  };

  test('every figure printed before the papers took one style is still printed', async () => {
    const before = JSON.parse(
      readFileSync(
        join(import.meta.dirname, '..', 'src', 'print', 'fixtures', 'figures-before.json'),
        'utf8',
      ),
    ) as Record<string, PaperFigures>;
    const all = named();
    const plain = (figures: string[]) => new Set(figures.map((f) => f.replace('₹', '')));
    for (const [name, was] of Object.entries(before)) {
      const paper = all[name];
      expect(paper, name).toBeDefined();
      if (paper === undefined) continue;
      const printed = plain(figuresIn((await wordsOfPages(paper)).join(' ')));
      const gone = [...plain(was.all.split(' ').filter((f) => f !== ''))].filter(
        (figure) => !printed.has(figure),
      );
      // A cancelled proforma no longer says where to pay: its account number alone is gone.
      expect
        .soft({ name, gone })
        .toEqual({ name, gone: name === 'proforma-cancelled' ? ['32145698710'] : [] });
    }
  });

  test('seven lines fit one page on a quotation and on a proforma of two payments', async () => {
    for (const name of ['quote-seven', 'proforma-due']) {
      const pages = await wordsOfPages(paperOf(name));
      expect.soft({ name, pages: pages.length }).toEqual({ name, pages: 1 });
      expect.soft(pages[0]).toContain('Page 1 of 1');
    }
  });

  test('what closes a paper never stands on a page without the last line', async () => {
    let turned = 0;
    for (const { last, paper } of writtenPapers().byLength) {
      const pages = await wordsOfPages(paper);
      if (pages.length > 1) turned += 1;
      const end = pages.at(-1) ?? '';
      const title = /<title>([^<]*)/.exec(paper.html)?.[1] ?? '';
      const said = `${title}, last line ${last}`;
      expect.soft(end, said).toContain('Signature');
      expect.soft(end, said).toContain(last);
      expect.soft(end, said).toContain(`Page ${String(pages.length)} of ${String(pages.length)}`);
    }
    // The lengths do reach over the end of a page.
    expect(turned).toBeGreaterThan(20);
  });

  test('every page of a cancelled paper says so, and the day', async () => {
    for (const { on, paper } of writtenPapers().cancelled) {
      const title = /<title>([^<]*)/.exec(paper.html)?.[1] ?? '';
      const pages = await wordsOfPages(paper);
      expect.soft(pages.length, title).toBeGreaterThan(1);
      for (const [i, page] of pages.entries()) {
        // Page 1 says it twice: in the box, where the answers stood, and at the foot.
        expect
          .soft({ title, page: i + 1, said: page.split(`Cancelled on ${on}`).length - 1 })
          .toEqual({ title, page: i + 1, said: i === 0 ? 2 : 1 });
      }
    }
  });

  test('the code to pay asks for what is due, and the proof page’s for nothing', async ({
    page,
  }) => {
    const read = async (name: string, selector: string) => {
      const { html } = paperOf(name);
      // The white round the code on the paper is the scanner's quiet zone, so its box is read.
      const png = await renderer.renderImage(html, selector, 300);
      const { data, width, height } = await pixelsOf(page, png);
      return new URL(jsQR(Uint8ClampedArray.from(data), width, height)?.data ?? 'none:');
    };
    const pay = await read('proforma-due', '.pay .code');
    expect(pay.href).toMatch(/^upi:\/\/pay\?/);
    const asked = /<strong class="value[^"]*">\s*₹([\d,.]+)/.exec(
      paperOf('proforma-due').html,
    )?.[1];
    expect(asked).toBeDefined();
    const amount = Number(asked?.replaceAll(',', '')).toFixed(2);
    expect(Object.fromEntries(pay.searchParams)).toEqual({
      pa: 'agrosolarhub@sbi',
      pn: 'Agro Solar Hub',
      am: amount,
      tn: 'ASH/PI/2026-27/0061',
    });
    const proof = await read('proof', '.scan');
    expect(Object.fromEntries(proof.searchParams)).toEqual({
      pa: 'agrosolarhub@sbi',
      pn: 'Agro Solar Hub',
    });
  });
});
