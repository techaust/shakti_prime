import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { expectDocumentWithinBudget } from './support/document-weight';
import { FULL_LEADS, SNAPSHOT_LEADS } from './support/users';

/** A mobile number no earlier run used, typed the way a caller types it. */
function freshMobile(): string {
  const digits = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

const ROLES = [
  { role: 'teleCaller', title: 'a tele-caller' },
  { role: 'teamLead', title: 'a sales team lead' },
] as const;

for (const { role, title } of ROLES) {
  test.describe(`leads as ${title}`, () => {
    test.use(signedInAs(role));

    test('opens the leads list', async ({ page }) => {
      await page.goto('/leads');
      await expect(page.getByRole('heading', { name: 'Leads', level: 1 })).toBeVisible();
      // The journeys add leads on every run, so the seeded one may be past the first page; the
      // snapshot company's list below checks named rows.
      await expect(dataGrid(page, 'Leads')).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test('opens the leads board', async ({ page }) => {
      await page.goto('/leads');
      await page.getByRole('link', { name: 'Board' }).click();
      await expect(page).toHaveURL(/\/leads\/board/);
      await expect(page.getByRole('heading', { name: 'Leads', level: 1 })).toBeVisible();
      await expectNoAxeViolations(page);
    });

    test('adds a lead', async ({ page }) => {
      await page.goto('/leads/new');
      await expect(page.getByRole('heading', { name: 'Add a lead', level: 1 })).toBeVisible();
      await expectNoAxeViolations(page);
      await snap(page, `leads-new-${role}`);
      const name = `Mohan Lal ${String(Date.now()).slice(-5)}`;
      await page.getByLabel('Customer name').fill(name);
      await page.getByLabel('Mobile number').fill(freshMobile());
      // A person in more than one company chooses it first; its lines of business follow.
      const company = page.getByLabel('Company', { exact: true });
      if (await company.isVisible()) await company.selectOption({ label: 'Shakti Supreme' });
      await page.getByLabel('Line of business').selectOption({ index: 1 });
      await page.getByLabel('Type of customer').selectOption({ label: 'Farm' });
      await page.getByRole('button', { name: 'Save lead' }).click();
      await expect(page.getByText(`Lead saved for ${name}.`)).toBeVisible();
    });
  });
}

// The caller of this check holds one lead more than a page (users.ts), so the list is weighed as
// full as it gets, on the first run as on the tenth.
test.describe('a full page of leads', () => {
  test.use(signedInAs('fullListCaller'));

  test('sends only what its screen shows, within its weight (WEB-1)', async ({ page }) => {
    await page.goto('/leads');
    const grid = dataGrid(page, 'Leads');
    await expect(grid.getByRole('link', { name: /^Weighed / })).toHaveCount(FULL_LEADS.perPage);
    await expect(page.getByRole('button', { name: 'Load more' })).toBeVisible();
    await expectDocumentWithinBudget(page, '/leads');
  });
});

test.describe('the lead screens as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('a mobile number the server refuses is read out and focused (WEB-2)', async ({ page }) => {
    await page.goto('/leads/new');
    await expect(page.getByRole('heading', { name: 'Add a lead', level: 1 })).toBeVisible();
    await page.getByLabel('Customer name').fill(`Mohan Lal ${String(Date.now()).slice(-5)}`);
    // Too short for a mobile number: the form sends it as typed and the server refuses it.
    await page.getByLabel('Mobile number').fill('12345');
    const company = page.getByLabel('Company', { exact: true });
    if (await company.isVisible()) await company.selectOption({ label: 'Shakti Supreme' });
    await page.getByLabel('Line of business').selectOption({ index: 1 });
    await page.getByLabel('Type of customer').selectOption({ label: 'Farm' });
    const save = page.getByRole('button', { name: 'Save lead' });
    await save.click();
    const mobile = page.getByLabel('Mobile number');
    await expect(mobile).toBeFocused();
    await expect(mobile).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible();
    await expectNoAxeViolations(page);
    // A further try with the same mistake is read out and focused again.
    await save.focus();
    await save.click();
    await expect(mobile).toBeFocused();
  });

  test('a list nobody chose from says what to choose, on both forms', async ({ page }) => {
    const name = `Nand Lal ${String(Date.now()).slice(-5)}`;
    const fill = async () => {
      await page.getByLabel('Customer name').fill(name);
      await page.getByLabel('Mobile number').fill('98765 40177');
      const company = page.getByLabel('Company', { exact: true });
      if (await company.isVisible()) await company.selectOption({ label: 'Shakti Supreme' });
    };
    const general = page.getByText('Some details are missing or incorrect', { exact: false });

    await page.goto('/leads/new');
    await hydrated(page.getByLabel('Customer name'));
    await fill();
    await page.getByLabel('Village or town').fill('Bagru');
    const save = page.getByRole('button', { name: 'Save lead' });
    // One after another, in the order the answer names them.
    for (const { list, says, choose } of [
      { list: 'Line of business', says: 'Choose the line of business.', choose: 'Farmer Pumps' },
      { list: 'Type of customer', says: 'Choose the type of customer.', choose: 'Farm' },
      { list: 'Kind of site', says: 'Choose the kind of site.', choose: undefined },
    ]) {
      await save.click();
      await expect(page.getByRole('alert').filter({ hasText: says })).toBeVisible();
      await expect(page.getByLabel(list)).toBeFocused();
      await expect(general).toHaveCount(0);
      if (choose !== undefined) await page.getByLabel(list).selectOption({ label: choose });
    }
    await expectNoAxeViolations(page);

    await page.goto('/leads/walk-in');
    await hydrated(page.getByLabel('Customer name'));
    await fill();
    await page.getByRole('button', { name: 'Save walk-in' }).click();
    await expect(
      page.getByRole('alert').filter({ hasText: 'Choose what the customer is interested in.' }),
    ).toBeVisible();
    await expect(page.getByLabel('Interested in')).toBeFocused();
    await expect(general).toHaveCount(0);
  });
});

// The screenshots of the list and the board: the snapshot caller's leads, which only the seed
// writes (users.ts), so every run shows the same rows and only times are masked.
test.describe('the leads of the snapshot company', () => {
  test.use(signedInAs('snapshotCaller'));

  test('the list shows every lead with its details', async ({ page }) => {
    await page.goto('/leads');
    const grid = dataGrid(page, 'Leads');
    for (const lead of SNAPSHOT_LEADS)
      await expect(grid.getByText(lead.name).first()).toBeVisible();
    await snap(page, 'leads-list');
  });

  test('the board shows every lead at its stage', async ({ page }) => {
    await page.goto('/leads/board?pipeline=farmer_pumps');
    for (const lead of SNAPSHOT_LEADS) {
      await expect(page.getByText(lead.name).first()).toBeVisible();
    }
    await expectNoAxeViolations(page);
    await snap(page, 'leads-board');
    // No quote of this lead is accepted and none of its orders confirmed, so it cannot be won yet.
    const [lead] = SNAPSHOT_LEADS;
    await page
      .getByRole('button', { name: new RegExp(lead.name) })
      .first()
      .click();
    await expect(page.getByRole('menuitem', { name: 'Mark as lost' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Mark as won' })).toHaveCount(0);
  });
});
