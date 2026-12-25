import type { Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { DEALER_CREDIT_JOURNEY as j } from './dealer-credit-fixtures';
import { SNAPSHOT_COMPANY, SNAPSHOT_DEALER, seededUsers } from './support/users';

// Dealer credit (docs/03-roadmap-appendix/phase1.md §8.3): who needs a call, one dealer, and the
// limit and the dues Accounts enter. Every limit and figure is a test value for the journeys alone.

/** A day in India, `daysAgo` days before today, as DD-MM-YYYY, as the date fields take it. */
function dmy(daysAgo = 0): string {
  const at = new Date(Date.now() + 330 * 60_000 - daysAgo * 86_400_000);
  const [y, m, d] = at.toISOString().slice(0, 10).split('-');
  return `${d ?? ''}-${m ?? ''}-${y ?? ''}`;
}

const find = async (page: Page, dealer: string) => {
  await (await hydrated(page.getByRole('searchbox', { name: 'Find a dealer' }))).fill(dealer);
  await expect(page).toHaveURL(/[?&]q=/);
};

test.describe('as Accounts', () => {
  test.use(signedInAs('accounts'));

  test('finds a dealer, sets the limit, enters the dues, and sees who needs a call', async ({
    page,
  }) => {
    test.slow();
    const dealer = seededUsers().orders.creditDealers[projectName()];
    await page.goto('/dealer-credit');
    await expect(page.getByRole('heading', { name: 'Dealer credit', level: 1 })).toBeVisible();
    const views = page.getByRole('navigation', { name: 'Views of the dealers' });
    await expect(views.getByRole('link', { name: /^Needs attention/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expectNoAxeViolations(page);
    await views.getByRole('link', { name: /^All dealers/ }).click();
    await expect(page).toHaveURL(/view=all/);
    await find(page, dealer.name);
    await page.getByRole('link', { name: dealer.name }).filter({ visible: true }).click();

    await expect(page.getByRole('heading', { name: dealer.name, level: 1 })).toBeVisible();
    const used = page.getByRole('region', { name: 'How the limit is used' });
    // A second run finds the limit the first one set.
    await (
      await hydrated(page.getByRole('button', { name: /^(Set|Change) limit and days$/ }))
    ).click();
    const form = page.getByRole('dialog');
    await expect(
      form.getByRole('heading', { name: `Credit limit and days of ${dealer.name}` }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await form.getByLabel('Credit limit in rupees').fill('50,000');
    await form.getByLabel('Credit days').fill('30');
    await form.getByRole('button', { name: 'Save limit and days' }).click();
    await expect(page.getByText('Credit limit and days saved.')).toBeVisible();
    await expect(form).toBeHidden();

    // Dues over the limit, with an invoice 40 days old against 30 days to pay.
    await page.getByRole('button', { name: 'Enter dues' }).click();
    await expect(form.getByRole('heading', { name: `Dues of ${dealer.name}` })).toBeVisible();
    // A comma that groups no thousands is asked for again, never read as ten times the dues.
    await form.getByLabel('Owes, in rupees').fill('62500,5');
    await form.getByRole('button', { name: 'Save the dues' }).click();
    await expect(form.getByText('Write 62500.5, with a point.')).toBeVisible();
    await expect(form.getByLabel('Owes, in rupees')).toHaveValue('62500,5');
    await form.getByLabel('Owes, in rupees').fill('62,500');
    // What was typed is not lost without a question.
    await page.keyboard.press('Escape');
    const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
    await leave.getByRole('button', { name: 'Keep editing' }).click();
    await expect(form.getByLabel('Owes, in rupees')).toHaveValue('62,500');
    await form.getByLabel('On which day').fill(dmy());
    await form.getByLabel('Oldest unpaid invoice').fill('RCREF/SI/JOURNEY/0001');
    await form.getByLabel('Date of that invoice').fill(dmy(40));
    await form.getByRole('button', { name: 'Save the dues' }).click();
    await expect(page.getByText('Dues saved.')).toBeVisible();
    await expect(form).toBeHidden();
    await expect(used).toContainText('₹62,500.00 of ₹50,000.00');
    await expect(used).toContainText('Over the limit by ₹12,500.00');
    const invoice = page.getByRole('region', { name: 'Oldest unpaid invoice' });
    await expect(invoice).toContainText('RCREF/SI/JOURNEY/0001');
    await expect(invoice).toContainText('40 days');
    await expect(invoice).toContainText('10 days');
    const earlier = page.getByRole('region', { name: 'Earlier figures' });
    await expect(earlier).toContainText('Limit ₹50,000.00, 30 days to pay');
    await expect(earlier).toContainText(`Owed ₹62,500.00 on ${dmy()}`);
    await expect(earlier).toContainText(
      `Oldest unpaid invoice RCREF/SI/JOURNEY/0001, dated ${dmy(40)}`,
    );
    await expectNoAxeViolations(page);

    // The dealer needs a call now, until the dues that came in are entered in the list itself.
    await page.getByRole('link', { name: 'Dealer credit' }).first().click();
    await find(page, dealer.name);
    const row = rowOf(dataGrid(page, 'Dealers'), dealer.name);
    await expect(row).toContainText('Over the limit');
    await expect(row).toContainText('Over by ₹12,500.00');
    await expectNoAxeViolations(page);
    await (
      await hydrated(row.getByRole('button', { name: `Enter dues of ${dealer.name}` }))
    ).click();
    await form.getByLabel('Owes, in rupees').fill('12,500');
    await form.getByLabel('On which day').fill(dmy());
    await form.getByRole('button', { name: 'Save the dues' }).click();
    await expect(form).toBeHidden();
    // It stays where it was, as it stands now, and is gone when the view is opened again.
    await expect(row).toContainText('Within the limit');
    await expect(row).toContainText('₹37,500.00');
    await page.reload();
    await expect(page.getByText('No dealer matches.', { exact: false })).toBeVisible();
  });
});

// The pictures: the snapshot company's one dealer and RCREF's two, which only the seed makes.
test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('reads the dealers of one company by its address, then of all, and one of them', async ({
    page,
  }) => {
    test.slow();
    await page.goto(`/dealer-credit?company=${String(SNAPSHOT_COMPANY.entityId)}&view=all`);
    await showCompany(page, 'All companies');
    await page.goto(`/dealer-credit?company=${String(SNAPSHOT_COMPANY.entityId)}&view=all`);
    await expect(page.getByText(`Only ${SNAPSHOT_COMPANY.name} is shown`)).toBeVisible();
    const row = rowOf(dataGrid(page, 'Dealers'), SNAPSHOT_DEALER);
    await expect(row).toContainText(SNAPSHOT_COMPANY.name);
    await expect(row).toContainText('₹1,55,000.00');
    await expectNoAxeViolations(page);
    await snap(page, 'dealer-credit');

    await row.getByRole('link', { name: SNAPSHOT_DEALER }).click();
    await expect(page.getByRole('heading', { name: SNAPSHOT_DEALER, level: 1 })).toBeVisible();
    await expect(page.getByText('₹1,55,000.00 is left.')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'dealer-credit-dealer');
    await (await hydrated(page.getByRole('button', { name: /^Actions for/ }))).click();
    await page.getByRole('menuitem', { name: 'Open the customer' }).click();
    await expect(page).toHaveURL(/\/customers\//);

    await page.goto(`/dealer-credit?company=${String(SNAPSHOT_COMPANY.entityId)}&view=all`);
    await page.getByRole('link', { name: 'Show all companies' }).click();
    await expect(page).toHaveURL(/\/dealer-credit\?view=all$/);
    await expect(
      dataGrid(page, 'Dealers').getByText('Shakti Motor Pumps', { exact: false }).first(),
    ).toBeVisible();
  });
});

test.describe('as an Executive, with dealers who need a call', () => {
  test.use(signedInAs('executive'));

  test('reads who is over the limit with an order held, and who owes with no limit', async ({
    page,
  }) => {
    test.slow();
    await page.goto('/dealer-credit');
    await showCompany(page, SNAPSHOT_COMPANY.name);
    await expect(dataGrid(page, 'Dealers')).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'dealer-credit-nobody');

    await showCompany(page, j.company.name);
    const dealers = dataGrid(page, 'Dealers');
    const held = rowOf(dealers, j.held.name);
    await expect(held).toContainText('Over by ₹12,500.00');
    await expect(rowOf(dealers, j.noLimit.name)).toContainText('No limit yet');
    await expectNoAxeViolations(page);
    await snap(page, 'dealer-credit-attention');

    await held.getByRole('link', { name: j.held.name }).click();
    await expect(page.getByRole('heading', { name: j.held.name, level: 1 })).toBeVisible();
    await expect(page.getByText(`Order ${j.held.order.soNo} for ₹24,000.00 is held`)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open the order' })).toHaveAttribute(
      'href',
      `/orders/${String(j.company.entityId)}/${j.held.order.id}`,
    );
    await expectNoAxeViolations(page);
    await snap(page, 'dealer-credit-held');

    await page.goto(`/dealer-credit/${String(j.company.entityId)}/${j.noLimit.accountId}`);
    await expect(page.getByRole('region', { name: 'How the limit is used' })).toContainText(
      'No limit is set',
    );
    await expectNoAxeViolations(page);
    await snap(page, 'dealer-credit-no-limit');
  });
});

test.describe('as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('finds neither the dealers nor one of them', async ({ page }) => {
    const { snapshotDealerId, creditDealers } = seededUsers().orders;
    for (const address of [
      '/dealer-credit',
      `/dealer-credit/1/${creditDealers[projectName()].accountId}`,
      `/dealer-credit/${String(SNAPSHOT_COMPANY.entityId)}/${snapshotDealerId}`,
    ]) {
      await page.goto(address);
      await expect(
        page.getByRole('heading', { name: "We couldn't find this screen" }),
      ).toBeVisible();
    }
  });
});
