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
import { INVENTORY_HOME_JOURNEY, SNAPSHOT_COMPANY } from './support/users';

// H4's Inventory home and stock reports (docs/03-roadmap-appendix/phase3.md §8.2). The seed gives
// each project a godown of company 1 with a cable (25 metres in the counted bin, 5 in the other,
// 3 in quarantine) below its reorder level, a pump's serial in the bin not counted, and a live
// count of the first bin, put back each run (`e2e/setup/inventory-home.ts`). Every figure is a
// count and a link to its list, never a value; values show in the reports to their grant only.

const journey = () => INVENTORY_HOME_JOURNEY.projects[projectName()];
const J = INVENTORY_HOME_JOURNEY;

/** A figure's link on the home, by its words. */
function figure(page: Page, label: string | RegExp): Locator {
  // A figure shows its number; the link to a view of the same words ("Running low") has none.
  return page.getByRole('link', { name: label }).filter({ hasText: /\d/ });
}

/** Opens the line that folds the figures of zero, where the figure of these words stands in it. */
async function unfold(page: Page, label: RegExp): Promise<void> {
  const link = page.locator('li > a').filter({ hasText: label }).first();
  const fold = page.locator('details:not([open])').filter({
    has: page.locator('li > a').filter({ hasText: label }),
  });
  // The figures come after the page, so where one stands is asked until it is seen.
  await expect(async () => {
    if (await fold.isVisible()) await fold.locator('summary').click({ timeout: 2_000 });
    await expect(link).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
}

/** The count a figure shows. */
async function countOf(link: Locator): Promise<number> {
  const text = (await link.textContent()) ?? '';
  const digits = /^[\d,]+/.exec(text.trim())?.[0] ?? '';
  return Number(digits.replaceAll(',', ''));
}

/**
 * The figures' counts, which change with every journey that runs beside these: the pictures mask
 * them and nothing else.
 */
function counts(page: Page): Locator {
  return page.locator('section[aria-labelledby^="inventory-home-"] li > a > span:first-child');
}

/** A list a figure opens. */
interface FigureList {
  heading: string;
  caption: string;
  /** What it says when it holds nothing. */
  empty: RegExp;
}

/** How many of a list's rows are the figure's (cards on the phone), none when it says so. */
async function rowsShown(page: Page, { caption, empty }: FigureList): Promise<number> {
  const grid = dataGrid(page, caption);
  await expect(grid.or(page.getByText(empty)).first()).toBeVisible();
  if (await page.getByText(empty).first().isVisible()) return 0;
  return grid.locator('tbody tr').or(grid.getByRole('listitem')).count();
}

/** A row's cell under a column heading: in the table, or the card's field on the phone. */
async function cellOf(grid: Locator, row: Locator, heading: string): Promise<Locator> {
  const tag = await grid.evaluate((el) => el.tagName);
  if (tag !== 'TABLE') return row.locator(`dt:text-is("${heading}") + dd`);
  const headings = (await grid.getByRole('columnheader').allTextContents()).map((h) => h.trim());
  const index = headings.indexOf(heading);
  expect(index, heading).toBeGreaterThanOrEqual(0);
  return row.locator('td, th').nth(index);
}

/** The Download file's saved text, and the file's name. */
async function downloaded(page: Page): Promise<{ name: string; text: string }> {
  const download = page.waitForEvent('download');
  await (await hydrated(page.getByRole('button', { name: 'Download file' }))).click();
  const file = await download;
  return { name: file.suggestedFilename(), text: await readFile(await file.path(), 'utf8') };
}

const PAGE_ROWS = 50;
/** The name of a report's row of choices, and of the sheet that holds them on a phone. */
const SHOWN = 'What this report shows';

/** The lists the figures open. */
const orders = (empty: RegExp): FigureList => ({
  heading: 'Purchase orders and receipts',
  caption: 'Purchase orders and receipts',
  empty,
});
const DISPATCHES = {
  heading: 'Dispatch',
  empty: /^(No dispatch matches|Nothing to pick or send|Nothing is on the road)$/,
};
const STOCK = { heading: 'Stock', empty: /^(No item matches|Nothing runs low)$/ };
const COUNTS: FigureList = {
  heading: 'Stock counts',
  caption: 'Open counts',
  empty: /^(No count matches|No count is open)$/,
};
const CLAIMS = {
  heading: 'Warranty claims',
  empty: /^(No claim matches what you chose|No claim waits for a vendor)$/,
};
const WITH_US = { ...CLAIMS, caption: 'Claims that need something from us' };

/** Each figure on the home, then the list it opens. */
const FIGURE_LISTS: readonly [RegExp, FigureList][] = [
  [/Dispatches to pick$/, { ...DISPATCHES, caption: 'To do' }],
  [/Marked ready$/, { ...DISPATCHES, caption: 'To do' }],
  [/E-way bills running out$/, { ...DISPATCHES, caption: 'On the road' }],
  [/Reorder alerts$/, orders(/^No reorder alert is open\.$/)],
  [
    /Orders waiting for approval$/,
    orders(/^Besides the reorder alerts, no purchase order waits for approval\.$/),
  ],
  [/Purchase orders overdue$/, orders(/^No purchase order is overdue\.$/)],
  [/Goods received today$/, orders(/^No goods were received today\.$/)],
  [/Stock counts not started$/, COUNTS],
  [/Stock counts being counted$/, COUNTS],
  [/Stock counts in review$/, COUNTS],
  [/Items to put away$/, { ...STOCK, caption: 'Stock by item' }],
  [/Claims raised$/, WITH_US],
  [/Claims with the serial identified$/, WITH_US],
  [/Claims with a replacement given$/, WITH_US],
  [/Claims with the supplier$/, { ...CLAIMS, caption: 'Claims that wait for a vendor' }],
  [/Running low$/, { ...STOCK, caption: 'Items running low, the most pressing first' }],
  [/No movement in \d+ days$/, { ...STOCK, caption: 'Stock by item' }],
  [/Held in quarantine$/, { ...STOCK, caption: 'Stock by item' }],
];

test.describe('the Inventory home', () => {
  test.describe('as the Inventory Manager', () => {
    test.use(signedInAs('inventoryManager'));

    test('shows each figure as a link to the list it counts, and each count matches', async ({
      page,
    }) => {
      // Eighteen figures, each read here and again on its list. Home names only what needs a hand
      // (`home-work.spec.ts`); the whole set stands here.
      test.setTimeout(180_000);
      await page.goto('/inventory');
      // The stock health figures come after the page.
      await expect(figure(page, /Held in quarantine$/)).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole('main')).not.toContainText('₹');
      await expectNoAxeViolations(page);

      // Each figure opens the list it counts, which shows as many rows (a page of them at most).
      // The journeys beside these may change a list between the two reads, so a pair is read
      // again until it agrees.
      for (const [label, list] of FIGURE_LISTS) {
        await expect(async () => {
          await page.goto('/inventory');
          await unfold(page, label);
          const link = figure(page, label);
          await expect(link).toBeVisible();
          const count = await countOf(link);
          await link.click();
          await expect(page.getByRole('heading', { name: list.heading, level: 1 })).toBeVisible();
          expect(await rowsShown(page, list), String(label)).toBe(Math.min(count, PAGE_ROWS));
        }).toPass({ timeout: 90_000 });
      }

      // The project's own cable is below its level, with what its storage bins hold free.
      await page.goto('/reports/stock-on-hand?company=1&belowReorder=1');
      const below = dataGrid(page, 'Stock on hand');
      const cable = rowOf(below, journey().cable.name);
      await expect(cable).toBeVisible();
      await expect(await cellOf(below, cable, 'Reorder level')).toHaveText(String(J.reorderLevel));
      await expect(await cellOf(below, cable, 'Free')).toHaveText(
        String(J.cableQty.counted + J.cableQty.open),
      );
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
      await expectNoAxeViolations(page);
      await (await hydrated(page.getByRole('button', { name: /^Find a / }).first())).click();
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

    test('opens the Stock view and the reports, with no value anywhere', async ({ page }) => {
      await page.goto('/home');
      const views = page.getByRole('navigation', { name: 'Views of Home' });
      await (await hydrated(views.getByRole('link', { name: 'Stock' }))).click();
      await expect(page).toHaveURL(/view=inventory/);
      await expect(views.getByRole('link', { name: 'Stock' })).toHaveAttribute(
        'aria-current',
        'page',
      );
      await expect(figure(page, /Held in quarantine$/)).toBeVisible({ timeout: 30_000 });
      await expect(page.getByRole('main')).not.toContainText('₹');
      // Which figures are at zero changes with every journey beside this one: the overview's own
      // picture is the snapshot company's.
      await snap(page, 'inventory-home-gm-view', { element: views });
      await expectNoAxeViolations(page);

      for (const slug of ['ageing', 'movements', 'purchase-orders']) {
        await page.goto(`/reports/${slug}?company=1`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.getByRole('main')).not.toContainText('₹');
        await expect(page.getByRole('columnheader', { name: /^Value/ })).toHaveCount(0);
      }
      await expectNoAxeViolations(page);
    });
  });

  test.describe('as the Executive', () => {
    test.use(signedInAs('executive'));

    test('sees what waits, with the figures of zero folded in one line', async ({ page }) => {
      await page.goto(`/inventory?company=${String(SNAPSHOT_COMPANY.entityId)}`);
      const company = page.getByRole('region', { name: SNAPSHOT_COMPANY.name });
      await expect(company).toBeVisible();
      // The company the other tabs of Stock are of, alone, and they stay on it.
      await expect(page.locator('section[aria-labelledby^="inventory-home-"] > h2')).toHaveCount(1);
      await expect(page.getByRole('link', { name: 'All items', exact: true })).toHaveAttribute(
        'href',
        `/inventory/stock?view=items&company=${String(SNAPSHOT_COMPANY.entityId)}`,
      );
      // Its overdue order waits; the two folded lines are the page's own and, later, stock health's.
      await expect(figure(page, /Purchase orders overdue$/)).toBeVisible();
      await expect(company.locator('summary', { hasText: /at zero$/ })).toHaveCount(2, {
        timeout: 30_000,
      });
      await expect(figure(page, /^0/)).toHaveCount(0);
      await expectNoAxeViolations(page);
      // The whole page too, of this company alone: no journey beside this one writes to it, so the
      // same figures stand at zero in every run.
      await snap(page, 'inventory-home', { mask: [counts(page)] });
      await snap(page, 'inventory-home-section', { element: company, mask: [counts(page)] });
      await unfold(page, /Dispatches to pick$/);
      await expect(figure(page, /^0/).first()).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test('reads the reports with values, downloads one, and finds it on the Activity log', async ({
      page,
    }) => {
      const { hub, cable } = journey();
      // Stock on hand at the project's own hub: the seed's rows alone, the same every run.
      await page.goto('/reports/stock-on-hand?company=1');
      if (projectName() === 'phone') {
        // The choices are one line that opens a sheet.
        await (
          await hydrated(page.getByRole('group', { name: SHOWN }).getByRole('button').first())
        ).click();
        await page.getByRole('dialog', { name: SHOWN }).getByLabel('Hub').selectOption(hub.name);
        await page.getByRole('button', { name: 'Show the figures' }).click();
      } else {
        await (await hydrated(page.getByLabel('Hub'))).selectOption({ label: hub.name });
      }
      await expect(page).toHaveURL(/hubId=/);
      const onHand = dataGrid(page, 'Stock on hand');
      const row = rowOf(onHand, cable.name);
      await expect(await cellOf(onHand, row, 'On hand')).toHaveText(
        String(J.cableQty.counted + J.cableQty.open + J.cableQty.quarantine),
      );
      await expect(await cellOf(onHand, row, 'In quarantine')).toHaveText(
        String(J.cableQty.quarantine),
      );
      await snap(page, 'inventory-report-stock-on-hand');
      await expectNoAxeViolations(page);

      // Stock that has not moved: the Executive reads costs, so each item held is valued at its moving average,
      // on the screen and in the file.
      await page.goto('/reports');
      await (await hydrated(page.getByRole('link', { name: /^Stock that has not moved/ }))).click();
      await expect(
        page.getByRole('heading', { name: 'Stock that has not moved', level: 1 }),
      ).toBeVisible();
      await page.goto('/reports/ageing?company=1');
      await expect(
        page
          .getByRole('columnheader', { name: 'Value' })
          .or(page.locator('dt:text-is("Value")'))
          .first(),
      ).toBeVisible();
      await expect(page.getByRole('main')).toContainText('₹');
      await expectNoAxeViolations(page);
      const file = await downloaded(page);
      expect(file.name).toMatch(/^Stock that has not moved \d{2}-\d{2}-\d{4}\.csv$/);
      const lines = file.text.split('\r\n');
      expect(lines[0]).toBe(
        'Code,Item,Category,Unit,On hand,Hubs,Last movement,Days since,No movement,Value',
      );
      const cableLine = lines.find((l) => l.startsWith(`${cable.sku},`));
      expect(cableLine).toMatch(
        new RegExp(
          `^${cable.sku},"${cable.name}",Cable,Metre,33,.*,(?:"₹[\\d,]+\\.\\d{2}"|₹\\d+\\.\\d{2})$`,
        ),
      );
      await expect(page.getByText('The file is saved in your downloads.')).toBeVisible();

      await page.goto('/admin/activity');
      await expect(page.getByRole('heading', { name: 'Activity log', level: 1 })).toBeVisible();
      await (
        await hydrated(page.getByLabel('What happened'))
      ).selectOption({ label: 'Stock report downloaded' });
      const view = dataGrid(page, 'Activity log')
        .getByRole('button', { name: /Stock report downloaded/ })
        .first();
      await expect(view).toBeVisible({ timeout: 30_000 });
      await view.click();
      const sheet = page.getByRole('dialog');
      await expect(sheet.getByText('Stock ageing')).toBeVisible();
      await expect(sheet.getByText('Rows in the file')).toBeVisible();
      // The change list: each field with what it was before and after.
      await expect(sheet.getByRole('listitem').filter({ hasText: 'Values included' })).toHaveText(
        /After\s*Yes$/,
      );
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
      await page.goto('/reports/stock-on-hand?company=1&category=cable');
      const onHand = dataGrid(page, 'Stock on hand');
      const row = rowOf(onHand, hub.name).filter({ hasText: cable.name });
      await expect(await cellOf(onHand, row, 'On hand')).toHaveText(
        String(J.cableQty.open + J.cableQty.quarantine),
      );
      await expect(await cellOf(onHand, row, 'Free')).toHaveText(String(J.cableQty.open));
      await expect(await cellOf(onHand, row, 'In quarantine')).toHaveText(
        String(J.cableQty.quarantine),
      );
      // The Store Manager downloads nothing.
      await expect(page.getByRole('button', { name: 'Download file' })).toHaveCount(0);
      await expectNoAxeViolations(page);
    });
  });
});
