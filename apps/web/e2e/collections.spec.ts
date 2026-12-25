import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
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
import { numberOnPage } from './support/sales';
import { COLLECTIONS_CUSTOMERS, seededUsers } from './support/users';
import { openCompany } from './support/settings';

// FN3 collections (docs/03-roadmap-appendix/phase5.md §7.2, PRD FIN-04). The seed maps company
// 1's payment-due update to a plain template, gives each project a customer with a WhatsApp chat
// and a consent and an order of theirs whose advance is due today, and runs the reminder job twice
// on its clock, recording how many reminders each run queued (`e2e/setup/collections.ts`).

const ME = () => COLLECTIONS_CUSTOMERS[projectName()];

/** Payments due of company 1, everyone who owes, with what else the address asks for. */
async function openPaymentsDue(page: Page, query = ''): Promise<Locator> {
  await page.goto(`/finance/ageing?company=1&view=all${query}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Payments due' })).toBeVisible();
  return dataGrid(page, 'Everyone who owes');
}

/**
 * What other journeys' orders and the clock move: the company's sums, the records that wait
 * to be matched, the chart, and the tabs, whole, since a count of one figure more moves the tabs
 * after it.
 */
const moving = (page: Page) => [
  page.getByText(/is past its day/),
  page.getByText(/ from Tally waits? to be matched$/),
  page.getByRole('figure'),
  page.getByRole('navigation', { name: 'Payments due by how late they are' }),
  page.getByText(/^Last on /),
];

test.describe('as Accounts, payments due', () => {
  test.use(signedInAs('accounts'));

  test('finds a customer who owes, opens what is owed and comes back to the same list', async ({
    page,
  }) => {
    const customer = ME();
    const list = await openPaymentsDue(page);
    await (
      await hydrated(page.getByRole('searchbox', { name: 'Customer, village or order' }))
    ).fill(customer.name.slice(0, 9));
    await expect(page).toHaveURL(/[?&]q=/);
    const row = rowOf(list, customer.name);
    await expect(row).toBeVisible();
    // The advance fell due today, half of the order's ₹27,889: owed, and not late.
    await expect(row).toContainText('₹13,945.00');
    await expect(row).toContainText('Not late yet');
    await expect(row).toContainText(customer.soNo);
    await expect(row).toContainText('Last on ');
    await expectNoAxeViolations(page);
    await snap(page, 'payments-due', { mask: moving(page) });

    await row.getByRole('link', { name: customer.name, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: customer.name })).toBeVisible();
    await expect(
      page.getByText('Owes ₹13,945.00 to Shakti Supreme.', { exact: false }),
    ).toBeVisible();
    await expect(page.getByText('A reminder may still go on WhatsApp')).toBeVisible();
    const payments = dataGrid(page, 'Payments this customer still owes, oldest first');
    await expect(rowOf(payments, 'Advance')).toContainText('₹13,945.00');
    const reminders = dataGrid(page, 'Reminders sent for the payments still owed, newest first');
    await expect(rowOf(reminders, `On the due day, ${customer.soNo}`)).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'payments-due-customer');

    await page.getByRole('main').getByRole('link', { name: 'Payments due', exact: true }).click();
    await expect(page).toHaveURL(/view=all/);
    await expect(row).toBeVisible();
    await expect(page.getByRole('searchbox')).toHaveValue(customer.name.slice(0, 9));
  });

  test('downloads the list', async ({ page }) => {
    const customer = ME();
    await openPaymentsDue(page, '&kind=customer');
    const download = page.waitForEvent('download');
    await (await hydrated(page.getByRole('button', { name: 'Download the full list' }))).click();
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/^payments-due-\d{2}-\d{2}-\d{4}\.csv$/);
    const text = await readFile(await file.path(), 'utf8');
    expect(text.split('\r\n')[0]).toBe(
      'Customer,Kind,0 to 30 days,31 to 60 days,61 to 90 days,Over 90 days,Total due',
    );
    expect(text).toContain(`${customer.name},Customer,13945.00,`);
    await expect(page.getByText('The file is in your downloads.')).toBeVisible();
  });

  test('shows dealers alone when asked, and says when nobody matches', async ({ page }) => {
    const list = await openPaymentsDue(page);
    await (
      await hydrated(page.getByLabel('Whose payments', { exact: true }))
    ).selectOption({ label: 'Dealers' });
    await expect(page).toHaveURL(/kind=dealer/);
    await expect(rowOf(list, ME().name)).toHaveCount(0);
    await expect(list.getByText('Dealer', { exact: true }).first()).toBeVisible();
    await expectNoAxeViolations(page);

    await page.getByRole('searchbox').fill('nobody of this name');
    await expect(page.getByText('Nobody who owes matches “nobody of this name”')).toBeVisible();
    await page.getByRole('link', { name: 'Show all who owe' }).click();
    await expect(list).toBeVisible();
    await expect(page.getByRole('searchbox')).toHaveValue('');
  });
});

test.describe('as a Lead Converter, payments due', () => {
  test.use(signedInAs('converter'));

  test('shows what the customers of her own orders owe, with no download', async ({ page }) => {
    const customer = ME();
    const list = await openPaymentsDue(page);
    await expect(rowOf(list, customer.name)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Download the full list' })).toHaveCount(0);
    // The records waiting in Tally are Accounts' work.
    await expect(page.getByRole('link', { name: 'Open Tally work' })).toHaveCount(0);
    await expect(
      rowOf(list, customer.name).getByRole('link', { name: `Call ${customer.name}` }),
    ).toHaveAttribute('href', `tel:+91${customer.phone}`);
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
    await page.goto(`/orders/${String(entityId)}/${order.orderId}?view=payments`);
    expect(await numberOnPage(page, 'order')).toBe(order.soNo);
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
      page.getByText('Check the UPI ID. It is written like name@bank, with no spaces.'),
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
