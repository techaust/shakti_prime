import type { Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  projectName,
  showCompany,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import {
  addItem,
  expectTotal,
  itemSearch,
  numberOnPage,
  pickMore,
  quantityOf,
  quotationReady,
  recordNumbers,
  workingItOut,
} from './support/sales';
import {
  QUOTE_JOURNEY_COMPANY,
  QUOTE_TIER,
  SNAPSHOT_COMPANY,
  SNAPSHOT_QUOTE_LEAD,
  seededUsers,
} from './support/users';
import { chooseMore, openView } from './support/customers';

// Quotes (docs/03-roadmap-appendix/phase1.md §7.3). The seed makes a price tier of its own with two items and
// a price list of it in the journeys' company and the snapshot company, test values for the
// journeys alone (`e2e/setup/quotes.ts`): a sized lead per project goes to a sent quote with its
// document here, and the snapshot company's one quote, made by the seed, gives the screenshots.

/** A titled part of a page (`<section aria-labelledby>`), by its heading. */
function section(page: Page, name: string) {
  return page.getByRole('region', { name });
}

test.describe('as an Executive, a sized lead to a sent quote', () => {
  test.use(signedInAs('executive'));

  test('sets the customer’s price tier, makes the quote, prints it, sends it, finds it, re-quotes and withdraws it', async ({
    page,
  }) => {
    // A long journey: the quote is printed by Chromium in the app before it can be sent.
    test.setTimeout(240_000);
    const lead = seededUsers().quotes.journeyLeads[projectName()];
    await page.goto(
      `/customers/${lead.accountId}?company=${String(QUOTE_JOURNEY_COMPANY.entityId)}`,
    );
    await expect(page.getByRole('heading', { name: lead.name, level: 1 })).toBeVisible();

    // The customer has no price tier: an Executive gives it one (PRICE-1).
    await chooseMore(page, lead.name, 'Change the price list');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Price tier' })).toBeVisible();
    await dialog.getByLabel('Price tier').selectOption({ label: QUOTE_TIER });
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Save the tier' }).click();
    await expect(page.getByText('Price tier saved.')).toBeVisible();

    // The lead was sized by the seed; its quote is priced from the tier's list.
    await page.getByRole('link', { name: 'Make a quote' }).click();
    await expect(
      page.getByRole('heading', { name: `New quote for ${lead.name}`, level: 1 }),
    ).toBeVisible();
    await addItem(page, { find: 'mod', name: 'Solar module 540 Wp', quantity: '5' });
    // Five modules at ₹12,000 with 12% GST in the company's own state: CGST and SGST of ₹3,600.
    await expectTotal(page, '₹67,200.00');
    await expect(page.getByText('CGST')).toBeVisible();
    await expect(page.getByText('₹3,600.00').first()).toBeVisible();
    await expectNoAxeViolations(page);

    // While the server works out a change the last total stays, and says that it is being worked out.
    let answer: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await page.route('**/quotes/new*', async (route) => {
      if (route.request().method() === 'POST') await held;
      await route.continue();
    });
    await page.getByRole('button', { name: 'One more, Solar module 540 Wp' }).click();
    await expect(workingItOut(page)).toBeVisible();
    await expect(page.getByText('₹67,200.00').first()).toBeVisible();
    answer();
    await expectTotal(page, '₹80,640.00');
    await page.unroute('**/quotes/new*');
    await page.getByRole('button', { name: 'One less, Solar module 540 Wp' }).click();
    await expectTotal(page, '₹67,200.00');

    await page.getByRole('button', { name: 'Make the quote' }).click();
    await expect(page.getByRole('heading', { name: lead.name, level: 1 })).toBeVisible({
      timeout: 60_000,
    });
    const quoteNo = await numberOnPage(page, 'quote');
    expect(quoteNo).toMatch(/^SMP\/Q\//);
    await expect(page.getByText('Not sent yet', { exact: true })).toBeVisible();
    // The quote is what the form showed, to the paisa.
    await expect(page.getByText('₹67,200.00').first()).toBeVisible();
    // No queue on this machine: the worker prints the quote in the app after it is made.
    await quotationReady(page);
    await expectNoAxeViolations(page);

    // The document opens through a short-lived address; it is fetched here, since a browser
    // without a PDF viewer saves a PDF rather than showing it.
    const signed = page
      .context()
      .waitForEvent('request', (r) => r.url().includes('/api/v1/files/local/'));
    const opened = page.waitForEvent('popup');
    await page.getByRole('button', { name: 'Open the quotation' }).click();
    const tab = await opened;
    const pdf = await page.request.get((await signed).url());
    expect(pdf.status()).toBe(200);
    expect(pdf.headers()['content-type']).toBe('application/pdf');
    expect((await pdf.body()).subarray(0, 5).toString('latin1')).toBe('%PDF-');
    await tab.close();

    // Sent by hand: the customer has no WhatsApp chat with this company, so WhatsApp is off in the
    // send dialog, with its reason (docs/03-roadmap-appendix/phase2.md §7.1).
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(
      dialog.getByRole('heading', { name: `Send quote ${quoteNo} to ${lead.name}?` }),
    ).toBeVisible();
    await expect(dialog.getByText(/^₹67,200\.00 with GST, valid until /)).toBeVisible();
    await expect(dialog.getByText(/^Not on WhatsApp:/)).toBeVisible();
    await expect(
      dialog.getByRole('radio', { name: "On WhatsApp, from the company's number" }),
    ).toBeDisabled();
    await expect(
      dialog.getByRole('radio', { name: 'I gave the customer the document' }),
    ).toBeChecked();
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Record as sent' }).click();
    await expect(page.getByText('Quote marked as sent.')).toBeVisible();
    await expect(page.getByText('Sent', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Send', exact: true })).toHaveCount(0);
    await expect(page.getByText("This quote waits for the customer's answer")).toBeVisible();
    await expect(section(page, 'What happened').getByText('Sent to the customer')).toBeVisible();
    await expect(page.getByText('Quote marked as sent.')).toBeHidden({ timeout: 30_000 });
    await snap(page, 'quote-page-sent', { mask: [recordNumbers(page)] });
    const sentUrl = page.url();

    // ⌘K finds the quote by its number (RPT-03).
    await page
      .getByRole('button', { name: /^Search or go to/ })
      .first()
      .click();
    const palette = page.getByRole('dialog');
    await palette.getByRole('combobox').fill(quoteNo);
    await expect(palette.getByText(quoteNo).first()).toBeVisible({ timeout: 15_000 });
    await page.keyboard.press('Escape');

    // Quoting again asks first, then makes a new quote of the same items and keeps the old one.
    const question = page.getByRole('alertdialog');
    await pickMore(page, 'Quote again');
    await expect(
      question.getByRole('heading', { name: `Quote again in place of ${quoteNo}?` }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Keep this quote' }).click();
    await expect(question).toBeHidden();
    await expect(page.getByRole('button', { name: `More for quote ${quoteNo}` })).toBeFocused();
    await pickMore(page, 'Quote again');
    await question.getByRole('button', { name: 'Quote again' }).click();
    const happened = section(page, 'What happened');
    await expect(happened.getByRole('link', { name: quoteNo })).toBeVisible({ timeout: 30_000 });
    expect(await numberOnPage(page, 'quote')).not.toBe(quoteNo);

    // The new quote is withdrawn, with the reason, which it does not go without.
    await pickMore(page, 'Withdraw');
    await expect(
      question.getByRole('heading', { name: /^Withdraw quote SMP\/Q\/.*\?$/ }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await question.getByRole('button', { name: 'Withdraw the quote' }).click();
    await expect(question.getByText('Say why it is withdrawn.')).toBeVisible();
    await question.getByLabel('Why it is withdrawn').fill('The customer chose a smaller system');
    await question.getByRole('button', { name: 'Withdraw the quote' }).click();
    await expect(page.getByText('Quote withdrawn.')).toBeVisible();
    await expect(page.getByText('Withdrawn', { exact: true })).toBeVisible();
    await expect(page.getByText('Withdrawn: The customer chose a smaller system')).toBeVisible();
    await expect(page.getByText('Quote withdrawn.')).toBeHidden({ timeout: 30_000 });
    await snap(page, 'quote-page-withdrawn', { mask: [recordNumbers(page)] });

    // The first quote says which one took its place, and leads there.
    await page.goto(sentUrl);
    await expect(page.getByText('Replaced', { exact: true })).toBeVisible();
    await expect(page.getByText('A newer quote took its place')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open the newer quote' })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'quote-page-replaced', { mask: [recordNumbers(page)] });
  });
});

test.describe('as an Executive, the form of a new quote', () => {
  test.use(signedInAs('executive'));

  test('is filled in by keyboard, says what a line needs, and asks before it is left', async ({
    page,
  }) => {
    const { quotes } = seededUsers();
    const address = `/quotes/new?company=${String(SNAPSHOT_COMPANY.entityId)}&lead=${quotes.snapshotLeadId}`;
    await page.goto(address);
    await expect(
      page.getByRole('heading', { name: `New quote for ${SNAPSHOT_QUOTE_LEAD.name}`, level: 1 }),
    ).toBeVisible();

    // Making it with nothing on it says what to do, with the focus on the box that does it.
    await page.getByRole('button', { name: 'Make the quote' }).click();
    await expect(page.getByText('Add an item first.')).toBeVisible();
    await expect(itemSearch(page)).toBeFocused();
    await itemSearch(page).fill('nothing is called this');
    await expect(
      page.getByText(/^Nothing on this price list has that name or code/).first(),
    ).toBeVisible();

    // A length is typed with its decimals; the same item again raises its line.
    await addItem(page, { find: 'cbl', name: 'Solar cable 4 sq mm', quantity: '60.5' });
    await expectTotal(page, '₹6,104.00');
    await addItem(page, { find: 'mod', name: 'Solar module 540 Wp', quantity: '' });
    await expect(page.getByText('Total of 1 line. One line needs a quantity.')).toBeVisible();
    await page.getByRole('button', { name: 'Make the quote' }).click();
    await expect(page.getByText('Choose how many.')).toBeVisible();
    await expect(quantityOf(page, 'Solar module 540 Wp')).toBeFocused();
    await expectNoAxeViolations(page);

    // Half a module stays as it was typed: nothing is rounded at the press, and nothing is made.
    await quantityOf(page, 'Solar module 540 Wp').fill('2.5');
    await page.getByRole('button', { name: 'Make the quote' }).click();
    await expect(page.getByText('Whole pieces only. Write a number such as 2 or 3.')).toBeVisible();
    await expect(quantityOf(page, 'Solar module 540 Wp')).toHaveValue('2.5');
    await expect(page).toHaveURL(address);
    await page.getByRole('button', { name: 'Remove Solar module 540 Wp' }).click();
    await expect(quantityOf(page, 'Solar cable 4 sq mm')).toBeFocused();
    await expect(page.getByText('Choose how many.')).toHaveCount(0);

    // A link asks before the lines are lost; staying keeps them.
    const dialog = page.getByRole('dialog');
    const back = page.getByRole('main').getByRole('link', { name: 'Quotes', exact: true });
    await back.click();
    await expect(dialog.getByRole('heading', { name: 'Leave without saving?' })).toBeVisible();
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Keep editing' }).click();
    await expect(quantityOf(page, 'Solar cable 4 sq mm')).toHaveValue('60.5');
    await back.click();
    await dialog.getByRole('button', { name: 'Leave' }).click();
    await expect(page.getByRole('heading', { name: 'Quotes', level: 1 })).toBeVisible();
  });

  test('starts from Quotes with who it is for', async ({ page }) => {
    await page.goto('/quotes');
    await page.getByRole('link', { name: 'New quote' }).first().click();
    await expect(
      page.getByRole('heading', { name: 'Who is the quote for?', level: 1 }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    // A search nobody matches says so; the row's own button clears it.
    await page.getByRole('searchbox', { name: 'Customer or village' }).fill('xqzwvk');
    await expect(page.getByText('No lead matches here')).toBeVisible();
    await page.getByRole('button', { name: 'Clear them' }).click();
    await expect(page.getByText('No lead matches here')).toHaveCount(0);
  });
});

test.describe('the list of quotes', () => {
  test.use(signedInAs('executive'));

  test('finds a quote by its customer and by its number', async ({ page }) => {
    await page.goto('/quotes?view=all');
    const { quotes } = seededUsers();
    await showCompany(page, SNAPSHOT_COMPANY.name);
    await expect(
      dataGrid(page, 'Quotes').getByRole('link', { name: SNAPSHOT_QUOTE_LEAD.name }),
    ).toBeVisible();
    const search = page.getByRole('searchbox', { name: 'Customer or number' });
    for (const words of [SNAPSHOT_QUOTE_LEAD.name.slice(0, 5), quotes.snapshotQuoteNo]) {
      await search.fill(words);
      await expect(page).toHaveURL(
        new RegExp(`q=${encodeURIComponent(words).replaceAll('%20', '\\+')}`),
      );
      await expect(dataGrid(page, 'Quotes').getByText(quotes.snapshotQuoteNo)).toBeVisible();
    }
    await search.fill('xqzwvk');
    await expect(page.getByText('No quote matches here')).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('as an Executive, the board', () => {
  test.use(signedInAs('executive'));

  test('shows each card’s sized kWp and how long the lead has been in its stage', async ({
    page,
  }) => {
    await page.goto(
      `/leads/board?company=${String(QUOTE_JOURNEY_COMPANY.entityId)}&pipeline=residential_rooftop`,
    );
    await expect(page.getByText(/\d kWp/).first()).toBeVisible();
    await expect(
      page.getByText(/^In this stage (since today|for \d+ days?)$/).first(),
    ).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

// The screenshots: the snapshot company's one quote, which only the seed makes, so every run
// shows the same rows; dates and times are masked.
test.describe('the quotes of the snapshot company', () => {
  test.use(signedInAs('executive'));

  test('the list, the quote and the builder', async ({ page }) => {
    // The seed's quote may still be printing when the list opens.
    test.setTimeout(180_000);
    const { quotes } = seededUsers();
    await page.goto('/quotes');
    await expect(page.getByRole('heading', { name: 'Quotes', level: 1 })).toBeVisible();
    await showCompany(page, SNAPSHOT_COMPANY.name);
    // Its one quote is new, so nothing needs a follow-up yet.
    await expect(page.getByText('No quote needs a follow-up')).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'quotes-follow-up-empty');
    await page.getByRole('link', { name: /^Not sent/ }).click();
    const grid = dataGrid(page, 'Quotes');
    await expect(grid.getByText(quotes.snapshotQuoteNo)).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'quotes-list');

    await grid.getByRole('link', { name: SNAPSHOT_QUOTE_LEAD.name, exact: true }).click();
    await expect(
      page.getByRole('heading', { name: SNAPSHOT_QUOTE_LEAD.name, level: 1 }),
    ).toBeVisible({ timeout: 30_000 });
    await quotationReady(page);
    await expectNoAxeViolations(page);
    await snap(page, 'quote-page');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByRole('dialog').getByText(/^Not on WhatsApp:/)).toBeVisible();
    await snap(page, 'quote-send-question');
    await page.keyboard.press('Escape');

    await page.goto(
      `/quotes/new?company=${String(SNAPSHOT_COMPANY.entityId)}&lead=${quotes.snapshotLeadId}`,
    );
    await expect(
      page.getByRole('heading', { name: `New quote for ${SNAPSHOT_QUOTE_LEAD.name}`, level: 1 }),
    ).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'quote-builder');
    await addItem(page, { find: 'mod', name: 'Solar module 540 Wp', quantity: '2' });
    await expectTotal(page, '₹26,880.00');
    await snap(page, 'quote-builder-filled');
    await quantityOf(page, 'Solar module 540 Wp').fill('');
    await page.getByRole('button', { name: 'Make the quote' }).click();
    await expect(page.getByText('Choose how many.')).toBeVisible();
    await snap(page, 'quote-builder-error');
  });

  test('the customer’s page lists their quotes', async ({ page }) => {
    const { quotes } = seededUsers();
    await page.goto(`/quotes/${String(SNAPSHOT_COMPANY.entityId)}/${quotes.snapshotQuoteId}`);
    await section(page, 'Customer')
      .getByRole('link', { name: SNAPSHOT_QUOTE_LEAD.name, exact: true })
      .click();
    await expect(page).toHaveURL(/\/customers\//, { timeout: 30_000 });
    await expect(
      page.getByRole('heading', { name: SNAPSHOT_QUOTE_LEAD.name, level: 1 }),
    ).toBeVisible({ timeout: 30_000 });
    await openView(page, 'Quotes and orders');
    const list = dataGrid(page, 'Quotes and orders');
    await expect(list.getByRole('link', { name: quotes.snapshotQuoteNo })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});

test.describe('a tele-caller', () => {
  test.use(signedInAs('teleCaller'));

  test('reads the quotes of their own leads, and cannot open the quote builder', async ({
    page,
  }) => {
    // Quotes are read with their leads; making one takes the quote permission a caller lacks.
    await page.goto('/quotes');
    await expect(page.getByRole('heading', { name: 'Quotes', level: 1 })).toBeVisible();
    // They make no quote, so the list offers none.
    await expect(page.getByRole('link', { name: 'New quote' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    const { quotes } = seededUsers();
    await page.goto(
      `/quotes/new?company=${String(SNAPSHOT_COMPANY.entityId)}&lead=${quotes.snapshotLeadId}`,
    );
    await expect(page.getByRole('heading', { name: "We couldn't find this screen" })).toBeVisible();
  });
});
