import type { Page } from '@playwright/test';
import {
  dataGrid,
  expect,
  expectNoAxeViolations,
  hydrated,
  projectName,
  rowOf,
  showCompany,
  savedMessagesGone,
  signedInAs,
  snap,
  test,
} from './support/fixtures';
import {
  QUOTE_JOURNEY_COMPANY,
  SNAPSHOT_COMPANY,
  WHATSAPP_QUOTES,
  seededUsers,
} from './support/users';

// WhatsApp quotes (docs/03-roadmap-appendix/phase2.md §7.1). The seed gives the snapshot company,
// which has a WhatsApp number, its quote and order templates mapped to the two customer updates,
// a sized lead per project whose customer writes on WhatsApp and agreed to it, and one quote the
// platform accepted on WhatsApp with a one-time code (`e2e/setup/whatsapp-quotes.ts`). Nothing
// reaches WhatsApp: no number has a send key here, so a queued message waits.

/** A titled part of a page (`<section aria-labelledby>`), by its heading. */
function section(page: Page, name: string) {
  return page.getByRole('region', { name });
}

test.describe('as an Executive, Settings › Message templates', () => {
  test.use(signedInAs('executive'));

  test('shows the company’s templates and saves the template of each customer update', async ({
    page,
  }) => {
    await page.goto('/settings/whatsapp-templates');
    await expect(page.getByRole('heading', { name: 'Message templates', level: 1 })).toBeVisible();
    await showCompany(page, SNAPSHOT_COMPANY.name);
    const messages = dataGrid(page, `Messages of ${SNAPSHOT_COMPANY.name}`);
    const sent = rowOf(messages, 'Quote sent');
    await expect(sent).toContainText(WHATSAPP_QUOTES.templates.quote.label);
    await expect(sent).toContainText('Goes out');
    await expect(dataGrid(page, `WhatsApp templates of ${SNAPSHOT_COMPANY.name}`)).toBeVisible();
    // The page opens on what does not reach customers, and shows those alone when asked.
    await expect(page.getByText(/^\d+ messages? do(es)? not reach customers$/)).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'whatsapp-templates', { mask: [page.getByText(/^Since \d/)] });
    await page.getByRole('link', { name: /^See (it|them)$/ }).click();
    await expect(sent).toHaveCount(0);
    await expect(messages.getByText('No template').first()).toBeVisible();
    await page.getByRole('link', { name: 'Show all messages' }).click();

    // Saving a message as it is changes nothing a screenshot shows; it says so.
    await sent.getByRole('link', { name: 'Quote sent' }).click();
    const template = await hydrated(page.getByLabel('Template', { exact: true }));
    await expect(template.locator('option:checked')).toHaveText(
      WHATSAPP_QUOTES.templates.quote.label,
    );
    await expectNoAxeViolations(page);
    await snap(page, 'whatsapp-message', { mask: [page.getByText(/^Since \d/)] });
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Quote sent saved.')).toBeVisible();
    await expect(sent).toBeVisible();
  });

  test('registers a template from its message, and says what a name or a blank gets wrong', async ({
    page,
  }) => {
    // RCREF, whose templates no picture shows; each run and project registers a name of its own.
    const run = `${projectName().replaceAll('-', '_')}_${String(Date.now())}`;
    await page.goto('/settings/whatsapp-templates');
    await page
      .getByRole('navigation', { name: 'Companies' })
      .getByRole('link', { name: 'RCREF' })
      .click();
    await expect(page).toHaveURL(/company=4/);
    const open = page.getByRole('button', { name: 'Register a template' });
    await (await hydrated(open)).click();
    const dialog = page.getByRole('dialog', { name: 'Register a template' });
    await dialog.getByLabel('Name in WhatsApp Manager').fill('Monsoon Offer');
    await dialog.getByLabel('Name your team sees').fill(`Monsoon offer ${run}`);
    await dialog.getByLabel('Kind', { exact: true }).selectOption({ label: 'Offers' });
    // A blank left out is said at once, and nothing is registered.
    const message = dialog.getByLabel('Message', { exact: true });
    await message.fill('Pumps for {{1}} until {{3}}.');
    await expect(
      dialog.getByText('Number the blanks {{1}}, {{2}} and so on, up to 20, with none left out.'),
    ).toBeVisible();
    await message.fill('Pumps for {{1}} until {{2}}.');
    await dialog.getByLabel('What {{1}} stands for').fill('Village');
    await dialog.getByLabel('What {{2}} stands for').fill('Last date');
    await dialog.getByRole('button', { name: 'Add a button' }).click();
    await dialog.getByLabel('Button 1: its words').fill('Talk to us');
    await expectNoAxeViolations(page);
    await dialog.getByRole('button', { name: 'Register', exact: true }).click();
    // The name must be as WhatsApp writes one: the field says so and takes the keyboard.
    const name = dialog.getByLabel('Name in WhatsApp Manager');
    await expect(name).toBeFocused();
    await expect(name).toHaveAttribute('aria-invalid', 'true');
    await name.fill(`monsoon_${run}`);
    await dialog.getByRole('button', { name: 'Register', exact: true }).click();
    await expect(
      page.getByText(
        `Monsoon offer ${run} is registered. It can be sent once WhatsApp approves it.`,
      ),
    ).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect(open).toBeFocused();
    const row = rowOf(dataGrid(page, 'WhatsApp templates of RCREF'), `monsoon_${run}`);
    await expect(row).toContainText('Offers');
    await expect(row).toContainText('Waiting for review');
    await expectNoAxeViolations(page);

    // The same name again: what is registered now is shown first, and going back keeps the form.
    await open.click();
    await name.fill(`monsoon_${run}`);
    await dialog.getByLabel('Name your team sees').fill(`Monsoon update ${run}`);
    await dialog.getByLabel('Kind', { exact: true }).selectOption({ label: 'Updates' });
    await message.fill('Your pump is ready.');
    await dialog.getByRole('button', { name: 'Register', exact: true }).click();
    const asked = dialog.getByRole('region', { name: 'This name is already registered' });
    await expect(asked.getByText('{{1}} Village, {{2}} Last date')).toBeVisible();
    await expect(asked.getByText('Talk to us (Sends a reply)')).toBeVisible();
    await expect(asked.getByText('Offers', { exact: true })).toBeVisible();
    await expectNoAxeViolations(page);
    await asked.getByRole('button', { name: 'Go back to the form' }).click();
    await expect(name).toHaveValue(`monsoon_${run}`);
    // Nothing changed yet: the list behind the form, which a role does not reach, says Offers.
    await expect(
      page.locator('tr, li').filter({ hasText: `monsoon_${run}`, visible: true }),
    ).toContainText('Offers');
    await dialog.getByRole('button', { name: 'Register', exact: true }).click();
    await asked.getByRole('button', { name: 'Change it' }).click();
    await expect(page.getByText(`Monsoon update ${run} is changed.`)).toBeVisible();
    await expect(row).toContainText('Updates');
  });
});

