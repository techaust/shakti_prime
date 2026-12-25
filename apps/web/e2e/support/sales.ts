import type { Locator, Page } from '@playwright/test';
import { expect, hydrated } from './fixtures';

// The steps the journeys share on the form of a quote or a dealer's order
// (`src/components/sales-builder`) and on the pages of the two.

type In = Page | Locator;

/** The box that finds an item of the customer's price list by its name or code. */
export const itemSearch = (on: In): Locator =>
  on.getByRole('combobox', { name: /^Add an item( or kit)? by name or code$/ });

/**
 * Adds an item as a person does with the keyboard: a few letters, the arrow to it, Enter, and its
 * quantity, where the focus then is.
 */
export async function addItem(
  page: Page,
  { find, name, quantity, on = page }: { find: string; name: string; quantity: string; on?: In },
): Promise<void> {
  const box = await hydrated(itemSearch(on));
  await box.click();
  await box.fill(find);
  const option = page.getByRole('option', { name: new RegExp(`^${name.replaceAll('.', '\\.')}`) });
  await expect(option).toBeVisible();
  await expect
    .poll(async () => {
      await box.press('ArrowDown');
      return option.getAttribute('aria-selected');
    })
    .toBe('true');
  await box.press('Enter');
  const many = quantityOf(on, name);
  await expect(many).toBeFocused();
  await many.fill(quantity);
}

export const quantityOf = (on: In, name: string): Locator =>
  on.getByRole('textbox', { name: `Quantity of ${name}` });

/** Waits until the total of the lines as they stand is this one: it is read out only then. */
export async function expectTotal(on: In, amount: string): Promise<void> {
  await expect(
    on.getByRole('status').filter({ hasText: `Total with GST ${amount}` }),
  ).toBeAttached();
}

/** Said while the server works out the total of a change: beside the button, or under the total. */
export const workingItOut = (on: In): Locator =>
  on.getByText('Working it out').filter({ visible: true }).first();

const NUMBER = {
  quote: /[A-Z0-9]+\/Q\/\d{4}-\d{2}\/\d+/,
  order: /[A-Z0-9]+\/SO\/\d{4}-\d{2}\/\d+/,
} as const;

/** The number of the quote or the order whose page is open, from the line under its title. */
export async function numberOnPage(page: Page, kind: keyof typeof NUMBER): Promise<string> {
  const line = page.getByText(kind === 'quote' ? /^Quote \S+ of / : /^Order \S+ of /);
  await expect(line).toBeVisible({ timeout: 60_000 });
  return NUMBER[kind].exec((await line.textContent()) ?? '')?.[0] ?? '';
}

/**
 * From now on the first press on the page at `address` reaches the server and its answer is lost,
 * as is every look after it, until `page.unroute(address)`. Resolves once the press is stored.
 */
export function lostPress(page: Page, address: string): Promise<void> {
  return new Promise((stored, failed) => {
    let pressed = false;
    page
      .route(address, async (route) => {
        if (route.request().method() !== 'POST') return route.fallback();
        if (!pressed) {
          pressed = true;
          await route.fetch();
          stored();
        }
        return route.abort('internetdisconnected');
      })
      .catch(failed);
  });
}

/** Finds what became of a press whose answer was lost (`lostPress`), as the page offers. */
export async function lookAgain(page: Page, address: string, unsure: RegExp): Promise<void> {
  await expect(page.getByText(unsure)).toBeVisible({ timeout: 45_000 });
  await page.unroute(address);
  await page.getByRole('button', { name: 'Look again' }).click();
}

/** The number of every quote, order and project in sight: it moves with each run, so a picture masks it. */
export const recordNumbers = (on: In): Locator =>
  on.getByText(/\b[A-Z]+\/(Q|SO|PRJ)\/\d{4}-\d{2}\/\d+/);

/** Waits for a new quote's document, which the app prints a moment after the quote is made. */
export async function quotationReady(page: Page): Promise<void> {
  await expect(page.getByText('The quotation is ready. Send it.')).toBeVisible({ timeout: 90_000 });
}

/** Opens More on the page of a quote or an order and picks one of its items. */
export async function pickMore(page: Page, item: string): Promise<void> {
  await (await hydrated(page.getByRole('button', { name: /^More for (quote|order) / }))).click();
  await page.getByRole('menuitem', { name: item }).click();
}

/** Records the open quote as handed over to the customer. */
export async function recordSent(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Record as sent' }).click();
  await expect(page.getByText('Quote marked as sent.')).toBeVisible();
}
