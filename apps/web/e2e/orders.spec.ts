import type { Page, Request } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  savedMessagesGone,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import { solidPng } from './support/png';
import {
  addItem,
  expectTotal,
  itemSearch,
  lostPress,
  numberOnPage,
  pickMore,
  quantityOf,
  quotationReady,
  recordNumbers,
  recordSent,
} from './support/sales';
import {
  QUOTE_JOURNEY_COMPANY,
  SNAPSHOT_COMPANY,
  SNAPSHOT_DEALER,
  seededUsers,
} from './support/users';

// Orders, acceptance and dealer credit (docs/03-roadmap-appendix/phase1.md §8.3). The seed gives each project a
// fresh sized lead and two dealers priced from the journeys' own tier (`e2e/setup/orders.ts`);
// every price, limit and outstanding figure is a test value for the journeys alone. The snapshot
// company's dealer, its terms and its one draft order, made by the seed, give the screenshots.

/** A titled part of a page (`<section aria-labelledby>`), by its heading. */
function section(page: Page, name: string) {
  return page.getByRole('region', { name });
}

/** A day in India, `daysAgo` days before today, as DD-MM-YYYY, as the date fields take it. */
function dmy(daysAgo = 0): string {
  const at = new Date(Date.now() + 330 * 60_000 - daysAgo * 86_400_000);
  const [y, m, d] = at.toISOString().slice(0, 10).split('-');
  return `${d ?? ''}-${m ?? ''}-${y ?? ''}`;
}

