import type { Locator, Page } from '@playwright/test';
import { dataGrid, expect, hydrated } from './fixtures';

// The customers list and a customer's page (docs/runs/phase7/vs-customers.md, points 12 and 13),
// as the journeys that need a customer open them.

/** Every customer the person sees, whether or not anything is open with them. */
export const EVERY_CUSTOMER = '/customers?view=all';

/** Finds a customer by name, village or the last digits of their number; answers the list. */
export async function findCustomer(page: Page, words: string): Promise<Locator> {
  await page.goto(EVERY_CUSTOMER);
  await (
    await hydrated(page.getByRole('searchbox', { name: 'Name, village or last 4 digits' }))
  ).fill(words);
  // The list is searched as the typing rests, and the address keeps the words.
  await expect(page).toHaveURL(/[?&]q=/);
  return dataGrid(page, 'Customers');
}

/** Opens a customer's page from the list; `words` finds them where their name is not theirs alone. */
export async function openCustomer(page: Page, name: string, words = name): Promise<void> {
  const list = await findCustomer(page, words);
  await list.getByRole('link', { name, exact: true }).first().click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

/** Another view of the customer's page that is open. */
export async function openView(
  page: Page,
  view: 'Open now' | 'Quotes and orders' | 'Orders' | 'Papers' | 'People and places' | 'History',
): Promise<void> {
  const link = page
    .getByRole('navigation', { name: 'Views of this customer' })
    .getByRole('link', { name: new RegExp(`^${view}`) });
  await link.click();
  await expect(link).toHaveAttribute('aria-current', 'page');
}

/** Something from the page's own More menu. */
export async function chooseMore(page: Page, name: string, action: string): Promise<void> {
  await (await hydrated(page.getByRole('button', { name: `More for ${name}` }))).click();
  await page.getByRole('menuitem', { name: action }).click();
}

/** The history of a customer whose page `href` names, as a lead's page links to it. */
export const historyOf = (href: string | null | undefined): string =>
  href == null ? '/customers' : `${href}&view=history`;
