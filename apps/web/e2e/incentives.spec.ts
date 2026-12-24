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
import { seededUsers, type ProjectName } from './support/users';

// HR3 incentives (docs/03-roadmap-appendix/phase5.md §8.3). The seed gives company 1 an incentive
// rule for the Lead Converter's role on orders, released on payment, and per project a closed
// month of 2025 with two of her orders: one waiting for its payment, one paid in full by a Tally
// receipt Accounts linked through TC3's own command, so its part is released
// (`e2e/setup/incentives.ts`). HR publishes a rule of its own for another role, then reads her
// statement; she reads her own and no one else's.

/** The month's name as the screens show it. */
const MONTH_LABELS: Record<string, string> = {
  '2025-06': 'June 2025',
  '2025-07': 'July 2025',
  '2025-08': 'August 2025',
};

/** Each project publishes for a role of its own, so no two publish the same rule at once. */
const RULE_ROLES: Record<ProjectName, string> = {
  'desktop-light': 'Tele-Caller (Cold Calling)',
  'desktop-dark': 'Store Manager',
  phone: 'Field Engineer',
};

test.describe('as HR, incentive rules and statements', () => {
  test.use(signedInAs('hrAdmin'));

  test('publishes an orders rule released on payment', async ({ page }) => {
    const { entityId } = seededUsers().incentives;
    const role = RULE_ROLES[projectName()];
    await page.goto(`/hr/incentive-rules?company=${String(entityId)}`);
    await expect(page.getByRole('heading', { name: 'Incentive rules', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);

    await (await hydrated(page.getByRole('button', { name: 'New rule' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Publish a rule' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Role').selectOption({ label: role });
    await dialog.getByLabel('Counts').selectOption({ label: 'Orders' });
    await dialog
      .getByLabel('How slabs pay')
      .selectOption({ label: 'Each slab pays the units inside it' });
    await dialog.getByLabel('Released').selectOption({ label: 'When the order is paid in full' });
    await dialog.getByLabel('From % of target').fill('80');
    await dialog.getByLabel('Rupees each').fill('500');
    await expectNoAxeViolations(page);
    // The month and year start at the current month in India, so the picture masks them.
    await snap(page, 'incentive-rule-publish', {
      element: dialog,
      mask: [
        dialog.getByLabel('From month', { exact: true }),
        dialog.getByLabel('Year', { exact: true }),
      ],
    });
    await dialog.getByRole('button', { name: 'Publish' }).click();
    await expect(page.getByText('Rule published.')).toBeVisible();

    const row = rowOf(dataGrid(page, "The company's incentive rules, newest first"), role).first();
    await expect(row).toContainText('Each slab pays the units inside it');
    await expect(row).toContainText('When the order is paid in full');
    await expect(row).toContainText('From 80 %: ₹500.00 each');
    await expectNoAxeViolations(page);
  });

  test("reads the Lead Converter's statement: one order waiting, one released", async ({
    page,
  }) => {
    const { entityId, converterId, months } = seededUsers().incentives;
    const seed = months[projectName()];
    const label = MONTH_LABELS[seed.month] ?? seed.month;
    await page.goto(`/hr/incentives?company=${String(entityId)}&month=${seed.month}`);
    await expect(page.getByRole('heading', { name: 'Incentives', level: 1 })).toBeVisible();
    // Found by name, however many others the suites have given incentives in the month.
    await (
      await hydrated(page.getByRole('searchbox', { name: 'Find a person' }))
    ).fill('Kishan Verma');
    const payees = dataGrid(page, `Staff in ${label}`);
    const row = rowOf(payees, 'Kishan Verma');
    await expect(row).toContainText('₹1,000.00');
    await expect(row).toContainText('1 order to be paid');
    await expect(rowOf(payees, '₹')).toHaveCount(1);
    await expectNoAxeViolations(page);
    // One person's row, apart from the month's figures, which other journeys and suites move.
    await snap(page, 'incentive-month-hr', { element: row });

    await row.getByRole('link', { name: 'Kishan Verma' }).click();
    await expect(page).toHaveURL(new RegExp(`payee=person(:|%3A)${converterId}`));
    await expect(page.getByRole('heading', { name: 'Kishan Verma', level: 1 })).toBeVisible();
    await expect(page.getByText('at ₹500.00 for each order. Earned ₹1,000.00.')).toBeVisible();
    await expect(page.getByText('₹500.00 is released.')).toBeVisible();
    await expect(page.getByText('for 1 order to be paid in full')).toBeVisible();
    const waits = page.getByRole('region', { name: 'What still waits' });
    await expect(waits).toContainText(seed.waitingSoNo);
    await expect(waits).not.toContainText(seed.paidSoNo);
    await (await hydrated(page.getByText('Every line', { exact: true }))).click();
    const lines = dataGrid(page, `What each result earned in ${label}`);
    await expect(rowOf(lines, seed.waitingSoNo)).toContainText('Not yet');
    await expect(rowOf(lines, seed.paidSoNo).getByText('₹500.00')).toHaveCount(3);
    await expectNoAxeViolations(page);
    await snap(page, 'incentive-statement-hr');

    // The way back leads to everybody of the month.
    await page.getByRole('main').getByRole('link', { name: 'Incentives', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Incentives', level: 1 })).toBeVisible();
    await expect(payees).toBeVisible();
  });
});

test.describe('as HR on a phone, a month that waits', () => {
  test.use(signedInAs('hrAdmin'));

  test('Confirm the month has the bar, and the file is under More', async ({ page }) => {
    test.skip(projectName() !== 'phone', 'the bar at the foot is a phone’s');
    const { entityId, months } = seededUsers().incentives;
    const { month } = months.phone;
    await page.goto(`/hr/incentives?company=${String(entityId)}&month=${month}`);
    const confirm = await hydrated(page.getByRole('button', { name: 'Confirm the month' }));
    const more = page.getByRole('button', { name: 'More about incentives' });
    await expect(page.getByRole('button', { name: 'Download file' })).toHaveCount(0);
    // Two buttons of one height, neither over the bar's edge.
    const [one, other] = [await confirm.boundingBox(), await more.boundingBox()];
    expect(one?.height).toBe(other?.height);
    await more.click();
    await expect(page.getByRole('menuitem', { name: 'Incentive rules' })).toBeVisible();
    const file = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: 'Download file' }).click();
    expect((await file).suggestedFilename()).toMatch(/\.csv$/);
    await expectNoAxeViolations(page);
  });
});

test.describe('as the Lead Converter, her own statement', () => {
  test.use(signedInAs('converter'));

  test('sees her own statement and no one else’s', async ({ page }) => {
    const { entityId, months } = seededUsers().incentives;
    const seed = months[projectName()];
    const label = MONTH_LABELS[seed.month] ?? seed.month;
    // The address of before leads to her own month under My work, whoever else it names.
    await page.goto(
      `/hr/incentives?company=${String(entityId)}&month=${seed.month}&payee=partner:01990000-0000-7000-8000-00000000e399`,
    );
    await expect(page).toHaveURL(/\/my-work\/incentives\?month=/);
    await expect(page.getByRole('heading', { name: 'My work', level: 1 })).toBeVisible();
    await expect(page.getByText(label, { exact: true })).toBeVisible();
    const lines = dataGrid(page, `What each result earned in ${label}`);
    await expect(rowOf(lines, seed.waitingSoNo)).toContainText('Not yet');
    await expect(rowOf(lines, seed.waitingSoNo)).toContainText(
      'Released once the order is paid in full.',
    );
    await expect(rowOf(lines, seed.paidSoNo).getByText('₹500.00')).toHaveCount(3);
    await expect(page.getByText('Referral commission')).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'incentive-statement-own');
    // The tab stands with her other pages, now that the ledger holds a line of hers.
    await page.goto('/my-work');
    await expect(
      page
        .getByRole('navigation', { name: 'Pages of your own work' })
        .getByRole('link', { name: 'Incentives' }),
    ).toBeVisible();

    // The rules are HR's alone.
    await page.goto(`/hr/incentive-rules?company=${String(entityId)}`);
    await expect(page.getByRole('heading', { name: 'Incentive rules', level: 1 })).toHaveCount(0);
  });
});
