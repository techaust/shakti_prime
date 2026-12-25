import type { Locator, Page } from '@playwright/test';
import {
  expect,
  expectNoAxeViolations,
  projectName,
  signedInAs,
  snap,
  tableOrCards,
  test,
} from './support/fixtures';
import { openView } from './support/customers';
import { lostPress, numberOnPage, quantityOf, workingItOut } from './support/sales';
import { inboxRow, openInbox, openSuggestion, tenSeconds } from './support/inbox';
import { SIZING_AGENT } from './support/users';

// The Sizing & Quote agent (AG1, docs/03-roadmap-appendix/phase6.md §5). The seed filed the agent's
// suggested quote for five sized rooftop leads the Lead Converter owns, per project, through the
// agent's own run with the fake transport (setup/sizing-agent.ts): one under Suggest and four
// under Needs approval. The card shows the sizing the quote rests on, its lines at the customer's
// tier prices with their availability, the tax and the total, read as the card renders. Suggest
// opens the builder filled in; Approve makes a draft quote at the tier's prices, never sent; a
// change in the builder approves it with the person's lines; Reject makes nothing.

const MODULE = 'Solar module 540 Wp';
const MODULE_PRICE = '₹11,800.00';

/** Opens the suggested quote for one customer, on a clock the journey can move. */
async function openQuote(page: Page, customer: string): Promise<Locator> {
  await openInbox(page);
  return openSuggestion(page, customer, `Draft quote for ${customer}`);
}

/** The suggestion's panel, once it has worked the quote out. */
async function panelOf(item: Locator): Promise<Locator> {
  const panel = item.getByRole('region', { name: 'Suggested quote' });
  await expect(panel.getByText(MODULE).filter({ visible: true }).first()).toBeVisible({
    timeout: 30_000,
  });
  return panel;
}

