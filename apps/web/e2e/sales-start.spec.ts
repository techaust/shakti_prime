import type { Locator, Page } from '@playwright/test';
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
import { addItem, expectTotal, itemSearch, numberOnPage, recordNumbers } from './support/sales';
import {
  QUOTE_JOURNEY_COMPANY,
  QUOTE_START_LEADS,
  SNAPSHOT_COMPANY,
  STORE_DEALERS,
  seededUsers,
} from './support/users';

// How a quote starts and what stands in its way: made from the list by keyboard alone, a lead with
// something missing, a total that could not be fetched, one that ran out; and an order as the Store
// Manager reads it. The seed gives each project leads of its own in a village of their own
// (`e2e/setup/quotes.ts`) and a dealer's confirmed order (`e2e/setup/orders.ts`).

const COMPANY = QUOTE_JOURNEY_COMPANY.entityId;
const MODULE = 'Solar module 540 Wp';

const quoteForm = (leadId: string, entityId: number = COMPANY) =>
  `/quotes/new?company=${String(entityId)}&lead=${leadId}`;

/** Moves on with Tab until this part has the keyboard's place, as a person does. */
async function tabTo(page: Page, part: Locator): Promise<void> {
  await hydrated(part);
  await expect(async () => {
    await page.keyboard.press('Tab');
    await expect(part).toBeFocused({ timeout: 50 });
  }).toPass({ timeout: 30_000, intervals: [0] });
}

test.describe('as an Executive', () => {
  test.use(signedInAs('executive'));

  test('makes a quote from the list by keyboard alone', async ({ page }) => {
    test.setTimeout(120_000);
    const { village, ready, unsized } = QUOTE_START_LEADS[projectName()];
    const main = page.getByRole('main');
    await page.goto('/quotes');
    await tabTo(page, main.getByRole('link', { name: 'New quote', exact: true }));
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('heading', { name: 'Who is the quote for?', level: 1 }),
    ).toBeVisible();

    // A village finds the lead ready for a quote, and the one that lacks something, with what. Each
    // seeding of a database makes one more of both.
    await tabTo(page, page.getByRole('searchbox', { name: 'Customer or village' }));
    await page.keyboard.type(village);
    await expect(page).toHaveURL(new RegExp(`[?&]q=${village}`));
    const missing = page
      .getByRole('list', { name: 'Something is missing' })
      .getByRole('listitem')
      .filter({ hasText: unsized })
      .first();
    await expect(missing.getByText('Not sized yet.')).toBeVisible();
    await expect(missing.getByRole('link', { name: `Size it: ${unsized}` })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'quote-start');

    await tabTo(
      page,
      main.getByRole('link', { name: `Make quote for ${ready}`, exact: true }).first(),
    );
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('heading', { name: `New quote for ${ready}`, level: 1 }),
    ).toBeVisible();
    await tabTo(page, itemSearch(page));
    await page.keyboard.type('mod');
    const option = page.getByRole('option', { name: new RegExp(`^${MODULE}`) });
    await expect(option).toBeVisible();
    await expect
      .poll(async () => {
        await page.keyboard.press('ArrowDown');
        return option.getAttribute('aria-selected');
      })
      .toBe('true');
    // Enter adds the line, and what is typed next is its quantity.
    await page.keyboard.press('Enter');
    await expect(page.getByRole('textbox', { name: `Quantity of ${MODULE}` })).toBeFocused();
    await page.keyboard.type('2');
    await expectTotal(page, '₹26,880.00');
    await tabTo(page, main.getByRole('button', { name: 'Make the quote', exact: true }));
    await page.keyboard.press('Enter');
    expect(await numberOnPage(page, 'quote')).toMatch(/^SMP\/Q\//);
    await expect(page.getByRole('heading', { name: ready, level: 1 })).toBeVisible();
  });

  test('is told why a kit is not offered, and why a quote was not made', async ({ page }) => {
    const { unsized } = QUOTE_START_LEADS[projectName()];
    await page.goto(quoteForm(seededUsers().quotes.start[projectName()].unsizedLeadId));
    await expect(
      page.getByRole('heading', { name: `New quote for ${unsized}`, level: 1 }),
    ).toBeVisible();
    // No tax rule covers a kit for a pump, so the search offers items alone and says so once.
    await expect(itemSearch(page)).toHaveAccessibleName('Add an item by name or code');
    await expect(
      page.getByText('Kits cannot be quoted for this work yet: add their items.', { exact: false }),
    ).toHaveCount(1);
    await expect(
      page.getByText("Not sized yet. Size the lead on the customer's page first."),
    ).toBeVisible();

    await addItem(page, { find: 'cbl', name: 'Solar cable 4 sq mm', quantity: '10' });
    await page.getByRole('button', { name: 'Make the quote' }).click();
    const refused = page.getByRole('main').getByRole('alert').first();
    await expect(refused).toContainText('The quote was not made');
    await expect(refused).toContainText('Complete the pump or solar sizing');
    // The line stays, to be made once the lead is sized.
    await expect(
      page.getByRole('textbox', { name: 'Quantity of Solar cable 4 sq mm' }),
    ).toHaveValue('10');
    await expectNoAxeViolations(page);
    await snap(page, 'quote-builder-refused');
  });

  test('keeps the last total when the connection drops, and works it out once it is back', async ({
    page,
    context,
  }) => {
    await page.goto(quoteForm(seededUsers().quotes.snapshotLeadId, SNAPSHOT_COMPANY.entityId));
    await addItem(page, { find: 'mod', name: MODULE, quantity: '2' });
    await expectTotal(page, '₹26,880.00');
    await context.setOffline(true);
    await page.getByRole('button', { name: `One more, ${MODULE}` }).click();
    const total = page.getByRole('complementary', { name: 'The total of the quote' });
    await expect(total.getByText('This is the total before your last change.')).toBeVisible({
      timeout: 30_000,
    });
    await expect(total.getByText('₹26,880.00')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'quote-builder-offline');

    // The items cannot be looked up either, and the search says so.
    await itemSearch(page).fill('cbl');
    await expect(
      page
        .getByText('The items could not be looked up. Check your internet connection.')
        .filter({ visible: true })
        .first(),
    ).toBeVisible({ timeout: 30_000 });
    await itemSearch(page).press('Escape');

    await context.setOffline(false);
    await total.getByRole('button', { name: 'Try again' }).click();
    await expectTotal(page, '₹40,320.00');
    await expect(total.getByText('This is the total before your last change.')).toHaveCount(0);
  });

  test('is led to the quote that was made when its answer is lost, and makes no second one', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const { answerLost } = QUOTE_START_LEADS[projectName()];
    const address = quoteForm(seededUsers().quotes.start[projectName()].answerLostLeadId);
    await page.goto(address);
    await addItem(page, { find: 'mod', name: MODULE, quantity: '2' });
    await expectTotal(page, '₹26,880.00');

    // The press reaches the server; its answer, and every look after it, does not come back.
    let pressed = false;
    await page.route('**/quotes/new*', async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      if (!pressed) {
        pressed = true;
        await route.fetch();
      }
      return route.abort();
    });
    await page.getByRole('button', { name: 'Make the quote' }).click();
    const unsure = page.getByText("We don't know yet if the quote was made");
    await expect(unsure).toBeVisible({ timeout: 45_000 });
    await expect(page.getByText('The quote was not made')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Look again' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Make the quote' })).toHaveCount(0);
    // One thing to do: the total that was pressed stays, and is not asked for again meanwhile.
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    await expect(page.getByText('₹26,880.00').first()).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'quote-builder-unsure');

    // The page loaded anew asks by the same press, and opens what it made.
    await page.unroute('**/quotes/new*');
    await page.reload();
    const quoteNo = await numberOnPage(page, 'quote');
    await expect(page.getByRole('heading', { name: answerLost, level: 1 })).toBeVisible();

    // A form opened for the lead again says that this one is not sent yet, and offers it.
    await page.goto(address);
    await expect(page.getByText(`Quote ${quoteNo} for this lead is not sent yet`)).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'quote-builder-unsent', { mask: [recordNumbers(page)] });
    await page.getByRole('link', { name: 'Open that quote' }).click();
    expect(await numberOnPage(page, 'quote')).toBe(quoteNo);
  });

  test('sees that a quote ran out, and what to do', async ({ page }) => {
    const { ranOut } = QUOTE_START_LEADS[projectName()];
    // It stands under Follow up, to be quoted again.
    await page.goto(`/quotes?q=${encodeURIComponent(ranOut)}`);
    const row = rowOf(dataGrid(page, 'Quotes'), ranOut);
    await expect(row.getByText('Ran out', { exact: true }).first()).toBeVisible();
    await expect(row.getByText("Quote again at today's prices").first()).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'quotes-follow-up', { mask: [recordNumbers(page)] });

    await page.goto(
      `/quotes/${String(COMPANY)}/${seededUsers().quotes.start[projectName()].ranOutQuoteId}`,
    );
    await expect(page.getByRole('heading', { name: ranOut, level: 1 })).toBeVisible();
    await expect(page.getByText(/^This quote ran out on /)).toBeVisible();
    await expect(page.getByText("Quote again to give today's prices.")).toBeVisible();
    // Quoting again is the one main step: it can be neither sent, accepted nor withdrawn.
    await expect(page.getByRole('button', { name: 'Quote again' })).toBeVisible();
    for (const name of ['Send', 'Record acceptance']) {
      await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
    }
    await expect(page.getByRole('button', { name: /^More for quote / })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'quote-page-ran-out', { mask: [recordNumbers(page)] });
  });
});