test.describe('as an Executive, a signed quote to a confirmed order', () => {
  test.use(signedInAs('executive'));

  test('records the signed copy, which makes the order, confirms it and sees the lead won', async ({
    page,
  }) => {
    // A long journey: the quote is printed in the app before it can be sent and accepted.
    test.setTimeout(240_000);
    const lead = seededUsers().orders.acceptLeads[projectName()];
    await page.goto(
      `/quotes/new?company=${String(QUOTE_JOURNEY_COMPANY.entityId)}&lead=${lead.leadId}`,
    );
    await expect(
      page.getByRole('heading', { name: `New quote for ${lead.name}`, level: 1 }),
    ).toBeVisible();
    await addItem(page, { find: 'mod', name: 'Solar module 540 Wp', quantity: '2' });
    await page.getByRole('button', { name: 'Make the quote' }).click();
    const acceptedNo = await numberOnPage(page, 'quote');
    await quotationReady(page);
    // Handed over and recorded, in the send question (docs/03-roadmap-appendix/phase2.md §7.1).
    await recordSent(page);
    const acceptedUrl = page.url();

    // A second quote of the lead, still a draft, is withdrawn when the first is accepted (DOM-4).
    await page.goto(
      `/quotes/new?company=${String(QUOTE_JOURNEY_COMPANY.entityId)}&lead=${lead.leadId}`,
    );
    await addItem(page, { find: 'mod', name: 'Solar module 540 Wp', quantity: '3' });
    await page.getByRole('button', { name: 'Make the quote' }).click();
    expect(await numberOnPage(page, 'quote')).not.toBe(acceptedNo);
    const otherUrl = page.url();
    await page.goto(acceptedUrl);
    expect(await numberOnPage(page, 'quote')).toBe(acceptedNo);

    // The customer's signed copy accepts the quote and makes its order (SAL-05).
    await page.getByRole('button', { name: 'Record acceptance' }).click();
    const dialog = page.getByRole('dialog');
    await expect(
      dialog.getByRole('heading', { name: `Record the acceptance of ${acceptedNo}` }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await dialog.locator('input[type="file"]').setInputFiles({
      name: 'Signed quote.png',
      mimeType: 'image/png',
      buffer: solidPng(320, 200, [240, 240, 235]),
    });
    // The checks run in the app itself on this machine (no queue), then the uploader says so.
    await expect(dialog.getByText(/^The signed copy is ready: Signed quote\.png\./)).toBeVisible({
      timeout: 45_000,
    });
    await snap(page, 'quote-accept-question', { mask: [recordNumbers(page)], element: dialog });
    await dialog.getByRole('button', { name: 'Record acceptance' }).click();
    await expect(page.getByText(/^Quote accepted\. Order SMP\/SO\//)).toBeVisible();
    await expect(page.getByText('Accepted', { exact: true })).toBeVisible();
    await expectNoAxeViolations(page);
    await expect(page.getByText(/^Quote accepted\. Order SMP\/SO\//)).toBeHidden({
      timeout: 30_000,
    });
    await snap(page, 'quote-page-accepted', { mask: [recordNumbers(page)] });

    await page.getByRole('link', { name: 'Open the order' }).click();
    await expect(page).toHaveURL(/\/orders\//, { timeout: 30_000 });
    const orderNo = await numberOnPage(page, 'order');
    await expect(page.getByText('Not confirmed yet', { exact: true })).toBeVisible();
    // It leads back to the quote it was made from.
    await expect(page.getByRole('link', { name: acceptedNo })).toBeVisible();
    await expectNoAxeViolations(page);

    // Confirming checks the credit (a household customer passes) and wins the lead.
    await page.getByRole('button', { name: 'Confirm the order' }).click();
    await expect(page.getByText('Order confirmed.')).toBeVisible();
    await expect(page.getByText('Confirmed', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm the order' })).toHaveCount(0);

    await section(page, 'Customer').getByRole('link', { name: lead.name, exact: true }).click();
    await expect(page).toHaveURL(/\/customers\//, { timeout: 30_000 });
    await expect(page.getByRole('heading', { name: lead.name, level: 1 })).toBeVisible();
    await expect(section(page, 'Leads').getByText('Won', { exact: true })).toBeVisible();
    await expect(section(page, 'Orders').getByRole('link', { name: orderNo })).toBeVisible();

    // Cancelling the order: the question says what becomes of its project, which was drafted when
    // the order was confirmed and has no step done, and that is what happens to it.
    await section(page, 'Orders').getByRole('link', { name: orderNo }).click();
    await expect(page).toHaveURL(/\/orders\//, { timeout: 30_000 });
    expect(await numberOnPage(page, 'order')).toBe(orderNo);
    const projectLink = page.getByRole('link', { name: /SMP\/PRJ\/\d{4}-\d{2}\/\d{4,}/ });
    await expect(async () => {
      await page.reload();
      await expect(projectLink).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 45_000 });
    const projectUrl = (await projectLink.getAttribute('href')) ?? '';
    await pickMore(page, 'Cancel this order');
    const cancel = page.getByRole('alertdialog', { name: `Cancel order ${orderNo}?` });
    await expect(
      cancel.getByText(
        'If the order has a PM Surya Ghar project, or a project with a step done, that is kept',
        { exact: false },
      ),
    ).toBeVisible();
    await expect(
      cancel.getByText('Any other project is cancelled too', { exact: false }),
    ).toBeVisible();
    // And whom that project's visits are told to.
    await expect(cancel).toContainText('The customer of a confirmed visit is told on WhatsApp.');
    await expect(cancel).toContainText(
      'the people who look after the project are told to call them',
    );
    await expectNoAxeViolations(page);
    await cancel.getByLabel('Why it is cancelled').fill('The customer chose another roof');
    await cancel.getByRole('button', { name: 'Cancel the order' }).click();
    await expect(page.getByText('Order cancelled.')).toBeVisible();
    await expect(async () => {
      await page.goto(projectUrl);
      await expect(page.getByText('Cancelled because its order was cancelled.')).toBeVisible({
        timeout: 5_000,
      });
    }).toPass({ timeout: 45_000 });

    // The other quote says it was withdrawn when the customer accepted the first.
    await page.goto(otherUrl);
    await expect(page.getByText('Withdrawn', { exact: true })).toBeVisible();
    await expect(page.getByText(`The customer accepted quote ${acceptedNo}.`)).toBeVisible();
    await expect(page.getByRole('link', { name: acceptedNo })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('as an Executive, a dealer order over its limit', () => {
  test.use(signedInAs('executive'));

  test('is held with the limit named, released with a reason, then confirmed', async ({ page }) => {
    test.setTimeout(120_000);
    const dealer = seededUsers().orders.heldDealers[projectName()];
    await page.goto(
      `/customers/${dealer.accountId}?company=${String(QUOTE_JOURNEY_COMPANY.entityId)}`,
    );
    await expect(page.getByRole('heading', { name: dealer.name, level: 1 })).toBeVisible();
    await section(page, 'Orders').getByRole('link', { name: 'New dealer order' }).click();
    await expect(
      page.getByRole('heading', { name: `New order for ${dealer.name}`, level: 1 }),
    ).toBeVisible();
    // The dealer's credit stands beside the total from the start; a kit is said not to go on it.
    await expect(page.getByText('Owes today')).toBeVisible();
    await expect(page.getByText(/Kits cannot be on a dealer's order yet/)).toBeVisible();
    await expect(itemSearch(page)).toHaveAccessibleName('Add an item by name or code');
    await addItem(page, { find: 'mod', name: 'Solar module 540 Wp', quantity: '1' });
    // One module at ₹12,000 with 12% GST in the company's own state.
    await expectTotal(page, '₹13,440.00');
    // Before anything is made it says that the order will be held, and by how much it is over.
    await expect(
      page.getByText('This order will be held. An Executive must release it.'),
    ).toBeVisible();
    await expect(page.getByText(/^It goes ₹[\d,]+\.00 over the credit limit\./)).toBeVisible();
    await expect(page.getByText('Over the limit', { exact: true })).toBeVisible();
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Make the order' }).click();
    const orderNo = await numberOnPage(page, 'order');

    // The credit check holds it and names the limit (SAL-07).
    await page.getByRole('button', { name: 'Confirm the order' }).click();
    await expect(page.getByText('This order waits for a credit decision')).toBeVisible();
    await expect(page.getByText(/Their credit limit was ₹1,000\.00\./)).toBeVisible();
    await expect(page.getByText('Held for credit', { exact: true })).toBeVisible();
    // Confirming again would only hold it again, so it is not offered until the hold is released.
    await expect(page.getByRole('button', { name: 'Confirm the order' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await expect(page.getByText(/^Order .+ made\.$/)).toBeHidden({ timeout: 30_000 });
    await snap(page, 'order-page-held', { mask: [recordNumbers(page)] });

    // The list of held orders holds it, and no order that is not held.
    const orderUrl = page.url();
    await page.goto('/orders?show=held');
    await expect(page.getByLabel('Show', { exact: true })).toHaveValue('held');
    const held = dataGrid(page, 'Orders');
    await expect(rowOf(held, orderNo).getByText('An Executive decides')).toBeVisible();
    await expect(held.getByText('To be confirmed', { exact: true })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.goto(orderUrl);

    // Only the Executive releases it, with a reason; the next confirmation then passes once.
    await page.getByRole('button', { name: 'Release the hold' }).click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog.getByRole('heading', { name: `Release order ${orderNo}?` })).toBeVisible();
    await expect(
      dialog.getByText(new RegExp(`^Today ${dealer.name} would owe .+ with this order\\.`)),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'order-release-question', { mask: [recordNumbers(page)], element: dialog });
    await dialog.getByLabel('Why it is released').fill('Paid by cheque at the counter today');
    await dialog.getByRole('button', { name: 'Release the hold' }).click();
    await expect(page.getByText('Credit hold released. Confirm the order now.')).toBeVisible();
    await expect(
      page.getByText(/released by .+: Paid by cheque at the counter today/),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Confirm the order' }).click();
    await expect(page.getByText('Order confirmed.')).toBeVisible();
    await expect(page.getByText('Confirmed', { exact: true })).toBeVisible();

    // Each view is there and reads its own part.
    const views = page.getByRole('navigation', { name: 'Views of this order' });
    for (const view of ['Items', 'Dispatch', 'Payments', 'Papers'] as const) {
      await views.getByRole('link', { name: view }).click();
      await expect(views.getByRole('link', { name: view })).toHaveAttribute('aria-current', 'page');
      await expect(page.getByText('We could not show this part')).toHaveCount(0);
      await expectNoAxeViolations(page);
      await expect(page.getByText('Order confirmed.')).toBeHidden({ timeout: 30_000 });
      await snap(page, `order-page-${view.toLowerCase()}`, { mask: [recordNumbers(page)] });
    }

    // What happened is told from the order's own rows, and only the open view stands in the address.
    await page.getByRole('link', { name: 'History', exact: true }).click();
    await expect(page).toHaveURL(/\?view=history$/);
    const happened = section(page, 'What happened');
    await expect(happened.getByText(/^Order confirmed by /)).toBeVisible();
    await expect(
      happened.getByText(/^Credit hold released by .+: Paid by cheque at the counter today$/),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'order-page-history', { mask: [recordNumbers(page)] });

    // A link to the order's loan, as older pages write it, opens the view that holds the loan.
    await page.goto(`${orderUrl}#order-loan`);
    await expect(page).toHaveURL(/\?view=payments#order-loan$/);
    await expect(page.getByRole('heading', { name: 'Loan', exact: true })).toBeVisible();
    await expectNoAxeViolations(page);

    // Cancelling stands under More and asks; keeping the order changes nothing.
    await page.goto(orderUrl);
    await pickMore(page, 'Cancel this order');
    await expect(dialog.getByRole('heading', { name: `Cancel order ${orderNo}?` })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'order-cancel-question', { mask: [recordNumbers(page)], element: dialog });
    await dialog.getByRole('button', { name: 'Keep the order' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Confirmed', { exact: true })).toBeVisible();
  });

  test('says what the order is now when somebody else cancelled it meanwhile', async ({ page }) => {
    test.setTimeout(120_000);
    const dealer = seededUsers().orders.heldDealers[projectName()];
    await page.goto(
      `/orders/new?company=${String(QUOTE_JOURNEY_COMPANY.entityId)}&dealer=${dealer.accountId}`,
    );
    await addItem(page, { find: 'mod', name: 'Solar module 540 Wp', quantity: '1' });
    await expectTotal(page, '₹13,440.00');
    await page.getByRole('button', { name: 'Make the order' }).click();
    const orderNo = await numberOnPage(page, 'order');

    const other = await page.context().newPage();
    await other.goto(page.url());
    await pickMore(other, 'Cancel this order');
    const cancel = other.getByRole('alertdialog', { name: `Cancel order ${orderNo}?` });
    // A dealer's draft has no stock set aside and no project: the question says no more than that.
    await expect(
      cancel.getByText('It is not confirmed yet, so no stock is set aside for it.'),
    ).toBeVisible();
    await cancel.getByLabel('Why it is cancelled').fill('The dealer rang to stop it');
    await cancel.getByRole('button', { name: 'Cancel the order' }).click();
    await expect(other.getByText('Order cancelled.')).toBeVisible();
    await other.close();

    // This page still offers to confirm it. Refused, it reads the order again and says so.
    await page.getByRole('button', { name: 'Confirm the order' }).click();
    await expect(page.getByText('This order is now cancelled')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText(/^Last changed .+ by .+\.$/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Confirm the order' })).toHaveCount(0);
    // The page is read again already: it does not ask to be refreshed.
    await expect(page.getByText('Refresh the page', { exact: false })).toHaveCount(0);
    await expectNoAxeViolations(page);
    // "Order made" is still on the page for its few seconds, and the band names a day and an hour.
    await savedMessagesGone(page);
    await snap(page, 'order-page-changed', {
      mask: [recordNumbers(page), page.getByText(/^Last changed .+ by .+\.$/)],
    });
  });

  test('is named on the form of another order when its answer was lost and the tab closed', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const dealer = seededUsers().orders.heldDealers[projectName()];
    const form = `/orders/new?company=${String(QUOTE_JOURNEY_COMPANY.entityId)}&dealer=${dealer.accountId}`;
    await page.goto(form);
    await addItem(page, { find: 'mod', name: 'Solar module 540 Wp', quantity: '3' });
    await expectTotal(page, '₹40,320.00');
    const landed = lostPress(page, '**/orders/new*');
    await page.getByRole('button', { name: 'Make the order' }).click();
    await landed;
    const next = await page.context().newPage();
    await page.close({ runBeforeUnload: false });

    // Another tab knows nothing of the press, so the form says what the dealer has already.
    await next.goto(form);
    const notice = next.getByText(/not confirmed yet$/).locator('..');
    await expect(notice).toBeVisible();
    await expect(notice.getByText(/, ₹40,320\.00 with GST/).first()).toBeVisible();
    await expectNoAxeViolations(next);
    await snap(next, 'order-builder-unconfirmed', {
      mask: [recordNumbers(next), next.locator('time')],
    });
    // Another one can still be made, knowingly.
    await expect(next.getByRole('button', { name: 'Make the order' })).toBeVisible();
    await notice
      .locator('span')
      .filter({ hasText: '₹40,320.00' })
      .getByRole('link')
      .first()
      .click();
    const orderNo = await numberOnPage(next, 'order');
    await expect(next.getByText('This order is not confirmed yet')).toBeVisible();

    await pickMore(next, 'Cancel this order');
    const cancel = next.getByRole('alertdialog', { name: `Cancel order ${orderNo}?` });
    await cancel.getByLabel('Why it is cancelled').fill('Made twice by mistake');
    await cancel.getByRole('button', { name: 'Cancel the order' }).click();
    await expect(next.getByText('Order cancelled.')).toBeVisible();
  });

  test('that lands late is opened in place of a changed one, and says what differs', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const dealer = seededUsers().orders.heldDealers[projectName()];
    await page.goto(
      `/orders/new?company=${String(QUOTE_JOURNEY_COMPANY.entityId)}&dealer=${dealer.accountId}`,
    );
    await addItem(page, { find: 'mod', name: 'Solar module 540 Wp', quantity: '2' });
    await expectTotal(page, '₹26,880.00');

    // The press does not reach the server yet: both looks find nothing, which the page says.
    let late: Request | undefined;
    await page.route('**/orders/new*', (route) => {
      if (route.request().method() !== 'POST' || late !== undefined) return route.fallback();
      late = route.request();
      return route.abort('internetdisconnected');
    });
    await page.getByRole('button', { name: 'Make the order' }).click();
    await expect(page.getByText('The order was not made')).toBeVisible({ timeout: 45_000 });
    await expect(page.getByText(/We looked, and nothing was saved/)).toBeVisible();
    if (late === undefined) throw new Error('the order was never pressed');
    const landed = await page.request.fetch(late.url(), {
      method: 'POST',
      headers: await late.allHeaders(),
      data: late.postDataBuffer() ?? undefined,
    });
    expect(landed.ok()).toBe(true);

    await quantityOf(page, 'Solar module 540 Wp').fill('9');
    await expectTotal(page, '₹1,20,960.00');
    await page.getByRole('button', { name: 'Make the order' }).click();
    const orderNo = await numberOnPage(page, 'order');
    await expect(page.getByText(`Your earlier order ${orderNo} had been made`)).toBeVisible();
    await expect(
      page.getByText('This page shows it. Solar module 540 Wp: 2, not 9.'),
    ).toBeVisible();
    await expect(page.getByText(`Order ${orderNo} made.`)).toHaveCount(0);
    await expectNoAxeViolations(page);
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.getByText(`Your earlier order ${orderNo} had been made`)).toBeHidden();

    await pickMore(page, 'Cancel this order');
    const cancel = page.getByRole('alertdialog', { name: `Cancel order ${orderNo}?` });
    await cancel.getByLabel('Why it is cancelled').fill('It was for nine');
    await cancel.getByRole('button', { name: 'Cancel the order' }).click();
    await expect(page.getByText('Order cancelled.')).toBeVisible();
  });

  test('is started from Orders by choosing the dealer', async ({ page }) => {
    const dealer = seededUsers().orders.heldDealers[projectName()];
    await page.goto('/orders');
    await page.getByRole('link', { name: 'New dealer order' }).click();
    await expect(
      page.getByRole('heading', { name: 'Which dealer is the order for?', level: 1 }),
    ).toBeVisible();
    await page.getByRole('searchbox', { name: 'Dealer or village' }).fill(dealer.name);
    const order = page.getByRole('link', { name: `Make order for ${dealer.name}` });
    await expect(order.first()).toBeVisible();
    await expectNoAxeViolations(page);
    await order.first().click();
    await expect(
      page.getByRole('heading', { name: `New order for ${dealer.name}`, level: 1 }),
    ).toBeVisible();
    // Cancel goes back to Orders, and asks only once something is on the form.
    await page.getByRole('link', { name: 'Orders', exact: true }).last().click();
    await expect(page.getByRole('heading', { name: 'Orders', level: 1 })).toBeVisible();
  });
});

test.describe('as Accounts, dealer credit', () => {
  test.use(signedInAs('accounts'));

  test('enters a dealer’s credit limit and days, then its outstanding, and reads the history', async ({
    page,
  }) => {
    const dealer = seededUsers().orders.creditDealers[projectName()];
    await page.goto('/dealer-credit');
    await expect(page.getByRole('heading', { name: 'Dealer credit', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);

    // The dealer's row menu opens only once React has taken the grid over: a click before that was
    // lost on a loaded machine, and the journey passed only on its retry (STATUS, 10-10-2026).
    const rowMenu = async (item: string) => {
      await (
        await hydrated(page.getByRole('button', { name: `Actions for ${dealer.name}` }))
      ).click();
      await page.getByRole('menuitem', { name: item }).click();
    };
    await rowMenu('Enter limit and days');
    const dialog = page.getByRole('dialog');
    await expect(
      dialog.getByRole('heading', { name: `Credit limit and days of ${dealer.name}` }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await dialog.getByLabel('Credit limit in rupees').fill('50,000');
    await dialog.getByLabel('Credit days').fill('30');
    await dialog.getByRole('button', { name: 'Save the terms' }).click();
    await expect(page.getByText('Credit limit and days saved.')).toBeVisible();
    await expect(dialog).toBeHidden();

    await rowMenu('Enter outstanding');
    await expect(
      dialog.getByRole('heading', { name: `Outstanding of ${dealer.name}` }),
    ).toBeVisible();
    await dialog.getByLabel('Outstanding in rupees').fill('12,500');
    await dialog.getByLabel('As of').fill(dmy());
    await dialog.getByLabel('Oldest unpaid invoice').fill('RCREF/SI/JOURNEY/0001');
    await dialog.getByLabel('Date of that invoice').fill(dmy(40));
    await dialog.getByRole('button', { name: 'Save the outstanding' }).click();
    await expect(page.getByText('Outstanding saved.')).toBeVisible();
    await expect(dialog).toBeHidden();
    const grid = dataGrid(page, 'Dealers');
    await expect(grid.getByText('₹12,500.00').filter({ visible: true }).first()).toBeVisible();
    // The invoice is 40 days old today, and the row says so.
    await expect(grid.getByText('RCREF/SI/JOURNEY/0001, 40 days old').first()).toBeVisible();

    await rowMenu('Earlier entries');
    await expect(
      dialog.getByRole('heading', { name: `Earlier entries of ${dealer.name}` }),
    ).toBeVisible();
    await expect(dialog.getByText(/^Limit ₹50,000\.00, 30 days$/).first()).toBeVisible();
    await expect(dialog.getByText(/^₹12,500\.00 as of /).first()).toBeVisible();
    await expect(
      dialog.getByText(/^Oldest unpaid invoice RCREF\/SI\/JOURNEY\/0001, dated /).first(),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('reads the orders list, and cannot open dealer credit', async ({ page }) => {
    await page.goto('/orders');
    await expect(page.getByRole('heading', { name: 'Orders', level: 1 })).toBeVisible();
    await expectNoAxeViolations(page);
    await page.goto('/dealer-credit');
    await expect(page.getByRole('heading', { name: "We couldn't find this screen" })).toBeVisible();
  });
});

// The screenshots: the snapshot company's dealer and its one draft order, which only the seed
// makes, so every run shows the same rows; dates and times are masked.
test.describe('the orders of the snapshot company', () => {
  test.use(signedInAs('executive'));

  test('the list, the order, the dealer order form and dealer credit', async ({ page }) => {
    // Four pages, each loaded and pictured: on a loaded machine they passed the 60 s of one
    // journey (STATUS, 09-10-2026), so this one has three times that, not a retry.
    test.slow();
    const { orders } = seededUsers();
    await page.goto('/orders');
    await expect(page.getByRole('heading', { name: 'Orders', level: 1 })).toBeVisible();
    await showCompany(page, SNAPSHOT_COMPANY.name);
    const grid = dataGrid(page, 'Orders');
    await expect(grid.getByText(orders.snapshotOrderNo)).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'orders-list');

    await rowOf(grid, orders.snapshotOrderNo).getByRole('link', { name: SNAPSHOT_DEALER }).click();
    await expect(page.getByRole('heading', { name: SNAPSHOT_DEALER, level: 1 })).toBeVisible({
      timeout: 30_000,
    });
    expect(await numberOnPage(page, 'order')).toBe(orders.snapshotOrderNo);
    await expectNoAxeViolations(page);
    await snap(page, 'order-page');

    await page.goto(
      `/orders/new?company=${String(SNAPSHOT_COMPANY.entityId)}&dealer=${orders.snapshotDealerId}`,
    );
    await expect(
      page.getByRole('heading', { name: `New order for ${SNAPSHOT_DEALER}`, level: 1 }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'order-builder');
    // Many modules take the snapshot dealer over the limit the seed gives them.
    await addItem(page, { find: 'mod', name: 'Solar module 540 Wp', quantity: '50' });
    await expect(
      page.getByText('This order will be held. An Executive must release it.'),
    ).toBeVisible();
    await snap(page, 'order-builder-held');

    await page.goto(`/dealer-credit?company=${String(SNAPSHOT_COMPANY.entityId)}`);
    await expect(page.getByRole('heading', { name: 'Dealer credit', level: 1 })).toBeVisible();
    await expect(dataGrid(page, 'Dealers').getByText(SNAPSHOT_DEALER)).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'dealer-credit');
  });
});