test.describe('as an Executive, a quote sent on WhatsApp', () => {
  test.use(signedInAs('executive'));

  test('makes the quote and sends it on the customer’s WhatsApp chat', async ({ page }) => {
    // The quote is printed by Chromium in the app before it can be sent.
    test.setTimeout(240_000);
    const lead = seededUsers().whatsappQuotes.leads[projectName()];
    // The quote journeys' company, so the quote this journey makes never shows in the snapshot
    // company's lists.
    await page.goto(
      `/customers/${lead.accountId}?company=${String(QUOTE_JOURNEY_COMPANY.entityId)}`,
    );
    await expect(page.getByRole('heading', { name: lead.name, level: 1 })).toBeVisible();
    await section(page, 'Leads').getByRole('link', { name: 'Make a quote' }).click();
    await page
      .getByLabel('Item or kit')
      .selectOption({ label: 'Solar module 540 Wp (JRN-MOD-540), ₹12,000.00' });
    await page.getByLabel('Quantity').fill('5');
    await page.getByRole('button', { name: 'Work out the quote' }).click();
    await page.getByRole('button', { name: 'Make the quote' }).click();
    await expect(page.getByText('The quote document is ready.')).toBeVisible({ timeout: 90_000 });

    await savedMessagesGone(page);
    await page.getByRole('button', { name: 'Send the quote' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading', { name: 'Send this quote' })).toBeVisible();
    const whatsapp = dialog.getByRole('radio', { name: "On WhatsApp, from the company's number" });
    await expect(whatsapp).toBeEnabled({ timeout: 30_000 });
    await expect(dialog.getByText(/gets the quote document with an Accept button/)).toBeVisible();
    await whatsapp.check();
    await expectNoAxeViolations(page);
    // The dialog alone: the page behind it shows the new quote's number, which depends on how many
    // quotes the other journeys made first.
    await snap(page, 'quote-send-dialog', { element: dialog });
    await dialog.getByRole('button', { name: 'Send on WhatsApp' }).click();
    await expect(
      page.getByText('Quote sent. It goes to the customer on WhatsApp in a moment.'),
    ).toBeVisible();
    await expect(page.getByText('Sent', { exact: true })).toBeVisible();
  });
});

test.describe('as an Executive, a quote accepted on WhatsApp', () => {
  test.use(signedInAs('executive'));

  test('shows that it was accepted on WhatsApp with a one-time code, and its order', async ({
    page,
  }) => {
    const { whatsappQuotes } = seededUsers();
    await page.goto(
      `/quotes/${String(SNAPSHOT_COMPANY.entityId)}/${whatsappQuotes.acceptedQuoteId}`,
    );
    await expect(
      page.getByRole('heading', { name: whatsappQuotes.acceptedQuoteNo, level: 1 }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('How it was accepted')).toBeVisible();
    await expect(
      page.getByText('On WhatsApp, with the Accept button and a one-time code'),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: /\/SO\// })).toBeVisible();
    await expectNoAxeViolations(page);
  });
});
