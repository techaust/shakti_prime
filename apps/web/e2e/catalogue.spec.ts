import type { Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  rowOf,
  signedInAs,
  showCompany,
  snap,
  test,
} from './support/fixtures';

// The items, the kits and the GST rates are shared by every company, and the seed writes few of
// them, so these journeys open the screens and the forms and leave them again: no journey adds a
// row another journey's screenshot would show. Whoever reads prices finds the items under Prices
// and items; whoever keeps them and reads no price finds the same under `/catalogue`.

/** The seeded items of the pictures: found by these words. */
const CABLES = 'sq mm';
const CABLE = 'Solar cable 4 sq mm';

/** Opens the journeys' cable from the search box, as a person does. */
async function openCable(page: Page, base: '/price-master' | '/catalogue') {
  await page.goto(base);
  await (await hydrated(page.getByRole('searchbox', { name: 'Find an item' }))).fill('JRN-CBL-4');
  await expect(page).toHaveURL(/[?&]q=/);
  await page.getByRole('link', { name: CABLE, exact: true }).filter({ visible: true }).click();
  await expect(page.getByRole('heading', { name: CABLE, level: 1 })).toBeVisible();
}

test.describe('as an Executive, acting for every company', () => {
  test.use(signedInAs('executive'));

  test('the form that adds an item, and the one that adds a kit', async ({ page }) => {
    for (const [address, link, title] of [
      ['/price-master', 'Add an item', 'Add an item'],
      ['/price-master/kits', 'Add a kit', 'Add a kit'],
    ] as const) {
      await page.goto(address);
      await showCompany(page, 'All companies');
      await page.getByRole('link', { name: link }).click();
      await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
      await expectNoAxeViolations(page);
      if (address === '/price-master') await snap(page, 'catalogue-add-item');
      // Nothing was typed, so nothing is asked.
      await (await hydrated(page.getByRole('link', { name: 'Cancel' }))).click();
      await expect(page.getByRole('heading', { name: 'Prices and items', level: 1 })).toBeVisible();
    }
  });

  test('the GST rates, and the add rate dialog', async ({ page }) => {
    await page.goto('/settings/tax');
    await expect(page.getByRole('heading', { name: 'Tax rates', level: 1 })).toBeVisible();
    await showCompany(page, 'All companies');
    await expectNoAxeViolations(page);
    await snap(page, 'tax-rates');

    await page.getByRole('button', { name: 'Add rate' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add a GST rate' });
    await expect(dialog).toBeVisible();
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
  });
});

test.describe('as Accounts, in one company', () => {
  test.use(signedInAs('accounts'));

  test('reads the GST rates and is told changes need every company', async ({ page }) => {
    await page.goto('/settings/tax');
    await expect(page.getByRole('heading', { name: 'Tax rates', level: 1 })).toBeVisible();
    await expect(page.getByRole('note')).toContainText('apply to every company in the group');
    await expect(page.getByRole('button', { name: 'Add rate' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'tax-rates-one-company');
  });
});

test.describe('as the Inventory Manager of one company', () => {
  test.use(signedInAs('inventoryManager'));

  test('is told who can change items and kits, not to choose All companies', async ({ page }) => {
    const main = page.locator('main');
    for (const [address, picture] of [
      [`/catalogue?q=${encodeURIComponent(CABLES)}`, 'catalogue-items'],
      ['/catalogue/kits', undefined],
    ] as const) {
      await page.goto(address);
      await expect(page.getByRole('heading', { name: 'Items and kits', level: 1 })).toBeVisible();
      await expect(main).toContainText('Ask an Executive to add or change them.');
      await expect(main).not.toContainText('All companies');
      await expectNoAxeViolations(page);
      if (picture !== undefined) await snap(page, picture);
    }
  });

  test('reads an item with no price and no word of one, whatever address leads there', async ({
    page,
  }) => {
    await openCable(page, '/catalogue');
    const main = page.locator('main');
    await expect(main.getByRole('region', { name: 'Stock and warranty' })).toBeVisible();
    await expect(main).not.toContainText(/₹|price/i);
    await expectNoAxeViolations(page);
    await snap(page, 'catalogue-item');

    const item = new URL(page.url()).pathname;
    await page.goto(item.replace('/catalogue', '/price-master'));
    await expect(page).toHaveURL(new RegExp(`${item}$`));
    await page.goto(`${item}/edit`);
    await expect(main).toContainText('Ask an Executive to add or change them.');
    await expect(main.getByRole('button', { name: 'Save item' })).toHaveCount(0);
    // The price lists have no page without prices.
    await page.goto('/price-master/lists');
    await expect(page.getByRole('heading', { name: "We couldn't find this screen" })).toBeVisible();
  });
});

test.describe('as a tele-caller, who reads prices only', () => {
  test.use(signedInAs('teleCaller'));

  test('is led from the catalogue to the prices, and offered no action', async ({ page }) => {
    await page.goto('/catalogue');
    await expect(page).toHaveURL(/\/price-master$/);
    await expect(page.getByRole('heading', { name: 'Prices and items', level: 1 })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Add an item' })).toHaveCount(0);
    await expect(page.locator('main')).not.toContainText('Items and kits are shared');
    await expectNoAxeViolations(page);
  });

  test('cannot open the GST rates', async ({ page }) => {
    await page.goto('/settings/tax');
    await expect(page.getByRole('heading', { name: 'Tax rates', level: 1 })).toHaveCount(0);
  });
});

// Stock and warranty (phase3 §6.1, C5). The seeded cable is opened and its form filled but never
// saved, so no other journey's picture of the items changes.
test.describe('stock and warranty, as an Executive acting for every company', () => {
  test.use(signedInAs('executive'));

  test('the item’s page shows the terms, and the form checks them before saving', async ({
    page,
  }) => {
    await page.goto('/price-master');
    await showCompany(page, 'All companies');
    await openCable(page, '/price-master');
    const stock = page.getByRole('region', { name: 'Stock and warranty' });
    await expect(stock.getByText('Kept in stock')).toBeVisible();
    await expect(stock.getByText('The same unit as stock')).toBeVisible();

    await page.getByRole('link', { name: 'Edit details' }).click();
    await expect(page.getByRole('heading', { name: `Edit ${CABLE}`, level: 1 })).toBeVisible();
    const terms = page.getByRole('group', { name: 'Stock and warranty' });
    const warranty = terms.getByLabel('Warranty to the customer, in months');
    await (await hydrated(warranty)).fill('400');
    await page.getByLabel('Bought in').selectOption({ label: 'Piece' });
    await page.getByLabel('How much one bought unit holds').fill('0.5');
    await page.getByRole('button', { name: 'Save item' }).click();
    await expect(
      terms.getByText('Enter whole months from 0 to 360, or leave it empty.'),
    ).toBeVisible();
    await expect(
      page.getByText('Enter how many stock units one bought unit holds', { exact: false }),
    ).toBeVisible();
    // A serial pattern is asked only of an item with a serial number on each piece.
    const shape = terms.getByLabel('Shape of its serial numbers');
    await expect(shape).toHaveCount(0);
    await terms.getByLabel('Each piece has its own serial number').check();
    await expect(shape).toBeVisible();
    await terms.getByText('More about the shape').click();
    await expect(terms.getByText('is one character from a set', { exact: false })).toBeVisible();
    await expectNoAxeViolations(page);

    // What was typed is not lost without a question.
    await page.getByRole('link', { name: 'Cancel' }).click();
    const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
    await leave.getByRole('button', { name: 'Keep editing' }).click();
    await expect(warranty).toHaveValue('400');
    await page.getByRole('link', { name: 'Cancel' }).click();
    await leave.getByRole('button', { name: 'Leave' }).click();
    await expect(page.getByRole('heading', { name: CABLE, level: 1 })).toBeVisible();
  });

  test('Import items opens a new import of catalogue items', async ({ page }) => {
    await page.goto('/price-master');
    await showCompany(page, 'All companies');
    await (await hydrated(page.getByRole('button', { name: 'More actions' }))).click();
    await page.getByRole('menuitem', { name: 'Import items' }).click();
    await expect(page).toHaveURL(/\/imports\/new\?kind=items$/);
    await expect(page.getByRole('heading', { name: 'Items from a file' })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'imports-new-items');
  });
});

test.describe('stock and warranty, as a tele-caller who reads prices only', () => {
  test.use(signedInAs('teleCaller'));

  test('reads the terms without changing them, and is not offered the import', async ({ page }) => {
    await page.goto('/price-master');
    await expect(rowOf(dataGrid(page, /^Items/), /./).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'More actions' })).toHaveCount(0);
    await openCable(page, '/price-master');
    await expect(page.getByRole('region', { name: 'Stock and warranty' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Edit details' })).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});
