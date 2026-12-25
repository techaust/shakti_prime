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
import { solidPng } from './support/png';
import { chooseMore, findCustomer, openCustomer, openView } from './support/customers';
import { chooseWants, freshMobile, openMore, saveButton, saveNewLead } from './support/new-lead';
import {
  DOCUMENTS_JOURNEY,
  seededUsers,
  SNAPSHOT_COMPANY,
  SNAPSHOT_LEADS,
  storageStatePath,
} from './support/users';

/**
 * Axe checks the page as it stands before a dialog opens. With the dialog open Radix hides the rest
 * of the page from assistive technology, so only the dialog is checked then: scanning the whole
 * account page again behind each dialog is what made these journeys outlast their time limit on a
 * machine short of processors.
 */
const DIALOG_ONLY = { include: '[role="dialog"]' };

/**
 * A customer of this journey's own: a lead added through the lead form (in `company`, for a
 * person who works in several), then found on the customers list by name and opened. Answers the
 * name and Account 360's address.
 */
async function addCustomer(
  page: Page,
  first: string,
  company = 'Shakti Supreme',
): Promise<{ name: string; url: string; mobile: string }> {
  const name = `${first} ${String(Date.now()).slice(-6)}`;
  const mobile = freshMobile();
  await saveNewLead(page, { name, mobile, company });

  await openCustomer(page, name);
  return { name, mobile, url: page.url() };
}

const section = (page: Page, title: string) => page.getByRole('region', { name: title });

