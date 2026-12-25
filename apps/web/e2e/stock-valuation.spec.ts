import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  test,
} from './support/fixtures';
import type { Page } from '@playwright/test';
import { savedMessagesGone, snap } from './support/snap';
import type { ProjectName } from './support/users';

// FN4 stock valuation reconciliation (docs/03-roadmap-appendix/phase5.md §7.3): Accounts of
// company 1 record a month's stock check (Tally's closing stock beside the stock value in Shakti
// Prime at the month's close) and correct it as a new version with a reason, which keeps the
// first figures in the history; a General Manager and an Inventory Manager, neither holding
// finance.cost.read, are shown the not-found screen. Each project checks a month of 2026 of its
// own, so the three never record the same month; the figures are test values, never a client's.

const MONTHS: Record<ProjectName, { value: string; name: string }> = {
  'desktop-light': { value: '1', name: 'January' },
  'desktop-dark': { value: '2', name: 'February' },
  phone: { value: '3', name: 'March' },
};

const notFound = (page: Page) =>
  page
    .getByRole('heading', { name: 'We couldn’t find this screen' })
    .or(page.getByRole('heading', { name: "We couldn't find this screen" }));

test.describe('the month-end stock check as Accounts', () => {
  test.use(signedInAs('accounts'));

  test('records a month and corrects it, keeping the first figures', async ({ page }) => {
    const month = MONTHS[projectName()];
    const label = `${month.name} 2026`;
    await page.goto('/finance/stock-valuation');
    await expect(
      page.getByRole('heading', { name: 'Month-end stock check', level: 1 }),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    const months = dataGrid(page, 'Months checked against Tally, newest first');
    // A fresh database has none; a run again on the same one opens the month it recorded before.
    if ((await months.getByRole('link', { name: label }).count()) === 0) {
      // The form as it opens. Its month and year start at last month, so they are masked; the grid
      // is left out, since the other projects record their months beside this one.
      const form = page.getByRole('region', { name: 'Record a month' });
      await snap(page, 'stock-valuation-record', {
        element: form,
        mask: [form.getByLabel('Month', { exact: true }), form.getByLabel('Year', { exact: true })],
      });
      await (await hydrated(page.getByLabel('Month', { exact: true }))).selectOption(month.value);
      await page.getByLabel('Year', { exact: true }).selectOption('2026');
      await page.getByLabel('Tally closing stock value').fill('12,45,000.50');
      await page.getByLabel('Note').fill('Checked against the stock summary');
      await page.getByRole('button', { name: 'Record check' }).click();
      await expect(page.getByText(`The stock check for ${label} is recorded.`)).toBeVisible();
    } else {
      await months.getByRole('link', { name: label }).click();
    }
    const panel = page.getByRole('region', { name: label });
    await expect(panel).toBeVisible();
    await expect(panel.getByText('Version 1', { exact: true })).toBeVisible();
    await expect(months.getByRole('link', { name: label })).toBeVisible();

    await (await hydrated(panel.getByRole('button', { name: 'Correct figures' }))).click();
    const dialog = page.getByRole('dialog', { name: `Correct ${label}` });
    await expect(dialog).toBeVisible();
    await expectNoAxeViolations(page);
    await dialog.getByLabel('Tally closing stock value').fill('12,50,000.00');
    await dialog.getByLabel('Why it is being corrected').fill('Tally figure retyped');
    await dialog.getByRole('button', { name: 'Save correction' }).click();
    await expect(page.getByText(`The stock check for ${label} is corrected.`)).toBeVisible();
    await expect(dialog).toHaveCount(0);

    const history = panel.getByRole('list', { name: 'History' });
    await expect(history.getByText('Why it was corrected: Tally figure retyped')).toBeVisible();
    await expect(history.getByText('Version 1', { exact: true })).toBeVisible();
    // The current figures and version 2's line of the history both show the corrected figure.
    await expect(
      panel.getByRole('definition').getByText('₹12,50,000.00', { exact: true }),
    ).toBeVisible();
    await expect(history.getByText('₹12,50,000.00', { exact: true })).toBeVisible();
    await expectNoAxeViolations(page);
    await savedMessagesGone(page);
    await snap(page, 'stock-valuation-month', { element: panel });
  });
});

test.describe('the month-end stock check without finance.cost.read', () => {
  test.describe('as a General Manager', () => {
    test.use(signedInAs('gm'));

    test('shows the not-found screen', async ({ page }) => {
      await page.goto('/finance/stock-valuation');
      await expect(notFound(page)).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Month-end stock check' })).toHaveCount(0);
    });
  });

  test.describe('as an Inventory Manager, who reads stock but not costs', () => {
    test.use(signedInAs('inventoryManager'));

    test('shows the not-found screen, even for a month', async ({ page }) => {
      await page.goto('/finance/stock-valuation?company=1&month=2026-01');
      await expect(notFound(page)).toBeVisible();
      await expect(page.getByText('Tally closing stock')).toHaveCount(0);
    });
  });
});
