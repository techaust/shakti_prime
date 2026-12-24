import type { Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { writtenPapers } from './support/papers';

/** The template pages the seed writes (`e2e/setup/print-pages.ts`), with the spike's data. */
const PAGES = join(import.meta.dirname, '.print');
const printPage = (name: string) => readFileSync(join(PAGES, `${name}.html`), 'utf8');

/** A4 and the label stocks at 96 pixels to the inch. */
const A4 = { width: 794, height: 1123 };
const LABELS = {
  '50x25': { width: 189, height: 95 },
  '100x50': { width: 378, height: 189 },
} as const;

/** A template's own page, as Chromium prints it: light, at the paper's size, fonts loaded. */
async function show(tab: Page, html: string, size: { width: number; height: number }) {
  await tab.emulateMedia({ media: 'print', colorScheme: 'light' });
  await tab.setViewportSize(size);
  await tab.setContent(html, { waitUntil: 'load' });
  await tab.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** How many lines the element of exactly these words takes. */
const linesOf = (tab: Page, words: string) =>
  tab.getByText(words, { exact: true }).evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    return range.getClientRects().length;
  });

test.describe('the print templates (ADR 0009), light only', () => {
  test.beforeEach(() => {
    // Printed documents are always light, whatever the screen: one project holds the baselines.
    test.skip(projectName() !== 'desktop-light', 'printed documents are light only');
  });

  test('the quotation, with the selling company’s letterhead, logo and bank account', async ({
    page: tab,
  }) => {
    await show(tab, printPage('quote'), A4);
    await expect(tab.getByRole('heading', { name: 'Agro Solar Hub', level: 1 })).toBeVisible();
    await expect(tab.getByText('Bank account for payment')).toBeVisible();
    // Beside several terms and the code to scan, the label keeps to one line.
    expect(await linesOf(tab, 'Terms')).toBe(1);
    await snap(tab, 'print-quote');
  });

  test('the quotation of a real quote, as the render worker prints it', async ({ page: tab }) => {
    // Written by the seed from its quote in the snapshot company, with the real loader
    // (`e2e/setup/quotes.ts`): Price Master prices, the tax engine's amounts, words and terms.
    await show(tab, printPage('quote-real'), A4);
    await expect(tab.getByRole('heading', { name: 'Quotation' })).toBeVisible();
    await expect(tab.getByText('Mohan Lal Saini')).toBeVisible();
    await expect(tab.getByText(/^Rupees .* only$/)).toBeVisible();
    // The quote's own dates change with the day the seed made it.
    await snap(tab, 'print-quote-real', {
      mask: [tab.locator('.meta dd'), tab.locator('.band .value'), tab.locator('.terms')],
    });
  });

  test('the proforma, with the bank account, the UPI ID and the payments (FN1)', async ({
    page: tab,
  }) => {
    await show(tab, printPage('proforma'), A4);
    await expect(tab.getByRole('heading', { name: 'Proforma invoice' })).toBeVisible();
    await expect(tab.getByText(/^Rupees .* only$/)).toBeVisible();
    await expect(tab.getByText('agrosolarhub@sbi')).toBeVisible();
    await snap(tab, 'print-proforma');
  });

  // J11: the handover kit's pages, one after another as the template lays them out.
  test('the handover kit, with its warranties and a certificate', async ({ page: tab }) => {
    await show(tab, printPage('handover-kit'), A4);
    await expect(tab.getByRole('heading', { name: 'Handover kit' })).toBeVisible();
    await expect(tab.getByText('ASH-MOD-240100')).toBeVisible();
    await expect(tab.getByRole('heading', { name: 'Commissioning report' })).toBeVisible();
    // Not filed, so the kit has no page of it and does not promise one.
    await expect(tab.getByText('Net meter certificate')).toHaveCount(0);
    await snap(tab, 'print-handover-kit');
  });
  test('the net meter’s pack for the electricity company, its four parts (J10)', async ({
    page: tab,
  }) => {
    await show(tab, printPage('discom-pack'), A4);
    await expect(
      tab.getByRole('heading', { name: 'Pack for the electricity company' }),
    ).toBeVisible();
    await expect(
      tab.getByRole('img', { name: 'Single-line diagram of the solar system' }),
    ).toBeVisible();
    await expect(tab.getByRole('heading', { name: 'Earthing declaration' })).toBeVisible();
    await expect(tab.getByRole('heading', { name: 'Structural declaration' })).toBeVisible();
    await snap(tab, 'print-discom-pack');
  });

  // The papers of a purchase, a delivery and a count, from the tests' own records.
  for (const [paper, heading] of [
    ['purchase-order', 'Purchase order'],
    ['challan-delivery', 'Delivery challan'],
    ['count-sheet-no-values', 'Stock count sheet'],
  ] as const) {
    test(`the ${heading.toLowerCase()}`, async ({ page: tab }) => {
      await show(tab, writtenPapers().named[paper]?.html ?? '', A4);
      await expect(tab.getByRole('heading', { name: heading })).toBeVisible();
      await expect(tab.getByText('Signature').first()).toBeVisible();
      await snap(tab, `print-${paper}`);
    });
  }

  // The same papers once they no longer hold: the box says so where the answers stood.
  for (const [paper, heading] of [
    ['purchase-order-cancelled', 'Purchase order'],
    ['challan-cancelled', 'Delivery challan'],
    ['proforma-cancelled', 'Proforma invoice'],
  ] as const) {
    test(`the ${heading.toLowerCase()}, cancelled`, async ({ page: tab }) => {
      await show(tab, writtenPapers().named[paper]?.html ?? '', A4);
      await expect(tab.getByRole('heading', { name: heading })).toBeVisible();
      await expect(tab.getByText(/^Cancelled on \d{2}-\d{2}-\d{4}$/)).toBeVisible();
      await snap(tab, `print-${paper}`);
    });
  }

  // The vendor, the hub and the place of supply stand side by side on a cancelled order, and a long
  // address between them squeezes neither side: at the width the paper leaves between its margins
  // (180 mm) each of these keeps to one line.
  test('the sides of a cancelled purchase order keep their width', async ({ page: tab }) => {
    const order = writtenPapers().cancelled.find(({ paper }) =>
      paper.html.includes('behind the Ring Road crossing'),
    );
    await show(tab, order?.paper.html ?? '', { ...A4, width: 680 });
    for (const words of ['Place of supply', 'Rajasthan (08)', 'GSTIN: 08ABCDE1234F1Z5']) {
      expect.soft({ words, lines: await linesOf(tab, words) }).toEqual({ words, lines: 1 });
    }
  });

  test('the company proof page', async ({ page: tab }) => {
    await show(tab, printPage('proof'), A4);
    await expect(tab.getByRole('heading', { name: 'Proof page' })).toBeVisible();
    await snap(tab, 'print-proof');
  });

  // Q1: each label kind on its stock (WORKSHOP_DEFAULTS.labels).
  for (const [kind, size] of [
    ['serial', '50x25'],
    ['bin', '50x25'],
    ['package', '100x50'],
  ] as const) {
    test(`the ${kind} label, ${size} mm`, async ({ page: tab }) => {
      await show(tab, printPage(`label-${kind}`), LABELS[size]);
      await snap(tab, `print-label-${kind}`);
    });

    // An ordinary label, the longest words the contracts allow, and the same in the widest letters.
    for (const words of ['ordinary', 'longest', 'widest'] as const) {
      test(`the ${kind} label with the ${words} codes, nothing cut (INV-07)`, async ({
        page: tab,
      }) => {
        const name = words === 'ordinary' ? `label-${kind}` : `label-${kind}-${words}`;
        await show(tab, printPage(name), LABELS[size]);
        const cut = await tab.locator('.label').evaluate((label) => {
          const paper = label.getBoundingClientRect();
          const code = label.querySelector('.qr')?.getBoundingClientRect();
          return [...label.querySelectorAll('.text div, .text .value')]
            .filter((part) => {
              const box = part.getBoundingClientRect();
              const outside =
                box.top < paper.top ||
                box.bottom > paper.bottom ||
                box.right > paper.right ||
                box.left < (code?.right ?? Infinity) ||
                part.scrollWidth > part.clientWidth + (part.matches('.over') ? Infinity : 1);
              // A serial's item name may end in "…": its item code and serial stand under it.
              const shortened = part.scrollHeight > part.clientHeight + 1 && part.matches('.name');
              return outside || (shortened && !label.matches('.serial'));
            })
            .map((part) => part.textContent.trim());
        });
        expect(cut).toEqual([]);
      });
    }
  }
});

