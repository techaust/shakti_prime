import type { Locator, Page } from '@playwright/test';
import { dataGrid, expect, hydrated } from './fixtures';

/** Opens a company's own page from Settings › Companies, by its registered name. */
export async function openCompany(page: Page, name: string): Promise<void> {
  await page.goto('/settings/companies');
  await dataGrid(page, 'Companies').getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
}

/** Chooses a line of the page's More menu, beside its buttons or in the bar at a phone's foot. */
export async function chooseFromMore(page: Page, item: string | RegExp): Promise<void> {
  await (await moreButton(page)).click();
  await page.getByRole('menuitem', { name: item }).click();
}

/** The page's More button, once it answers a press. */
export function moreButton(page: Page): Promise<Locator> {
  return hydrated(page.getByRole('main').getByRole('button', { name: /^More actions for / }));
}

/** Opens a lender of the company shown and takes it out of use, so that no loan is offered it. */
export async function takeOutOfUse(page: Page, lender: string): Promise<void> {
  await (await hydrated(page.getByRole('button', { name: `Change ${lender}` }))).click();
  const dialog = page.getByRole('dialog', { name: 'Change the lender' });
  await dialog.getByLabel('Offer it when a loan is recorded').uncheck();
  await dialog.getByRole('button', { name: 'Save lender' }).click();
  await expect(
    page.getByText('Lender switched off. It is no longer offered for new loans.'),
  ).toBeVisible();
}

/** Another company's tab of a setting. */
export function companyTab(page: Page, company: string): Locator {
  return page.getByRole('navigation', { name: 'Companies' }).getByRole('link', { name: company });
}
