import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  signedInAs,
  test,
} from './support/fixtures';
import type { Page } from '@playwright/test';
import { snap } from './support/snap';
import type { ProjectName } from './support/users';

// FN4 stock valuation reconciliation (docs/03-roadmap-appendix/phase5.md §7.3): Accounts of
// company 1 record a month (Tally's closing stock beside the stock value in Shakti Prime at the
// month's close) on a page of its own, which asks before typed figures are lost, and correct it as
// a new version with a reason, which keeps the first figures in the history; a General Manager and an Inventory Manager, neither holding
// finance.cost.read, are shown the not-found screen. Each project checks a month of 2026 of its
// own, so the three never record the same month; the figures are test values, never a client's.

const MONTHS: Record<ProjectName, { key: string; name: string }> = {
  'desktop-light': { key: '2026-01', name: 'January' },
  'desktop-dark': { key: '2026-02', name: 'February' },
  phone: { key: '2026-03', name: 'March' },
};

const notFound = (page: Page) =>
  page
    .getByRole('heading', { name: 'We couldn’t find this screen' })
    .or(page.getByRole('heading', { name: "We couldn't find this screen" }));

test.describe('the month-end stock as Accounts', () => {
  test.use(signedInAs('accounts'));

  test('records a month and corrects it, keeping the first figures', async ({ page }) => {
    const month = MONTHS[projectName()];
    const label = `${month.name} 2026`;
    await page.goto('/finance/stock-valuation');
    await expect(page.getByRole('heading', { name: 'Tally work', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);

    const months = dataGrid(page, 'Months recorded, newest first');
    const row = rowOf(months, label);
    // A fresh database has none; a run again on the same one corrects the month it recorded before.
    if ((await row.count()) === 0) {
      await page.goto(`/finance/stock-valuation/new?month=${month.key}`);
      await expect(page.getByRole('heading', { name: `Record ${label}`, level: 1 })).toBeVisible();
      const value = page.getByLabel('Closing stock value in Tally');
      await (await hydrated(value)).fill('0');
      await expect(page.getByText('None, they agree')).toBeVisible();
      await value.fill('12,45,000.50');
      await expect(page.getByText('₹12,45,000.50 less in Shakti Prime')).toBeVisible();
      await page
        .getByLabel('What explains the difference?')
        .fill('Checked against the stock summary');
      await expectNoAxeViolations(page);
      await snap(page, 'stock-valuation-record');

      // The way back asks before what is typed is lost, and staying keeps it.
      await page
        .getByRole('main')
        .getByRole('link', { name: 'Month-end stock', exact: true })
        .click();
      const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
      await expect(leave).toBeVisible();
      await leave.getByRole('button', { name: 'Keep editing' }).click();
      await expect(value).toHaveValue('12,45,000.50');
      await page.getByRole('button', { name: 'Record the month' }).click();
      await expect(page.getByText(`The stock of ${label} is recorded.`)).toBeVisible();
    }
    await expect(row).toBeVisible();
    await expect(row).toContainText('less here');
    await row.getByRole('link', { name: label }).click();
    await expect(page.getByRole('heading', { name: label, level: 1 })).toBeVisible();
    const history = dataGrid(page, 'History');
    await expect(history.getByText('First record')).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('link', { name: 'Correct figures' }).click();
    await expect(page.getByRole('heading', { name: `Correct ${label}`, level: 1 })).toBeVisible();
    await (await hydrated(page.getByLabel('Closing stock value in Tally'))).fill('12,50,000.00');
    // A correction says why.
    await page.getByRole('button', { name: 'Save correction' }).click();
    await expect(page.getByText('Say why the figures are being corrected.')).toBeVisible();
    await page.getByLabel('Why it is being corrected').fill('Tally figure retyped');
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Save correction' }).click();
    await expect(page.getByText(`The stock of ${label} is corrected.`)).toBeVisible();

    await expect(rowOf(history, 'Tally figure retyped').first()).toContainText('₹12,50,000.00');
    await expect(rowOf(history, 'First record')).toContainText('₹12,45,000.50');
    await expect(
      page
        .getByRole('complementary', { name: 'The month in short' })
        .getByText('₹12,50,000.00', { exact: true }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    // The messages go first: how many still stand depends on how fast the journey went.
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0, { timeout: 30_000 });
    await snap(page, 'stock-valuation-month');
  });
});

test.describe('the month-end stock without finance.cost.read', () => {
  test.describe('as a General Manager', () => {
    test.use(signedInAs('gm'));

    test('shows the not-found screen', async ({ page }) => {
      await page.goto('/finance/stock-valuation');
      await expect(notFound(page)).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Tally work' })).toHaveCount(0);
    });
  });

  test.describe('as an Inventory Manager, who reads stock but not costs', () => {
    test.use(signedInAs('inventoryManager'));

    test('shows the not-found screen, even for a month', async ({ page }) => {
      await page.goto('/finance/stock-valuation?company=1&month=2026-01');
      await expect(notFound(page)).toBeVisible();
      await expect(page.getByText('In Tally')).toHaveCount(0);
    });
  });
});