test.describe('the proof page of a company', () => {
  test.use(signedInAs('executive'));

  test('an Executive prints a proof page and opens it', async ({ page }) => {
    await page.goto('/settings/companies');
    await expect(page.getByRole('heading', { name: 'Companies', level: 1 })).toBeVisible();
    await dataGrid(page, 'Companies')
      .getByRole('button', { name: 'Print a proof page' })
      .first()
      .click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: /^Proof page of / })).toBeVisible();
    // No queue on this machine: the worker prints the page in the app before the answer comes.
    await expect(dialog.getByText('The proof page is ready.')).toBeVisible({ timeout: 45_000 });
    await expectNoAxeViolations(page);
    await snap(page, 'proof-dialog');

    // The new tab is sent to the file's signed address; the address itself is fetched here, since
    // a browser without a PDF viewer saves a PDF rather than showing it.
    const signed = page
      .context()
      .waitForEvent('request', (r) => r.url().includes('/api/v1/files/local/'));
    const opened = page.waitForEvent('popup');
    await dialog.getByRole('button', { name: 'Open the proof page' }).click();
    const tab = await opened;
    const pdf = await page.request.get((await signed).url());
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()['content-type']).toBe('application/pdf');
    expect((await pdf.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-');
    await tab.close();

    await dialog.getByRole('button', { name: 'Close' }).first().click();
    await expect(dialog).toBeHidden();
    await expect(
      dataGrid(page, 'Companies').getByRole('button', { name: 'Print a proof page' }).first(),
    ).toBeFocused();
  });
});
