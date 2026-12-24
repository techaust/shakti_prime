import type { Page } from '@playwright/test';
import { expect, showCompany, signedInAs, test } from './support/fixtures';

// One browser, two tabs, two companies (docs/07-security.md §3.1): the company in view is a cookie
// every tab shares, so a form opened for one company never saves into the one another tab chose
// since. And a link pressed with no signal, which leaves the page as it is.

const FIRST = 'Shakti Supreme';
const SECOND = 'Shakti Motor Pumps';
const CHANGED = 'This was opened for a company you are not viewing now.';

/** The help panel by its key, which every width has; pressed until the screen's code hears it. */
async function openHelp(page: Page) {
  const panel = page.getByRole('dialog', { name: 'Leads' });
  await expect(async () => {
    await page.locator('body').press('?');
    await expect(panel).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  return panel;
}

test.describe('two tabs in two companies', () => {
  test.use(signedInAs('teamLead'));

  test('feedback written for one company is not sent to the other, and stays in its box', async ({
    page,
    context,
  }) => {
    const words = `Two tabs ${String(Date.now())}`;
    await page.goto('/leads');
    await showCompany(page, FIRST);
    await page.goto('/leads');
    const panel = await openHelp(page);
    await panel.getByLabel('Your feedback').fill(words);

    const other = await context.newPage();
    await other.goto('/leads');
    await showCompany(other, SECOND);

    await panel.getByRole('button', { name: 'Send feedback' }).click();
    await expect(panel.getByText(CHANGED)).toBeVisible();
    await expect(panel.getByLabel('Your feedback')).toHaveValue(words);

    // Back in its own company, by the other tab, the same press sends it.
    await showCompany(other, FIRST);
    await panel.getByRole('button', { name: 'Send feedback' }).click();
    await expect(panel.getByText('Thank you. Your feedback was sent')).toBeVisible();
  });

  test('a change of company in the tab itself opens its forms again for that company', async ({
    page,
  }) => {
    await page.goto('/leads/new');
    await showCompany(page, FIRST);
    // The page's own form, and the shell around it, which outlives a page: each is drawn afresh, so
    // what is saved next is of the company now shown.
    const marked = page.locator('[data-two-tabs]');
    await page
      .locator('main form')
      .first()
      .evaluate((form) => {
        form.setAttribute('data-two-tabs', 'form');
      });
    await expect(marked).toHaveCount(1);
    await showCompany(page, SECOND);
    await expect(marked).toHaveCount(0);

    await page.goto('/leads');
    const panel = await openHelp(page);
    await panel.getByLabel('Your feedback').fill(`One tab ${String(Date.now())}`);
    await panel.getByRole('button', { name: 'Send feedback' }).click();
    await expect(panel.getByText('Thank you. Your feedback was sent')).toBeVisible();
  });
});

test.describe('a link with no signal', () => {
  test.use(signedInAs('teamLead'));

  test('leaves the page and says so, and works again with a signal', async ({ page, context }) => {
    await page.goto('/leads');
    await expect(page.getByRole('heading', { name: 'Leads', level: 1 })).toBeVisible();
    const link = page.getByRole('link', { name: 'New lead' }).first();
    await expect(link).toBeVisible();
    await context.setOffline(true);
    await link.click();
    await expect(page.getByText('You have no signal.')).toBeVisible();
    await expect(page).toHaveURL(/\/leads(\?.*)?$/);
    await expect(page.getByRole('heading', { name: 'Leads', level: 1 })).toBeVisible();
    await context.setOffline(false);
    await link.click();
    await expect(page).toHaveURL(/\/leads\/new/);
  });
});
