import type { Page } from '@playwright/test';
import { callingHours, setClocks } from './support/clock';
import {
  accountButton,
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  test,
} from './support/fixtures';
import { inboxRow, openInbox, openSuggestion, tenSeconds } from './support/inbox';
import { leadHeading, outcomeButton, saveAnyway, sendHeld } from './support/lead-work';
import { chooseFromMore } from './support/settings';
import { storageStatePath } from './support/users';

// The handover of qualified leads (PRD TEL-02, docs/03-roadmap-appendix/phase1.md §8.2): a tele-caller
// qualifies a lead and the present Lead Converter gets it, with her callback and the customer; with
// no converter in the company it reaches the Sales Team Lead's Agent Inbox; a team lead sets who
// takes leads; a person switches their own presence; and a leaving caller's leads move at once.
// Without a queue the app hands the lead over in its own process right after the stage is saved.

/** A mobile number no earlier run used, typed the way a caller types it. */
function freshMobile(): string {
  const digits = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/** A lead of this journey's own, added through the lead form; answers the customer's name. */
async function addLead(page: Page, first: string, company?: string): Promise<string> {
  const name = `${first} ${String(Date.now()).slice(-6)}`;
  await page.goto('/leads/new');
  await page.getByLabel('Customer name').fill(name);
  await page.getByLabel('Mobile number').fill(freshMobile());
  const companies = page.getByLabel('Company', { exact: true });
  if (company !== undefined && (await companies.isVisible())) {
    await companies.selectOption({ label: company });
  }
  await page.getByLabel('Line of business').selectOption({ label: 'Farmer Pumps' });
  await page.getByLabel('Type of customer').selectOption({ label: 'Farm' });
  await page.getByRole('button', { name: 'Save lead' }).click();
  await expect(page.getByText(`Lead saved for ${name}.`)).toBeVisible({ timeout: 30_000 });
  return name;
}

/** Opens the customer's page from the customers list. */
async function openCustomer(page: Page, name: string): Promise<void> {
  await page.goto('/customers');
  await page.getByRole('searchbox', { name: 'Find a customer' }).fill(name);
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await dataGrid(page, 'Customers').getByRole('link', { name }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

/** Moves the lead to Qualified from the board, which asks for the handover. */
async function qualify(page: Page, name: string, company = 1): Promise<void> {
  // The board shows one company at a time, named in the address.
  await page.goto(`/leads/board?company=${String(company)}&pipeline=farmer_pumps`);
  await page.getByRole('button', { name: `Actions for ${name}` }).click();
  await page.getByRole('menuitem', { name: 'Move to…' }).click();
  const dialog = page.getByRole('alertdialog', { name: `Move ${name}` });
  await dialog.getByLabel('Stage').selectOption({ label: 'Qualified' });
  await dialog.getByRole('button', { name: 'Move lead' }).click();
  await expect(page.getByText(`${name} moved to Qualified.`)).toBeVisible({ timeout: 30_000 });
}

test.describe('a lead a tele-caller qualifies', () => {
  test.use(signedInAs('teleCaller'));

  test('goes to the present Lead Converter with her callback and the customer', async ({
    page,
    browser,
  }) => {
    test.slow();
    const name = await addLead(page, 'Hari Om Gurjar');
    await openCustomer(page, name);
    const tasks = page.getByRole('region', { name: 'Tasks' });
    await tasks.getByRole('button', { name: 'Add task' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('What to do').selectOption({ label: 'Call back' });
    await dialog.getByLabel('Short note').fill('Ask about the borewell depth');
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(tasks.getByText('Call back · Ask about the borewell depth')).toBeVisible();
    const customerUrl = page.url();

    await qualify(page, name);
    // The handover writes its notice's event while the outbox pass that ran it is under way. A
    // hosted site's minute schedule sends it; here the next save by anyone does, so this journey
    // makes one of its own rather than wait for another journey's.
    await addLead(page, 'Sohan Lal Gurjar');

    // The converter's bell counts the lead, and the notice opens the customer, who is now hers.
    const context = await browser.newContext({ storageState: storageStatePath('converter') });
    const converter = await context.newPage();
    // Other journeys give her leads too, so her bell may count others first: the centre is opened
    // again until it lists this lead's notice.
    const centre = converter.getByRole('dialog', { name: 'Notifications' });
    const notice = centre.getByRole('listitem').filter({ hasText: name }).first();
    await expect(async () => {
      await converter.goto('/home');
      await converter.getByRole('button', { name: /^Notifications/ }).click();
      await expect(notice.getByRole('link', { name: 'A lead was given to you' })).toBeVisible({
        timeout: 8_000,
      });
    }).toPass({ timeout: 60_000 });
    await expectNoAxeViolations(converter, { include: '[role="dialog"]' });
    await notice.getByRole('link', { name: 'A lead was given to you' }).click();
    await expect(converter.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(converter.getByText('Looked after by Kishan Verma')).toBeVisible();
    const converterTasks = converter.getByRole('region', { name: 'Tasks' });
    await expect(
      converterTasks.getByText('Call back · Ask about the borewell depth'),
    ).toBeVisible();
    expect(converter.url()).toBe(customerUrl);
    await context.close();
  });

  test('is a colleague’s on its own page too, with the way to her next call', async ({
    page,
    context,
  }) => {
    test.slow();
    await setClocks(context, callingHours('inside'));
    const name = await addLead(page, 'Banwari Lal Gurjar');
    await page.goto('/leads');
    // The number opens the lead at its calls.
    const row = dataGrid(page, 'Leads').locator('tr, li').filter({ hasText: name }).first();
    await (await hydrated(row.getByRole('button', { name: /^\+91/ }))).click();
    await expect(leadHeading(page, name)).toBeVisible();
    await (await hydrated(outcomeButton(page, 'Qualified'))).click();
    await saveAnyway(page);
    await sendHeld(page);
    await expect(page.getByText('This lead is with a colleague now')).toBeVisible({
      timeout: 40_000,
    });
    await expect(page.getByText(/looks after this customer now\.$/)).toBeVisible();
    await expect(page.getByText(/We couldn.t find this lead/)).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.getByRole('link', { name: 'Open your calls' }).click();
    await expect(page).toHaveURL(/\/calling/);
  });

  test('switches her own presence in her menu, its one place', async ({ page }) => {
    await page.goto('/settings/profile');
    await expect(
      page.getByRole('heading', { name: 'Password and devices', level: 1 }),
    ).toBeVisible();
    await expect(page.getByText('Taking new leads')).toHaveCount(0);
    const open = async () => {
      await (await accountButton(page)).click();
      const line = page.getByRole('menuitemcheckbox', { name: /^Taking new leads/ });
      await expect(line).toHaveAttribute('aria-checked', /true|false/);
      return line;
    };
    const present = await open();
    if (!(await present.isChecked())) await present.click();
    await expect(present).toBeChecked();
    await expectNoAxeViolations(page, { include: '[role="menu"]' });
    await present.click();
    await expect(present).not.toBeChecked();
    await expect(present).not.toHaveAttribute('aria-busy', 'true');
    await page.waitForLoadState('networkidle');
    await page.reload();
    await expect(await open()).not.toBeChecked();
  });
});

test.describe('a qualified lead with no Lead Converter in its company', () => {
  test.use(signedInAs('executive'));

  test('reaches the Sales Team Lead through the Agent Inbox', async ({ page, browser }) => {
    test.slow();
    const name = await addLead(page, 'Mangilal Prajapat', 'Shakti Motor Pumps');
    await qualify(page, name, 2);

    const context = await browser.newContext({ storageState: storageStatePath('teamLead') });
    const lead = await context.newPage();
    await openInbox(lead);
    await expect(async () => {
      await lead.reload();
      await expect(inboxRow(lead, name)).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
    const item = await openSuggestion(lead, name, `Enquiry of ${name}`);
    await expect(
      item.getByText('Ready for a quote, and no Lead Converter was free.'),
    ).toBeVisible();
    await expect(
      item.getByText('It leaves the inbox once the lead is given', { exact: false }),
    ).toBeVisible();
    await expectNoAxeViolations(lead);

    // It is hers: a colleague of the accounts, who has an inbox too, finds nothing of it.
    const other = await browser.newContext({ storageState: storageStatePath('accounts') });
    const colleague = await other.newPage();
    await openInbox(colleague);
    await expect(
      colleague.getByRole('list', { name: 'Enquiries passed on' }).filter({ hasText: name }),
    ).toHaveCount(0);
    await expect(colleague.getByText(name)).toHaveCount(0);
    await other.close();
    await item.getByRole('button', { name: 'Done' }).click();
    await tenSeconds(lead);
    await expect(lead.getByText('Marked as done.')).toBeVisible();
    await expect(inboxRow(lead, name)).toHaveCount(0);
    await context.close();
  });
});

test.describe('lead converters as a team lead', () => {
  test.use(signedInAs('teamLead'));

  test('lists the people who work on leads and sets how many one takes', async ({ page }) => {
    await page.goto('/converters');
    await expect(page.getByRole('heading', { name: 'Lead converters', level: 1 })).toBeVisible();
    const table = dataGrid(page, 'People who work on leads and their part in the handover');
    // A row of the table, or a card of the list on a phone.
    const row = table.locator('tr, li').filter({ hasText: 'Kishan Verma' }).first();
    await expect(row).toBeVisible();
    await expect(row.getByText('Present')).toBeVisible();
    await expectNoAxeViolations(page);

    await row.getByRole('button', { name: 'Edit settings for Kishan Verma' }).click();
    const dialog = page.getByRole('dialog', { name: 'Settings for Kishan Verma' });
    await expect(dialog.getByLabel('Takes qualified leads')).toBeChecked();
    await dialog.getByLabel('Most open leads').fill('50,0');
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog.getByText('Write a whole number, such as 7 or 8.')).toBeVisible();
    await expect(dialog.getByLabel('Most open leads')).toHaveValue('50,0');
    await dialog.getByLabel('Most open leads').fill('500');
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Settings for Kishan Verma are saved.')).toBeVisible();
    await expect(row.getByText('500')).toBeVisible();
  });
});

test.describe('a leaving caller', () => {
  test.use(signedInAs('executive'));

  test('has all their leads moved to one person at once', async ({ page }) => {
    test.slow();
    const leaver = `E2E leaver ${projectName()}`;
    await page.goto(`/admin/users?view=all&q=${encodeURIComponent(leaver)}`);
    await dataGrid(page, 'People').getByRole('link', { name: leaver, exact: true }).click();
    await expect(page.getByText(/, with 2 open leads$/)).toBeVisible();
    await chooseFromMore(page, 'Move all leads');
    const dialog = page.getByRole('dialog', { name: `Move all leads from ${leaver}` });
    await dialog.getByLabel('Give the leads to').selectOption({ label: 'Kishan Verma' });
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    await dialog.getByRole('button', { name: 'Move leads' }).click();
    await expect(page.getByText(`2 leads moved from ${leaver}.`)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/ open leads$/)).toHaveCount(0);

    // Nothing is left with them: a second run finds no lead to move.
    await chooseFromMore(page, 'Move all leads');
    const again = page.getByRole('dialog', { name: `Move all leads from ${leaver}` });
    await again.getByLabel('Give the leads to').selectOption({ label: 'Kishan Verma' });
    await again.getByRole('button', { name: 'Move leads' }).click();
    await expect(page.getByText(`${leaver} had no leads to move.`)).toBeVisible();
  });
});

test.describe('a leaving caller of the team lead’s own team', () => {
  test.use(signedInAs('teamLead'));

  test('has all their leads moved from the Lead converters page', async ({ page }) => {
    test.slow();
    const leaver = `E2E team leaver ${projectName()}`;
    await page.goto('/converters');
    const table = dataGrid(page, 'People who work on leads and their part in the handover');
    const row = table.locator('tr, li').filter({ hasText: leaver }).first();
    await row.getByRole('button', { name: `Move all leads from ${leaver}` }).click();
    const dialog = page.getByRole('dialog', { name: `Move all leads from ${leaver}` });
    await dialog.getByLabel('Give the leads to').selectOption({ label: 'Kishan Verma' });
    await expectNoAxeViolations(page, { include: '[role="dialog"]' });
    await dialog.getByRole('button', { name: 'Move leads' }).click();
    await expect(
      page.getByText(
        `2 leads moved from ${leaver}. Leads you cannot see may still be with ${leaver}.`,
      ),
    ).toBeVisible({ timeout: 30_000 });

    // Nothing of the team is left with them: a second run finds no lead to move.
    await row.getByRole('button', { name: `Move all leads from ${leaver}` }).click();
    const again = page.getByRole('dialog', { name: `Move all leads from ${leaver}` });
    await again.getByLabel('Give the leads to').selectOption({ label: 'Kishan Verma' });
    await again.getByRole('button', { name: 'Move leads' }).click();
    await expect(
      page.getByText(`You can see no leads to move from ${leaver}.`).first(),
    ).toBeVisible();
  });
});
