import type { Locator, Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { solidPng } from './support/png';
import { SNAPSHOT_COMPANY, SNAPSHOT_VENDORS, STOCK_JOURNEY } from './support/users';

// U1 vendors and supplier quotes (docs/03-roadmap-appendix/phase3.md §6.3). The vendor master is
// the group's, so each project adds a vendor of its own name and records its quote for company 1;
// the screenshots show only the seed's vendors (searched by their common word) and the snapshot
// company's quotes, where no journey records one. Dates move with the day the journeys run, so
// every date on these screens is a `time` element, which the screenshots mask.

/** The seed's cable, sold and bought by the metre. */
const CABLE = 'Solar cable 4 sq mm';
const VENDOR_PAGE = /\/procurement\/vendors\/[0-9a-f-]{36}$/;

/** A day from today in India as the date box takes it (DD-MM-YYYY). */
function dmy(daysFromToday: number): string {
  const d = new Date(Date.now() + 5.5 * 3600 * 1000 + daysFromToday * 86400 * 1000);
  const iso = d.toISOString().slice(0, 10);
  const [y = '', m = '', day = ''] = iso.split('-');
  return `${day}-${m}-${y}`;
}

/** The page's button of that name, of the header or, on a phone, of the bar at the foot. */
const button = (page: Page, name: string | RegExp): Locator =>
  page
    .getByRole('main')
    .getByRole('button', { name, exact: typeof name === 'string' })
    .filter({ visible: true });

/** Opens one line of a More menu of the page. */
async function fromMore(page: Page, menu: string, line: string): Promise<void> {
  await (await hydrated(button(page, `More about ${menu}`).first())).click();
  await page.getByRole('menuitem', { name: line }).click();
}

/** Adds a vendor from the list and waits for its page. */
async function addVendor(page: Page, name: string, town?: string): Promise<void> {
  await page.goto('/procurement/vendors');
  await (await hydrated(button(page, 'Add a vendor'))).click();
  const form = page.getByRole('dialog', { name: 'Add a vendor' });
  await form.getByLabel('Vendor name').fill(name);
  if (town !== undefined) await form.getByLabel('Town or city').fill(town);
  await form.getByRole('button', { name: 'Save vendor' }).click();
  await expect(page).toHaveURL(VENDOR_PAGE);
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

/** Chooses an item in a dialog by search. */
async function chooseItem(page: Page, dialog: Locator, name: string): Promise<void> {
  await dialog.getByRole('combobox', { name: 'Item' }).fill(name);
  await page.getByRole('option', { name }).click();
}

test.describe('as the Inventory Manager of company 1', () => {
  test.use(signedInAs('inventoryManager'));

  test('adds a vendor with a person and an item, adds a quote and compares it', async ({
    page,
  }) => {
    const name = `Journey supplier ${projectName()} ${String(Date.now()).slice(-6)}`;
    await page.goto('/procurement/vendors');
    await expect(page.getByRole('heading', { name: 'Vendors', level: 1 })).toBeVisible();
    await expect(
      page.getByRole('navigation', { name: 'Kinds of vendors' }).getByRole('link', {
        name: /^Suppliers/,
      }),
    ).toHaveAttribute('aria-current', 'page');

    const search = await hydrated(page.getByRole('searchbox', { name: 'Name, town or item' }));
    await search.fill(SNAPSHOT_VENDORS.search);
    await expect(page).toHaveURL(/q=/);
    const list = page.getByRole('main');
    await expect(
      list.getByRole('link', { name: SNAPSHOT_VENDORS.cables }).filter({ visible: true }),
    ).toBeVisible();
    await expect(
      list.getByRole('link', { name: SNAPSHOT_VENDORS.solar }).filter({ visible: true }),
    ).toBeVisible();
    await expect(list.getByText('Journey')).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'procurement-vendors');

    await button(page, 'Add a vendor').click();
    const form = page.getByRole('dialog', { name: 'Add a vendor' });
    await expect(form).toBeVisible();
    await expectNoAxeViolations(page);
    await form.getByLabel('Vendor name').fill(name);
    await form.getByLabel('Town or city').fill('Bikaner');
    await form.getByLabel('Pay within, in days').fill('30');
    await form.getByLabel('Delivers in, in days').fill('5');
    await form.getByRole('button', { name: 'Save vendor' }).click();

    // Its page opens, and says what comes next.
    await expect(page).toHaveURL(VENDOR_PAGE);
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    await expect(page.getByText('Supplier in Bikaner, shared by all companies')).toBeVisible();
    await expect(page.getByText('Nobody is written down yet.')).toBeVisible();
    await expect(page.getByText('No items written down yet')).toBeVisible();
    await expectNoAxeViolations(page);

    await (await hydrated(button(page, 'Add a person'))).click();
    const people = page.getByRole('dialog', { name: `People at ${name}` });
    await people.getByRole('button', { name: 'Add person' }).click();
    await people.getByLabel('Name').fill('Order desk');
    await people.getByLabel('Mobile number').fill('98290 55555');
    await expectNoAxeViolations(page);
    await people.getByRole('button', { name: 'Save people' }).click();
    await expect(people).toBeHidden();
    await expect(
      page.getByRole('link', { name: 'Call Order desk on +91 98290 55555' }),
    ).toHaveAttribute('href', 'tel:+919829055555');

    await button(page, 'Add an item').click();
    const itemForm = page.getByRole('dialog', { name: `An item ${name} supplies` });
    await chooseItem(page, itemForm, CABLE);
    await itemForm.getByLabel('Buy this item here first').check();
    await expectNoAxeViolations(page);
    await itemForm.getByRole('button', { name: 'Save item' }).click();
    await expect(itemForm).toBeHidden();
    const supplied = page.getByRole('main').getByText(CABLE).filter({ visible: true });
    await expect(supplied).toBeVisible();

    // The vendor supplies one item, so the quote is about it; closing a begun one asks first.
    await button(page, 'Add a quote').click();
    const quote = page.getByRole('dialog', { name: `A quote from ${name}` });
    await expect(quote.getByLabel('Item')).toHaveText(new RegExp(CABLE));
    await expect(quote.getByText('Given to Shakti Supreme.')).toBeVisible();
    await quote.getByLabel('Rate before GST').fill('64.75');
    await page.keyboard.press('Escape');
    const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
    await leave.getByRole('button', { name: 'Keep editing' }).click();
    await expect(quote.getByLabel('Rate before GST')).toHaveValue('64.75');
    await quote.getByLabel('Smallest order').fill('250');
    await quote.getByLabel('Valid from').fill(dmy(0));
    await quote.getByLabel('Valid until').fill(dmy(30));
    await expectNoAxeViolations(page);
    await quote.getByRole('button', { name: 'Save quote' }).click();
    await expect(quote).toBeHidden();
    const main = page.getByRole('main');
    await expect(main.getByText('₹64.75').filter({ visible: true })).toBeVisible();
    await expect(main.getByText('per metre').filter({ visible: true })).toBeVisible();
    await expect(main.getByText('250 metres').filter({ visible: true })).toBeVisible();

    await page.goto('/procurement/vendors');
    await fromMore(page, 'vendors', 'Compare quotes');
    await expect(page.getByRole('heading', { name: 'Compare quotes', level: 1 })).toBeVisible();
    await (await hydrated(page.getByLabel('Kind of goods'))).selectOption('cable');
    const table = page
      .getByRole('region', { name: 'Quotes by item and vendor' })
      .or(page.getByRole('list', { name: 'Quotes by item and vendor' }))
      .filter({ visible: true });
    await expect(table.getByText(name)).toBeVisible();
    // Items down, vendors across: this run's vendor is a column, and earlier runs' vendors quoted
    // the same rate for the same item, so the rate shows once per run.
    await expect(table.getByText('₹64.75').first()).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('keeps the page when a form cannot be fetched, and opens it once the signal is back', async ({
    page,
    context,
  }) => {
    await page.goto('/procurement/vendors');
    const add = await hydrated(button(page, 'Add a vendor'));
    // The message's own code comes once the page is idle.
    await page.waitForLoadState('networkidle');

    await context.setOffline(true);
    await add.click();
    await expect(
      page.getByText('The question did not open. Check your signal and try again.'),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Vendors', level: 1 })).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(add).toBeFocused();

    await context.setOffline(false);
    await add.click();
    await expect(page.getByRole('dialog', { name: 'Add a vendor' })).toBeVisible();
  });

  test('warns before a vendor with no GSTIN is added under a name already on the list', async ({
    page,
  }) => {
    const name = `Journey namesake ${projectName()} ${String(Date.now()).slice(-6)}`;
    await addVendor(page, name, 'Nagaur');
    const first = page.url();

    await page.goto('/procurement/vendors');
    await (await hydrated(button(page, 'Add a vendor'))).click();
    const form = page.getByRole('dialog', { name: 'Add a vendor' });
    await form.getByLabel('Vendor name').fill(name.toUpperCase());
    await form.getByRole('button', { name: 'Save vendor' }).click();
    const warning = form.getByRole('alert').filter({ hasText: 'already on the list' });
    await expect(warning.getByRole('link', { name: `${name}, Nagaur` })).toHaveAttribute(
      'href',
      new URL(first).pathname,
    );
    await expect(form.getByRole('button', { name: 'Add anyway' })).toBeVisible();
    await expectNoAxeViolations(page);
    // Another name is looked up again.
    await form.getByLabel('Vendor name').fill(`${name} and Sons`);
    await expect(warning).toHaveCount(0);
    await form.getByLabel('Vendor name').fill(name);
    await form.getByRole('button', { name: 'Save vendor' }).click();
    await expect(warning).toBeVisible();
    await form.getByRole('button', { name: 'Add anyway' }).click();
    await expect(page).toHaveURL(VENDOR_PAGE);
    expect(page.url()).not.toBe(first);
  });

  test('sees the group\u2019s quote and company 1\u2019s on the same page (review M1)', async ({
    page,
  }) => {
    await page.goto(`/procurement/vendors?q=${encodeURIComponent(SNAPSHOT_VENDORS.cables)}`);
    await page
      .getByRole('main')
      .getByRole('link', { name: SNAPSHOT_VENDORS.cables })
      .filter({ visible: true })
      .click();
    await expect(
      page.getByRole('heading', { name: 'What they supply, and their rates' }),
    ).toBeVisible();
    const main = page.getByRole('main');
    await expect(main.getByText('₹74.00').filter({ visible: true })).toBeVisible();
    await expect(main.getByText('₹71.00').filter({ visible: true })).toBeVisible();
  });

  test('changes a vendor, adds a quote with its document, withdraws it, takes the item off and archives the vendor (review L6)', async ({
    page,
  }) => {
    const name = `Journey dialogs ${projectName()} ${String(Date.now()).slice(-6)}`;
    await addVendor(page, name);

    await fromMore(page, name, 'Change details');
    const edit = page.getByRole('dialog', { name: `Change ${name}` });
    await expect(edit).toBeVisible();
    await expectNoAxeViolations(page);
    await edit.getByLabel('Delivers in, in days').fill('9');
    await edit.getByRole('button', { name: 'Save vendor' }).click();
    await expect(edit).toBeHidden();
    await expect(page.getByText('9 days')).toBeVisible();

    await button(page, 'Add an item').click();
    const itemForm = page.getByRole('dialog', { name: `An item ${name} supplies` });
    await chooseItem(page, itemForm, CABLE);
    await itemForm.getByRole('button', { name: 'Save item' }).click();
    await expect(itemForm).toBeHidden();
    // The one item stands on the page, so the quote's form begins with it.
    await expect(button(page, `More about ${CABLE}`)).toBeVisible();

    await button(page, 'Add a quote').click();
    const quote = page.getByRole('dialog', { name: `A quote from ${name}` });
    await quote.getByLabel('Rate before GST').fill('66');
    await quote.getByLabel('Valid from').fill(dmy(0));
    await quote.getByLabel('Valid until').fill(dmy(20));
    await quote.locator('input[type="file"]').setInputFiles({
      name: 'Supplier quote.png',
      mimeType: 'image/png',
      buffer: solidPng(320, 200, [235, 240, 240]),
    });
    // The checks run in the app itself on this machine (no queue), then the uploader says so.
    await expect(quote.getByText('The quote document is ready.')).toBeVisible({ timeout: 45_000 });
    await expectNoAxeViolations(page);
    await quote.getByRole('button', { name: 'Save quote' }).click();
    await expect(quote).toBeHidden();
    // The row's menu is of the quote once the page has been read again.
    await expect(page.getByText('₹66.00').filter({ visible: true }).first()).toBeVisible();
    await (await hydrated(button(page, `More about ${CABLE}`))).click();
    await expect(page.getByRole('menuitem', { name: 'Open the quote' })).toBeVisible();

    await page.getByRole('menuitem', { name: 'Withdraw this quote' }).click();
    const withdraw = page.getByRole('alertdialog', { name: `Withdraw the quote for ${CABLE}?` });
    await expectNoAxeViolations(page);
    await withdraw.getByRole('button', { name: 'Withdraw quote' }).click();
    await expect(withdraw).toBeHidden();
    await expect(page.getByText('No quote yet').filter({ visible: true })).toBeVisible();
    await expect(page.locator('summary').getByText('Earlier quotes')).toBeVisible();

    // A draft to the vendor, which stands open when the vendor is archived.
    const vendorPage = page.url();
    await page.getByRole('link', { name: 'New purchase order' }).filter({ visible: true }).click();
    await page.getByRole('combobox', { name: 'Add an item' }).fill(CABLE);
    await page.getByRole('option', { name: CABLE }).click();
    await page.getByLabel('Quantity').fill('1,000');
    await page.getByLabel('Rate before GST').fill('66');
    await page.getByLabel('Deliver to').selectOption({ label: STOCK_JOURNEY.hub.name });
    await button(page, 'Save the draft').click();
    await expect(page.getByText('To approve', { exact: true }).first()).toBeVisible();
    const order = page.url();
    const number = /SS\/PO\/[\d/-]+/.exec(await page.getByRole('main').innerText())?.[0] ?? '';
    await page.goto(vendorPage);
    await expect(page.getByRole('link', { name: number }).filter({ visible: true })).toBeVisible();

    // The item goes at once, and the keyboard stays in the list it was in.
    await fromMore(page, CABLE, 'Take off the list');
    await expect(page.getByText('No items written down yet')).toBeVisible();

    await fromMore(page, name, 'Archive this vendor');
    const archive = page.getByRole('alertdialog', { name: `Archive ${name}?` });
    await expect(archive.getByText(`1 order is still open with it: ${number}.`)).toBeVisible();
    await expectNoAxeViolations(page);
    await archive.getByRole('button', { name: 'Archive vendor' }).click();
    await expect(archive).toBeHidden();
    await expect(page.getByText('This vendor is archived')).toBeVisible();
    await expect(button(page, 'Add a quote')).toHaveCount(0);
    // The draft says so, and can only be cancelled; the old link to change it leads back to it.
    await page.goto(`${order}/edit`);
    await expect(page).toHaveURL(order);
    await expect(page.getByText('Vendor archived', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Approve/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Change the draft' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await (await hydrated(button(page, 'Cancel the order'))).click();
    const cancel = page.getByRole('alertdialog', { name: `Cancel purchase order ${number}?` });
    await cancel.getByLabel('Reason').fill('The vendor left');
    await cancel.getByRole('button', { name: 'Cancel the order' }).click();
    await expect(page.getByText('This order is cancelled')).toBeVisible();
    await page.goto(`/procurement/vendors?view=archived&q=${encodeURIComponent(name)}`);
    await expect(
      page.getByRole('main').getByRole('link', { name }).filter({ visible: true }),
    ).toBeVisible();
  });
});

test.describe('as an Executive acting for every company', () => {
  test.use(signedInAs('executive'));

  test('adds a quote to the whole group that starts later, so no comparison shows it (review L6)', async ({
    page,
  }) => {
    const name = `Journey group ${projectName()} ${String(Date.now()).slice(-6)}`;
    await page.goto('/procurement/vendors');
    await showCompany(page, 'All companies');
    await addVendor(page, name);
    await (await hydrated(button(page, 'Add a quote'))).click();
    const quote = page.getByRole('dialog', { name: `A quote from ${name}` });
    await expect(quote.getByLabel('Quoted to')).toHaveValue('null');
    await chooseItem(page, quote, CABLE);
    await quote.getByLabel('Rate before GST').fill('68.5');
    await quote.getByLabel('Valid from').fill(dmy(30));
    await quote.getByLabel('Valid until').fill(dmy(60));
    await expectNoAxeViolations(page);
    await quote.getByRole('button', { name: 'Save quote' }).click();
    await expect(quote).toBeHidden();
    const main = page.getByRole('main');
    await expect(main.getByText(/for all companies/).filter({ visible: true })).toBeVisible();
    await expect(main.getByText(`From ${dmy(30)}`).filter({ visible: true })).toBeVisible();
  });
});

test.describe('as a General Manager or a Store Manager, who read no supplier rates', () => {
  for (const role of ['gm', 'storeManager'] as const) {
    test.describe(role, () => {
      test.use(signedInAs(role));

      test('sees the vendors and no rate anywhere, and cannot open the comparison', async ({
        page,
      }) => {
        await page.goto(`/procurement/vendors?q=${encodeURIComponent(SNAPSHOT_VENDORS.cables)}`);
        await expect(page.getByRole('heading', { name: 'Vendors', level: 1 })).toBeVisible();
        const main = page.getByRole('main');
        await expect(main.getByRole('button', { name: 'More about vendors' })).toHaveCount(0);
        await expect(main.getByRole('button', { name: 'Add a vendor' })).toHaveCount(0);
        await main
          .getByRole('link', { name: SNAPSHOT_VENDORS.cables })
          .filter({ visible: true })
          .click();
        await expect(
          page.getByRole('heading', { name: 'What they supply', exact: true }),
        ).toBeVisible();
        await expect(
          page
            .getByRole('group', { name: 'What they supply', exact: true })
            .getByText(CABLE)
            .filter({ visible: true }),
        ).toBeVisible();
        // Nothing says that there is more: no rate, no quote, no total, and no word about one.
        await expect(main.getByText(/₹|\brates?\b|\bquotes?\b|total|hidden/i)).toHaveCount(0);
        await expectNoAxeViolations(page);
        if (role === 'gm') await snap(page, 'procurement-vendor-no-rates');

        // The not-found screen, as for any screen their grants do not open (review L6).
        await page.goto('/procurement/compare');
        await expect(
          page.getByRole('heading', { name: "We couldn't find this screen" }),
        ).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Compare quotes', level: 1 })).toHaveCount(
          0,
        );
      });
    });
  }
});

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('compares the snapshot company’s quotes: the lowest live rate marked, the expired one not', async ({
    page,
  }) => {
    await page.goto('/procurement/compare');
    await expect(page.getByRole('heading', { name: 'Compare quotes', level: 1 })).toBeVisible();
    await showCompany(page, 'All companies');
    const company = await hydrated(page.getByLabel('Company', { exact: true }));
    await company.selectOption(String(SNAPSHOT_COMPANY.entityId));
    const table = page
      .getByRole('region', { name: 'Quotes by item and vendor' })
      .or(page.getByRole('list', { name: 'Quotes by item and vendor' }))
      .filter({ visible: true });
    await expect(table.getByText('₹70.25')).toBeVisible();
    await expect(table.getByText('Ended', { exact: true })).toHaveCount(1);
    await expect(table.getByText('Lowest')).toHaveCount(2);
    await expectNoAxeViolations(page);
    await snap(page, 'procurement-compare');
  });
});
