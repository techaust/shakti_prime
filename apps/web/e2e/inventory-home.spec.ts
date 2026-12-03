import type { Locator, Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import {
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
import { INVENTORY_HOME_JOURNEY } from './support/users';

// H4's Inventory home and stock reports (docs/03-roadmap-appendix/phase3.md §8.2). The seed gives
// each project a godown of company 1 with a cable (25 metres in the counted bin, 5 in the other,
// 3 in quarantine) below its reorder level, a pump's serial in the bin not counted, and a live
// count of the first bin, put back each run (`e2e/setup/inventory-home.ts`). Every figure is a
// count and a link to its list, never a value; values show in the reports to their grant only.

const journey = () => INVENTORY_HOME_JOURNEY.projects[projectName()];
const J = INVENTORY_HOME_JOURNEY;

/** A figure's link on the home, by its words. */
function figure(page: Page, label: string | RegExp): Locator {
  return page.getByRole('link', { name: label });
}

/** The count a figure shows. */
async function countOf(link: Locator): Promise<number> {
  const text = (await link.textContent()) ?? '';
  const digits = /^[\d,]+/.exec(text.trim())?.[0] ?? '';
  return Number(digits.replaceAll(',', ''));
}

/** How many rows a report's table shows (a list of cards on the phone). */
async function rowsShown(page: Page, caption: string): Promise<number> {
  if (await page.getByText('Nothing matches these filters.').isVisible()) return 0;
  const grid = dataGrid(page, caption);
  return grid.locator('tbody tr').or(grid.getByRole('listitem')).count();
}

/** The Download file's saved text, and the file's name. */
async function downloaded(page: Page): Promise<{ name: string; text: string }> {
  const download = page.waitForEvent('download');
  await (await hydrated(page.getByRole('button', { name: 'Download file' }))).click();
  const file = await download;
  return { name: file.suggestedFilename(), text: await readFile(await file.path(), 'utf8') };
}

test.describe('the Inventory home', () => {
  test.describe('as the Inventory Manager', () => {
    test.use(signedInAs('inventoryManager'));

    test('shows each figure as a link to the list it counts, and each count matches', async ({
      page,
    }) => {
      await page.goto('/home');
      await expect(
        page.getByRole('heading', { name: 'Inventory overview', level: 2 }),
      ).toBeVisible();
      // The stock health figures come after the page.
      const quarantine = figure(page, /Held in quarantine$/);
      await expect(quarantine).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole('main')).not.toContainText('₹');
      await expectNoAxeViolations(page);

      // Each stock health figure opens its report, which holds as many rows.
      for (const [label, caption] of [
        [/Held in quarantine$/, 'Stock on hand'],
        [/Below reorder level$/, 'Stock on hand'],
        [/Purchase orders overdue$/, 'Purchase orders and receipts'],
      ] as const) {
        await page.goto('/home');
        const link = figure(page, label);
        await expect(link).toBeVisible({ timeout: 30_000 });
        const count = await countOf(link);
        await link.click();
        await expect(page.getByRole('heading', { name: caption, level: 1 })).toBeVisible();
        expect(await rowsShown(page, caption)).toBe(count);
      }
      // The project's own cable is below its level, with what its storage bins hold free.
      const below = dataGrid(page, 'Stock on hand');
      await page.goto('/inventory/reports/stock-on-hand?company=1&belowReorder=1');
      await expect(rowOf(below, journey().cable.name)).toContainText(String(J.reorderLevel));

      // Every other figure opens its own list.
      for (const [label, heading] of [
        [/Dispatches to pick$/, 'Dispatch'],
        [/Ready to leave$/, 'Dispatch'],
        [/Orders waiting for approval$/, 'Purchase orders'],
        [/Goods received today$/, 'Goods received'],
        [/Stock counts open$/, 'Stock counts'],
        [/Warranty claims open$/, 'Warranty claims'],
      ] as const) {
        await page.goto('/home');
        await figure(page, label).click();
        await expect(page.getByRole('heading', { name: heading, level: 1 })).toBeVisible();
      }
    });

    test('finds a serial in ⌘K by its last four characters and opens its page', async ({
      page,
    }) => {
      const { serial } = journey();
      await page.goto('/inventory');
      await expect(
        page.getByRole('heading', { name: 'Inventory overview', level: 1 }),
      ).toBeVisible();
      await expect(figure(page, /Held in quarantine$/)).toBeVisible({ timeout: 30_000 });
      await snap(page, 'inventory-home', { mask: [page.getByRole('main').getByRole('list')] });
      await expectNoAxeViolations(page);
      await (
        await hydrated(page.getByRole('button', { name: /^Search or go to/ }).first())
      ).click();
      const palette = page.getByRole('dialog');
      await palette.getByRole('combobox').fill(serial.slice(-4));
      const hit = palette.getByRole('option', { name: new RegExp(serial) });
      await expect(hit).toBeVisible({ timeout: 15_000 });
      await expectNoAxeViolations(page);
      await hit.click();
      await expect(page).toHaveURL(/\/inventory\/serials\//);
      await expect(page.getByRole('main')).toContainText(serial);
    });
  });

  test.describe('as the General Manager', () => {
    test.use(signedInAs('gm'));

    test('opens the Inventory view and the reports, with no value anywhere', async ({ page }) => {
      await page.goto('/home');
      const views = page.getByRole('navigation', { name: 'Home views' });
      await (await hydrated(views.getByRole('link', { name: 'Inventory' }))).click();
      await expect(page).toHaveURL(/view=inventory/);
      await expect(views.getByRole('link', { name: 'Inventory' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(figure(page, /Held in quarantine$/)).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole('main')).not.toContainText('₹');
      await expectNoAxeViolations(page);

      for (const slug of ['ageing', 'movements', 'purchase-orders']) {
        await page.goto(`/inventory/reports/${slug}?company=1`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.getByRole('main')).not.toContainText('₹');
        await expect(page.getByRole('columnheader', { name: /^Value/ })).toHaveCount(0);
      }
      await expectNoAxeViolations(page);
    });
  });

  test.describe('as the Executive', () => {
    test.use(signedInAs('executive'));

    test('reads the reports with values, downloads one, and finds it on the Activity log', async ({
      page,
    }) => {
      await page.goto('/inventory/reports?company=1');
      await expect(page.getByRole('heading', { name: 'Stock reports', level: 1 })).toBeVisible();
      await expect(page.getByRole('link', { name: /Stock value/ })).toBeVisible();
      await expectNoAxeViolations(page);
      await page.getByRole('link', { name: /^Stock ageing/ }).click();
      await expect(page.getByRole('heading', { name: 'Stock ageing', level: 1 })).toBeVisible();
      // The Executive reads costs: each item held is valued at its moving average.
      await expect(page.getByRole('main')).toContainText('₹');
      await expectNoAxeViolations(page);

      await page.goto(`/inventory/reports/stock-on-hand?company=1&category=cable`);
      await expect(rowOf(dataGrid(page, 'Stock on hand'), journey().cable.name)).toBeVisible();
      const file = await downloaded(page);
      expect(file.name).toMatch(/^Stock on hand \d{2}-\d{2}-\d{4}\.csv$/);
      expect(file.text.split('\r\n')[0]).toBe(
        'Code,Item,Category,Hub,Unit,On hand,Reserved,Free,In quarantine',
      );
      expect(file.text).toContain(`${journey().cable.sku},"${journey().cable.name}",Cable,`);
      await expect(page.getByText('The file is saved in your downloads.')).toBeVisible();

      await page.goto('/admin/activity');
      await expect(page.getByRole('heading', { name: 'Activity log', level: 1 })).toBeVisible();
      await (
        await hydrated(page.getByLabel('What happened'))
      ).selectOption({ label: 'Stock report downloaded' });
      await page.getByRole('button', { name: 'Show', exact: true }).click();
      const view = dataGrid(page, 'Activity log')
        .getByRole('button', { name: /Stock report downloaded/ })
        .first();
      await expect(view).toBeVisible({ timeout: 30_000 });
      await view.click();
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByText('Stock on hand')).toBeVisible();
      await expect(sheet.getByText('Rows in the file')).toBeVisible();
      await expect(sheet.getByText('Values included')).toBeVisible();
      await expectNoAxeViolations(page);
    });
  });

  test.describe('as the Store Manager during a live count', () => {
    test.use(signedInAs('storeManager'));

    test('sees figures and reports that leave the counted shelf out', async ({ page }) => {
      const { hub, cable } = journey();
      await page.goto('/inventory');
      await expect(
        page.getByRole('heading', { name: 'Inventory overview', level: 1 }),
      ).toBeVisible();
      await expect(
        page
          .getByText(
            'Some shelves are being counted. Their stock is left out until the count ends.',
          )
          .first(),
      ).toBeVisible({ timeout: 30_000 });
      await expectNoAxeViolations(page);

      // The cable at the hub: 5 metres free and 3 in quarantine; the counted 25 are left out.
      await page.goto('/inventory/reports/stock-on-hand?company=1&category=cable');
      const row = rowOf(dataGrid(page, 'Stock on hand'), hub.name).filter({ hasText: cable.name });
      await expect(row).toContainText('8');
      await expect(row).not.toContainText('33');
      // The Store Manager downloads nothing.
      await expect(page.getByRole('button', { name: 'Download file' })).toHaveCount(0);
      await expectNoAxeViolations(page);
    });
  });
});