test.describe('as the Lead Converter who owns the leads', () => {
  test.use(signedInAs('converter'));

  test('a Suggest card shows the sizing, lines, tier and availability, and opens the builder filled in', async ({
    page,
  }) => {
    const lead = SIZING_AGENT.leads[projectName()].suggest;
    const item = await openQuote(page, lead.name);
    const panel = await panelOf(item);
    await expect(panel.getByText('Sizing it rests on')).toBeVisible();
    await expect(panel.getByText('2.7 kWp rooftop system')).toBeVisible();
    await expect(panel.getByText('Within limits')).toBeVisible();
    await expect(panel.getByText(SIZING_AGENT.tier, { exact: true })).toBeVisible();
    await expect(panel.getByText(MODULE_PRICE).filter({ visible: true }).first()).toBeVisible();
    await expect(
      panel.getByText('Solar cable 4 sq mm').filter({ visible: true }).first(),
    ).toBeVisible();
    await expect(item.getByRole('button', { name: 'Make draft quote' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'sizing-suggestion-card', { element: item });

    await item.getByRole('link', { name: 'Open in quote builder' }).click();
    await expect(
      page.getByRole('heading', { name: `New quote for ${lead.name}`, level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText('The Sizing and Quote agent suggested these lines. Check them', {
        exact: false,
      }),
    ).toBeVisible();
    // Its two lines are there with their quantities, and the server has worked them out.
    const lines = page.getByRole('main').getByRole('list', { name: 'Items', exact: true });
    await expect(lines.getByRole('listitem')).toHaveCount(2);
    await expect(quantityOf(page, MODULE)).toHaveValue(/^\d+$/);
    await expect(quantityOf(page, 'Solar cable 4 sq mm')).toHaveValue('20');
    await expect(page.getByRole('status').filter({ hasText: /^Total with GST ₹/ })).toBeAttached();
    await expect(page.getByRole('button', { name: 'Make the quote' })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('a Needs approval card approved makes a draft quote at the tier’s prices, not sent', async ({
    page,
  }) => {
    const lead = SIZING_AGENT.leads[projectName()].approve;
    const item = await openQuote(page, lead.name);
    await panelOf(item);
    const customer = await item
      .getByRole('link', { name: 'Open customer' })
      .first()
      .getAttribute('href');
    await item.getByRole('button', { name: 'Make draft quote' }).click();
    await tenSeconds(page);
    await expect(page.getByText('The draft quote is made.', { exact: true })).toBeVisible();
    await expect(inboxRow(page, lead.name)).toHaveCount(0);

    await page.goto(customer ?? '/inbox');
    await expect(page.getByRole('heading', { name: lead.name, level: 1 })).toBeVisible({
      timeout: 30_000,
    });
    await openView(page, 'Quotes and orders');
    await tableOrCards(page, 'Quotes and orders')
      .getByRole('link', { name: /^SS\/Q\/\d{4}-\d{2}\/\d{4,}$/ })
      .first()
      .click();
    expect(await numberOnPage(page, 'quote')).toMatch(/^SS\/Q\//);
    await expect(page.getByText('Not sent yet', { exact: true })).toBeVisible();
    await expect(page.getByText(MODULE_PRICE).filter({ visible: true }).first()).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('one changed in the builder is approved with the person’s lines', async ({ page }) => {
    const lead = SIZING_AGENT.leads[projectName()].change;
    const item = await openQuote(page, lead.name);
    await panelOf(item);
    await item.getByRole('link', { name: 'Change it in the quote builder' }).click();
    await expect(
      page.getByRole('heading', { name: `New quote for ${lead.name}`, level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText('Change what you need, then approve them', { exact: false }),
    ).toBeVisible();
    await quantityOf(page, 'Solar cable 4 sq mm').fill('25');
    await expect(workingItOut(page)).toBeVisible();
    await expect(page.getByRole('status').filter({ hasText: /^Total with GST ₹/ })).toBeAttached();
    await expectNoAxeViolations(page);
    // The quote's valid-until date moves with the day the journey runs.
    await snap(page, 'sizing-suggestion-builder', {
      mask: [page.getByRole('complementary').getByText(/^\d{2}-\d{2}-\d{4}$/)],
    });
    await page.getByRole('button', { name: 'Approve these lines' }).click();
    await expect(page.getByText('Suggestion approved. The draft quote is made.')).toBeVisible();
    await expect(page).toHaveURL(/\/inbox$/);
    await expect(inboxRow(page, lead.name)).toHaveCount(0);
  });

  test('one whose answer was lost opens, loaded anew, with what became of it', async ({ page }) => {
    test.setTimeout(120_000);
    const lead = SIZING_AGENT.leads[projectName()].lost;
    const item = await openQuote(page, lead.name);
    await panelOf(item);
    await item.getByRole('link', { name: 'Change it in the quote builder' }).click();
    const approve = page.getByRole('button', { name: 'Approve these lines' });
    await expect(page.getByRole('status').filter({ hasText: /^Total with GST ₹/ })).toBeAttached();
    void lostPress(page, '**/quotes/new*');
    await approve.click();
    await expect(page.getByText("We don't know yet if the quote was made")).toBeVisible({
      timeout: 45_000,
    });
    await page.unroute('**/quotes/new*');
    page.once('dialog', (dialog) => void dialog.accept());
    await page.reload();
    // The suggestion is decided, by this very press, and the page leads to the quote.
    await expect(page.getByText('Your earlier approval was saved')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open lead' })).toBeVisible();
    await expectNoAxeViolations(page);
    await snap(page, 'sizing-suggestion-decided', {
      mask: [page.getByText(/^Quote \S+ is made for this lead/)],
    });
    await page.getByRole('link', { name: 'Open that quote' }).click();
    expect(await numberOnPage(page, 'quote')).toMatch(/^SS\/Q\//);
    await expect(page.getByRole('heading', { name: lead.name, level: 1 })).toBeVisible();
  });

  test('one rejected makes nothing', async ({ page }) => {
    const lead = SIZING_AGENT.leads[projectName()].reject;
    const item = await openQuote(page, lead.name);
    await panelOf(item);
    await item.getByRole('button', { name: 'Do not make' }).click();
    await tenSeconds(page);
    await expect(page.getByText('No quote was made.', { exact: true })).toBeVisible();
    await expect(inboxRow(page, lead.name)).toHaveCount(0);
  });
});
