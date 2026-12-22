import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  rowOf,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { solidPng } from './support/png';

// F4's My expenses on the web (docs/03-roadmap-appendix/phase4.md §8.5, PRD FIN-07). The seed puts
// Accounts, the journeys' office person, on company 1's staff list (`e2e/setup/expenses.ts`): she
// starts a claim, is refused when she sends it for approval before its receipt is added, adds the
// receipt and sends it, then opens it to read it; a claim saved twice keeps the last change. Each run's amount is its own, so the claim is found by its total on a
// database earlier runs used.

test.describe('My expenses', () => {
  test.use(signedInAs('accounts'));

  test('an office person sends a claim for approval once every spend has its receipt', async ({
    page,
  }) => {
    const rupees = 100 + Math.floor(Math.random() * 800);
    const amount = `${String(rupees)}.50`;
    await page.goto('/expenses');
    await expect(page.getByRole('heading', { name: 'My expenses', level: 1 })).toBeVisible();
    // The page's title streams in after its content; axe needs it (document-title).
    await expect(page).toHaveTitle(/^My expenses · /);
    await expectNoAxeViolations(page);

    await (await hydrated(page.getByRole('button', { name: 'New claim' }))).click();
    await expect(page.getByRole('heading', { name: 'New expense claim' })).toBeVisible();
    // The day spent is today, so the picture masks it.
    await snap(page, 'expenses-new-claim', { mask: [page.getByLabel('Day spent')] });
    await page.getByLabel('What was it for?').selectOption('fuel');
    await page.getByLabel('Amount in rupees').fill(amount);
    await page.getByLabel('What you bought or paid for').fill('Diesel for the office generator');

    // Sent with no receipt: the claim is kept as a draft and the office refuses to send it.
    await page.getByRole('button', { name: 'Send for approval' }).click();
    await expect(
      page.getByText('Add a receipt photo for every line before you submit the claim.'),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    await page.locator('input[type="file"]').first().setInputFiles({
      name: 'Diesel bill.png',
      mimeType: 'image/png',
      buffer: solidPng(),
    });
    // The checks run in the app itself on this machine (no queue), then the uploader says so.
    await expect(page.getByText('Receipt added.')).toBeVisible({ timeout: 45_000 });
    await page.getByRole('button', { name: 'Send for approval' }).click();
    await expect(page.getByText('Claim sent for approval.')).toBeVisible();

    const grid = dataGrid(page, 'Your expense claims, newest first');
    const row = rowOf(grid, `₹${String(rupees)}.50`);
    await expect(row.getByText('Waiting for approval')).toBeVisible();
    await expectNoAxeViolations(page);

    // Sent, it still opens for its person: read, with its receipt, and nothing to change.
    const open = row.getByRole('button', { name: /^Open the claim started on / });
    await open.click();
    const heading = page.getByRole('heading', { name: /^Claim started on / });
    await expect(heading).toBeFocused();
    const spends = dataGrid(page, 'Spends on this claim');
    await expect(spends.getByText('Diesel for the office generator')).toBeVisible();
    await expect(
      spends.getByRole('button', { name: /^Open the receipt for Diesel for the office generator/ }),
    ).toBeVisible();
    await expect(page.getByLabel('Amount in rupees')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Copy to a new claim' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Back to your claims' }).click();
    await expect(open).toBeFocused();
  });

  test('a claim saved twice keeps the last change', async ({ page }) => {
    const rupees = 1000 + Math.floor(Math.random() * 8000);
    await page.goto('/expenses');
    await (await hydrated(page.getByRole('button', { name: 'New claim' }))).click();
    await expect(page.getByRole('heading', { name: 'New expense claim' })).toBeFocused();
    await page.getByLabel('What you bought or paid for').fill('Paper for the office printer');
    await page.getByLabel('Amount in rupees').fill('90');
    await page.getByRole('button', { name: 'Save for later' }).click();
    await expect(page.getByRole('heading', { name: 'Expense claim not sent yet' })).toBeVisible();
    await page.getByLabel('Amount in rupees').fill(String(rupees));
    const saved = page.getByText('Claim saved. You can finish it later.');
    await expect(saved).toHaveCount(0, { timeout: 30_000 });
    await page.getByRole('button', { name: 'Save for later' }).click();
    await expect(saved).toBeVisible();
    await page.getByRole('button', { name: 'Back to your claims' }).click();
    const grid = dataGrid(page, 'Your expense claims, newest first');
    await expect(rowOf(grid, `₹${rupees.toLocaleString('en-IN')}.00`)).toBeVisible();
  });
});
