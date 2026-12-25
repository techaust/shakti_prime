import type { Locator, Page } from '@playwright/test';
import { expect } from './fixtures';

// The New lead form (docs/runs/phase7/vs-customers.md, point 11), as every journey that needs a
// lead fills it: a name, a number and what they want.

/** A mobile number no earlier run used, typed the way a caller types it. */
export function freshMobile(): string {
  const digits = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/** What the customer wants, by the words on its button; the first one without any. */
export async function chooseWants(page: Page, wants?: string): Promise<void> {
  const group = page.getByRole('group', { name: 'What do they want?' });
  const choice = wants === undefined ? group.locator('label').first() : group.getByText(wants);
  await choice.click();
  await expect(group.getByRole('radio', { checked: true })).toHaveCount(1);
}

/** Fills the form that is open. Whoever adds leads for one company is not asked which. */
export async function fillLead(
  page: Page,
  lead: { name: string; mobile?: string; wants?: string; company?: string },
): Promise<void> {
  // The form is there as a whole: whether it asks for the company is only known then.
  await page.getByRole('group', { name: 'What do they want?' }).waitFor();
  const company = page.getByLabel('Company', { exact: true });
  if (await company.isVisible()) {
    await company.selectOption({ label: lead.company ?? 'Shakti Supreme' });
  }
  await page.getByLabel('Customer name').fill(lead.name);
  await page.getByLabel('Mobile number').fill(lead.mobile ?? freshMobile());
  await chooseWants(page, lead.wants);
}

/** "Save and call" for whoever may call them, "Save" for everybody else and at the counter. */
export const saveButton = (page: Page): Locator =>
  page.getByRole('button', { name: /^Save( and call)?$/ });

/** Opens the boxes that may stay empty: the kind of customer, the PIN code, the referral code. */
export async function openMore(page: Page): Promise<void> {
  await page.getByText('More about the customer and the place').click();
  await expect(page.getByLabel('Referral code')).toBeVisible();
}

/** Adds a lead of the signed-in person's own; it ends on the lead's page. */
export async function saveNewLead(
  page: Page,
  lead: { name: string; mobile?: string; wants?: string; company?: string },
): Promise<void> {
  await page.goto('/leads/new');
  await expect(page.getByRole('heading', { name: 'New lead', level: 1 })).toBeVisible();
  await fillLead(page, lead);
  await saveButton(page).click();
  // The first save of a journey may wait on a server that has just started.
  await expect(page.getByText(`Lead saved for ${lead.name}.`)).toBeVisible({ timeout: 30_000 });
  await expect(page).toHaveURL(/\/leads\/\d+\/[0-9a-f-]+/);
}
