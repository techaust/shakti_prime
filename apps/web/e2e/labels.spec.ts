import type { Page } from '@playwright/test';
import jsQR from 'jsqr';
import {
  chooseMore,
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import type { LabelPrint } from '../src/print/label-template';
import { loadCatalogueAsModule } from './support/quote-pdf';
import { LABEL_JOURNEY, STOCK_JOURNEY } from './support/users';

// Q1's labels (docs/03-roadmap-appendix/phase3.md §7.4). The Inventory Manager of company 1 prints
// the journey godown's bin labels and one bin's label from its row's menu, and a serial's first
// label, then that label again with why; each sheet is printed by the render worker in the app (no
// queue on this machine) and opened as a PDF. The
// label pages themselves are covered by `print.spec.ts`. Below, the labels as Chromium prints them:
// every kind's QR code read back with jsQR, and a sheet of 500 timed against the render route's
// budget.

/** The sheet's PDF, fetched from the signed address the new tab is sent to. */
async function expectSheetOpens(page: Page, open: () => Promise<void>): Promise<void> {
  const signed = page
    .context()
    .waitForEvent('request', (r) => r.url().includes('/api/v1/files/local/'));
  const opened = page.waitForEvent('popup');
  await open();
  const tab = await opened;
  const pdf = await page.request.get((await signed).url());
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()['content-type']).toBe('application/pdf');
  expect((await pdf.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-');
  await tab.close();
}

test.describe('as the Inventory Manager, labels', () => {
  test.use(signedInAs('inventoryManager'));

  test('prints the bin labels of a hub', async ({ page }) => {
    await page.goto('/inventory/hubs');
    await expect(page.getByRole('heading', { name: 'Hubs and bins', level: 1 })).toBeVisible();
    await (
      await hydrated(page.getByLabel('Hub', { exact: true }))
    ).selectOption({ label: STOCK_JOURNEY.hub.name });
    // A stock handler prints labels; the hubs themselves stay the Executive's to change.
    await expect(page.getByRole('button', { name: 'Add a hub' })).toHaveCount(0);
    await expectNoAxeViolations(page);

    const print = page.getByRole('button', { name: `More about ${STOCK_JOURNEY.hub.name}` });
    await chooseMore(page, `More about ${STOCK_JOURNEY.hub.name}`, 'Print the bin labels');
    const dialog = page.getByRole('dialog', { name: `Bin labels for ${STOCK_JOURNEY.hub.name}` });
    await expect(dialog).toBeVisible();
    // The stock journeys' four bins, the warranty journeys' quarantine bin (setup/warranty.ts) and
    // the returns journeys' bin for leftover stock, JS-01 (setup/returns.ts).
    await expect(dialog).toContainText('6 labels, one for each bin of this hub.');
    await expectNoAxeViolations(page);
    await snap(page, 'labels-hub-dialog', { element: dialog });

    await dialog.getByRole('button', { name: 'Print labels' }).click();
    await expect(dialog.getByText('The labels are ready to print.')).toBeVisible({
      timeout: 45_000,
    });
    await expectNoAxeViolations(page);
    await expectSheetOpens(page, () =>
      dialog.getByRole('button', { name: 'Open the labels' }).click(),
    );

    await dialog.getByRole('button', { name: 'Close' }).first().click();
    await expect(dialog).toBeHidden();
    await expect(print).toBeFocused();
  });

  test('prints one bin’s label from its row’s menu', async ({ page }) => {
    const bin = STOCK_JOURNEY.bins[1];
    await page.goto('/inventory/hubs');
    await (
      await hydrated(page.getByLabel('Hub', { exact: true }))
    ).selectOption({ label: STOCK_JOURNEY.hub.name });
    const actions = page
      .getByRole('button', { name: `More about ${bin}`, exact: true })
      .filter({ visible: true });
    await (await hydrated(actions)).click();
    // A stock handler prints a bin's label; changing the bin stays the Executive's.
    await expect(page.getByRole('menu').getByRole('menuitem')).toHaveText(['Print the label']);
    await expectNoAxeViolations(page);
    await page.getByRole('menuitem', { name: 'Print the label', exact: true }).click();

    // A first label needs no reason.
    const dialog = page.getByRole('dialog', { name: `Label for bin ${bin}` });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Why it needs a new label')).toHaveValue('');
    await dialog.getByRole('button', { name: 'Print the label' }).click();
    await expect(dialog.getByText('The label is ready to print.')).toBeVisible({
      timeout: 45_000,
    });
    await expectNoAxeViolations(page);
    await expectSheetOpens(page, () =>
      dialog.getByRole('button', { name: 'Open the labels' }).click(),
    );

    await dialog.getByRole('button', { name: 'Close' }).first().click();
    await expect(dialog).toBeHidden();
    await expect(actions).toBeFocused();
  });

  test('prints a serial’s first label, then the label again, saying why', async ({ page }) => {
    const item = LABEL_JOURNEY.items[projectName()];
    await page.goto(`/inventory/stock?view=items&q=${item.sku}`);
    const list = dataGrid(page, 'Stock by item');
    await rowOf(list, item.sku).first().getByRole('link', { name: item.name }).click();
    await expect(page.getByRole('heading', { name: item.name, level: 1 })).toBeVisible();
    await page.getByRole('link', { name: 'Show all movements' }).click();
    await dataGrid(page, 'Stock movements, newest first')
      .getByRole('link', { name: item.serialNo })
      .first()
      .click();
    await expect(page).toHaveURL(/\/inventory\/serials\//);
    await expect(page.getByText(new RegExp(`^Serial number ${item.serialNo}\\.`))).toBeVisible();
    await expectNoAxeViolations(page);

    // A serial that came in without a receipt has never had a label: its first needs no reason.
    const menu = `More about ${item.serialNo}`;
    const more = page.getByRole('button', { name: menu });
    await chooseMore(page, menu, 'Print the label');
    const firstDialog = page.getByRole('dialog', { name: `Label for ${item.serialNo}` });
    await expect(firstDialog).toBeVisible();
    await firstDialog.getByRole('button', { name: 'Print the label' }).click();
    await expect(firstDialog.getByText('The label is ready to print.')).toBeVisible({
      timeout: 45_000,
    });
    await expectNoAxeViolations(page);
    await expectSheetOpens(page, () =>
      firstDialog.getByRole('button', { name: 'Open the labels' }).click(),
    );
    await firstDialog.getByRole('button', { name: 'Close' }).first().click();
    await expect(firstDialog).toBeHidden();
    await expect(more).toBeFocused();

    // The label again, saying why. Too short a reason prints nothing.
    await chooseMore(page, menu, 'Print the label');
    const dialog = firstDialog;
    await expect(dialog).toBeVisible();
    await snap(page, 'labels-reprint-dialog', { element: dialog });
    await dialog.getByLabel('Why it needs a new label').fill('No');
    await dialog.getByRole('button', { name: 'Print the label' }).click();
    await expect(dialog.getByText('Say why in 3 to 300 characters.')).toBeVisible();
    await expectNoAxeViolations(page);

    await dialog.getByLabel('Why it needs a new label').fill('The label is torn at the corner');
    await dialog.getByRole('button', { name: 'Print the label' }).click();
    await expect(dialog.getByText('The label is ready to print.')).toBeVisible({
      timeout: 45_000,
    });
    await expectNoAxeViolations(page);
    await expectSheetOpens(page, () =>
      dialog.getByRole('button', { name: 'Open the labels' }).click(),
    );

    await dialog.getByRole('button', { name: 'Close' }).first().click();
    await expect(dialog).toBeHidden();
    await expect(more).toBeFocused();
  });
});

/** The print module's label template, its fixtures and the renderer, once the JSON step is set. */
async function labelModules() {
  loadCatalogueAsModule();
  const [template, fixtures, renderer] = await Promise.all([
    import('../src/print/label-template'),
    import('../src/print/fixtures/spike-documents'),
    import('../src/print/renderer'),
  ]);
  return { ...template, ...fixtures, ...renderer };
}

/**
 * A picture's dots as a thermal printer lays them, black or nothing, read by the browser: the
 * runner in the Linux image loads nothing native. `shades` is a driver that turns every shade into
 * dots, handing what a dot is too dark or too light on to its neighbours (Floyd and Steinberg's
 * way), where the other only asks which of the two a dot is nearer to.
 */
async function dotsOf(page: Page, png: Buffer, driver: 'nearest' | 'shades' = 'nearest') {
  // One letter to a dot: a label's 320,000 dots as numbers take seconds to leave the browser.
  const { dots, width, height } = await page.evaluate(
    async ([base64, driver]) => {
      const picture = new Image();
      picture.src = `data:image/png;base64,${base64}`;
      await picture.decode();
      const canvas = document.createElement('canvas');
      canvas.width = picture.naturalWidth;
      canvas.height = picture.naturalHeight;
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('no canvas');
      context.drawImage(picture, 0, 0);
      const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
      const letters: string[] = [];
      // How light each dot is, of 765, with what its neighbours handed on.
      const light = new Float32Array(width * height);
      for (let i = 0; i < light.length; i += 1) {
        const at = i * 4;
        light[i] = (data[at] ?? 0) + (data[at + 1] ?? 0) + (data[at + 2] ?? 0);
      }
      for (let i = 0; i < light.length; i += 1) {
        const was = light[i] ?? 0;
        const black = was < 384;
        letters.push(black ? '#' : ' ');
        if (driver === 'nearest') continue;
        const left = was - (black ? 0 : 765);
        const x = i % width;
        const hand = (to: number, part: number) => {
          if (to < light.length) light[to] = (light[to] ?? 0) + (left * part) / 16;
        };
        if (x < width - 1) hand(i + 1, 7);
        if (x > 0) hand(i + width - 1, 3);
        hand(i + width, 5);
        if (x < width - 1) hand(i + width + 1, 1);
      }
      return { dots: letters.join(''), width, height };
    },
    [png.toString('base64'), driver] as const,
  );
  const pixels = new Uint8ClampedArray(dots.length * 4).fill(255);
  for (let i = 0; i < dots.length; i += 1) {
    if (dots[i] === '#') pixels.fill(0, i * 4, i * 4 + 3);
  }
  return { dots, pixels, width, height };
}

type Dots = Awaited<ReturnType<typeof dotsOf>>;

/** The black dots in the outer `band` dots of a label's top, right and bottom edges. */
function dotsAtTheEdge({ dots, width, height }: Dots, band: number): number {
  let count = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const outer = y < band || y >= height - band || x >= width - band;
      if (outer && dots[y * width + x] === '#') count += 1;
    }
  }
  return count;
}

test.describe('labels as Chromium prints them (INV-07)', () => {
  test.beforeEach(() => {
    // One project is enough: the labels print the same whatever the screen.
    test.skip(projectName() !== 'desktop-light', 'labels are printed once');
  });

  test('every kind, ordinary, longest and widest, reads back at the thermal printer’s 203 dpi', async ({
    page,
  }) => {
    const m = await labelModules();
    const renderer = await m.createPrintRenderer(await m.chromiumForRuntime());
    try {
      const [longest, widest] = [m.longestLabels(false), m.longestLabels(true)];
      const sheets: { words: string; labels: LabelPrint[] }[] = [
        {
          words: 'ordinary',
          labels: [...m.spikeLabels(2), ...m.spikeBinLabels(2), ...m.spikePackageLabels(2)],
        },
        { words: 'longest', labels: Object.values(longest).flat() },
        { words: 'widest', labels: Object.values(widest).flat() },
        {
          // A hub whose name is cut has its code beside it.
          words: 'long-hub',
          labels: m.spikePackageLabels(1).map((label) => ({
            ...label,
            hubName: 'Jaipur godown, second gate on the Ajmer road, for solar panels',
            hubCode: 'JPR-02',
          })),
        },
      ];
      for (const { words, labels } of sheets) {
        for (const [i, label] of labels.entries()) {
          const name = `${label.kind}-${words}-${String(i + 1)}`;
          const size = label.kind === 'package' ? '100x50' : '50x25';
          const png = await renderer.renderImage(
            await m.renderLabelsHtml([label], size),
            '.label',
            203,
          );
          // Kept with the run, to be looked at in its real size.
          await test.info().attach(`${name}-203dpi.png`, { body: png, contentType: 'image/png' });
          const dots = await dotsOf(page, png);
          const read = jsQR(dots.pixels, dots.width, dots.height);
          expect.soft(read?.data, name).toBe(label.qrPayload);
          // And from a driver that turns shades into dots: only pure black stays whole there.
          const shaded = await dotsOf(page, png, 'shades');
          expect
            .soft(jsQR(shaded.pixels, shaded.width, shaded.height)?.data, `${name}, in dots`)
            .toBe(label.qrPayload);
          // 4 dots of the printer to a module of the code; a package's has 9.9 (1.24 mm).
          const perModule = label.kind === 'package' ? 9.9 : 4;
          const { topLeftCorner: from, topRightCorner: to } = read?.location ?? {};
          const across = (to?.x ?? 0) - (from?.x ?? 0);
          expect.soft(Math.abs(across / 29 - perModule), `${name}, its module`).toBeLessThan(0.1);
          // Half a millimetre stays white, so nothing was cut at the paper's edge.
          expect.soft(dotsAtTheEdge(dots, 4), `${name}, at its edge`).toBe(0);
        }
      }
    } finally {
      await renderer.close();
    }
  });

  test('a sheet of 500 labels prints well inside the render route’s 60 seconds', async () => {
    const m = await labelModules();
    const renderer = await m.createPrintRenderer(await m.chromiumForRuntime());
    try {
      // Warm, as a worker that has printed before.
      await renderer.renderLabel(await m.renderLabelsHtml(m.spikeLabels(1), '50x25'), '50x25');
      const started = Date.now();
      const pdf = await renderer.renderLabel(
        await m.renderLabelsHtml(m.spikeLabels(500), '50x25'),
        '50x25',
      );
      const took = Date.now() - started;
      test.info().annotations.push({ type: '500 labels', description: `${String(took)} ms` });
      expect(m.pageCount(pdf)).toBe(500);
      // The route allows 60 seconds; a cold start adds a few. Measured at about 1 second warm.
      expect(took).toBeLessThan(20_000);
    } finally {
      await renderer.close();
    }
  });
});