test.describe('customers as an Executive', () => {
  test.use(signedInAs('executive'));

  test('opens the customers list', async ({ page }) => {
    await page.goto('/customers');
    await expect(page.getByRole('heading', { name: 'Customers', level: 1 })).toBeVisible();
    await expect(dataGrid(page, 'Customers')).toBeVisible();
    await expectNoAxeViolations(page);

    // Two letters are too few to look for: it says so, and shows nobody as a match.
    const search = await hydrated(
      page.getByRole('searchbox', { name: 'Name, village or last digits' }),
    );
    await search.fill('Ra');
    await expect(
      page.getByRole('status').filter({ hasText: 'Type 3 letters or more' }),
    ).toBeVisible();
    await expect(page).not.toHaveURL(/[?&]q=/);
    await expectNoAxeViolations(page);
  });

  test('keeps a view and its search on the way back from a customer', async ({ page }) => {
    const { name, mobile } = await addCustomer(page, 'Hukam Chand');
    await page.goto('/customers');
    const every = page
      .getByRole('navigation', { name: 'Views of the customers' })
      .getByRole('link', { name: /^All/ });
    await every.click();
    // Every view has the same search box, so the one of this view is waited for.
    await expect(every).toHaveAttribute('aria-current', 'page');
    const search = await hydrated(
      page.getByRole('searchbox', { name: 'Name, village or last digits' }),
    );
    await search.fill(name);
    await expect(page).toHaveURL(/view=all&q=/);
    const address = page.url();
    // The number's last digits stand beside the name, to be checked before the call.
    await expect(rowOf(dataGrid(page, 'Customers'), name)).toContainText(
      `ends in ${mobile.slice(-4)}`,
    );
    await dataGrid(page, 'Customers').getByRole('link', { name, exact: true }).click();
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(address);
    await expect(search).toHaveValue(name);
  });

  test('starts a second lead for a customer who is here already', async ({ page }) => {
    test.slow();
    const { name } = await addCustomer(page, 'Bajrang Lal');
    await chooseMore(page, name, 'New lead for this customer');
    await expect(
      page.getByRole('heading', { name: `New lead for ${name}`, level: 1 }),
    ).toBeVisible();
    // Who they are is known, so the form asks for nothing it has.
    await expect(page.getByLabel('Customer name')).toHaveCount(0);
    await expect(page.getByLabel('Mobile number')).toHaveCount(0);
    await chooseWants(page, 'Residential Rooftop');
    await expectNoAxeViolations(page);
    await saveButton(page).click();
    await expect(page.getByText(`Lead saved for ${name}.`)).toBeVisible();
    await openCustomer(page, name);
    await expect(page.getByRole('heading', { name: '2 things are open', level: 2 })).toBeVisible();
    // The tag goes on the lead the person names, and nothing is chosen for them.
    await openView(page, 'People and places');
    await (
      await hydrated(section(page, 'Details').getByRole('button', { name: 'Add a tag' }))
    ).click();
    const dialog = page.getByRole('dialog', { name: 'Add a tag' });
    const which = dialog.getByLabel('Which lead');
    await expect(which).toHaveValue('');
    await expect(which.locator('option')).toHaveText([
      'Choose one',
      /^Residential Rooftop, \d\d-\d\d-\d{4}$/,
      /, \d\d-\d\d-\d{4}$/,
    ]);
    await dialog.getByLabel('Or make a new tag').fill(`Camp ${name.slice(-6)}`);
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(dialog.getByText('Choose the lead the tag goes on.')).toBeVisible();
    await expectNoAxeViolations(page, DIALOG_ONLY);
    await which.selectOption({ index: 1 });
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(
      section(page, 'Details').getByRole('button', {
        name: new RegExp(`^Take off the tag Camp ${name.slice(-6)} from Residential Rooftop$`),
      }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('Call and Make a quote stand under one another where they do not fit', async ({ page }) => {
    await addCustomer(page, 'Ghasi Ram');
    await page.setViewportSize({ width: 400, height: 860 });
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    const bar = page.locator('[data-action-bar]');
    const tops: number[] = [];
    for (const name of ['Make a quote', 'Call']) {
      const button = bar.getByRole('link', { name, exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
      expect(await button.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
      tops.push((await button.boundingBox())?.y ?? NaN);
    }
    expect(tops[1]).toBeGreaterThan(tops[0] ?? NaN);
  });

  test('a number that opens an order is as high as a finger needs, on a phone on its side too', async ({
    page,
  }) => {
    test.skip(projectName() !== 'phone', 'A wide screen has a pointer.');
    const { snapshotDealerId, snapshotOrderNo } = seededUsers().orders;
    for (const width of [400, 700]) {
      await page.setViewportSize({ width, height: 860 });
      await page.goto(
        `/customers/${snapshotDealerId}?company=${String(SNAPSHOT_COMPANY.entityId)}&view=orders`,
      );
      const link = page.getByRole('link', { name: snapshotOrderNo, exact: true });
      await expect(link).toBeVisible();
      expect((await link.boundingBox())?.height, `${String(width)} px`).toBeGreaterThanOrEqual(44);
    }
  });

  test('adds a second person, and refuses a number that is no number', async ({ page }) => {
    test.slow();
    await addCustomer(page, 'Ladu Ram');
    await openView(page, 'People and places');
    const people = section(page, 'People');
    await (await hydrated(people.getByRole('button', { name: 'Add a person' }))).click();
    const dialog = page.getByRole('dialog', { name: 'Add a person' });
    await dialog.getByLabel('Name', { exact: true }).fill('Suraj, his son');
    // The customer has an owner already, so another is not offered.
    await expect(
      dialog.getByLabel('Who they are').locator('option', { hasText: 'Owner' }),
    ).toHaveCount(0);
    const phone = dialog.getByLabel('Mobile number');
    await phone.fill('12345');
    await expectNoAxeViolations(page, DIALOG_ONLY);
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(phone).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog.getByText('A mobile number has 10 digits. This one has 5.')).toBeVisible();
    // Closing it now would lose what was typed, so it asks.
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    const leaving = page.getByRole('dialog', { name: 'Leave without saving?' });
    await leaving.getByRole('button', { name: 'Keep editing' }).click();
    await phone.fill(freshMobile());
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText('Suraj, his son is added.')).toBeVisible();
    await expect(people.getByText('Suraj, his son', { exact: true })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('records a consent with its proof, then withdraws it', async ({ page }) => {
    // The longest journey here: a customer made through the lead form, an upload with its checks,
    // two dialogs and four reads by axe, one step after another.
    test.slow();
    const { name } = await addCustomer(page, 'Suresh Choudhary');
    await expectNoAxeViolations(page);
    await openView(page, 'People and places');
    // The customer is offered for a call until they withdraw consent to calls. The call is made
    // from the lead it is logged on, so the number itself is no link for whoever logs calls.
    const contacts = section(page, 'People');
    const call = contacts.getByRole('link', { name: `Call ${name}` });
    await expect(call).toBeVisible();
    await expect(contacts.locator('a[href^="tel:"]')).toHaveCount(0);

    const consents = section(page, 'What they agreed to');
    await expect(consents.getByText('No consent is recorded yet.')).toBeVisible();
    await (await hydrated(consents.getByRole('button', { name: 'Record consent' }))).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Record consent' })).toBeVisible();
    await expectNoAxeViolations(page, DIALOG_ONLY);
    await dialog.getByLabel('Channel').selectOption({ label: 'Phone calls' });
    await dialog.getByLabel('Version of the consent text').fill('v2');
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'Signed consent form.png',
      mimeType: 'image/png',
      buffer: solidPng(320, 200, [230, 230, 220]),
    });
    // The checks run in the app itself on this machine (no queue), then the uploader says so.
    await expect(
      dialog.getByText('Uploaded and checked. It is kept with this consent.'),
    ).toBeVisible({ timeout: 45_000 });
    await expectNoAxeViolations(page, DIALOG_ONLY);
    await dialog.getByRole('button', { name: 'Record consent' }).click();
    await expect(dialog).toBeHidden();
    await expect(consents.getByText('Phone calls, Service updates')).toBeVisible();
    await expect(consents.getByRole('button', { name: 'Open proof' })).toBeVisible();

    await consents.getByRole('button', { name: /^End the consent to / }).click();
    await expect(dialog.getByRole('heading', { name: 'Withdraw this consent' })).toBeVisible();
    await expectNoAxeViolations(page, DIALOG_ONLY);
    await dialog.getByRole('button', { name: 'Withdraw consent' }).click();
    await expect(page.getByText('Consent withdrawn.')).toBeVisible();
    await expect(consents.getByText(/^Ended on /)).toBeVisible();
    await expect(consents.getByRole('button', { name: /^End the consent to / })).toHaveCount(0);
    // The number stays readable, with no way to call it, and says why (CRM-10).
    await expect(contacts.getByText('Asked not to be called')).toBeVisible();
    await expect(call).toHaveCount(0);
    await expect(contacts.getByText(/^\+91 /)).toBeVisible();
    await expect(page.getByText('Asked us not to call')).toBeVisible();
    await openView(page, 'History');
    const history = page.getByRole('list', { name: 'History' });
    await expect(history.getByText('Consent withdrawn')).toBeVisible();
    await expect(history.getByText('Consent recorded')).toBeVisible();

    // The leads list goes by the same rule: it says why, in the place of Call.
    await page.goto(`/leads?view=open&q=${encodeURIComponent(name)}`);
    const row = rowOf(dataGrid(page, 'Leads'), name);
    await expect(row.getByText('Asked us not to call')).toBeVisible();
    await expect(row.getByRole('link', { name: `Call ${name}` })).toHaveCount(0);
    // And so does their card on the board.
    // The board opens on the kind of work their lead is of.
    await page.goto(`/leads/board?q=${encodeURIComponent(name)}`);
    // A search by name goes by its sound as well, so other customers' cards may stand beside it.
    const link = page.getByRole('link', { name, exact: true });
    const card = page.getByRole('listitem').filter({ has: link });
    await expect(card).toBeVisible();
    await expect(card.getByText('Asked us not to call')).toBeVisible();
    await expect(page.getByRole('link', { name: `Call ${name}` })).toHaveCount(0);
  });

  test('adds a task and marks it done', async ({ page }) => {
    const { name } = await addCustomer(page, 'Dinesh Prajapat', 'Shakti Motor Pumps');
    await chooseMore(page, name, 'Add a task');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Add a task' })).toBeVisible();
    await expectNoAxeViolations(page, DIALOG_ONLY);
    await dialog.getByLabel('What to do').selectOption({ label: 'Call back' });
    await dialog.getByLabel('Short note').fill('Ask about the borewell depth');
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(dialog).toBeHidden();
    const tasks = section(page, 'Tasks');
    await expect(tasks.getByText('Call back: Ask about the borewell depth')).toBeVisible();
    await expectNoAxeViolations(page);
    await tasks.getByRole('button', { name: 'Mark done' }).click();
    await expect(page.getByText('Task marked done.')).toBeVisible();
    await expect(tasks).toHaveCount(0);
  });

  test('makes tags for the company from the tag dialog', async ({ page }) => {
    await addCustomer(page, 'Kailash Meena');
    await openView(page, 'People and places');
    await (
      await hydrated(section(page, 'Details').getByRole('button', { name: 'Add a tag' }))
    ).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Add a tag' })).toBeVisible();
    await expect(dialog.getByLabel('Or make a new tag')).toBeVisible();
    await expectNoAxeViolations(page, DIALOG_ONLY);
  });
});

test.describe('customers as a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('opens the customers list, which holds only the customers of their own leads', async ({
    page,
  }) => {
    await page.goto('/customers');
    await expect(page.getByRole('heading', { name: 'Customers', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);
    // The snapshot company's customers belong to another company and another caller.
    await findCustomer(page, SNAPSHOT_LEADS[0].name);
    await expect(
      page.getByText('No customer matches. Check the spelling, or take a filter off.'),
    ).toBeVisible();
  });

  test('records consent and adds a task for their own customer, but makes no tags', async ({
    page,
  }) => {
    const { name } = await addCustomer(page, 'Gopal Gurjar');
    await openView(page, 'People and places');
    await expectNoAxeViolations(page);

    const consents = section(page, 'What they agreed to');
    await (await hydrated(consents.getByRole('button', { name: 'Record consent' }))).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Version of the consent text').fill('v2');
    await dialog.getByRole('button', { name: 'Record consent' }).click();
    await expect(dialog).toBeHidden();
    await expect(consents.getByRole('button', { name: /^End the consent to / })).toBeVisible();
    // Recorded without proof, so there is none to open.
    await expect(consents.getByRole('button', { name: 'Open proof' })).toHaveCount(0);
    // Tags are made by team leads, GMs and Executives; a caller is asked nothing about them while
    // her company has none.
    await expect(page.getByLabel('Or make a new tag')).toHaveCount(0);

    await chooseMore(page, name, 'Add a task');
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(dialog).toBeHidden();
    await openView(page, 'Open now');
    await expect(section(page, 'Tasks').getByRole('button', { name: 'Mark done' })).toBeVisible();
  });

  test('opens each view of her customer by its address, which the way back keeps', async ({
    page,
  }) => {
    await addCustomer(page, 'Mool Chand');
    const views = page.getByRole('navigation', { name: 'Views of this customer' });
    // She reads no papers, so that view is not hers.
    await expect(views.getByRole('link')).toHaveText([
      /^Open now/,
      'Quotes and orders',
      'People and places',
      'History',
    ]);
    for (const [view, at] of [
      ['Quotes and orders', 'orders'],
      ['People and places', 'people'],
      ['History', 'history'],
    ] as const) {
      await openView(page, view);
      await expect(page).toHaveURL(new RegExp(`[?&]view=${at}$`));
      await expectNoAxeViolations(page);
    }
    await page.goBack();
    await expect(page).toHaveURL(/[?&]view=people$/);
    await expect(section(page, 'People')).toBeVisible();
  });

  test('is not offered Dealer on the New lead form, and is told how a dealer enters (DOM-1)', async ({
    page,
  }) => {
    await page.goto('/leads/new');
    await hydrated(page.getByLabel('Customer name'));
    await openMore(page);
    const type = page.getByLabel('Kind of customer');
    await expect(type.locator('option', { hasText: 'Dealer' })).toHaveCount(0);
    await expect(
      page.getByText(
        'Enter a dealer as a business. An Executive makes them a dealer when their credit terms are set.',
      ),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('with no signal, a dialog says that it did not open and the page stays', async ({
    page,
    context,
  }) => {
    await addCustomer(page, 'Nathu Lal');
    await openView(page, 'People and places');
    const add = await hydrated(
      section(page, 'People').getByRole('button', { name: 'Add a person' }),
    );
    await context.setOffline(true);
    await add.click();
    await expect(page.getByText('This did not open.', { exact: false })).toBeVisible();
    await expect(page.getByText('Something went wrong on our side')).toHaveCount(0);
    await expect(section(page, 'People')).toBeVisible();
    await expect(page.getByText('There is no signal', { exact: true })).toHaveCount(1);
    await context.setOffline(false);
    await expect(page.getByText('There is no signal', { exact: true })).toHaveCount(0, {
      timeout: 15_000,
    });
    await add.click();
    await expect(page.getByRole('dialog', { name: 'Add a person' })).toBeVisible();
  });

  test('may not make their customer a dealer, and is told who can (DOM-1)', async ({ page }) => {
    const { name } = await addCustomer(page, 'Kesar Meena');
    await chooseMore(page, name, 'Edit details');
    const dialog = page.getByRole('dialog');
    const type = dialog.getByLabel('Kind of customer');
    await expect(type).toBeEnabled();
    await expect(type.locator('option', { hasText: 'Dealer' })).toHaveCount(0);
    await expect(dialog.getByText('Only an Executive can make a customer a dealer.')).toBeVisible();
    await expectNoAxeViolations(page, DIALOG_ONLY);
    // Another type is theirs to choose.
    await type.selectOption({ label: 'Business' });
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
  });

  test('cannot open a customer someone else looks after', async ({ page, browser }) => {
    // An Executive's customer in the caller's own company.
    const executive = await browser.newContext({ storageState: storageStatePath('executive') });
    const theirs = await addCustomer(await executive.newPage(), 'Ramesh Saini');
    await executive.close();
    await page.goto(theirs.url);
    await expect(
      page.getByRole('heading', { name: "We couldn't find this customer" }),
    ).toBeVisible();
    await expect(page.getByText(theirs.name)).toHaveCount(0);
  });
});

// The screenshots: the snapshot caller's customers, which only the seed writes (users.ts), so
// every run shows the same rows; times and dates are masked.
test.describe('the customers of the snapshot company', () => {
  test.use(signedInAs('snapshotCaller'));

  test('the list and Account 360 show the seeded customers', async ({ page }) => {
    await page.goto('/customers');
    const grid = dataGrid(page, 'Customers');
    for (const lead of SNAPSHOT_LEADS) {
      await expect(grid.getByRole('link', { name: lead.name, exact: true })).toBeVisible();
    }
    await expectNoAxeViolations(page);
    await snap(page, 'customers-list');

    const first = SNAPSHOT_LEADS[0].name;
    await grid.getByRole('link', { name: first, exact: true }).click();
    await expect(page.getByRole('heading', { name: first, level: 1 })).toBeVisible();
    await expect(section(page, 'What happened last').getByText('Lead added')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'customer-account', { mask: [page.getByText(/\b20\d\d\b/)] });
    // Papers has its picture in documents.spec.ts, since this caller reads none.
    for (const [view, picture] of [
      ['Quotes and orders', 'customer-orders'],
      ['People and places', 'customer-people'],
      ['History', 'customer-history'],
    ] as const) {
      await openView(page, view);
      await snap(page, picture, { mask: [page.getByText(/\b20\d\d\b/)] });
    }
  });
});

for (const { role, title, views } of [
  { role: 'accounts', title: 'Accounts', views: [/^Open now/, /^(Quotes and orders|Orders)$/] },
  { role: 'fieldEngineer', title: 'a Field Engineer', views: [/^Open now/, /orders$/i, 'Papers'] },
] as const) {
  test.describe(`a customer’s page as ${title}`, () => {
    test.use(signedInAs(role));

    test('shows the views they may read, each without a fault', async ({ page }) => {
      const { entityId, filed } = DOCUMENTS_JOURNEY;
      await page.goto(`/customers/${filed.accountId}?company=${String(entityId)}`);
      const links = page
        .getByRole('navigation', { name: 'Views of this customer' })
        .getByRole('link');
      for (const view of views) await expect(links.filter({ hasText: view })).toHaveCount(1);
      for (let n = 0; n < (await links.count()); n += 1) {
        await links.nth(n).click();
        await expect(links.nth(n)).toHaveAttribute('aria-current', 'page');
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expectNoAxeViolations(page);
      }
    });
  });
}
