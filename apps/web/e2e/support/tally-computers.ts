import type { Locator, Page } from '@playwright/test';
import { expect, hydrated } from './fixtures';
import { pickMore } from './more';

// The office computers on Settings › Tally, for the journeys that set one up for themselves.

export const TALLY = '/admin/integrations/tally';

/** The card of one computer, also behind an open question, where the page is hidden from readers. */
export function computerCard(page: Page, name: string): Locator {
  return page
    .getByRole('listitem', { includeHidden: true })
    .filter({ has: page.getByRole('heading', { name, exact: true, includeHidden: true }) });
}

/** Leaves the page that shows a key, which asks first: the key is not shown again. */
export async function leaveKey(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Leave this page' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Leave', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tally', level: 1 })).toBeVisible();
}

/** Sets a computer up from the Tally page, up to the page that shows its number and key. */
export async function setUpComputer(page: Page, name: string): Promise<void> {
  await page.goto(TALLY);
  await (await hydrated(page.getByRole('link', { name: 'Set up a computer' }).first())).click();
  await (await hydrated(page.getByLabel('Name of the computer'))).fill(name);
  await page.getByRole('button', { name: 'Make its key' }).click();
  await expect(page.getByRole('heading', { name: `Set up ${name}`, level: 1 })).toBeVisible();
}

/** Links a Tally company to one of ours, on this computer. */
export async function linkCompany(
  page: Page,
  { computer, company, tally }: { computer: string; company: string; tally: string },
): Promise<void> {
  await pickMore(page, 'More for Tally', 'Link a Tally company');
  const dialog = page.getByRole('dialog', { name: 'Link a Tally company' });
  await dialog.getByLabel('Office computer').selectOption({ label: computer });
  await dialog.getByLabel('Our company').selectOption({ label: company });
  await dialog.getByLabel('Tally company name').fill(tally);
  await dialog.getByRole('button', { name: 'Link', exact: true }).click();
  await expect(page.getByText('The Tally company is linked.')).toBeVisible();
}

/** Stops a computer, so that no later journey finds it silent. */
export async function stopComputer(page: Page, name: string): Promise<void> {
  await pickMore(page, `More for ${name}`, 'Stop this computer');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Stop this computer' }).click();
  await expect(page.getByText(`${name} is stopped.`)).toBeVisible();
}
