import type { Locator, Page } from '@playwright/test';
import { expect, hydrated } from './fixtures';

// What the journeys of Calling, Converting and a lead's page do alike
// (docs/runs/phase7/vs-leads.md): add a lead, open it, and let an outcome go.

/** A mobile number no earlier run used, typed the way a caller types it. */
export function freshMobile(): string {
  const digits = `9${String(Math.floor(Math.random() * 1e9)).padStart(9, '0')}`;
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

/** A lead of the signed-in person's own, added through the lead form; answers the customer's name. */
export async function addLead(page: Page, first: string): Promise<string> {
  const name = `${first} ${String(Date.now()).slice(-6)}`;
  await page.goto('/leads/new');
  await page.getByLabel('Customer name').fill(name);
  await page.getByLabel('Mobile number').fill(freshMobile());
  await page.getByLabel('Line of business').selectOption({ label: 'Farmer Pumps' });
  await page.getByLabel('Type of customer').selectOption({ label: 'Farm' });
  await page.getByRole('button', { name: 'Save lead' }).click();
  await expect(page.getByText(`Lead saved for ${name}.`)).toBeVisible({ timeout: 30_000 });
  return name;
}

/** The person's own phone, which Call rings first (the same number each run). */
export async function ownPhone(page: Page, number: string): Promise<void> {
  await page.goto('/settings/profile');
  const section = page.locator('#dial-phone');
  const field = await hydrated(section.getByLabel('Your phone number'));
  // A number saved by an earlier journey is no change, and nothing is sent for it.
  if ((await field.inputValue()) === `+91 ${number}`) return;
  await field.fill(number);
  await section.getByRole('button', { name: 'Save numbers' }).click();
  await expect(page.getByText('Your phone for calls is saved.')).toBeVisible({ timeout: 30_000 });
}

/** The open lead: its name is the page's heading. */
export const leadHeading = (page: Page, name: string): Locator =>
  page.getByRole('heading', { name: new RegExp(name), level: 1 });

/** Waits until a lead is open and its name holds the keyboard, so the next key is the page's. */
export async function expectOpen(page: Page, name: string): Promise<void> {
  await expect(leadHeading(page, name)).toBeVisible();
  await expect(leadHeading(page, name).locator('[tabindex="-1"]')).toBeFocused();
}

/** Opens the list that a phone folds to one line; on a wider screen it always stands open. */
export async function unfoldList(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  const fold = page.locator('button[aria-controls$="-list"]').filter({ visible: true });
  if ((await fold.count()) === 0) return;
  await hydrated(fold);
  if ((await fold.getAttribute('aria-expanded')) === 'false') await fold.click();
}

/** Finds a lead by its name; answers the hit that opens it. */
export async function searchFor(page: Page, name: string): Promise<Locator> {
  await unfoldList(page);
  const search = await hydrated(page.getByRole('searchbox', { name: /Find a lead/ }));
  await search.fill(name);
  await search.press('Enter');
  const hit = page.getByRole('list', { name: 'Leads found' }).getByRole('button').first();
  await expect(hit).toContainText(name);
  return hit;
}

/** Asks for a lead through the search, without waiting for it to open. */
export async function askFor(page: Page, name: string): Promise<void> {
  const hit = await searchFor(page, name);
  await hit.focus();
  await page.keyboard.press('Enter');
}

/** Opens a lead through the search, all from the keyboard. */
export async function openLead(page: Page, name: string): Promise<void> {
  await askFor(page, name);
  await expectOpen(page, name);
}

/** The outcome with these words, among the outcomes of the open lead's call. */
export const outcomeButton = (page: Page, label = 'Not reachable'): Locator =>
  page
    .getByRole('region', { name: 'How did the call go?' })
    .getByRole('button', { name: new RegExp(`^${label}`) });

/** The question about a result for a customer nobody called from here. */
export const notCalled = (page: Page): Locator =>
  page.getByRole('alertdialog', { name: /^You have not called .+ since you opened this lead\.$/ });

/** Says that the result is meant: the customer was called from another phone. */
export async function saveAnyway(page: Page): Promise<void> {
  await expect(notCalled(page)).toBeVisible();
  // As long as a person takes to read it: a press quicker than that is taken for the last one.
  await page.waitForTimeout(700);
  await notCalled(page).getByRole('button', { name: 'Save it' }).click();
  await expect(notCalled(page)).toHaveCount(0);
}

/**
 * Calls the open lead from the page: the number is shown, or the company's line places the call,
 * again while an earlier call of the same person still rings.
 */
export async function callFromHere(page: Page): Promise<void> {
  const area = page.getByRole('region', { name: 'The call', exact: true });
  const called = area.getByText('Number to dial').or(area.getByLabel('Time on the call'));
  await expect(async () => {
    await page.getByRole('button', { name: /^Call( D)?$/ }).click({ timeout: 2_000 });
    await expect(called).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 90_000 });
}

/** The line that counts the ten seconds of the last outcome, for one customer. */
export const heldLine = (page: Page, name: string): Locator =>
  page.getByText(new RegExp(`^${name}, .+\\. Saves in \\d+ seconds?$`));

/**
 * Ends the ten seconds of the last outcome at once, as the browser does when the person leaves the
 * page: what is held is sent.
 */
export async function sendHeld(page: Page): Promise<void> {
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
}
