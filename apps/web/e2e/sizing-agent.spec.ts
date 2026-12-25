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
import { SIZING_AGENT } from './support/users';

// The Sizing & Quote agent (AG1, docs/03-roadmap-appendix/phase6.md §5). The seed filed the agent's
// suggested quote for four sized rooftop leads the Lead Converter owns, per project, through the
// agent's own run with the fake transport (setup/sizing-agent.ts): one under Suggest and three
// under Needs approval. The card shows the sizing the quote rests on, its lines at the customer's
// tier prices with their availability, the tax and the total, read as the card renders. Suggest
// opens the builder filled in; Approve makes a draft quote at the tier's prices, never sent; a
// change in the builder approves it with the person's lines; Reject makes nothing.

const ACTION = 'Make a draft quote from a sizing';
const MODULE = 'Solar module 540 Wp';
const MODULE_PRICE = '₹11,800.00';

/** The suggested quote's card for one customer. */
function card(page: Page, customer: string): Locator {
  return page
    .getByRole('list', { name: 'Suggestions waiting for a decision' })
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: ACTION }) })
    .filter({ hasText: `For ${customer}` });
}

/** The card's panel, once it has worked the quote out. */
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
    await page.goto('/inbox');
    const item = card(page, lead.name);
    await expect(item).toBeVisible();
    const panel = await panelOf(item);
    await expect(panel.getByText('Sizing it rests on')).toBeVisible();
    await expect(panel.getByText('2.7 kWp rooftop system')).toBeVisible();
    await expect(panel.getByText('Within limits')).toBeVisible();
    await expect(panel.getByText(SIZING_AGENT.tier, { exact: true })).toBeVisible();
    await expect(panel.getByText(MODULE_PRICE).filter({ visible: true }).first()).toBeVisible();
    await expect(
      panel.getByText('Solar cable 4 sq mm').filter({ visible: true }).first(),
    ).toBeVisible();
    await expect(item.getByRole('button', { name: 'Approve' })).toHaveCount(0);
    await expectNoAxeViolations(page);
    await snap(page, 'sizing-suggestion-card', { element: item });

    await item.getByRole('link', { name: 'Open in quote builder' }).click();
    await expect(
      page.getByRole('heading', { name: `Quote for ${lead.name}`, level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText("Filled in from the Sizing and Quote agent's suggestion.", { exact: false }),
    ).toBeVisible();
    const items = page.getByLabel('Item or kit');
    await expect(items).toHaveCount(2);
    await expect(items.first().locator('option:checked')).toHaveText(new RegExp(`^${MODULE}`));
    await expect(page.getByLabel('Quantity').last()).toHaveValue('20');
    await page.getByRole('button', { name: 'Work out the quote' }).click();
    await expect(page.getByRole('heading', { name: 'The quote as it will be made' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Make the quote' })).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('a Needs approval card approved makes a draft quote at the tier’s prices, not sent', async ({
    page,
  }) => {
    const lead = SIZING_AGENT.leads[projectName()].approve;
    await page.goto('/inbox');
    const item = card(page, lead.name);
    await panelOf(item);
    const customer = await item
      .getByRole('link', { name: 'Open customer' })
      .first()
      .getAttribute('href');
    await item.getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByText('Approved. The suggestion has been carried out.')).toBeVisible();
    await expect(item).toHaveCount(0);

    await page.goto(customer ?? '/inbox');
    await expect(page.getByRole('heading', { name: lead.name, level: 1 })).toBeVisible({
      timeout: 30_000,
    });
    await openView(page, 'Quotes and orders');
    await tableOrCards(page, 'Quotes and orders')
      .getByRole('link', { name: /^SS\/Q\/\d{4}-\d{2}\/\d{4,}$/ })
      .first()
      .click();
    await expect(
      page.getByRole('heading', { level: 1, name: /^SS\/Q\/\d{4}-\d{2}\/\d{4,}$/ }),
    ).toBeVisible({ timeout: 60_000 });
    await expect(page.getByText('Not sent yet', { exact: true })).toBeVisible();
    await expect(page.getByText(MODULE_PRICE).filter({ visible: true }).first()).toBeVisible();
    await expectNoAxeViolations(page);
  });

  test('one changed in the builder is approved with the person’s lines', async ({ page }) => {
    const lead = SIZING_AGENT.leads[projectName()].change;
    await page.goto('/inbox');
    const item = card(page, lead.name);
    await panelOf(item);
    await item.getByRole('link', { name: 'Change' }).click();
    await expect(
      page.getByRole('heading', { name: `Quote for ${lead.name}`, level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText('Change what you need, then approve it', { exact: false }),
    ).toBeVisible();
    await page.getByLabel('Quantity').last().fill('25');
    await page.getByRole('button', { name: 'Work out the quote' }).click();
    await expect(page.getByRole('heading', { name: 'The quote as it will be made' })).toBeVisible();
    await expectNoAxeViolations(page);
    // The quote's valid-until date moves with the day the journey runs.
    await snap(page, 'sizing-suggestion-builder', {
      mask: [page.getByText(/^Valid until \d{2}-\d{2}-\d{4}$/)],
    });
    await page.getByRole('button', { name: 'Approve these lines' }).click();
    await expect(page.getByText('Suggestion approved. The draft quote is made.')).toBeVisible();
    await expect(page).toHaveURL(/\/inbox$/);
    await expect(card(page, lead.name)).toHaveCount(0);
  });

  test('one rejected makes nothing', async ({ page }) => {
    const lead = SIZING_AGENT.leads[projectName()].reject;
    await page.goto('/inbox');
    const item = card(page, lead.name);
    await panelOf(item);
    await item.getByRole('button', { name: 'Reject' }).click();
    await expect(page.getByText('Rejected. Nothing was changed.')).toBeVisible();
    await expect(item).toHaveCount(0);
  });
});