test.describe('as the Store Manager', () => {
  test.use(signedInAs('storeManager'));

  test('reads their dealer’s order with its total, and no payment figure', async ({ page }) => {
    const { name, orderNo } = STORE_DEALERS[projectName()];
    await page.goto(`/orders?view=all&q=${encodeURIComponent(orderNo)}`);
    const row = rowOf(dataGrid(page, 'Orders'), orderNo);
    await expect(row).toContainText(name);
    await row.getByRole('link', { name }).click();
    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    expect(await numberOnPage(page, 'order')).toBe(orderNo);
    const atAGlance = page.getByRole('complementary', { name: 'The order at a glance' });
    await expect(atAGlance.getByText('₹27,889.00').first()).toBeVisible();
    // They do not read payments, so what is paid and still to pay is on none of the page's views.
    const main = page.getByRole('main');
    for (const view of ['Items', 'Dispatch', 'Payments', 'Papers', 'History']) {
      await page
        .getByRole('navigation', { name: 'Views of this order' })
        .getByRole('link', { name: view })
        .click();
      await expect(
        page.getByRole('navigation', { name: 'Views of this order' }).getByRole('link', {
          name: view,
        }),
      ).toHaveAttribute('aria-current', 'page');
      await expect(main.getByText('Still to pay')).toHaveCount(0);
      await expect(main.getByText('Paid', { exact: true })).toHaveCount(0);
      await expect(main.getByText('We could not show this part')).toHaveCount(0);
      await expectNoAxeViolations(page);
    }
  });
});
