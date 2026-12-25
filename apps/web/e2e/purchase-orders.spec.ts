import type { Locator, Page } from '@playwright/test';
import { browserHistory } from './support/browser-history';
import {
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import {
  PURCHASE_ORDER_IDS,
  PURCHASE_ORDER_JOURNEY,
  SNAPSHOT_VENDORS,
  STOCK_JOURNEY,
} from './support/users';

// U2 purchase orders and goods receipt (docs/03-roadmap-appendix/phase3.md §7.2). The Inventory
// Manager of company 1 drafts an order with its rate and sees its tax split and who can approve it,
// is asked before typed lines are lost, sends the project's own
// approved order by email to the supplier's person, then receives the project's own sent order of
// two serial-tracked pumps by scanning their serials; the snapshot company's approved order is the
// order sheet's screenshot, with rates and its PDF for its Executive and with none anywhere for its
// General Manager. Serials carry the project and the run's time, since a
// serial is unique for its item.

/** The run's two serials the pump's pattern (JP-0000) takes, new on each run and project. */
function serials(): [string, string] {
  const project = { 'desktop-light': 0, 'desktop-dark': 1, phone: 2 }[projectName()];
  const base = (Math.floor(Date.now() / 1000) % 3000) * 3 + project;
  const at = (n: number) => `JP-${String((base + n * 9000) % 10000).padStart(4, '0')}`;
  return [at(0), at(1)];
}

/** Chooses a vendor by search on the order form; the keyboard is then at its Change button. */
async function chooseVendor(page: Page, name: string): Promise<void> {
  const box = await hydrated(page.getByRole('combobox', { name: 'Vendor' }));
  await box.fill(name);
  // Two vendors' names may start alike, so the option is the one whose name line is this one.
  await page
    .getByRole('option')
    .filter({ has: page.getByText(name, { exact: true }) })
    .click();
  await expect(page.getByRole('button', { name: 'Change the vendor' })).toBeFocused();
}

/** Adds an item the vendor supplies; the keyboard is then in its quantity. */
async function addItem(page: Page, name: string): Promise<void> {
  await page.getByRole('combobox', { name: 'Add an item' }).fill(name);
  await page.getByRole('option', { name }).click();
}

/** The page's button of that name, of the header or, on a phone, of the bar at the foot. */
const button = (page: Page, name: string): Locator =>
  page.getByRole('main').getByRole('button', { name, exact: true }).filter({ visible: true });

/** An order's own page, which is named by its vendor, with its number in the line under it. */
const orderPage = (page: Page, number = ''): Locator =>
  page
    .getByRole('main')
    .getByText(new RegExp(`^Purchase order ${number || '[A-Z]+/'}`))
    .filter({ visible: true });

test.describe('as the Inventory Manager of company 1', () => {
  test.use(signedInAs('inventoryManager'));

  test('drafts a purchase order with its rate and sees the tax split', async ({ page }) => {
    await page.goto('/procurement');
    await expect(page.getByRole('heading', { name: 'Purchase orders', level: 1 })).toBeVisible();
    // It opens on what somebody must do; the other two are a press away.
    const views = page.getByRole('navigation', { name: 'Views of the purchase orders' });
    await expect(views.getByRole('link', { name: /^Needs attention/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expectNoAxeViolations(page);

    await page.getByRole('link', { name: 'New purchase order' }).click();
    await expect(page.getByRole('heading', { name: 'New purchase order', level: 1 })).toBeVisible();
    // One company in the top bar needs no choice; of several hubs none is chosen for the person.
    await expect(page.getByRole('group', { name: 'Which company buys?' })).toHaveCount(0);
    await hydrated(page.getByRole('combobox', { name: 'Vendor' }));
    await expect(page.getByLabel('Deliver to')).toHaveValue('');
    // What is missing is said under its own box, and the keyboard goes to the first one.
    await button(page, 'Save the draft').click();
    await expect(page.getByText('Choose the vendor.', { exact: true })).toBeVisible();
    await expect(page.getByText('Choose where the goods go.')).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Vendor' })).toBeFocused();
    await expectNoAxeViolations(page);
    await chooseVendor(page, SNAPSHOT_VENDORS.cables);
    await page.getByLabel('Deliver to').selectOption({ label: STOCK_JOURNEY.hub.name });
    await expect(page.getByText('Choose where the goods go.')).toHaveCount(0);
    await addItem(page, 'Solar cable 4 sq mm');
    const quantity = page.getByLabel('Quantity');
    await expect(quantity).toBeFocused();
    await expect(quantity).toHaveValue('');
    // The rate's box starts empty; the vendor's quote is taken by a press, or another rate typed.
    const rate = page.getByLabel('Rate before GST');
    await expect(rate).toHaveValue('');
    await expect(page.getByText(/^The vendor quotes ₹71\.00, valid until /)).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: /^Take the quote for / }).click();
    await expect(rate).toHaveValue('71');
    await expect(rate).toBeFocused();
    await expect(page.getByText(/^Taken from the vendor’s quote, valid until /)).toBeVisible();
    await quantity.fill('many');
    await button(page, 'Save the draft').click();
    await expect(
      page.getByText('Enter a number above zero, with up to three decimals.'),
    ).toBeVisible();
    await expect(quantity).toBeFocused();
    await quantity.fill('100');
    await rate.fill('72.50');
    await expectNoAxeViolations(page);
    await button(page, 'Save the draft').click();

    await expect(orderPage(page)).toBeVisible();
    await expect(page.getByText('To approve', { exact: true }).first()).toBeVisible();
    // 100 m at ₹72.50 within Rajasthan at 18 %: ₹7,250 + ₹652.50 + ₹652.50.
    await expect(page.getByText('₹7,250.00').filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText('₹8,555.00').filter({ visible: true }).first()).toBeVisible();
    // A draft never prints: its PDF is not offered, and its address answers not found.
    await expect(page.getByRole('button', { name: 'Download the PDF' })).toHaveCount(0);
    const draftPdf = await page.request.get(`${new URL(page.url()).pathname}/pdf`);
    expect(draftPdf.status()).toBe(404);
    // Nobody approves an order they drafted, unless they are an Executive: the page says who can.
    await expect(page.getByText('You drafted it, so somebody else must')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Approve/ })).toHaveCount(0);
    await expectNoAxeViolations(page);

    // The draft's own form opens with what it has, and a saved change shows on the order.
    await page.getByRole('link', { name: 'Change the draft' }).filter({ visible: true }).click();
    await expect(page.getByRole('heading', { name: /^Change / })).toBeVisible();
    const again = await hydrated(page.getByLabel('Quantity'));
    await expect(again).toHaveValue('100');
    await expect(page.getByLabel('Rate before GST')).toHaveValue('72.5');
    await again.fill('200');
    await expectNoAxeViolations(page);
    await button(page, 'Save changes').click();
    await expect(page.getByText('₹14,500.00').filter({ visible: true }).first()).toBeVisible();
  });

  test('is asked before the items of an order are lost, and keeps the keyboard’s place', async ({
    page,
  }) => {
    // Opened from the list, so that Back has a page of the app to go to.
    await page.goto('/procurement');
    await page.getByRole('link', { name: 'New purchase order' }).click();
    await chooseVendor(page, SNAPSHOT_VENDORS.cables);
    await addItem(page, 'Solar cable 4 sq mm');
    await addItem(page, PURCHASE_ORDER_JOURNEY.pump.name);
    const takeOff = page.getByRole('button', { name: /^Remove / });
    await expect(takeOff).toHaveCount(2);
    await takeOff.first().click();
    await expect(takeOff).toHaveCount(1);
    await expect(takeOff).toBeFocused();

    // Another vendor takes the items with it, so it asks, and keeping the vendor changes nothing.
    const change = page.getByRole('button', { name: 'Change the vendor' });
    const vendor = page.getByRole('textbox', { name: 'Vendor', exact: true });
    await change.click();
    const asked = page.getByRole('alertdialog', { name: 'Change the vendor?' });
    await expectNoAxeViolations(page);
    await asked.getByRole('button', { name: 'Keep this vendor' }).click();
    await expect(asked).toHaveCount(0);
    await expect(vendor).toHaveValue(SNAPSHOT_VENDORS.cables);
    await expect(change).toBeFocused();
    await expect(takeOff).toHaveCount(1);

    // Leaving asks too: by Not now, by the browser's own Back as often as it is pressed, and by any
    // link of the app.
    const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
    const notNow = page.getByRole('link', { name: 'Not now' }).filter({ visible: true });
    await notNow.click();
    await expectNoAxeViolations(page);
    await leave.getByRole('button', { name: 'Keep editing' }).click();
    await expect(leave).toHaveCount(0);
    await expect(notNow).toBeFocused();
    await expect(page).toHaveURL(/\/procurement\/orders\/new$/);
    const history = await browserHistory(page);
    for (let i = 0; i < 2; i += 1) {
      await history.back();
      await expect(leave).toBeVisible();
      await expect(page).toHaveURL(/\/procurement\/orders\/new$/);
      await leave.getByRole('button', { name: 'Keep editing' }).click();
      await expect(leave).toHaveCount(0);
      await expect(takeOff).toHaveCount(1);
    }
    const away = page.locator('a[href^="/"]:not([href*="#"])').filter({ visible: true }).first();
    await away.click();
    await expect(leave).toBeVisible();
    await expect(page).toHaveURL(/\/procurement\/orders\/new$/);
    await leave.getByRole('button', { name: 'Keep editing' }).click();

    await change.click();
    await asked.getByRole('button', { name: 'Change the vendor' }).click();
    await expect(takeOff).toHaveCount(0);
    await expect(page.getByRole('combobox', { name: 'Vendor' })).toBeFocused();
    await chooseVendor(page, SNAPSHOT_VENDORS.solar);

    await notNow.click();
    await leave.getByRole('button', { name: 'Leave' }).click();
    await expect(page).toHaveURL(/\/procurement\/orders$/);
    await expect(leave).toHaveCount(0);

    // With nothing typed it goes at once.
    await page.getByRole('link', { name: 'New purchase order' }).click();
    await hydrated(page.getByRole('combobox', { name: 'Vendor' }));
    await notNow.click();
    await expect(page).toHaveURL(/\/procurement\/orders$/);
    await expect(leave).toHaveCount(0);
  });

  test('sends an approved order by email to the supplier’s person', async ({ page }) => {
    const number = PURCHASE_ORDER_JOURNEY.emailNo[projectName()];
    await page.goto(`/procurement/orders/${PURCHASE_ORDER_IDS.emailOrders[projectName()]}`);
    await expect(orderPage(page, number)).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Send by email' }))).click();
    const dialog = page.getByRole('alertdialog', { name: `Email purchase order ${number}?` });
    await expect(dialog).toBeVisible();
    const { name, email } = PURCHASE_ORDER_JOURNEY.emailContact;
    await expect(dialog.getByLabel('Send to')).toHaveValue(PURCHASE_ORDER_IDS.emailContact);
    await expect(dialog.getByRole('option', { name: `${name} (${email})` })).toHaveCount(1);
    await expectNoAxeViolations(page);
    await snap(page, 'purchase-order-email-dialog');
    await dialog.getByRole('button', { name: 'Send email' }).click();
    await expect(
      page.getByText(`Purchase order ${number} sent. Its PDF is on its way by email.`),
    ).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByText('On its way', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send by email' })).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('receives the sent order of two pumps by scanning every serial', async ({ page }) => {
    const orderId = PURCHASE_ORDER_IDS.orders[projectName()];
    await page.goto(`/procurement/orders/${orderId}`);
    await expect(orderPage(page, PURCHASE_ORDER_JOURNEY.receiveNo[projectName()])).toBeVisible();
    await page.getByRole('link', { name: 'Receive the goods' }).click();
    await expect(page.getByRole('heading', { name: 'Receive goods', level: 1 })).toBeVisible();

    const [first, second] = serials();
    const pump = PURCHASE_ORDER_JOURNEY.pump.name;
    // The count starts empty, with what was ordered beside it, and an empty receipt is not saved.
    const count = await hydrated(page.getByLabel('How many came'));
    await expect(count).toHaveValue('');
    await expect(page.getByText('2 pieces ordered')).toBeVisible();
    await button(page, 'Save the receipt').click();
    await expect(page.getByText('Enter how many came of at least one item.')).toBeVisible();
    await expect(count).toBeFocused();
    await count.fill('3');
    await expect(page.getByText('That is 1 more than the order waits for.')).toBeVisible();
    await expectNoAxeViolations(page);
    await count.fill('2');
    await expect(page.getByText('That is 1 more than the order waits for.')).toHaveCount(0);

    // While a serial number is missing the main button scans, and the line says how many are left.
    await expect(button(page, 'Save the receipt')).toHaveCount(0);
    await expect(page.getByText('Scan 2 more serial numbers.')).toBeVisible();
    const scan = page.getByLabel('Serial numbers', { exact: true });
    await button(page, 'Scan a serial number').click();
    if (projectName() === 'phone') {
      const camera = page.getByRole('dialog', { name: 'Scan with the camera' });
      await camera.getByRole('button', { name: 'Done' }).click();
      await expect(camera).toHaveCount(0);
    } else {
      await expect(scan).toBeFocused();
    }
    await scan.fill('4006381333931');
    await scan.press('Enter');
    await expect(page.getByText('does not look like this item’s serials')).toBeVisible();
    await scan.fill(first);
    await scan.press('Enter');
    await expect(page.getByText('Scan 1 more serial number.')).toBeVisible();
    await scan.fill(first);
    await scan.press('Enter');
    await expect(page.getByText(`${first} is already in the list`)).toBeVisible();
    await expectNoAxeViolations(page);

    // One pump counted: the question says what goes in and what is still to come before it is saved.
    await count.fill('1');
    await button(page, 'Save the receipt').click();
    const asked = page.getByRole('alertdialog', { name: 'Save this receipt?' });
    await expect(asked.getByText('Into stock: 1 piece.')).toBeVisible();
    await expect(asked.getByText(`Still to come: ${pump}: 1 piece.`)).toBeVisible();
    await expectNoAxeViolations(page);
    await asked.getByRole('button', { name: 'Keep counting' }).click();
    await expect(button(page, 'Save the receipt')).toBeFocused();
    await count.fill('2');

    await scan.fill(second);
    await scan.press('Enter');
    await expect(page.getByText('All 2 are scanned.')).toBeVisible();
    await page.getByLabel('Number on the vendor’s invoice').fill('MC/2026/0042');
    // Leaving what was counted asks first.
    await page.getByRole('link', { name: 'Not now' }).filter({ visible: true }).click();
    const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
    await leave.getByRole('button', { name: 'Keep editing' }).click();
    await button(page, 'Save the receipt').click();
    await expect(asked.getByText('Nothing is still to come on this order.')).toBeVisible();
    await asked.getByRole('button', { name: 'Save the receipt' }).click();

    await expect(page.getByText('All the goods came in')).toBeVisible();
    // An old address of its receiving page leads to the order.
    await page.goto(`/procurement/orders/${orderId}/receive`);
    await expect(page).toHaveURL(new RegExp(`/procurement/orders/${orderId}$`));
    await expect(page.getByText('Vendor’s invoice MC/2026/0042.')).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('two people on one order', () => {
  test.use(signedInAs('inventoryManager'));

  test('what one changed is told to the other, who keeps what they wrote and goes on', async ({
    page,
    browser,
  }) => {
    await page.goto('/procurement/orders/new');
    await chooseVendor(page, SNAPSHOT_VENDORS.cables);
    await page.getByLabel('Deliver to').selectOption({ label: STOCK_JOURNEY.hub.name });
    await addItem(page, 'Solar cable 4 sq mm');
    await page.getByLabel('Quantity').fill('100');
    await page.getByLabel('Rate before GST').fill('72.50');
    await button(page, 'Save the draft').click();
    await expect(orderPage(page)).toBeVisible();
    const order = new URL(page.url()).pathname;
    const change = page.getByRole('link', { name: 'Change the draft' }).filter({ visible: true });
    await (await hydrated(change)).click();
    const quantity = await hydrated(page.getByLabel('Quantity'));
    const note = page.getByLabel('Note to the vendor');
    await note.fill('Call the hub before unloading.');

    // The Executive has the same draft open, and saves first.
    const elsewhere = await browser.newContext(signedInAs('executive'));
    const colleague = await elsewhere.newPage();
    await colleague.goto(`${order}/edit`);
    await (await hydrated(colleague.getByLabel('Quantity'))).fill('200');
    await button(colleague, 'Save changes').click();
    await expect(orderPage(colleague)).toBeVisible();

    await button(page, 'Save changes').click();
    const told = page.getByRole('group', { name: 'This changed while it was open on your screen' });
    await expect(told).toBeFocused();
    await expect(told).toContainText('Arvind Mehta');
    await expect(told).toContainText('100 metres at ₹72.50');
    await expect(told).toContainText('200 metres at ₹72.50');
    await expect(quantity).toHaveValue('200');
    await expect(note).toHaveValue('Call the hub before unloading.');
    await expectNoAxeViolations(page);
    await button(page, 'Save changes').click();
    await expect(orderPage(page)).toBeVisible();
    await expect(page.getByText('₹14,500.00').filter({ visible: true }).first()).toBeVisible();

    // It is approved while the other one is asked whether to cancel it.
    await (await hydrated(page.getByRole('button', { name: /^More actions for / }))).click();
    await page.getByRole('menuitem', { name: 'Cancel the order' }).click();
    const asked = page.getByRole('alertdialog', { name: /^Cancel purchase order / });
    await asked.getByLabel('Reason').fill('Ordered twice.');
    await colleague.goto(order);
    await (await hydrated(colleague.getByRole('button', { name: /^Approve ₹/ }))).click();
    await colleague
      .getByRole('alertdialog')
      .getByRole('button', { name: 'Approve the order' })
      .click();
    await expect(colleague.getByText('To send', { exact: true }).first()).toBeVisible();
    await elsewhere.close();

    await asked.getByRole('button', { name: 'Cancel the order' }).click();
    const moved = asked.getByRole('group', {
      name: 'This changed while it was open on your screen',
    });
    await expect(moved).toBeFocused();
    await expect(moved).toContainText('To approve');
    await expect(moved).toContainText('To send');
    await expect(asked.getByLabel('Reason')).toHaveValue('Ordered twice.');
    await expectNoAxeViolations(page);
    await asked.getByRole('button', { name: 'Cancel the order' }).click();
    await expect(page.getByText('This order is cancelled')).toBeVisible();
  });
});

test.describe('as the Executive of every company', () => {
  test.use(signedInAs('executive'));

  test('chooses the company, and is asked before approving and marking sent', async ({ page }) => {
    await page.goto('/procurement/orders');
    await (await hydrated(page.getByRole('link', { name: 'New purchase order' }))).click();
    await expect(page.getByRole('heading', { name: 'New purchase order', level: 1 })).toBeVisible();
    // The top bar says All companies, so the order starts with none.
    await hydrated(page.getByRole('combobox', { name: 'Vendor' }));
    const companies = page.getByRole('group', { name: 'Which company buys?' });
    await expect(companies.locator('input:checked')).toHaveCount(0);
    await button(page, 'Save the draft').click();
    await expect(page.getByText('Choose the company that buys.')).toBeVisible();
    await companies.getByText('Shakti Supreme', { exact: true }).click();
    await expect(page.getByText('Choose the company that buys.')).toHaveCount(0);
    await chooseVendor(page, SNAPSHOT_VENDORS.cables);
    await page.getByLabel('Deliver to').selectOption({ label: STOCK_JOURNEY.hub.name });
    await addItem(page, 'Solar cable 4 sq mm');
    await page.getByLabel('Quantity').fill('100');
    await page.getByLabel('Rate before GST').fill('72.50');
    await expectNoAxeViolations(page);
    await button(page, 'Save the draft').click();
    await expect(orderPage(page)).toBeVisible();

    const approve = await hydrated(page.getByRole('button', { name: /^Approve ₹/ }));
    await approve.click();
    const asked = page.getByRole('alertdialog', { name: /^Approve purchase order / });
    await expect(
      asked.getByText(`It goes to ${SNAPSHOT_VENDORS.cables}, for ₹8,555.00 with GST.`),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await asked.getByRole('button', { name: 'Not now' }).click();
    await expect(approve).toBeFocused();
    await expect(page.getByText('To approve', { exact: true }).first()).toBeVisible();
    // The order changes in another tab while this one is open: the question names what it is now.
    const changeTo = async (quantity: string) => {
      const tab = await page.context().newPage();
      await tab.goto(`${new URL(page.url()).pathname}/edit`);
      await (await hydrated(tab.getByLabel('Quantity'))).fill(quantity);
      await button(tab, 'Save changes').click();
      await expect(orderPage(tab)).toBeVisible();
      await tab.close();
    };
    await changeTo('400');
    await approve.click();
    await expect(asked.getByText('for ₹34,220.00 with GST')).toBeVisible();
    await expect(asked.getByText('The order changed while this page was open.')).toBeVisible();
    await expectNoAxeViolations(page);
    await asked.getByRole('button', { name: 'Not now' }).click();
    await expect(page.getByRole('main')).toContainText('₹34,220.00');

    // It changes once more while the question stands: nothing is approved, the page reads the order
    // again, and the question asked anew names the new total.
    await approve.click();
    await expect(asked.getByText('for ₹34,220.00 with GST')).toBeVisible();
    await changeTo('200');
    await asked.getByRole('button', { name: 'Approve the order' }).click();
    await expect(page.getByText('This order changed while the page was open.')).toBeVisible();
    await expect(asked).toHaveCount(0);
    await expect(page.getByRole('main')).toContainText('₹17,110.00');
    await expect(page.getByText('To approve', { exact: true }).first()).toBeVisible();
    await approve.click();
    await expect(asked.getByText('for ₹17,110.00 with GST')).toBeVisible();
    await asked.getByRole('button', { name: 'Not now' }).click();
    await changeTo('400');
    await page.reload();
    await hydrated(approve);

    // A refusal whose answer never comes is not shown again as a new one.
    await approve.click();
    await expect(asked.getByText('The order changed while this page was open.')).toHaveCount(0);
    await page.route('**/procurement/orders/**', (route) =>
      route.request().method() === 'POST' ? route.abort() : route.continue(),
    );
    await asked.getByRole('button', { name: 'Approve the order' }).click();
    await expect(asked.getByRole('alert')).toBeVisible();
    await asked.getByRole('button', { name: 'Not now' }).click();
    await page.unroute('**/procurement/orders/**');
    await approve.click();
    await expect(asked.getByText('for ₹34,220.00 with GST')).toBeVisible();
    await expect(asked.getByRole('alert')).toHaveCount(0);
    // A double press approves once: the second finds the button held.
    await asked.getByRole('button', { name: 'Approve the order' }).dblclick();
    await expect(asked).toHaveCount(0);
    await expect(page.getByText('To send', { exact: true }).first()).toBeVisible();

    const sent = page.getByRole('button', { name: 'Mark as sent', exact: true });
    await sent.click();
    const marking = page.getByRole('alertdialog', { name: /^Mark purchase order .* as sent\?$/ });
    await expect(marking.getByText(`It goes to ${SNAPSHOT_VENDORS.cables}`)).toBeVisible();
    await expect(marking.getByText('₹34,220.00')).toBeVisible();
    await expectNoAxeViolations(page);
    await marking.getByRole('button', { name: 'Mark as sent' }).dblclick();
    await expect(marking).toHaveCount(0);
    await expect(page.getByText('On its way', { exact: true }).first()).toBeVisible();
    await expect(sent).toHaveCount(0);
    // The keyboard is at what the order waits for next, not at the top of the page.
    await expect(
      page
        .getByRole('group', { name: /^What purchase order .* waits for$/ })
        .and(page.locator(':focus, :has(:focus)')),
    ).toHaveCount(1);

    // Two people count the same goods: the second is told before anything of theirs is saved.
    const address = new URL(page.url()).pathname;
    const count = 'How many came';
    const counts = async (tab: Page, quantity: string) => {
      await tab.goto(`${address}/receive`);
      await (await hydrated(tab.getByLabel(count))).fill(quantity);
    };
    const colleague = await page.context().newPage();
    await counts(page, '100');
    await counts(colleague, '100');
    const question = (tab: Page) => tab.getByRole('alertdialog', { name: 'Save this receipt?' });
    await button(colleague, 'Save the receipt').click();
    await question(colleague).getByRole('button', { name: 'Save the receipt' }).click();
    await expect(orderPage(colleague)).toBeVisible();
    await colleague.close();
    await button(page, 'Save the receipt').click();
    await question(page).getByRole('button', { name: 'Save the receipt' }).click();
    const told = page.getByRole('group', {
      name: 'Somebody received goods while you were counting',
    });
    await expect(told).toBeFocused();
    await expect(told.getByText('100 metres')).toBeVisible();
    await expect(told.getByText(/ saved SS\/GRN\/.* on /)).toBeVisible();
    await expect(page.getByLabel(count)).toHaveValue('100');
    await expectNoAxeViolations(page);
    await button(page, 'Save the receipt').click();
    await expect(
      question(page).getByText(/^Already in since you began to count: Solar cable 4 sq mm: 100/),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await question(page).getByRole('button', { name: 'Keep counting' }).click();
    await page.getByRole('link', { name: 'Not now' }).filter({ visible: true }).click();
    await page
      .getByRole('dialog', { name: 'Leave without saving?' })
      .getByRole('button', { name: 'Leave' })
      .click();
    await expect(page.getByRole('main')).toContainText('100 of 400 metres');

    // The old link to change the order, approved by now, leads to the order as well.
    await page.goto(`${address}/edit`);
    await expect(page).toHaveURL(new RegExp(`${address}$`));
  });
});

test.describe('as the Executive who narrows the top bar while writing an order', () => {
  test.use(signedInAs('executive'));

  test('saves it once for that company, and is told when it has moved on', async ({ page }) => {
    await page.goto('/procurement/orders/new');
    // Another company is chosen, then the top bar is narrowed: the order is the top bar's.
    await hydrated(page.getByRole('combobox', { name: 'Vendor' }));
    const companies = page.getByRole('group', { name: 'Which company buys?' });
    await companies.getByText('Shakti Motor Pumps', { exact: true }).click();
    // What was chosen would go with the company, so the top bar asks first.
    await page.getByRole('button', { name: /^Showing .*\. Choose a company$/ }).click();
    await page.getByRole('menuitemradio', { name: 'Shakti Supreme' }).click();
    const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
    await leave.getByRole('button', { name: 'Leave' }).click();
    await expect(
      page.getByRole('button', { name: 'Showing Shakti Supreme. Choose a company' }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(companies).toHaveCount(0);
    await chooseVendor(page, SNAPSHOT_VENDORS.cables);
    await page.getByLabel('Deliver to').selectOption({ label: STOCK_JOURNEY.hub.name });
    await addItem(page, 'Solar cable 4 sq mm');
    await page.getByLabel('Quantity').fill('10');
    await page.getByLabel('Rate before GST').fill('72.50');

    // The order's sheet is slow to open: Save stays held, so a second press makes no second draft.
    let open: () => void = () => undefined;
    const opened = new Promise<void>((resolve) => {
      open = resolve;
    });
    await page.route(/\/procurement\/orders\/[0-9a-f-]{36}/, async (route) => {
      await opened;
      await route.continue();
    });
    const save = button(page, 'Save the draft');
    await save.click();
    await expect(page.getByText(/^Purchase order .* saved as a draft\.$/)).toBeVisible();
    await expect(save).toBeDisabled();
    open();
    await expect(orderPage(page, 'SS/')).toBeVisible();

    // Approved in another tab meanwhile: no question is asked, and the sheet shows where it stands.
    const approve = await hydrated(page.getByRole('button', { name: /^Approve ₹/ }));
    const other = await page.context().newPage();
    await other.goto(page.url());
    await (await hydrated(other.getByRole('button', { name: /^Approve ₹/ }))).click();
    await other.getByRole('alertdialog').getByRole('button', { name: 'Approve the order' }).click();
    await expect(other.getByText('To send', { exact: true }).first()).toBeVisible();
    await other.close();
    await approve.click();
    await expect(page.getByText('This order changed while the page was open.')).toBeVisible();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(page.getByText('To send', { exact: true }).first()).toBeVisible();
    await expect(approve).toHaveCount(0);
  });
});

test.describe('as the Executive of the snapshot company', () => {
  test.use(signedInAs('snapshotExecutive'));

  test('sees the order sheet with its rates and totals', async ({ page }) => {
    await page.goto(`/procurement/orders/${PURCHASE_ORDER_IDS.snapshotOrder}`);
    await expect(orderPage(page, PURCHASE_ORDER_JOURNEY.snapshotNo)).toBeVisible();
    await expect(page.getByText('₹70.25').filter({ visible: true }).first()).toBeVisible();
    // 300 m at ₹70.25 within Rajasthan at 18 %: ₹21,075 + ₹1,896.75 + ₹1,896.75 = ₹24,868.50.
    await expect(page.getByText('₹24,869.00').filter({ visible: true }).first()).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'purchase-order-sheet');
    // Download the PDF asks the render worker for the PDF (here, in the app's own process) and saves
    // the stored file once it is there.
    const download = page.waitForEvent('download');
    await (await hydrated(page.getByRole('button', { name: 'Download the PDF' }))).click();
    expect((await download).suggestedFilename()).toBe(
      `Purchase order ${PURCHASE_ORDER_JOURNEY.snapshotNo.replaceAll('/', '-')}.pdf`,
    );
    const pdf = await page.request.get(
      `/procurement/orders/${PURCHASE_ORDER_IDS.snapshotOrder}/pdf`,
    );
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()['content-type']).toBe('application/pdf');
  });
});

test.describe('as the General Manager of the snapshot company', () => {
  test.use(signedInAs('snapshotManager'));

  test('sees orders and the order sheet with no rate or amount anywhere', async ({ page }) => {
    // The address the list had for its approved orders opens those that wait to be sent.
    await page.goto('/procurement/orders?state=approved');
    const order = page
      .getByRole('row', { name: new RegExp(PURCHASE_ORDER_JOURNEY.snapshotNo) })
      .or(page.getByRole('listitem').filter({ hasText: PURCHASE_ORDER_JOURNEY.snapshotNo }))
      .filter({ visible: true });
    await expect(order).toBeVisible();
    await expect(page.getByRole('link', { name: 'New purchase order' })).toHaveCount(0);
    // No amount, and nothing to say that there is one: no column and no line for the total.
    await expect(page.getByText('₹')).toHaveCount(0);
    await expect(page.getByText(/total/i)).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'purchase-orders-list');

    await order.getByRole('link').first().click();
    await expect(orderPage(page, PURCHASE_ORDER_JOURNEY.snapshotNo)).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Rate' })).toHaveCount(0);
    await expect(page.getByText('₹')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Approve/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Mark as sent' })).toHaveCount(0);
    // The PDF prints the rates, so it is neither offered nor served to the General Manager.
    await expect(page.getByRole('button', { name: 'Download the PDF' })).toHaveCount(0);
    const pdf = await page.request.get(
      `/procurement/orders/${PURCHASE_ORDER_IDS.snapshotOrder}/pdf`,
    );
    expect(pdf.status()).toBe(404);
    await expectNoAxeViolations(page);
    await snap(page, 'purchase-order-sheet-no-rates');

    // What came in, at the address the receipts had.
    await page.goto('/procurement/receipts');
    await expect(
      page
        .getByRole('navigation', { name: 'Views of the purchase orders' })
        .getByRole('link', { name: /^Received/ }),
    ).toHaveAttribute('aria-current', 'page');
    await expect(page.getByText('₹')).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});
