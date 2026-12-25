import type { Page } from '@playwright/test';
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
import { chooseFromMore, companyTab, openCompany } from './support/settings';
import { SNAPSHOT_COMPANY } from './support/users';

// Settings › Companies (docs/runs/phase7/vs-settings.md, points 1 and 2): the list says which
// company cannot print a whole quote, and the company's own page leads from the first missing thing
// to Ready. RCREF is changed, whose details no picture and no other journey reads.

test.describe('a company’s own page, as an Executive', () => {
  test.use(signedInAs('executive'));

  /** Opens the form of the company's details from its page. */
  async function edit(page: Page) {
    await page.getByRole('link', { name: 'Edit details' }).click();
    await hydrated(page.getByLabel('GSTIN', { exact: true }));
  }
  const save = (page: Page) => page.getByRole('button', { name: 'Save changes' }).click();

  test('leads from what is missing to Ready, and the list says so', async ({ page, context }) => {
    test.skip(projectName() !== 'desktop-light', 'one project changes the company');
    test.setTimeout(120_000);
    const band = page.getByText(/^Quotes print without /);
    // As on the first day, but for the bank account, which nobody can take off again.
    await openCompany(page, 'RCREF');
    await edit(page);
    for (const box of ['GSTIN', 'Address line 1', 'Address line 2', 'Town or city', 'PIN code']) {
      await page.getByLabel(box, { exact: true }).fill('');
    }
    await save(page);
    await expect(band).toContainText('an address');
    await expect(band).toContainText('a GSTIN');

    // Add them opens the form at the first thing that is missing.
    await page.getByRole('link', { name: 'Add them' }).click();
    const address = await hydrated(page.getByLabel('Address line 1', { exact: true }));
    await expect(address).toBeFocused();
    await address.fill('Tonk road');
    await page.getByLabel('Town or city', { exact: true }).fill('Jaipur');
    await expect(page.getByText('2 changes not saved').filter({ visible: true })).toBeVisible();
    await save(page);
    await expect(band).toContainText('a GSTIN');
    await expect(band).not.toContainText('an address');
    await page.getByRole('link', { name: /^Add (it|them)$/ }).click();
    const gstin = await hydrated(page.getByLabel('GSTIN', { exact: true }));
    await expect(gstin).toBeFocused();
    // One mistyped letter is said at the box, and nothing is saved (M3).
    await gstin.fill('08ABCDE1243F1Z0');
    await save(page);
    await expect(page.getByText('Check this GSTIN against the GST certificate.')).toBeVisible();
    await expect(gstin).toHaveAttribute('aria-invalid', 'true');
    await gstin.fill('08ABCDE1234F1Z0');
    await save(page);
    await expect(page.getByRole('heading', { name: 'RCREF', level: 1, exact: true })).toBeVisible();

    // The bank account, once, by the band; a later run finds it recorded.
    const add = page.getByRole('button', { name: 'Add it' });
    const ready = page.getByRole('main').getByText('Ready', { exact: true });
    await expect(add.or(ready)).toBeVisible();
    if (await add.isVisible()) {
      await (await hydrated(add)).click();
      const bank = page.getByRole('dialog', { name: 'Bank account of RCREF' });
      await bank.getByLabel('Bank', { exact: true }).fill('State Bank of India');
      await bank.getByLabel('Account number').fill('1234 5678 9012');
      await bank.getByLabel('IFSC').fill('SBIN0001234');
      await expectNoAxeViolations(page, { include: '[role="dialog"]' });
      // What was typed is asked about before it goes.
      await page.keyboard.press('Escape');
      const question = page.getByRole('dialog', { name: 'Leave without saving?' });
      await question.getByRole('button', { name: 'Keep editing' }).click();
      await bank.getByLabel('Branch').fill('Jaipur main');
      await bank.getByRole('button', { name: 'Save bank account' }).click();
    }
    await expect(ready).toBeVisible();
    await expect(band).toHaveCount(0);
    await expect(
      page.getByRole('region', { name: 'Payments' }).getByText('Recorded', { exact: true }),
    ).toBeVisible();
    await expectNoAxeViolations(page);

    // The same form open in two windows: the older one is not saved over the newer account (H2).
    const other = await context.newPage();
    const form = async (at: Page) => {
      await openCompany(at, 'RCREF');
      await chooseFromMore(at, 'Bank account');
      const dialog = at.getByRole('dialog', { name: 'Bank account of RCREF' });
      await expect(dialog.getByLabel('Branch')).toBeVisible();
      return dialog;
    };
    const older = await form(page);
    const newer = await form(other);
    const account = `9876 5${String(Date.now()).slice(-6)}`;
    await newer.getByLabel('Account number').fill(account);
    await newer.getByRole('button', { name: 'Save bank account' }).click();
    await expect(newer).toHaveCount(0);
    await other.close();
    const branch = `Counter ${account.slice(-3)}`;
    await older.getByLabel('Branch').fill(branch);
    await older.getByRole('button', { name: 'Save bank account' }).click();
    const notice = older.getByRole('group', { name: /^This changed while it was open/ });
    await expect(notice).toBeFocused();
    await expect(notice).toContainText('Account number');
    await expect(notice).toContainText('by you');
    await expect(notice).not.toContainText(/9876/);
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    await notice.getByRole('button', { name: 'Open this page again' }).click();
    await expect(notice).toHaveCount(0);
    await expect(older.getByLabel('Account number')).toHaveValue(account.replace(' ', ''));
    await expect(older.getByLabel('Account number')).toBeFocused();
    await expect(older.getByLabel('Branch')).toHaveValue(branch);
    await older.getByRole('button', { name: 'Save bank account' }).click();
    await expect(older).toHaveCount(0);

    await page.getByRole('main').getByRole('link', { name: 'Companies' }).first().click();
    await expect(rowOf(dataGrid(page, 'Companies'), 'RCREF')).toContainText('Ready');
  });

  test('says what the snapshot company lacks, and where each part is changed', async ({ page }) => {
    await openCompany(page, SNAPSHOT_COMPANY.name);
    await expect(page.getByText(/^Quotes print without /)).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'company');

    await chooseFromMore(page, 'Bank account');
    const bank = page.getByRole('dialog', { name: `Bank account of ${SNAPSHOT_COMPANY.name}` });
    await expect(bank.getByLabel('IFSC')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(bank).toHaveCount(0);
    // The menu's line has gone with the menu, so its button has the focus again.
    await expect(
      page.getByRole('button', { name: `More actions for ${SNAPSHOT_COMPANY.name}` }),
    ).toBeFocused();

    // The form, with one box refused: it says so under the box, and nothing is saved.
    await edit(page);
    await page.getByLabel('GSTIN', { exact: true }).fill('123');
    await save(page);
    await expect(page.getByLabel('GSTIN', { exact: true })).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByLabel('GSTIN', { exact: true })).toBeFocused();
    await expectNoAxeViolations(page);
    await snap(page, 'company-form-error');
  });

  test('a company with no lender says what happens until there is one', async ({ page }) => {
    await page.goto('/settings/lenders');
    await companyTab(page, SNAPSHOT_COMPANY.name).click();
    await expect(page.getByText('No lenders yet')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'lenders');
  });

  test('with no signal the page and what is typed stay, and it says so', async ({
    page,
    context,
  }) => {
    await openCompany(page, SNAPSHOT_COMPANY.name);
    const title = page.getByRole('heading', { name: SNAPSHOT_COMPANY.name, level: 1 });
    const proof = await hydrated(page.getByRole('button', { name: 'Print a proof page' }));
    await page.waitForLoadState('networkidle');
    await context.setOffline(true);
    await proof.click();
    await expect(page.getByText(/^This did not open\. Check your connection/)).toBeVisible();
    await expect(title).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await context.setOffline(false);
    await edit(page);
    const phone = page.getByLabel('Phone', { exact: true });
    await phone.fill('0141-2345678');
    await context.setOffline(true);
    await save(page);
    await expect(page.getByText('The answer did not arrive.', { exact: false })).toBeVisible();
    await expect(phone).toHaveValue('0141-2345678');
    await context.setOffline(false);
  });

  test('a company that is not one of theirs is not found', async ({ page }) => {
    await page.goto('/settings/companies/99');
    await expect(page.getByRole('heading', { name: /We couldn.t find this screen/ })).toBeVisible();
  });
});

test.describe('as a General Manager', () => {
  test.use(signedInAs('gm'));

  test('cannot open a company’s page, nor a message’s', async ({ page }) => {
    for (const path of ['/settings/companies/1', '/settings/whatsapp-templates/quote_sent']) {
      await page.goto(path);
      await expect(
        page.getByRole('heading', { name: /We couldn.t find this screen/ }),
      ).toBeVisible();
    }
  });
});
