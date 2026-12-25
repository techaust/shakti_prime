import { browserHistory } from './support/browser-history';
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

test.describe('as the Inventory Manager of company 1', () => {
  test.use(signedInAs('inventoryManager'));

  test('drafts a purchase order with its rate and sees the tax split', async ({ page }) => {
    await page.goto('/procurement/orders');
    await expect(page.getByRole('heading', { name: 'Purchase orders', level: 1 })).toBeVisible();
    const tabs = page.getByRole('navigation', { name: 'Procurement pages' });
    await expect(tabs.getByRole('link', { name: 'Purchase orders' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expectNoAxeViolations(page);

    await page.getByRole('link', { name: 'New purchase order' }).click();
    await expect(page.getByRole('heading', { name: 'New purchase order', level: 1 })).toBeVisible();
    const vendor = await hydrated(page.getByLabel('Vendor', { exact: true }));
    // One company in the top bar needs no choice; of several hubs none is chosen for the person.
    await expect(page.getByLabel('Company', { exact: true })).toHaveCount(0);
    await expect(page.getByLabel('Deliver to')).toHaveValue('');
    await vendor.selectOption({ label: SNAPSHOT_VENDORS.cables });
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText('Choose the hub the goods go to.')).toBeVisible();
    await page.getByLabel('Deliver to').selectOption({ label: STOCK_JOURNEY.hub.name });
    await expect(page.getByText('Choose the hub the goods go to.')).toHaveCount(0);
    await page.getByLabel('Add an item').selectOption({ label: 'Solar cable 4 sq mm (JRN-CBL-4)' });
    await page.getByLabel('Quantity').fill('100');
    await page.getByLabel('Rate before GST').fill('72.50');
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Save draft' }).click();

    await expect(page.getByRole('heading', { name: /^Purchase order / })).toBeVisible();
    await expect(page.getByText('Draft', { exact: true })).toBeVisible();
    // 100 m at ₹72.50 within Rajasthan at 18 %: ₹7,250 + ₹652.50 + ₹652.50.
    await expect(page.getByText('₹7,250.00').first()).toBeVisible();
    await expect(page.getByText('₹8,555.00')).toBeVisible();
    // A draft never prints: no Download PDF, and its PDF address answers not found.
    await expect(page.getByRole('button', { name: 'Download PDF' })).toHaveCount(0);
    const draftPdf = await page.request.get(`${new URL(page.url()).pathname}/pdf`);
    expect(draftPdf.status()).toBe(404);
    // Nobody approves an order they drafted, unless they are an Executive: the sheet says who can.
    await expect(page.getByText('You drafted this order, so someone else must')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('is asked before the lines of an order are lost, and keeps the keyboard’s place', async ({
    page,
  }) => {
    // Opened from the list, so Back has a page of the app to go to.
    await page.goto('/procurement/orders');
    await (await hydrated(page.getByRole('link', { name: 'New purchase order' }))).click();
    const vendor = await hydrated(page.getByLabel('Vendor', { exact: true }));
    await vendor.selectOption({ label: SNAPSHOT_VENDORS.cables });
    const add = page.getByLabel('Add an item');
    await add.selectOption({ label: 'Solar cable 4 sq mm (JRN-CBL-4)' });
    await add.selectOption({
      label: `${PURCHASE_ORDER_JOURNEY.pump.name} (${PURCHASE_ORDER_JOURNEY.pump.sku})`,
    });
    const removes = page.getByRole('button', { name: /^Remove / });
    await expect(removes).toHaveCount(2);
    await removes.first().click();
    await expect(removes).toHaveCount(1);
    await expect(removes).toBeFocused();

    // Another vendor takes the lines with it, so it asks, and Not now changes nothing.
    const chosen = await vendor.inputValue();
    await vendor.selectOption({ label: PURCHASE_ORDER_JOURNEY.emailVendor });
    const change = page.getByRole('dialog', { name: 'Change the vendor' });
    await expectNoAxeViolations(page);
    await change.getByRole('button', { name: 'Not now' }).click();
    await expect(change).toHaveCount(0);
    await expect(vendor).toHaveValue(chosen);
    await expect(vendor).toBeFocused();
    await expect(removes).toHaveCount(1);

    // Leaving asks too: by the form's Back, by the browser's own as often as it is pressed, and by
    // any link of the app.
    const back = page.getByRole('button', { name: 'Back', exact: true });
    await back.click();
    const leave = page.getByRole('dialog', { name: 'Leave without saving?' });
    await expect(leave).toBeVisible();
    await expectNoAxeViolations(page);
    await leave.getByRole('button', { name: 'Keep editing' }).click();
    await expect(leave).toHaveCount(0);
    await expect(back).toBeFocused();
    await expect(page).toHaveURL(/\/procurement\/orders\/new$/);
    const history = await browserHistory(page);
    for (let i = 0; i < 2; i += 1) {
      await history.back();
      await expect(leave).toBeVisible();
      await expect(page).toHaveURL(/\/procurement\/orders\/new$/);
      await leave.getByRole('button', { name: 'Keep editing' }).click();
      await expect(leave).toHaveCount(0);
      await expect(removes).toHaveCount(1);
    }
    const away = page.locator('a[href^="/"]:not([href*="#"])').filter({ visible: true }).first();
    await away.click();
    await expect(leave).toBeVisible();
    await expect(page).toHaveURL(/\/procurement\/orders\/new$/);
    await leave.getByRole('button', { name: 'Keep editing' }).click();

    await vendor.selectOption({ label: PURCHASE_ORDER_JOURNEY.emailVendor });
    await change.getByRole('button', { name: 'Change vendor' }).click();
    await expect(removes).toHaveCount(0);
    await expect(vendor).not.toHaveValue(chosen);

    await away.click();
    await leave.getByRole('button', { name: 'Leave' }).click();
    await expect(page).not.toHaveURL(/\/procurement\/orders\/new$/);
    await expect(leave).toHaveCount(0);

    // Leave after the form's Back goes to the page before, asked once; with nothing typed at once.
    await page.goto('/procurement/orders');
    const start = page.getByRole('link', { name: 'New purchase order' });
    await (await hydrated(start)).click();
    await (await hydrated(vendor)).selectOption({ label: SNAPSHOT_VENDORS.cables });
    await back.click();
    await leave.getByRole('button', { name: 'Leave' }).click();
    await expect(page).toHaveURL(/\/procurement\/orders$/);
    await expect(leave).toHaveCount(0);
    await (await hydrated(start)).click();
    await (await hydrated(back)).click();
    await expect(page).toHaveURL(/\/procurement\/orders$/);
    await expect(leave).toHaveCount(0);
  });

  test('sends an approved order by email to the supplier’s person', async ({ page }) => {
    const number = PURCHASE_ORDER_JOURNEY.emailNo[projectName()];
    await page.goto(`/procurement/orders/${PURCHASE_ORDER_IDS.emailOrders[projectName()]}`);
    await expect(page.getByRole('heading', { name: `Purchase order ${number}` })).toBeVisible();
    await (await hydrated(page.getByRole('button', { name: 'Send by email' }))).click();
    const dialog = page.getByRole('dialog', { name: `Email purchase order ${number}` });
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
    await expect(page.getByText('Sent', { exact: true }).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send by email' })).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test('receives the sent order of two pumps by scanning every serial', async ({ page }) => {
    const orderId = PURCHASE_ORDER_IDS.orders[projectName()];
    await page.goto(`/procurement/orders/${orderId}`);
    await expect(
      page.getByRole('heading', {
        name: `Purchase order ${PURCHASE_ORDER_JOURNEY.receiveNo[projectName()]}`,
      }),
    ).toBeVisible();
    await page.getByRole('link', { name: 'Receive goods' }).click();
    await expect(page.getByRole('heading', { name: /^Receive goods on / })).toBeVisible();

    const [first, second] = serials();
    // The count starts empty, with what is still to come beside it.
    const count = await hydrated(page.getByLabel('Received now (Piece)'));
    await expect(count).toHaveValue('');
    await expect(page.getByText('2 still to come, of 2 ordered.')).toBeVisible();
    await page.getByRole('button', { name: 'Save receipt' }).click();
    await expect(page.getByText('Enter what came in on at least one line.')).toBeVisible();
    await count.fill('3');
    await page.getByRole('button', { name: 'Save receipt' }).click();
    await expect(page.getByText('is 1 more than the order still expects')).toBeVisible();
    await count.fill('2');
    await expect(page.getByText('is 1 more than the order still expects')).toHaveCount(0);
    const scan = await hydrated(page.getByLabel('Serial numbers'));
    await scan.fill('4006381333931');
    await scan.press('Enter');
    await expect(page.getByText('does not look like this item’s serials')).toBeVisible();
    await scan.fill(first);
    await scan.press('Enter');
    await expect(page.getByText('1 of 2 scanned')).toBeVisible();
    await scan.fill(first);
    await scan.press('Enter');
    await expect(page.getByText(`${first} is already in the list`)).toBeVisible();
    await expectNoAxeViolations(page);
    // One serial short: refused before anything is saved.
    await page.getByRole('button', { name: 'Save receipt' }).click();
    await expect(page.getByText('Scan a serial for every unit of Journey pump 5 HP')).toBeVisible();

    // One pump counted: what is short is shown before anything is saved.
    await count.fill('1');
    await page.getByRole('button', { name: 'Save receipt' }).click();
    const short = page.getByRole('dialog', { name: 'Less came in than was ordered' });
    await expect(
      short.getByText('Journey pump 5 HP: 1 came in, 2 expected, 1 short'),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await short.getByRole('button', { name: 'Not now' }).click();
    await expect(page.getByRole('button', { name: 'Save receipt' })).toBeFocused();
    await count.fill('2');

    await scan.fill(second);
    await scan.press('Enter');
    await expect(page.getByText('2 of 2 scanned')).toBeVisible();
    await page.getByLabel('Vendor’s invoice number').fill('MC/2026/0042');
    await page.getByRole('button', { name: 'Save receipt' }).click();

    await expect(page.getByText('Received', { exact: true }).first()).toBeVisible();
    const receipts = dataGrid(page, 'Goods receipts');
    await expect(rowOf(receipts, 'MC/2026/0042')).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('as the Executive of every company', () => {
  test.use(signedInAs('executive'));

  test('chooses the company, and is asked before approving and marking sent', async ({ page }) => {
    await page.goto('/procurement/orders');
    await (await hydrated(page.getByRole('link', { name: 'New purchase order' }))).click();
    // The list has a Company of its own, so the form's is read once the form's page is open.
    await expect(page.getByRole('heading', { name: 'New purchase order', level: 1 })).toBeVisible();
    // The top bar says All companies, so the order starts with none.
    const company = await hydrated(page.getByLabel('Company', { exact: true }));
    await expect(company).toHaveValue('');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByText('Choose the company this order is for.')).toBeVisible();
    await company.selectOption(String(STOCK_JOURNEY.entityId));
    await page
      .getByLabel('Vendor', { exact: true })
      .selectOption({ label: SNAPSHOT_VENDORS.cables });
    await page.getByLabel('Deliver to').selectOption({ label: STOCK_JOURNEY.hub.name });
    await page.getByLabel('Add an item').selectOption({ label: 'Solar cable 4 sq mm (JRN-CBL-4)' });
    await page.getByLabel('Quantity').fill('100');
    await page.getByLabel('Rate before GST').fill('72.50');
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(page.getByRole('heading', { name: /^Purchase order / })).toBeVisible();

    const approve = await hydrated(page.getByRole('button', { name: 'Approve', exact: true }));
    await approve.click();
    const asked = page.getByRole('dialog', { name: /^Approve purchase order / });
    await expect(
      asked.getByText(`This order is to ${SNAPSHOT_VENDORS.cables}, for ₹8,555.00 with GST.`),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await asked.getByRole('button', { name: 'Not now' }).click();
    await expect(approve).toBeFocused();
    await expect(page.getByText('Draft', { exact: true })).toBeVisible();
    // The order changes in another tab while this one is open: the question names what it is now.
    const changeTo = async (quantity: string) => {
      const tab = await page.context().newPage();
      await tab.goto(`${new URL(page.url()).pathname}/edit`);
      await (await hydrated(tab.getByLabel('Quantity'))).fill(quantity);
      await tab.getByRole('button', { name: 'Save changes' }).click();
      await expect(tab.getByRole('heading', { name: /^Purchase order / })).toBeVisible();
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
    await asked.getByRole('button', { name: 'Approve order' }).click();
    await expect(page.getByText('This order changed while the page was open.')).toBeVisible();
    await expect(asked).toHaveCount(0);
    await expect(page.getByRole('main')).toContainText('₹17,110.00');
    await expect(page.getByText('Draft', { exact: true })).toBeVisible();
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
    await asked.getByRole('button', { name: 'Approve order' }).click();
    await expect(asked.getByRole('alert')).toBeVisible();
    await asked.getByRole('button', { name: 'Not now' }).click();
    await page.unroute('**/procurement/orders/**');
    await approve.click();
    await expect(asked.getByText('for ₹34,220.00 with GST')).toBeVisible();
    await expect(asked.getByRole('alert')).toHaveCount(0);
    // A double press approves once: the second finds the button held.
    await asked.getByRole('button', { name: 'Approve order' }).dblclick();
    await expect(asked).toHaveCount(0);
    await expect(page.getByText('Approved', { exact: true }).first()).toBeVisible();

    const sent = page.getByRole('button', { name: 'Mark sent' });
    await sent.click();
    const marking = page.getByRole('dialog', { name: /^Mark purchase order .* sent$/ });
    await expect(marking.getByText(SNAPSHOT_VENDORS.cables)).toBeVisible();
    await expect(marking.getByText('₹34,220.00')).toBeVisible();
    await expectNoAxeViolations(page);
    await marking.getByRole('button', { name: 'Mark sent' }).dblclick();
    await expect(marking).toHaveCount(0);
    await expect(page.getByText('Sent', { exact: true }).first()).toBeVisible();
    await expect(sent).toHaveCount(0);
    // The keyboard is at the sheet's next action, not at the top of the page.
    await expect(
      page.getByRole('group', { name: /^Actions for purchase order / }).locator(':focus'),
    ).toHaveCount(1);
  });
});

test.describe('as the Executive who narrows the top bar while writing an order', () => {
  test.use(signedInAs('executive'));

  test('saves it once for that company, and is told when it has moved on', async ({ page }) => {
    await page.goto('/procurement/orders/new');
    // Another company is chosen, then the top bar is narrowed: the shell asks about the change
    // first, and the order is then the top bar's.
    const company = await hydrated(page.getByLabel('Company', { exact: true }));
    await company.selectOption({ label: 'Shakti Motor Pumps' });
    await page.getByRole('button', { name: 'Showing All companies. Choose a company' }).click();
    await page.getByRole('menuitemradio', { name: 'Shakti Supreme' }).click();
    const question = page.getByRole('dialog', { name: 'Leave without saving?' });
    await question.getByRole('button', { name: 'Leave' }).click();
    await expect(
      page.getByRole('button', { name: 'Showing Shakti Supreme. Choose a company' }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(company).toHaveCount(0);
    const vendor = await hydrated(page.getByLabel('Vendor', { exact: true }));
    await vendor.selectOption({ label: SNAPSHOT_VENDORS.cables });
    await page.getByLabel('Deliver to').selectOption({ label: STOCK_JOURNEY.hub.name });
    await page.getByLabel('Add an item').selectOption({ label: 'Solar cable 4 sq mm (JRN-CBL-4)' });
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
    const save = page.getByRole('button', { name: 'Save draft' });
    await save.click();
    await expect(page.getByText(/^Purchase order .* saved as a draft\.$/)).toBeVisible();
    await expect(save).toBeDisabled();
    open();
    await expect(page.getByRole('heading', { name: /^Purchase order SS\// })).toBeVisible();

    // Approved in another tab meanwhile: no question is asked, and the sheet shows where it stands.
    const approve = await hydrated(page.getByRole('button', { name: 'Approve', exact: true }));
    const other = await page.context().newPage();
    await other.goto(page.url());
    await (await hydrated(other.getByRole('button', { name: 'Approve', exact: true }))).click();
    await other.getByRole('dialog').getByRole('button', { name: 'Approve order' }).click();
    await expect(other.getByText('Approved', { exact: true }).first()).toBeVisible();
    await other.close();
    await approve.click();
    await expect(page.getByText('This order changed while the page was open.')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText('Approved', { exact: true }).first()).toBeVisible();
    await expect(approve).toHaveCount(0);
  });
});

test.describe('as the Executive of the snapshot company', () => {
  test.use(signedInAs('snapshotExecutive'));

  test('sees the order sheet with its rates and totals', async ({ page }) => {
    await page.goto(`/procurement/orders/${PURCHASE_ORDER_IDS.snapshotOrder}`);
    await expect(
      page.getByRole('heading', { name: `Purchase order ${PURCHASE_ORDER_JOURNEY.snapshotNo}` }),
    ).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Rate' })).toBeVisible();
    // 300 m at ₹70.25 within Rajasthan at 18 %: ₹21,075 + ₹1,896.75 + ₹1,896.75 = ₹24,868.50.
    await expect(page.getByText('₹24,869.00')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'purchase-order-sheet');
    // Download PDF asks the render worker for the PDF (here, in the app's own process) and saves
    // the stored file once it is there.
    const download = page.waitForEvent('download');
    await (await hydrated(page.getByRole('button', { name: 'Download PDF' }))).click();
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
    await page.goto('/procurement/orders?state=approved');
    const grid = dataGrid(page, 'Approved purchase orders');
    await expect(rowOf(grid, PURCHASE_ORDER_JOURNEY.snapshotNo)).toBeVisible();
    await expect(page.getByRole('link', { name: 'New purchase order' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'purchase-orders-list');

    await rowOf(grid, PURCHASE_ORDER_JOURNEY.snapshotNo).getByRole('link').click();
    await expect(
      page.getByRole('heading', { name: `Purchase order ${PURCHASE_ORDER_JOURNEY.snapshotNo}` }),
    ).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Rate' })).toHaveCount(0);
    await expect(page.getByText('₹')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Approve' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Mark sent' })).toHaveCount(0);
    // The PDF prints the rates, so it is neither offered nor served to the General Manager.
    await expect(page.getByRole('button', { name: 'Download PDF' })).toHaveCount(0);
    const pdf = await page.request.get(
      `/procurement/orders/${PURCHASE_ORDER_IDS.snapshotOrder}/pdf`,
    );
    expect(pdf.status()).toBe(404);
    await expectNoAxeViolations(page);
    await snap(page, 'purchase-order-sheet-no-rates');

    // The order sheet has no procurement tabs: the receipts list is opened from the orders list.
    await page.goto('/procurement/orders?state=approved');
    await page.getByRole('link', { name: 'Goods received' }).click();
    await expect(page.getByRole('heading', { name: 'Goods received', level: 1 })).toBeVisible();
    await expect(page.getByText('₹')).toHaveCount(0);
    await expectNoAxeViolations(page);
  });
});
