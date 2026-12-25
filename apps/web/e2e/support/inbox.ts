import { expect, type Locator, type Page } from '@playwright/test';
import { hydrated } from './fixtures';

// The Agent Inbox as the journeys use it: the list beside the suggestion chosen, and the ten
// seconds an answer waits with its Undo (`useHeld`), which no journey waits out in real time.

/** The rows of the list that hold these words, each the link that opens its suggestion. */
export const inboxRow = (page: Page, words: string | RegExp): Locator =>
  page.getByRole('region', { name: 'Suggestions that wait' }).getByRole('link', { name: words });

/** The suggestion that is open: beside the list, or on a phone alone on the page. */
export const openItem = (page: Page, label: string | RegExp): Locator =>
  page.getByRole('region', { name: label });

/**
 * Opens the inbox with a clock the journey can move. The time runs on as it is until `tenSeconds`
 * moves it past the wait.
 */
export async function openInbox(page: Page, address = '/inbox'): Promise<void> {
  await page.clock.install();
  await page.goto(address);
  await expect(page.getByRole('heading', { name: 'Agent Inbox', level: 1 })).toBeVisible();
}

/** Opens one suggestion from the list by the words of its row. */
export async function openSuggestion(
  page: Page,
  words: string | RegExp,
  label: string | RegExp,
): Promise<Locator> {
  await (await hydrated(inboxRow(page, words).first())).click();
  const item = openItem(page, label);
  await expect(item).toBeVisible();
  return item;
}

/** Moves the page past the ten seconds an answer waits, so that it is sent now. */
export async function tenSeconds(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: 'Undo' })).toBeVisible();
  // The clock of the wait stands still while the pointer rests on its notice.
  await page.mouse.move(0, 0);
  await page.clock.fastForward(11_000);
}
