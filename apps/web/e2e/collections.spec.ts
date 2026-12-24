import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { COLLECTIONS_CUSTOMERS, seededUsers } from './support/users';
import { openCompany } from './support/settings';

// FN3 collections (docs/03-roadmap-appendix/phase5.md §7.2, PRD FIN-04). The seed maps company
// 1's payment-due update to a plain template, gives each project a customer with a WhatsApp chat
// and a consent and an order of theirs whose advance is due today, and runs the reminder job twice
// on its clock, recording how many reminders each run queued (`e2e/setup/collections.ts`).

/** Payments due by age, for company 1, filtered as asked. */
async function openAgeing(page: Page, kind = 'all'): Promise<void> {
  await page.goto(`/finance/ageing?company=1&kind=${kind}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Payments due by age' })).toBeVisible();
}

test.describe('as Accounts, payments due by age', () => {
  test.use(signedInAs('accounts'));

  test('shows the customer’s advance in its first bucket and downloads the view', async ({
    page,
  }) => {
    const customer = COLLECTIONS_CUSTOMERS[projectName()];
    await openAgeing(page, 'customer');
    const grid = dataGrid(page, 'Payments due by customer and age');
    await expect(grid).toBeVisible();
    // The advance fell due today: half of the order's ₹27,889, in "0 to 30 days".
    const row = grid
      .getByRole('row', { name: new RegExp(customer.name) })
      .or(grid.getByRole('listitem').filter({ hasText: customer.name }));
    await expect(row).toBeVisible();
    await expect(row.getByText('₹13,945.00').first()).toBeVisible();
    await expect(page.getByLabel('Whose payments', { exact: true })).toHaveValue('customer');
    await expectNoAxeViolations(page);
    await snap(page, 'collections-ageing', {
      // Other journeys' orders join the rows as the run goes on; the day moves with the clock.
      mask: [
        grid,
        page.getByLabel('All customers', { exact: true }),
        page.getByText(/^Amounts still due on/),
      ],
    });

    const download = page.waitForEvent('download');
    await (await hydrated(page.getByRole('button', { name: 'Download file' }))).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^payments-due-\d{2}-\d{2}-\d{4}\.csv$/);
    const path = await file.path();
    const text = await readFile(path, 'utf8');
    expect(text.split('\r\n')[0]).toBe(
      'Customer,Kind,0 to 30 days,31 to 60 days,61 to 90 days,Over 90 days,Total due',
    );
    expect(text).toContain(`${customer.name},Customer,13945.00,`);
    await expect(page.getByText('The file is in your downloads.')).toBeVisible();
  });

  test('shows dealers alone when asked', async ({ page }) => {
    await openAgeing(page);
    await page.getByLabel('Whose payments', { exact: true }).selectOption({ label: 'Dealers' });
    await page.getByRole('button', { name: 'Show', exact: true }).click();
    await expect(page).toHaveURL(/kind=dealer/);
    const grid = dataGrid(page, 'Payments due by customer and age');
    await expect(grid.getByText(COLLECTIONS_CUSTOMERS[projectName()].name)).toHaveCount(0);
    await expect(grid.getByText('Dealer', { exact: true }).first()).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('as Accounts, an order’s payment reminders', () => {
  test.use(signedInAs('accounts'));

  test('shows the one reminder the job sent on the due date, and none from its second run', async ({
    page,
  }) => {
    const { entityId, orders } = seededUsers().collections;
    const order = orders[projectName()];
    // The reminder job, run twice by the seed on its clock: one reminder, then none.
    expect(order.firstRun).toBe(1);
    expect(order.secondRun).toBe(0);
    await page.goto(`/orders/${String(entityId)}/${order.orderId}`);
    await expect(page.getByRole('heading', { level: 1, name: order.soNo })).toBeVisible();
    const section = page.getByRole('region', { name: 'Payment reminders', exact: true });
    await expect(section).toBeVisible();
    const reminders = dataGrid(page, 'Payment reminders queued on WhatsApp');
    await expect(reminders.getByText('On the due date')).toHaveCount(1);
    await expect(reminders.getByText('Advance')).toBeVisible();
    await expect(reminders.getByText('₹13,945.00')).toBeVisible();
    await expect(reminders.getByText('Not included')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'collections-order-reminders', {
      element: section,
      // The day the seed ran.
      mask: [section.getByText(/^\d{2}-\d{2}-\d{4}$/)],
    });
  });
});

test.describe('as an Executive, a company’s UPI ID', () => {
  test.use(signedInAs('executive'));

  test('refuses a UPI ID that is not one, and keeps the one saved', async ({ page }) => {
    // RCREF, whose details no picture and no other journey reads; nothing is saved here.
    await openCompany(page, 'RCREF');
    const payments = page.getByRole('region', { name: 'Payments' });
    await page.getByRole('link', { name: 'Edit details' }).click();
    const upi = await hydrated(page.getByLabel('UPI ID', { exact: true }));
    await expect(
      page.getByText('The UPI ID customers pay to: letters or numbers, then @ and the bank', {
        exact: false,
      }),
    ).toBeVisible();
    const saved = await upi.inputValue();
    await upi.fill('rcref payments');
    await expect(page.getByText('1 change not saved').filter({ visible: true })).toBeVisible();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(
      page.getByText('Some details are missing or incorrect. Please check and try again.'),
    ).toBeVisible();
    await expect(upi).toHaveAttribute('aria-invalid', 'true');
    await expectNoAxeViolations(page);
    // Cancel asks first, since what was typed is not saved.
    await page.getByRole('link', { name: 'Cancel' }).click();
    await page
      .getByRole('dialog', { name: 'Leave without saving?' })
      .getByRole('button', { name: 'Leave', exact: true })
      .click();
    await expect(payments.getByText(saved === '' ? 'Not added' : saved)).toBeVisible();
  });
});
